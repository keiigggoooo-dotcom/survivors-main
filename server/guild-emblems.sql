-- Run once after guilds.sql and guild-war.sql. Keep the numbered emblem as
-- a fallback for earlier game clients and for returning to a stock design.
begin;
set local lock_timeout='3s';

-- A 15-colour RGB palette (45 bytes), then 576 4-bit pixels (288 bytes).
-- Index 0 is transparent. The payload cannot contain a URL or image markup.
create function ro_guard.valid_guild_pixels(p text) returns boolean
language sql immutable strict set search_path='' as $$
  select octet_length(p)=444 and p !~ '[^A-Za-z0-9+/]' and right(p,384)<>repeat('A',384);
$$;
revoke all on function ro_guard.valid_guild_pixels(text) from public,anon,authenticated;
alter table ro_guard.guilds
  add column pixels text check (ro_guard.valid_guild_pixels(pixels)),
  add column emblem_id uuid unique,
  add check ((pixels is null)=(emblem_id is null));

-- Provision reviewers by account UUID outside of the game. Guild rank and
-- player-supplied metadata never grant moderation privileges.
create table ro_guard.guild_emblem_reviewers (
  owner_id uuid primary key references public.ro_player_profiles(owner_id) on delete cascade
);
create table ro_guard.guild_emblem_submissions (
  guild_id uuid primary key references ro_guard.guilds(id) on delete cascade,
  id uuid unique not null default gen_random_uuid(),
  submitted_at timestamptz not null default clock_timestamp(),
  pixels text not null check (ro_guard.valid_guild_pixels(pixels)),
  rejection text
);
revoke all on ro_guard.guild_emblem_reviewers,ro_guard.guild_emblem_submissions from public,anon,authenticated;

-- Town presence is client-controlled. Share only a random reference there.
-- Visitors read the active public design from the account service in batches.
create function public.ro_guild_emblems(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(emblem_id,jsonb_build_object('name',name,'pixels',pixels)), '{}'::jsonb)
  from ro_guard.guilds where emblem_id=any(p_ids[1:100]);
$$;
revoke all on function public.ro_guild_emblems(uuid[]) from public;
grant execute on function public.ro_guild_emblems(uuid[]) to anon,authenticated;

-- Preserve the lease, membership, founding cost, row locks and notifications
-- in the original RPCs. Only their public wrappers are exposed to clients.
alter function public.ro_guild_action(text,jsonb) set schema ro_guard;
alter function public.ro_guild_snapshot() set schema ro_guard;
alter function public.ro_redeem_guild_war_pass(uuid) set schema ro_guard;
revoke all on function ro_guard.ro_guild_action(text,jsonb),ro_guard.ro_guild_snapshot(),
  ro_guard.ro_redeem_guild_war_pass(uuid) from public,anon,authenticated;

create function ro_guard.review_emblem(actor uuid, request_id uuid, approve boolean, reason text)
returns text language plpgsql set search_path='' as $$
declare
  submission ro_guard.guild_emblem_submissions%rowtype;
  recipient uuid;
  gid uuid;
begin
  perform from ro_guard.guild_emblem_reviewers where owner_id=actor for share;
  if not found then return 'denied'; end if;
  if approve is null or char_length(reason)>80 or reason ~ '[[:cntrl:]]' then return 'invalid'; end if;
  -- Serialize with replacement, dissolution and other reviewers. The exact
  -- request must still exist after obtaining the guild lock.
  select g.id into gid from ro_guard.guilds g join ro_guard.guild_emblem_submissions s on g.id=s.guild_id
    where s.id=request_id for update of g;
  select * into submission from ro_guard.guild_emblem_submissions
    where guild_id=gid and id=request_id and rejection is null for update;
  if not found then return 'changed'; end if;
  if approve then
    update ro_guard.guilds set pixels=submission.pixels,emblem_id=gen_random_uuid() where id=gid;
    delete from ro_guard.guild_emblem_submissions where guild_id=gid;
  else
    update ro_guard.guild_emblem_submissions set rejection=coalesce(nullif(btrim(reason),''),'請更換圖片後重新送審。')
      where guild_id=gid;
  end if;
  for recipient in select owner_id from ro_guard.guild_members where guild_id=gid and (approve or rank=0) loop
    perform ro_guard.guild_notice(recipient,'emblem');
  end loop;
  return 'ok';
end;
$$;
revoke all on function ro_guard.review_emblem(uuid,uuid,boolean,text) from public,anon,authenticated;

create function public.ro_guild_action(p_action text,p_data jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare
  result text;
  art text:=p_data->>'pixels';
  actor uuid;
  gid uuid;
begin
  if p_action='review_emblem' then
    if jsonb_typeof(p_data->'approve') is distinct from 'boolean' then return 'invalid'; end if;
    return ro_guard.review_emblem(ro_guard.guild_actor(),(p_data->>'request')::uuid,
      (p_data->>'approve')::boolean,p_data->>'reason');
  end if;
  if p_action not in ('create','emblem') then
    return ro_guard.ro_guild_action(p_action,p_data);
  end if;
  actor:=ro_guard.guild_actor();
  if art is not null then
    if jsonb_typeof(p_data->'pixels')<>'string' or not ro_guard.valid_guild_pixels(art) then return 'invalid'; end if;
    if not exists(select from ro_guard.guild_emblem_reviewers) then return 'denied'; end if;
  end if;
  if p_action='emblem' and art is not null then
    -- A submission must leave the currently published design intact.
    select g.id into gid from ro_guard.guilds g join ro_guard.guild_members m on g.id=m.guild_id
      where m.owner_id=actor and m.member_id=(p_data->>'member_id')::uuid for update of g;
    if gid is null then return 'changed'; end if;
    if not exists(select from ro_guard.guild_members where guild_id=gid and owner_id=actor and rank=0
        and member_id=(p_data->>'member_id')::uuid) then return 'denied'; end if;
  else
    result:=ro_guard.ro_guild_action(p_action,p_data);
    if result<>'ok' then return result; end if;
    select guild_id into strict gid from ro_guard.guild_members where owner_id=actor and rank=0;
  end if;
  delete from ro_guard.guild_emblem_submissions where guild_id=gid;
  if found or art is not null then
    perform ro_guard.guild_notice(owner_id,'emblem') from ro_guard.guild_emblem_reviewers where owner_id<>actor;
  end if;
  if art is null then
    update ro_guard.guilds set pixels=null,emblem_id=null where id=gid;
  else
    insert into ro_guard.guild_emblem_submissions(guild_id,pixels) values(gid,art);
  end if;
  return 'ok';
end;
$$;

create function public.ro_guild_snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  snapshot jsonb:=ro_guard.ro_guild_snapshot();
  active jsonb;
  draft jsonb;
  entries jsonb;
  gid uuid;
begin
  select g.id,jsonb_strip_nulls(jsonb_build_object('pixels',g.pixels,'emblem_id',g.emblem_id)) into gid,active
    from ro_guard.guild_members m join ro_guard.guilds g on g.id=m.guild_id
    where m.member_id=(snapshot#>>'{guild,member_id}')::uuid;
  if gid is not null then
    if snapshot#>>'{guild,rank}'='0' then
      select jsonb_build_object('pixels',pixels,'rejection',rejection) into draft
        from ro_guard.guild_emblem_submissions where guild_id=gid;
      if draft is not null then active:=active||jsonb_build_object('submission',draft); end if;
    end if;
    snapshot:=jsonb_set(snapshot,'{guild}',(snapshot->'guild')||active);
  end if;
  if exists(select from ro_guard.guild_emblem_reviewers where owner_id=auth.uid()) then
    select jsonb_agg(to_jsonb(q) order by q.submitted_at,q.id) into entries from (
      select s.id,s.pixels,s.submitted_at,g.name,g.emblem,g.pixels as current_pixels
        from ro_guard.guild_emblem_submissions s join ro_guard.guilds g on g.id=s.guild_id
        where s.rejection is null order by s.submitted_at,s.id limit 20
    ) q;
    snapshot:=snapshot||jsonb_build_object('emblem_reviews',coalesce(entries,'[]'::jsonb));
  end if;
  select jsonb_agg(case when g.pixels is null then v else v||jsonb_build_object('pixels',g.pixels) end order by n)
    into entries from jsonb_array_elements(snapshot->'requests') with ordinality e(v,n)
    left join ro_guard.guild_requests q on q.id=(v->>'id')::uuid
    left join ro_guard.guilds g on g.id=q.guild_id;
  return snapshot||jsonb_build_object('custom_emblems',exists(select from ro_guard.guild_emblem_reviewers),'requests',coalesce(entries,'[]'::jsonb));
end;
$$;

create function public.ro_redeem_guild_war_pass(p_token uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  entry jsonb:=ro_guard.ro_redeem_guild_war_pass(p_token);
  art text;
begin
  if entry is null then return null; end if;
  select pixels into art from ro_guard.guilds where id=(entry->>'guild')::uuid;
  if art is null then return entry; end if;
  return entry||jsonb_build_object('pixels',art);
end;
$$;
revoke all on function public.ro_guild_action(text,jsonb),public.ro_guild_snapshot(),
  public.ro_redeem_guild_war_pass(uuid) from public,anon,authenticated;
grant execute on function public.ro_guild_action(text,jsonb),public.ro_guild_snapshot() to authenticated;
grant execute on function public.ro_redeem_guild_war_pass(uuid) to anon;
notify pgrst,'reload schema';
commit;
