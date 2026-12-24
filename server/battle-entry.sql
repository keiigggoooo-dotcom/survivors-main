-- Apply once after guild-battle-artifacts.sql. No cloud account identifier or
-- lease crosses into the battle service. The stable seat is not a credential.
begin;
set local lock_timeout='3s';

create table ro_guard.battle_passes (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  seat uuid not null unique default gen_random_uuid(),
  lease uuid, token uuid unique, expires_at timestamptz
);
revoke all on ro_guard.battle_passes from public,anon,authenticated;

create function public.ro_battle_pass(p_lease uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := public.ro_cloud_actor();
  pass uuid;
begin
  insert into ro_guard.battle_passes(owner_id,lease,token,expires_at)
    select actor,l.lease_id,gen_random_uuid(),clock_timestamp()+interval '15 seconds'
    from public.ro_cloud_leases l where l.owner_id=actor and l.lease_id=p_lease
      and l.session_id=(auth.jwt()->>'session_id')::uuid and l.expires_at>clock_timestamp()
    on conflict(owner_id) do update set
      lease=excluded.lease,token=excluded.token,expires_at=excluded.expires_at
    returning token into pass;
  return pass;
end;
$$;

create function public.ro_redeem_battle_pass(p_token uuid) returns uuid
language sql security definer set search_path='' as $$
  update ro_guard.battle_passes b set token=null from public.ro_cloud_leases l
    where b.token=p_token and b.expires_at>clock_timestamp()
      and l.owner_id=b.owner_id and l.lease_id=b.lease and l.expires_at>clock_timestamp()
    returning b.seat;
$$;

-- Preserve all checks and fields of the guild ticket, including artifact rentals.
alter function public.ro_redeem_guild_war_pass(uuid) rename to redeem_before_battle_entry;
alter function public.redeem_before_battle_entry(uuid) set schema ro_guard;
revoke all on function ro_guard.redeem_before_battle_entry(uuid) from public,anon,authenticated;
create function public.ro_redeem_guild_war_pass(p_token uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  result jsonb := ro_guard.redeem_before_battle_entry(p_token);
  actor uuid;
  battle_seat uuid;
begin
  if result is null then return null; end if;
  select owner_id into strict actor from ro_guard.war_passes where seat=(result->>'seat')::uuid;
  insert into ro_guard.battle_passes(owner_id) values (actor) on conflict do nothing;
  select seat into strict battle_seat from ro_guard.battle_passes where owner_id=actor;
  return result || jsonb_build_object('entry_seat',battle_seat);
end;
$$;

revoke all on function public.ro_battle_pass(uuid),public.ro_redeem_battle_pass(uuid),
  public.ro_redeem_guild_war_pass(uuid) from public,anon,authenticated;
grant execute on function public.ro_battle_pass(uuid) to authenticated;
grant execute on function public.ro_redeem_battle_pass(uuid),public.ro_redeem_guild_war_pass(uuid) to anon;
notify pgrst,'reload schema';
commit;
