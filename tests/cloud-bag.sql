-- Disposable PostgreSQL database after cloud-bag.sql. Physical tuple IDs
-- distinguish a real skipped write from rewriting the same JSON value.
begin;
set local plpgsql.check_asserts=on;
update ro_guard.gear_rollout set enabled=true,next_at='-infinity' where stage='pack';
do $$
declare
  player uuid := gen_random_uuid();
  other_player uuid := gen_random_uuid();
  claims text := jsonb_build_object('sub',player,'session_id',gen_random_uuid())::text;
  path constant text[] := '{data,ro-survivors.account.v1,inventory}';
  doc jsonb := '{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[{"id":"hero","slot":0}],
    "ro-survivors.account.v1":{"inventory":[],"kafra":12}}}';
  original jsonb;
  changed jsonb;
  piece jsonb;
  patch jsonb;
  candidate jsonb;
  lease uuid;
  head uuid;
  first_revision uuid;
  before_rows tid[];
  after_rows tid[];
begin
  insert into auth.users(id) values(player),(other_player);
  perform set_config('request.jwt.claims',claims,true);
  select jsonb_agg(jsonb_build_object('uid','g'||i,'itemId',1105,'cards',jsonb_build_array(4001)) order by i)
    into original from generate_series(1,100) i;
  set local role authenticated;
  assert not has_schema_privilege('authenticated','ro_guard','usage');
  assert not has_table_privilege('authenticated','public.ro_cloud_saves','update');
  lease := (public.ro_cloud_claim(gen_random_uuid())->>'lease_id')::uuid;
  first_revision := (public.ro_cloud_commit(lease,null,jsonb_set(doc,path,original))->>'revision')::uuid;
  assert (select save#>path=original from public.ro_cloud_saves);
  reset role;
  set constraints all immediate;
  set constraints all deferred;
  assert (select save#>path='[]'::jsonb and cardinality(bag_slots)=100
    and bag_bytes=octet_length(original::text)-2 from ro_guard.cloud_save_heads where owner_id=player);
  select array_agg(ctid order by slot) into before_rows from ro_guard.cloud_bag_items where owner_id=player;
  assert cardinality(before_rows)=100;

  -- Character progress only, followed by a pure reorder. Neither touches a gear row.
  set local role authenticated;
  doc := jsonb_set(doc,'{data,ro-survivors.characters.v1,0,jobExp}','23');
  patch := jsonb_build_object('base',first_revision,'count',100);
  head := (public.ro_cloud_commit(lease,first_revision,jsonb_set(doc,path,patch))->>'revision')::uuid;
  assert head<>first_revision and (select save#>path=original from public.ro_cloud_saves);
  patch := jsonb_build_object('base',head,'count',100,'parts','[[50,50],[0,50]]'::jsonb);
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,patch))->>'revision')::uuid;
  assert (select save#>path->0=original->50 and save#>path->99=original->49 from public.ro_cloud_saves);
  reset role;
  assert (select array_agg(ctid order by slot)=before_rows from ro_guard.cloud_bag_items where owner_id=player);

  -- Refine the first displayed item. It is still stored in slot 51.
  set local role authenticated;
  piece := (original->50)||'{"refine":1}';
  patch := jsonb_build_object('base',head,'count',100,'parts',jsonb_build_array(piece,'[1,99]'::jsonb));
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,patch))->>'revision')::uuid;
  select save#>path into changed from public.ro_cloud_saves;
  assert changed->0=piece;
  reset role;
  select array_agg(ctid order by slot) into after_rows from ro_guard.cloud_bag_items where owner_id=player;
  assert cardinality(after_rows)=100 and after_rows[51]<>before_rows[51]
    and after_rows[1:50]=before_rows[1:50] and after_rows[52:100]=before_rows[52:100];
  assert (select remaining=39 from ro_guard.budgets where owner_id=player and kind='refine');
  assert not exists(select from ro_guard.save_rejections where owner_id=player);

  -- Delete one item and refine another after the hole. No row shifts.
  set local role authenticated;
  patch := jsonb_build_object('base',head,'count',99,'parts','[[0,1],[2,98]]'::jsonb);
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,patch))->>'revision')::uuid;
  piece := (changed->2)||'{"refine":2}';
  patch := jsonb_build_object('base',head,'count',99,'parts',jsonb_build_array('[0,1]'::jsonb,piece,'[2,97]'::jsonb));
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,patch))->>'revision')::uuid;
  assert (select save#>path=jsonb_set(changed-1,'{1}',piece) from public.ro_cloud_saves);
  reset role;
  assert (select count(*)=99 and count(*) filter(where slot=52)=0
    and count(*) filter(where ctid=after_rows[slot])=98 from ro_guard.cloud_bag_items where owner_id=player);

  -- Reuse the free slot. The complete upload fallback also keeps matching rows.
  candidate := jsonb_set(doc,path,jsonb_set(changed,'{2}',piece));
  select array_agg(ctid order by slot) into before_rows from ro_guard.cloud_bag_items where owner_id=player;
  set local role authenticated;
  head := (public.ro_cloud_commit(lease,head,candidate,null,true)->>'revision')::uuid;
  assert (select save=candidate from public.ro_cloud_saves);
  assert (public.ro_cloud_commit(lease,head,candidate)->>'revision')::uuid=head;
  reset role;
  assert (select count(*)=100 and count(*) filter(where ctid=any(before_rows))=99
    from ro_guard.cloud_bag_items where owner_id=player);

  -- Rejected changes, including a reference whose expanded size would
  -- exceed 16 MiB, must leave the previous items and revision intact.
  patch := jsonb_build_object('base',head,'count',100);
  candidate := jsonb_set(doc,path,patch);
  candidate := candidate || jsonb_build_object('padding',repeat('x',16776000));
  assert octet_length(candidate::text)<16777216;
  set local role authenticated;
  begin
    perform public.ro_cloud_commit(lease,head,candidate);
    raise exception 'Accepted oversized expanded inventory';
  exception when sqlstate 'PT422' then null; end;
  assert (select revision=head from public.ro_cloud_saves);
  assert (select save#>path=original from public.ro_cloud_history where revision=first_revision);
  head := (public.ro_cloud_commit(lease,head,null,first_revision)->>'revision')::uuid;
  assert (select save=jsonb_set(doc#-'{data,ro-survivors.characters.v1,0,jobExp}',path,original)
    from public.ro_cloud_saves);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other_player)::text,true);
  assert not exists(select from public.ro_cloud_saves);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player,'is_anonymous',true)::text,true);
  assert not exists(select from public.ro_cloud_saves);
  perform set_config('request.jwt.claims',claims,true);

  -- Historical duplicate UIDs and exact duplicates retain their multiplicity.
  changed := jsonb_build_array(original->1,original->1,(original->1)||'{"refine":1}');
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,changed))->>'revision')::uuid;
  assert (select save#>path=changed from public.ro_cloud_saves);
  head := (public.ro_cloud_commit(lease,head,doc)->>'revision')::uuid;
  assert (select save=doc from public.ro_cloud_saves);
  reset role;
  assert not exists(select from ro_guard.cloud_bag_items where owner_id=player);

  -- The next simulated conversion gets its own time slot.
  update ro_guard.gear_rollout set next_at='-infinity' where stage='pack';
  -- Oversized legacy arrays stay inline until they return to patchable size.
  select jsonb_agg(jsonb_build_object('uid','l'||i,'itemId',1105,'cards','[]'::jsonb))
    into changed from generate_series(1,513) i;
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,changed))->>'revision')::uuid;
  assert (select bag_slots is null and save#>path=changed from ro_guard.cloud_save_heads where owner_id=player);
  head := (public.ro_cloud_commit(lease,head,jsonb_set(doc,path,original))->>'revision')::uuid;
  assert (select count(*)=100 from ro_guard.cloud_bag_items where owner_id=player);
  -- Upgrade a previously split bag with packing now disabled. Retain the
  -- exact historical contents, then write subsequent patches inline.
  update ro_guard.gear_rollout set enabled=false where stage='pack';
  patch:=jsonb_build_object('base',head,'count',100,'parts','[[99,1],[0,99]]'::jsonb);
  head:=(public.ro_cloud_commit(lease,head,jsonb_set(doc,path,patch))->>'revision')::uuid;
  assert (select bag_slots is null and bag_bytes is null and save#>path=jsonb_build_array(original->99)||(original-99)
    from ro_guard.cloud_save_heads where owner_id=player);
  assert not exists(select from ro_guard.cloud_bag_items where owner_id=player);
  patch:=jsonb_build_object('base',head,'count',100,'parts','[[1,99],[0,1]]'::jsonb);
  head:=(public.ro_cloud_commit(lease,head,jsonb_set(doc,path,patch))->>'revision')::uuid;
  assert (select save#>path=original from public.ro_cloud_saves where owner_id=player and revision=head);
  assert not exists(select from ro_guard.cloud_bag_items where owner_id=player);
  delete from auth.users where id=player;
  assert not exists(select from ro_guard.cloud_bag_items where owner_id=player);
end;
$$;
rollback;
