-- For a live fallback set rollout=0; leave the compatibility endpoint available
-- for existing tabs. Remove the overload only after clients have drained.
begin;
set local lock_timeout='2s';
do $$
begin
  if exists(select from ro_guard.full_transport where rollout<>0) then
    raise exception 'Disable full text transport before removing it';
  end if;
end;
$$;
create or replace function public.ro_cloud_claim(p_device uuid,p_previous uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  result jsonb := ro_guard.ro_cloud_claim(p_device,p_previous);
begin
  if result ? 'lease_id' and exists(select from ro_guard.run_sync where enabled) then
    return result || '{"run_sync":1}'::jsonb;
  end if;
  return result;
end;
$$;
drop function public.ro_cloud_commit(text);
drop function ro_guard.use_full_text(uuid);
drop table ro_guard.full_transport;
notify pgrst,'reload schema';
commit;
