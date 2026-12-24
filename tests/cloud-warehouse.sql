-- Run in a disposable database after cloud-warehouse.sql.
begin;
set local plpgsql.check_asserts = on;

-- Just before compaction, withdrawals can be scattered across all segments.
-- Offsets belong to the original list, including fully removed segments.
do $$
declare
  items jsonb;
  removed integer[];
begin
  select jsonb_agg(jsonb_build_object('uid','g'||i,'cards',jsonb_build_array(i,null)) order by i)
    into items from generate_series(0,4999) i;
  select array_agg(i*4 order by i) into removed from generate_series(0,1198) i;
  assert ro_guard.warehouse_slice(jsonb_path_query_array(items,'$[0 to 2499]'),0,removed)
      || ro_guard.warehouse_slice(jsonb_path_query_array(items,'$[2500 to last]'),2500,removed)
    = ro_guard.warehouse_without(items,removed);
  assert ro_guard.warehouse_slice('[1,2]',2,'{0,2,3,5}')='[]'::jsonb;
end;
$$;

do $$
declare
  player uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  claim jsonb;
  lease uuid;
  head uuid;
  pre_split uuid;
  migrated uuid;
  doc jsonb := '{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[{"id":"hero","slot":0}],
    "ro-survivors.account.v1":{"inventory":[]}}}';
  path text[] := '{data,ro-survivors.warehouse.v1}';
  overflow text[] := '{data,ro-survivors.reserve.v1}';
  gear jsonb := '[{"uid":"item","itemId":1105,"cards":[4115,null],"safe":true,"refine":5}]';
  ref jsonb := jsonb_build_object('count',1,'digest',repeat('a',64));
  payload jsonb := ref || jsonb_build_object('items',gear);
  prev jsonb;
  candidate jsonb;
  bad jsonb;
begin
  insert into auth.users(id) values(player),(peer);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player,'session_id',gen_random_uuid())::text,true);
  set local role authenticated;
  assert not has_table_privilege('authenticated','public.ro_cloud_warehouses','UPDATE');
  assert not has_table_privilege('authenticated','public.ro_cloud_warehouses','INSERT');
  assert not has_table_privilege('authenticated','public.ro_cloud_warehouses','DELETE');
  assert not has_table_privilege('anon','public.ro_cloud_warehouses','SELECT');
  assert not has_table_privilege('anon','public.ro_cloud_warehouse_parts','SELECT');
  assert not has_table_privilege('authenticated','public.ro_cloud_warehouse_parts','UPDATE');
  claim := public.ro_cloud_claim(gen_random_uuid());
  assert claim->'warehouse'='true';
  assert claim->'warehouseParts'='true';
  lease := (claim->>'lease_id')::uuid;
  prev := jsonb_set(doc,'{data,ro-survivors.account.v1,inventory}',gear);
  pre_split := (public.ro_cloud_commit(lease,null,prev)->>'revision')::uuid;
  candidate := jsonb_set(doc,path,payload);
  migrated := (public.ro_cloud_commit(lease,pre_split,candidate,null,true)->>'revision')::uuid;
  assert migrated is not null;
  assert (select save#>path=ref from public.ro_cloud_saves);
  assert (select items=gear and item_count=1 from public.ro_cloud_warehouses);
  assert (select parts::jsonb=jsonb_build_array(gear) from public.ro_cloud_warehouse_parts);
  candidate := jsonb_set(jsonb_set(doc,path,ref),'{data,ro-survivors.account.v1,kafra}','5');
  head := (public.ro_cloud_commit(lease,migrated,candidate,null,true)->>'revision')::uuid;
  assert head<>migrated and (select save=candidate from public.ro_cloud_saves);
  assert public.ro_cloud_commit(lease,pre_split,doc)='{"conflict":true}'::jsonb;
  assert public.ro_cloud_commit(gen_random_uuid(),head,doc)='{"locked":true}'::jsonb;
  for bad in select * from (values
    (doc), (jsonb_set(doc,path,ref||'{"count":5001}')),
    (jsonb_set(doc,path,payload||'{"count":2}')),
    (jsonb_set(doc,path,payload||'{"items":[{}]}')),
    (jsonb_set(doc,path,payload||'{"items":[{"uid":"other","cards":[],"itemId":1105}]}')),
    (jsonb_set(doc,path,ref||jsonb_build_object('digest',repeat('f',64)))),
    (jsonb_set(jsonb_set(doc,path,payload||jsonb_build_object('digest',repeat('f',64))),overflow,'{}'))
  ) q(b) loop
    begin
      perform public.ro_cloud_commit(lease,head,bad);
      raise exception 'Unexpectedly accepted invalid warehouse';
    exception when sqlstate 'PT422' then null; end;
    assert (select save=candidate and revision=head from public.ro_cloud_saves);
    assert (select count(*)=1 from public.ro_cloud_warehouses);
  end loop;
  -- Move the item back to the bag. Restore both the referenced warehouse
  -- and the older pre-split document, then rotate until neither is retained.
  head := (public.ro_cloud_commit(lease,head,jsonb_set(prev,path,
    jsonb_build_object('count',0,'items','[]'::jsonb,'digest',repeat('b',64))),null,true)->>'revision')::uuid;
  assert (select count(*)=2 from public.ro_cloud_warehouses);
  assert (select parts::jsonb='[[]]' from public.ro_cloud_warehouse_parts where digest=repeat('b',64));
  head := (public.ro_cloud_commit(lease,head,null,migrated)->>'revision')::uuid;
  assert (select save=jsonb_set(doc,path,ref) from public.ro_cloud_saves);
  head := (public.ro_cloud_commit(lease,head,null,pre_split)->>'revision')::uuid;
  assert (select save=prev from public.ro_cloud_saves);
  for i in 1..12 loop
    head := (public.ro_cloud_commit(lease,head,jsonb_set(prev,'{data,ro-survivors.account.v1,kafra}',to_jsonb(i)),null,true)->>'revision')::uuid;
  end loop;
  assert not exists(select from public.ro_cloud_warehouses);
  begin
    perform public.ro_cloud_commit(lease,head,jsonb_set(doc,overflow,payload));
    raise exception 'An ordinary new drop created a reserve';
  exception when sqlstate 'PT422' then null; end;
  assert (select revision=head and not (save->'data' ? 'ro-survivors.reserve.v1') from public.ro_cloud_saves);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',peer,'session_id',gen_random_uuid())::text,true);
  assert not exists(select from public.ro_cloud_warehouses);
  assert not exists(select from public.ro_cloud_warehouse_parts);
  lease := (public.ro_cloud_claim(gen_random_uuid())->>'lease_id')::uuid;
  begin
    perform public.ro_cloud_commit(lease,null,jsonb_set(doc,path,ref));
    raise exception 'Another player reused the original reference';
  exception when sqlstate 'PT422' then null; end;
  assert public.ro_cloud_commit(lease,null,jsonb_set(doc,path,payload)) ? 'revision';
  assert (select count(*)=1 from public.ro_cloud_warehouses);
end;
$$;
reset role;
-- Appending a drop to a large warehouse must not rewrite the entire snapshot.
do $$
declare
  player uuid := gen_random_uuid();
  lease uuid;
  head uuid;
  initial uuid;
  doc jsonb := '{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"inventory":[]}}}';
  path text[] := '{data,ro-survivors.warehouse.v1}';
  expected_items jsonb;
  part jsonb;
  prior text := repeat('0',64);
  extra jsonb;
begin
  insert into auth.users(id) values(player);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player,'session_id',gen_random_uuid())::text,true);
  set local role authenticated;
  lease := (public.ro_cloud_claim(gen_random_uuid())->>'lease_id')::uuid;
  select jsonb_agg(jsonb_build_object('uid','piece-'||i,'itemId',1105,'cards','[]'::jsonb) order by i)
    into expected_items from generate_series(1,4998) i;
  part := jsonb_build_object('items',expected_items,'count',4998,'digest',prior);
  initial := (public.ro_cloud_commit(lease,null,jsonb_set(doc,path,part))->>'revision')::uuid;
  head := initial;
  for i in 1..2 loop
    extra := jsonb_build_array(jsonb_build_object('uid','added-'||i,'itemId',1105,'cards','[]'::jsonb));
    part := jsonb_build_object('base',prior,'append',extra,'count',4998+i,'digest',repeat(i::text,64));
    begin
      perform public.ro_cloud_commit(lease,head,jsonb_set(doc,path,part || jsonb_build_object('base',repeat('f',64))));
      raise exception 'Unexpectedly accepted stale base';
    exception when sqlstate 'PT422' then null; end;
    begin
      perform public.ro_cloud_commit(lease,head,jsonb_set(doc,path,part || '{"append":[{}]}'));
      raise exception 'Unexpectedly accepted invalid equipment';
    exception when sqlstate 'PT422' then null; end;
    head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,part))->>'revision')::uuid;
    prior := part->>'digest';
    expected_items := expected_items || extra;
    assert (select s.items=expected_items from public.ro_cloud_warehouses s where s.digest=prior);
    assert (select w.tail_count=i and cardinality(w.parents)=1 and w.encoded_size=octet_length(expected_items::text)
      from public.ro_cloud_warehouse_segments w where w.digest=prior);
    assert (select save#>path=part-'base'-'append' from public.ro_cloud_saves);
  end loop;
  -- Rotate away the pre-append history. The first segment is still needed.
  doc := jsonb_set(doc,path,part-'base'-'append');
  for i in 1..12 loop
    head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,'{data,ro-survivors.account.v1,kafra}',to_jsonb(i)),null,true)->>'revision')::uuid;
  end loop;
  assert not exists(select from public.ro_cloud_history where revision=initial);
  assert (select count(*)=2 from public.ro_cloud_warehouse_segments);
  assert (select s.items=expected_items from public.ro_cloud_warehouses s where s.digest=prior);
  -- A full manual repeat of a segmented version must be accepted.
  assert public.ro_cloud_commit(lease,head,jsonb_set(doc,path,
    jsonb_build_object('items',expected_items,'digest',prior,'count',5000)),null,true) ? 'revision';
end;
$$;

reset role;
-- Remove from several segments at once, then reuse the old segments after
-- the logical indexes have shifted. Only the new tail should be written.
do $$
declare
  player uuid := gen_random_uuid();
  lease uuid;
  head uuid;
  saved uuid;
  initial uuid;
  doc jsonb := '{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"inventory":[]}}}';
  path text[] := '{data,ro-survivors.warehouse.v1}';
  bag text[] := '{data,ro-survivors.account.v1,inventory}';
  original jsonb;
  expected_items jsonb;
  extra jsonb := '[{"uid":"new","itemId":1105,"cards":[]},{"uid":"last","itemId":1105,"cards":[4115]}]';
  taken jsonb;
  prior text := repeat('a',64);
  target text := repeat('b',64);
  part jsonb;
  invalid jsonb;
  result jsonb;
begin
  insert into auth.users(id) values(player);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player,'session_id',gen_random_uuid())::text,true);
  set local role authenticated;
  result := public.ro_cloud_claim(gen_random_uuid());
  assert result->'warehouseRemoval'='true';
  lease := (result->>'lease_id')::uuid;
  select jsonb_agg(jsonb_build_object('uid','piece-'||i,'itemId',1105,'cards','[]'::jsonb) order by i)
    into original from generate_series(0,4997) i;
  part := jsonb_build_object('items',original,'count',4998,'digest',prior);
  initial := (public.ro_cloud_commit(lease,null,jsonb_set(doc,path,part))->>'revision')::uuid;
  part := jsonb_build_object('base',prior,'append',extra,'count',5000,'digest',target);
  saved := (public.ro_cloud_commit(lease,initial,jsonb_set(doc,path,part),null,true)->>'revision')::uuid;
  head := saved;
  original := original || extra;
  taken := jsonb_build_array(original->0,original->20,original->4999);
  doc := jsonb_set(doc,bag,taken);
  part := jsonb_build_object('base',target,'remove','[0,20,4999]'::jsonb,'count',4997,'digest',repeat('c',64));
  assert public.ro_cloud_commit(lease,initial,jsonb_set(doc,path,part))='{"conflict":true}'::jsonb;
  assert public.ro_cloud_commit(gen_random_uuid(),head,jsonb_set(doc,path,part))='{"locked":true}'::jsonb;
  for invalid in select * from jsonb_array_elements('[
    {"remove":[]},{"remove":[-1,20,4999]},{"remove":[0,0,4999]},{"remove":[20,0,4999]},
    {"remove":[0,20,5000]},{"remove":[0,20.1,4999]},{"remove":[0,"20",4999]},
    {"remove":[0,null,4999]},{"remove":null},{"remove":true},{"remove":{}},
    {"count":4996},{"items":[]},{"append":[{}],"count":4998},{"base":"wrong"}
  ]') loop
    begin
      perform public.ro_cloud_commit(lease,head,jsonb_set(doc,path,part||invalid));
      raise exception 'Invalid withdrawal accepted: %',invalid;
    exception when sqlstate 'PT422' then null; end;
  end loop;
  assert (select revision=head and save#>bag='[]'::jsonb from public.ro_cloud_saves);
  assert (select count(*)=2 from public.ro_cloud_warehouse_segments);
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,part),null,true)->>'revision')::uuid;
  expected_items := original - 4999 - 20 - 0;
  prior := part->>'digest';
  assert (select save#>path=part-'remove'-'base' and save#>bag=taken from public.ro_cloud_saves);
  assert (select s.items=expected_items from public.ro_cloud_warehouses s where s.digest=prior);
  assert (select tail_count=0 and omitted=array[0,20,4999] and cardinality(parents)=2
    and encoded_size=octet_length(expected_items::text) from public.ro_cloud_warehouse_segments where digest=prior);
  assert (select json_array_length(parts)=3 and jsonb_path_query_array(parts::jsonb,'$[*][*]')=expected_items
    from public.ro_cloud_warehouse_parts where digest=prior);
  begin
    perform public.ro_cloud_commit(lease,head,jsonb_set(doc,path,part||jsonb_build_object('count',4994)));
    raise exception 'Replayed withdrawal accepted';
  exception when sqlstate 'PT422' then null; end;

  -- After two earlier holes, logical index 19 is physical index 21.
  part := jsonb_build_object('base',prior,'remove','[0,19,4996]'::jsonb,
    'append',extra,'count',4996,'digest',repeat('d',64));
  expected_items := (expected_items - 4996 - 19 - 0) || extra;
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,part),null,true)->>'revision')::uuid;
  prior := part->>'digest';
  assert (select tail_count=2 and omitted=array[0,1,20,21,4998,4999]
    and encoded_size=octet_length(expected_items::text) from public.ro_cloud_warehouse_segments where digest=prior);
  assert (select jsonb_path_query_array(parts::jsonb,'$[*][*]')=expected_items
    from public.ro_cloud_warehouse_parts where digest=prior);
  assert (select s.items=expected_items from public.ro_cloud_warehouses s where s.digest=prior);

  part := jsonb_build_object('base',prior,'append',extra,'count',4998,'digest',repeat('e',64));
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,part),null,true)->>'revision')::uuid;
  prior := part->>'digest';
  expected_items := expected_items || extra;
  assert (select s.items=expected_items from public.ro_cloud_warehouses s where s.digest=prior);
  -- Force compaction and verify that restoring an earlier revision still works.
  part := jsonb_build_object('base',prior,'remove',(select jsonb_agg(i order by i) from generate_series(0,1193) i),
    'count',3804,'digest',repeat('f',64));
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,part),null,true)->>'revision')::uuid;
  assert (select cardinality(parents)=0 and cardinality(omitted)=0 and tail_count=3804
    and items->0=expected_items->1194 and items->3803=expected_items->4997
    from public.ro_cloud_warehouse_segments where digest=repeat('f',64));
  head := (public.ro_cloud_commit(lease,head,null,saved)->>'revision')::uuid;
  assert (select save#>bag='[]'::jsonb and save#>>array['data',path[2],'digest']=target from public.ro_cloud_saves);
  assert (select s.items=original from public.ro_cloud_warehouses s where s.digest=target);

  -- Withdrawing the two appended pieces exactly matches an existing version.
  part := jsonb_build_object('base',target,'remove','[4998,4999]'::jsonb,
    'count',4998,'digest',repeat('a',64));
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,part))->>'revision')::uuid;
  assert (select save#>path=part-'base'-'remove' from public.ro_cloud_saves);
end;
$$;

reset role;
-- Bag patches are wire-only. They must be resolved against the held row
-- before both the inventory checks and the warehouse write.
do $$
declare
  player uuid := gen_random_uuid();
  lease uuid;
  head uuid;
  first_revision uuid;
  reply jsonb;
  doc jsonb := '{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[{"id":"hero","slot":0}],
    "ro-survivors.account.v1":{"materials":{"984":2},"inventory":[]}}}';
  bag text[] := '{data,ro-survivors.account.v1,inventory}';
  vault text[] := '{data,ro-survivors.warehouse.v1}';
  original jsonb := '[{"uid":"a","itemId":1105,"cards":[null]},
    {"uid":"b","itemId":1106,"cards":[]},{"uid":"c","itemId":1105,"cards":[]}]';
  improved jsonb := '{"uid":"a","itemId":1105,"cards":[4115],"refine":1}';
  patch jsonb;
  invalid jsonb;
  proposed jsonb;
  stored jsonb;
begin
  insert into auth.users(id) values(player);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player,'session_id',gen_random_uuid())::text,true);
  set local role authenticated;
  reply := public.ro_cloud_claim(gen_random_uuid());
  assert reply @> '{"bagDelta":true,"gearDeltaLimit":1200}';
  lease := (reply->>'lease_id')::uuid;
  begin
    perform public.ro_cloud_commit(lease,null,jsonb_set(doc,bag,jsonb_build_object('base',gen_random_uuid(),'count',3)));
    raise exception 'Patch without an original bag accepted';
  exception when sqlstate 'PT422' then null; end;
  first_revision := (public.ro_cloud_commit(lease,null,jsonb_set(doc,bag,original))->>'revision')::uuid;
  patch := jsonb_build_object('base',first_revision,'count',3);
  doc := jsonb_set(doc,'{data,ro-survivors.characters.v1,0,level}','2');
  head := (public.ro_cloud_commit(lease,first_revision,jsonb_set(doc,bag,patch))->>'revision')::uuid;
  assert head<>first_revision;
  assert (select save=jsonb_set(doc,bag,original) from public.ro_cloud_saves);
  assert public.ro_cloud_commit(lease,first_revision,jsonb_set(doc,bag,patch))='{"conflict":true}'::jsonb;
  assert public.ro_cloud_commit(gen_random_uuid(),head,jsonb_set(doc,bag,patch))='{"locked":true}'::jsonb;

  patch := jsonb_build_object('base',head,'count',3);
  for invalid in select value from jsonb_array_elements('[
    {"base":"stale"},{"count":2},{"count":"3"},{"count":1.3},{"count":1201},
    {"extra":true},{"parts":null},{"parts":{}},{"parts":[]},{"parts":[[0,2]]},
    {"parts":[[0,4]]},{"parts":[[1,3]]},{"parts":[[0,2],[1,1]]},{"parts":[[0,2],[2,0]]},
    {"parts":[[-1,3]]},{"parts":[["0",3]]},{"parts":[[0,1.5]]},{"parts":[[0,3,4]]},
    {"parts":[[0,2],{}]},{"parts":[[0,2],{"uid":"bad","itemId":1105,"cards":[false]}]}
  ]') loop
    proposed := jsonb_set(doc,bag,patch||invalid);
    proposed := jsonb_set(proposed,vault,jsonb_build_object('digest',repeat('f',64),'count',1,
      'items',jsonb_build_array(original->0)));
    begin
      perform public.ro_cloud_commit(lease,head,proposed);
      raise exception 'Unexpectedly accepted bad bag delta %',invalid;
    exception when sqlstate 'PT422' then null; end;
    assert (select revision=head and save=jsonb_set(doc,bag,original) from public.ro_cloud_saves);
    assert not exists(select from public.ro_cloud_warehouse_segments);
  end loop;
  begin
    perform public.ro_cloud_replace(lease,head,jsonb_set(doc,bag,patch));
    raise exception 'Confirmed whole-save replacement accepted a bag reference';
  exception when sqlstate 'PT422' then null; end;

  -- Change the first item, store the second, and reorder the third.
  patch := jsonb_build_object('base',head,'count',2,'parts',jsonb_build_array('[2,1]'::jsonb,improved));
  proposed := jsonb_set(jsonb_set(doc,bag,patch),'{data,ro-survivors.account.v1,materials,984}','1');
  proposed := jsonb_set(proposed,vault,jsonb_build_object('digest',repeat('a',64),'count',1,
    'items',jsonb_build_array(original->1)));
  head := (public.ro_cloud_commit(lease,head,proposed)->>'revision')::uuid;
  select save into stored from public.ro_cloud_saves;
  assert stored#>bag=jsonb_build_array(original->2,improved);
  assert stored#>>'{data,ro-survivors.account.v1,materials,984}'='1';
  assert (select items=jsonb_build_array(original->1) from public.ro_cloud_warehouses);
  -- A wrong warehouse base must also roll back the bag half of a withdrawal.
  patch := jsonb_build_object('base',head,'count',3,'parts',jsonb_build_array('[0,2]'::jsonb,original->1));
  proposed := jsonb_set(jsonb_set(stored,bag,patch),vault,jsonb_build_object(
    'base',repeat('f',64),'remove','[0]'::jsonb,'digest',repeat('b',64),'count',0));
  begin
    perform public.ro_cloud_commit(lease,head,proposed);
    raise exception 'Withdrawal with stale warehouse accepted';
  exception when sqlstate 'PT422' then null; end;
  assert (select save=stored and revision=head from public.ro_cloud_saves);
  proposed := jsonb_set(proposed,'{data,ro-survivors.warehouse.v1,base}',to_jsonb(repeat('a',64)));
  head := (public.ro_cloud_commit(lease,head,proposed)->>'revision')::uuid;
  assert (select save#>bag=jsonb_build_array(original->2,improved,original->1)
    and save#>vault->>'count'='0' from public.ro_cloud_saves);
  assert public.ro_cloud_commit(lease,head,null,first_revision) ? 'revision';
  assert (select save#>bag=original and save#>vault is null from public.ro_cloud_saves);
  assert not exists(select from public.ro_cloud_history where jsonb_typeof(save#>bag)='object');
end;
$$;
reset role;
-- Initial migration, direct sales, and withdrawals share immutable 128-piece
-- reserve blocks. Removing over 1,200 items never collapses the new list.
do $$
declare
  actor uuid:=gen_random_uuid();
  lease uuid;
  rev uuid;
  old_rev uuid;
  inventory jsonb;
  expected_items jsonb;
  original jsonb;
  head jsonb;
  token text:=repeat('1',64);
  target text:=repeat('2',64);
  pending text[]:='{data,ro-survivors.reserve.v1}';
  bag text[]:='{data,ro-survivors.account.v1,inventory}';
  doc jsonb:='{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"inventory":[]}}}';
  part jsonb;
  links text[];
  before_blocks text[];
  removals jsonb;
begin
  insert into auth.users(id) values(actor);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'session_id',gen_random_uuid())::text,true);
  select jsonb_agg(jsonb_build_object('uid','x'||i,'itemId',1105,'cards','[]'::jsonb) order by i)
    into inventory from generate_series(1,8560) i;
  original:=jsonb_path_query_array(inventory,'$[6000 to last]');
  set local role authenticated;
  lease:=(public.ro_cloud_claim(gen_random_uuid())->>'lease_id')::uuid;
  rev:=(public.ro_cloud_commit(lease,null,jsonb_set(doc,bag,inventory))->>'revision')::uuid;
  doc:=jsonb_set(doc,bag,jsonb_path_query_array(inventory,'$[0 to 999]'));
  doc:=jsonb_set(doc,'{data,ro-survivors.warehouse.v1}',jsonb_build_object('digest',repeat('3',64),
    'count',5000,'items',jsonb_path_query_array(inventory,'$[1000 to 5999]')));
  part:=jsonb_build_object('digest',token,'count',2560,'items',original);
  rev:=(public.ro_cloud_commit(lease,rev,jsonb_set(doc,pending,part))->>'revision')::uuid;
  old_rev:=rev;
  doc:=doc#-'{data,ro-survivors.warehouse.v1,items}';
  select parents into strict before_blocks from public.ro_cloud_warehouse_segments where digest=token;
  assert cardinality(before_blocks)=20;
  assert (select w.items=original from public.ro_cloud_warehouses w where digest=token);
  for part in select value from jsonb_array_elements(jsonb_build_array(
    jsonb_build_object('base',token,'digest',target,'count',2561,'append',jsonb_build_array(original->0)),
    jsonb_build_object('digest',target,'count',2561,'items',original||jsonb_build_array(original->0)),
    jsonb_build_object('digest',target,'count',2560,'items',jsonb_set(original,'{0,refine}','5')),
    jsonb_build_object('base',token,'digest',target,'count',2560,'remove','[0]'::jsonb,'append',jsonb_build_array(original->0))))
  loop
    begin
      perform public.ro_cloud_commit(lease,rev,jsonb_set(doc,pending,part));
      raise exception 'Unexpected reserve growth';
    exception when sqlstate 'PT422' then null; end;
  end loop;
  part:=jsonb_build_object('base',token,'digest',target,'count',2558,'remove','[0,130]'::jsonb);
  rev:=(public.ro_cloud_commit(lease,rev,jsonb_set(doc,pending,part),null,true)->>'revision')::uuid;
  expected_items:=(original-130)-0;
  select parents into strict links from public.ro_cloud_warehouse_segments where digest=target;
  assert links[3:20]=before_blocks[3:20] and links[1]<>before_blocks[1] and links[2]<>before_blocks[2];
  assert (select w.items=expected_items from public.ro_cloud_warehouses w where digest=target);
  assert (select encoded_size=octet_length(expected_items::text) from public.ro_cloud_warehouse_segments where digest=target);
  assert (select w.items=original from public.ro_cloud_warehouses w where digest=token);
  select jsonb_agg(n order by n) into removals from generate_series(0,1199) n;
  part:=jsonb_build_object('base',target,'digest',repeat('4',64),'count',1358,'remove',removals);
  rev:=(public.ro_cloud_commit(lease,rev,jsonb_set(doc,pending,part))->>'revision')::uuid;
  expected_items:=jsonb_path_query_array(expected_items,'$[1200 to last]');
  assert (select w.items=expected_items from public.ro_cloud_warehouses w where digest=repeat('4',64));
  assert (select tail_count=0 and cardinality(parents)=11 and parents[11]=before_blocks[20]
    from public.ro_cloud_warehouse_segments where digest=repeat('4',64));
  assert (select json_array_length(parts)=12 from public.ro_cloud_warehouse_parts where digest=repeat('4',64));
  -- Full-wire fallback after a reload must retain all unchanged blocks.
  part:=jsonb_build_object('digest',repeat('5',64),'count',1357,'items',expected_items-0);
  rev:=(public.ro_cloud_commit(lease,rev,jsonb_set(doc,pending,part))->>'revision')::uuid;
  assert (select cardinality(parents)=11 and parents[11]=before_blocks[20]
    from public.ro_cloud_warehouse_segments where digest=repeat('5',64));
  assert public.ro_cloud_commit(lease,rev,null,old_rev) ? 'revision';
  assert (select w.items=original from public.ro_cloud_warehouses w where digest=token);
  reset role;
end;
$$;
rollback;
