-- Optional, PostgreSQL 15+. Apply last, after guild-levels (if used),
-- game-security.sql and save-rejections.sql. No existing save is rewritten.
-- Keep the backing table private. The only exposed save remains a complete v1.
begin;
set local lock_timeout = '3s';

do $$
begin
  if current_setting('server_version_num')::int < 150000 then
    raise exception 'Run checkpoints require PostgreSQL 15 or later';
  end if;
  if not exists(select from ro_guard.schema_versions where file='game-security.sql' and version>=4)
      or not exists(select from ro_guard.schema_versions where file='save-rejections.sql' and version>=2) then
    raise exception 'Apply game-security.sql then save-rejections.sql before run checkpoints';
  end if;
  if to_regclass('ro_guard.ro_cloud_saves') is null then
    lock table public.ro_cloud_saves in access exclusive mode;
    if (select array_agg(attname::text order by attnum) from pg_attribute
        where attrelid='public.ro_cloud_saves'::regclass and attnum>0 and not attisdropped)
        is distinct from array['owner_id','revision','updated_at','save']
        or not exists(select from pg_trigger where tgrelid='public.ro_cloud_saves'::regclass
          and tgname='ro_cloud_save_set_revision' and tgenabled in ('O','A'))
        or exists(select from pg_trigger where tgrelid='public.ro_cloud_saves'::regclass and not tgisinternal
          and tgname not in ('ro_cloud_save_set_revision','ro_asset_check','guild_expedition_xp')) then
      raise exception 'Review custom save columns and triggers before installing run checkpoints';
    end if;
    if not exists(select from pg_class where oid='public.ro_cloud_saves'::regclass
        and relkind='r' and relrowsecurity)
        or has_any_column_privilege('authenticated','public.ro_cloud_saves','INSERT, UPDATE')
        or has_table_privilege('authenticated','public.ro_cloud_saves','DELETE')
        or exists(select from pg_publication_tables where schemaname='public' and tablename='ro_cloud_saves')
        or exists(select from pg_depend where refclassid='pg_class'::regclass
          and refobjid='public.ro_cloud_saves'::regclass and classid='pg_rewrite'::regclass) then
      raise exception 'Review RLS, privileges, publications and dependent views before moving ro_cloud_saves';
    end if;
    alter table public.ro_cloud_saves set schema ro_guard;
    alter table ro_guard.ro_cloud_saves
      add column run_account jsonb,
      add column run_account_bytes integer,
      add constraint ro_checkpoint_pair check (
        (run_account is null and run_account_bytes is null) or
        (run_account is not null and run_account_bytes is not null
          and run_account_bytes>0 and not (save->'data' ? 'ro-survivors.account.v1')
          and octet_length(save::text)+run_account_bytes<=16777216)
      ) not valid;
    alter function public.ro_cloud_claim(uuid,uuid) set schema ro_guard;
    revoke all on function ro_guard.ro_cloud_claim(uuid,uuid) from public, anon, authenticated;
  end if;
end;
$$;

-- RLS and the original per-owner SELECT policy stay on the physical table.
-- Avoid a security-definer view, which would read as the table owner.
create or replace view public.ro_cloud_saves with (security_invoker=true) as
  select owner_id, revision, updated_at,
    case when run_account is null then save
         else jsonb_set(save,'{data,ro-survivors.account.v1}',run_account) end as save
  from ro_guard.ro_cloud_saves;
revoke all on public.ro_cloud_saves from public, anon, authenticated;
grant select on public.ro_cloud_saves to authenticated;
do $$
begin
  if to_regrole('service_role') is not null then
    if has_table_privilege('service_role','ro_guard.ro_cloud_saves','SELECT') then
      grant select on public.ro_cloud_saves to service_role;
    end if;
  end if;
end;
$$;

-- The original full writer, handoff, history, mail, and old clients continue
-- to use the four-column interface. A full write always clears the split.
create or replace function ro_guard.write_full_save() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into ro_guard.ro_cloud_saves(owner_id,revision,updated_at,save)
      values(new.owner_id,coalesce(new.revision,gen_random_uuid()),coalesce(new.updated_at,statement_timestamp()),new.save)
      returning owner_id,revision,updated_at,save into new;
  elsif tg_op='UPDATE' then
    if new.owner_id is distinct from old.owner_id then raise exception 'Cannot change save owner'; end if;
    update ro_guard.ro_cloud_saves set save=new.save, run_account=null, run_account_bytes=null
      where owner_id=old.owner_id and revision=old.revision
      returning owner_id,revision,updated_at,save into new;
    if not found then raise serialization_failure using message='Save revision changed'; end if;
  else
    delete from ro_guard.ro_cloud_saves where owner_id=old.owner_id and revision=old.revision;
    if not found then raise serialization_failure using message='Save revision changed'; end if;
    return old;
  end if;
  return new;
end;
$$;
revoke all on function ro_guard.write_full_save() from public, anon, authenticated;
create or replace trigger ro_save_full instead of insert or update or delete on public.ro_cloud_saves
  for each row execute function ro_guard.write_full_save();
create or replace trigger ro_asset_check before insert or update of save on ro_guard.ro_cloud_saves
  for each row when (new.run_account is null) execute function ro_guard.validate_save();

-- A single kill switch. Switching off leaves existing split saves readable.
create table if not exists ro_guard.run_sync (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
revoke all on ro_guard.run_sync from public, anon, authenticated;
insert into ro_guard.run_sync default values on conflict do nothing;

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
revoke all on function public.ro_cloud_claim(uuid,uuid) from public, anon, authenticated;
grant execute on function public.ro_cloud_claim(uuid,uuid) to authenticated;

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

-- The new transport omits exactly the account. Re-check everything else:
-- only run keys may change. A settlement, legacy stash, server adjustment or
-- warning goes through the ordinary full path, never a partial acceptance.
create or replace function ro_guard.without_runs(doc jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select doc - array(select k from jsonb_object_keys(doc) k where k like 'ro-survivors.run.v1.%')
$$;

create or replace function ro_guard.commit_progress(token uuid, base_revision uuid, payload jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare
  actor uuid := public.ro_cloud_actor();
  prev ro_guard.ro_cloud_saves%rowtype;
  prior jsonb;
  account jsonb;
  account_bytes integer;
  body jsonb;
  doc jsonb;
  head jsonb;
begin
  perform 1 from public.ro_cloud_leases where owner_id=actor
    and session_id=(auth.jwt()->>'session_id')::uuid and lease_id=token
    and expires_at>clock_timestamp() for update;
  if not found then return '{"locked":true}'; end if;
  select * into prev from ro_guard.ro_cloud_saves where owner_id=actor for update;
  if not found or prev.revision is distinct from base_revision then return '{"conflict":true}'; end if;
  -- Avoid another multi-megabyte copy through the INSTEAD OF view trigger.
  -- The normal validation, revision and guild triggers still run here.
  if payload->>'format' is distinct from 'ro-survivors-run-v1' then
    if (select save->'data' from public.ro_cloud_saves where owner_id=actor)=payload->'data' then
      return jsonb_build_object('revision',prev.revision,'updated_at',prev.updated_at);
    end if;
    perform ro_guard.archive_progress(actor);
    update ro_guard.ro_cloud_saves set save=payload,run_account=null,run_account_bytes=null
      where owner_id=actor returning jsonb_build_object('revision',revision,'updated_at',updated_at) into head;
    return head;
  end if;
  body := payload->'body';
  doc := body->'data';
  if not exists(select from ro_guard.run_sync where enabled) then return '{"full":true}'; end if;

  if jsonb_typeof(doc) is distinct from 'object' or doc ? 'ro-survivors.account.v1'
      or jsonb_typeof(body->'uploadId') is distinct from 'string'
      or jsonb_typeof(body->'exportedAt') is distinct from 'string'
      or not exists(select from jsonb_object_keys(doc) k where k like 'ro-survivors.run.v1.%') then
    return '{"full":true}';
  end if;
  if prev.run_account is null then
    -- First checkpoint after a full write. Verify the original and its
    -- lossless round trip before separating anything, including unknown keys.
    account := prev.save#>'{data,ro-survivors.account.v1}';
    if jsonb_typeof(account) is distinct from 'object' then return '{"full":true}'; end if;
    begin
      perform ro_guard.check_backup_shape(prev.save);
    exception when sqlstate 'PT422' or data_exception then return '{"full":true}';
    end;
    prior := prev.save#-'{data,ro-survivors.account.v1}';
    if jsonb_set(prior,'{data,ro-survivors.account.v1}',account) is distinct from prev.save then
      return '{"full":true}';
    end if;
    account_bytes := octet_length(prev.save::text)-octet_length(prior::text);
  else
    prior := prev.save;
    account_bytes := prev.run_account_bytes;
  end if;
  if octet_length(body::text)+account_bytes>16777216 then
    raise sqlstate 'PT422' using message='Invalid save format';
  end if;
  perform ro_guard.check_backup_shape(body);
  if (body-array['data','uploadId','exportedAt']) is distinct from
       (prior-array['data','uploadId','exportedAt'])
      or ro_guard.without_runs(doc) is distinct from ro_guard.without_runs(prior->'data')
      or exists(select from jsonb_object_keys(prior->'data') k
          where k like 'ro-survivors.run.v1.%' and not doc ? k)
      or exists(select from jsonb_array_elements(doc->'ro-survivors.characters.v1') c
          where c ?| array['inventory','kafra','dust','cards','materials','jewels','unlocks']
            or (c->>'level')::numeric>99) then
    return '{"full":true}';
  end if;
  if doc=prior->'data' then
    return jsonb_build_object('revision',prev.revision,'updated_at',prev.updated_at);
  end if;
  begin
    perform ro_guard.audit_assets(actor,doc,prior->'data',false);
  exception when sqlstate 'PT422' or data_exception then
    return '{"full":true}';
  end;
  perform ro_guard.archive_progress(actor);
  -- The original revision trigger advances the one authoritative version.
  -- Leave the large toasted account column untouched on subsequent saves.
  if prev.run_account is null then
    update ro_guard.ro_cloud_saves set save=body,run_account=account,run_account_bytes=account_bytes
      where owner_id=actor returning jsonb_build_object('revision',revision,'updated_at',updated_at) into head;
  else
    update ro_guard.ro_cloud_saves set save=body where owner_id=actor
      returning jsonb_build_object('revision',revision,'updated_at',updated_at) into head;
  end if;
  return head;
end;
$$;
revoke all on function ro_guard.without_runs(jsonb), ro_guard.archive_progress(uuid),
  ro_guard.commit_progress(uuid,uuid,jsonb)
  from public, anon, authenticated;
notify pgrst,'reload schema';
commit;
