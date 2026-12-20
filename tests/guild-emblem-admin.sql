-- Disposable database only. No admin account needs a gameplay lease.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
  admin_id uuid:=gen_random_uuid();
  leader_id uuid:=gen_random_uuid();
  member uuid:=gen_random_uuid();
  gid uuid:=gen_random_uuid();
  token uuid;
  old_id uuid;
  request_id uuid;
  active_id uuid;
  listing jsonb;
  a text:='webp:UklGRiQAAABXRUJQVlA4TBcAAAAvP8APAAdQlbK2pv8BICH8f69F9D/1AwA=';
  b text:='webp:UklGRiQAAABXRUJQVlA4TBcAAAAvP8APEAfQvW61roEBICH8f69F9D/1AwA=';
  reviewer text:=jsonb_build_object('sub',admin_id,'session_id',gen_random_uuid())::text;
  leader text:=jsonb_build_object('sub',leader_id,'session_id',gen_random_uuid())::text;
  regular text:=jsonb_build_object('sub',member,'session_id',gen_random_uuid())::text;
  action jsonb;
begin
  insert into auth.users(id) values(admin_id),(leader_id),(member);
  insert into public.ro_player_profiles(owner_id,handle) values(admin_id,'reviewer'),(leader_id,'master'),(member,'other');
  insert into ro_guard.guild_emblem_reviewers values(admin_id);
  insert into ro_guard.guilds(id,name,emblem,xp) values(gid,'月光%貓',4,50);
  insert into ro_guard.guild_roles values(gid,0,'會長',true,true,true),(gid,3,'成員',false,false,false);
  insert into ro_guard.guild_members(owner_id,guild_id,rank) values(leader_id,gid,0),(member,gid,3);
  insert into ro_guard.guild_emblem_submissions(guild_id,pixels) values(gid,a) returning id into request_id;
  insert into ro_guard.guilds(name,emblem,emblem_id,pixels,xp)
    select '其他公會'||n,3,gen_random_uuid(),a,50 from generate_series(1,22) n;
  assert not has_function_privilege('anon','public.ro_emblem_admin_list(text,text,int)','execute');
  assert not has_function_privilege('anon','public.ro_emblem_admin_action(text,uuid,text)','execute');
  assert not has_table_privilege('authenticated','ro_guard.guild_emblem_removals','select,insert,update,delete');
  set local role authenticated;
  perform set_config('request.jwt.claims',leader,true);
  perform ro_cloud_claim(gen_random_uuid());
  begin
    perform ro_emblem_admin_list('pending');
    assert false,'guild leader accessed admin queue';
  exception when insufficient_privilege then null; end;
  begin
    perform ro_emblem_admin_action('approve',request_id);
    assert false,'guild leader approved themselves';
  exception when insufficient_privilege then null; end;
  action:=jsonb_build_object('member_id',ro_guild_snapshot()#>>'{guild,member_id}','emblem',4);
  perform set_config('request.jwt.claims',reviewer,true);
  listing:=ro_emblem_admin_list('pending','%');
  assert listing->>'handle'='reviewer' and listing->>'total'='1' and listing->>'published'='22';
  assert listing#>>'{items,0,leader}'='master' and listing#>>'{items,0,pixels}'=a;
  assert jsonb_array_length(ro_emblem_admin_list('published','',99)->'items')=2;
  assert ro_emblem_admin_action('approve',request_id)='ok';
  assert ro_emblem_admin_action('reject',request_id,'重複')='changed';
  old_id:=(ro_emblem_admin_list('published','月光')#>>'{items,0,id}')::uuid;

  perform set_config('request.jwt.claims',leader,true);
  assert ro_guild_action('emblem',action||jsonb_build_object('pixels',b))='ok';
  perform set_config('request.jwt.claims',reviewer,true);
  listing:=ro_emblem_admin_list('pending');
  assert listing#>>'{items,0,current_pixels}'=a;
  assert ro_emblem_admin_action('approve',(listing#>>'{items,0,id}')::uuid)='ok';
  assert ro_emblem_admin_action('remove',old_id,'過期頁面')='changed';
  active_id:=(ro_emblem_admin_list('published','月光')#>>'{items,0,id}')::uuid;
  assert active_id<>old_id;
  assert ro_emblem_admin_action('remove',active_id,'   ')='invalid';
  assert ro_emblem_admin_action('remove',active_id,repeat('字',81))='invalid';
  assert ro_guild_emblems(array[active_id])->active_id::text->>'pixels'=b;
  perform set_config('request.jwt.claims',leader,true);
  assert ro_guild_action('emblem',action||jsonb_build_object('pixels',a))='ok';
  perform set_config('request.jwt.claims',reviewer,true);
  assert ro_emblem_admin_action('remove',active_id,'圖案不合規定')='ok';
  assert ro_emblem_admin_action('remove',active_id,'重複')='changed';
  assert ro_guild_emblems(array[active_id])='{}'::jsonb;
  assert ro_emblem_admin_list('pending')#>>'{items,0,pixels}'=a;
  assert ro_emblem_admin_list('published','月光')->>'total'='0';
  perform set_config('request.jwt.claims',leader,true);
  listing:=ro_guild_snapshot()->'guild';
  assert listing->>'emblem'='4' and not (listing?'pixels') and not (listing?'emblem_id');
  assert listing->>'removal_reason'='圖案不合規定';
  token:=ro_guild_war_pass();
  set local role anon;
  assert not (ro_redeem_guild_war_pass(token)?'pixels');
  assert ro_guild_emblem_removals()=jsonb_build_array(encode(sha256(convert_to(gid::text||chr(31)||b,'UTF8')),'hex'));
  set local role authenticated;
  perform set_config('request.jwt.claims',regular,true);
  perform ro_cloud_claim(gen_random_uuid());
  assert not (ro_guild_snapshot()->'guild'?'removal_reason');
  reset role;
  assert not exists(select from public.ro_cloud_leases where owner_id=admin_id);
  assert (select count(*) from ro_guard.guild_emblem_removals where guild_id=gid)=1;
  delete from ro_guard.guild_emblem_reviewers where owner_id=admin_id;
  set local role authenticated;
  perform set_config('request.jwt.claims',reviewer,true);
  begin
    perform ro_emblem_admin_action('remove',active_id,'已撤權');
    assert false,'revoked reviewer kept access';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
