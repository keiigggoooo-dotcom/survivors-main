import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync, spawnSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {watchOnlineCount} from "../ro-survivors-frontend-2026-12-02/standalone-online-count.js";

const config = {supabaseUrl:"https://example.org", publishableKey:"sb_publishable_test"};
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

test("online count refreshes, rides out one failure, then hides a stale number", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const counts = [], requests = [], page = Object.assign(new EventTarget(), {hidden:false});
  let reply = () => Response.json(53);
  const stop = watchOnlineCount(config, n => counts.push(n), {page, request:async (url, options) => {
    requests.push([url, options.headers]); return reply();
  }});
  await settle();
  assert.deepEqual(requests, [["https://example.org/rest/v1/rpc/ro_online_count", {apikey:"sb_publishable_test"}]]);
  assert.deepEqual(counts, [53]);
  // A database without the function, an outage and a malformed answer are all "unknown".
  reply = () => Response.json({code:"PGRST202"}, {status:404});
  t.mock.timers.tick(30000); await settle();
  reply = () => { throw new TypeError("offline"); };
  t.mock.timers.tick(30000); await settle();
  assert.deepEqual(counts, [53]);
  reply = () => Response.json("54");
  t.mock.timers.tick(30000); await settle();
  assert.deepEqual(counts, [53, null]);
  reply = () => Response.json(0);
  t.mock.timers.tick(30000); await settle();
  assert.deepEqual(counts, [53, null, 0]);
  // A hidden tab does not ask. Coming back does, at once.
  page.hidden = true; page.dispatchEvent(new Event("visibilitychange"));
  const asked = requests.length;
  t.mock.timers.tick(60000); await settle();
  assert.equal(requests.length, asked);
  reply = () => Response.json(60);
  page.hidden = false; page.dispatchEvent(new Event("visibilitychange")); await settle();
  assert.equal(counts.at(-1), 60);
  stop();
  const total = counts.length;
  t.mock.timers.tick(200000); page.dispatchEvent(new Event("visibilitychange")); await settle();
  assert.equal(requests.length, asked + 1);
  assert.equal(counts.length, total);
});

const missing = ["initdb", "pg_ctl", "psql"].some(cmd => spawnSync(cmd, ["--version"]).status !== 0);
test("ro_online_count returns only the number of live sign-ins to visitors", {skip:missing && "PostgreSQL is not installed"}, () => {
  const folder = mkdtempSync("/tmp/ro-online-count-");
  const env = {...process.env, LC_ALL:process.platform === "darwin" ? "en_US.UTF-8" : "C"};
  const run = (cmd, args) => execFileSync(cmd, args, {env, encoding:"utf8", stdio:"pipe"}).trim();
  const psql = (...args) => run("psql", ["-XqAt", "-v", "ON_ERROR_STOP=1", "-h", folder, "-U", "postgres", "-d", "postgres", ...args]);
  const ctl = (...args) => run("pg_ctl", ["-D", folder + "/pg", ...args]);
  let started = false;
  try {
    run("initdb", ["-D", folder + "/pg", "-U", "postgres", "-E", "UTF8", "--no-locale", "--auth-local=trust", "--auth-host=reject"]);
    ctl("-o", "-k " + folder + " -h ''", "-l", folder + "/pg.log", "start");
    started = true;
    psql("-f", "tests/fixtures/guild-auth.sql");
    for (const name of ["cloud-save", "player-profiles", "friends", "cloud-save-protection", "online-count", "online-count"]) psql("-f", `server/${name}.sql`);
    const count = role => psql("-c", `set role ${role}; select public.ro_online_count()`);
    assert.equal(count("anon"), "0");
    psql("-c", `with users as (insert into auth.users(id) select gen_random_uuid() from generate_series(1,5) returning id)
      insert into public.ro_cloud_leases(owner_id,session_id,device_id,expires_at)
      select id,gen_random_uuid(),gen_random_uuid(),now() + case when row_number() over () <= 3 then interval '60 s' else interval '-1 s' end from users`);
    // No player ID is needed, and expired sign-ins are left out.
    assert.equal(count("anon"), "3");
    assert.equal(count("authenticated"), "3");
    assert.throws(() => psql("-c", "set role anon; select * from public.ro_cloud_leases"), /permission denied/);
  } finally {
    if (started) ctl("-m", "immediate", "stop");
    rmSync(folder, {recursive:true, force:true});
  }
});
