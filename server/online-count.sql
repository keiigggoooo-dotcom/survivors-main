-- Apply after cloud-save-protection.sql. Safe to run again.
-- 南門的「在線」人數：目前登入中的帳號總數，只回傳一個整數，不含任何玩家資料。
-- 遊玩權限每次續期 60 秒，直接關掉網頁的人最多 60 秒後不再計入。
begin;
set local lock_timeout = '3s';

create or replace function public.ro_online_count() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.ro_cloud_leases where expires_at > statement_timestamp()
$$;
revoke all on function public.ro_online_count() from public, anon, authenticated;
-- 訪客也看得到南門人數，所以不需登入。
grant execute on function public.ro_online_count() to anon, authenticated;

notify pgrst, 'reload schema';
commit;
