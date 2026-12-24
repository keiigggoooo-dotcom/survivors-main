import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { PARTY_DIFF_LIMITS } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";

const main = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");

function extract(source, start, end) {
  assert.equal(source.split(start).length - 1, 1, `unique boundary: ${start}`);
  const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
  assert.ok(to > from, `following boundary: ${end}`);
  return source.slice(from, to);
}

// Exercise the shipped difficulty settings, sanitizer and loot calculation.
const context = vm.createContext({ PARTY_DIFF_LIMITS, Yv() {}, Br: [], hh: [1, 2, 3] });
vm.runInContext(extract(main, "const _2=", "const hn=78"), context);
vm.runInContext("function mobScale(e){" +
  extract(main, "setDifficulty(e){var n;", ",this.t3Loot=").slice("setDifficulty(e){".length) + "}", context);

function scale(difficulty, { stageId = "prontera", script = {}, isStory = false, coop = null } = {}) {
  const game = { stageId, script, isStory, coop };
  context.mobScale.call(game, difficulty);
  return { hp: game.mobHp, damage: game.mobDmg };
}

const defaults = { count: 1, damage: 1, hp: 1, speed: 1, events: 1 };
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);

test("Normal mode monsters have 70% HP and damage, Easy mode 50%", () => {
  const normal = scale({ ...defaults, easy: 0 });
  close(normal.hp, .7);
  close(normal.damage, .7);
  const easy = scale({ ...defaults, easy: 1 });
  close(easy.hp, .5);
  close(easy.damage, .5);
});

test("the HP and damage sliders still multiply the Normal mode scale", () => {
  const harder = scale({ ...defaults, hp: 2, damage: 1.5, easy: 0 });
  close(harder.hp, 1.4);
  close(harder.damage, 1.05);
});

test("Normal mode parties use the same scale", () => {
  const party = scale({ ...defaults, easy: 0 }, { coop: {} });
  close(party.hp, .7);
  close(party.damage, .7);
});

test("runs without an Easy/Normal choice keep full monsters", () => {
  for (const options of [
    { isStory: true, stageId: "sunken_story" },
    { script: { arena: { theme: "prontera" } }, stageId: "arena" },
    { stageId: "endless" },
  ]) {
    const full = scale({ ...defaults }, options);
    close(full.hp, 1);
    close(full.damage, 1);
  }
});

test("enemy count preserves rewards through 350% and adds 0.05 per 50 points up to 500%", () => {
  for (const [count, loot] of [[1, 1], [2, 1.1], [3, 1.2], [3.25, 1.25], [3.5, 1.3],
    [3.55, 1.305], [4, 1.35], [4.5, 1.4], [5, 1.45]]) {
    const solo = context.Sn({ ...defaults, count }, true);
    const party = context.Sn({ ...defaults, count }, false);
    assert.equal(solo.count, count);
    assert.equal(party.count, Math.min(count, 3.5));
    close(context.Dr(solo), loot);
    close(context.Dr(party), Math.min(loot, 1.3));
  }
});

test("the game clamps saved difficulty to the current mode and preserves other slider bonuses", () => {
  for (const [coop, count, loot] of [[null, 5, 2.65], [{}, 3.5, 2.1]]) {
    const game = { stageId: "prontera", script: {}, coop };
    const high = { count: 9, damage: 9, hp: 9, speed: 9, events: 9 };
    context.mobScale.call(game, high);
    assert.equal(game.difficulty.count, count);
    close(context.Dr(game.difficulty), loot);
    close(context.Dr({ ...game.difficulty, count: coop ? 3 : 3.5 }), coop ? 2 : 2.5);
  }
});
