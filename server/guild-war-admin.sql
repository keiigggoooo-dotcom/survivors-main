-- Apply after guild-emblem-admin.sql. Provision by verified player UUID.
-- No reviewer or guild rank implies permission to change the battlefield.
begin;
set local lock_timeout='3s';
create table ro_guard.guild_war_admins (
  owner_id uuid primary key references public.ro_player_profiles(owner_id) on delete cascade
);
create table ro_guard.guild_war_admin_passes (
  token uuid primary key default gen_random_uuid(),
  owner_id uuid not null references ro_guard.guild_war_admins on delete cascade,
  expires_at timestamptz not null default clock_timestamp()+interval '20 seconds'
);
revoke all on ro_guard.guild_war_admins,ro_guard.guild_war_admin_passes from public,anon,authenticated;

create function public.ro_war_admin_identity() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.ro_cloud_actor();
begin
  return (select jsonb_build_object('handle',p.handle,
      'war',exists(select from ro_guard.guild_war_admins a where a.owner_id=actor),
      'emblems',exists(select from ro_guard.guild_emblem_reviewers r where r.owner_id=actor))
    from public.ro_player_profiles p where p.owner_id=actor);
end;
$$;
create function public.ro_war_admin_pass() returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.ro_cloud_actor(); pass uuid;
begin
  perform from ro_guard.guild_war_admins where owner_id=actor for share;
  if not found then raise exception 'war_admin_required' using errcode='42501'; end if;
  delete from ro_guard.guild_war_admin_passes where expires_at<=clock_timestamp();
  insert into ro_guard.guild_war_admin_passes(owner_id) values(actor) returning token into pass;
  return pass;
end;
$$;
create function public.ro_redeem_war_admin_pass(p_token uuid) returns text
language sql security definer set search_path='' as $$
  delete from ro_guard.guild_war_admin_passes t using ro_guard.guild_war_admins a,
    public.ro_player_profiles p
  where t.token=p_token and a.owner_id=t.owner_id and p.owner_id=a.owner_id and t.expires_at>clock_timestamp()
  returning p.handle;
$$;
revoke all on function public.ro_war_admin_identity(),public.ro_war_admin_pass(),
  public.ro_redeem_war_admin_pass(uuid) from public,anon,authenticated;
grant execute on function public.ro_war_admin_identity(),public.ro_war_admin_pass() to authenticated;
grant execute on function public.ro_redeem_war_admin_pass(uuid) to anon;
notify pgrst,'reload schema';
commit;
