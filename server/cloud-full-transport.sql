-- Optional, after cloud-run-sync.sql. A new transport, not a second writer.
-- The original five-argument RPC still owns locking, validation and history.
begin;
set local lock_timeout='2s';
do $$
begin
  if to_regprocedure('ro_guard.ro_cloud_claim(uuid,uuid)') is null
     or to_regclass('ro_guard.run_sync') is null
     or to_regprocedure('public.ro_cloud_commit(uuid,uuid,jsonb,uuid,boolean)') is null then
    raise exception 'Install cloud-run-sync.sql before cloud-full-transport.sql';
  end if;
  if to_regclass('ro_guard.full_transport') is null and
     to_regprocedure('public.ro_cloud_commit(text)') is not null then
    raise exception 'Review existing text RPC before installing full transport';
  end if;
end;
$$;

create table if not exists ro_guard.full_transport (
  singleton boolean primary key default true check (singleton),
  rollout smallint not null default 0 check (rollout between 0 and 100)
);
revoke all on ro_guard.full_transport from public,anon,authenticated;
insert into ro_guard.full_transport default values on conflict do nothing;

-- Keep the selection stable for a lease. The switch is independent of run_sync.
create or replace function ro_guard.use_full_text(token uuid) returns boolean
language sql stable strict set search_path='' as $$
  select exists(select from ro_guard.full_transport
    where get_byte(uuid_send(token),0)*100 < rollout*256)
$$;
revoke all on function ro_guard.use_full_text(uuid) from public,anon,authenticated;

create or replace function public.ro_cloud_claim(p_device uuid,p_previous uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  result jsonb := ro_guard.ro_cloud_claim(p_device,p_previous);
begin
  if result ? 'lease_id' then
    if exists(select from ro_guard.run_sync where enabled) then
      result := result || '{"run_sync":1}'::jsonb;
    end if;
    if ro_guard.use_full_text((result->>'lease_id')::uuid) then
      result := result || '{"full_text":1}'::jsonb;
    end if;
  end if;
  return result;
end;
$$;
revoke all on function public.ro_cloud_claim(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ro_cloud_claim(uuid,uuid) to authenticated;

-- PostgREST routes text/plain to one unnamed text argument. Keep the original
-- message and uploadId intact. No manual, initial, compact or restore operation.
create or replace function public.ro_cloud_commit(text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  envelope jsonb;
  payload jsonb;
  token uuid;
  rev uuid;
begin
  begin
    envelope := $1::jsonb;
    token := (envelope->>'p_lease')::uuid;
    rev := (envelope->>'p_revision')::uuid;
  exception when data_exception then
    raise sqlstate 'PT422' using message='Invalid full upload envelope';
  end;
  if token is null or rev is null or jsonb_typeof(envelope) is distinct from 'object'
     or envelope->'p_manual' is distinct from 'false'::jsonb
     or envelope->'p_restore' is distinct from 'null'::jsonb
     or exists(select from jsonb_object_keys(envelope) k
               where k not in ('p_lease','p_revision','p_manual','p_restore','p_save')) then
    raise sqlstate 'PT422' using message='Invalid full upload envelope';
  end if;
  -- Only this explicit response authorizes immediate JSON fallback. No write
  -- has been attempted. A request already executing finishes on its own path.
  if not ro_guard.use_full_text(token) then return '{"retry_json":true}'::jsonb; end if;
  payload := envelope->'p_save';
  if payload->>'format' is distinct from 'ro-survivors-save'
     or payload->'version' is distinct from '1'::jsonb
     or jsonb_typeof(payload->'uploadId') is distinct from 'string' then
    raise sqlstate 'PT422' using message='Invalid full upload';
  end if;
  return public.ro_cloud_commit(token,rev,payload,null,false);
end;
$$;
revoke all on function public.ro_cloud_commit(text) from public,anon,authenticated;
grant execute on function public.ro_cloud_commit(text) to authenticated;
notify pgrst,'reload schema';
commit;
