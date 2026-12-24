-- Run only on the disposable guild database.
begin;
set local plpgsql.check_asserts=on;
do $$begin
  for i in 1..1000 loop
    assert ro_guard.guild_chest_roll() between 0 and 99;
  end loop;
end$$;
-- Deterministic last percentile for the symbol and iron-chain guarantee.
-- This override is scoped to this rolled-back test transaction only.
create or replace function ro_guard.guild_chest_roll() returns integer
language sql volatile set search_path='' as $$select 99$$;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); gid uuid:=gen_random_uuid();
  alice text:=jsonb_build_object('sub',a,'session_id',gen_random_uuid())::text;
  bob text:=jsonb_build_object('sub',b,'session_id',gen_random_uuid())::text;
  leader jsonb; member jsonb; g jsonb; chest jsonb; batch jsonb;
  battle_pass uuid; binding uuid; permit jsonb; answer jsonb; service_secret text:=repeat('7',64);
  latest_rare integer; forge jsonb; loan jsonb; old_loan jsonb; before_helm jsonb; kind integer;
begin
  insert into auth.users(id) values(a),(b);
  insert into public.ro_player_profiles(owner_id,handle) values(a,'chest_leader'),(b,'chest_member');
  insert into ro_guard.guilds(id,name,emblem,merit_total,merit_available) values(gid,'神器寶庫',0,0,0);
  insert into ro_guard.guild_roles values(gid,0,'會長',true,true,true),(gid,3,'會員',false,false,false);
  insert into ro_guard.guild_members(owner_id,guild_id,rank) values(a,gid,0),(b,gid,3);
  assert not has_function_privilege('authenticated','public.ro_guild_battle_artifacts(text,uuid[])','execute');
  assert not has_function_privilege('anon','ro_guard.redeem_before_artifacts(uuid)','execute');
  insert into ro_guard.guild_war_sender(digest) values(sha256(convert_to(service_secret,'UTF8')))
    on conflict(singleton) do update set digest=excluded.digest;
  assert not has_table_privilege('authenticated','ro_guard.guild_artifact_chests','insert');
  assert not has_table_privilege('authenticated','ro_guard.guild_artifacts','update');
  assert not has_table_privilege('anon','ro_guard.guild_artifacts','insert');
  assert not has_table_privilege('authenticated','ro_guard.guild_artifact_events','delete');
  assert not has_table_privilege('authenticated','ro_guard.guild_artifact_events','select');
  assert not has_function_privilege('authenticated','ro_guard.guild_chest_roll()','execute');
  assert not has_function_privilege('authenticated','ro_guard.announce_guild_chest()','execute');
  assert not has_function_privilege('anon','ro_guard.announce_guild_chest()','execute');
  assert not has_function_privilege('authenticated','ro_guard.guild_artifact_balanced(uuid)','execute');
  assert not has_table_privilege('anon','ro_guard.guild_artifact_chests','select');
  assert not has_function_privilege('authenticated','ro_guard.guild_action_before_chest(text,jsonb)','execute');
  assert not has_function_privilege('authenticated','ro_guard.guild_snapshot_before_chest()','execute');
  set local role authenticated;
  perform set_config('request.jwt.claims',alice,true);
  perform ro_cloud_claim(gen_random_uuid());
  g:=ro_guild_snapshot()->'guild';
  chest:=g->'artifact_chest';
  assert chest @> '{"opened":0,"cost":25,"pity":10,"misses":0,"rare":7058}' and
    chest->'stock'='{}'::jsonb and chest->'history'='[]'::jsonb;
  assert (select sum((value->>'chance')::int) from jsonb_array_elements(chest->'pool'))=100;
  assert (select jsonb_object_agg(value->>'id',value->'chance') from jsonb_array_elements(chest->'pool'))=
    '{"6481":53,"6599":20,"6600":20,"7058":5,"7086":2}'::jsonb;
  leader:=jsonb_build_object('member_id',g->>'member_id','count',1,'cost',25,'opened',0);
  assert ro_guild_action('artifact_chest',leader-'count')='invalid_chest';
  assert ro_guild_action('artifact_chest',leader||'{"count":-1}')='invalid_chest';
  assert ro_guild_action('artifact_chest',leader||'{"count":100}')='invalid_chest';
  assert ro_guild_action('artifact_chest',leader||'{"cost":0}')='chest_changed';
  assert ro_guild_action('artifact_chest',leader-'opened')='chest_changed';
  perform set_config('request.jwt.claims',bob,true);
  perform ro_cloud_claim(gen_random_uuid());
  member:=leader||jsonb_build_object('member_id',ro_guild_snapshot()#>>'{guild,member_id}');
  assert ro_guild_action('artifact_chest',leader)='changed';
  assert ro_guild_action('artifact_chest',member||'{"rank":0}')='denied';
  assert ro_guild_snapshot()#>'{guild,artifact_chest}'=chest;
  reset role;
  -- A past batch stopped one box before the guarantee.
  perform ro_guard.fixture_artifacts(gid,'{"6481":9}',275,9);
  set local role authenticated;
  perform set_config('request.jwt.claims',alice,true);
  leader:=leader||'{"opened":9}';
  assert ro_guild_action('artifact_chest',leader||'{"drops":[6481],"misses":0}')='ok';
  assert ro_guild_action('artifact_chest',leader)='chest_changed';
  g:=ro_guild_snapshot()->'guild';
  chest:=g->'artifact_chest';
  assert g->'war_merit' @> '{"total":500,"available":250}' and g->>'xp'='0';
  assert chest @> '{"opened":10,"misses":0,"stock":{"6481":9,"7058":1}}';
  assert chest->'stock'='{"6481":9,"7058":1}'::jsonb;
  assert chest#>'{history,0}' @> '{"spent":25,"opener":"chest_leader","drops":[7058]}';
  assert jsonb_array_length(g->'messages')=1;
  assert g#>'{messages,0}' @> '{"sender":"公會寶箱","body":"會長 chest_leader 開啟 1 箱，獲得 魔法鐵鏈 ×1。"}';
  assert g#>>'{messages,0,at}'=chest#>>'{history,0,opened_at}';
  assert ro_guild_action('transfer',leader||jsonb_build_object('target',member->>'member_id'))='ok';
  assert ro_guild_action('artifact_chest',leader||'{"opened":10}')='denied';
  perform set_config('request.jwt.claims',bob,true);
  assert ro_guild_snapshot()#>'{guild,artifact_chest}'=chest;
  assert ro_guild_action('artifact_chest',member||'{"opened":10,"count":10}')='ok';
  g:=ro_guild_snapshot()->'guild';
  chest:=g->'artifact_chest';
  batch:=chest#>'{history,0}';
  assert batch @> '{"opened":20,"spent":250,"opener":"chest_member","drops":[7058]}';
  assert jsonb_array_length(g->'messages')=2;
  assert g#>'{messages,1}' @> '{"sender":"公會寶箱","body":"會長 chest_member 開啟 10 箱，獲得 魔法鐵鏈 ×1、太陽神的象徵 ×9。"}';
  assert jsonb_array_length(batch->'drops')=10;
  select max(n) into latest_rare from jsonb_array_elements_text(batch->'drops') with ordinality t(id,n) where id='7058';
  assert (chest->>'misses')::int=10-latest_rare;
  assert (select sum(value::int) from jsonb_each_text(chest->'stock'))=20;
  assert g->'war_merit' @> '{"total":500,"available":0}';
  assert ro_guild_action('artifact_chest',member||'{"opened":20}')='merit_low';
  assert ro_guild_snapshot()#>'{guild,messages}'=g->'messages';
  assert ro_guild_snapshot()#>'{guild,artifact_chest}'=chest;
  assert chest#>'{recipes,5022}'='{"6481":20,"6599":7,"6600":7,"7058":5,"7086":1}'::jsonb;
  assert not exists (select from jsonb_each(chest->'recipes') where key<>'5022'
    and value is distinct from ((chest#>'{recipes,5022}')-'7086'));
  forge:=jsonb_build_object('item',1530,'recipe',chest#>'{recipes,1530}','total',0);
  assert ro_guild_action('artifact_forge',member||forge)='materials_low';
  assert ro_guild_action('artifact_forge',member||forge||'{"recipe":{}}')='artifact_changed';
  assert ro_guild_action('artifact_forge',member||'{"item":"invalid"}')='invalid_artifact';
  reset role;
  perform ro_guard.fixture_artifacts(gid,'{"6481":100,"6599":35,"6600":35,"7058":30}',50,1);
  -- The two announcements and ordinary chat share the 100-message limit.
  insert into ro_guard.guild_messages(guild_id,sender,body)
    select gid,'chest_member','line-'||n from generate_series(1,98) as n;
  assert ro_guard.guild_artifact_balanced(gid);
  update ro_guard.guilds set merit_available=49 where id=gid;
  set local role authenticated;
  assert ro_guild_action('artifact_chest',member||'{"opened":200}')='artifact_unbalanced';
  reset role;
  update ro_guard.guilds set merit_available=50 where id=gid;
  -- Inflating material stock without a matching receipt cannot fund a forge.
  update ro_guard.guild_artifact_chests set stock=stock||'{"7086":1}' where guild_id=gid and opened=200;
  set local role authenticated;
  assert ro_guild_action('artifact_forge',member||forge)='artifact_unbalanced';
  reset role;
  assert not exists(select from ro_guard.guild_artifacts where guild_id=gid);
  update ro_guard.guild_artifact_chests set stock=stock-'7086' where guild_id=gid and opened=200;
  assert ro_guard.guild_artifact_balanced(gid);
  set local role authenticated;
  perform set_config('request.jwt.claims',alice,true);
  assert ro_guild_action('artifact_forge',leader||forge)='denied';
  perform set_config('request.jwt.claims',bob,true);
  assert ro_guild_action('artifact_forge',member||forge)='ok';
  assert ro_guild_action('artifact_forge',member||forge)='artifact_changed';
  assert ro_guild_snapshot()#>'{guild,artifact_chest,stock}'='{"6481":80,"6599":28,"6600":28,"7058":25}'::jsonb;
  -- A complete base recipe is insufficient for the helm, even after 200 chests.
  assert ro_guild_action('artifact_forge',member||forge||'{"item":5022}')='artifact_changed';
  assert ro_guild_action('artifact_forge',member||jsonb_build_object('item',5022,'recipe',chest#>'{recipes,5022}','total',0))='materials_low';
  assert ro_guild_action('artifact_chest',member||'{"opened":200}')='ok';
  g:=ro_guild_snapshot()->'guild';
  assert jsonb_array_length(g->'messages')=100;
  assert g#>>'{messages,0,body}'='會長 chest_member 開啟 10 箱，獲得 魔法鐵鏈 ×1、太陽神的象徵 ×9。';
  assert g#>>'{messages,99,body}'='會長 chest_member 開啟 1 箱，獲得 太陽神的象徵 ×1。';
  chest:=g->'artifact_chest';
  assert (select sum(value::int) from jsonb_each_text(chest->'stock'))=162;
  assert chest#>'{history,0,drops}'='[7086]'::jsonb;
  assert chest#>>'{stock,7086}'='1' and chest->>'misses'='2';
  before_helm:=chest->'stock';
  assert ro_guild_action('artifact_forge',member||jsonb_build_object('item',5022,'recipe',chest#>'{recipes,5022}','total',0))='ok';
  chest:=ro_guild_snapshot()#>'{guild,artifact_chest}';
  assert not exists (select from jsonb_each_text(chest#>'{recipes,5022}') as cost
    where (before_helm->>cost.key)::int - cost.value::int is distinct from (chest->'stock'->>cost.key)::int);
  assert (select sum(value::int) from jsonb_each_text(chest->'stock'))=122;
  assert chest#>>'{stock,7086}'='0';
  assert chest#>'{artifacts,5022}'='{"total":1,"loans":[]}'::jsonb;
  perform set_config('request.jwt.claims',alice,true);
  assert ro_guild_action('artifact_rent',leader||'{"item":1530,"rent_seq":0,"borrower":"other","hours":999}')='ok';
  assert ro_guild_action('artifact_rent',leader||'{"item":5022,"rent_seq":1}')='already_renting';
  chest:=ro_guild_snapshot()#>'{guild,artifact_chest}';
  assert chest->>'rent_seq'='1';
  loan:=chest#>'{artifacts,1530,loans,0}';
  assert loan->>'borrower'=leader->>'member_id';
  assert (loan->>'expires_at')::timestamptz-clock_timestamp() between interval '119 minutes' and interval '120 minutes';
  perform set_config('request.jwt.claims',bob,true);
  assert ro_guild_action('artifact_rent',member||'{"item":1530,"rent_seq":0}')='artifact_changed';
  assert ro_guild_action('artifact_return',member||loan||'{"item":1530}')='ok';
  old_loan:=loan;
  assert ro_guild_action('artifact_rent',member||'{"item":1530,"rent_seq":0}')='ok';
  assert ro_guild_action('artifact_return',member||old_loan||'{"item":1530}')='artifact_changed';
  loan:=ro_guild_snapshot()#>'{guild,artifact_chest,artifacts,1530,loans,0}';
  perform set_config('request.jwt.claims',alice,true);
  assert ro_guild_action('artifact_return',leader||loan||'{"item":1530}')='denied';
  assert ro_guild_action('artifact_rent',leader||'{"item":5022,"rent_seq":0}')='artifact_changed';
  assert ro_guild_action('artifact_rent',leader||'{"item":5022,"rent_seq":1}')='ok';
  perform set_config('request.jwt.claims',bob,true);
  assert ro_guild_action('artifact_return',member||loan||'{"item":1530}')='ok';

  -- Forge another copy while the first one is out. Retrying the same
  -- confirmation must not charge a third copy. Both can be worn at once.
  forge:=jsonb_build_object('item',5022,'recipe',chest#>'{recipes,5022}','total',1);
  assert ro_guild_action('artifact_forge',member||forge)='materials_low';
  assert ro_guild_action('artifact_chest',member||'{"opened":201}')='ok';
  assert ro_guild_action('artifact_forge',member||forge)='ok';
  assert ro_guild_action('artifact_forge',member||forge)='artifact_changed';
  assert ro_guild_action('artifact_rent',member||'{"item":5022,"rent_seq":1}')='ok';
  assert ro_guild_action('artifact_rent',member||'{"item":5022,"rent_seq":2}')='already_renting';
  chest:=ro_guild_snapshot()#>'{guild,artifact_chest}';
  assert (select sum(value::int) from jsonb_each_text(chest->'stock'))=83;
  assert chest#>>'{stock,7086}'='0';
  assert chest#>>'{artifacts,5022,total}'='2';
  assert jsonb_array_length(chest#>'{artifacts,5022,loans}')=2;
  assert chest#>>'{artifacts,5022,loans,0,borrower}'=leader->>'member_id';
  assert chest#>>'{artifacts,5022,loans,1,borrower}'=member->>'member_id';
  perform set_config('request.jwt.claims',alice,true);
  battle_pass:=ro_guild_war_pass();
  reset role;
  set local role anon;
  permit:=ro_redeem_guild_war_pass(battle_pass);
  assert ro_redeem_guild_war_pass(battle_pass) is null;
  binding:=(permit->>'battle_key')::uuid;
  assert binding is not null;
  begin
    perform ro_guild_battle_artifacts(repeat('8',64),array[binding]);
    assert false,'wrong service credential accepted';
  exception when insufficient_privilege then null;
  end;
  answer:=ro_guild_battle_artifacts(service_secret,array[binding,gen_random_uuid()]);
  assert answer->binding::text->>'item'='5022' and (answer->binding::text->>'ms')::integer>0;
  assert (select count(*) from jsonb_object_keys(answer))=1;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims',bob,true);
  old_loan:=chest#>'{artifacts,5022,loans,0}';
  loan:=chest#>'{artifacts,5022,loans,1}';
  assert ro_guild_action('artifact_return',member||old_loan||'{"item":5022}')='ok';
  assert ro_guild_snapshot()#>'{guild,artifact_chest,artifacts,5022,loans}'=jsonb_build_array(loan);
  perform set_config('request.jwt.claims',alice,true);
  reset role;
  assert ro_guild_battle_artifacts(service_secret,array[binding])='{}'::jsonb;
  set local role authenticated;
  assert ro_guild_action('artifact_rent',leader||'{"item":5022,"rent_seq":2}')='ok';
  perform set_config('request.jwt.claims',bob,true);
  assert ro_guild_action('artifact_return',member||old_loan||'{"item":5022}')='artifact_changed';
  reset role;
  assert ro_guild_battle_artifacts(service_secret,array[binding])->binding::text->>'item'='5022';
  update ro_guard.war_passes set lease=gen_random_uuid() where battle_key=binding;
  assert ro_guild_battle_artifacts(service_secret,array[binding])='{}'::jsonb;
  assert exists(select from ro_guard.guild_artifact_events where guild_id=gid and action='recall' and actor_id<>borrower);
  assert exists(select from ro_guard.guild_artifact_events where guild_id=gid and action='return' and actor_id=borrower);
  assert exists(select from ro_guard.guild_artifact_events where guild_id=gid and action='rent' and actor_id=borrower);
  assert (select count(*) from ro_guard.guild_artifact_events where guild_id=gid and action='forge')=3;
  update ro_guard.guild_artifacts set expires_at=clock_timestamp()
    where guild_id=gid and item=5022 and copy_no=1;
  set local role authenticated;
  assert ro_guild_snapshot()#>'{guild,artifact_chest,artifacts,5022,loans}'=jsonb_build_array(loan);
  perform set_config('request.jwt.claims',alice,true);
  assert ro_guild_action('artifact_rent',leader||'{"item":5022,"rent_seq":3}')='ok';
  assert ro_guild_action('leave',leader)='ok';
  assert ro_guild_snapshot()->'guild'='null'::jsonb;
  perform set_config('request.jwt.claims',bob,true);
  assert ro_guild_snapshot()#>'{guild,artifact_chest,artifacts,5022,loans}'=jsonb_build_array(loan);
  reset role;
  perform ro_guard.fixture_artifacts(gid,'{"6481":200,"6599":70,"6600":70,"7058":50,"7086":2}',0,1);
  set local role authenticated;
  foreach kind in array array[1530,2629,2410,2630,5022] loop
    chest:=ro_guild_snapshot()#>'{guild,artifact_chest}';
    for i in coalesce((chest->'artifacts'->kind::text->>'total')::int,0)..1 loop
      assert ro_guild_action('artifact_forge',member||jsonb_build_object('item',kind,'total',i,'recipe',chest->'recipes'->kind::text))='ok';
    end loop;
    assert ro_guild_snapshot()#>>array['guild','artifact_chest','artifacts',kind::text,'total']='2';
  end loop;
  assert ro_guild_snapshot()#>'{guild,artifact_chest,stock}'='{"6481":0,"6599":0,"6600":0,"7058":0,"7086":0}'::jsonb;
  assert ro_guild_action('artifact_forge',member||forge||'{"total":2}')='materials_low';
  assert ro_guild_action('dissolve',member||'{"value":"神器寶庫"}')='ok';
  reset role;
  assert not exists(select from ro_guard.guild_artifacts where guild_id=gid);
  assert not exists(select from ro_guard.guild_artifact_chests where guild_id=gid);
  assert not exists(select from ro_guard.guild_artifact_events where guild_id=gid);
end;
$$;
rollback;
