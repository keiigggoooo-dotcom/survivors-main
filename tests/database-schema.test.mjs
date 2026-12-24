import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync,spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {DATABASE_FILES,expectedVersions,liveVersions,outdatedFiles,requireDatabase,sqlFingerprint,sqlVersion,updateVersion} from "../scripts/database-schema.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
const sql=file=>readFileSync(new URL(`../server/${file}`,import.meta.url),"utf8");
const expected=expectedVersions(root);
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status});
const missing=()=>reply({code:"PGRST202",message:"Could not find the function"},404);
const release=request=>requireDatabase({root,request,wait:0});

test("changing a database file requires a new version",()=>{
  for(const file of DATABASE_FILES){
    assert.equal(sqlVersion(sql(file),file).fingerprint,sqlFingerprint(sql(file)),
      `server/${file} 已變更。請執行 node scripts/database-schema.mjs update，並在發布前套用到正式資料庫。`);
  }
});

test("updating a version ignores comments and raises the number once",()=>{
  for(const file of DATABASE_FILES){
    const text=sql(file),{version}=sqlVersion(text,file);
    assert.equal(updateVersion(`-- A note.\n\n${text}`,file),`-- A note.\n\n${text}`);
    const next=updateVersion(`${text}select 1;\n`,file);
    assert.equal(sqlVersion(next,file).version,version+1);
    assert.equal(updateVersion(next,file),next);
    assert.equal(next.split("\n").length,text.split("\n").length+1);
  }
  assert.throws(()=>sqlVersion("select 1;","game-security.sql"),/game-security\.sql 缺少資料庫版本標記/);
});

test("a database at or ahead of this revision lets the release continue",async()=>{
  const calls=[];
  assert.deepEqual(await release(async(url,options)=>{calls.push([url,options.headers]);return reply(expected);}),expected);
  const config=JSON.parse(readFileSync(new URL("../ro-survivors-frontend-2026-12-02/cloud-save-config.json",import.meta.url),"utf8"));
  assert.deepEqual(calls,[[`${config.supabaseUrl}/rest/v1/rpc/ro_schema_versions`,{apikey:config.publishableKey}]]);
  await release(async()=>reply(Object.fromEntries(Object.entries(expected).map(([file,version])=>[file,version+1]))));
});

test("an outdated database stops the release and names the files in apply order",async()=>{
  const [security,rejections,deletion]=DATABASE_FILES;
  const both=/請依序套用 server\/game-security\.sql（.*）、server\/save-rejections\.sql（.*）、server\/account-deletion\.sql（/;
  // Never enabled, and the first file behind: the second must follow the first.
  await assert.rejects(release(async()=>missing()),both);
  await assert.rejects(release(async()=>reply({...expected,[security]:expected[security]-1})),both);
  await assert.rejects(release(async()=>reply({[security]:expected[security]})),error=>{
    assert.match(error.message,/請依序套用 server\/save-rejections\.sql（需要版本 \d+，目前 無）/);
    assert.doesNotMatch(error.message,/game-security/);
    return true;
  });
  assert.deepEqual(outdatedFiles(expected,{...expected,[rejections]:0}),DATABASE_FILES.slice(1));
  assert.deepEqual(outdatedFiles(expected,{...expected,[deletion]:0}),DATABASE_FILES.slice(2));
});

test("an unreadable database stops the release without blaming a file",async()=>{
  for(const request of [
    async()=>{throw new TypeError("fetch failed",{cause:{code:"ECONNREFUSED"}});},
    async()=>reply({message:"Unauthorized"},401),
    async()=>reply({code:"PGRST002"},503),
    async()=>new Response("<html>",{status:200}),
    async()=>reply([]),
    async()=>reply({"game-security.sql":"1"}),
  ]){
    let calls=0;
    await assert.rejects(release(async(...args)=>{calls++;return request(...args);}),error=>{
      assert.match(error.message,/讀不到正式帳號資料庫的版本/);
      assert.doesNotMatch(error.message,/請依序套用/);
      return true;
    });
    assert.equal(calls,3);
  }
});

test("a brief outage is retried",async()=>{
  const replies=[reply({},503),reply(expected)];
  assert.deepEqual(await liveVersions({supabaseUrl:"https://db.example",publishableKey:"public"},{request:async()=>replies.shift(),wait:0}),expected);
});

// Real migrations on a disposable Unix socket. Skipped where PostgreSQL is absent.
const absent=["initdb","pg_ctl","psql"].some(name=>spawnSync(name,["--version"]).status!==0);
test("the database reports applied versions to the public key and nothing else",{skip:absent && "PostgreSQL is not installed"},()=>{
  const folder=mkdtempSync("/tmp/ro-schema-test-");
  const env={...process.env,LC_ALL:process.platform==="darwin"?"en_US.UTF-8":"C"};
  const run=(name,args)=>execFileSync(name,args,{cwd:root,env,encoding:"utf8",stdio:"pipe"});
  const psql=(...args)=>run("psql",["-XqAt","-v","ON_ERROR_STOP=1","-h",folder,"-U","postgres","-d","postgres",...args]).trim();
  const apply=file=>psql("-f",`server/${file}`);
  const live=()=>JSON.parse(psql("-c","set role anon; select public.ro_schema_versions()"));
  let started=false;
  try{
    run("initdb",["-D",`${folder}/pg`,"-U","postgres","-E","UTF8","--no-locale","--auth-local=trust","--auth-host=reject"]);
    run("pg_ctl",["-D",`${folder}/pg`,"-o",`-k ${folder} -h ''`,"-l",`${folder}/pg.log`,"start"]);
    started=true;
    psql("-f","tests/fixtures/guild-auth.sql");
    for(const name of ["cloud-save","player-profiles","friends","cloud-save-protection","cloud-handoff"])apply(`${name}.sql`);
    const [security,rejections]=DATABASE_FILES;
    apply(security);
    assert.deepEqual(outdatedFiles(expected,live()),DATABASE_FILES.slice(1));
    apply(rejections);
    assert.deepEqual(outdatedFiles(expected,live()),DATABASE_FILES.slice(2));
    for(const file of DATABASE_FILES.slice(2))apply(file);
    assert.deepEqual(live(),expected);
    apply(rejections);
    assert.deepEqual(live(),expected);
    // Applying the first file again undoes part of the second.
    apply(security);
    assert.deepEqual(outdatedFiles(expected,live()),DATABASE_FILES.slice(1));
    apply(rejections);
    for(const file of DATABASE_FILES.slice(2))apply(file);
    for(const role of ["anon","authenticated"]){
      assert.throws(()=>psql("-c",`set role ${role}; select * from ro_guard.schema_versions`),/permission denied/);
    }
    for(const file of ["save-rejections","game-security","cloud-warehouse","cloud-bag","cloud-bag-run-sync",
      "cloud-gear-rollout","cloud-capacity","cloud-full-bag"])psql("-f",`tests/${file}.sql`);
  }finally{
    if(started)run("pg_ctl",["-D",`${folder}/pg`,"-m","fast","stop"]);
    rmSync(folder,{recursive:true,force:true});
  }
});
