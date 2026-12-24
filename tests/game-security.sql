-- Run only in a disposable database with the game migrations installed.
begin;
set local plpgsql.check_asserts = on;
-- Checkpoint sizing uses the serialized UTF-8 length, including unknown
-- fields. Amount validation must reject fractions before casting to int.
do $$
declare
  doc jsonb := '{"format":"ro-survivors-save","version":1,"data":{"ro-survivors.characters.v1":[],"extra":"裝備"}}';
  invalid jsonb;
begin
  assert ro_guard.checked_backup_bytes(doc)=octet_length(doc::text);
  assert ro_guard.amount(null,99,1)=1 and ro_guard.amount('99.00',99)=99;
  foreach invalid in array array['0.001'::jsonb,'-1','100','"1"','null','false','{}','[]'] loop
    begin
      perform ro_guard.amount(invalid,99);
      raise exception 'Accepted invalid amount %',invalid;
    exception when sqlstate 'PT422' then assert sqlerrm='Invalid asset amount';
    end;
  end loop;
end;
$$;

do $$
declare
  player uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  device uuid := gen_random_uuid();
  lease uuid;
  head uuid;
  original uuid;
  doc jsonb := '{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[{"id":"alpha","slot":0,"level":31,"jobLevel":95}],
    "ro-survivors.account.v1":{"kafra":46567,"cards":{"4001":2},"jewels":{"g.agi.2":1},
      "inventory":[{"uid":"starter","itemId":1101,"cards":[],"refine":4}]}}}';
  candidate jsonb;
  path text[] := '{data,ro-survivors.account.v1}';
  change jsonb;
  invite uuid;
  replacement jsonb;
  replaced uuid;
begin
  insert into auth.users(id) values(player),(peer);
  insert into public.ro_player_profiles(owner_id,handle) values(player,'fixture1'),(peer,'fixture2');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player,'session_id',gen_random_uuid())::text,true);
  set local role authenticated;
  assert not has_schema_privilege('authenticated','ro_guard','usage');
  lease := (public.ro_cloud_claim(device)->>'lease_id')::uuid;
  candidate := jsonb_set(doc,path||'{kafra}'::text[],'10000001');
  original := (public.ro_cloud_commit(lease,null,candidate)->>'revision')::uuid;
  assert original is not null and (select save=candidate from public.ro_cloud_saves);
  head := (public.ro_cloud_commit(lease,original,doc,null,true)->>'revision')::uuid;
  assert head<>original and exists(select from public.ro_cloud_history where revision=original and save=candidate);
  assert not has_function_privilege('anon','public.ro_cloud_replace(uuid,uuid,jsonb)','execute');
  -- The same values must round-trip unchanged through every backup path.
  for change in select * from jsonb_array_elements('[
      {"kafra":-1},{"kafra":1.5},{"kafra":9999999},{"dust":1000000},
      {"cards":{"9999999":1}},{"cards":{"4001":9000}},{"materials":{"984":-10}},
      {"inventory":[{"uid":"a","itemId":999999,"cards":[]}]},
      {"inventory":[{"uid":"starter","itemId":1105,"cards":[]}]},
      {"inventory":[{"uid":"a","itemId":1101,"cards":[],"refine":11}]},
      {"inventory":[{"uid":"a","itemId":1101,"cards":[999999]}]},
      {"inventory":[{"uid":"a","itemId":1101,"cards":[],"affixes":[{"value":2000}]}]},
      {"inventory":[{"uid":"a","itemId":1101,"cards":[]},{"uid":"a","itemId":1101,"cards":[]}]}
    ]') loop
    candidate := jsonb_set(doc,path,(doc#>path)||change);
    head := (public.ro_cloud_commit(lease,head,candidate,null,true)->>'revision')::uuid;
    assert head is not null and (select save=candidate from public.ro_cloud_saves);
    head := (public.ro_cloud_commit(lease,head,doc)->>'revision')::uuid;
  end loop;
  -- A level above the cap is stored as Lv 99 with Lv 99's points, keeping the rest of the save.
  candidate := jsonb_set(doc,'{data,ro-survivors.characters.v1}','[
    {"id":"alpha","slot":0,"level":120,"exp":500,"jobLevel":50,"name":"keep",
      "stats":{"str":99,"agi":99,"vit":99,"int":1,"dex":90,"luk":1}},
    {"id":"beta","slot":1,"level":99,"exp":7,"jobLevel":50,"stats":{"str":90,"agi":60,"vit":60,"int":1,"dex":40,"luk":1}},
    {"id":"gamma","slot":2,"level":1e30,"jobLevel":1},
    {"id":"delta","slot":3,"level":250,"jobLevel":1,"stats":{"str":90,"agi":60,"vit":60,"int":1,"dex":40,"luk":1}}]');
  head := (public.ro_cloud_commit(lease,head,candidate)->>'revision')::uuid;
  assert head is not null;
  assert (select save#>'{data,ro-survivors.characters.v1}' from public.ro_cloud_saves)='[
    {"id":"alpha","slot":0,"level":99,"exp":0,"jobLevel":50,"name":"keep",
      "stats":{"str":67,"agi":67,"vit":67,"int":1,"dex":67,"luk":1}},
    {"id":"beta","slot":1,"level":99,"exp":7,"jobLevel":50,"stats":{"str":90,"agi":60,"vit":60,"int":1,"dex":40,"luk":1}},
    {"id":"gamma","slot":2,"level":99,"exp":0,"jobLevel":1,"stats":{"str":1,"agi":1,"vit":1,"int":1,"dex":1,"luk":1}},
    {"id":"delta","slot":3,"level":99,"exp":0,"jobLevel":1,"stats":{"str":90,"agi":60,"vit":60,"int":1,"dex":40,"luk":1}}]'::jsonb;
  assert (select save#>path=doc#>path from public.ro_cloud_saves);
  -- All 20 character slots can be backed up, and a 21st character is refused.
  candidate := jsonb_set(doc,'{data,ro-survivors.characters.v1}',
    (select jsonb_agg(jsonb_build_object('id','c'||n,'slot',n,'level',1,'jobLevel',1) order by n) from generate_series(0,19) n));
  head := (public.ro_cloud_commit(lease,head,candidate)->>'revision')::uuid;
  assert head is not null and (select save=candidate from public.ro_cloud_saves);
  begin
    perform public.ro_cloud_commit(lease,head,jsonb_insert(candidate,'{data,ro-survivors.characters.v1,-1}','{"id":"extra","slot":20}',true));
    raise exception 'Extra character accepted';
  exception when sqlstate 'PT422' then
    assert sqlerrm='Invalid character count';
  end;
  candidate := jsonb_set(doc,'{data,ro-survivors.run.v1.alpha}',
      '{"runLoot":[{"id":1101,"quality":999}],"runCards":[4001]}');
  head := (public.ro_cloud_commit(lease,head,candidate)->>'revision')::uuid;
  assert head is not null and (select save=candidate from public.ro_cloud_saves);
  replacement := jsonb_set(doc,path||'{kafra}'::text[],'99999999');
  assert public.ro_cloud_replace(gen_random_uuid(),head,replacement)='{"locked":true}'::jsonb;
  assert public.ro_cloud_replace(lease,original,replacement)='{"conflict":true}'::jsonb;
  assert (select revision=head and save=candidate from public.ro_cloud_saves);
  replaced := (public.ro_cloud_replace(lease,head,replacement)->>'revision')::uuid;
  assert replaced<>head and (select revision=replaced and save=replacement from public.ro_cloud_saves);
  assert exists(select from public.ro_cloud_history where revision=head and save=candidate);
  assert public.ro_cloud_commit(lease,replaced,null,head)->>'revision' is not null;
  assert (select save=candidate from public.ro_cloud_saves);
  select revision into head from public.ro_cloud_saves;
  -- A malformed document still fails before any advisory exception handler.
  for change in select * from jsonb_array_elements('[
    {"format":"other"},{"version":2},{"data":null},{"data":{"ro-survivors.characters.v1":{}}},
    {"data":{"ro-survivors.characters.v1":[{"id":"alpha","slot":0},{"id":"alpha","slot":1}]}},
    {"data":{"ro-survivors.characters.v1":[{"id":"a","slot":0},{"id":"b","slot":0}]}},
    {"data":{"ro-survivors.characters.v1":[{"id":"a","slot":20}]}},
    {"data":{"ro-survivors.characters.v1":[{"id":"a","slot":0,"level":"9"}]}},
    {"data":{"ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"kafra":"4"}}},
    {"data":{"ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"cards":[]}}},
    {"data":{"ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"cards":{"__proto__":1}}}},
    {"data":{"ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"materials":{"constructor":1}}}},
    {"data":{"ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"unlocks":[{"prototype":1}]}}},
    {"data":{"ro-survivors.characters.v1":[],"ro-survivors.account.v1":{"inventory":{}}}},
    {"data":{"ro-survivors.characters.v1":[],"ro-survivors.run.v1.a":{"runCards":{}}}}
  ]') loop
    begin
      perform public.ro_cloud_commit(lease,head,doc||change);
      raise exception 'Malformed backup accepted';
    exception when sqlstate 'PT422' then null;
    end;
    begin
      perform public.ro_cloud_replace(lease,head,doc||change);
      raise exception 'Malformed replacement accepted';
    exception when sqlstate 'PT422' then null;
    end;
  end loop;
  begin
    perform public.ro_cloud_commit(lease,head,jsonb_set(doc,'{data,too_big}',to_jsonb(repeat('x',16777216))));
    raise exception 'Oversized backup accepted';
  exception when sqlstate 'PT422' then null;
  end;
  assert (select revision=head and save=candidate from public.ro_cloud_saves);
  reset role;
  assert exists(select from ro_guard.save_rejections where owner_id=player and outcome='warning' and reason='Unexpected asset gain');
  assert exists(select from ro_guard.save_rejections where owner_id=player and outcome='warning' and operation='initial');
  assert exists(select from ro_guard.save_rejections where owner_id=player and outcome='warning' and operation='replace');
  set local role authenticated;
  for i in 1..10 loop
    assert public.ro_request_friend('fixture2')='outgoing';
    invite := (public.ro_friend_snapshot()->'contacts'->0->>'request_id')::uuid;
    assert public.ro_change_friend(invite,'cancel');
  end loop;
  begin
    perform public.ro_request_friend('fixture2');
    raise exception 'Invitation budget exceeded';
  exception when sqlstate 'PT429' then null;
  end;
  reset role;
  assert not exists(select from ro_guard.replacements where owner_id=player);
end;
$$;

-- A large shared bag must remain intact, including items beyond the
-- advisory 5,000-gear threshold. Exercise validation with little work_mem.
do $$
declare
  player uuid := gen_random_uuid();
  lease uuid;
  head uuid;
  doc jsonb := '{"format":"ro-survivors-save","version":1,"data":{
    "ro-survivors.characters.v1":[{"id":"hero","slot":0}],
    "ro-survivors.account.v1":{},
    "ro-survivors.run.v1.hero":{"runCards":[],"runLoot":[]}}}';
  dense jsonb;
  totals jsonb;
begin
  select jsonb_set(doc,'{data,ro-survivors.account.v1,inventory}',
    jsonb_agg(jsonb_build_object('uid','gear_'||i,'itemId',1101,'cards','[4001,null]'::jsonb) order by i))
    into doc from generate_series(1,8000) i;
  -- Fewer, larger items also go through both advisory inventory scans.
  select jsonb_set(doc->'data','{ro-survivors.account.v1,inventory}',
    jsonb_agg(jsonb_build_object('uid','dense_'||i,'itemId',1101,'cards','[4001,null]'::jsonb,
      'refine',2,'note',repeat('x',768)))) into dense from generate_series(1,128) i;
  set local work_mem='64kB';
  if current_setting('is_superuser')='on' then
    set local temp_file_limit=0;
  end if;
  totals := ro_guard.inventory(dense);
  assert totals#>>'{stock,cards.4001}'='128' and totals->>'refine'='256';
  assert totals#>>'{ids,dense_128}'='1101';
  insert into auth.users(id) values(player);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player,'session_id',gen_random_uuid())::text,true);
  set local role authenticated;
  lease := (public.ro_cloud_claim(gen_random_uuid())->>'lease_id')::uuid;
  head := (public.ro_cloud_commit(lease,null,doc)->>'revision')::uuid;
  assert head is not null;
  doc := jsonb_set(doc,'{data,ro-survivors.run.v1.hero,runCards}','[4001]');
  head := (public.ro_cloud_commit(lease,head,doc)->>'revision')::uuid;
  begin
    perform public.ro_cloud_commit(lease,head,jsonb_set(doc,
      '{data,ro-survivors.account.v1,inventory,7999,cards}','["bad"]'));
    raise exception 'Invalid last item accepted';
  exception when sqlstate 'PT422' then null;
  end;
  begin
    perform public.ro_cloud_commit(lease,head,jsonb_set(doc,'{data,ro-survivors.run.v1.hero,runLoot}','[{}]'));
    raise exception 'Invalid run accepted';
  exception when sqlstate 'PT422' then null;
  end;
  assert (select revision=head and save=doc from public.ro_cloud_saves);
  reset role;
  assert exists(select from ro_guard.save_rejections where owner_id=player
    and outcome='warning' and reason='Invalid inventory');
end;
$$;
rollback;
