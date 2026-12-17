import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const main = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
function extract(start, end) {
  assert.equal(main.split(start).length - 1, 1, `unique boundary: ${start}`);
  const from = main.indexOf(start), to = main.indexOf(end, from + start.length);
  assert.ok(to > from);
  return main.slice(from, to);
}

function fixture({ saved = null, mvps = [], record = {} } = {}) {
  let achievements = structuredClone(saved);
  let hero = { id: "hero", job: "knight", promotion: "knight", level: 60, exp: 0, jobLevel: 20, jobExp: 0,
    mvpsDefeated: mvps, inventory: [], cards: {}, record: {
      runs: 0, wins: 0, totalKills: 0, bestKills: 0, bestLevel: 0, bestTime: 0, ...record,
    } };
  const notifications = [];
  const context = {
    js: () => [structuredClone(hero)], aC: () => structuredClone(achievements),
    ad: state => { achievements = structuredClone(state); },
    oC: state => notifications.push(structuredClone(state)), syncStandaloneShadowDye() {},
    isStandaloneGame: () => true, _e: () => ({ rank: 2 }),
    pt: { pyramid: { bosses: [{ id: "ghostring" }, { id: "deviling" }, { id: "osiris" }] } },
    Qu: (level, exp, gain) => [level, exp + gain], Wi: () => 50,
    kh: 99, Zr() {}, xh() {}, YI() {}, hB() {}, z_() {}, $o: n => n, hk: n => n,
    io: character => { hero = structuredClone(character); },
    castleAwaitsPromotion: () => false,
  };
  vm.createContext(context);
  vm.runInContext(extract("const wu=", "function sC()") + extract("function Rw(", "function Lh("), context);
  const summary = { time: 730, level: 10, kills: 3, win: true, stage: "pyramid",
    mvps: ["osiris"], killsBy: { ghostring: 1, deviling: 1, osiris: 1 },
    baseExp: 100, jobExp: 50, loot: [], cards: [], eggs: [] };
  return { settle: (patch = {}) => context.Rw(structuredClone(hero), { ...summary, ...patch }),
    state: () => achievements, notifications, hero: () => hero };
}

test("a first pyramid clear credits one MVP kill, run and win while immediately unlocking the clear achievement", () => {
  const f = fixture();
  f.settle();
  const state = f.state();
  assert.deepEqual(state.kills, { ghostring: 1, deviling: 1, osiris: 1 });
  assert.deepEqual([state.totalKills, state.runs, state.wins], [3, 1, 1]);
  assert.ok(state.stages.includes("pyramid"));
  assert.ok(state.jobs.includes("knight"));
  assert.equal(state.maxLevel, 60);
  assert.equal(f.notifications[0].kills.osiris, 1);
  assert.ok(f.hero().mvpsDefeated.includes("osiris"));
});

test("the tenth Osiris kill reaches ten exactly and preserves existing rewards and totals", () => {
  const f = fixture({ mvps: ["osiris"], saved: { kills: { osiris: 9 }, totalKills: 70, runs: 6, wins: 4, dyes: ["Shadow"] } });
  f.settle();
  assert.equal(f.state().kills.osiris, 10);
  assert.deepEqual([f.state().totalKills, f.state().runs, f.state().wins], [73, 7, 5]);
  assert.deepEqual(f.state().dyes, ["Shadow"]);
});

test("legacy character records are imported before adding the current run exactly once", () => {
  const f = fixture({ mvps: ["osiris"], record: { runs: 4, wins: 2, totalKills: 20 } });
  f.settle();
  assert.equal(f.state().kills.osiris, 2);
  assert.deepEqual([f.state().totalKills, f.state().runs, f.state().wins], [23, 5, 3]);
});

test("a failed run credits its kills once without adding a win or an undefeated MVP", () => {
  const f = fixture();
  f.settle({ win: false, mvps: [], kills: 1, killsBy: { ghostring: 1 } });
  assert.deepEqual(f.state().kills, { ghostring: 1 });
  assert.deepEqual([f.state().totalKills, f.state().runs, f.state().wins], [1, 1, 0]);
  assert.equal(f.state().stages.includes("pyramid"), false);
});
