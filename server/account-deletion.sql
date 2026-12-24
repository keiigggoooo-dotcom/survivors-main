-- Apply after game-security.sql and save-rejections.sql. Re-runnable.
-- Lets a signed-in player delete the whole login account, including the data of
-- any other service in this database that references auth.users.
begin;
set local lock_timeout = '3s';

-- Deleting one account visits every table that references it, directly or
-- through a cascade. Without an index each visit reads the whole table, and
-- the request would run into the API's statement timeout.
do $$
declare
  slow text;
begin
  with recursive affected(tbl) as (
    select 'auth.users'::regclass::oid
    union
    select c.conrelid from pg_catalog.pg_constraint c join affected a on c.confrelid=a.tbl
      where c.contype='f' and c.confdeltype='c'
  )
  select string_agg(distinct format('%s(%I)',c.conrelid::regclass,col.attname),', ') into slow
    from pg_catalog.pg_constraint c
    join affected a on c.confrelid=a.tbl
    join pg_catalog.pg_class t on t.oid=c.conrelid
    join pg_catalog.pg_attribute col on col.attrelid=c.conrelid and col.attnum=c.conkey[1]
    where c.contype='f' and t.reltuples>200000
      and not exists(select from pg_catalog.pg_index i
        where i.indrelid=c.conrelid and i.indisvalid and i.indkey[0]=c.conkey[1]);
  if slow is not null then
    raise exception 'Index these large tables before enabling account deletion: %',slow;
  end if;
end;
$$;

-- The email code is checked here, not only in the browser. A stolen session or
-- a password alone cannot delete an account. Supabase records the time of the
-- code in the session, and a token refresh does not renew it.
create or replace function public.ro_account_delete() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.ro_cloud_actor();
  proofs jsonb := auth.jwt()->'amr';
begin
  if jsonb_typeof(proofs) is distinct from 'array' or not exists(
    select from jsonb_array_elements(proofs) proof
      where proof->>'method'='otp'
        and (proof->>'timestamp')::numeric > extract(epoch from clock_timestamp()) - 900
  ) then
    raise sqlstate 'PT403' using message='Email verification required';
  end if;
  -- Saves lock the lease first, and guild actions then lock the guild. Take the
  -- same order, or a save from another device could end in a deadlock.
  perform from public.ro_cloud_leases where owner_id=actor for update;
  if to_regclass('ro_guard.guild_members') is not null then
    perform from ro_guard.guilds g where g.id=(
      select m.guild_id from ro_guard.guild_members m where m.owner_id=actor) for update;
  end if;
  -- Every game table follows by foreign key. False means an earlier request,
  -- whose response was lost, has already deleted the account.
  delete from auth.users where id=actor;
  return found;
end;
$$;
revoke all on function public.ro_account_delete() from public, anon, authenticated;
grant execute on function public.ro_account_delete() to authenticated;

-- After changing this file, run: node scripts/database-schema.mjs update
insert into ro_guard.schema_versions(file,version)
  values ('account-deletion.sql',1) -- fingerprint a818cd781b90
  on conflict (file) do update set version=excluded.version;

notify pgrst, 'reload schema';
commit;
