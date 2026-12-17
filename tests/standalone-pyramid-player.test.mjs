import test from "node:test";
import assert from "node:assert/strict";
import { capturePyramidPlayer, restorePyramidPlayer, restorePyramidDeityChoice, finishPyramidDeityChoice } from "../ro-survivors-frontend-2026-12-02/standalone-pyramid-player.js";

function fixture() {
  return { stageId: "pyramid", time: 10, state: "levelup", pyramidDeityOpen: true,
    buffs: new Map([
      ["speed", { value: .5, until: 15, total: 5, skill: "concentration", stacks: 2 }],
      ["fervor", { value: 2, until: Infinity, total: 5, skill: "holy_smite", charges: true }],
      ["finiteCharge", { value: 1, until: 14, total: 3, charges: true }],
      ["expired", { value: 1, until: 9 }],
    ]), weapons: [{ id: "bash", timer: 4.5, cdTotal: 5, cdExtra: .2, casts: 7, waiting: false }],
    hiddenUntil: 13, hideTotal: 6, chargeUntil: 17, chargeLevel: 2, fireUntil: 16, pickShieldUntil: 11 };
}

test("player checkpoints serialize timed effects and partially spent charges without Infinity", () => {
  const game = fixture(), saved = JSON.parse(JSON.stringify(capturePyramidPlayer(game)));
  assert.equal(saved.buffs.length, 3);
  assert.equal(saved.buffs[0].remaining, 5);
  assert.equal(saved.buffs[1].value, 2);
  assert.equal(saved.buffs[1].total, 5);
  assert.equal(saved.buffs[1].permanent, true);
  assert.equal(saved.deityOpen, true);
  assert.equal(saved.weapons[0].timer, 4.5);
  assert.equal(saved.hidden, 3);
  assert.equal(game.buffs.get("fervor").value, 2, "saving does not refill or consume charges");
});

test("restoring player effects preserves remaining time, charge counts and cooldowns by weapon identity", () => {
  const saved = JSON.parse(JSON.stringify(capturePyramidPlayer(fixture()))), calls = [];
  const game = { stageId: "pyramid", time: 20, buffs: new Map(),
    weapons: [{ id: "coldbolt", timer: .4 }, { id: "bash", timer: .4 }],
    hidePlayer: value => calls.push(["hide", value]), chargeWeapon: (level, value) => calls.push(["charge", level, value]),
    igniteWeapon: value => calls.push(["fire", value]), pickShield: value => calls.push(["shield", value]) };
  restorePyramidPlayer(game, saved);
  assert.equal(game.buffs.get("speed").until, 25);
  assert.equal(game.buffs.get("fervor").value, 2);
  assert.equal(game.buffs.get("fervor").until, Infinity);
  assert.equal(game.buffs.get("finiteCharge").until, 24, "finite charges must still expire");
  assert.equal(game.hideTotal, 6);
  assert.equal(game.weapons[0].timer, .4, "a new weapon must not inherit another weapon's cooldown");
  assert.equal(game.weapons[1].timer, 4.5);
  assert.equal(game.weapons[1].cdTotal, 5);
  assert.equal(game.weapons[1].casts, 7);
  assert.deepEqual(calls, [["hide", 3], ["charge", 2, 7], ["fire", 6], ["shield", 1]]);
  restorePyramidPlayer(game, saved);
  assert.equal(game.buffs.get("fervor").value, 2);
});

test("legacy and invalid player records do not reset defaults, revive expired buffs or add invalid timers", () => {
  const game = { stageId: "pyramid", time: 10, buffs: new Map(), weapons: [{ id: "bash", timer: .4 }] };
  restorePyramidPlayer(game, undefined);
  restorePyramidPlayer(game, { v: 1, buffs: [null, { key: "speed", value: 1, remaining: 0 },
    { key: "slow", value: NaN, remaining: 5 }, { key: "constructor", value: 1, remaining: 5 }],
    weapons: [{ id: "bash", ordinal: 0, timer: Infinity }], hidden: NaN, shield: -1 });
  assert.equal(game.buffs.size, 0);
  assert.equal(game.weapons[0].timer, .4);
  const foreign = { ...game, stageId: "payon" };
  assert.equal(capturePyramidPlayer(foreign), undefined);
  restorePyramidPlayer(foreign, capturePyramidPlayer(fixture()));
  assert.equal(foreign.buffs.size, 0);
});

test("unresolved Deity choices reopen once and never replace another menu or an existing Deity", () => {
  let asked = 0;
  const game = { stageId: "pyramid", state: "playing", player: { dead: false },
    needsSkillDeity: () => true, askSkillDeity() { asked++; this.state = "levelup"; return true; } };
  const saved = { v: 1, deityOpen: true };
  assert.equal(restorePyramidDeityChoice(game, saved, { chest: [] }), false);
  assert.equal(restorePyramidDeityChoice(game, saved), true);
  assert.equal(asked, 1);
  assert.equal(restorePyramidDeityChoice(game, saved), false);
  game.state = "playing"; game.needsSkillDeity = () => false;
  assert.equal(restorePyramidDeityChoice(game, saved), false);
  game.stageId = "payon"; game.needsSkillDeity = () => true;
  assert.equal(restorePyramidDeityChoice(game, saved), false);
});

test("finishing a Deity choice continues pending non-banked upgrades without changing ordinary flows", () => {
  const calls = [], game = { stageId: "pyramid", banking: false, pendingLevelUps: 1, state: "levelup",
    openLevelUp() { calls.push("level"); this.state = "levelup"; }, levelsDone() { calls.push("done"); } };
  finishPyramidDeityChoice(game);
  assert.deepEqual(calls, ["level"]);
  assert.equal(game.state, "levelup");
  game.banking = true;
  finishPyramidDeityChoice(game);
  game.banking = false; game.stageId = "payon";
  finishPyramidDeityChoice(game);
  assert.deepEqual(calls, ["level", "done", "done"]);
});
