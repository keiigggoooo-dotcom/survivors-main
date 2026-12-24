-- Physical rollback only. For a live rollback just turn off run_sync.
-- Run in a maintenance window after taking a backup, with the switch off.
-- This restores the current logical saves, never an earlier snapshot.
begin;
set local lock_timeout='3s';
lock table public.ro_cloud_leases in access exclusive mode;
lock table public.ro_cloud_saves in access exclusive mode;
lock table ro_guard.run_sync in access exclusive mode;
do $$
begin
  if exists(select from ro_guard.run_sync where enabled) then
    raise exception 'Disable run sync before physical rollback';
  end if;
  if to_regclass('ro_guard.full_transport') is not null then
    raise exception 'Remove full transport before physical rollback of run sync';
  end if;
end;
$$;

-- A storage conversion must not advance revisions, debit budgets, or cap
-- levels on a second pass. The format constraint still checks every row.
alter table ro_guard.ro_cloud_saves disable trigger ro_cloud_save_set_revision;
drop trigger ro_asset_check on ro_guard.ro_cloud_saves;
do $$
declare
  original record;
  restored record;
begin
  for original in
    select owner_id,revision,updated_at,
      jsonb_set(save,'{data,ro-survivors.account.v1}',run_account) as save
      from ro_guard.ro_cloud_saves where run_account is not null
  loop
    update ro_guard.ro_cloud_saves set save=original.save,run_account=null,run_account_bytes=null
      where owner_id=original.owner_id returning owner_id,revision,updated_at,save into strict restored;
    if restored is distinct from original then raise exception 'Save round trip failed'; end if;
  end loop;
  if exists(select from ro_guard.ro_cloud_saves where run_account is not null or run_account_bytes is not null) then
    raise exception 'Incomplete rollback';
  end if;
end;
$$;
alter table ro_guard.ro_cloud_saves enable trigger ro_cloud_save_set_revision;
drop view public.ro_cloud_saves;
drop function ro_guard.write_full_save();
drop function ro_guard.commit_progress(uuid,uuid,jsonb);
drop function ro_guard.archive_progress(uuid);
drop function ro_guard.without_runs(jsonb);
drop function public.ro_cloud_claim(uuid,uuid);
alter function ro_guard.ro_cloud_claim(uuid,uuid) set schema public;
grant execute on function public.ro_cloud_claim(uuid,uuid) to authenticated;
drop table ro_guard.run_sync;
alter table ro_guard.ro_cloud_saves drop constraint ro_checkpoint_pair,
  drop column run_account, drop column run_account_bytes;
alter table ro_guard.ro_cloud_saves set schema public;
create trigger ro_asset_check before insert or update of save on public.ro_cloud_saves
  for each row execute function ro_guard.validate_save();
notify pgrst,'reload schema';
commit;
