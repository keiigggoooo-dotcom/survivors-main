-- Apply once after guild-war-merit.sql, guild-research.sql and guild-application-chat.sql.
begin;
set local lock_timeout='3s';

-- One receipt per purchase. The latest receipt also holds the cumulative
-- material income and pity counter, so a snapshot never needs to scan old rolls.
create table ro_guard.guild_artifact_chests (
  guild_id uuid references ro_guard.guilds on delete cascade,
  opened bigint not null check (opened>0),
  opened_at timestamptz not null default clock_timestamp(),
  opener text not null,
  spent integer not null check (spent>0),
  drops integer[] not null check (cardinality(drops) in (1,10)),
  stock jsonb not null,
  misses integer not null check (misses>=0),
  primary key (guild_id,opened)
);
revoke all on ro_guard.guild_artifact_chests from public,anon,authenticated;

-- The rental counter belongs to the member, not the item. Two members can
-- confirm from the same snapshot when at least two copies are available.
-- A replay after return cannot start another lease.
alter table ro_guard.guild_members add column artifact_rent_seq bigint not null default 0;

-- Each forge adds one permanent copy. A member may hold only one copy
-- across all five types, and leaving the guild releases it immediately.
create table ro_guard.guild_artifacts (
  guild_id uuid references ro_guard.guilds on delete cascade,
  item integer not null check(item in (1530,2629,2410,2630,5022)),
  copy_no integer not null check (copy_no>0),
  paid jsonb not null,
  borrower uuid unique references ro_guard.guild_members(member_id) on delete set null,
  expires_at timestamptz,
  version uuid not null default gen_random_uuid(),
  primary key (guild_id,item,copy_no),
  check (borrower is null or expires_at is not null)
);
revoke all on ro_guard.guild_artifacts from public,anon,authenticated;

-- Chests record gross earnings. Subtract each copy’s forge payment at
-- its original price even if recipes change or the guild opens more boxes.
create function ro_guard.guild_artifact_stock(gid uuid,earned jsonb) returns jsonb
language sql stable set search_path='' as $$
  select coalesce(jsonb_object_agg(key,amount),'{}') from (
    select key,sum(value) amount from (
      select key,value::bigint from jsonb_each_text(earned)
      union all select key,-value::bigint from ro_guard.guild_artifacts a,
        jsonb_each_text(a.paid) where a.guild_id=gid
    ) entries group by key
  ) amounts
$$;

-- Private, append-only from the players' point of view. Store the previous
-- borrower's membership and deadline even after the copy changes hands.
create table ro_guard.guild_artifact_events (
  event_id bigint generated always as identity primary key,
  guild_id uuid not null references ro_guard.guilds on delete cascade,
  occurred_at timestamptz not null default clock_timestamp(),
  actor_id uuid not null,
  action text not null check(action in ('forge','rent','return','recall')),
  item integer not null,
  copy_no integer not null,
  loan_version uuid,
  borrower uuid,
  expires_at timestamptz,
  check ((action='forge') = (borrower is null))
);
create index guild_artifact_events_guild on ro_guard.guild_artifact_events(guild_id,event_id);
revoke all on ro_guard.guild_artifact_events from public,anon,authenticated;
alter table ro_guard.guild_artifact_chests enable row level security;
alter table ro_guard.guild_artifacts enable row level security;
alter table ro_guard.guild_artifact_events enable row level security;

-- Use an unrestricted byte of a fresh v4 UUID. Reject the last 56 values
-- so each percentile has exactly two possible byte values.
create function ro_guard.guild_chest_roll() returns integer
language plpgsql volatile set search_path='' as $$
declare n integer;
begin
  loop
    n:=get_byte(uuid_send(gen_random_uuid()),0);
    exit when n<200;
  end loop;
  return n%100;
end;
$$;

-- The caller holds the guild row lock. Check gross earnings against the
-- immutable settlement totals and individual draws, not client balances.
-- Never charge a guild when the two sources disagree.
create function ro_guard.guild_artifact_balanced(gid uuid) returns boolean
language sql stable set search_path='' as $$
  with receipts as materialized (
    select spent,drops,stock,opened from ro_guard.guild_artifact_chests where guild_id=gid
  ), latest as (select opened,stock from receipts order by opened desc limit 1),
  earned as (
    select id,count(*) n from receipts cross join lateral unnest(drops) as d(id) group by id
  )
  select g.merit_total=coalesce((select sum(points) from ro_guard.guild_war_merit where guild_id=gid),0)
    and g.merit_total-g.merit_available=coalesce((select sum(spent) from receipts),0)
    and coalesce((select opened from latest),0)=coalesce((select sum(n) from earned),0)
    and coalesce((select stock from latest),'{}'::jsonb)=
        coalesce((select jsonb_object_agg(id,n) from earned),'{}'::jsonb)
    and not exists (
      select from jsonb_each_text(ro_guard.guild_artifact_stock(gid,(select stock from latest)))
      where value::bigint<0
    )
  from ro_guard.guilds g where g.id=gid
$$;
revoke all on function ro_guard.guild_chest_roll(),ro_guard.guild_artifact_balanced(uuid)
  from public,anon,authenticated;

-- The client displays the very same price, base chances and guarantee used
-- by the draw. Item numbers identify artwork, not transferable save items.
create function ro_guard.guild_chest_rules() returns jsonb
language sql immutable set search_path='' as $$
  with materials as (
    select '{"6481":20,"6599":7,"6600":7,"7058":5}'::jsonb as base
  )
  select '{"cost":25,"pity":10,"rare":7058,"pool":[
    {"id":6481,"name":"神聖岩石碎片","chance":53},
    {"id":6599,"name":"福金之魂","chance":20},
    {"id":6600,"name":"霧尼之魂","chance":20},
    {"id":7058,"name":"魔法鐵鏈","chance":5},
    {"id":7086,"name":"太陽神的象徵","chance":2}
  ]}'::jsonb || jsonb_build_object('recipes',jsonb_build_object(
    '1530',base,'2629',base,'2410',base,'2630',base,
    '5022',base || '{"7086":1}'::jsonb
  )) from materials
$$;

alter function public.ro_guild_snapshot() rename to guild_snapshot_before_chest;
alter function public.guild_snapshot_before_chest() set schema ro_guard;
alter function public.ro_guild_action(text,jsonb) rename to guild_action_before_chest;
alter function public.guild_action_before_chest(text,jsonb) set schema ro_guard;
revoke all on function ro_guard.guild_artifact_stock(uuid,jsonb),
  ro_guard.guild_chest_rules(),ro_guard.guild_snapshot_before_chest(),
  ro_guard.guild_action_before_chest(text,jsonb) from public,anon,authenticated;

create function public.ro_guild_snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  snapshot jsonb:=ro_guard.guild_snapshot_before_chest();
  gid uuid:=(snapshot#>>'{guild,war_merit,guild}')::uuid;
  latest ro_guard.guild_artifact_chests%rowtype;
  history jsonb;
  artifacts jsonb;
  rent_seq bigint;
  as_of timestamptz:=clock_timestamp();
begin
  if gid is null then return snapshot; end if;
  select * into latest from ro_guard.guild_artifact_chests
    where guild_id=gid order by opened desc limit 1;
  select jsonb_agg(r order by r.opened desc) into history from (
    select opened,opened_at,opener,spent,drops from ro_guard.guild_artifact_chests
      where guild_id=gid order by opened desc limit 5
  ) r;
  select artifact_rent_seq into rent_seq from ro_guard.guild_members
    where guild_id=gid and member_id=(snapshot#>>'{guild,member_id}')::uuid;
  -- Idle copies cost only a count in the snapshot. A borrower and an
  -- opaque return version are sent for each live lease, in stable order.
  select coalesce(jsonb_object_agg(item,jsonb_build_object(
      'total',total,'loans',coalesce(loans,'[]'::jsonb))),'{}'::jsonb) into artifacts
    from (
      select item,count(*) total,
        jsonb_agg(jsonb_build_object('borrower',borrower,'expires_at',expires_at,
          'version',version,'copy',copy_no) order by copy_no)
          filter (where borrower is not null and expires_at>as_of) loans
      from ro_guard.guild_artifacts where guild_id=gid group by item
    ) inventory;
  if exists (select from jsonb_each(artifacts) where jsonb_array_length(value->'loans')>0) then
    snapshot:=snapshot||jsonb_build_object('artifact_now',as_of);
  end if;
  return jsonb_set(snapshot,'{guild,artifact_chest}',ro_guard.guild_chest_rules() || jsonb_build_object(
    'opened',coalesce(latest.opened,0),'misses',coalesce(latest.misses,0),
    'stock',ro_guard.guild_artifact_stock(gid,latest.stock),
    'rent_seq',rent_seq,'artifacts',artifacts,'history',coalesce(history,'[]'::jsonb)));
end;
$$;

create function public.ro_guild_action(p_action text,p_data jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare
  actor uuid;
  gid uuid;
  balance bigint;
  role_rank integer;
  handle text;
  rules jsonb;
  latest ro_guard.guild_artifact_chests%rowtype;
  boxes integer;
  price integer;
  stock jsonb;
  misses integer;
  drops integer[]:='{}';
  roll integer;
  item jsonb;
  drop_id integer;
  recipient uuid;
  member uuid;
  recipe jsonb;
  artifact ro_guard.guild_artifacts%rowtype;
  kind integer;
  forged integer;
  rent_seq bigint;
  as_of timestamptz;
begin
  if p_action is null or p_action not in ('artifact_chest','artifact_forge','artifact_rent','artifact_return') then
    return ro_guard.guild_action_before_chest(p_action,p_data);
  end if;
  actor:=ro_guard.guild_actor();
  -- Serialize with settlements, transfers and other purchases. Recheck the
  -- exact membership and rank after acquiring the guild lock.
  select g.id,g.merit_available into gid,balance
    from ro_guard.guilds g join ro_guard.guild_members m on m.guild_id=g.id
    where m.owner_id=actor and m.member_id::text=p_data->>'member_id' for update of g;
  select m.rank,p.handle,m.member_id,m.artifact_rent_seq into role_rank,handle,member,rent_seq from ro_guard.guild_members m
    join public.ro_player_profiles p using(owner_id)
    where m.owner_id=actor and m.guild_id=gid and m.member_id::text=p_data->>'member_id';
  if not found then return 'changed'; end if;
  if role_rank<>0 and p_action in ('artifact_chest','artifact_forge') then return 'denied'; end if;
  if p_action in ('artifact_chest','artifact_forge') and ro_guard.guild_artifact_balanced(gid) is not true then
    return 'artifact_unbalanced';
  end if;
  rules:=ro_guard.guild_chest_rules();
  select * into latest from ro_guard.guild_artifact_chests
    where guild_id=gid order by opened desc limit 1;
  if p_action='artifact_chest' then
    boxes:=case p_data->'count' when '1'::jsonb then 1 when '10'::jsonb then 10 end;
    if boxes is null then return 'invalid_chest'; end if;
    price:=boxes*(rules->>'cost')::integer;
    -- The displayed count is a single-use version, even if a later settlement
    -- restores the old balance. A retry must not purchase a second batch.
    if p_data->'opened' is distinct from to_jsonb(coalesce(latest.opened,0))
      or p_data->'cost' is distinct from rules->'cost' then return 'chest_changed'; end if;
    if balance<price then return 'merit_low'; end if;
    stock:=coalesce(latest.stock,'{}'::jsonb);
    misses:=coalesce(latest.misses,0);
    for i in 1..boxes loop
      drop_id:=(rules->>'rare')::integer;
      if misses+1 < (rules->>'pity')::integer then
        roll:=ro_guard.guild_chest_roll();
        for item in select value from jsonb_array_elements(rules->'pool') loop
          roll:=roll-(item->>'chance')::integer;
          if roll<0 then
            drop_id:=(item->>'id')::integer;
            exit;
          end if;
        end loop;
      end if;
      misses:=case when drop_id=(rules->>'rare')::integer then 0 else misses+1 end;
      stock:=jsonb_set(stock,array[drop_id::text],to_jsonb(coalesce((stock->>drop_id::text)::bigint,0)+1));
      drops:=array_append(drops,drop_id);
    end loop;
    update ro_guard.guilds set merit_available=merit_available-price where id=gid;
    insert into ro_guard.guild_artifact_chests(guild_id,opened,opener,spent,drops,stock,misses)
      values(gid,coalesce(latest.opened,0)+boxes,handle,price,drops,stock,misses);
  else
    recipe:=rules->'recipes'->(p_data->>'item');
    if recipe is null then return 'invalid_artifact'; end if;
    kind:=(p_data->>'item')::integer;
    as_of:=clock_timestamp();
    if p_action='artifact_forge' then
      -- No copies are removed during a guild's lifetime. The count makes
      -- each confirmation single-use even if there are materials for more.
      select count(*) into forged from ro_guard.guild_artifacts a
        where a.guild_id=gid and a.item=kind;
      if recipe is distinct from p_data->'recipe' or p_data->'total' is distinct from to_jsonb(forged)
        then return 'artifact_changed'; end if;
      stock:=ro_guard.guild_artifact_stock(gid,latest.stock);
      if exists (select from jsonb_each_text(recipe) where coalesce((stock->>key)::bigint,0)<value::int)
        then return 'materials_low'; end if;
      insert into ro_guard.guild_artifacts(guild_id,item,copy_no,paid) values(gid,kind,forged+1,recipe);
      insert into ro_guard.guild_artifact_events(guild_id,actor_id,action,item,copy_no)
        values(gid,member,'forge',kind,forged+1);
    elsif p_action='artifact_rent' then
      if p_data->'rent_seq' is distinct from to_jsonb(rent_seq) then return 'artifact_changed'; end if;
      if exists (select from ro_guard.guild_artifacts where borrower=member and expires_at>as_of)
        then return 'already_renting'; end if;
      select * into artifact from ro_guard.guild_artifacts a
        where a.guild_id=gid and a.item=kind and (borrower is null or expires_at<=as_of)
        order by copy_no limit 1 for update;
      if not found then return 'artifact_changed'; end if;
      update ro_guard.guild_artifacts set borrower=null,expires_at=null where borrower=member;
      update ro_guard.guild_artifacts a set borrower=member,expires_at=as_of+interval '2 hours',version=gen_random_uuid()
        where a.guild_id=gid and a.item=kind and a.copy_no=artifact.copy_no
        returning a.* into artifact;
      insert into ro_guard.guild_artifact_events(guild_id,actor_id,action,item,copy_no,loan_version,borrower,expires_at)
        values(gid,member,'rent',kind,artifact.copy_no,artifact.version,member,artifact.expires_at);
      update ro_guard.guild_members set artifact_rent_seq=artifact_rent_seq+1 where member_id=member;
    else
      select * into artifact from ro_guard.guild_artifacts a
        where a.guild_id=gid and a.item=kind and a.version::text=p_data->>'version'
          and borrower is not null and expires_at>as_of for update;
      if not found then return 'artifact_changed'; end if;
      if role_rank<>0 and artifact.borrower<>member then return 'denied'; end if;
      insert into ro_guard.guild_artifact_events(guild_id,actor_id,action,item,copy_no,loan_version,borrower,expires_at)
        values(gid,member,case when artifact.borrower=member then 'return' else 'recall' end,
          kind,artifact.copy_no,artifact.version,artifact.borrower,artifact.expires_at);
      update ro_guard.guild_artifacts a set borrower=null,expires_at=null,version=gen_random_uuid()
        where a.guild_id=gid and a.item=kind and a.copy_no=artifact.copy_no;
    end if;
  end if;
  for recipient in select owner_id from ro_guard.guild_members where guild_id=gid loop
    perform ro_guard.guild_notice(recipient,'progress');
  end loop;
  return 'ok';
end;
$$;
revoke all on function public.ro_guild_snapshot(),public.ro_guild_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.ro_guild_snapshot(),public.ro_guild_action(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
