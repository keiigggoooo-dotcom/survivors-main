import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PNG } from "pngjs";

// Load the shipped skill factories without starting the renderer.
globalThis.document = {
  createElement: () => ({ relList: { supports: () => true }, getContext: () => ({}) }),
  addEventListener() {}, querySelectorAll: () => [],
};
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.localStorage = { getItem() {}, setItem() {} };
globalThis.location = new URL("http://localhost/");
const { g: skills } = await import("../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js");

const straight = ["venom_knife", "acid_terror", "arrow_repel", "shuriken", "kunai", "triple_action",
  "rapid_shower", "jupitel_thunder", "beast_strafing", "phantasmic_arrow", "arrow_vulcan",
  "finger_offensive", "atk_bow", "atk_gun", "atk_shuriken", "atk_rod", "atk_instrument", "atk_infused"];
const returning = ["huuma", "spear_boomerang", "shield_boomerang", "axe_boomerang"];
// The four rarities a single card can have, with the speed each one carries.
const rarities = [[0, .15], [1, .1875], [2, .225], [3, .3], [4, .45]];

test("straight projectiles raise speed with damage instead of offering a speed card", () => {
  for (const id of straight) {
    const skill = skills[id].create();
    assert.ok(!skill.upgradeAspects().includes("speed"), id);
    for (const [rarity, speed] of rarities) {
      const card = skill.withDmgSpeed({ aspect: "dmg", rarity, amount: .2 });
      assert.deepEqual(card.parts.map(part => part.aspect), ["dmg", "speed"], id);
      assert.ok(Math.abs(card.parts[1].amount - speed) < 1e-9, `${id} rarity ${rarity}`);
    }
    const other = { aspect: "cd", rarity: 0, amount: .06 };
    assert.equal(skill.withDmgSpeed(other), other, id);
  }
});

test("the bundled speed stops at the old speed card cap", () => {
  const skill = skills.venom_knife.create();
  skill.up.speed = 1.9;
  const card = skill.withDmgSpeed({ aspect: "dmg", rarity: 4, amount: .6 });
  assert.ok(Math.abs(card.parts[1].amount - .1) < 1e-9);
  skill.up.speed = 2;
  const capped = { aspect: "dmg", rarity: 0, amount: .2 };
  assert.equal(skill.withDmgSpeed(capped), capped);
});

test("returning weapons keep their own speed card", () => {
  for (const id of returning) {
    const skill = skills[id].create();
    assert.ok(skill.upgradeAspects().includes("speed"), id);
    const card = { aspect: "dmg", rarity: 0, amount: .2 };
    assert.equal(skill.withDmgSpeed(card), card, id);
  }
});

test("the thrown spear fallback points along its flight", () => {
  const root = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);
  const { view, orient } = skills.spear_boomerang.create().cfg;
  assert.equal(orient, 0);
  const fallback = view.toString().match(/A1\("fx_spear",1\.1,!1,"(a\d)"\)/);
  assert.ok(fallback, "missing spear fallback action");
  const action = fallback[1];
  const sheet = JSON.parse(readFileSync(new URL("assets/sprites/fx_spear.json", root)));
  const image = PNG.sync.read(readFileSync(new URL("assets/sprites/fx_spear.png", root)));
  const [x, y, w, h] = sheet.frames[sheet.actions[action].dirs[0][0]];
  // The engine turns a picture that points right (angle 0) towards the target,
  // so the pale blade must sit in the right half of a flat frame.
  assert.ok(w > h * 5, "the spear lies flat");
  const blade = [];
  for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
    const at = ((y + row) * image.width + x + col) * 4;
    const [r, g, b, a] = image.data.subarray(at, at + 4);
    if (a > 99 && Math.min(r, g, b) > 140) blade.push(col);
  }
  assert.ok(blade.length > 20);
  assert.ok(blade.reduce((sum, col) => sum + col, 0) / blade.length > w * .7, "the blade leads");
});

test("the flying spear ACT has its pale blade at the bottom of the source texture", () => {
  const root = new URL("../ro-survivors-frontend-2026-12-02/assets/str/skills/", import.meta.url);
  const clip = JSON.parse(readFileSync(new URL("mix_spear_flight.json", root)));
  const image = PNG.sync.read(readFileSync(new URL(clip.layers[0].tex[0], root)));
  assert.ok(image.height > image.width * 5);
  const blade = [];
  for (let at = 0; at < image.data.length; at += 4) {
    const [r, g, b, a] = image.data.subarray(at, at + 4);
    if (a > 99 && Math.min(r, g, b) > 140) blade.push(Math.floor(at / 4 / image.width));
  }
  assert.ok(blade.length > 20);
  assert.ok(blade.reduce((sum, row) => sum + row, 0) / blade.length > image.height * .7);
});
