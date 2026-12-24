-- Disposable database after cloud-bag.sql. Exercise the real lease, commit,
-- history and read interfaces with and without the storage optimization.
begin;
set local plpgsql.check_asserts=on;
update ro_guard.run_sync set enabled=true,bundle_full_bag=true;
update ro_guard.gear_rollout set enabled=false;
do $$
declare
  actor uuid;
  device uuid := gen_random_uuid();
  mobile uuid := gen_random_uuid();
  request_id uuid := gen_random_uuid();
  login jsonb;
  other_login jsonb;
  lease uuid;
  rev uuid;
  prior uuid;
  seed jsonb := '{"format":"ro-survivors-save","version":1,"exportedAt":"2026-12-31T00:00:00Z","data":{
    "ro-survivors.characters.v1":[{"id":"hero","slot":0}],
    "ro-survivors.account.v1":{"inventory":[],"kafra":2,"custom":{"keep":1}},
    "ro-survivors.run.v1.hero":{"time":1,"runLoot":[],"runCards":[]}}}';
  vault constant text[] := '{data,ro-survivors.warehouse.v1}';
  pending constant text[] := '{data,ro-survivors.reserve.v1}';
  account constant text[] := '{data,ro-survivors.account.v1}';
  bag constant text[] := '{data,ro-survivors.account.v1,inventory}';
  time_path constant text[] := '{data,ro-survivors.run.v1.hero,time}';
  original jsonb;
  fixture jsonb;
  inventory jsonb;
  roster jsonb;
  ref jsonb := jsonb_build_object('digest',repeat('a',64),'count',2);
  stored jsonb := '[{"uid":"v1","itemId":1105,"refine":2,"cards":[]},{"uid":"v2","itemId":1105,"cards":[]}]';
  doc jsonb;
  body jsonb;
  compact jsonb;
  expected jsonb;
  candidate jsonb;
  patch jsonb;
  scenario record;
begin
  assert not has_function_privilege('authenticated','ro_guard.unequipped_count(jsonb,jsonb)','execute');
  assert ro_guard.unequipped_count('[{"uid":"42"},{"uid":"g1"}]',
    '[{"equipped":{"weapon":42,"shield":"g1"}}]')=1;
  select jsonb_agg(jsonb_build_object('uid','g'||i,'itemId',1105,'cards','[]'::jsonb) order by i)
    into fixture from generate_series(0,1199) i;
  select jsonb_agg(jsonb_build_object('id','h'||i,'slot',i,'equipped',
    (select jsonb_object_agg('s'||j,'g'||(10*i+j)) from generate_series(0,9) j)) order by i)
    into roster from generate_series(0,19) i;
  for scenario in select * from (values
    (100,0,null,false), (999,0,null,false), (1000,1,null,false),
    (1001,0,null,false), (1000,0,1,false), (1000,0,0,true),
    (1200,200,null,true), (1001,1,null,true), (1000,0,null,true)
  ) as cases(total,worn,reserve,eligible) loop
    actor:=gen_random_uuid();
    login:=jsonb_build_object('sub',actor,'session_id',gen_random_uuid());
    insert into auth.users(id) values(actor);
    perform set_config('request.jwt.claims',login::text,true);
    select jsonb_agg(fixture->i order by i) into inventory from generate_series(0,scenario.total-1) i;
    doc:=jsonb_set(jsonb_set(seed,bag,inventory),vault,ref||jsonb_build_object('items',stored));
    if scenario.worn=1 then
      doc:=jsonb_set(doc,'{data,ro-survivors.characters.v1,0,equipped}',
        '{"weapon":"g0","other":"g0","stale":"missing"}');
    elsif scenario.worn=200 then
      doc:=jsonb_set(doc,'{data,ro-survivors.characters.v1}',roster);
    end if;
    if scenario.reserve is not null then
      doc:=jsonb_set(doc,pending,jsonb_build_object('digest',repeat('b',64),'count',scenario.reserve,
        'items',case when scenario.reserve=0 then '[]'::jsonb
          else '[{"uid":"p1","itemId":1105,"cards":[]}]'::jsonb end));
    end if;
    set local role authenticated;
    lease:=(public.ro_cloud_claim(device)->>'lease_id')::uuid;
    rev:=(public.ro_cloud_commit(lease,null,doc)->>'revision')::uuid;
    original:=jsonb_set(doc,vault,ref)#-'{data,ro-survivors.reserve.v1,items}';
    for tick in 1..2 loop
      expected:=jsonb_set(original,time_path,to_jsonb(tick*10))||jsonb_build_object('uploadId',gen_random_uuid());
      body:=expected#-account#-vault#-pending;
      compact:=jsonb_build_object('format','ro-survivors-run-v1','body',body);
      prior:=rev;
      rev:=(public.ro_cloud_commit(lease,prior,compact)->>'revision')::uuid;
      assert rev<>prior;
      assert (select save=expected and revision=rev from public.ro_cloud_saves);
      assert (public.ro_cloud_commit(lease,rev,compact)->>'revision')::uuid=rev;
      assert public.ro_cloud_commit(lease,prior,compact)='{"conflict":true}'::jsonb;
      assert public.ro_cloud_commit(lease,rev,jsonb_set(compact,'{body,data,ro-survivors.warehouse.v1}',
        ref||'{"count":0}'))='{"full":true}'::jsonb;
      assert public.ro_cloud_commit(lease,rev,jsonb_set(compact,'{body,data,ro-survivors.reserve.v1}',
        ref))='{"full":true}'::jsonb;
      assert (public.ro_cloud_commit(lease,rev,jsonb_set(compact,'{body,data,ro-survivors.warehouse.v1}',
        ref))->>'revision')::uuid=rev;
      reset role;
      assert (select (jsonb_typeof(run_account)='array')=scenario.eligible
        and bag_unworn is not distinct from
          (case when scenario.total>1000 then scenario.total-scenario.worn end)
        and (save#>vault is null)=scenario.eligible and bag_slots is null
        and (not scenario.eligible or (save=body and (run_account->0)->'ro-survivors.warehouse.v1'=ref))
        from ro_guard.cloud_save_heads where owner_id=actor);
      assert not exists(select from ro_guard.cloud_bag_items where owner_id=actor);
      set local role authenticated;
    end loop;
    reset role;
  end loop;

  -- Last case is a full bag. Force the next checkpoint to rotate history.
  assert (select octet_length(save::text)+run_account_bytes=
    octet_length(jsonb_set(expected,vault,stored)::text) from ro_guard.cloud_save_heads where owner_id=actor);
  -- The envelope and the account alone fit. Only restoring the omitted
  -- warehouse makes this checkpoint exceed the portable limit by one byte.
  candidate:=jsonb_set(compact,'{body,data,ro-survivors.run.v1.hero,padding}',
    to_jsonb(repeat('x',16777217-octet_length(jsonb_set(jsonb_set(expected,vault,stored),
      '{data,ro-survivors.run.v1.hero,padding}','""')::text))));
  begin
    perform public.ro_cloud_commit(lease,rev,candidate);
    raise exception 'Accepted oversized expanded save';
  exception when sqlstate 'PT422' then null; end;
  candidate:=null;
  assert (select save=expected from public.ro_cloud_saves where owner_id=actor and revision=rev);
  update public.ro_cloud_history set archived_at=now()-interval '6 minutes' where owner_id=actor;
  set local role authenticated;
  prior:=rev;
  compact:=jsonb_set(compact,'{body,data,ro-survivors.run.v1.hero,time}','30');
  rev:=(public.ro_cloud_commit(lease,rev,compact)->>'revision')::uuid;
  assert rev<>prior and (select save=expected from public.ro_cloud_history where revision=prior);
  expected:=jsonb_set(expected,time_path,'30');
  assert (select save=expected from public.ro_cloud_saves);
  assert (select items=stored from public.ro_cloud_warehouses where digest=ref->>'digest');
  -- A missing warehouse must not be interpreted as a request to erase it.
  begin
    perform public.ro_cloud_commit(lease,rev,expected#-vault);
    raise exception 'Accepted missing warehouse';
  exception when sqlstate 'PT422' then null; end;
  other_login:=jsonb_build_object('sub',actor,'session_id',gen_random_uuid());
  perform set_config('request.jwt.claims',other_login::text,true);
  assert public.ro_cloud_handoff('request',mobile,request_id)='waiting';
  perform set_config('request.jwt.claims',login::text,true);
  assert public.ro_cloud_handoff('finish',device,request_id,lease)='moved';
  assert public.ro_cloud_commit(lease,rev,compact)='{"locked":true}'::jsonb;
  perform set_config('request.jwt.claims',other_login::text,true);
  lease:=(public.ro_cloud_claim(mobile)->>'lease_id')::uuid;
  assert (select save=expected from public.ro_cloud_history where revision=rev);
  prior:=rev;
  -- Deposit, checkpoint with 999 loose items, then withdraw and fill again.
  patch:=jsonb_build_object('base',rev,'count',999,'parts','[[0,999]]'::jsonb);
  candidate:=jsonb_set(jsonb_set(expected,bag,patch),vault,jsonb_build_object('base',ref->>'digest',
    'digest',repeat('c',64),'count',3,'append',jsonb_build_array(inventory->999)));
  rev:=(public.ro_cloud_commit(lease,rev,candidate)->>'revision')::uuid;
  compact:=jsonb_set(compact,'{body,data,ro-survivors.run.v1.hero,time}','40');
  rev:=(public.ro_cloud_commit(lease,rev,compact)->>'revision')::uuid;
  assert (select save#>bag=inventory-999 and save#>vault->>'count'='3' from public.ro_cloud_saves);
  reset role;
  assert (select jsonb_typeof(run_account)='object' and save#>vault is not null
    from ro_guard.cloud_save_heads where owner_id=actor);
  set local role authenticated;
  patch:=jsonb_build_object('base',rev,'count',1000,'parts',jsonb_build_array('[0,999]'::jsonb,inventory->999));
  candidate:=jsonb_set(jsonb_set(expected,bag,patch),vault,
    ref||jsonb_build_object('base',repeat('c',64),'remove','[2]'::jsonb));
  rev:=(public.ro_cloud_commit(lease,rev,candidate)->>'revision')::uuid;
  assert (select save=expected from public.ro_cloud_saves);
  rev:=(public.ro_cloud_commit(lease,rev,compact)->>'revision')::uuid;
  reset role;
  assert (select jsonb_typeof(run_account)='array' from ro_guard.cloud_save_heads where owner_id=actor);
  assert not exists(select from ro_guard.save_rejections where owner_id=actor);
  -- Pause only the optimization. Read the existing bundled head, then
  -- transition back to ordinary compact sync on the next restored save.
  update ro_guard.run_sync set bundle_full_bag=false;
  set local role authenticated;
  assert public.ro_cloud_claim(mobile) @> '{"run_sync":1,"run_storage":1}';
  assert (select save=jsonb_set(expected,time_path,'40') from public.ro_cloud_saves);
  rev:=(public.ro_cloud_commit(lease,rev,null,prior)->>'revision')::uuid;
  assert (select save=expected and revision=rev from public.ro_cloud_saves);
  assert (select items=stored from public.ro_cloud_warehouses where digest=ref->>'digest');
  rev:=(public.ro_cloud_commit(lease,rev,compact)->>'revision')::uuid;
  assert (select save=jsonb_set(expected,time_path,'40') and revision=rev from public.ro_cloud_saves);
  reset role;
  assert (select jsonb_typeof(run_account)='object' and save#>vault=ref
    from ro_guard.cloud_save_heads where owner_id=actor);
end;
$$;
rollback;
