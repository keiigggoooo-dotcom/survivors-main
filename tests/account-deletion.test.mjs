import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync,spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {mkdtempSync,rmSync} from "node:fs";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const absent=["initdb","pg_ctl","psql"].some(name=>spawnSync(name,["--version"]).status!==0);

// Real migrations on a disposable Unix socket. Skipped where PostgreSQL is absent.
test("a verified player deletes the login account and every game record, and nobody else's",{skip:absent && "PostgreSQL is not installed"},()=>{
  const folder=mkdtempSync("/tmp/ro-delete-test-");
  const env={...process.env,LC_ALL:process.platform==="darwin"?"en_US.UTF-8":"C"};
  const run=(name,args)=>execFileSync(name,args,{cwd:root,env,encoding:"utf8",stdio:"pipe"});
  const options=["-XqAt","-v","ON_ERROR_STOP=1","-h",folder,"-U","postgres","-d","postgres"];
  const sql=query=>run("psql",[...options,"-c",query]).trim();
  const apply=name=>run("psql",[...options,"-f",`server/${name}.sql`]);
  let started=false;
  try{
    run("initdb",["-D",`${folder}/pg`,"-U","postgres","-E","UTF8","--no-locale","--auth-local=trust","--auth-host=reject"]);
    run("pg_ctl",["-D",`${folder}/pg`,"-o",`-k ${folder} -h ''`,"-l",`${folder}/pg.log`,"start"]);
    started=true;
    run("psql",[...options,"-f","tests/fixtures/guild-auth.sql"]);
    // Self-hosted sites may have only the cloud save and its checks.
    for(const name of ["cloud-save","player-profiles","friends","cloud-save-protection","cloud-handoff","game-security","save-rejections","account-deletion"])apply(name);

    const now=()=>Math.floor(Date.now()/1000);
    const claims=(id,amr,extra={})=>JSON.stringify({sub:id,session_id:randomUUID(),...(amr && {amr}),...extra});
    const code=(age=0)=>[{method:"password",timestamp:now()},{method:"otp",timestamp:now()-age}];
    const as=(jwt,query)=>sql(`set role authenticated; set request.jwt.claims='${jwt}'; ${query}`);
    const remove=(id,amr,extra)=>as(claims(id,amr,extra),"select public.ro_account_delete()");
    const exists=id=>sql(`select exists(select from auth.users where id='${id}')`)==="t";
    const plain=randomUUID();
    sql(`insert into auth.users values('${plain}')`);
    assert.equal(remove(plain,code()),"t");
    assert.equal(exists(plain),false);

    for(const name of ["town-friends","friend-presence","guilds","guild-war","guild-emblems","guild-emblems-webp","guild-emblem-admin","guild-war-admin",
      "guild-levels","guild-members","guild-war-merit","chat-history","guild-level-curve","guild-research","guild-directory","guild-request-names",
      "guild-application-chat","guild-last-online","guild-rename","guild-artifact-chest","battle-entry"])apply(name);
    // Installed last on the live database: the save table moves behind a view.
    if(+sql("show server_version_num")>=150000)apply("cloud-run-sync");
    apply("account-deletion");

    const [leader,member,loner]=[randomUUID(),randomUUID(),randomUUID()];
    const [guild,solo]=[randomUUID(),randomUUID()];
    const save='{"format":"ro-survivors-save","version":1,"data":{"ro-survivors.characters.v1":[]}}';
    sql(`insert into auth.users values('${leader}'),('${member}'),('${loner}');
      insert into public.ro_player_profiles(owner_id,handle) values('${leader}','leader'),('${member}','member'),('${loner}','loner');
      insert into public.ro_game_friendships(player_a,player_b,requested_by,accepted_at)
        values(least('${leader}'::uuid,'${member}'),greatest('${leader}'::uuid,'${member}'),'${leader}',now());
      insert into ro_guard.guilds(id,name,emblem) values('${guild}','南門測試隊',0),('${solo}','獨行公會',1);
      insert into ro_guard.guild_roles select g,r,'rank'||r,true,true,true from unnest(array['${guild}','${solo}']::uuid[]) g, generate_series(0,3) r;
      insert into ro_guard.guild_members(owner_id,guild_id,rank) values('${leader}','${guild}',0),('${member}','${guild}',3),('${loner}','${solo}',0);
      insert into ro_guard.guild_artifacts(guild_id,item,copy_no,paid,borrower,expires_at)
        select guild_id,1530,1,'{}',member_id,now()+interval '1 hour' from ro_guard.guild_members where owner_id='${leader}';
      insert into ro_guard.guild_checkins values('${leader}',current_date);
      insert into ro_guard.whisper_messages(thread_id,sender,message_id,body) select id,'${leader}',gen_random_uuid(),'hi' from ro_guard.whisper_threads;
      insert into public.ro_cloud_saves(owner_id,save) values('${leader}','${save}'),('${member}','${save}');
      insert into public.ro_cloud_history(owner_id,revision,updated_at,save) values('${leader}',gen_random_uuid(),now(),'${save}');`);
    const lease=as(claims(leader),`select public.ro_cloud_claim('${randomUUID()}')->>'lease_id'`);
    as(claims(member),`select public.ro_cloud_claim('${randomUUID()}')`);
    assert.equal(sql("select count(*) from ro_guard.whisper_messages"),"1");

    // The browser asks for the email code, but only the database can enforce it.
    for(const [amr,extra] of [
      [null],[[]],["otp"],[["otp"]],[[{method:"password",timestamp:now()}]],[code(901)],
    ])assert.throws(()=>remove(leader,amr,extra),/Email verification required/);
    assert.throws(()=>remove(leader,code(),{is_anonymous:"true"}),/signed-in player is required/);
    assert.throws(()=>sql("set role anon; select public.ro_account_delete()"),/permission denied/);
    assert.throws(()=>as(claims(leader,code()),`delete from auth.users where id='${leader}'`),/permission denied/);
    assert.ok(exists(leader));

    // Search every uuid column of every table, so a new table that forgets its
    // foreign key fails here.
    const traces=id=>sql(`do $$
      declare c record; hits bigint; found_in text[] := '{}';
      begin
        for c in select k.oid::regclass as tbl,a.attname as col from pg_class k
          join pg_attribute a on a.attrelid=k.oid and a.atttypid='uuid'::regtype and a.attnum>0 and not a.attisdropped
          where k.relkind='r' and k.relnamespace::regnamespace::text in ('auth','public','ro_guard') loop
          execute format('select count(*) from %s where %I=%L',c.tbl,c.col,'${id}') into hits;
          if hits>0 then found_in := found_in||c.tbl::text; end if;
        end loop;
        perform set_config('test.traces',array_to_string(found_in,','),false);
      end; $$; select current_setting('test.traces')`);
    assert.match(traces(leader),/ro_cloud_saves/);
    const untouched=()=>sql(`select to_jsonb(p) from public.ro_player_profiles p where owner_id='${member}'
      union all select to_jsonb(s) from public.ro_cloud_saves s where owner_id='${member}'
      union all select to_jsonb(l) from public.ro_cloud_leases l where owner_id='${member}'`);
    const before=untouched();
    assert.equal(remove(leader,code(890)),"t");
    assert.equal(traces(leader),"");
    assert.equal(untouched(),before);
    assert.equal(sql(`select rank from ro_guard.guild_members where owner_id='${member}'`),"0","the guild gets a new leader");
    assert.equal(sql("select count(*) from ro_guard.guild_artifacts where borrower is null"),"1","borrowed gear returns to the guild");
    assert.equal(sql("select count(*) from ro_guard.whisper_messages"),"0");

    // A repeated request reports that nothing was left. The old session, valid
    // until its token expires, cannot write anything back.
    assert.equal(remove(leader,code()),"f");
    assert.equal(as(claims(leader),`select public.ro_cloud_commit('${lease}',null,'${save}')`),'{"locked": true}');
    assert.throws(()=>as(claims(leader),`select public.ro_cloud_claim('${randomUUID()}')`),/foreign key/);
    // The ID is free again, and a guild without members closes.
    sql(`insert into auth.users values('${leader}'); insert into public.ro_player_profiles(owner_id,handle) values('${leader}','leader')`);
    assert.equal(remove(loner,code()),"t");
    assert.equal(sql(`select count(*) from ro_guard.guilds where id='${solo}'`),"0");

    // Another service's large table must be indexed first, or a deletion scans it.
    sql(`create table public.big_log(id bigint generated always as identity,user_id uuid references auth.users on delete set null);
      insert into public.big_log(user_id) select '${member}' from generate_series(1,50);
      insert into public.big_log(user_id) select null from generate_series(1,200000);
      analyze public.big_log`);
    assert.throws(()=>apply("account-deletion"),/Index these large tables before enabling account deletion: big_log\(user_id\)/);
    sql("create index concurrently big_log_user on public.big_log(user_id) where user_id is not null");
    apply("account-deletion");
    sql("analyze public.big_log");
    // The plan of the foreign key's own query, which passes the ID as a parameter.
    assert.match(sql(`set plan_cache_mode=force_generic_plan;
      prepare release(uuid) as update only public.big_log set user_id=null where $1 operator(pg_catalog.=) user_id;
      explain execute release('${member}')`),/big_log_user/);
    assert.equal(remove(member,code()),"t");
    assert.equal(sql("select count(user_id) from public.big_log"),"0");
  }finally{
    if(started)run("pg_ctl",["-D",`${folder}/pg`,"-m","fast","stop"]);
    rmSync(folder,{recursive:true,force:true});
  }
});
