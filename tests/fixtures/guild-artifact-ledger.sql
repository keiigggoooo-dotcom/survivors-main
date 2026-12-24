-- Only for the disposable guild database. Match every simulated material
-- with an individual receipt and fund the purchases with a settlement.
create function ro_guard.fixture_artifacts(gid uuid, materials jsonb, balance integer, misses integer)
returns void language plpgsql as $$
declare
  n int:=0; stock jsonb:='{}'; d record;
begin
  delete from ro_guard.guild_artifact_chests where guild_id=gid;
  delete from ro_guard.guild_war_merit where guild_id=gid;
  -- This is historical inventory, not a sequence of live purchases.
  alter table ro_guard.guild_artifact_chests disable trigger announce_guild_chest;
  for d in select * from jsonb_each_text(materials) loop
    for i in 1..d.value::int loop
      n:=n+1;
      stock:=jsonb_set(stock,array[d.key],to_jsonb(i));
      insert into ro_guard.guild_artifact_chests(guild_id,opened,opener,spent,drops,stock,misses)
        values(gid,n,'fixture',25,array[d.key::integer],stock,misses);
    end loop;
  end loop;
  alter table ro_guard.guild_artifact_chests enable trigger announce_guild_chest;
  insert into ro_guard.guild_war_merit(guild_id,started,captures,kills,winner,points)
    values(gid,1,0,n*25+balance,false,n*25+balance);
  update ro_guard.guilds set merit_total=n*25+balance,merit_available=balance where id=gid;
end;
$$;
revoke all on function ro_guard.fixture_artifacts(uuid,jsonb,integer,integer) from public,anon,authenticated;
