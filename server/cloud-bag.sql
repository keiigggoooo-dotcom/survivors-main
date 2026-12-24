-- PostgreSQL 15+. Apply after the updated game-security, save-rejections and
-- cloud-warehouse migrations. No bulk rewrite of old saves or history.
begin;
set local lock_timeout='3s';

do $$
begin
  if to_regprocedure('ro_guard.ro_cloud_commit(uuid,uuid,jsonb,uuid,boolean)') is null
     or to_regprocedure('ro_guard.checked_backup_bytes(jsonb)') is null
     or strpos(pg_get_functiondef('ro_guard.validate_save()'::regprocedure),'old.run_account->0')=0
     or strpos(pg_get_functiondef('ro_guard.split_warehouse()'::regprocedure),'old.run_account->0')=0
     or strpos(pg_get_functiondef('ro_guard.trim_warehouses()'::regprocedure),'new.run_account->0')=0 then
    raise exception 'Update game-security, save-rejections and cloud-warehouse first';
  end if;
  if to_regclass('ro_guard.cloud_save_heads') is null then
    if to_regclass('ro_guard.ro_cloud_saves') is null then
      alter table public.ro_cloud_saves set schema ro_guard;
    else
      -- Preserve every split account, RLS policy, foreign key and revision.
      -- Replacing the view in place also preserves its dependencies.
      lock table ro_guard.ro_cloud_saves in access exclusive mode;
      drop trigger if exists ro_save_full on public.ro_cloud_saves;
      drop function if exists ro_guard.write_full_save();
    end if;
    alter table ro_guard.ro_cloud_saves rename to cloud_save_heads;
    alter table ro_guard.cloud_save_heads add column bag_slots smallint[], add column bag_bytes integer;
  end if;
  if not exists(select from pg_attribute where attrelid='ro_guard.cloud_save_heads'::regclass
      and attname='run_account' and not attisdropped) then
    alter table ro_guard.cloud_save_heads add column run_account jsonb, add column run_account_bytes integer;
    alter table ro_guard.cloud_save_heads add constraint ro_checkpoint_pair check ((
      (run_account is null and run_account_bytes is null) or
      (run_account is not null and run_account_bytes>0 and not (save->'data' ? 'ro-survivors.account.v1')
       and octet_length(save::text)+run_account_bytes<=16777216)
    ) is true) not valid;
  end if;
end;
$$;

-- NULL means unknown (including pre-upgrade saves). -1 means the entire
-- list fits without counting worn gear. Only 1,001..1,200 need an exact
-- count for admission. Do not rewrite any saves just to fill the cache.
alter table ro_guard.cloud_save_heads add column if not exists bag_unworn smallint;
alter table ro_guard.cloud_save_heads add column if not exists gear_pending boolean;
-- Old rows have no classification yet. A metadata UPDATE on a save would
-- change its revision. Cache a first read separately until the next write.
create table if not exists ro_guard.legacy_gear_hints (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null,
  pending boolean not null
);
revoke all on ro_guard.legacy_gear_hints from public,anon,authenticated;

-- The compact account can contain a slot placeholder just like an inline one.
alter table ro_guard.cloud_save_heads drop constraint if exists ro_bag_metadata;
alter table ro_guard.cloud_save_heads add constraint ro_bag_metadata check ((
  (bag_slots is null and bag_bytes is null) or
  (cardinality(bag_slots) between 1 and 512 and array_position(bag_slots,null) is null
   and bag_bytes>0 and coalesce(run_account,save#>'{data,ro-survivors.account.v1}')->'inventory'='[]'::jsonb)
) is true) not valid;

-- Respect an existing emergency switch. Fresh installs can negotiate the
-- compact protocol immediately, including on saves not yet migrated.
create table if not exists ro_guard.run_sync (
  singleton boolean primary key default true check (singleton), enabled boolean not null default true
);
-- Switching this off only affects the next separation of account data.
-- Existing checkpoints remain readable without rewriting every player.
alter table ro_guard.run_sync add column if not exists bundle_full_bag boolean not null default true;
insert into ro_guard.run_sync(enabled) values(true) on conflict do nothing;
revoke all on ro_guard.run_sync from public,anon,authenticated;

-- Independent global gates for cloud clients and the physical row conversion.
-- No accumulated credit after idle time, and no waiting on another player.
create table if not exists ro_guard.gear_rollout (
  stage text primary key check (stage in ('admit','pack')),
  interval_ms integer not null default 1000 check(interval_ms between 1 and 86400000),
  enabled boolean not null default true,
  next_at timestamptz not null default '-infinity'
);
-- Keep legacy admission pacing independent of physical storage. Reapplying
-- this release also pauses sites where the earlier rollout enabled packing.
alter table ro_guard.gear_rollout add column if not exists active_owner uuid;
alter table ro_guard.gear_rollout add column if not exists active_until timestamptz;
insert into ro_guard.gear_rollout(stage,enabled,interval_ms) values('admit',true,5000)
  on conflict(stage) do update set interval_ms=5000 where gear_rollout.interval_ms<5000;
insert into ro_guard.gear_rollout(stage,enabled) values('pack',false)
  on conflict(stage) do update set enabled=false where gear_rollout.enabled;
revoke all on ro_guard.gear_rollout from public,anon,authenticated;

create or replace function ro_guard.take_gear_slot(kind text) returns boolean
language plpgsql set search_path='' as $$
begin
  perform 1 from ro_guard.gear_rollout where stage=kind and enabled and next_at<=clock_timestamp()
    for update skip locked;
  if not found then return false; end if;
  update ro_guard.gear_rollout set next_at=clock_timestamp()+interval_ms*interval '1 millisecond'
    where stage=kind;
  return true;
end;
$$;

-- Match bagCount() on the client. Only UIDs actually in the inventory count
-- as worn. A stale slot or two heroes referencing the same UID must not
-- artificially reduce the bag size.
create or replace function ro_guard.unequipped_count(inventory jsonb, heroes jsonb)
returns integer language plpgsql immutable set search_path='' as $$
begin
  if not exists(select from jsonb_array_elements(heroes) hero
      where jsonb_typeof(hero->'equipped')='object' and hero->'equipped'<>'{}'::jsonb) then
    return jsonb_array_length(inventory);
  end if;
  -- Index into the validated array to avoid materializing all item payloads.
  -- The client compares UIDs strictly, so keep the original JSON types.
  return (select count(*) from generate_series(0,jsonb_array_length(inventory)-1) as entries(pos)
    where inventory->pos->'uid' not in (
      select slot.value from jsonb_array_elements(heroes) hero
      cross join lateral jsonb_each(case when jsonb_typeof(hero->'equipped')='object'
        then hero->'equipped' else '{}'::jsonb end) slot where jsonb_typeof(slot.value)='string'
    ));
end;
$$;
revoke all on function ro_guard.unequipped_count(jsonb,jsonb) from public,anon,authenticated;

-- Official login checks only this player's bag, without taking a play
-- lease, consuming a migration slot, or transmitting any inventory data.
create or replace function public.ro_cloud_bag_over_limit() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((
    select case
      when h.bag_slots is not null then false -- legacy split bags fit in 512
      when h.bag_unworn is not null then h.bag_unworn > 1000
      when h.gear_pending then true
      -- A bundled checkpoint was created only for exactly 1,000 unworn items.
      when jsonb_typeof(h.run_account)='array' then false
      -- Unclassified legacy saves and bags with existing storage can lack
      -- the cached count. Never count warehouse, reserve or worn items.
      when jsonb_array_length(coalesce(h.run_account,h.save#>'{data,ro-survivors.account.v1}')->'inventory') <= 1000 then false
      when jsonb_array_length(coalesce(h.run_account,h.save#>'{data,ro-survivors.account.v1}')->'inventory') > 1200 then true
      else ro_guard.unequipped_count(
        coalesce(h.run_account,h.save#>'{data,ro-survivors.account.v1}')->'inventory',
        h.save#>'{data,ro-survivors.characters.v1}') > 1000
    end from ro_guard.cloud_save_heads h where h.owner_id=public.ro_cloud_actor()
  ),false);
$$;
revoke all on function public.ro_cloud_bag_over_limit() from public,anon,authenticated;
grant execute on function public.ro_cloud_bag_over_limit() to authenticated;

-- The normal writer classifies every size, including oversized accounts
-- and already migrated heads. A renewal can read just the flag and version.
create or replace function ro_guard.gear_claim(claim jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare
  actor uuid := public.ro_cloud_actor();
  rev uuid;
  pending boolean;
  gate ro_guard.gear_rollout%rowtype;
begin
  if claim ? 'run_sync' then claim := claim || '{"run_storage":1}'; end if;
  select h.revision, h.gear_pending into rev,pending
    from ro_guard.cloud_save_heads h where h.owner_id=actor;
  if not found then return claim; end if;
  if pending is null then
    select c.pending into pending from ro_guard.legacy_gear_hints c
      where c.owner_id=actor and c.revision=rev;
    if not found then
      select case
        when h.bag_slots is not null or h.bag_unworn<=1000 then false
        when jsonb_typeof(h.run_account)='array' or
          h.save->'data' ?| array['ro-survivors.warehouse.v1','ro-survivors.reserve.v1'] then false
        when h.bag_unworn is not null then true
        when jsonb_array_length(coalesce(h.run_account,h.save#>'{data,ro-survivors.account.v1}')->'inventory') <= 1000
          then false
        when jsonb_array_length(coalesce(h.run_account,h.save#>'{data,ro-survivors.account.v1}')->'inventory') > 1200
          then true
        else coalesce(ro_guard.unequipped_count(
          coalesce(h.run_account,h.save#>'{data,ro-survivors.account.v1}')->'inventory',
          h.save#>'{data,ro-survivors.characters.v1}') > 1000,false)
      end into pending from ro_guard.cloud_save_heads h where h.owner_id=actor and h.revision=rev;
      if not found then return claim || '{"defer_gear":true}'; end if;
      insert into ro_guard.legacy_gear_hints values(actor,rev,pending)
        on conflict (owner_id) do update set revision=excluded.revision,pending=excluded.pending;
    end if;
  end if;
  if not pending then return claim; end if;
  -- One outstanding invitation. A tab that never commits (including a
  -- legacy client) cannot hold the queue forever by renewing its lease.
  select * into gate from ro_guard.gear_rollout where stage='admit' and enabled
    and (active_owner=actor and active_until>clock_timestamp() or
         next_at<=clock_timestamp() and (active_owner is null or active_until<=clock_timestamp()))
    for update skip locked;
  if not found then return claim || '{"defer_gear":true}'; end if;
  if gate.active_owner=actor and gate.active_until>clock_timestamp() then return claim; end if;
  update ro_guard.gear_rollout set active_owner=actor,active_until=clock_timestamp()+interval '60 seconds',
    next_at=clock_timestamp()+interval_ms*interval '1 millisecond' where stage='admit';
  return claim;
end;
$$;
revoke all on function ro_guard.take_gear_slot(text),ro_guard.gear_claim(jsonb) from public,anon,authenticated;

-- Slot IDs are local to a save. They are independent of display order and
-- player-provided UIDs (which can be duplicated in legitimate old backups).
create table if not exists ro_guard.cloud_bag_items (
  owner_id uuid not null references ro_guard.cloud_save_heads(owner_id) on delete cascade
    deferrable initially deferred,
  slot smallint not null check (slot between 1 and 512),
  item jsonb not null check (jsonb_typeof(item)='object'),
  primary key(owner_id,slot)
);
alter table ro_guard.cloud_bag_items enable row level security;
drop policy if exists ro_read_own_bag on ro_guard.cloud_bag_items;
create policy ro_read_own_bag on ro_guard.cloud_bag_items for select to authenticated
  using (owner_id=(select auth.uid()) and (select auth.jwt())->>'is_anonymous' is distinct from 'true');
revoke all on ro_guard.cloud_bag_items,ro_guard.cloud_save_heads from public,anon,authenticated;
grant select on ro_guard.cloud_bag_items,ro_guard.cloud_save_heads to authenticated;

-- Preserve the REST read contract, including the shape of old saves and
-- handoff snapshots. A missing row must never look like an empty bag.
create or replace view public.ro_cloud_saves with (security_invoker=true) as
  select h.owner_id,h.revision,h.updated_at,
    case when h.bag_slots is null and h.run_account is null then h.save
      when jsonb_typeof(h.run_account)='array' then
        jsonb_set(h.save,'{data}',(h.save->'data') || (h.run_account->0))
      when h.bag_slots is null then jsonb_set(h.save,'{data,ro-survivors.account.v1}',h.run_account)
      else jsonb_set(h.save,'{data,ro-survivors.account.v1}',jsonb_set(
        coalesce(h.run_account,h.save#>'{data,ro-survivors.account.v1}'),'{inventory}',(
        select to_jsonb(array_agg(i.item order by p.n))
        from unnest(h.bag_slots) with ordinality p(slot,n)
        join ro_guard.cloud_bag_items i on i.owner_id=h.owner_id and i.slot=p.slot
        having count(*)=cardinality(h.bag_slots)
      )))
    end as save
  from ro_guard.cloud_save_heads h;
revoke all on public.ro_cloud_saves from public,anon,authenticated;
grant select on public.ro_cloud_saves to authenticated;
do $$
begin
  if exists(select from pg_roles where rolname='service_role') then
    grant select on ro_guard.cloud_save_heads,ro_guard.cloud_bag_items,public.ro_cloud_saves to service_role;
  end if;
end;
$$;

-- Existing guild installations may already have a newer XP curve. Preserve
-- their rules and compare against the reconstructed save for replay checks.
do $$
declare
  expedition regprocedure := to_regprocedure('ro_guard.guild_expedition_xp()');
  body text;
  before_clause text := $old$save->'data'=new.save->'data'$old$;
  after_clause text := $new$save->'data'=(select s.save->'data' from public.ro_cloud_saves s where s.owner_id=new.owner_id)$new$;
begin
  if expedition is not null then
    body := pg_get_functiondef(expedition);
    if strpos(body,before_clause)>0 then
      execute replace(body,before_clause,after_clause);
    elsif strpos(body,'from public.ro_cloud_saves s where s.owner_id=new.owner_id')=0 then
      raise exception 'Unknown guild expedition rules. Check the history comparison before migrating.';
    end if;
  end if;
end;
$$;

-- Expand a patch against the slot numbers first. The same validator checks
-- the base, bounds and single use of every original position. An object in
-- the resulting plan is a literal item. An integer is an unchanged slot.
create or replace function ro_guard.prepare_bag() returns trigger
language plpgsql set search_path='' as $$
declare
  path constant text[] := '{data,ro-survivors.account.v1,inventory}';
  patch jsonb := new.save#>path;
  plan jsonb;
  bag jsonb;
begin
  new.bag_bytes := null;
  new.bag_slots := null;
  -- Inline predecessors are already handled by split_warehouse.
  if old.bag_slots is null or jsonb_typeof(patch) is distinct from 'object' then return new; end if;
  if current_setting('ro_guard.save_operation',true) in ('manual','restore') or old.owner_id<>new.owner_id then
    raise sqlstate 'PT422' using message='Invalid inventory';
  end if;
  plan := ro_guard.apply_bag_delta(to_jsonb(old.bag_slots),old.revision,patch);
  if not patch ? 'parts' then
    new.bag_bytes := old.bag_bytes;
    new.bag_slots := old.bag_slots;
    new.save := jsonb_set(new.save,path,'[]');
    return new;
  end if;
  select array_agg(i.slot order by p.n), to_jsonb(array_agg(coalesce(i.item,p.entry) order by p.n))
    into new.bag_slots,bag
    from jsonb_array_elements(plan) with ordinality p(entry,n)
    left join ro_guard.cloud_bag_items i on i.owner_id=old.owner_id
      and i.slot=case when jsonb_typeof(p.entry)='number' then p.entry::smallint end;
  new.save := jsonb_set(new.save,path,bag);
  return new;
end;
$$;
revoke all on function ro_guard.prepare_bag() from public,anon,authenticated;
create or replace trigger ro_000_bag before update of save on ro_guard.cloud_save_heads
  for each row when (new.run_account is null) execute function ro_guard.prepare_bag();

-- Run after ro_asset_check. At this point every incoming item has passed
-- structural validation. Reuse equal items once each, including duplicates.
create or replace function ro_guard.pack_bag() returns trigger
language plpgsql set search_path='' as $$
declare
  path constant text[] := '{data,ro-survivors.account.v1,inventory}';
  roster constant text[] := '{data,ro-survivors.characters.v1}';
  bag jsonb := new.save#>path;
  n integer := coalesce(jsonb_array_length(bag),0);
  slots smallint[];
  used boolean[] := array_fill(false,array[512]);
  available integer := 1;
  freed smallint[] := '{}';
  allocation integer := 0;
  changed integer[] := '{}';
  pos integer;
begin
  -- A verified reference to the unchanged bag keeps both metadata columns.
  if new.bag_bytes is not null then return new; end if;
  -- The validator and both delta expanders have already run. Only an
  -- ordinary save can change inventory or worn UIDs. A run-only update
  -- skips this trigger and inherits the count on the same locked row.
  new.bag_unworn := null;
  if n<=1000 and new.save#>'{data,ro-survivors.warehouse.v1}' is null then
    -- Avoid fetching a toasted account just to rule out a migration.
    -- A warehouse reference would require the exact count for bundling.
    new.bag_unworn := -1;
  elsif n between 1001 and 1200 then
    if tg_op='UPDATE' and old.bag_unworn>=0
       and jsonb_path_query_array(old.save#>roster,'$[*].equipped') =
           jsonb_path_query_array(new.save#>roster,'$[*].equipped')
       and bag = (case
         when old.run_account is null then old.save#>path
         when jsonb_typeof(old.run_account)='array' then old.run_account#>'{0,ro-survivors.account.v1,inventory}'
         else old.run_account->'inventory' end) then
      new.bag_unworn := old.bag_unworn;
    else
      new.bag_unworn := ro_guard.unequipped_count(bag,new.save#>roster);
    end if;
  end if;
  new.gear_pending := (n>1200 or coalesce(new.bag_unworn>1000,false))
    and not (new.save->'data' ?| array['ro-survivors.warehouse.v1','ro-survivors.reserve.v1']);
  if tg_op='UPDATE' and old.gear_pending is null then
    delete from ro_guard.legacy_gear_hints where owner_id=new.owner_id;
  end if;
  if not new.gear_pending and tg_op='UPDATE' and old.gear_pending is distinct from false then
    update ro_guard.gear_rollout set active_owner=null,active_until=null,
      next_at=clock_timestamp()+interval_ms*interval '1 millisecond'
      where stage='admit' and active_owner=new.owner_id;
  end if;
  -- The old 512-slot table remains readable. Never expand it just because
  -- the wire format can carry 1,200 items. Rejoin an existing split bag
  -- on its next material edit, after validation and any history snapshot.
  if n not between 1 and 512 or
      (old.bag_slots is not null and not exists(
        select from ro_guard.gear_rollout where stage='pack' and enabled)) then
    new.bag_slots := null;
    if old.bag_slots is not null then
      delete from ro_guard.cloud_bag_items where owner_id=new.owner_id;
    end if;
    return new;
  end if;
  -- An existing inline bag stays completely readable and patchable when
  -- another player is being converted. Retry on its next ordinary write.
  if old.bag_slots is null then
    -- Do not create hundreds of rows in the same write that first moves
    -- an oversized legacy account into the vault. Keep the small remainder
    -- inline for one revision. Its next delta still uses the same base.
    if tg_op='UPDATE' and not (old.save->'data' ?| array['ro-survivors.warehouse.v1','ro-survivors.reserve.v1'])
        and (new.save->'data' ?| array['ro-survivors.warehouse.v1','ro-survivors.reserve.v1'])
        and jsonb_array_length(coalesce(old.run_account,old.save#>'{data,ro-survivors.account.v1}')->'inventory')>1000 then
      return new;
    end if;
    if not ro_guard.take_gear_slot('pack') then return new; end if;
    -- No slot exists for this locked head. Insert the first batch without
    -- speculative upserts, and let a broken invariant abort the transaction.
    insert into ro_guard.cloud_bag_items(owner_id,slot,item)
      select new.owner_id,idx,bag->(idx-1) from generate_series(1,n) idx;
    new.bag_slots := array(select idx::smallint from generate_series(1,n) idx);
    new.bag_bytes := octet_length(bag::text)-2;
    new.save := jsonb_set(new.save,path,'[]');
    return new;
  end if;
  if new.bag_slots is not null then
    slots := new.bag_slots;
  else
    select array_agg(b.slot order by a.n) into slots
      from (select g.n,g.item,row_number() over(partition by g.item order by g.n) as occurrence
            from jsonb_array_elements(bag) with ordinality g(item,n)) a
      left join (select i.slot,i.item,row_number() over(partition by i.item order by i.slot) as occurrence
                 from ro_guard.cloud_bag_items i where i.owner_id=new.owner_id) b using(item,occurrence);
  end if;
  for pos in 1..n loop
    if slots[pos] is null then changed := array_append(changed,pos);
    else used[slots[pos]] := true;
    end if;
  end loop;
  -- Reuse vacated rows before allocating new ones. Even in a sparse bag,
  -- a single refinement then needs one UPDATE and no INSERT or DELETE.
  if old.bag_slots is not null and (cardinality(old.bag_slots)>n or cardinality(changed)>0) then
    foreach pos in array old.bag_slots loop
      if not used[pos] then freed := array_append(freed,pos); end if;
      used[pos] := true;
    end loop;
  end if;
  if cardinality(changed)>0 then
    foreach pos in array changed loop
      allocation := allocation+1;
      if allocation<=cardinality(freed) then
        slots[pos] := freed[allocation];
      else
        while used[available] loop available:=available+1; end loop;
        slots[pos] := available;
        available := available+1;
      end if;
    end loop;
    insert into ro_guard.cloud_bag_items(owner_id,slot,item)
      select new.owner_id,slots[idx],bag->(idx-1) from unnest(changed) idx
      on conflict(owner_id,slot) do update set item=excluded.item
      where cloud_bag_items.item is distinct from excluded.item;
  end if;
  if cardinality(freed)>allocation then
    delete from ro_guard.cloud_bag_items where owner_id=new.owner_id
      and slot=any(freed[allocation+1:cardinality(freed)]);
  end if;
  new.bag_slots := slots;
  new.bag_bytes := octet_length(bag::text)-2;
  new.save := jsonb_set(new.save,path,'[]');
  return new;
end;
$$;
revoke all on function ro_guard.pack_bag() from public,anon,authenticated;
create or replace trigger ro_bag_pack before insert or update of save on ro_guard.cloud_save_heads
  for each row when (new.run_account is null) execute function ro_guard.pack_bag();

-- Run updates are validated by commit_progress under the same lease lock.
create or replace trigger ro_00_warehouse before insert or update of save on ro_guard.cloud_save_heads
  for each row when (new.run_account is null) execute function ro_guard.split_warehouse();
create or replace trigger ro_asset_check before insert or update of save on ro_guard.cloud_save_heads
  for each row when (new.run_account is null) execute function ro_guard.validate_save();

-- Keep privileged SQL maintenance and fixture imports working. No player
-- role can write through this view or access the private schema.
create or replace function ro_guard.write_cloud_save() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into ro_guard.cloud_save_heads(owner_id,revision,updated_at,save)
      values(new.owner_id,coalesce(new.revision,gen_random_uuid()),coalesce(new.updated_at,statement_timestamp()),new.save)
      returning revision,updated_at into new.revision,new.updated_at;
  elsif tg_op='DELETE' then
    delete from ro_guard.cloud_save_heads where owner_id=old.owner_id and revision=old.revision;
    if not found then raise serialization_failure; end if;
    return old;
  else
    update ro_guard.cloud_save_heads set save=new.save,run_account=null,run_account_bytes=null
      where owner_id=old.owner_id and revision=old.revision and owner_id=new.owner_id
      returning revision,updated_at into new.revision,new.updated_at;
    if not found then raise serialization_failure; end if;
  end if;
  return new;
end;
$$;
revoke all on function ro_guard.write_cloud_save() from public,anon,authenticated;
create or replace trigger ro_write_cloud_save instead of insert or update or delete on public.ro_cloud_saves
  for each row execute function ro_guard.write_cloud_save();

-- Preserve the lock order, ownership and retention policy of the original
-- writer. Lock only the compact row. Read a full snapshot for history or
-- for equality comparison with a complete upload, never for a patch alone.
create or replace function ro_guard.ro_cloud_commit(
  p_lease uuid, p_revision uuid, p_save jsonb default null,
  p_restore uuid default null, p_manual boolean default false
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := public.ro_cloud_actor();
  previous ro_guard.cloud_save_heads%rowtype;
  next_save jsonb := p_save;
  head jsonb;
  snapshot jsonb;
begin
  perform 1 from public.ro_cloud_leases where owner_id = actor
    and session_id = (auth.jwt()->>'session_id')::uuid
    and lease_id = p_lease and expires_at > clock_timestamp() for update;
  if not found then return '{"locked":true}'::jsonb; end if;

  select * into previous from ro_guard.cloud_save_heads where owner_id = actor for update;
  if previous.revision is distinct from p_revision then return '{"conflict":true}'::jsonb; end if;
  if p_restore is not null then
    select save into next_save from public.ro_cloud_history
      where owner_id = actor and revision = p_restore;
    if not found then return '{"conflict":true}'::jsonb; end if;
  end if;
  if previous.revision is null then
    insert into ro_guard.cloud_save_heads (owner_id, save) values (actor, next_save)
      returning jsonb_build_object('revision',revision,'updated_at',updated_at) into head;
    return head;
  end if;

  -- Ignore timestamps in an otherwise identical upload.
  if previous.bag_slots is null and previous.run_account is null then
    snapshot := previous.save;
  elsif jsonb_typeof(next_save#>'{data,ro-survivors.account.v1,inventory}')='array' then
    select save into snapshot from public.ro_cloud_saves where owner_id=actor;
  end if;
  if snapshot->'data' = next_save->'data' then
    return jsonb_build_object('revision',previous.revision,'updated_at',previous.updated_at);
  end if;
  if p_restore is not null or p_manual or not exists (
    select 1 from public.ro_cloud_history where owner_id = actor
      and archived_at > clock_timestamp() - interval '5 minutes'
  ) then
    if snapshot is null then
      select save into snapshot from public.ro_cloud_saves where owner_id=actor;
    end if;
    insert into public.ro_cloud_history (owner_id, revision, updated_at, save)
      values (actor, previous.revision, previous.updated_at, snapshot)
      on conflict (owner_id, revision) do nothing;
    delete from public.ro_cloud_history where owner_id = actor and revision in (
      select revision from public.ro_cloud_history where owner_id = actor
      order by archived_at desc, revision desc offset 10
    );
  end if;
  update ro_guard.cloud_save_heads set save = next_save,run_account=null,run_account_bytes=null where owner_id = actor
    returning jsonb_build_object('revision',revision,'updated_at',updated_at) into head;
  return head;
end;
$$;

revoke all on function ro_guard.ro_cloud_commit(uuid,uuid,jsonb,uuid,boolean) from public,anon,authenticated;

-- Store the complete predecessor in both storage modes, on the same
-- cadence and with the same retention as the original automatic writer.
create or replace function ro_guard.archive_progress(actor uuid) returns void
language plpgsql set search_path='' as $$
begin
  if not exists(select from public.ro_cloud_history where owner_id=actor
      and archived_at>clock_timestamp()-interval '5 minutes') then
    insert into public.ro_cloud_history(owner_id,revision,updated_at,save)
      select owner_id,revision,updated_at,save from public.ro_cloud_saves where owner_id=actor
      on conflict (owner_id,revision) do nothing;
    delete from public.ro_cloud_history where owner_id=actor and revision in (
      select revision from public.ro_cloud_history where owner_id=actor
      order by archived_at desc,revision desc offset 10);
  end if;
end;
$$;

-- A checkpoint may omit the account and unchanged storage references.
-- Only run keys may change. A settlement, legacy stash, server adjustment or
-- warning goes through the ordinary full path, never a partial acceptance.
create or replace function ro_guard.commit_progress(token uuid, base_revision uuid, payload jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare
  actor uuid := public.ro_cloud_actor();
  prev ro_guard.cloud_save_heads%rowtype;
  prior jsonb;
  account jsonb;
  account_bytes integer;
  bundle boolean;
  refs jsonb := '{}';
  storage_keys constant text[] := array['ro-survivors.warehouse.v1','ro-survivors.reserve.v1'];
  prior_doc jsonb;
  run_keys text[];
  storage_key text;
  storage_ref jsonb;
  storage_bytes integer;
  body jsonb;
  doc jsonb;
  head jsonb;
begin
  perform 1 from public.ro_cloud_leases where owner_id=actor
    and session_id=(auth.jwt()->>'session_id')::uuid and lease_id=token
    and expires_at>clock_timestamp() for update;
  if not found then return '{"locked":true}'; end if;
  select * into prev from ro_guard.cloud_save_heads where owner_id=actor for update;
  if not found or prev.revision is distinct from base_revision then return '{"conflict":true}'; end if;
  if payload->>'format' is distinct from 'ro-survivors-run-v1' then
    raise sqlstate 'PT422' using message='Invalid save format';
  end if;
  body := payload->'body';
  doc := body->'data';
  select bundle_full_bag into bundle from ro_guard.run_sync where enabled;
  if not found then return '{"full":true}'; end if;

  if jsonb_typeof(doc) is distinct from 'object' or doc ? 'ro-survivors.account.v1'
      or jsonb_typeof(body->'uploadId') is distinct from 'string'
      or jsonb_typeof(body->'exportedAt') is distinct from 'string' then
    return '{"full":true}';
  end if;
  run_keys := array(select k from jsonb_object_keys(doc) k where k like 'ro-survivors.run.v1.%');
  if cardinality(run_keys)=0 then return '{"full":true}'; end if;
  if prev.run_account is null then
    -- First checkpoint after a full write. Verify the original and its
    -- lossless round trip before separating anything, including unknown keys.
    account := prev.save#>'{data,ro-survivors.account.v1}';
    if jsonb_typeof(account) is distinct from 'object' then return '{"full":true}'; end if;
    begin
      account_bytes := ro_guard.checked_backup_bytes(prev.save);
    exception when sqlstate 'PT422' or data_exception then return '{"full":true}';
    end;
    prior := prev.save#-'{data,ro-survivors.account.v1}';
    if jsonb_set(prior,'{data,ro-survivors.account.v1}',account) is distinct from prev.save then
      return '{"full":true}';
    end if;
    account_bytes := account_bytes-octet_length(prior::text);
  else
    prior := prev.save;
    account_bytes := prev.run_account_bytes;
  end if;
  prior_doc := prior->'data';
  -- Most checkpoints have no inline storage keys on either side. In that
  -- case the body is already complete. Check both sides so an omitted or
  -- newly supplied reference still goes through the normal comparison.
  if prior_doc ?| storage_keys or doc ?| storage_keys then
    -- Only immutable, already-validated references may be retained here.
    -- A changed storage list goes through the ordinary writer instead.
    foreach storage_key in array storage_keys loop
      storage_ref := prior_doc->storage_key;
      if storage_ref is null then
        -- The normal request omits both keys. Only fetch a previously bundled
        -- reference if an older client explicitly supplied one.
        if doc ? storage_key then
          if doc->storage_key is distinct from prev.run_account->0->storage_key then
            return '{"full":true}';
          end if;
          doc := doc-storage_key;
        end if;
        continue;
      end if;
      if jsonb_typeof(storage_ref)<>'object' then return '{"full":true}'; end if;
      if not doc ? storage_key then
        doc := jsonb_set(doc,array[storage_key],storage_ref);
      end if;
      if prev.run_account is null then
        select encoded_size into storage_bytes from public.ro_cloud_warehouse_segments
          where owner_id=actor and digest=storage_ref->>'digest';
        if not found then return '{"full":true}'; end if;
        account_bytes := account_bytes + greatest(0,storage_bytes-octet_length(storage_ref::text));
        refs := refs || jsonb_build_object(storage_key,storage_ref);
      end if;
    end loop;
    body := jsonb_set(body,'{data}',doc);
  end if;
  if prev.run_account is null then account_bytes := account_bytes + coalesce(prev.bag_bytes,0); end if;
  if ro_guard.checked_backup_bytes(body)+account_bytes>16777216 then
    raise sqlstate 'PT422' using message='Invalid save format';
  end if;
  -- Remove just the incoming run keys from BOTH documents. Any previous
  -- run missing from the request remains on the right and forces a full
  -- save, as does any other change to the roster, stash or unknown fields.
  if (body-array['data','uploadId','exportedAt']) is distinct from
       (prior-array['data','uploadId','exportedAt'])
      or (doc-run_keys) is distinct from (prior_doc-run_keys)
      or exists(select from jsonb_array_elements(doc->'ro-survivors.characters.v1') c
          where c ?| array['inventory','kafra','dust','cards','materials','jewels','unlocks']
            or (c->>'level')::numeric>99) then
    return '{"full":true}';
  end if;
  if doc=prior_doc then
    return jsonb_build_object('revision',prev.revision,'updated_at',prev.updated_at);
  end if;
  begin
    perform ro_guard.audit_assets(actor,doc,prior_doc,false);
  exception when sqlstate 'PT422' or data_exception then
    return '{"full":true}';
  end;
  perform ro_guard.archive_progress(actor);
  -- Only the first checkpoint after an ordinary write needs a capacity
  -- check. A subsequent checkpoint cannot change equipment or storage.
  -- A one-element array distinguishes the retained data fields from every
  -- legacy account object, including ones with unknown properties.
  if bundle and prev.run_account is null and prev.bag_slots is null
      and refs ? 'ro-survivors.warehouse.v1'
      and coalesce(refs#>>'{ro-survivors.reserve.v1,count}','0')='0'
      and jsonb_array_length(account->'inventory') between 1000 and 1200
      and coalesce(nullif(prev.bag_unworn,-1),ro_guard.unequipped_count(
        account->'inventory',doc->'ro-survivors.characters.v1'))=1000 then
    account := jsonb_build_array(jsonb_build_object('ro-survivors.account.v1',account) || refs);
    -- Two nonempty JSONB objects join with ", " replacing the braces of
    -- the second one. Count the omitted fields in the portable 16 MiB limit.
    account_bytes := account_bytes + octet_length(refs::text);
    body := body#-'{data,ro-survivors.warehouse.v1}'#-'{data,ro-survivors.reserve.v1}';
  end if;
  if prev.gear_pending is null then
    delete from ro_guard.legacy_gear_hints where owner_id=actor and revision=prev.revision
      returning pending into prev.gear_pending;
  end if;
  -- The original revision trigger advances the one authoritative version.
  -- Leave the large toasted account column untouched on subsequent saves.
  if prev.run_account is null then
    update ro_guard.cloud_save_heads set save=body,gear_pending=prev.gear_pending,run_account=account,run_account_bytes=account_bytes
      where owner_id=actor returning jsonb_build_object('revision',revision,'updated_at',updated_at) into head;
  else
    update ro_guard.cloud_save_heads set save=body,gear_pending=prev.gear_pending where owner_id=actor
      returning jsonb_build_object('revision',revision,'updated_at',updated_at) into head;
  end if;
  return head;
end;
$$;
revoke all on function ro_guard.archive_progress(uuid),
  ro_guard.commit_progress(uuid,uuid,jsonb)
  from public, anon, authenticated;
-- After changing this file, run: node scripts/database-schema.mjs update
insert into ro_guard.schema_versions(file,version)
  values ('cloud-bag.sql',3) -- fingerprint 4e97f2a927a3
  on conflict (file) do update set version=excluded.version;

notify pgrst, 'reload schema';
commit;
