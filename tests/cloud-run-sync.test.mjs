import test from "node:test";
import assert from "node:assert/strict";
import {execFile, execFileSync, spawnSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {promisify} from "node:util";
import {randomUUID} from "node:crypto";

const missing = ["initdb", "pg_ctl", "psql"].some(cmd => spawnSync(cmd, ["--version"]).status !== 0);
test("v1 → run checkpoints → v1 keeps every field, history, revision and lease", {
  skip: missing && "PostgreSQL is not installed",
}, async t => {
  const folder = mkdtempSync("/tmp/ro-run-sync-");
  const env = {...process.env, LC_ALL: process.platform === "darwin" ? "en_US.UTF-8" : "C"};
  delete env.PGHOSTADDR;
  delete env.PGSERVICE;
  const run = (cmd, args) => execFileSync(cmd, args, {env, encoding:"utf8", stdio:"pipe"}).trim();
  const options = ["-XqAt", "-v", "ON_ERROR_STOP=1", "-h", folder, "-U", "postgres", "-d", "postgres"];
  const sql = statement => run("psql", [...options, "-c", statement]);
  const file = name => run("psql", [...options, "-f", name]);
  const apply = name => file("server/" + name + ".sql");
  const ctl = (...args) => run("pg_ctl", ["-D", folder + "/pg", ...args]);
  let started = false;
  try {
    run("initdb", ["-D", folder + "/pg", "-U", "postgres", "-E", "UTF8", "--no-locale", "--auth-local=trust", "--auth-host=reject"]);
    ctl("-o", "-k " + folder + " -h ''", "-l", folder + "/pg.log", "start");
    started = true;
    if (+sql("show server_version_num") < 150000) return t.skip("security_invoker views require PostgreSQL 15");
    file("tests/fixtures/guild-auth.sql");
    for (const name of ["cloud-save", "player-profiles", "friends", "cloud-save-protection", "cloud-handoff",
      "game-security", "save-rejections", "town-friends", "friend-presence", "guilds", "guild-war",
      "guild-emblems", "guild-emblems-webp", "guild-emblem-admin", "guild-war-admin", "guild-levels",
      "guild-members", "guild-war-merit", "chat-history", "guild-level-curve"]) apply(name);
    const player = randomUUID(), legacy = randomUUID(), device = randomUUID();
    const login = `set role authenticated; set request.jwt.claims='{"sub":"${player}","session_id":"${randomUUID()}"}';`;
    const runKey = "ro-survivors.run.v1.hero", accountKey = "ro-survivors.account.v1";
    const doc = {format:"ro-survivors-save",version:1,exportedAt:"2026-12-26T12:00:00Z",data:{
      "ro-survivors.characters.v1":[{id:"hero",slot:0,level:21,jobLevel:12}],
      [accountKey]:{kafra:42,inventory:[{uid:"old-gear",itemId:1101,refine:5,cards:[4001,null],extra:["保留"]}]},
      [runKey]:{time:1,runLoot:[],runCards:[]},
    }};
    sql(`create role service_role bypassrls;
      grant select on public.ro_cloud_saves to service_role;
      insert into auth.users values ('${player}'),('${legacy}');
      insert into public.ro_cloud_saves(owner_id,save) values
      ('${legacy}','{"format":"ro-survivors-save","version":1,"data":{"ro-survivors.characters.v1":[]}}');`);
    const claim = () => JSON.parse(sql(login + `select ro_cloud_claim('${device}')`));
    const lease = claim().lease_id;
    const commit = (revision, save, manual=false) => `select public.ro_cloud_commit('${lease}',${revision ? "'" + revision + "'" : "null"},'${JSON.stringify(save)}',null,${manual})`;
    const first = JSON.parse(sql(login + commit(null, doc))).revision;
    const snapshot = () => sql("select to_jsonb(s) from public.ro_cloud_saves s order by owner_id");
    const history = () => sql("select to_jsonb(h) from public.ro_cloud_history h order by owner_id,revision");
    const before = snapshot();
    // An existing view would otherwise keep pointing to the private table
    // by OID, bypassing reconstruction. Refuse the entire migration.
    sql("create view legacy_reader as select * from public.ro_cloud_saves");
    assert.throws(() => apply("cloud-run-sync"), /dependent views/);
    assert.equal(sql("select to_regclass('ro_guard.ro_cloud_saves') is null"), "t");
    assert.equal(snapshot(), before);
    sql("drop view legacy_reader");
    // A pooled connection that has already called the old functions must
    // still resolve the complete four-column row after the schema change.
    const unchanged = login + commit(first,doc,true) + "; reset role;";
    const across = run("psql", [...options, "-c", unchanged, "-f", "server/cloud-run-sync.sql", "-c", unchanged]);
    assert.deepEqual(across.split("\n").map(line => JSON.parse(line).revision), [first, first]);
    assert.equal(snapshot(), before);
    assert.equal(claim().run_sync, undefined);
    apply("game-security");
    apply("save-rejections");
    apply("cloud-run-sync");
    assert.equal(snapshot(), before);
    apply("cloud-full-transport");
    assert.equal(claim().full_text, undefined);
    file("tests/cloud-full-transport.sql");
    sql("update ro_guard.full_transport set rollout=100");
    apply("cloud-full-transport");
    assert.equal(claim().full_text, 1);
    assert.throws(() => apply("cloud-full-transport-rollback"), /Disable full text/);
    for (const name of ["cloud-save-protection","game-security","save-rejections","cloud-handoff","guild-levels","cloud-run-sync"]) {
      file("tests/" + name + ".sql");
    }
    sql("update ro_guard.run_sync set enabled=true");
    assert.equal(claim().run_sync, 1);
    const saves = [2,3].map(time => {
      const full = structuredClone(doc);
      full.uploadId = randomUUID();
      full.data[runKey].time = time;
      const body = structuredClone(full);
      delete body.data[accountKey];
      return {full, compact:{format:"ro-survivors-run-v1",body}};
    });
    const results = await Promise.all(saves.map(async ({compact}) => {
      const {stdout} = await promisify(execFile)("psql", [...options,"-c", login +
        "begin; " + commit(first,compact) + "; select pg_sleep(0.15); commit;"], {env});
      return JSON.parse(stdout);
    }));
    assert.equal(results.filter(x => x.conflict).length, 1);
    const winner = results.findIndex(x => x.revision);
    assert.notEqual(winner, -1);
    const newest = results[winner].revision;
    const read = () => JSON.parse(sql(login + "select save from public.ro_cloud_saves"));
    assert.deepEqual(read(), saves[winner].full);
    const service = sql(`set role service_role; select save from public.ro_cloud_saves where owner_id='${player}'`);
    assert.deepEqual(JSON.parse(service), saves[winner].full);
    assert.equal(sql("select count(*) from ro_guard.ro_cloud_saves where run_account is not null"), "1");
    assert.throws(() => apply("cloud-run-sync-rollback"), /Disable run sync/);
    sql("update ro_guard.run_sync set enabled=false");
    assert.deepEqual(JSON.parse(sql(login + commit(newest, saves[1-winner].compact))), {full:true});
    const latest = snapshot(), archived = history();
    assert.throws(() => apply("cloud-run-sync-rollback"), /Remove full transport/);
    sql("update ro_guard.full_transport set rollout=0");
    apply("cloud-full-transport-rollback");
    assert.equal(snapshot(), latest);
    assert.equal(history(), archived);
    assert.equal(claim().full_text, undefined);
    apply("cloud-run-sync-rollback");
    assert.equal(snapshot(), latest);
    assert.equal(history(), archived);
    assert.equal(claim().lease_id, lease);
    assert.equal(claim().head.revision, newest);
    assert.equal(claim().run_sync, undefined);
    assert.ok(JSON.parse(sql(login + commit(newest,doc))).revision);
    assert.deepEqual(read(), doc);
    apply("cloud-run-sync");
    assert.deepEqual(read(), doc);
    apply("cloud-full-transport");
    const priorSaves = snapshot(), priorHistory = history();
    for (let i=0; i<2; i++) {
      for (const name of ["game-security","save-rejections","cloud-warehouse","cloud-bag"]) apply(name);
      assert.equal(snapshot(), priorSaves);
      assert.equal(history(), priorHistory);
      assert.equal(claim().lease_id, lease);
      assert.equal(claim().warehouseParts, true);
    }
    for (const name of ["cloud-full-transport","cloud-warehouse","cloud-bag","cloud-bag-run-sync",
      "cloud-gear-rollout","cloud-capacity","cloud-full-bag"]) file(`tests/${name}.sql`);
  } finally {
    if (started) ctl("-m","fast","stop");
    rmSync(folder, {recursive:true,force:true});
  }
});
