-- Disposable guild database only.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
  actor uuid:=gen_random_uuid();
  gid uuid:=gen_random_uuid();
  lease uuid; pass uuid; stable uuid; war jsonb;
begin
  insert into auth.users(id) values(actor);
  insert into public.ro_player_profiles(owner_id,handle) values(actor,'battle_entry');
  insert into ro_guard.guilds(id,name,emblem) values(gid,'入場測試',1);
  insert into ro_guard.guild_roles values(gid,0,'團長',true,true,true);
  insert into ro_guard.guild_members(owner_id,guild_id,rank) values(actor,gid,0);
  assert not has_function_privilege('anon','public.ro_battle_pass(uuid)','execute');
  assert not has_function_privilege('authenticated','public.ro_redeem_battle_pass(uuid)','execute');
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'session_id',gen_random_uuid())::text,true);
  lease:=(public.ro_cloud_claim(gen_random_uuid())->>'lease_id')::uuid;
  assert public.ro_battle_pass(gen_random_uuid()) is null;
  pass:=public.ro_battle_pass(lease);
  set local role anon;
  stable:=public.ro_redeem_battle_pass(pass);
  assert stable is not null and stable<>actor;
  assert public.ro_redeem_battle_pass(pass) is null;
  set local role authenticated;
  pass:=public.ro_guild_war_pass();
  set local role anon;
  war:=public.ro_redeem_guild_war_pass(pass);
  assert (war->>'entry_seat')::uuid=stable and war?'battle_key' and war?'guild';
  assert public.ro_redeem_guild_war_pass(pass) is null;
  set local role authenticated;
  pass:=public.ro_battle_pass(lease);
  perform public.ro_cloud_release(lease);
  set local role anon;
  assert public.ro_redeem_battle_pass(pass) is null;
end $$;
rollback;
