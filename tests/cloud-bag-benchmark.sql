-- Run on an idle disposable PostgreSQL 15+ cluster before and after
-- cloud-bag.sql. Requires cloud-warehouse.sql first. Without a checkpoint
-- or concurrent writers, WAL insert distance approximates per-save writes.
-- Measures the RPC and payload setup, excluding connection and COMMIT.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
  actor uuid := gen_random_uuid();
  token uuid;
  head uuid;
  doc jsonb := '{"format":"ro-survivors-save","version":1,"data":{"ro-survivors.characters.v1":[{"id":"hero","slot":0}],"ro-survivors.account.v1":{"inventory":[],"kafra":125}}}';
  path text[] := '{data,ro-survivors.account.v1,inventory}';
  items jsonb;
  piece jsonb;
  payload jsonb;
  wal pg_lsn;
  started timestamptz;
  kind text;
  reps int := 20; -- keep all three batches below the refinement warning quota
begin
  -- Isolate the next simulated account. Keep the configured pack switch.
  if to_regclass('ro_guard.gear_rollout') is not null then
    update ro_guard.gear_rollout set next_at='-infinity' where stage='pack';
    raise notice 'pack enabled %',(select enabled from ro_guard.gear_rollout where stage='pack');
  end if;
  insert into auth.users(id) values(actor);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'session_id',gen_random_uuid())::text,true);
  token:=(public.ro_cloud_claim(gen_random_uuid())->>'lease_id')::uuid;
  select jsonb_agg(jsonb_build_object('uid',md5(i::text),'itemId',1105,'quality',2,'tier',1,'refine',0,
    'cards',jsonb_build_array((ro_guard.registry(false))[1+i%8],null),'affixes',jsonb_build_array(jsonb_build_object('stat','atk','value',1+i%9)),
    'jewels','[]'::jsonb) order by i) into items from generate_series(1,100) i;
  doc:=jsonb_set(doc,path,items);
  head:=(public.ro_cloud_commit(token,null,doc)->>'revision')::uuid;
  foreach kind in array array['same','one','same','one','same','one'] loop
    for i in 0..reps loop
      if i=1 then wal:=pg_current_wal_insert_lsn();started:=clock_timestamp();end if;
      payload:=jsonb_set(doc,'{data,ro-survivors.characters.v1,0,jobExp}',to_jsonb(i));
      if kind='same' then
        payload:=jsonb_set(payload,path,jsonb_build_object('base',head,'count',100));
      else
        piece:=jsonb_set(items->50,'{refine}',to_jsonb(i%2+1));
        payload:=jsonb_set(payload,path,jsonb_build_object('base',head,'count',100,'parts',
            jsonb_build_array('[0,50]'::jsonb,piece,'[51,49]'::jsonb)));
      end if;
      head:=(public.ro_cloud_commit(token,head,payload)->>'revision')::uuid;
      assert head is not null;
    end loop;
    raise notice '%: % wal bytes per write, % ms',kind,round(pg_wal_lsn_diff(pg_current_wal_insert_lsn(),wal)/reps),round(extract(epoch from clock_timestamp()-started)*1000/reps,3);
  end loop;
  -- Compare the two operations for which a tiny patch can still touch
  -- every physical row. Keep the final refinement and character progress.
  select save into doc from public.ro_cloud_saves where owner_id=actor;
  select jsonb_agg(g.item || '{"safe":true}' order by g.n) into items
    from jsonb_array_elements(doc#>path) with ordinality g(item,n);
  foreach kind in array array['protect 100','remove 100'] loop
    payload:=jsonb_set(doc,path,case when kind='protect 100' then items else '[]'::jsonb end);
    wal:=pg_current_wal_insert_lsn();
    head:=(public.ro_cloud_commit(token,head,payload)->>'revision')::uuid;
    raise notice '% produced % WAL bytes',kind,pg_wal_lsn_diff(pg_current_wal_insert_lsn(),wal);
    assert (select revision=head and save=payload from public.ro_cloud_saves where owner_id=actor);
  end loop;
  assert not exists(select from ro_guard.save_rejections where owner_id=actor),
    'benchmark triggered diagnostic writes';
end;
$$;
rollback;
