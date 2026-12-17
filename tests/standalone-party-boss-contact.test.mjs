import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const bundle = readFileSync(new URL(
  "../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url,
), "utf8");
function extract(start, end) {
  assert.equal(bundle.split(start).length - 1, 1, `unique start: ${start}`);
  const from = bundle.indexOf(start), to = bundle.indexOf(end, from + start.length);
  assert.ok(to > from, `following boundary: ${end}`);
  return bundle.slice(from, to);
}

// Run the shipped party-member enemy replica step. Only the game, enemy and
// helpers around it are fixtures.
const followHost = "function " + extract("followHost(e,t){", "netSpawn(e,t,s,n,");

function replicaGame(def) {
  const hits = [];
  const context = {
    Ec: { mastering: [{ name: "Rebote gelatinoso" }] },
    sb: 0.25,
    ye: Math.hypot,
    ge: () => 0.5,
    H: { play() {} },
    ze() {},
    canPyramidMeleeHit: () => true,
    // No Mirror Image clone is out in these checks.
    mirrorDecoyFor$: () => null,
  };
  vm.runInNewContext(followHost, context);
  const game = {
    time: 10, hiddenUntil: 0, fx: [], walk: null,
    player: { x: 0, y: 0, dead: false },
    hurtPlayer: (damage, source) => hits.push({ damage, source }),
  };
  const enemy = {
    def, x: 30, y: 0, netX: 30, netY: 0, netAge: 1, netVx: 0, netVy: 0,
    netMine: true, busyUntil: 0, attackCd: 0, blindUntil: 0, hiddenUntil: 0,
    state: "move", stateTime: 0, damage: def.damage,
    stopped: () => false, face() {}, setState(state) { this.state = state; },
    sprite: { sheet: { action: () => ({ sounds: {} }) } },
  };
  return { step: () => context.followHost.call(game, enemy, 0.016), hits };
}

test("party members are not body-hit by a skill boss outside its telegraphs", () => {
  const { step, hits } = replicaGame({
    id: "mastering", boss: "mvp", damage: 44, radius: 41,
  });
  step();
  assert.deepEqual(hits, [], "Poring King only damages through its red zones, as in solo");
});

test("party members still take contact damage from normal monsters", () => {
  const { step, hits } = replicaGame({ id: "poring", damage: 8, radius: 41 });
  step();
  assert.equal(hits.length, 1);
  assert.equal(hits[0].damage, 8);
});
