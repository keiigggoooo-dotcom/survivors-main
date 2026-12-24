-- Disposable database only. Exercise the default non-split rollout,
-- the equipped items and the full 1,200-item transport boundary.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
  player uuid := gen_random_uuid();
  device uuid := gen_random_uuid();
  rev uuid;
  token uuid;
  data jsonb := '{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"inventory":[]}}}';
  bag constant text[] := '{data,ro-survivors.account.v1,inventory}';
  vault constant text[] := '{data,ro-survivors.warehouse.v1}';
  chars constant text[] := '{data,ro-survivors.characters.v1}';
  fixture jsonb;
  roster jsonb;
  patch jsonb;
  expected jsonb;
  cuts jsonb;
  reply jsonb;
begin
  assert (select not enabled from ro_guard.gear_rollout where stage='pack');
  update ro_guard.gear_rollout set enabled=false where stage='admit';
  insert into auth.users(id) values(player);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player,'session_id',gen_random_uuid())::text,true);
  select jsonb_agg(jsonb_build_object('uid','g'||i,'itemId',1105,'cards','[]'::jsonb) order by i)
    into fixture from generate_series(0,6199) i;
  select jsonb_agg(jsonb_build_object('id','c'||i,'slot',i,'equipped',
    (select jsonb_object_agg('slot'||j,'g'||(10*i+j)) from generate_series(0,9) j)) order by i)
    into roster from generate_series(0,19) i;
  data:=jsonb_set(data,chars,roster);
  set local role authenticated;
  reply:=public.ro_cloud_claim(device);
  assert reply @> '{"gearDeltaLimit":1200,"bagDelta":true,"warehouseRemoval":true}';
  token:=(reply->>'lease_id')::uuid;
  expected:=jsonb_path_query_array(fixture,'$[0 to 1199]');
  rev:=(public.ro_cloud_commit(token,null,jsonb_set(data,bag,expected))->>'revision')::uuid;
  assert rev is not null and not (public.ro_cloud_claim(device) ? 'defer_gear');
  patch:=jsonb_build_object('base',rev,'count',1200,'parts','[[1199,1],[0,1199]]'::jsonb);
  rev:=(public.ro_cloud_commit(token,rev,jsonb_set(data,bag,patch))->>'revision')::uuid;
  assert (select save#>bag=jsonb_build_array(expected->1199)||(expected-1199) from public.ro_cloud_saves);
  patch:=jsonb_build_object('base',rev,'count',1200,'parts','[[1,1199],[0,1]]'::jsonb);
  rev:=(public.ro_cloud_commit(token,rev,jsonb_set(data,bag,patch))->>'revision')::uuid;
  assert (select save#>bag=expected from public.ro_cloud_saves);
  begin
    patch:=jsonb_build_object('base',rev,'count',1201,'parts',jsonb_build_array('[0,1200]'::jsonb,fixture->1200));
    perform public.ro_cloud_commit(token,rev,jsonb_set(data,bag,patch));
    raise exception 'Accepted 1201-piece patch';
  exception when sqlstate 'PT422' then null; end;
  -- Oversized complete imports are preserved, but cannot be the base of a patch.
  rev:=(public.ro_cloud_commit(token,rev,jsonb_set(data,bag,expected||jsonb_build_array(fixture->1200)))->>'revision')::uuid;
  assert rev is not null and public.ro_cloud_claim(device) ? 'defer_gear';
  begin
    patch:=jsonb_build_object('base',rev,'count',1200,'parts','[[0,1200]]'::jsonb);
    perform public.ro_cloud_commit(token,rev,jsonb_set(data,bag,patch));
    raise exception 'Accepted 1201-piece source';
  exception when sqlstate 'PT422' then null; end;
  -- Fill 1,000 free slots in one withdrawal. Inventory and the retained vault
  -- must reconstruct the complete original array in order.
  data:=jsonb_set(data,bag,jsonb_path_query_array(fixture,'$[0 to 199]'));
  rev:=(public.ro_cloud_commit(token,rev,jsonb_set(data,vault,jsonb_build_object('digest',repeat('a',64),
    'count',5000,'items',jsonb_path_query_array(fixture,'$[200 to 5199]'))))->>'revision')::uuid;
  select jsonb_agg(i order by i) into cuts from generate_series(0,999) i;
  patch:=jsonb_build_object('base',rev,'count',1200,'parts',
    jsonb_build_array('[0,200]'::jsonb)||jsonb_path_query_array(fixture,'$[200 to 1199]'));
  rev:=(public.ro_cloud_commit(token,rev,jsonb_set(jsonb_set(data,bag,patch),vault,
    jsonb_build_object('base',repeat('a',64),'digest',repeat('b',64),'count',4000,'remove',cuts)))->>'revision')::uuid;
  assert (select save#>bag=expected and revision=rev from public.ro_cloud_saves);
  assert (select w.items=jsonb_path_query_array(fixture,'$[1200 to 5199]') from public.ro_cloud_warehouses w
    where w.digest=repeat('b',64));
  reset role;
  assert not exists(select from ro_guard.cloud_bag_items where owner_id=player);
  assert not exists(select from ro_guard.save_rejections where owner_id=player);
  assert not has_function_privilege('authenticated','ro_guard.withdrawn_gear(uuid,jsonb,jsonb,jsonb)','execute');
  assert not has_function_privilege('authenticated','ro_guard.warehouse_pieces(uuid,text[],integer[])','execute');
  assert (select cardinality(omitted)=1000 from public.ro_cloud_warehouse_segments
    where owner_id=player and digest=repeat('b',64));
  select jsonb_agg(i order by i) into cuts from generate_series(0,1199) i;
  assert cardinality(ro_guard.warehouse_removals(cuts,5000))=1200;
  begin
    perform ro_guard.warehouse_removals(cuts||'[1200]'::jsonb,5000);
    raise exception 'Accepted 1201 removals';
  exception when sqlstate 'PT422' then null; end;
end;
$$;

-- Returned gear, cards, rarity and refinement consume no gain quota. A
-- genuine gain in the same request must still be charged and audited.
do $$
declare
  player uuid := gen_random_uuid();
  rev uuid;
  token uuid;
  data jsonb := '{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[{"id":"hero","slot":0}],"ro-survivors.account.v1":{"inventory":[]}}}';
  bag constant text[] := '{data,ro-survivors.account.v1,inventory}';
  vault constant text[] := '{data,ro-survivors.warehouse.v1}';
  gear jsonb;
  received jsonb;
begin
  insert into auth.users(id) values(player);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player,'session_id',gen_random_uuid())::text,true);
  token:=(public.ro_cloud_claim(gen_random_uuid())->>'lease_id')::uuid;
  select jsonb_agg(jsonb_build_object('uid','gear-'||i,'itemId',1105,'quality',4,'refine',5,
    'cards',jsonb_build_array(4001,null)) order by i) into gear from generate_series(1,260) i;
  rev:=(public.ro_cloud_commit(token,null,jsonb_set(data,vault,jsonb_build_object(
    'digest',repeat('a',64),'count',4,'items',jsonb_path_query_array(gear,'$[0 to 3]'))))->>'revision')::uuid;
  -- Two consecutive removals must use only the new holes in the second version.
  for i in 1..2 loop
    received:=jsonb_path_query_array(gear,'$[0 to 1]');
    if i=1 then received:=received-1; end if;
    rev:=(public.ro_cloud_commit(token,rev,jsonb_set(jsonb_set(data,bag,received),vault,jsonb_build_object(
      'base',repeat(chr(96+i),64),'digest',repeat(chr(97+i),64),'count',4-i,'remove','[0]'::jsonb)))->>'revision')::uuid;
    assert rev is not null and not exists(select from ro_guard.budgets where owner_id=player);
  end loop;
  -- Loss of the local snapshot sends a full warehouse instead of positions.
  received:=received||jsonb_build_array(gear->2);
  rev:=(public.ro_cloud_commit(token,rev,jsonb_set(jsonb_set(data,bag,received),vault,jsonb_build_object(
    'digest',repeat('d',64),'count',1,'items',jsonb_build_array(gear->3))))->>'revision')::uuid;
  assert rev is not null and not exists(select from ro_guard.budgets where owner_id=player);
  assert not exists(select from ro_guard.save_rejections where owner_id=player);
  -- The fourth piece has changed. A matching UID alone is not a transfer.
  received:=received||jsonb_build_array((gear->3)||'{"refine":6}');
  rev:=(public.ro_cloud_commit(token,rev,jsonb_set(jsonb_set(data,bag,received),vault,jsonb_build_object(
    'digest',repeat('e',64),'count',0,'items','[]'::jsonb)))->>'revision')::uuid;
  assert (select remaining=249 from ro_guard.budgets where owner_id=player and kind='gear');
  assert (select remaining=34 from ro_guard.budgets where owner_id=player and kind='refine');
  rev:=(public.ro_cloud_commit(token,rev,jsonb_set(jsonb_set(data,bag,gear),vault,jsonb_build_object(
    'digest',repeat('f',64),'count',1,'items',jsonb_build_array(gear->3))))->>'revision')::uuid;
  assert rev is not null and exists(select from ro_guard.save_rejections where owner_id=player
    and outcome='warning' and reason='Unexpected asset gain');
end;
$$;
rollback;
