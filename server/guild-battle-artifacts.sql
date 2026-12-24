-- Apply once after guild-artifact-chest.sql and guild-research.sql.
-- Gameplay sockets never receive an account id, a cloud lease or a rental version.
begin;
set local lock_timeout='3s';

-- The war seat intentionally survives re-entry. The rental binding must not
-- survive signing in elsewhere or leaving and rejoining the same guild.
alter table ro_guard.war_passes add column battle_key uuid not null unique default gen_random_uuid();
create function ro_guard.rotate_battle_key() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.membership<>old.membership or new.lease<>old.lease then
    new.battle_key:=gen_random_uuid();
  end if;
  return new;
end;
$$;
revoke all on function ro_guard.rotate_battle_key() from public,anon,authenticated;
create trigger rotate_battle_key before update of membership,lease on ro_guard.war_passes
  for each row execute function ro_guard.rotate_battle_key();

-- Keep the existing atomic one-use ticket check, including roles and emblems.
alter function public.ro_redeem_guild_war_pass(uuid) rename to redeem_before_artifacts;
alter function public.redeem_before_artifacts(uuid) set schema ro_guard;
revoke all on function ro_guard.redeem_before_artifacts(uuid) from public,anon,authenticated;
create function public.ro_redeem_guild_war_pass(p_token uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  entry jsonb:=ro_guard.redeem_before_artifacts(p_token);
begin
  if entry is null then return null; end if;
  return entry || jsonb_build_object('battle_key',
    (select battle_key from ro_guard.war_passes where seat=(entry->>'seat')::uuid));
end;
$$;

-- Only the battle service can resolve redeemed seats. No history or borrower
-- data leaves the account service. A missing row means no active rental.
create function public.ro_guild_battle_artifacts(p_secret text,p_keys uuid[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  at_time timestamptz:=clock_timestamp();
begin
  if p_secret is null or length(p_secret)<>64 or not exists(
    select from ro_guard.guild_war_sender where digest=sha256(convert_to(p_secret,'UTF8'))
  ) then raise insufficient_privilege; end if;
  if cardinality(p_keys)>1024 then raise invalid_parameter_value; end if;
  return (select coalesce(jsonb_object_agg(w.battle_key,jsonb_build_object(
      'item',a.item,'ms',floor(extract(epoch from (least(a.expires_at,l.expires_at)-at_time))*1000)
    )),'{}'::jsonb)
    from ro_guard.war_passes w
    join public.ro_cloud_leases l on l.owner_id=w.owner_id and l.lease_id=w.lease
    join ro_guard.guild_members m on m.owner_id=w.owner_id and m.member_id=w.membership
    join ro_guard.guild_artifacts a on a.guild_id=m.guild_id and a.borrower=m.member_id
    where w.battle_key=any(p_keys) and a.expires_at>at_time and l.expires_at>at_time);
end;
$$;
revoke all on function public.ro_guild_battle_artifacts(text,uuid[]),public.ro_redeem_guild_war_pass(uuid)
  from public,anon,authenticated;
grant execute on function public.ro_guild_battle_artifacts(text,uuid[]),public.ro_redeem_guild_war_pass(uuid) to anon;
notify pgrst,'reload schema';
commit;
