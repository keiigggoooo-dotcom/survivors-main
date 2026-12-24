-- Only for disposable PostgreSQL databases with the guild auth fixture.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
  actor uuid:=gen_random_uuid();
  other_id uuid:=gen_random_uuid();
  device uuid:=gen_random_uuid();
  identity jsonb:=jsonb_build_object('sub',actor,'session_id',gen_random_uuid());
  first_save jsonb:='{"format":"ro-survivors-save","version":1,"exportedAt":"2026-12-27T01:00:00Z","uploadId":"first","data":{
    "ro-survivors.characters.v1":[{"id":"hero","slot":0,"level":42}],
    "ro-survivors.account.v1":{"inventory":[{"uid":"old","itemId":1101,"cards":[4001,null],"extra":"舊倉庫"}]},
    "ro-survivors.run.v1.hero":{"time":1,"runLoot":[],"runCards":[]},"future":{"field":[1,2,null]}}}';
  body jsonb;
  next_doc jsonb;
  args jsonb;
  bad jsonb;
  result jsonb;
  token uuid;
  rev uuid;
  older uuid;
  before_write jsonb;
begin
  insert into auth.users values(actor),(other_id);
  assert not has_function_privilege('anon','public.ro_cloud_commit(text)','execute');
  assert not has_function_privilege('authenticated','ro_guard.use_full_text(uuid)','execute');
  assert not has_table_privilege('authenticated','ro_guard.full_transport','select');
  update ro_guard.run_sync set enabled=true;
  update ro_guard.full_transport set rollout=0;
  perform set_config('request.jwt.claims',identity::text,true);
  set local role authenticated;
  result:=public.ro_cloud_claim(device);
  assert result->>'run_sync'='1' and not result ? 'full_text';
  token:=(result->>'lease_id')::uuid;
  older:=(public.ro_cloud_commit(token,null,first_save)->>'revision')::uuid;
  body:=jsonb_set(first_save#-'{data,ro-survivors.account.v1}','{data,ro-survivors.run.v1.hero,time}','2');
  rev:=(public.ro_cloud_commit(token,older,jsonb_build_object('format','ro-survivors-run-v1','body',body))->>'revision')::uuid;
  assert rev is not null and rev<>older;
  before_write:=jsonb_set(first_save,'{data,ro-survivors.run.v1.hero,time}','2');
  next_doc:=jsonb_set(before_write,'{data,ro-survivors.account.v1,kafra}','70') ||
    jsonb_build_object('uploadId',gen_random_uuid(),'note',repeat('多',100000));
  args:=jsonb_build_object('p_lease',token,'p_revision',rev,'p_restore',null,'p_manual',false,'p_save',next_doc);
  assert public.ro_cloud_commit(args::text)='{"retry_json":true}'::jsonb;
  assert (select revision=rev and save=before_write from public.ro_cloud_saves);
  reset role;
  if to_regclass('ro_guard.cloud_save_heads') is null then
    assert (select run_account is not null from ro_guard.ro_cloud_saves where owner_id=actor);
  else
    assert (select run_account is not null from ro_guard.cloud_save_heads where owner_id=actor);
  end if;
  update ro_guard.full_transport set rollout=100;
  update ro_guard.run_sync set enabled=false;
  set local role authenticated;
  result:=public.ro_cloud_claim(device);
  assert result->>'full_text'='1' and not result ? 'run_sync' and (result->>'lease_id')::uuid=token;
  foreach bad in array array[
    args-'p_revision',args-'p_save',args-'p_lease',args-'p_manual',args-'p_restore',
    args||'{"unexpected":1}',jsonb_set(args,'{p_manual}','true'),jsonb_set(args,'{p_restore}',to_jsonb(rev)),
    args#-'{p_save,uploadId}',jsonb_set(args,'{p_save,format}','"ro-survivors-run-v1"'),
    jsonb_set(args,'{p_save,data,future,constructor}','1')
  ] loop
    begin
      perform public.ro_cloud_commit(bad::text);
      raise exception 'Malformed or non-automatic request accepted';
    exception when sqlstate 'PT422' then null;
    end;
  end loop;
  assert public.ro_cloud_commit(jsonb_set(args,'{p_revision}',to_jsonb(older))::text)='{"conflict":true}'::jsonb;
  perform set_config('request.jwt.claims',jsonb_set(identity,'{sub}',to_jsonb(other_id))::text,true);
  assert public.ro_cloud_commit(args::text)='{"locked":true}'::jsonb;
  assert not exists(select from public.ro_cloud_saves);
  perform set_config('request.jwt.claims',identity::text,true);
  assert (select save=before_write and revision=rev from public.ro_cloud_saves);
  assert not exists(select from public.ro_cloud_history where revision=rev);
  reset role;
  update public.ro_cloud_history set archived_at=now()-interval '6 minutes' where owner_id=actor;
  set local role authenticated;
  older:=rev;
  rev:=(public.ro_cloud_commit(args::text)->>'revision')::uuid;
  assert rev<>older;
  assert (select save=next_doc and revision=rev from public.ro_cloud_saves);
  assert (select save=before_write from public.ro_cloud_history where revision=older);
  assert public.ro_cloud_commit(args::text)='{"conflict":true}'::jsonb;
  assert (public.ro_cloud_commit(token,rev,next_doc)->>'revision')::uuid=rev;
  assert (public.ro_cloud_commit(jsonb_set(args,'{p_revision}',to_jsonb(rev))::text)->>'revision')::uuid=rev;
  reset role;
  if to_regclass('ro_guard.cloud_save_heads') is null then
    assert (select run_account is null and run_account_bytes is null from ro_guard.ro_cloud_saves where owner_id=actor);
  else
    assert (select run_account is null and run_account_bytes is null from ro_guard.cloud_save_heads where owner_id=actor);
  end if;
  set local role authenticated;
  rev:=(public.ro_cloud_replace(token,rev,first_save)->>'revision')::uuid;
  assert (select save=first_save and revision=rev from public.ro_cloud_saves);
  rev:=(public.ro_cloud_commit(token,rev,null,older,true)->>'revision')::uuid;
  assert (select save=before_write and revision=rev from public.ro_cloud_saves);
  reset role;
end;
$$;
rollback;
