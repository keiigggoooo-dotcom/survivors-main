import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { trimStats } from "../ro-survivors-frontend-2026-12-02/standalone-awakening.js";

const soul = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js", import.meta.url), "utf8");
// The game's own point budget.
const body = soul.slice(soul.indexOf("function NP(t)"), soul.indexOf("function _J(t,e,a)"));
const left = Function("nU", "iU", "HP", body + ";return cU")(1, 48, ["str", "agi", "vit", "int", "dex", "luk"].map(id => ({ id })));
const all = n => ({ str: n, agi: n, vit: n, int: n, dex: n, luk: n });

test("points beyond Lv 99 come off the highest stats, and nothing else changes", () => {
  const edited = { str: 99, agi: 99, vit: 60, int: 1, dex: 40, luk: 1 };
  assert.ok(left(120, edited) >= 0 && left(99, edited) < 0, `affordable at Lv 120 only: ${left(120, edited)}, ${left(99, edited)}`);
  const kept = trimStats(edited, stats => left(99, stats) >= 0);
  assert.ok(left(99, kept) >= 0 && left(99, kept) < 12, `spends the Lv 99 budget, ${left(99, kept)} left`);
  assert.deepEqual([kept.int, kept.dex, kept.luk], [1, 40, 1]);
  assert.ok(kept.str < 99 && kept.agi < 99);
  assert.ok(left(99, trimStats(all(99), stats => left(99, stats) >= 0)) >= 0);
});

test("a build Lv 99 can afford is left alone", () => {
  const legal = { str: 90, agi: 60, vit: 60, int: 1, dex: 40, luk: 1 };
  assert.ok(left(99, legal) >= 0);
  assert.deepEqual(trimStats(legal, stats => left(99, stats) >= 0), legal);
});
