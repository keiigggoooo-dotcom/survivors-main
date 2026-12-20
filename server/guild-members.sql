-- Apply after guild-levels.sql and the player-name version of friend-presence.sql.
begin;
set local lock_timeout='3s';

-- The active presence disappears with the play lease. Retain only the name
-- of the last character actually played, never a highlighted selection slot.
create table if not exists ro_guard.last_played_character (
  owner_id uuid primary key references public.ro_player_profiles on delete cascade,
  name text not null check (length(name) between 1 and 24)
);
revoke all on ro_guard.last_played_character from public,anon,authenticated;

create or replace function ro_guard.remember_character() returns trigger
language plpgsql set search_path='' as $$
begin
  insert into ro_guard.last_played_character as last(owner_id,name)
    values(new.owner_id,new.character_name)
    on conflict(owner_id) do update set name=excluded.name where last.name<>excluded.name;
  return null;
end;
$$;
revoke all on function ro_guard.remember_character() from public,anon,authenticated;
create or replace trigger remember_character after insert or update of place,character_name
  on ro_guard.friend_presence for each row
  when (new.place not in ('select','menu') and new.character_name is not null)
  execute function ro_guard.remember_character();

insert into ro_guard.last_played_character(owner_id,name)
  select owner_id,character_name from ro_guard.friend_presence
  where place not in ('select','menu') and character_name is not null
  on conflict(owner_id) do nothing;

-- Preserve the existing membership lock, role checks, emblem and level logic.
do $$
begin
  if to_regprocedure('ro_guard.guild_snapshot_before_members()') is null then
    alter function public.ro_guild_snapshot() rename to guild_snapshot_before_members;
    alter function public.guild_snapshot_before_members() set schema ro_guard;
    revoke all on function ro_guard.guild_snapshot_before_members() from public,anon,authenticated;
  end if;
end;
$$;

create or replace function public.ro_guild_snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  snapshot jsonb:=ro_guard.guild_snapshot_before_members();
  roster jsonb;
begin
  if snapshot#>>'{guild,member_id}' is null then return snapshot; end if;
  select jsonb_agg(item || jsonb_build_object(
    'display_name',p.display_name,'last_character',last.name,
    'presence',case when live.peer is not null then jsonb_build_object(
      'id',live.peer,'key',live.public_key,'name',live.character_name,'place',live.place) end)
    order by n) into roster
  from jsonb_array_elements(snapshot#>'{guild,members}') with ordinality e(item,n)
  join ro_guard.guild_members m on m.member_id=(item->>'member_id')::uuid
  join public.ro_player_profiles p using(owner_id)
  left join ro_guard.last_played_character last using(owner_id)
  left join ro_guard.live_friends live using(owner_id);
  return jsonb_set(snapshot,'{guild,members}',roster);
end;
$$;

-- Separate from the guild log and friend actions. Bind both membership IDs
-- (including re-joins) and both current keys on each message and receipt.
create or replace function public.ro_guild_whisper(
  p_lease uuid, p_sender uuid, p_target uuid, p_packet jsonb
) returns boolean language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=ro_guard.guild_actor();
  recipient uuid;
  payload jsonb;
begin
  if jsonb_typeof(p_packet) is distinct from 'object' or octet_length(p_packet::text)>2048
    or coalesce(p_packet->>'kind','') not in ('message','ack') or p_sender=p_target then
    return false;
  end if;
  select dest.owner_id,jsonb_build_object('kind','guild_whisper','sender',s.member_id,
    'target',d.member_id,'key',src.public_key,'packet',jsonb_build_object(
      'kind',p_packet->>'kind','from',src.peer,'to',dest.peer,'messageId',p_packet->>'messageId',
      'iv',p_packet->>'iv','body',p_packet->>'body'))
    into recipient,payload
    from ro_guard.guild_members s
    join ro_guard.guild_members d on d.guild_id=s.guild_id
    join ro_guard.live_friends src on src.owner_id=s.owner_id
    join ro_guard.live_friends dest on dest.owner_id=d.owner_id
    where s.owner_id=actor and s.member_id=p_sender and d.member_id=p_target
      and src.lease_id=p_lease and src.peer::text=p_packet->>'from' and dest.peer::text=p_packet->>'to'
    for share of s,d;
  if not found then return false; end if;
  perform realtime.send(payload,'friend','ro-play:'||recipient::text,true);
  return true;
end;
$$;

revoke all on function public.ro_guild_snapshot(),public.ro_guild_whisper(uuid,uuid,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function public.ro_guild_snapshot(),public.ro_guild_whisper(uuid,uuid,uuid,jsonb)
  to authenticated;
notify pgrst,'reload schema';
commit;
