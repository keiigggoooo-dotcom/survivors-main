import test from "node:test";
import assert from "node:assert/strict";
import { capturePyramidEffects, restorePyramidEffects } from "../ro-survivors-frontend-2026-12-02/standalone-pyramid-status.js";

function enemy() {
  return { slowUntil: 106, weakUntil: 104, weak: .25, markUntil: 105,
    markSrcs: ["provoke", "old"], markVals: [.15, .1], markEnds: [105, 99],
    poisons: new Map([["envenom", { src: "envenom", part: "Poison", stacks: 2, secs: 3,
      charges: [{ dps: 80, until: 103, secs: 3 }, { dps: 40, until: 101, secs: 3 }, { dps: 10, until: 99, secs: 3 }] }]]),
    poisonTick: .3, poisonDps: 120, bleedUntil: 102, bleedDps: 18, bleedTick: .2,
    bleedSrc: { src: "bash", part: "Bleed" }, wound: 7, woundN: 2,
    burnUntil: 103, burnDps: 23, burnTick: .4, burnAcc: .25, burnSrc: "firebolt", burnNoChain: true };
}

test("effect snapshots copy active poison charges, original durations and fractional tick progress", () => {
  const target = enemy(), before = structuredClone(target);
  const saved = capturePyramidEffects({ stageId: "pyramid", time: 100 }, target);
  assert.deepEqual(target, before, "saving must not prune or modify live effects");
  assert.deepEqual(saved.clocks, { slowUntil: 6, weakUntil: 4 });
  assert.deepEqual(saved.marks, [{ src: "provoke", value: .15, remaining: 5 }]);
  assert.deepEqual(saved.poison.sources[0].charges, [{ dps: 80, remaining: 3, secs: 3 }, { dps: 40, remaining: 1, secs: 3 }]);
  assert.equal(saved.poison.tick, .3);
  assert.equal(saved.bleed.woundN, 2);
  assert.equal(saved.burn.acc, .25);
});

test("restoring effects uses remaining time and computed damage without applying skill multipliers again", () => {
  const saved = capturePyramidEffects({ stageId: "pyramid", time: 100 }, enemy());
  const calls = [], target = { poisons: new Map(), addMark: (...args) => calls.push(args) };
  const game = { stageId: "pyramid", time: 120, dotSeen: false,
    ignite() { assert.fail("Do not reapply fire"); }, addPoison() { assert.fail("Do not reapply poison"); } };
  restorePyramidEffects(game, target, JSON.parse(JSON.stringify(saved)));
  assert.equal(target.slowUntil, 126);
  assert.equal(target.weakUntil, 124);
  assert.equal(target.weak, .25);
  assert.deepEqual(calls, [["provoke", .15, 125, 120]]);
  assert.deepEqual(target.poisons.get("envenom").charges, [{ dps: 80, until: 123, secs: 3 }, { dps: 40, until: 121, secs: 3 }]);
  assert.equal(target.poisonDps, 120);
  assert.equal(target.poisonTick, .3);
  assert.equal(target.bleedUntil, 122);
  assert.equal(target.wound, 7);
  assert.equal(target.woundN, 2);
  assert.equal(target.burnDps, 23);
  assert.equal(target.burnUntil, 123);
  assert.equal(target.burnAcc, .25);
  assert.equal(target.burnNoChain, true);
  assert.ok(game.dotSeen);
  restorePyramidEffects(game, target, saved);
  assert.equal(target.poisons.size, 1);
  assert.equal(target.poisons.get("envenom").charges.length, 2);
  assert.equal(target.wound, 7);
});

test("Preserve credit survives resume per poison charge and on the active bleed", () => {
  const original = enemy(), restored = {};
  original.poisons.get("envenom").charges[1].preserved = true;
  original.bleedSrc = { src: "raid", part: "Bleed", preserved: true };
  const saved = capturePyramidEffects({ stageId: "pyramid", time: 100 }, original);
  restorePyramidEffects({ stageId: "pyramid", time: 120 }, restored, JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(restored.poisons.get("envenom").charges.map(c => !!c.preserved), [false, true]);
  assert.deepEqual(restored.bleedSrc, original.bleedSrc);
});

test("Caltrops wound shares survive resume alongside a separate bleed and respect the wound total", () => {
  const original = enemy(), restored = {};
  original.woundSrc = "caltrops";
  original.copiedWound = 3;
  const game = { stageId: "pyramid", time: 100 };
  const saved = JSON.parse(JSON.stringify(capturePyramidEffects(game, original)));
  restorePyramidEffects(game, restored, saved);
  assert.equal(restored.copiedWound, 3);
  assert.equal(restored.woundSrc, original.woundSrc);
  assert.deepEqual(restored.bleedSrc, original.bleedSrc);
  saved.bleed.copiedWound = 999;
  restorePyramidEffects(game, restored, saved);
  assert.equal(restored.copiedWound, original.wound);
  saved.bleed = { src: "caltrops", preserved: true, wound: 6, woundN: 2 };
  restorePyramidEffects(game, restored, saved);
  assert.equal(restored.copiedWound, 6);
  assert.equal(restored.woundSrc, "caltrops");
});

test("legacy and foreign-stage records do not create effects or alter combat defaults", () => {
  const target = { weak: 0, slowUntil: 0, poisons: new Map() };
  restorePyramidEffects({ stageId: "pyramid", time: 100 }, target, undefined);
  restorePyramidEffects({ stageId: "payon", time: 100 }, target, { v: 1, clocks: { slowUntil: 5 }, weak: .7 });
  assert.deepEqual(target, { weak: 0, slowUntil: 0, poisons: new Map() });
  assert.equal(capturePyramidEffects({ stageId: "payon", time: 100 }, enemy()), undefined);
});

test("expired effects retain tick cadence without restarting damage or losing DOT eligibility", () => {
  const original = { poisonTick: .4, poisonDps: 0, poisons: new Map(), bleedTick: .3, burnTick: .2, burnAcc: 0 };
  const saved = capturePyramidEffects({ stageId: "pyramid", time: 100 }, original);
  const restored = {}, game = { stageId: "pyramid", time: 120, dotSeen: false };
  restorePyramidEffects(game, restored, saved);
  assert.equal(restored.poisonTick, .4);
  assert.equal(restored.bleedTick, .3);
  assert.equal(restored.burnTick, .2);
  assert.equal(restored.poisonUntil, 0);
  assert.equal(restored.bleedUntil, 0);
  assert.equal(restored.burnUntil, 0);
  assert.equal(restored.poisonDps + restored.bleedDps + restored.burnDps, 0);
  assert.ok(game.dotSeen);
});

test("invalid effect data cannot introduce non-finite timers or damage", () => {
  const target = { weak: 0, slowUntil: 0, poisons: new Map() };
  restorePyramidEffects({ stageId: "pyramid", time: 100 }, target, { v: 1,
    clocks: { slowUntil: Infinity, weakUntil: NaN }, marks: [null],
    poison: { tick: Infinity, dps: NaN, sources: [null, { charges: [null, { dps: Infinity, remaining: 10 }] }] },
    bleed: { remaining: NaN, dps: Infinity, wound: -1, woundN: -1 },
    burn: { remaining: Infinity, dps: NaN, tick: -1, acc: NaN } });
  assert.ok(Object.values(target).filter(value => typeof value === "number").every(Number.isFinite));
  assert.equal(target.poisons.size, 0);
  assert.equal(target.wound, 0);
});
