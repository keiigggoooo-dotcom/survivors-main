import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const build = new URL("../ro-survivors-frontend-2026-12-02/build/", import.meta.url);
const main = readFileSync(new URL("main-B5fPZH1M.js", build), "utf8");
const soul = readFileSync(new URL("soul_linker-JI7_ZzFw.js", build), "utf8");

function extract(source, start, end) {
  assert.equal(source.split(start).length - 1, 1, `unique boundary: ${start}`);
  const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
  assert.ok(to > from, `following boundary: ${end}`);
  return source.slice(from, to);
}

const constants = main.match(/,rM=(\d+),lM=([\d.]+),cM=[\d.]+,\n[^\n]*\n[^\n]*\nopeningMobs=(\d+),openingDelay=([\d.]+),openingReach=(\d+),/);
const [rM, lM, openingMobs, openingDelay, openingReach] = constants.slice(1).map(Number);
const prontera = Function(`return ${soul.match(/const rO=(\[\{from:0.*?\}\])[,;]/)[1]}`)();

// Runs the shipped spawn step and opening wave against a renderer-free stage.
function fixture({ count = 1, openingDue = true, alive = 0, spawnable = () => true } = {}) {
  const context = { rM, lM, openingMobs, openingDelay, openingReach, Xe: {}, ge: Math.random };
  vm.createContext(context);
  vm.runInContext("const methods={" + [
    extract(main, "spawn(e){var c,u;", "spawnAnchors(){"),
    extract(main, "openingWave(e,t,s){", "arenaSpot(){"),
  ].join(",") + "};", context);
  const methods = vm.runInContext("methods", context);
  const spawned = [];
  const game = {
    script: { waves: prontera, bosses: [] }, story: false, bosses: [], nextBoss: 0,
    time: 0, waveTime: 0, hostLag: 0, closeAt: -1, nextHordeAt: Infinity, lullUntil: 0,
    spawnAcc: 0, mobHp: 1, difficulty: { count }, openingDue,
    player: { x: 1000, y: 1000 },
    enemies: Array.from({ length: alive }, () => ({ dead: false })),
    spawnAnchors() { return [this.player]; },
    spawnable,
    spawnEnemy(id, hp, elite, at) {
      const enemy = { id, elite, at, dead: false };
      spawned.push(enemy);
      this.enemies.push(enemy);
      return enemy;
    },
    spawn: methods.spawn, openingWave: methods.openingWave,
  };
  return {
    game, spawned,
    step(seconds) {
      game.time += seconds;
      game.waveTime += seconds;
      game.spawn(seconds);
    },
  };
}

test("the spawn ramp starts at half speed and reaches full speed at 30 seconds", () => {
  assert.equal(rM, 30);
  assert.equal(lM, 0.5);
});

test("a fresh run gets one opening wave at the edge of view after the delay", () => {
  const run = fixture();
  run.step(openingDelay - 0.1);
  const beforeDelay = run.spawned.length;
  assert.ok(beforeDelay <= 1, "only the regular trickle before the opening wave");
  run.step(0.1);
  const opening = run.spawned.slice(beforeDelay);
  assert.ok(opening.length >= openingMobs, `opening wave spawned ${opening.length}`);
  assert.equal(run.game.openingDue, false);
  for (const enemy of opening.slice(0, openingMobs)) {
    assert.equal(enemy.elite, false, "opening monsters are never elites");
    const distance = Math.hypot(enemy.at.x - 1000, enemy.at.y - 1000);
    assert.ok(Math.abs(distance - openingReach) < 1e-6, `spawned ${distance} away`);
  }
  const angles = opening.slice(0, openingMobs).map(e => Math.atan2(e.at.y - 1000, e.at.x - 1000)).sort((a, b) => a - b);
  const gaps = angles.map((a, i) => (i ? a - angles[i - 1] : a + 2 * Math.PI - angles.at(-1)));
  assert.ok(Math.max(...gaps) < Math.PI, "monsters surround the player instead of bunching on one side");
  const total = run.spawned.length;
  for (let t = 0; t < 10; t++) run.step(0.05);
  assert.ok(run.spawned.length - total <= 2, "the opening wave fires once");
});

test("resumed runs never get an opening wave", () => {
  const run = fixture({ openingDue: false });
  for (let t = 0; t < 60; t++) run.step(0.05);
  assert.ok(run.spawned.length <= 3, `spawned ${run.spawned.length} in 3 seconds`);
});

test("the opening wave scales with enemy count and never fills past the alive cap", () => {
  const crowded = fixture({ count: 3 });
  crowded.step(openingDelay);
  assert.ok(crowded.spawned.length >= openingMobs * 3);
  const cap = prontera[0].maxAlive * 3 * (lM + (1 - lM) * openingDelay / rM);
  assert.ok(crowded.game.enemies.length <= Math.ceil(cap));

  const full = fixture({ alive: 22 });
  full.step(openingDelay);
  const fullCap = Math.floor(prontera[0].maxAlive * (lM + (1 - lM) * openingDelay / rM));
  assert.equal(full.game.enemies.length, Math.max(22, fullCap));
});

test("walls pull the opening monster closer, and fall back to a normal spawn point", () => {
  const close = fixture({ spawnable: (x, y) => Math.hypot(x - 1000, y - 1000) < openingReach * 0.6 });
  close.step(openingDelay);
  for (const enemy of close.spawned.slice(0, openingMobs)) {
    assert.ok(Math.abs(Math.hypot(enemy.at.x - 1000, enemy.at.y - 1000) - openingReach * 0.55) < 1e-6);
  }
  const blocked = fixture({ spawnable: () => false });
  blocked.step(openingDelay);
  assert.ok(blocked.spawned.slice(0, openingMobs).every(enemy => enemy.at === undefined));
});

test("only fresh stage runs outside the tower, story and arenas get the opening wave", () => {
  assert.match(main, /W\.storyRewards=\(\)=>R3\(a,s\),e\?W\.restore\(e\):W\.openingDue=!c&&!m\.story&&!W\.script\.arena,/);
  assert.doesNotMatch(main, /openingDue:this\.openingDue/, "the flag is never saved, so a resume cannot replay it");
});
