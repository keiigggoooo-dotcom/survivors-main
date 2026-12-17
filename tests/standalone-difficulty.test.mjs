import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const main = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");

function extract(source, start, end) {
  assert.equal(source.split(start).length - 1, 1, `unique boundary: ${start}`);
  const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
  assert.ok(to > from, `following boundary: ${end}`);
  return source.slice(from, to);
}

// Run the shipped start of setDifficulty, which sets the monster HP and damage
// multipliers, with the difficulty sanitizer reduced to a copy.
const context = { Sn: difficulty => ({ ...difficulty }) };
vm.createContext(context);
vm.runInContext(extract(main, "const _2=", ",SN=") + ";", context);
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
