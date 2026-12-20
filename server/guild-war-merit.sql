-- Apply once after guild-levels.sql and guild-members.sql. Only completed matches mint spendable
-- guild merit. Membership changes and the level cap do not affect the balance.
begin;
set local lock_timeout='3s';

alter table ro_guard.guilds
  add column merit_total bigint not null default 0,
  add column merit_available bigint not null default 0,
  add constraint guild_merit_balance check (merit_available between 0 and merit_total);

-- Preserve the actual breaks, kills and awarded amount even if rates change.
create table ro_guard.guild_war_merit (
  guild_id uuid references ro_guard.guilds on delete cascade,
  started bigint not null,
  captures integer not null, kills integer not null,
  winner boolean not null,
  points integer not null check (points>0),
  primary key(guild_id,started)
);
revoke all on ro_guard.guild_war_merit from public,anon,authenticated;

create function public.ro_guild_war_settle(p_secret text,p_guild uuid,p_start bigint,p_captures integer,p_kills integer,
  p_winner boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare
  result text;
  points integer;
  recipient uuid;
begin
  if p_winner is null then return 'invalid'; end if;
  -- Authenticate the sender, validate the counts, and catch up any unreported
  -- XP in this transaction. The existing XP function stops at level six.
  result:=public.ro_guild_war_progress(p_secret,p_guild,p_start,p_captures,p_kills);
  if result<>'ok' then return result; end if;
  -- The winner bonus never counts as a break or guild XP.
  points:=5*p_captures+p_kills+case when p_winner then 100 else 0 end;
  if points=0 then return 'ok'; end if;
  perform from ro_guard.guilds where id=p_guild for update;
  if not found then return 'ok'; end if;
  insert into ro_guard.guild_war_merit values(p_guild,p_start,p_captures,p_kills,p_winner,points)
    on conflict(guild_id,started) do nothing;
  if not found then return 'ok'; end if;
  update ro_guard.guilds set merit_total=merit_total+points,merit_available=merit_available+points
    where id=p_guild;
  for recipient in select owner_id from ro_guard.guild_members where guild_id=p_guild loop
    perform ro_guard.guild_notice(recipient,'progress');
  end loop;
  return 'ok';
end;
$$;
revoke all on function public.ro_guild_war_settle(text,uuid,bigint,integer,integer,boolean) from public,anon,authenticated;
grant execute on function public.ro_guild_war_settle(text,uuid,bigint,integer,integer,boolean) to anon;

-- Keep account authorization and emblem visibility in the existing snapshot.
alter function public.ro_guild_snapshot() rename to guild_snapshot_before_merit;
alter function public.guild_snapshot_before_merit() set schema ro_guard;
revoke all on function ro_guard.guild_snapshot_before_merit() from public,anon,authenticated;
create function public.ro_guild_snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  snapshot jsonb:=ro_guard.guild_snapshot_before_merit();
  merit jsonb;
begin
  select jsonb_build_object('guild',g.id,'total',g.merit_total,'available',g.merit_available)
    into merit from ro_guard.guild_members m join ro_guard.guilds g on g.id=m.guild_id
    where m.member_id=(snapshot#>>'{guild,member_id}')::uuid;
  if merit is null then return snapshot; end if;
  return jsonb_set(snapshot,'{guild,war_merit}',merit);
end;
$$;
revoke all on function public.ro_guild_snapshot() from public,anon,authenticated;
grant execute on function public.ro_guild_snapshot() to authenticated;
notify pgrst,'reload schema';
commit;
