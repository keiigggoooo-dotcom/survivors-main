-- Disposable DB, after cloud-bag.sql and all normal game triggers.
begin;
set local plpgsql.check_asserts=on;
update ro_guard.gear_rollout set enabled=true,next_at='-infinity' where stage='pack';
do $$
declare
  player uuid:=gen_random_uuid();
  other_id uuid:=gen_random_uuid();
  device uuid:=gen_random_uuid();
  mobile uuid:=gen_random_uuid();
  request_id uuid:=gen_random_uuid();
  login jsonb:=jsonb_build_object('sub',player,'session_id',gen_random_uuid());
  next_login jsonb:=jsonb_build_object('sub',player,'session_id',gen_random_uuid());
  token uuid;
  first_rev uuid;
  rev uuid;
  prior uuid;
  original jsonb:='{"format":"ro-survivors-save","version":1,"exportedAt":"2026-12-27T00:00:00Z","data":{
    "ro-survivors.characters.v1":[{"id":"hero","slot":0,"level":80,"jobLevel":22,"equipped":{"weapon":"blade"}}],
    "ro-survivors.account.v1":{"kafra":75,"inventory":[{"uid":"blade","itemId":1101,"refine":4,"cards":[4001,null],"jewels":["g.agi.2"],"extra":{"a":1}}]},
    "ro-survivors.pets.v1":{"pets":{"test":{"intimacy":42}}},
    "ro-survivors.achievements.v1":{"wins":2,"runs":4},"unknown":{"nested":[3,2,1]}}}';
  bag text[]:='{data,ro-survivors.account.v1}';
  run text[]:='{data,ro-survivors.run.v1.hero}';
  body jsonb;
  compact jsonb;
  complete jsonb;
  previous jsonb;
  invalid jsonb;
  result jsonb;
begin
  insert into auth.users(id) values(player),(other_id);
  assert not has_function_privilege('authenticated','ro_guard.checked_backup_bytes(jsonb)','execute');
  assert ro_guard.checked_backup_bytes(original)=octet_length(original::text);
  assert not has_table_privilege('authenticated','public.ro_cloud_saves','update');
  assert not has_table_privilege('anon','public.ro_cloud_saves','select');
  assert not has_function_privilege('authenticated','ro_guard.commit_progress(uuid,uuid,jsonb)','execute');
  assert not has_function_privilege('authenticated','ro_guard.ro_cloud_claim(uuid,uuid)','execute');
  update ro_guard.run_sync set enabled=false;
  perform set_config('request.jwt.claims',login::text,true);
  set local role authenticated;
  result:=public.ro_cloud_claim(device);
  assert not (result ? 'run_sync');
  token:=(result->>'lease_id')::uuid;
  first_rev:=(public.ro_cloud_commit(token,null,original)->>'revision')::uuid;
  body:=jsonb_set(original#-bag,run,'{"time":12,"runLoot":[],"runCards":[]}')||jsonb_build_object('uploadId',gen_random_uuid());
  compact:=jsonb_build_object('format','ro-survivors-run-v1','body',body);
  assert public.ro_cloud_commit(token,first_rev,compact)='{"full":true}'::jsonb;
  assert (select save=original and revision=first_rev from public.ro_cloud_saves);
  reset role;
  update ro_guard.run_sync set enabled=true;
  set local role authenticated;
  assert public.ro_cloud_claim(device)->>'run_sync'='1';
  assert public.ro_cloud_commit(gen_random_uuid(),first_rev,compact)='{"locked":true}'::jsonb;
  assert public.ro_cloud_commit(token,gen_random_uuid(),compact)='{"conflict":true}'::jsonb;
  rev:=(public.ro_cloud_commit(token,first_rev,compact)->>'revision')::uuid;
  complete:=jsonb_set(body,bag,original#>bag);
  assert rev<>first_rev;
  assert (select save=complete and revision=rev from public.ro_cloud_saves);
  assert (select save=original from public.ro_cloud_history where revision=first_rev);
  assert (public.ro_cloud_commit(token,rev,compact)->>'revision')::uuid=rev;
  assert public.ro_cloud_commit(token,first_rev,original)='{"conflict":true}'::jsonb;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other_id,'session_id',gen_random_uuid())::text,true);
  assert not exists(select from public.ro_cloud_saves);
  assert not exists(select from public.ro_cloud_history);
  assert public.ro_cloud_commit(token,rev,compact)='{"locked":true}'::jsonb;
  perform set_config('request.jwt.claims',login::text,true);

  -- An altered account, partial non-run data, clearing a run, or warnings
  -- require a full upload. No such request can modify the current revision.
  foreach invalid in array array[
    jsonb_set(body,bag,'{}'),body#-'{data,unknown}',body#-run,
    -- A different, valid run must not mask removal of the old one.
    jsonb_set(body#-run,'{data,ro-survivors.run.v1.other}',body#>run),
    jsonb_set(body,'{data,ro-survivors.run.v1.other}','{"runLoot":[],"runCards":[9999999]}'),
    jsonb_set(body,'{data,ro-survivors.warehouse.v1}','{"count":0}'),
    jsonb_set(body,'{data,ro-survivors.reserve.v1}','{"count":0}'),
    jsonb_set(body,'{data,unknown,nested,0}','4'),
    jsonb_set(body,'{data,ro-survivors.characters.v1,0,level}','81'),
    jsonb_set(body,run||'{runLoot}'::text[],'[{"id":1101,"quality":1.5}]'),
    jsonb_set(body,run||'{runLoot}'::text[],'[{"id":1101,"quality":200}]')
  ] loop
    assert public.ro_cloud_commit(token,rev,jsonb_set(compact,'{body}',invalid))='{"full":true}'::jsonb;
  end loop;
  foreach invalid in array array[
    jsonb_set(body,run||'{runCards}'::text[],'{}'),
    jsonb_set(body,run||'{runLoot}'::text[],'[{"id":"1101"}]'),
    jsonb_set(body,run||'{prototype}'::text[],'1')
  ] loop
    begin
      perform public.ro_cloud_commit(token,rev,jsonb_set(compact,'{body}',invalid));
      raise exception 'Invalid run accepted';
    exception when sqlstate 'PT422' then null;
    end;
  end loop;
  -- Only the reconstructed v1 exceeds the limit. A small envelope must
  -- never let a split account evade the full-save size check.
  invalid:=jsonb_set(body,run||'{padding}'::text[],'""');
  invalid:=jsonb_set(invalid,run||'{padding}'::text[],to_jsonb(repeat('x',16777216-octet_length(invalid::text)-32)));
  assert octet_length(invalid::text)<16777216;
  assert octet_length(jsonb_set(invalid,bag,original#>bag)::text)>16777216;
  begin
    perform public.ro_cloud_commit(token,rev,jsonb_set(compact,'{body}',invalid));
    raise exception 'Oversized reconstructed save accepted';
  exception when sqlstate 'PT422' then null;
  end;
  invalid:=null;
  begin
    perform public.ro_cloud_replace(token,rev,compact);
    raise exception 'Partial replacement accepted';
  exception when sqlstate 'PT422' then null;
  end;
  assert (select save=complete and revision=rev from public.ro_cloud_saves);
  reset role;
  assert (select run_account=jsonb_set(original#>bag,'{inventory}','[]') and not (save->'data' ? 'ro-survivors.account.v1')
    from ro_guard.cloud_save_heads where owner_id=player);
  update public.ro_cloud_history set archived_at=now()-interval '6 minutes' where owner_id=player;
  set local role authenticated;
  previous:=complete;
  prior:=rev;
  body:=jsonb_set(body,run||'{time}'::text[],'34')||jsonb_build_object('uploadId',gen_random_uuid());
  compact:=jsonb_set(compact,'{body}',body);
  complete:=jsonb_set(body,bag,original#>bag);
  rev:=(public.ro_cloud_commit(token,rev,compact)->>'revision')::uuid;
  assert rev<>prior;
  assert (select save=previous from public.ro_cloud_history where revision=prior);
  assert (select save=complete from public.ro_cloud_saves);
  -- Hand the newest version off to a v1 device and continue on that device.
  perform set_config('request.jwt.claims',next_login::text,true);
  assert public.ro_cloud_handoff('request',mobile,request_id)='waiting';
  perform set_config('request.jwt.claims',login::text,true);
  assert public.ro_cloud_handoff('finish',device,request_id,token)='moved';
  assert public.ro_cloud_commit(token,rev,compact)='{"locked":true}'::jsonb;
  perform set_config('request.jwt.claims',next_login::text,true);
  result:=public.ro_cloud_claim(mobile);
  token:=(result->>'lease_id')::uuid;
  assert (result#>>'{head,revision}')::uuid=rev;
  assert (select save=complete from public.ro_cloud_history where revision=rev);
  prior:=rev;
  previous:=complete;
  complete:=jsonb_set(complete#-run,bag||'{kafra}'::text[],'99');
  rev:=(public.ro_cloud_commit(token,rev,complete)->>'revision')::uuid;
  assert (select save=complete and revision=rev from public.ro_cloud_saves);
  assert rev<>prior;
  reset role;
  assert (select run_account is null and run_account_bytes is null from ro_guard.cloud_save_heads where owner_id=player);
  set local role authenticated;
  rev:=(public.ro_cloud_commit(token,rev,null,prior)->>'revision')::uuid;
  assert (select save=previous from public.ro_cloud_saves);
  -- A legacy character stash can still save, but never uses the shortcut.
  complete:=jsonb_set(original,'{data,ro-survivors.characters.v1,0,inventory}','[]');
  rev:=(public.ro_cloud_replace(token,rev,complete)->>'revision')::uuid;
  compact:=jsonb_set(compact,'{body,data,ro-survivors.characters.v1,0,inventory}','[]');
  assert public.ro_cloud_commit(token,rev,compact)='{"full":true}'::jsonb;
  assert (select save=complete from public.ro_cloud_saves);
  reset role;
end;
$$;
rollback;
