import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { skillFits, WAR_WEAPONS } from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";

// Load the shipped skill factories without starting the renderer.
globalThis.document = {
  createElement: () => ({ relList: { supports: () => true }, getContext: () => ({}) }),
  addEventListener() {}, querySelectorAll: () => [],
};
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.localStorage = { getItem() {}, setItem() {} };
globalThis.location = new URL("http://localhost/");
const path = new URL("../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js", import.meta.url);
const { g: skills, d: talents, bg: items } = await import(path);
const spears = ["창", "양손창"];

test("the spear throw and Pierce need a one-handed or two-handed spear", () => {
  for (const id of ["spear_boomerang", "pierce"]) assert.deepEqual(skills[id].weapons, spears, id);
  // The mounted skills keep working with any weapon.
  for (const id of ["brandish_spear", "charge_attack"]) assert.equal(skills[id].weapons, undefined, id);
});

test("the talent that throws the spear for free needs a spear too", () => {
  assert.deepEqual(talents["knight.1.s2af"].weapons, spears);
});

test("guild war loadouts follow the same rule", () => {
  for (const [id, weapon] of Object.entries(WAR_WEAPONS)) {
    if (!weapon.jobs.includes("knight")) continue;
    for (const skill of ["spear_boomerang", "pierce"]) {
      assert.equal(skillFits(skill, id), spears.includes(items[weapon.id].wtype), `${skill} ${weapon.name}`);
    }
    assert.ok(skillFits("brandish_spear", id), weapon.name);
  }
});

test("the description names the requirement in every language", () => {
  const source = readFileSync(path, "utf8");
  const translations = {
    spear_boomerang: ["Lanzas tu lanza: atraviesa a todos los enemigos y vuelve a tus manos.",
      "it pierces every enemy and returns to your hands. Requires a spear.", "手元に戻る。槍が必要。",
      "volta para as suas mãos. Requer lança.", "回到手中。需要單手矛或雙手矛。"],
    pierce: ["Tres estocadas seguidas al enemigo más cercano.",
      "Three thrusts in a row on the nearest enemy. Requires a spear.", "3連続の突き。槍が必要。",
      "no inimigo mais próximo. Requer lança.", "連刺三下。需要單手矛或雙手矛。"],
  };
  for (const [id, [key, ...texts]] of Object.entries(translations)) {
    assert.match(skills[id].desc(1), /Requires a spear\.$/);
    // A key that differs from the source text would fall back to Spanish.
    assert.equal(source.split(key).length, source.split(key + " Requiere lanza.").length, id);
    for (const text of texts) assert.ok(source.includes(text + '"'), text);
  }
});

test("area widens the spear's hits and turns it gold without enlarging the picture", () => {
  const skill = skills.spear_boomerang.create();
  const shots = [];
  const view = () => ({ tint: 0xffffff, position: { set() {} },
    scale: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } } });
  skill.cfg = { ...skill.cfg, view, castFx: undefined, sound: undefined, hit: undefined };
  const enemy = { x: 200, y: 0, def: {}, dead: false };
  const cast = area => {
    skill.targets = () => 1;
    skill.count = () => 1;
    skill.mod = () => ({ dmg: 0, area, speed: 0, pierce: 0, splash: 0, primaryScale: 1, hit: {} });
    skill.fire({ player: { x: 0, y: 0, sprite: {}, cast() {} }, stats: { projSpeedMult: 1, areaMult: 1, pierceChance: 0 },
      loadout: {}, buffValue: () => 0, priorityEnemies: () => [enemy], addProjectile: shot => shots.push(shot) }, true);
    return shots.at(-1);
  };
  const base = cast(0), wide = cast(1.5), wider = cast(3);
  assert.deepEqual([base.radius, wide.radius, wider.radius], [22, 55, 88]);
  assert.deepEqual([base, wide, wider].map(shot => shot.view.reach), [22, 55, 88], "the glow is as wide as the hits");
  assert.deepEqual([base, wide, wider].map(shot => shot.baseScale), [1, 1, 1]);
  assert.deepEqual([base, wide, wider].map(shot => shot.view.tint), [0xffffff, 0xffd84d, 0xffd84d]);
  const half = cast(.75).view.tint;
  assert.ok((half & 255) < 255 && (half & 255) > 0x4d, "the color changes gradually");
});
