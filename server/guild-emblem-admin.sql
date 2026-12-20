-- Apply after guild-emblems-webp.sql. The dashboard uses an authenticated
-- session and the existing reviewer list, without claiming a game lease.
begin;
set local lock_timeout='3s';

alter table ro_guard.guilds add column emblem_published_at timestamptz;
create function ro_guard.stamp_emblem() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.emblem_id is not null and new.emblem_id is distinct from old.emblem_id then
    new.emblem_published_at:=clock_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function ro_guard.stamp_emblem() from public,anon,authenticated;
create trigger stamp_emblem before update of emblem_id on ro_guard.guilds
  for each row execute function ro_guard.stamp_emblem();

-- Keep the moderation decision, not a second copy of the removed image.
create table ro_guard.guild_emblem_removals (
  emblem_id uuid primary key,
  guild_id uuid not null,
  reviewer uuid not null,
  reason text not null check (char_length(reason) between 1 and 80),
  removed_at timestamptz not null default clock_timestamp(),
  fingerprint text not null
);
create index guild_last_removal on ro_guard.guild_emblem_removals(guild_id,removed_at desc);
revoke all on table ro_guard.guild_emblem_removals from public,anon,authenticated;

create function ro_guard.emblem_reviewer() returns uuid
language plpgsql set search_path='' as $$
declare actor uuid:=public.ro_cloud_actor();
begin
  perform from ro_guard.guild_emblem_reviewers where owner_id=actor for share;
  if not found then raise exception 'reviewer_required' using errcode='42501'; end if;
  return actor;
end;
$$;
revoke all on function ro_guard.emblem_reviewer() from public,anon,authenticated;

create function public.ro_emblem_admin_list(p_view text, p_search text default '', p_page int default 1)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=ro_guard.emblem_reviewer();
  term text:=lower(btrim(coalesce(p_search,'')));
  result jsonb;
begin
  if p_view is null or p_view not in ('pending','published') or char_length(term)>32
     or p_page is null or p_page<1 then
    raise exception 'invalid_filter' using errcode='22023';
  end if;
  -- Count and page one snapshot. Read image bytes only for the selected page.
  with records as (
    select g.id as gid, g.name, g.emblem_id, g.emblem_published_at, s.id as request_id, s.submitted_at
      from ro_guard.guilds g
      left join ro_guard.guild_emblem_submissions s on s.guild_id=g.id and s.rejection is null
      where g.emblem_id is not null or s.id is not null
  ), filtered as (
    select * from records
      where (case when p_view='pending' then request_id else emblem_id end) is not null
        and strpos(lower(name),term)>0
  ), bounds as (
    select count(*) as total,least(p_page,greatest(1,(count(*)+19)/20)) as page from filtered
  ), batch as (
    select *,row_number() over (order by
       case when p_view='pending' then submitted_at end asc,
       case when p_view='published' then emblem_published_at end desc nulls last,name,gid) as pos
    from filtered order by pos limit 20 offset (select (page-1)*20 from bounds)
  )
  select jsonb_build_object(
    'handle',(select handle from public.ro_player_profiles where owner_id=actor),
    'pending',(select count(request_id) from records),
    'published',(select count(emblem_id) from records),
    'page',b.page,'total',b.total,'page_size',20,
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',case when p_view='pending' then x.request_id else x.emblem_id end,
      'name',g.name,'emblem',g.emblem,'leader',player.handle,
      'pixels',case when p_view='pending' then s.pixels else g.pixels end,
      'current_pixels',case when p_view='pending' then g.pixels end,
      'at',case when p_view='pending' then x.submitted_at else x.emblem_published_at end,
      'has_pending',x.request_id is not null
    ) order by x.pos) from batch x
      join ro_guard.guilds g on g.id=x.gid
      left join ro_guard.guild_emblem_submissions s on s.id=x.request_id
      left join ro_guard.guild_members m on m.guild_id=x.gid and m.rank=0
      left join public.ro_player_profiles player on player.owner_id=m.owner_id),'[]'::jsonb)
  ) into result from bounds b;
  return result;
end;
$$;

create function public.ro_emblem_admin_action(p_action text, p_id uuid, p_reason text default '')
returns text language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=ro_guard.emblem_reviewer();
  reason text:=btrim(coalesce(p_reason,''));
  target ro_guard.guilds%rowtype;
  recipient uuid;
begin
  if p_id is null or p_action is null or p_action not in ('approve','reject','remove')
     or char_length(reason)>80 or reason ~ '[[:cntrl:]]' or (p_action='remove' and reason='') then
    return 'invalid';
  end if;
  if p_action in ('approve','reject') then
    return ro_guard.review_emblem(actor,p_id,p_action='approve',reason);
  end if;

  -- Only remove the precise version shown in the confirmation dialog. A
  -- concurrent approval, replacement or dissolution invalidates that ID.
  select * into target from ro_guard.guilds where emblem_id=p_id for update;
  if not found then return 'changed'; end if;
  insert into ro_guard.guild_emblem_removals(emblem_id,guild_id,reviewer,reason,fingerprint)
    values(p_id,target.id,actor,reason,
      encode(sha256(convert_to(target.id::text||chr(31)||target.pixels,'UTF8')),'hex'));
  update ro_guard.guilds set emblem_id=null,pixels=null where id=target.id;
  -- Pending replacements have their own IDs and remain reviewable.
  for recipient in select owner_id from ro_guard.guild_members where guild_id=target.id loop
    perform ro_guard.guild_notice(recipient,'emblem');
  end loop;
  return 'ok';
end;
$$;

-- Retire the in-game reviewer API on already-deployed databases. Preserve
-- guild creation, submissions and the leader's own submission status only.
create or replace function public.ro_guild_action(p_action text,p_data jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare
  result text;
  art text:=p_data->>'pixels';
  actor uuid;
  gid uuid;
begin
  if p_action='review_emblem' then return 'denied'; end if;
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
  if art is null then
    update ro_guard.guilds set pixels=null,emblem_id=null where id=gid;
  else
    insert into ro_guard.guild_emblem_submissions(guild_id,pixels) values(gid,art);
  end if;
  return 'ok';
end;
$$;

create or replace function public.ro_guild_snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  snapshot jsonb:=ro_guard.ro_guild_snapshot();
  active jsonb;
  draft jsonb;
  removed_reason text;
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
      if active->>'emblem_id' is null then
        select r.reason into removed_reason from ro_guard.guild_emblem_removals r
          join ro_guard.guilds g on g.id=r.guild_id
          where r.guild_id=gid and (g.emblem_published_at is null or r.removed_at>=g.emblem_published_at)
          order by r.removed_at desc limit 1;
        if removed_reason is not null then
          active:=active||jsonb_build_object('removal_reason',removed_reason);
        end if;
      end if;
      if draft is not null then active:=active||jsonb_build_object('submission',draft); end if;
    end if;
    snapshot:=jsonb_set(snapshot,'{guild}',(snapshot->'guild')||active);
  end if;
  select jsonb_agg(case when g.pixels is null then v else v||jsonb_build_object('pixels',g.pixels) end order by n)
    into entries from jsonb_array_elements(snapshot->'requests') with ordinality e(v,n)
    left join ro_guard.guild_requests q on q.id=(v->>'id')::uuid
    left join ro_guard.guilds g on g.id=q.guild_id;
  return snapshot||jsonb_build_object('custom_emblems',exists(select from ro_guard.guild_emblem_reviewers),'requests',coalesce(entries,'[]'::jsonb));
end;
$$;

revoke all on function public.ro_emblem_admin_list(text,text,int),public.ro_emblem_admin_action(text,uuid,text),
  public.ro_guild_snapshot() from public,anon,authenticated;
grant execute on function public.ro_emblem_admin_list(text,text,int),public.ro_emblem_admin_action(text,uuid,text),
  public.ro_guild_snapshot() to authenticated;
-- The battle node only needs fingerprints of removed live designs.
-- Do not expose guild IDs, images, reasons or reviewer identities.
create function public.ro_guild_emblem_removals() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(distinct r.fingerprint),'[]'::jsonb)
  from ro_guard.guild_emblem_removals r
  where not exists (
    select from ro_guard.guilds g
    where g.id=r.guild_id and g.pixels is not null
      and encode(sha256(convert_to(g.id::text||chr(31)||g.pixels,'UTF8')),'hex')=r.fingerprint
  );
$$;
revoke all on function public.ro_guild_emblem_removals() from public,anon,authenticated;
grant execute on function public.ro_guild_emblem_removals() to anon;
notify pgrst,'reload schema';
commit;
