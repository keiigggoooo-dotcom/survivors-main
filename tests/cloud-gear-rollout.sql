-- Run in a disposable database after cloud-bag.sql. No real accounts needed.
begin;
set local plpgsql.check_asserts=on;
update ro_guard.run_sync set enabled=true,bundle_full_bag=true;
update ro_guard.gear_rollout set next_at='-infinity', interval_ms=60000, enabled=false;
do $$
declare
  actor uuid:=gen_random_uuid();
  device uuid:=gen_random_uuid();
  lease uuid;
  rev uuid;
  legacy_rev uuid;
  legacy_save jsonb;
  claim jsonb;
  original jsonb;
  bag jsonb;
  vaulted jsonb;
  doc jsonb:='{"format":"ro-survivors-save","version":1,"exportedAt":"2026-12-30T00:00:00Z",
    "data":{"ro-survivors.characters.v1":[{"id":"hero","slot":19}],
    "ro-survivors.account.v1":{"inventory":[],"kafra":42},
    "ro-survivors.run.v1.hero":{"time":1,"runLoot":[],"runCards":[]}}}';
  body jsonb;
  patch jsonb;
  compact jsonb;
  ref jsonb;
  path text[]:='{data,ro-survivors.account.v1,inventory}';
  vault text[]:='{data,ro-survivors.warehouse.v1}';
  run_time text[]:='{data,ro-survivors.run.v1.hero,time}';
begin
  assert not has_function_privilege('authenticated','ro_guard.take_gear_slot(text)','execute');
  assert not has_table_privilege('authenticated','ro_guard.gear_rollout','update');
  assert not has_function_privilege('anon','public.ro_cloud_bag_over_limit()','execute');
  insert into auth.users(id) values(actor);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'session_id',gen_random_uuid())::text,true);
  select jsonb_agg(jsonb_build_object('uid','item'||i,'itemId',1105,'cards',jsonb_build_array(case when i=1 then 4148 else 4001 end,null)) order by i)
    into original from generate_series(1,5000) i;
  bag:=jsonb_path_query_array(original,'$[0 to 999]');
  vaulted:=jsonb_path_query_array(original,'$[1000 to last]');
  set local role authenticated;
  assert public.ro_cloud_bag_over_limit() is false; -- No cloud save yet.
  lease:=(public.ro_cloud_claim(device)->>'lease_id')::uuid;
  rev:=(public.ro_cloud_commit(lease,null,jsonb_set(doc,path,original))->>'revision')::uuid;
  claim:=public.ro_cloud_claim(device);
  assert claim @> '{"defer_gear":true,"run_sync":1,"run_storage":1}' and (claim->>'lease_id')::uuid=lease;
  -- A queued player can still save. The original oversized account may
  -- already be in the separate column used by the previous release.
  body:=jsonb_set(doc#-'{data,ro-survivors.account.v1}',run_time,'2')||jsonb_build_object('uploadId',gen_random_uuid());
  compact:=jsonb_build_object('format','ro-survivors-run-v1','body',body);
  rev:=(public.ro_cloud_commit(lease,rev,compact)->>'revision')::uuid;
  assert (select save#>path=original from public.ro_cloud_saves);
  assert public.ro_cloud_bag_over_limit() is true; -- Large unconverted checkpoint.
  assert public.ro_cloud_claim(device) ? 'defer_gear';
  select revision,save into strict legacy_rev,legacy_save from public.ro_cloud_saves;
  reset role;
  update public.ro_cloud_history set archived_at=now()-interval '6 minutes' where owner_id=actor;
  update ro_guard.gear_rollout set enabled=true where stage='admit';
  set local role authenticated;
  assert not (public.ro_cloud_claim(device) ? 'defer_gear');
  ref:=jsonb_build_object('digest',repeat('e',64),'count',4000);
  doc:=jsonb_set(jsonb_set(jsonb_set(doc,run_time,'2'),path,bag),vault,ref);
  rev:=(public.ro_cloud_commit(lease,rev,jsonb_set(doc,vault,ref||jsonb_build_object('items',vaulted)))->>'revision')::uuid;
  assert (select save=doc from public.ro_cloud_saves);
  assert public.ro_cloud_bag_over_limit() is false; -- 1,000 in the bag, 4,000 in storage.
  assert (select save=legacy_save from public.ro_cloud_history where revision=legacy_rev);
  assert (select vaulted=w.items from public.ro_cloud_warehouses w where w.digest=ref->>'digest');
  reset role;
  assert not exists(select from ro_guard.cloud_bag_items where owner_id=actor);
  assert not ro_guard.take_gear_slot('admit');
  set local role authenticated;
  -- Repeated checkpoints reuse both warehouse and inline bag. The client
  -- cannot alter the warehouse while asking the server to retain the bag.
  for i in 3..4 loop
    body:=jsonb_set(body,run_time,to_jsonb(i))||jsonb_build_object('uploadId',gen_random_uuid());
    compact:=jsonb_build_object('format','ro-survivors-run-v1','body',body);
    rev:=(public.ro_cloud_commit(lease,rev,compact)->>'revision')::uuid;
    assert rev is not null;
    assert public.ro_cloud_commit(lease,rev,jsonb_set(compact,'{body,data,ro-survivors.warehouse.v1}','[]'))='{"full":true}';
    assert (select save#>path=bag and save#>vault=ref from public.ro_cloud_saves);
    assert public.ro_cloud_bag_over_limit() is false; -- Bundled checkpoint.
  end loop;
  -- A real refinement can patch the inline predecessor while packing is paused.
  bag:=jsonb_set(bag,'{0,refine}','1');
  patch:=jsonb_build_object('base',rev,'count',1000,'parts',jsonb_build_array(bag->0,'[1,999]'::jsonb));
  rev:=(public.ro_cloud_commit(lease,rev,jsonb_set(doc,path,patch))->>'revision')::uuid;
  assert (select save#>path=bag from public.ro_cloud_saves);
  reset role;
  assert not exists(select from ro_guard.cloud_bag_items where owner_id=actor);
  -- Additional ordinary writes must leave the new 1,000-piece bag inline.
  set local role authenticated;
  patch:=jsonb_build_object('base',rev,'count',1000);
  doc:=jsonb_set(doc,'{data,ro-survivors.account.v1,kafra}','43');
  rev:=(public.ro_cloud_commit(lease,rev,jsonb_set(doc,path,patch))->>'revision')::uuid;
  assert rev is not null;
  rev:=(public.ro_cloud_commit(lease,rev,compact)->>'revision')::uuid;
  assert (select revision=rev and save#>path=bag and save#>vault=ref
      and save#>>'{data,ro-survivors.account.v1,kafra}'='43' from public.ro_cloud_saves);
  reset role;
  -- Restore the pre-warehouse checkpoint directly from a bundled head.
  assert (select jsonb_typeof(run_account)='array' from ro_guard.cloud_save_heads where owner_id=actor);
  set local role authenticated;
  rev:=(public.ro_cloud_commit(lease,rev,null,legacy_rev)->>'revision')::uuid;
  assert (select revision=rev and save=legacy_save and save#>path=original from public.ro_cloud_saves);
  reset role;
  assert not exists(select from ro_guard.budgets where owner_id=actor and kind='gear');
  assert not exists(select from ro_guard.cloud_bag_items where owner_id=actor);
  assert not exists(select from ro_guard.save_rejections where owner_id=actor);
end;
$$;

-- The same 1,001 items can be inside or outside the limit. A stale count
-- could either bypass admission pacing or leave an eligible player queued.
update ro_guard.gear_rollout set enabled=false where stage='admit';
do $$
declare
  actor uuid:=gen_random_uuid();
  device uuid:=gen_random_uuid();
  lease uuid;
  rev uuid;
  saved uuid;
  doc jsonb:='{"format":"ro-survivors-save","version":1,"exportedAt":"2026-12-31T00:00:00Z",
    "data":{"ro-survivors.characters.v1":[{"id":"hero","slot":0,"equipped":{"weapon":"g1"}}],
    "ro-survivors.account.v1":{"inventory":[]},
    "ro-survivors.run.v1.hero":{"time":1,"runLoot":[],"runCards":[]}}}';
  path constant text[]:='{data,ro-survivors.account.v1,inventory}';
  compact jsonb;
  edited jsonb;
  head_pos tid;
begin
  insert into auth.users(id) values(actor);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'session_id',gen_random_uuid())::text,true);
  doc:=jsonb_set(doc,path,(select jsonb_agg(jsonb_build_object('uid','g'||i,'itemId',1105,'cards','[]'::jsonb) order by i)
    from generate_series(1,1001) i));
  set local role authenticated;
  assert public.ro_cloud_bag_over_limit() is false; -- No cloud save yet.
  lease:=(public.ro_cloud_claim(device)->>'lease_id')::uuid;
  rev:=(public.ro_cloud_commit(lease,null,doc)->>'revision')::uuid;
  compact:=jsonb_build_object('format','ro-survivors-run-v1','body',
    jsonb_set(doc#-'{data,ro-survivors.account.v1}','{data,ro-survivors.run.v1.hero,time}','11')
      ||jsonb_build_object('uploadId',gen_random_uuid()));
  rev:=(public.ro_cloud_commit(lease,rev,compact)->>'revision')::uuid;
  reset role;
  select ctid into strict head_pos from ro_guard.cloud_save_heads where owner_id=actor and bag_unworn=1000;
  set local role authenticated;
  assert public.ro_cloud_bag_over_limit() is false; -- 1,001 total, one worn.
  for i in 1..3 loop
    assert not (public.ro_cloud_claim(device) ? 'defer_gear');
  end loop;
  reset role;
  assert (select ctid=head_pos and revision=rev from ro_guard.cloud_save_heads where owner_id=actor);
  -- Simulate a pre-upgrade row. A missing cache may never mean an empty bag.
  update ro_guard.cloud_save_heads set bag_unworn=null,gear_pending=null where owner_id=actor;
  set local role authenticated;
  select revision into strict rev from public.ro_cloud_saves;
  assert public.ro_cloud_bag_over_limit() is false; -- Old save, no cached count.
  assert not (public.ro_cloud_claim(device) ? 'defer_gear');
  reset role;
  assert (select not pending and revision=rev from ro_guard.legacy_gear_hints where owner_id=actor);
  assert (select revision=rev from ro_guard.cloud_save_heads where owner_id=actor);
  set local role authenticated;
  saved:=rev;
  edited:=jsonb_set(doc,'{data,ro-survivors.characters.v1,0,equipped}','{}');
  rev:=(public.ro_cloud_commit(lease,rev,edited,null,true)->>'revision')::uuid;
  assert public.ro_cloud_bag_over_limit() is true; -- 1,001 unworn.
  assert public.ro_cloud_claim(device) ? 'defer_gear';
  reset role;
  assert (select bag_unworn=1001 from ro_guard.cloud_save_heads where owner_id=actor);
  set local role authenticated;
  rev:=(public.ro_cloud_commit(lease,rev,doc)->>'revision')::uuid;
  assert not (public.ro_cloud_claim(device) ? 'defer_gear');
  -- The worn UID disappears, with neither the slot nor list length changing.
  edited:=jsonb_set(doc,path,jsonb_build_object('base',rev,'count',1001,
    'parts','[{"uid":"new","itemId":1105,"cards":[]},[1,1000]]'::jsonb));
  rev:=(public.ro_cloud_commit(lease,rev,edited)->>'revision')::uuid;
  assert public.ro_cloud_claim(device) ? 'defer_gear';
  rev:=(public.ro_cloud_commit(lease,rev,null,saved)->>'revision')::uuid;
  assert rev is not null and not (public.ro_cloud_claim(device) ? 'defer_gear');
  reset role;
  assert (select bag_unworn=1000 from ro_guard.cloud_save_heads where owner_id=actor);

  -- Small bags can rule out migration without counting worn UIDs. The
  -- marker must survive run-only writes but never an over-limit edit.
  set local role authenticated;
  edited:=jsonb_set(doc,path,jsonb_build_object('base',rev,'count',1000,'parts','[[0,1000]]'::jsonb));
  rev:=(public.ro_cloud_commit(lease,rev,edited)->>'revision')::uuid;
  assert rev is not null;
  rev:=(public.ro_cloud_commit(lease,rev,compact)->>'revision')::uuid;
  assert rev is not null;
  reset role;
  select ctid into strict head_pos from ro_guard.cloud_save_heads
    where owner_id=actor and bag_unworn=-1 and run_account is not null;
  set local role authenticated;
  assert not (public.ro_cloud_claim(device) ? 'defer_gear');
  reset role;
  assert (select ctid=head_pos and revision=rev from ro_guard.cloud_save_heads where owner_id=actor);
  set local role authenticated;
  edited:=jsonb_set(doc,'{data,ro-survivors.characters.v1,0,equipped}','{}');
  rev:=(public.ro_cloud_commit(lease,rev,edited)->>'revision')::uuid;
  assert rev is not null and public.ro_cloud_claim(device) ? 'defer_gear';
  reset role;
  assert (select bag_unworn=1001 from ro_guard.cloud_save_heads where owner_id=actor);
end;
$$;
reset role;
-- More than 1,200 items, including an existing pre-upgrade head. Only one
-- invitation is live even after the 5s interval passes. Lease renewals do
-- not change the grant deadline or rewrite a cached save.
do $$
declare
  one uuid:=gen_random_uuid();
  two uuid:=gen_random_uuid();
  first_device uuid:=gen_random_uuid();
  other_device uuid:=gen_random_uuid();
  account uuid;
  device uuid;
  token uuid;
  rev uuid;
  before_tid tid;
  until_at timestamptz;
  doc jsonb:='{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"inventory":[]}}}';
begin
  update ro_guard.gear_rollout set enabled=true,active_owner=null,active_until=null,next_at='-infinity' where stage='admit';
  doc:=jsonb_set(doc,'{data,ro-survivors.account.v1,inventory}',(select jsonb_agg(
    jsonb_build_object('uid','g'||i,'itemId',1105,'cards','[]'::jsonb)) from generate_series(1,5000) i));
  foreach account in array array[one,two] loop
    insert into auth.users(id) values(account);
    device:=case when account=one then first_device else other_device end;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',account,'session_id',gen_random_uuid())::text,true);
    token:=(public.ro_cloud_claim(device)->>'lease_id')::uuid;
    rev:=(public.ro_cloud_commit(token,null,doc)->>'revision')::uuid;
    assert (select gear_pending from ro_guard.cloud_save_heads where owner_id=account);
    if account=one then
      update ro_guard.cloud_save_heads set gear_pending=null where owner_id=account returning revision into rev;
      assert public.ro_cloud_bag_over_limit() is true;
      assert (select active_owner is null from ro_guard.gear_rollout where stage='admit');
      assert not public.ro_cloud_claim(device) ? 'defer_gear';
      select active_until into strict until_at from ro_guard.gear_rollout where stage='admit' and active_owner=one;
      select ctid into strict before_tid from ro_guard.legacy_gear_hints where owner_id=one and revision=rev and pending;
      assert not public.ro_cloud_claim(device) ? 'defer_gear';
      assert (select active_until=until_at from ro_guard.gear_rollout where stage='admit');
      assert (select ctid=before_tid from ro_guard.legacy_gear_hints where owner_id=one);
      update ro_guard.gear_rollout set next_at='-infinity' where stage='admit';
    else
      assert public.ro_cloud_claim(device) ? 'defer_gear';
      update ro_guard.gear_rollout set active_until=clock_timestamp()-interval '1 second' where stage='admit';
      assert not public.ro_cloud_claim(device) ? 'defer_gear';
      assert (select active_owner=two from ro_guard.gear_rollout where stage='admit');
    end if;
  end loop;
end;
$$;
rollback;
