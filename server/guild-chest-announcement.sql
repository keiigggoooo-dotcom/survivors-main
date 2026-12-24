-- Apply after chat-history.sql and guild-artifact-chest.sql. Safe to reapply.
begin;
set local lock_timeout='3s';

-- The purchase holds the guild lock and already notifies members to refresh
-- their private snapshots. Never put the handle or drops in a broadcast.
create or replace function ro_guard.announce_guild_chest() returns trigger
language plpgsql set search_path='' as $$
declare
  rewards text;
begin
  select string_agg(
    coalesce(pool.item->>'name','材料 #'||d.id) || ' ×' || d.qty,
    '、' order by pool.pos,d.id
  ) into rewards
  from (select id,count(*) as qty from unnest(new.drops) as drops(id) group by id) d
  left join jsonb_array_elements(ro_guard.guild_chest_rules()->'pool')
    with ordinality as pool(item,pos) on (pool.item->>'id')::integer=d.id;

  -- A player handle can only contain lowercase ASCII letters, digits and _.
  insert into ro_guard.guild_messages(guild_id,sender,body,sent_at)
    values(new.guild_id,'公會寶箱',
      format('會長 %s 開啟 %s 箱，獲得 %s。',new.opener,cardinality(new.drops),rewards),
      new.opened_at);

  -- Same shared limit as ordinary chat in chat-history.sql.
  delete from ro_guard.guild_messages where guild_id=new.guild_id and id <= (
    select id from ro_guard.guild_messages where guild_id=new.guild_id
    order by id desc offset 100 limit 1);
  return null;
end;
$$;
revoke all on function ro_guard.announce_guild_chest() from public,anon,authenticated;

create or replace trigger announce_guild_chest
  after insert on ro_guard.guild_artifact_chests
  for each row execute function ro_guard.announce_guild_chest();
commit;
