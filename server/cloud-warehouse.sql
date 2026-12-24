-- Apply after game-security.sql and save-rejections.sql. Safe to reapply.
-- The existing commit RPC locks the lease and matches the expected save
-- revision before any storage change. History stores immutable references.
begin;
set local lock_timeout='3s';

-- A version consists of immutable, ordered segments. A large initial
-- migration is one segment. Append-only updates reuse the previous segments
-- and batch up to 128 items in the tail to bound the length of the index.
create table if not exists public.ro_cloud_warehouse_segments (
  owner_id uuid not null references auth.users(id) on delete cascade,
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  item_count integer not null,
  encoded_size integer not null,
  parents text[] not null,
  items jsonb not null check (jsonb_typeof(items)='array'),
  tail_count integer generated always as (jsonb_array_length(items)) stored,
  primary key(owner_id,digest)
);
-- The offsets belong to this version, never to its shared parents.
alter table public.ro_cloud_warehouse_segments
  add column if not exists omitted integer[] not null default '{}',
  add column if not exists removal_base text,
  add column if not exists removal_offsets integer[];
alter table public.ro_cloud_warehouse_segments enable row level security;
revoke all on public.ro_cloud_warehouse_segments from public, anon, authenticated;
grant select on public.ro_cloud_warehouse_segments to authenticated;
drop policy if exists ro_read_own_warehouse on public.ro_cloud_warehouse_segments;
create policy ro_read_own_warehouse on public.ro_cloud_warehouse_segments for select to authenticated
  using (owner_id=(select auth.uid()) and (select auth.jwt())->>'is_anonymous' is distinct from 'true');

-- Downloads, restores and full-version comparisons need the assembled list.
-- Keep the owner's RLS policy in force when accessed via PostgREST.
create or replace view public.ro_cloud_warehouses with (security_invoker=true) as
  select w.owner_id,w.digest,w.item_count,
    case when cardinality(w.parents)=0 then w.items else (
      select to_jsonb(array_agg(piece.item order by part.n,piece.i))
        from (
          select s.items, p.n, sum(s.tail_count) over (order by p.n) - s.tail_count as start_at
          from unnest(array_append(w.parents,w.digest)) with ordinality p(id,n)
          join public.ro_cloud_warehouse_segments s on s.owner_id=w.owner_id and s.digest=p.id
        ) part
        cross join lateral jsonb_array_elements(part.items) with ordinality piece(item,i)
        where not exists (select from unnest(w.omitted) o(pos) where o.pos=part.start_at+piece.i-1)
    ) end as items
    from public.ro_cloud_warehouse_segments w;
revoke all on public.ro_cloud_warehouses from public, anon, authenticated;
grant select on public.ro_cloud_warehouses to authenticated;

-- Only the current version's physical offsets are authoritative. Keep the
-- ranges between them, without returning withdrawn items to the client.
-- The path is built exclusively from integer offsets, never item contents.
create or replace function ro_guard.warehouse_slice(items jsonb, first_pos integer, omitted integer[])
returns jsonb language plpgsql immutable strict set search_path='' as $$
declare
  n integer := jsonb_array_length(items);
  ranges text;
begin
  if n=0 or cardinality(omitted)=0 or omitted[1]>=first_pos+n
     or omitted[cardinality(omitted)]<first_pos then return items; end if;
  select string_agg(lo::text || ' to ' || (pos-1)::text, ',' order by pos)
    into ranges
    from (
      select pos,lag(pos,1,-1) over (order by pos)+1 as lo
      from (
        select i-first_pos as pos from unnest(omitted) i where i>=first_pos and i<first_pos+n
        union all select n
      ) cuts
    ) spans where lo<pos;
  if ranges is null then return '[]'::jsonb; end if;
  return jsonb_path_query_array(items,('$['||ranges||']')::jsonpath);
end;
$$;
revoke all on function ro_guard.warehouse_slice(jsonb,integer,integer[]) from public,anon;
grant execute on function ro_guard.warehouse_slice(jsonb,integer,integer[]) to authenticated;

-- One version and one response even for a long chain. Serialize whole
-- blocks directly, without expanding every item and rebuilding a JSONB
-- array. No extra snapshot, index or background write is required.
create or replace view public.ro_cloud_warehouse_parts with (security_invoker=true) as
  select w.owner_id,w.digest,
    case when cardinality(w.parents)=0 then json_build_array(w.items) else (
      select json_agg(case when cardinality(w.omitted)=0 then part.items
        else ro_guard.warehouse_slice(part.items,part.first_pos,w.omitted) end order by part.n)
      from (
        select s.items,p.n,(sum(s.tail_count) over (order by p.n)-s.tail_count)::integer as first_pos
        from unnest(array_append(w.parents,w.digest)) with ordinality p(id,n)
        join public.ro_cloud_warehouse_segments s on s.owner_id=w.owner_id and s.digest=p.id
      ) part
      having count(*)=cardinality(w.parents)+1
    ) end as parts
  from public.ro_cloud_warehouse_segments w;
revoke all on public.ro_cloud_warehouse_parts from public,anon,authenticated;
grant select on public.ro_cloud_warehouse_parts to authenticated;

-- Advertise support only after installation. Other sites keep self-contained
-- backups until the database understands storage references.
do $$
begin
  if to_regprocedure('ro_guard.ro_cloud_claim(uuid,uuid)') is null then
    alter function public.ro_cloud_claim(uuid,uuid) set schema ro_guard;
  end if;
end;
$$;
revoke all on function ro_guard.ro_cloud_claim(uuid,uuid) from public,anon,authenticated;
create or replace function public.ro_cloud_claim(p_device uuid,p_previous uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  claim jsonb := ro_guard.ro_cloud_claim(p_device,p_previous);
begin
  if claim ? 'lease_id' then
    if to_regclass('ro_guard.run_sync') is not null then
      if exists(select from ro_guard.run_sync where enabled) then claim := claim || '{"run_sync":1}'; end if;
    end if;
    if to_regprocedure('ro_guard.use_full_text(uuid)') is not null then
      if ro_guard.use_full_text((claim->>'lease_id')::uuid) then claim := claim || '{"full_text":1}'; end if;
    end if;
    -- An existing run-only installation still owns the underlying table
    -- until cloud-bag.sql atomically installs the combined writer.
    if to_regclass('ro_guard.ro_cloud_saves') is null then
      claim := claim || '{"warehouse":true,"warehouseParts":true,"warehouseRemoval":true,"bagDelta":true,"gearDeltaLimit":1200}';
      if to_regprocedure('ro_guard.gear_claim(jsonb)') is not null then
        claim := ro_guard.gear_claim(claim);
      end if;
    end if;
  end if;
  return claim;
end;
$$;
revoke all on function public.ro_cloud_claim(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ro_cloud_claim(uuid,uuid) to authenticated;

-- The client names positions in the last acknowledged logical list. Reject
-- duplicates, out-of-order indices and non-integers before changing anything.
create or replace function ro_guard.warehouse_removals(raw jsonb, prior_count integer)
returns integer[] language plpgsql immutable set search_path='' as $$
declare
  entry jsonb;
  pos integer;
  last_pos integer := -1;
  cuts integer[] := '{}';
begin
  if raw is null then return cuts; end if;
  if jsonb_typeof(raw)<>'array' or jsonb_array_length(raw) not between 1 and 1200 then
    raise sqlstate 'PT422' using message='Invalid inventory';
  end if;
  for entry in select value from jsonb_array_elements(raw) loop
    if jsonb_typeof(entry)<>'number' or entry::text !~ '^[0-9]{1,7}$' then
      raise sqlstate 'PT422' using message='Invalid inventory';
    end if;
    pos := entry::text::integer;
    if pos<=last_pos or pos>=prior_count then
      raise sqlstate 'PT422' using message='Invalid inventory';
    end if;
    cuts := array_append(cuts,pos);
    last_pos := pos;
  end loop;
  return cuts;
end;
$$;

-- Used for compaction, conversion of inline legacy saves and digest conflicts.
create or replace function ro_guard.warehouse_without(gear jsonb, cuts integer[])
returns jsonb language sql immutable set search_path='' as $$
  select case when cardinality(cuts)=0 then gear else
    (select coalesce(jsonb_agg(item order by i),'[]'::jsonb)
      from jsonb_array_elements(gear) with ordinality g(item,i)
      where not exists(select from unnest(cuts) c(pos) where c.pos=g.i-1))
    end;
$$;

-- Resolve a sorted set of physical positions without expanding every parent.
create or replace function ro_guard.warehouse_pieces(player uuid, links text[], physical integer[])
returns setof jsonb language plpgsql stable set search_path='' as $$
declare
  segment record;
  start_at integer := 0;
  idx integer := 1;
  pieces jsonb;
begin
  -- Read only touched segments to maintain the portable save byte limit.
  -- Hold each one uncompressed for the whole batch of selected positions.
  for segment in
    select s.digest,s.tail_count from unnest(links) with ordinality p(id,n)
      join public.ro_cloud_warehouse_segments s on s.owner_id=player and s.digest=p.id
      order by p.n
  loop
    if physical[idx]<start_at+segment.tail_count then
      select s.items || '[]'::jsonb into pieces from public.ro_cloud_warehouse_segments s
        where s.owner_id=player and s.digest=segment.digest;
      while physical[idx]<start_at+segment.tail_count loop
        return next pieces->(physical[idx]-start_at);
        idx := idx+1;
      end loop;
    end if;
    exit when idx>cardinality(physical);
    start_at := start_at+segment.tail_count;
  end loop;
  if idx<=cardinality(physical) then raise sqlstate 'PT422' using message='Invalid inventory'; end if;
end;
$$;
revoke all on function ro_guard.warehouse_pieces(uuid,text[],integer[]) from public,anon,authenticated;

-- A withdrawal is a transfer, not a new drop. Only credit identical items
-- missing from the player's new storage version AND new to the active bag.
-- Read both versions from the database, including on full-list uploads.
create or replace function ro_guard.withdrawn_gear(player uuid, prior jsonb, doc jsonb, known_ids jsonb)
returns jsonb language sql stable set search_path='' as $$
  with changed as (
    select prior->k->>'digest' as before_id, doc->k->>'digest' as after_id
    from unnest(array['ro-survivors.warehouse.v1','ro-survivors.reserve.v1']) k
    -- A restore may predate storage entirely. Only an absent key denotes
    -- an empty list here. A restored inline array can still hold items.
    where prior->k->>'digest' is not null
      and (not doc ? k or prior->k->>'digest' <> doc->k->>'digest')
  ), cuts as (
    -- A pure withdrawal reuses every old segment. Read only new holes.
    -- For combined changes or compacted lists compare the actual versions.
    select n.parents, array(select pos from unnest(n.omitted) pos
      except select pos from unnest(o.omitted) pos order by 1) as positions
    from changed c
    join public.ro_cloud_warehouse_segments o on o.owner_id=player and o.digest=c.before_id
    join public.ro_cloud_warehouse_segments n on n.owner_id=player and n.digest=c.after_id
    where (select count(*) from changed)=1 and n.tail_count=0 and n.item_count<o.item_count
      and o.omitted <@ n.omitted
      and n.parents=case when o.tail_count>0 then array_append(o.parents,o.digest) else o.parents end
    union all
    -- Changed reserve blocks have new IDs. Read just the pieces removed
    -- from the exact predecessor, never an unverified list from the caller.
    select array_append(o.parents,o.digest),n.removal_offsets
    from changed c
    join public.ro_cloud_warehouse_segments o on o.owner_id=player and o.digest=c.before_id
    join public.ro_cloud_warehouse_segments n on n.owner_id=player and n.digest=c.after_id
    where (select count(*) from changed)=1 and n.removal_base=c.before_id
  ), full_versions as (
    select * from changed where not exists(select from cuts)
  ), removed as (
    select item from full_versions c join public.ro_cloud_warehouses w
      on w.owner_id=player and w.digest=c.before_id
      cross join lateral jsonb_array_elements(w.items) item
    except all
    select item from full_versions c join public.ro_cloud_warehouses w
      on w.owner_id=player and w.digest=c.after_id
      cross join lateral jsonb_array_elements(w.items) item
  ), returned as (
    select item from jsonb_array_elements(doc#>'{ro-survivors.account.v1,inventory}') item
      where not (known_ids ? (item->>'uid'))
    intersect
    (select item from removed
     union all
     select item from cuts c cross join lateral ro_guard.warehouse_pieces(player,c.parents,c.positions) item)
  )
  select jsonb_agg(item) from returned
$$;
revoke all on function ro_guard.withdrawn_gear(uuid,jsonb,jsonb,jsonb) from public,anon,authenticated;

create or replace function ro_guard.edit_warehouse(
  player uuid, base text, cuts integer[], extra jsonb, amount integer,
  out links text[], out skipped integer[], out tail jsonb, out size_bytes integer
) language plpgsql set search_path='' as $$
declare
  prior_count integer;
  prior_tail integer;
  added integer := jsonb_array_length(extra);
  pos integer;
  offset_count integer := 0;
  physical integer[] := '{}';
begin
  select w.item_count,w.tail_count,w.parents,w.omitted,w.encoded_size
    into prior_count,prior_tail,links,skipped,size_bytes
    from public.ro_cloud_warehouse_segments w where w.owner_id=player and w.digest=base;
  if not found or prior_count=0 or prior_count-cardinality(cuts)+added<>amount
     or cuts[cardinality(cuts)]>=prior_count then
    raise sqlstate 'PT422' using message='Invalid inventory';
  end if;
  tail := extra;
  if cardinality(cuts)=prior_count then
    links := '{}';
    skipped := '{}';
    size_bytes := octet_length(tail::text);
    return;
  end if;
  -- JSONB text replaces the closing/opening brackets with ", ".
  if added>0 then size_bytes := size_bytes + octet_length(extra::text); end if;
  if cardinality(cuts)=0 then
    if prior_tail+added<=128 then
      select w.items || extra into tail from public.ro_cloud_warehouse_segments w
        where w.owner_id=player and w.digest=base;
    else
      links := array_append(links,base);
    end if;
    return;
  end if;

  -- Bound the number of holes and references under repeated withdrawals.
  -- Compact only this new version, leaving all historical versions immutable.
  if cardinality(skipped)+cardinality(cuts)>=1200 then
    select ro_guard.warehouse_without(w.items,cuts) || extra into tail
      from public.ro_cloud_warehouses w where w.owner_id=player and w.digest=base;
    links := '{}';
    skipped := '{}';
    size_bytes := octet_length(tail::text);
    return;
  end if;

  -- Map all indices against the SAME pre-withdrawal list. Earlier cuts in
  -- this request must not shift the positions of later selections.
  foreach pos in array cuts loop
    while skipped[offset_count+1]<=pos+offset_count loop
      offset_count := offset_count+1;
    end loop;
    physical := array_append(physical,pos+offset_count);
  end loop;
  if prior_tail>0 then links := array_append(links,base); end if;
  select size_bytes-coalesce(sum(octet_length(item::text)+2),0) into size_bytes
    from ro_guard.warehouse_pieces(player,links,physical) item;
  select array_agg(n order by n) into skipped from unnest(skipped || physical) u(n);
end;
$$;
revoke all on function ro_guard.warehouse_removals(jsonb,integer),
  ro_guard.warehouse_without(jsonb,integer[]),ro_guard.edit_warehouse(uuid,text,integer[],jsonb,integer)
  from public,anon,authenticated;

-- A reserve manifest owns no gear itself. The same immutable blocks
-- can serve any number of live or historical versions. The domain prefix
-- keeps internal block IDs distinct from a normal client's list digest.
create or replace function ro_guard.reserve_blocks(player uuid, gear jsonb)
returns text[] language plpgsql set search_path='' as $$
declare
  ids text[] := '{}';
  block jsonb;
  token text;
begin
  for block in
    select jsonb_agg(piece order by pos) from jsonb_array_elements(gear) with ordinality g(piece,pos)
    group by (pos-1)/128 order by (pos-1)/128
  loop
    token := encode(sha256(convert_to('reserve-block/'||block::text,'UTF8')),'hex');
    insert into public.ro_cloud_warehouse_segments(owner_id,digest,item_count,encoded_size,parents,items)
      values(player,token,jsonb_array_length(block),octet_length(block::text),'{}',block)
      on conflict do nothing;
    if not found and not exists(select from public.ro_cloud_warehouse_segments s
        where s.owner_id=player and s.digest=token and s.parents='{}' and s.items=block) then
      raise sqlstate 'PT422' using message='Invalid inventory';
    end if;
    ids := array_append(ids,token);
  end loop;
  return ids;
end;
$$;

-- Translate logical positions once for old saves with holes. Scan only
-- block metadata, reusing intact blocks without reading their equipment.
create or replace function ro_guard.edit_reserve(player uuid, base text, cuts integer[], amount integer,
  out links text[], out physical integer[], out size_bytes integer)
language plpgsql set search_path='' as $$
declare
  prev public.ro_cloud_warehouse_segments%rowtype;
  seg record;
  first_pos integer := 0;
  pos integer;
  offset_count integer := 0;
  idx integer := 1;
  holes integer[];
  pieces jsonb;
  kept jsonb;
begin
  select * into strict prev from public.ro_cloud_warehouse_segments where owner_id=player and digest=base;
  if prev.item_count-cardinality(cuts)<>amount or cardinality(cuts)=0 then
    raise sqlstate 'PT422' using message='Invalid inventory';
  end if;
  links := '{}';
  physical := '{}';
  size_bytes := prev.encoded_size;
  foreach pos in array cuts loop
    while prev.omitted[offset_count+1]<=pos+offset_count loop
      offset_count := offset_count+1;
    end loop;
    physical := array_append(physical,pos+offset_count);
  end loop;
  if amount=0 then size_bytes:=2; return; end if;
  for seg in
    select s.digest,s.tail_count from unnest(array_append(prev.parents,base)) with ordinality p(id,n)
      join public.ro_cloud_warehouse_segments s on s.owner_id=player and s.digest=p.id order by p.n
  loop
    if seg.tail_count=0 then continue; end if;
    if seg.tail_count<=128 and cardinality(prev.omitted)=0 and
        coalesce(physical[idx],first_pos+seg.tail_count)>=first_pos+seg.tail_count then
      links := array_append(links,seg.digest);
    else
      select items || '[]'::jsonb into pieces from public.ro_cloud_warehouse_segments
        where owner_id=player and digest=seg.digest;
      select coalesce(array_agg(i-first_pos),'{}') into holes from unnest(prev.omitted) i
        where i>=first_pos and i<first_pos+seg.tail_count;
      while physical[idx]<first_pos+seg.tail_count loop
        pos:=physical[idx]-first_pos;
        size_bytes:=size_bytes-octet_length((pieces->pos)::text)-2;
        holes:=array_append(holes,pos);
        idx:=idx+1;
      end loop;
      kept:=ro_guard.warehouse_without(pieces,holes);
      links:=links || ro_guard.reserve_blocks(player,kept);
    end if;
    first_pos:=first_pos+seg.tail_count;
  end loop;
  if first_pos<>prev.item_count+cardinality(prev.omitted) or idx<=cardinality(physical) then
    raise sqlstate 'PT422' using message='Invalid inventory';
  end if;
end;
$$;
revoke all on function ro_guard.reserve_blocks(uuid,jsonb),
  ro_guard.edit_reserve(uuid,text,integer[],integer) from public,anon,authenticated;

-- The commit RPC has already locked the player's row and checked the lease
-- and expected revision. Resolve the wire-only patch against exactly that row
-- before validating, auditing or archiving any changes. Full saves, history
-- and old readers continue to use the original inventory array.
create or replace function ro_guard.apply_bag_delta(original jsonb, revision uuid, patch jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  n integer;
  source_count integer;
  result jsonb[];
  used boolean[];
  piece jsonb;
  start_at integer;
  span integer;
  written integer := 0;
begin
  if (jsonb_typeof(original)='array' and revision is not null
      and patch->'base'=to_jsonb(revision)
      and jsonb_typeof(patch->'count')='number' and patch->>'count' ~ '^[0-9]{1,4}$'
      and patch-'base'-'count'-'parts'='{}'::jsonb) is not true then
    raise sqlstate 'PT422' using message='Invalid inventory';
  end if;
  n := (patch->>'count')::integer;
  source_count := jsonb_array_length(original);
  -- Cap patch work, including the worn items. Oversized legacy arrays can
  -- still be imported or migrated in full.
  if n not between 1 and 1200 or source_count not between 1 and 1200 then
    raise sqlstate 'PT422' using message='Invalid inventory';
  end if;
  if not (patch ? 'parts') then
    if n<>source_count then raise sqlstate 'PT422' using message='Invalid inventory'; end if;
    return original;
  end if;
  if jsonb_typeof(patch->'parts')<>'array' or jsonb_array_length(patch->'parts') not between 1 and n then
    raise sqlstate 'PT422' using message='Invalid inventory';
  end if;
  result := array_fill(null::jsonb,array[n]);
  used := array_fill(false,array[source_count],array[0]);
  for piece in select value from jsonb_array_elements(patch->'parts') loop
    if jsonb_typeof(piece)='object' and written<n then
      -- Standard save validation checks the complete item, including sockets.
      written := written+1;
      result[written] := piece;
    elsif jsonb_typeof(piece)='array' then
      if jsonb_array_length(piece)<>2 or jsonb_typeof(piece->0)<>'number'
          or jsonb_typeof(piece->1)<>'number' or piece->>0 !~ '^[0-9]{1,4}$'
          or piece->>1 !~ '^[1-9][0-9]{0,3}$' then
        raise sqlstate 'PT422' using message='Invalid inventory';
      end if;
      start_at := (piece->>0)::integer;
      span := (piece->>1)::integer;
      if start_at+span>source_count or written+span>n then
        raise sqlstate 'PT422' using message='Invalid inventory';
      end if;
      for pos in start_at..start_at+span-1 loop
        if used[pos] then raise sqlstate 'PT422' using message='Invalid inventory'; end if;
        used[pos] := true;
        written := written+1;
        result[written] := original->pos;
      end loop;
    else
      raise sqlstate 'PT422' using message='Invalid inventory';
    end if;
  end loop;
  if written<>n then raise sqlstate 'PT422' using message='Invalid inventory'; end if;
  return to_jsonb(result);
exception when data_exception then
  raise sqlstate 'PT422' using message='Invalid inventory';
end;
$$;
revoke all on function ro_guard.apply_bag_delta(jsonb,uuid,jsonb) from public,anon,authenticated;

create or replace function ro_guard.split_warehouse() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  k text;
  part jsonb;
  prior jsonb;
  token text;
  gear jsonb;
  amount integer;
  gear_bytes integer;
  extra_bytes integer := 0;
  added integer;
  ids text[];
  cuts integer[];
  holes integer[];
  delta boolean;
  expected jsonb;
  restoring boolean := coalesce(current_setting('ro_guard.save_operation',true)='restore',false);
  original jsonb;
  retained jsonb;
  removed_from text;
  removed_at integer[];
  pending boolean;
  prior_count integer;
  legacy_account jsonb;
  prior_list jsonb;
  matched integer;
  normal_reserve boolean;
  original_items jsonb;
  bag_path constant text[] := '{data,ro-survivors.account.v1,inventory}';
begin
  if tg_table_name='cloud_save_heads' then
    -- Include the retained bag when enforcing the portable save limit.
    extra_bytes := coalesce(new.bag_bytes,0);
    -- A full bag's last checkpoint may have kept the account and the
    -- references together. Resolve both patches against that same version.
    if jsonb_typeof(old.run_account)='array' then retained := old.run_account->0; end if;
  end if;
  if jsonb_typeof(new.save#>bag_path)='object' then
    if tg_op<>'UPDATE' or old.owner_id<>new.owner_id or restoring
        or current_setting('ro_guard.save_operation',true)='manual' then
      raise sqlstate 'PT422' using message='Invalid inventory';
    end if;
    original := old.save#>bag_path;
    if tg_table_name='cloud_save_heads' and original is null then
      original := coalesce(retained->'ro-survivors.account.v1',old.run_account)->'inventory';
    end if;
    new.save := jsonb_set(new.save,bag_path,
      ro_guard.apply_bag_delta(original,old.revision,new.save#>bag_path));
  end if;
  foreach k in array array['ro-survivors.warehouse.v1','ro-survivors.reserve.v1'] loop
    part := new.save->'data'->k;
    pending := k='ro-survivors.reserve.v1';
    removed_from:=null;
    removed_at:=null;
    prior := coalesce(retained->k,old.save->'data'->k);
    if part is null then
      -- A pre-upgrade client must not silently drop the warehouse.
      if prior is not null and not restoring and not exists(
        select from ro_guard.replacements where owner_id=new.owner_id and revision=old.revision
      ) then raise sqlstate 'PT422' using message='Invalid inventory'; end if;
      continue;
    end if;
    -- A self-contained pre-migration backup can still be restored.
    if jsonb_typeof(part)='array' and restoring then continue; end if;
    token := part->>'digest';
    if (jsonb_typeof(part)='object' and jsonb_typeof(part->'digest')='string'
        and token ~ '^[0-9a-f]{64}$' and jsonb_typeof(part->'count')='number'
        and part->>'count' ~ '^[0-9]{1,7}$') is not true then
      raise sqlstate 'PT422' using message='Invalid inventory';
    end if;
    amount := (part->>'count')::integer;
    if k='ro-survivors.warehouse.v1' and amount>5000 then
      raise sqlstate 'PT422' using message='Invalid inventory';
    end if;
    -- Serialize the actual first split too, including late commits from
    -- clients whose invitation expired. Never block ordinary renewals.
    if not pending and prior is null and amount>0 and tg_op='UPDATE' then
      perform pg_advisory_xact_lock(1347568467,534);
    end if;
    delta := part ?| array['append','remove'];
    normal_reserve:=pending and not restoring and not exists(
      select from ro_guard.replacements where owner_id=new.owner_id and revision=old.revision
    );
    if normal_reserve then
      prior_count:=case when jsonb_typeof(prior)='array' then jsonb_array_length(prior)
        else (prior->>'count')::integer end;
      if part ? 'append' or amount>prior_count then
        raise sqlstate 'PT422' using message='Invalid inventory';
      end if;
      if amount>0 and prior is null and tg_op='UPDATE' then
        legacy_account:=old.save#>'{data,ro-survivors.account.v1}';
        if tg_table_name='cloud_save_heads' then
          legacy_account:=coalesce(retained->'ro-survivors.account.v1',old.run_account,legacy_account);
        end if;
        if coalesce(retained,old.save->'data') ? 'ro-survivors.warehouse.v1' or
             coalesce(jsonb_array_length(legacy_account->'inventory'),0)<6000+amount then
          raise sqlstate 'PT422' using message='Invalid inventory';
        end if;
      end if;
    end if;
    expected := jsonb_build_object('digest',token,'count',amount);
    if (case when delta then part-'append'-'remove'-'base' else part-'items' end) <> expected then
      raise sqlstate 'PT422' using message='Invalid inventory';
    end if;
    if delta then
      if restoring or prior is null or (jsonb_typeof(part->'base')='string'
          and part->>'base' ~ '^[0-9a-f]{64}$') is not true
          or (jsonb_typeof(prior)='object' and part->'base' is distinct from prior->'digest') then
        raise sqlstate 'PT422' using message='Invalid inventory';
      end if;
      cuts := ro_guard.warehouse_removals(part->'remove',case when jsonb_typeof(prior)='array'
        then jsonb_array_length(prior) else (prior->>'count')::integer end);
      gear := coalesce(part->'append','[]'::jsonb);
      if jsonb_typeof(gear)<>'array' or (part ? 'append' and jsonb_array_length(gear)=0) then
        raise sqlstate 'PT422' using message='Invalid inventory';
      end if;
    else
      gear := part->'items';
    end if;
    -- A reload may have only the digest, or many coalesced sales may
    -- exceed the wire patch limit. Accept a complete list only if it is
    -- an exact subsequence and still reuse untouched database blocks.
    if normal_reserve and prior is not null and not delta and gear is not null then
      if jsonb_typeof(gear)<>'array' or jsonb_array_length(gear)<>amount then
        raise sqlstate 'PT422' using message='Invalid inventory';
      end if;
      if jsonb_typeof(prior)='array' then prior_list:=prior;
      else
        select w.items into strict prior_list from public.ro_cloud_warehouses w
          where w.owner_id=new.owner_id and w.digest=prior->>'digest';
      end if;
      cuts:='{}';
      matched:=0;
      for i in 0..prior_count-1 loop
        if matched<amount and prior_list->i=gear->matched then matched:=matched+1;
        else cuts:=array_append(cuts,i);
        end if;
      end loop;
      if matched<>amount then raise sqlstate 'PT422' using message='Invalid inventory'; end if;
      if jsonb_typeof(prior)='object' and cardinality(cuts)>0 then
        delta:=true;
        gear:='[]'::jsonb;
      end if;
    end if;
    -- A site upgraded after a self-contained save may have acknowledged an
    -- inline array. Convert it once when the next write arrives.
    if jsonb_typeof(prior)='array' and not restoring then
      if delta then
        gear := ro_guard.warehouse_without(prior,cuts) || gear;
        delta := false;
      elsif gear is null then gear := prior;
      end if;
    end if;
    if gear is not null then
      if jsonb_typeof(gear)<>'array' then raise sqlstate 'PT422' using message='Invalid inventory'; end if;
      added := jsonb_array_length(gear);
      if not delta and added<>amount then
        raise sqlstate 'PT422' using message='Invalid inventory';
      end if;
      -- Previously stored segments have already passed the shape checks.
      perform ro_guard.check_backup_shape(jsonb_build_object('format','ro-survivors-save','version',1,
        'data',jsonb_build_object('ro-survivors.characters.v1','[]'::jsonb,
          'ro-survivors.account.v1',jsonb_build_object('inventory',gear))));
      if pending and delta then
        removed_from:=prior->>'digest';
        select links,physical,size_bytes into ids,removed_at,gear_bytes
          from ro_guard.edit_reserve(new.owner_id,removed_from,cuts,amount);
        holes:='{}';
        gear:='[]'::jsonb;
      elsif delta then
        select links,skipped,tail,size_bytes into ids,holes,gear,gear_bytes
          from ro_guard.edit_warehouse(new.owner_id,prior->>'digest',cuts,gear,amount);
      else
        ids := '{}';
        holes := '{}';
        gear_bytes := octet_length(gear::text);
        if pending and amount>128 then
          original_items:=gear;
          ids:=ro_guard.reserve_blocks(new.owner_id,gear);
          gear:='[]'::jsonb;
        end if;
      end if;
      insert into public.ro_cloud_warehouse_segments(owner_id,digest,item_count,encoded_size,parents,omitted,items,removal_base,removal_offsets)
        values(new.owner_id,token,amount,gear_bytes,ids,holes,gear,removed_from,removed_at) on conflict do nothing;
      if not found then
        -- A withdrawal can return to an earlier, still-retained version.
        if pending and not delta and cardinality(ids)>0 then
          gear:=original_items;
        end if;
        if delta then
          select ro_guard.warehouse_without(w.items,cuts) || coalesce(part->'append','[]'::jsonb)
            into gear from public.ro_cloud_warehouses w
            where w.owner_id=new.owner_id and w.digest=prior->>'digest';
        end if;
        if not exists(select from public.ro_cloud_warehouses w
          where w.owner_id=new.owner_id and w.digest=token and w.items=gear) then
          raise sqlstate 'PT422' using message='Invalid inventory';
        end if;
      end if;
      new.save := jsonb_set(new.save,array['data',k],expected);
    elsif not restoring and part is distinct from prior then
      raise sqlstate 'PT422' using message='Invalid inventory';
    end if;
    select w.encoded_size into gear_bytes from public.ro_cloud_warehouse_segments w
      where w.owner_id=new.owner_id and w.digest=token and w.item_count=amount;
    if not found then raise sqlstate 'PT422' using message='Invalid inventory'; end if;
    extra_bytes := extra_bytes + gear_bytes - octet_length(expected::text);
  end loop;
  -- A restored backup must still fit the portable save size limit.
  if extra_bytes>0 and octet_length(new.save::text)+extra_bytes>16777216 then
    raise sqlstate 'PT422' using message='Invalid save format';
  end if;
  return new;
end;
$$;

-- Keep tiny references next to new history entries. Earlier backups contain
-- their own gear. Do not decompress up to ten large legacy documents per drop.
create table if not exists ro_guard.warehouse_history (
  owner_id uuid not null,
  revision uuid not null,
  warehouse text,
  reserve text,
  primary key(owner_id,revision),
  foreign key(owner_id,revision) references public.ro_cloud_history(owner_id,revision) on delete cascade
);
revoke all on ro_guard.warehouse_history from public,anon,authenticated;
create or replace function ro_guard.archive_warehouse() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  vault text := new.save#>>'{data,ro-survivors.warehouse.v1,digest}';
  pending text := new.save#>>'{data,ro-survivors.reserve.v1,digest}';
begin
  if vault is not null or pending is not null then
    insert into ro_guard.warehouse_history(owner_id,revision,warehouse,reserve)
      values(new.owner_id,new.revision,vault,pending);
  end if;
  return null;
end;
$$;
revoke all on function ro_guard.archive_warehouse() from public,anon,authenticated;
create or replace trigger ro_archive_warehouse after insert on public.ro_cloud_history
  for each row execute function ro_guard.archive_warehouse();

-- At most two lists per live/history save. Never delete a list shared by a
-- different revision. Pruning happens after the commit RPC rotates history.
create or replace function ro_guard.trim_warehouses() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  live jsonb;
  checkpoint boolean := false;
begin
  -- A run-only write cannot change either list. Only history rotation can
  -- release a version here. Leave the retained account untouched otherwise.
  if tg_table_name='cloud_save_heads' then checkpoint := new.run_account is not null; end if;
  if checkpoint or (
    new.save#>'{data,ro-survivors.warehouse.v1}' is not distinct from old.save#>'{data,ro-survivors.warehouse.v1}'
    and new.save#>'{data,ro-survivors.reserve.v1}' is not distinct from old.save#>'{data,ro-survivors.reserve.v1}'
  ) then
    if not exists(select from public.ro_cloud_history where owner_id=new.owner_id and revision=old.revision)
    then return null; end if;
  end if;
  if not exists(select from public.ro_cloud_warehouse_segments where owner_id=new.owner_id) then return null; end if;
  live := new.save->'data';
  if checkpoint then
    if jsonb_typeof(new.run_account)='array' then live := new.run_account->0; end if;
  end if;
  with retained as materialized (
    select warehouse,reserve from ro_guard.warehouse_history where owner_id=new.owner_id
    union all select live#>>'{ro-survivors.warehouse.v1,digest}',
                     live#>>'{ro-survivors.reserve.v1,digest}'
  ), used as materialized (
    select unnest(array_append(s.parents,s.digest)) as id
      from public.ro_cloud_warehouse_segments s
      where s.owner_id=new.owner_id and exists(
        select from retained r where s.digest in (r.warehouse,r.reserve))
  )
  delete from public.ro_cloud_warehouse_segments w where w.owner_id=new.owner_id
    and not exists(select from used where id=w.digest);
  return null;
end;
$$;
revoke all on function ro_guard.split_warehouse(),ro_guard.trim_warehouses() from public,anon,authenticated;
-- BEFORE triggers run in name order. Strip large lists before ro_asset_check.
do $$
declare
  target regclass := coalesce(to_regclass('ro_guard.cloud_save_heads'),
    to_regclass('ro_guard.ro_cloud_saves'),'public.ro_cloud_saves'::regclass);
begin
  execute format('create or replace trigger ro_00_warehouse before insert or update of save on %s
    for each row %s execute function ro_guard.split_warehouse()',target,
    case when to_regclass('ro_guard.run_sync') is not null then 'when (new.run_account is null)' else '' end);
  execute format('create or replace trigger ro_warehouse_retention after update of save on %s
    for each row execute function ro_guard.trim_warehouses()',target);
end;
$$;
-- After changing this file, run: node scripts/database-schema.mjs update
insert into ro_guard.schema_versions(file,version)
  values ('cloud-warehouse.sql',3) -- fingerprint 4d1064c72c09
  on conflict (file) do update set version=excluded.version;

notify pgrst, 'reload schema';
commit;
