// Phreeoni in the real game: the desert loads, and every skill does what
// docs/phreeoni-boss-design.md says, on the clock and at the distances it says.
// node tests/phreeoni-browser.mjs
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = fileURLToPath(new URL("../", import.meta.url));
const results = new URL("../test-results/", import.meta.url);
await mkdir(results, { recursive: true });
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: repo });
const url = await new Promise((resolve, reject) => {
  let output = "";
  const timeout = setTimeout(() => reject(new Error("Local test server did not start")), 10000);
  server.stdout.on("data", data => {
    output += data;
    const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (match) { clearTimeout(timeout); resolve(match[0]); }
  });
  server.once("error", reject);
  server.once("exit", code => { if (code) reject(new Error(`Server exited: ${code}`)); });
});

// Test-only handles, appended to the served bundle in this isolated browser.
const hook = `
window.__phr={st,io,OI,II,_e,An,Xe,app:Es,scene:()=>re,getWorld:()=>W,start:Zi,stage:id=>pt[id],We,translate:d,
 hideSplash:()=>Gt.hide(),skills:id=>Ec[id],phases:id=>QF[id],
 make(job,id){const c={...OI(job),id,name:'測試角色',slot:0,job,look:{gender:'m',hair:1,hairColor:0,cloth:0},
  record:II(),createdAt:Date.now(),level:50,jobLevel:50};if((_e(job).rank??1)===2)c.promotion=job;io(c);return st(id);}
};`;
const shot = name => fileURLToPath(new URL(`phreeoni_${name}.png`, results));
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let browser;
try {
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true, args: ["--enable-unsafe-swiftshader"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem("ro-survivors:settings", JSON.stringify({ lang: "zh-TW", muted: true })));
  await page.route("https://**", route => route.abort());
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error("Page error:", error.message); });
  const main = await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__phr && !document.querySelector("#sp-play").disabled, undefined, { timeout: 120000 });
  await page.evaluate(() => { window.__phr.app.ticker.stop(); window.__phr.hideSplash(); });

  const setup = await page.evaluate(async () => {
    const t = window.__phr, c = t.make("knight", "phr-test");
    if (t.We.some(s => s.id === "sograt_desert")) throw Error("The desert leaked into the expedition list");
    await t.start(c, undefined, { ...t.An, bank: 1 }, "sograt_desert");
    const w = t.getWorld(); await w.world3d.whenReady();
    if (w.map.name !== "moc_fild17" || !w.walk) throw Error("The desert map did not load");
    for (const id of ["phreeoni", "hode", "scorpion", "frilldora", "magnolia"]) if (!t.scene().sheets.get(id)) throw Error(id + " sprite was not preloaded");
    // Hits are recorded instead of taken, so a check never ends the run.
    const hits = [];
    w.hurtPlayer = damage => hits.push({ at: w.time, damage });
    w.weapons.length = 0;
    const step = secs => { for (let i = 0, n = Math.round(secs / .05); i < n; i++) { w.state = "playing"; w.tick(.05); } };
    for (let i = 0; i < 200 && !w.bosses.length; i++) step(.05);
    const boss = w.bosses[0];
    if (boss?.def.id !== "phreeoni") throw Error("Phreeoni did not arrive");
    const brain = w.bossBrains.get(boss), arrival = { x: boss.x, y: boss.y };
    const alone = () => { w.spawnHold = true; for (const e of w.enemies) if (e !== boss) { e.setState("dead"); e.removed = true; } };
    const home = [w.player.x, w.player.y];
    // A clean stage for one skill: full HP, no timers, the hero at a set distance.
    const ready = (distance, share = 1) => {
      alone(); step(.1);
      boss.hp = boss.maxHp * share; boss.busyUntil = boss.castLockUntil = boss.stunUntil = boss.hiddenUntil = 0;
      boss.tongueUntil = 0; boss.eaten = 0; boss.swallow = null; boss.hungry = false;
      w.mvpUntil = 1e9; // no time limit and its meteors
      brain.gcd = 1e9; brain.phase = 9; // neither his own choice of skill nor a phase cuts in
      const far = w.walk.nearestWalkable(home[0] + 160, home[1]);
      [boss.x, boss.y] = far; [w.player.x, w.player.y] = [far[0] - distance, far[1]];
      hits.length = 0;
    };
    const cast = name => {
      const index = brain.skills.findIndex(s => s.name === name);
      if (index < 0) throw Error("No skill " + name);
      brain.cast(w, index, w.bossTarget(boss));
      return w.time;
    };
    const can = name => { const s = brain.skills.find(k => k.name === name); return s.can(w, boss); };
    Object.assign(window, { P: { t, w, boss, brain, hits, step, ready, cast, can, alone } });
    return { arrival, player: home, name: t.translate(boss.def.name), skills: brain.skills.map(s => t.translate(s.name)) };
  });
  assert.equal(setup.name, "皮里恩");
  console.log("Setup:", JSON.stringify(setup));

  // Pictures first, in real time on a clean field, for a look at the warnings.
  for (const [name, skill, distance, ms, share] of [["tongue", "Lengüetazo", 220, 1080, 1], ["quake", "Impulso celestial", 220, 900, 1], ["burrow", "Asalto de arena", 220, 1300, 1],
    ["stone", "Mirada pétrea", 260, 2000, 1], ["petrified", "Mirada pétrea", 260, 4400, 1], ["swallow", "Gran bocado", 330, 1500, .6], ["whirl", "Torbellino de lengua", 230, 1900, .3]]) {
    await page.evaluate(([skill, distance, share]) => {
      const { t, w, boss, ready, cast, step } = window.P;
      ready(distance, share); step(.1); w.state = "playing"; t.app.ticker.start(); cast(skill);
      window.P.awake = setInterval(() => { if (w.state !== "playing") w.state = "playing"; }, 10);
    }, [skill, distance, share]);
    await page.waitForTimeout(ms);
    await page.screenshot({ path: shot(name) });
    await page.evaluate(() => { const { t, step, awake } = window.P; clearInterval(awake); t.app.ticker.stop(); step(10); });
  }

  const checks = await page.evaluate(() => {
    const { w, boss, brain, hits, step, ready, cast, can } = window.P, out = {};
    const near = (a, b, e = .15) => Math.abs(a - b) <= e;
    const mult = hit => hit.damage / boss.damage;
    const fail = (name, data) => { throw Error(name + ": " + JSON.stringify(data)); };

    // As in a dungeon, only the brain chooses casts. A live change during
    // the inhale takes effect the next time, not in the middle of the bite.
    ready(100);
    boss.huntPhase = 2;
    boss.huntSkills = {casting:1.5,moves:[]};
    const bite = brain.skills.findIndex(s => s.name === "Gran bocado");
    boss.huntSkills.moves[bite] = {cd:18,secs:2.5,pull:.7,damage:3.2};
    if (!can("Gran bocado") || can("Torbellino de lengua")) fail("custom phase", {});
    brain.phase=1; brain.gcd=0; brain.ready.fill(50); brain.ready[bite]=0;
    brain.update(w,.05);
    if (!boss.swallow || !near(brain.ready[bite],12)) fail("dungeon cooldown",brain.ready);
    boss.huntSkills.moves[bite]={cd:5,secs:1,damage:1,pull:0};
    step(2.3); if (hits.length) fail("changed while inhaling",hits);
    step(.4); if (hits.length!==1 || !near(mult(hits[0]),3.2)) fail("custom bite",hits);
    delete boss.huntSkills; delete boss.huntPhase;

    // The tongue: one hit after a second, then a slow.
    ready(200); let at = cast("Lengüetazo"); step(1.6);
    if (hits.length !== 1 || !near(mult(hits[0]), 1.8) || !near(hits[0].at - at, 1) || !(w.buffValue("slow") >= .85)) fail("tongue", { hits, slow: w.buffValue("slow") });
    if (can("Asalto de arena") !== true) fail("the burrow does not wait for the tongue", {});
    boss.hp = boss.maxHp * .5;
    if (can("Gran bocado")) fail("a swallow right after the tongue", {});
    step(2); if (!can("Gran bocado")) fail("the swallow never came back", {});
    out.tongue = true;

    // The quake: the centre first, the sides .8 s later.
    ready(200); at = cast("Impulso celestial"); step(2.3);
    if (hits.length !== 1 || !near(hits[0].at - at, 1, .2) || !near(mult(hits[0]), 1.7)) fail("quake centre", hits.map(h => h.at - at));
    ready(200); at = cast("Impulso celestial"); w.player.x += 130; step(2.3);
    if (hits.length !== 1 || !near(hits[0].at - at, 1.8, .2)) fail("quake side", hits.map(h => h.at - at));
    out.quake = true;

    // Three bursts under a hero who stands still, none on one who walks away.
    ready(200); at = cast("Asalto de arena"); const seen = [];
    for (let i = 0; i < 160; i++) { step(.05); seen.push(boss.hiddenUntil > w.time ? 0 : 1); }
    if (hits.length !== 3 || !near(mult(hits[2]), 2.2)) fail("burrow", hits);
    const ups = seen.filter((v, i) => v && !seen[i - 1]).length;
    if (ups !== 3) fail("he must surface three times", { ups });
    out.burrow = { hits: hits.map(h => +(h.at - at).toFixed(2)), busy: +(boss.busyUntil - at).toFixed(2) };
    if (!near(boss.busyUntil - at - out.burrow.hits[2], 1.5, .2)) fail("rest after the last burst", out.burrow);

    // Petrify: four seconds to leave the circle; six as stone. No skill waits for it.
    ready(200); boss.hp = boss.maxHp * .3; at = cast("Mirada pétrea"); step(3.8);
    if (w.timeStopUntil > w.time) fail("stone too early", {});
    const big = () => ["Gran bocado", "Torbellino de lengua", "Asalto de arena"].every(can);
    if (!big()) fail("a big skill waits for the warning", {});
    step(.5); if (!(w.timeStopUntil > w.time)) fail("not petrified", {});
    if (!big()) fail("a big skill waits for the stone", {});
    const stoneEnd = w.timeStopUntil - at; step(5.4);
    if (!(w.timeStopUntil > w.time)) fail("stone too short", {});
    step(1);
    if (w.timeStopUntil > w.time) fail("stone for too long", {});
    if (hits.length) fail("the stone itself must not hurt", { hits });
    out.stone = +stoneEnd.toFixed(2);
    ready(200); boss.hp = boss.maxHp * .3; cast("Mirada pétrea"); step(1); w.player.x -= 230; step(3.3);
    if (w.timeStopUntil > w.time) fail("petrified outside the circle", {});
    // Stone, then the swallow: whoever was caught is bitten.
    ready(150); boss.hp = boss.maxHp * .6; cast("Mirada pétrea"); step(4.2); hits.length = 0; cast("Gran bocado"); step(4.3);
    if (hits.length !== 1 || !near(mult(hits[0]), 8)) fail("the swallow after the stone", { hits });
    return out;
  });
  console.log("Skills:", JSON.stringify(checks));

  const swallow = await page.evaluate(() => {
    const { t, w, boss, brain, hits, step, ready, cast, can } = window.P, out = {};
    const fail = (name, data) => { throw Error(name + ": " + JSON.stringify(data)); };
    // Standing still at 300: drawn in and bitten for 8×, then thrown clear.
    ready(300, .6); let at = cast("Gran bocado"); const from = Math.hypot(w.player.x - boss.x, w.player.y - boss.y);
    step(3.9); const pulled = Math.hypot(w.player.x - boss.x, w.player.y - boss.y);
    if (hits.length) fail("bitten early", hits);
    step(.4);
    if (hits.length !== 1 || Math.abs(hits[0].damage / boss.damage - 8) > .1) fail("bite", { hits, damage: boss.damage, pulled });
    step(.4); out.pull = { from, pulled: Math.round(pulled), thrown: Math.round(Math.hypot(w.player.x - boss.x, w.player.y - boss.y)) };
    // Walking straight away always escapes, even from his lips.
    ready(100, .6); cast("Gran bocado"); w.keys.add("a"); step(4.3); w.keys.delete("a");
    if (hits.length) fail("walking away was not enough", hits);
    out.escaped = Math.round(Math.hypot(w.player.x - boss.x, w.player.y - boss.y));
    // Standing on him is no way out, on any side. Clear of his back is.
    const stay = (x, y) => { ready(200, .6); cast("Gran bocado"); step(3.95);
      [w.player.x, w.player.y] = [boss.x + x, boss.y + y]; step(.3); return hits.length; };
    const body = boss.def.radius - 4;
    for (const [x, y] of [[0, 0], [body, 0], [0, body], [0, -body], [-body, 0], [body * .7, body * .7], [30, -30]])
      if (stay(x, y) !== 1) fail("not bitten on his body", { x, y });
    for (const [x, y] of [[150, 0], [90, 60], [90, -60], [-200, 0]]) if (stay(x, y)) fail("bitten outside the red area", { x, y });
    // From under him there is time to leave, whichever way one walks.
    out.leave = {};
    for (const keys of ["a", "d", "w", "s", "aw", "as", "dw", "ds"]) {
      ready(200, .6); cast("Gran bocado"); step(.1); [w.player.x, w.player.y] = [boss.x, boss.y];
      for (const key of keys) w.keys.add(key); step(4.2); for (const key of keys) w.keys.delete(key);
      if (hits.length) fail("no way out", { keys });
      out.leave[keys] = Math.round(Math.hypot(w.player.x - boss.x, w.player.y - boss.y));
    }
    // +50% from the front, nothing from behind.
    const mouth = side => { ready(200, .6); cast("Gran bocado"); step(.5); if (side) w.player.x = boss.x + 200;
      let sum = 0; for (let i = 0; i < 300; i++) { const hp = boss.hp; w.damageEnemy(boss, 100, { src: "test" }); sum += hp - boss.hp; boss.hp = hp; } step(4.5); return sum; };
    const front = mouth(false), back = mouth(true); out.mouth = +(front / back).toFixed(2);
    if (Math.abs(out.mouth - 1.5) > .12) fail("mouth", { front, back });
    // The crowd he draws in does not push him off his fan, and is still eaten.
    ready(250, .6); for (let i = 0; i < 25; i++) w.spawnEnemy("hode", 1, false, { x: boss.x - 150 + i % 5 * 60, y: boss.y - 120 + Math.floor(i / 5) * 60 });
    const stood = [boss.x, boss.y]; cast("Gran bocado"); let drift = 0;
    for (let i = 0; i < 76; i++) { step(.05); drift = Math.max(drift, Math.hypot(boss.x - stood[0], boss.y - stood[1])); }
    if (!boss.swallow || drift > .01) fail("pushed around while swallowing", { drift });
    step(.4); if (boss.swallow || boss.eaten !== 3) fail("crowd not eaten", { eaten: boss.eaten });
    out.drift = drift;
    // However hard he is hit, he bites as long as his bar holds.
    ready(120, .6); cast("Gran bocado"); step(1); boss.hp -= boss.maxHp * .5; step(3.4);
    if (hits.length !== 1 || boss.stunUntil > w.time) fail("damage stopped the bite", { hits, stun: boss.stunUntil - w.time });
    out.unbroken = true;
    // An empty bar in the middle of it: he goes under and nothing bites.
    ready(120, .6); cast("Gran bocado"); step(1); boss.hiddenUntil = w.time + 2; step(.1);
    if (boss.swallow) fail("swallowing under the sand", {});
    step(4); if (hits.length) fail("bitten from under the sand", hits);
    // Hode beside him are eaten and make the next tongue hit harder, once.
    ready(400, .6); for (const dy of [-20, 20]) w.spawnEnemy("hode", 1, false, { x: boss.x - 120, y: boss.y + dy });
    w.player.y += 0; cast("Gran bocado"); step(4.5);
    out.eaten = boss.eaten; if (boss.eaten !== 2) fail("meal", { eaten: boss.eaten, left: w.enemies.filter(e => e.def.id === "hode" && !e.dead).length });
    [w.player.x, w.player.y] = [boss.x - 200, boss.y]; hits.length = 0; boss.busyUntil = 0; cast("Lengüetazo"); step(1.4);
    if (Math.abs(hits[0]?.damage / boss.damage - 1.8 * 1.2) > .05 || boss.eaten) fail("fed tongue", { hits });
    return out;
  });
  console.log("Swallow:", JSON.stringify(swallow));

  const whirl = await page.evaluate(() => {
    const { w, boss, brain, hits, step, ready, cast, can } = window.P, out = {};
    const fail = (name, data) => { throw Error(name + ": " + JSON.stringify(data)); };
    ready(100, .3); let at = cast("Torbellino de lengua"); step(.9);
    if (hits.length) fail("no warning", hits);
    step(6.3);
    if (hits.length !== 12 || Math.abs(hits[0].damage / boss.damage - 1.7) > .05) fail("ticks", { n: hits.length, first: hits[0]?.at - at });
    if (!(boss.stunUntil > w.time)) fail("not dizzy", {});
    const dizzy = boss.stunUntil - at; step(2.2); if (hits.length !== 12) fail("hits while dizzy", {});
    out.still = { ticks: 12, dizzyEnds: +dizzy.toFixed(2) };
    // A hero who backs off at the warning is not touched, though he is followed.
    ready(150, .3); const x = boss.x; at = cast("Torbellino de lengua"); w.keys.add("a"); step(7); w.keys.delete("a");
    out.fled = { ticks: hits.length, chased: Math.round(Math.abs(boss.x - x)) };
    if (hits.length || out.fled.chased < 200) fail("flight", out.fled);
    step(3);
    // The phases: hunger opens with a swallow, gluttony makes him stronger.
    ready(200, .6); const { damage, speedMult } = boss; brain.phase = 0; brain.gcd = 0; brain.ready.fill(0);
    step(.1); if (!boss.hungry) fail("no hunger", {});
    for (let i = 0; i < 160 && !boss.swallow; i++) step(.05);
    if (!boss.swallow || boss.hungry) fail("hunger did not open with a swallow", {});
    step(5); boss.hp = boss.maxHp * .3; for (let i = 0; i < 300 && brain.phase < 2; i++) step(.05);
    out.fury = { damage: +(boss.damage / damage).toFixed(2), speed: +(boss.speedMult / speedMult).toFixed(2), tint: boss.def.tint };
    if (Math.abs(out.fury.damage - 1.3) > .011 || out.fury.speed !== 1.3 || !out.fury.tint) fail("fury", out.fury);
    // Two minutes of everything together.
    w.spawnHold = false; w.god = true; const used = new Set(), cast0 = brain.cast;
    brain.cast = function (g, i, target) { used.add(i < 0 ? "phase" : this.skills[i].name); return cast0.call(this, g, i, target); };
    step(120); brain.cast = cast0; out.used = [...used];
    if (boss.dead || !Number.isFinite(boss.x) || used.size < 6) fail("long fight", out);
    return out;
  });
  console.log("Whirlwind and phases:", JSON.stringify(whirl));

  assert.deepEqual(errors, []);
  console.log("Phreeoni browser checks passed");
} finally {
  await browser?.close();
  server.kill();
}
