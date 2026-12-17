import test from "node:test";
import assert from "node:assert/strict";
import { bossSummonPower, empowerSummon, summonPowerRow, applyReceivedSummonPower, MAX_SUMMON_POWER } from "../ro-survivors-frontend-2026-12-02/standalone-boss-summons.js";
import { validateBattleData } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";

const boss = id => ({ def: { id } });

test("only Baphomet's Baphomet Jr. are stronger summons", () => {
  assert.equal(bossSummonPower(boss("baphomet"), "baphomet_jr"), 3);
  assert.equal(bossSummonPower(boss("baphomet"), "zombie"), 1);
  assert.equal(bossSummonPower(boss("osiris"), "baphomet_jr"), 1);
  for (const id of ["constructor", "__proto__", "toString"]) {
    assert.equal(bossSummonPower(boss(id), "baphomet_jr"), 1);
    assert.equal(bossSummonPower(boss("baphomet"), id), 1);
  }
  assert.equal(bossSummonPower(undefined, "baphomet_jr"), 1);
});

test("an empowered summon has three times the HP and damage of the same spawn", () => {
  const junior = empowerSummon({ maxHp: 5500, hp: 5500, damage: 41 }, 3);
  assert.deepEqual(junior, { maxHp: 16500, hp: 16500, damage: 123, summonPower: 3 });
  const normal = { maxHp: 5500, hp: 5500, damage: 41 };
  assert.equal(empowerSummon(normal, 1), normal);
  assert.deepEqual(normal, { maxHp: 5500, hp: 5500, damage: 41 });
  assert.equal(empowerSummon(null, 3), null, "a failed spawn stays a failed spawn");
});

test("party members scale only the damage from the host's spawn row", () => {
  assert.deepEqual(summonPowerRow({ summonPower: 3 }), [3]);
  assert.deepEqual(summonPowerRow({}), []);
  const copy = applyReceivedSummonPower({ maxHp: 16500, hp: 16500, damage: 40 }, 3);
  assert.deepEqual(copy, { maxHp: 16500, hp: 16500, damage: 120, summonPower: 3 });
  for (const value of [undefined, null, 1, 0.5, -3, NaN, Infinity, MAX_SUMMON_POWER + 1, "3"])
    assert.equal(applyReceivedSummonPower({ damage: 40 }, value).damage, 40, String(value));
});

test("spawn rows with and without the summon power pass the battle envelope", () => {
  const packet = n => ({ k: "mobs", n, u: [], d: [], g: [] });
  assert.equal(validateBattleData(packet([[7, "baphomet_jr", 0, 16500, 10, 20, 16500]])), true);
  assert.equal(validateBattleData(packet([[7, "baphomet_jr", 0, 16500, 10, 20, 16500, 3]])), true);
  assert.equal(validateBattleData(packet([[7, "baphomet_jr", 0, 16500, 10, 20, 16500, "3"]])), false);
});
