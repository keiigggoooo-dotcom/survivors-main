import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PNG } from "pngjs";
import { ACTIONS, catalog, pack, readDesign } from "../scripts/costumes.mjs";
import { COSTUMES } from "../ro-survivors-frontend-2026-12-02/extensions/costumes/catalog.js";
import { costumes } from "../ro-survivors-frontend-2026-12-02/extensions/costumes/index.js";
import { createBattle } from "../ro-survivors-frontend-2026-12-02/extensions/costumes/battle.js";
import { createLook, glowAlpha } from "../ro-survivors-frontend-2026-12-02/extensions/costumes/renderer.js";
import { createRegistry } from "../ro-survivors-frontend-2026-12-02/extensions/registry.js";
import { costumeFields, validatePartyProfile, withoutCostume } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";
import { validateLook } from "../ro-survivors-frontend-2026-12-02/standalone-town-protocol.js";
import { warAppearance } from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";

const art = new URL("../ro-survivors-frontend-2026-12-02/extensions/costumes/", import.meta.url);
const look = { gender: "f", hair: 3, hairColor: 2, cloth: 1 };

test("a normal look is saved exactly as before", () => {
  assert.deepEqual(costumeFields(look), {});
  assert.deepEqual(costumeFields({ costumeFx: false }), {});
  assert.deepEqual(costumeFields({ costume: "mint", costumeFx: true }), { costume: "mint" });
  assert.deepEqual(costumeFields({ costume: "mint", costumeFx: false }), { costume: "mint", costumeFx: false });
  assert.deepEqual(withoutCostume({ ...look, costume: "mint", costumeFx: false }), look);
});

test("town, party and guild war pass a costume on, even one they do not know", () => {
  const worn = { ...look, job: "archer", costume: "someone-elses", costumeFx: false, equip: {} };
  const seen = value => [validateLook(value, new Set(["archer"]), null), validatePartyProfile({ name: "Tester", look: value })?.look, warAppearance("archer", value, { weapon: 0 })];
  for (const result of seen(worn)) assert.deepEqual([result.costume, result.costumeFx], ["someone-elses", false]);
  // A broken name costs the player only the costume, never the connection.
  for (const costume of [1, null, {}, "", "Mint", "../mint", "a".repeat(33), "a/b", "__proto__"]) {
    for (const result of seen({ ...worn, costume })) assert.ok(result && !("costume" in result) && !("costumeFx" in result));
  }
});

test("only a known costume that fits the character is drawn", async () => {
  const none = value => costumes.composeLook({ look: value });
  for (const costume of [undefined, null, 1, "", "gone", "constructor", "__proto__"]) assert.equal(await none({ ...look, costume }), null);
  assert.equal(await none({ ...look, gender: "m", costume: "mint" }), null);
});

test("a MOD that cannot draw a look leaves the normal character", async () => {
  const failed = { id: "broken", apiVersion: 1, composeLook: async () => { throw Error("offline"); } };
  const error = console.error, warn = console.warn;
  console.error = console.warn = () => {};
  try {
    assert.equal(await createRegistry([failed]).composeLook({ look }), null);
    const parts = { body: {} };
    assert.equal(await createRegistry([failed, { id: "second", apiVersion: 1, composeLook: () => parts }]).composeLook({ look }), parts);
  } finally { console.error = error; console.warn = warn; }
  assert.equal(await createRegistry([]).composeLook({ look }), null);
  assert.throws(() => createRegistry([{ id: "bad", apiVersion: 1, composeLook: {} }]), /Invalid custom look/);
});

test("the list matches the art folders", () => {
  assert.equal(readFileSync(new URL("catalog.js", art), "utf8"), catalog());
});

for (const [id, costume] of Object.entries(COSTUMES)) test(`${id}: every pose has its art and the listed version`, () => {
  const folder = new URL(`art/${id}/`, art), { version, name, gender, ...info } = JSON.parse(readFileSync(new URL("costume.json", folder)));
  assert.deepEqual({ version, name, gender }, costume);
  const files = readdirSync(folder).filter(file => file.endsWith(".webp")).sort(), digest = createHash("sha256").update(JSON.stringify(info));
  for (const file of files) digest.update(file).update(readFileSync(new URL(file, folder)));
  assert.equal(digest.digest("hex").slice(0, 12), version);
  assert.deepEqual(files, ["portrait.webp", ...["body", "glow", "aura", "front", "hit", "battle", "ground"].filter(layer => info[layer]).map(layer => info[layer].image)].sort());
  for (const action of ACTIONS) {
    const { delay, dirs } = info.actions[action];
    assert.ok(delay >= 30 && dirs.length === 8);
    for (const dir of dirs) assert.ok(dir.length && dir.every(frame => info.body.frames[frame] && (!info.glow || info.glow.frames[frame])));
  }
  for (const { delay, frames } of Object.values(info.battle ?? {}).filter(part => part.delay)) {
    assert.ok(delay >= 30 && frames.length && frames.every(frame => info.battle.frames[frame]));
  }
  for (const layer of ["body", "glow", "aura", "front", "hit", "battle"]) for (const frame of info[layer]?.frames ?? []) {
    assert.ok(frame.every(Number.isInteger), "cells and foot points are whole pixels");
  }
});

const line = count => Array.from({ length: 8 }, (_, d) => Array.from({ length: count }, (_, i) => d * count + i));
const body = { action: name => ({ delay: 75, dirs: line(name === "walk" ? 2 : 1).map(dir => dir.map(frame => [frame, 0, 0])) }) };
const info = { aura: { delay: 90, dirs: line(16) }, hit: { delay: 100, basic: [0, 1, 2].map(v => line(6).map(dir => dir.map(n => n + v * 48))), skill: line(6).map(dir => dir.map(n => n + 144)) } };
const full = () => createLook({ id: "x", info, body, glow: {}, aura: {}, hit: {} });
const roles = (custom, action) => custom.pose(action, 0, 0, 0).layers.map(layer => layer.role);

test("layers follow the direction, frame and clock", () => {
  const { layers, count, delay } = full().pose("walk", 3, 3, 90 * 17);
  assert.deepEqual([count, delay], [2, 75]);
  assert.deepEqual(layers.map(layer => [layer.role, layer.frame]), [["customBack", 3 * 16 + 1], ["body", 7], ["customFront", 7]]);
  assert.deepEqual(roles(full(), "dead"), ["body", "customFront"]);
  assert.deepEqual(roles(createLook({ id: "x", info: {}, body }), "walk"), ["body"]);
  assert.deepEqual([glowAlpha(0), glowAlpha(1000), glowAlpha(2000)], [1, 0, 1]);
});

test("basic attacks cycle their flashes, skills use their own, and players do not share them", () => {
  const custom = full(), sprite = { dir: 9, actionName: "attack" }, other = { dir: 0, actionName: "attack" };
  const at = time => custom.overlay(sprite, time)?.frame, start = (variant, frame) => (variant * 8 + 1) * 6 + frame;
  custom.cue(sprite, "attack", 0);
  assert.deepEqual([at(0), at(599), at(600)], [start(0, 0), start(0, 5), undefined]);
  assert.equal(custom.overlay(other, 0), null);
  custom.cue(sprite, "cast", 1000);
  assert.equal(at(1000), start(3, 0));
  for (const variant of [1, 2, 0]) { custom.cue(sprite, "attack", 2000); assert.equal(at(2000), start(variant, 0)); }
  sprite.actionName = "dead";
  assert.equal(at(2000), undefined);
  const plain = createLook({ id: "x", info: {}, body });
  plain.cue(sprite, "attack", 0);
  assert.equal(plain.overlay(sprite, 0), null);
});

test("each flash may have its own speed", () => {
  const custom = createLook({ id: "x", info: { ...info, hit: { ...info.hit, delays: [10, 20, 30, 40] } }, body, hit: {} }), sprite = { dir: 0, actionName: "attack" };
  const lasts = kind => { custom.cue(sprite, kind, 0); let ms = 0; while (custom.overlay(sprite, ms)) ms += 10; return ms; };
  assert.deepEqual([lasts("attack"), lasts("attack"), lasts("attack"), lasts("cast")], [60, 120, 180, 240]);
});

test("an aura in front replaces nothing and does not count as the character's size", () => {
  const custom = createLook({ id: "x", info: { ...info, front: info.aura }, body, aura: {}, front: {} });
  assert.deepEqual(custom.pose("idle", 0, 0, 0).layers.map(layer => [layer.role, !!layer.effect]), [["customBack", false], ["body", false], ["customFront", true]]);
  assert.deepEqual(roles(custom, "dead"), ["body"]);
});

// ---- The player's shots and targets
class Container { children = []; addChild(child) { this.children.push(child); } destroy() { this.destroyed = true; } }
class Sprite {
  constructor(texture) { this.texture = texture; this.visible = true; }
  anchor = { copyFrom() {} }; scale = { set: n => { this.size = n; } }; position = { set: (x, y) => { this.at = [x, y]; } };
}
function fight({ room = true } = {}) {
  const part = { delay: 50, frames: [0, 1] }, textures = [{}, {}], circles = [];
  const battle = createBattle({ info: { battle: { arrow: part, "arrow-launch": part, "arrow-hit": part, "enemy-hit": part } }, sheet: { textures }, ground: {}, Container, Sprite });
  const game = { fx: [], player: { x: 5, y: 6 }, fxRoom: () => room, addFx(fx) { this.fx.push(fx); }, pixelScale: () => 2,
    groundSprite: () => { const circle = { dispose() { this.gone = true; } }; circles.push(circle); return circle; },
    world3d: { heightAt: () => 0, spriteLift: () => 1, project: (x, y, lift) => ({ x, y: y - lift }) } };
  const run = ms => { game.fx = game.fx.filter(fx => !fx.update(ms)); };
  return { battle, game, circles, run };
}

test("a costume arrow follows the shot it replaces and leaves its timing alone", () => {
  const { battle, game } = fight(), part = { visible: true }, seen = [];
  const fx = { view: new Container(), update(ms) { seen.push(ms); return seen.length === 3; } };
  battle.shot(game, fx, { parts: [part], arrows: [{ at: t => ({ x: 100 * t, y: 0, z: 0 }), delay: 0, ms: 100 }] });
  const [arrow] = fx.view.children;
  assert.deepEqual([part.visible, arrow.visible, arrow.at, arrow.rotation], [false, true, [0, 0], 0]);
  assert.equal(fx.update(50), false);
  assert.deepEqual(arrow.at, [25, 0], "half way, in the scaled view");
  assert.equal(fx.update(60), false);
  assert.equal(arrow.visible, false);
  assert.equal(fx.update(10), true);
  assert.deepEqual(seen, [50, 60, 10]);
});

test("a bow projectile changes only its picture", () => {
  const { battle, game } = fight(), old = new Container();
  let disposed = 0;
  const shot = { x: 1, y: 2, vx: 3, vy: 4, life: 5, radius: 10, damage: 7, pierce: 0, sound: "hit_arrow", view: old, model: { dispose() { disposed++; } }, orient: null, spin: 0, baseScale: 1 };
  const { view, model, orient, ...rules } = shot;
  battle.projectile(game, shot);
  assert.ok(old.destroyed && disposed === 1 && shot.view !== old && shot.model === undefined);
  assert.deepEqual(Object.fromEntries(Object.keys(rules).map(key => [key, shot[key]])), rules);
  for (const other of [{ sound: "hit_sword" }, { sound: "hit_arrow", ghost: true }, { sound: "hit_arrow", returns: true }]) {
    const kept = { ...other, view: old };
    battle.projectile(game, kept);
    assert.equal(kept.view, old);
  }
});

test("hits and circles are limited, end by themselves, and skip a busy screen", () => {
  const { battle, game, circles, run } = fight(), enemy = { x: 0, y: 0, sprite: { height: 60 } };
  for (const [damage, hit] of [[0, { src: "bash" }], [5, {}], [5, undefined]]) battle.hit(game, enemy, damage, hit);
  assert.equal(game.fx.length, 0);
  for (let i = 0; i < 99; i++) { battle.hit(game, enemy, 5, { src: "bash" }); battle.hit(game, enemy, 5, { src: "arrow_rain" }); battle.ground(game, 200); }
  assert.deepEqual([game.fx.length, circles.length], [12 + 20 + 3, 3]);
  battle.ground(game, 0);
  assert.equal(circles.length, 3);
  run(100);
  assert.equal(game.fx.length, 3);
  run(600);
  assert.ok(game.fx.length === 0 && circles.every(circle => circle.gone));
  battle.hit(game, enemy, 5, { src: "bash" });
  assert.equal(game.fx.length, 1, "there is room again");
  const busy = fight({ room: false });
  busy.battle.hit(busy.game, enemy, 5, { src: "bash" });
  assert.equal(busy.game.fx.length, 0);
});

// ---- The tool for new designs
function design(files, json = {}) {
  const folder = mkdtempSync(join(tmpdir(), "ro-design-"));
  writeFileSync(join(folder, "design.json"), JSON.stringify({ name: "測試", cell: [8, 10], feet: [4, 9], ...json }));
  for (const [name, [columns, rows, dots]] of Object.entries(files)) {
    const png = new PNG({ width: columns * 8, height: rows * 10 });
    // One dot per cell. Its red channel tells the cells apart.
    for (const [column, row, x = 1] of dots) png.data.set([row * 16 + column + 1, 0, 0, 255], ((row * 10 + 5) * png.width + column * 8 + x) * 4);
    writeFileSync(join(folder, `${name}.png`), PNG.sync.write(png));
  }
  try { return readDesign(folder); } finally { rmSync(folder, { recursive: true }); }
}
const grid = (columns, rows) => [columns, rows, Array.from({ length: columns * rows }, (_, i) => [i % columns, Math.floor(i / columns)])];
const red = cell => cell.data.find((value, i) => i % 4 === 0 && cell.data[i + 3]);
const dot = cell => { for (let i = 3; i < cell.data.length; i += 4) if (cell.data[i]) return (i - 3) / 4 % cell.w - cell.ox; };

test("a design needs only idle.png, and borrows the poses it leaves out", () => {
  const { actions, name, gender, aura, hit } = design({ idle: grid(3, 1) });
  assert.deepEqual([name, gender, aura, hit], [{ "zh-TW": "測試" }, "any", undefined, undefined]);
  assert.deepEqual(Object.keys(actions), ACTIONS);
  for (const action of ACTIONS) assert.equal(actions[action].dirs.length, 8);
  assert.deepEqual([actions.walk.dirs[5].length, actions.attack.dirs[0].length, actions.dead.dirs[0].length], [3, 3, 1]);
  const more = design({ idle: grid(1, 1), attack: grid(2, 8), hit: grid(2, 8), skill: grid(4, 1), aura: grid(5, 1) }, { speed: { aura: 60 } });
  assert.deepEqual([more.actions.attack3.dirs[7].length, red(more.actions.cast.dirs[7][1])], [2, 7 * 16 + 2]);
  assert.deepEqual([more.hit.basic.length, more.hit.skill[0].length, more.aura.delay], [1, 4, 60]);
});

test("battle pictures, speeds and circle sizes are read from a design", () => {
  const idle = grid(1, 1);
  const { front, hit, battle, ground } = design({ idle, "aura-front": grid(2, 1), hit: grid(1, 1), hit2: grid(1, 1), arrow: grid(3, 1), "enemy-hit": grid(2, 1), ground: grid(1, 1) },
    { speed: { hit: 50, hit2: 60, arrow: 70 }, ground: { hit2: 176, skill: 202 } });
  assert.deepEqual([front.dirs[0].length, hit.delay, hit.delays], [2, 50, [50, 60, 50]]);
  assert.deepEqual([battle.scale, battle.parts.arrow.delay, battle.parts.arrow.frames.length, battle.parts["enemy-hit"].frames.length], [1, 70, 3, 2]);
  assert.deepEqual(ground.sizes, { basic: [0, 176, 0], skill: 202 });
  assert.throws(() => design({ idle, arrow: grid(1, 8) }), /single row/);
  assert.throws(() => design({ idle, arrow: idle, "arrow-hit": idle }, { arrow: { scale: 2 } }), /same "scale"/);
  assert.throws(() => design({ idle, ground: idle }, { ground: { skill: -1 } }), /ground\.skill/);
});

test("five rows are mirrored around the feet, and trailing empty cells are ignored", () => {
  const { dirs } = design({ idle: [3, 5, [...Array(5)].flatMap((_, row) => row === 1 ? [[0, 1]] : [[0, row], [1, row]])] }).actions.idle;
  assert.deepEqual(dirs.map(dir => dir.length), [2, 1, 2, 2, 2, 2, 2, 1]);
  assert.deepEqual(dirs.map(dir => red(dir[0])), [0, 1, 2, 3, 4, 3, 2, 1].map(row => row * 16 + 1));
  assert.deepEqual([dot(dirs[1][0]), dot(dirs[7][0])], [-3, 2], "a pixel left of the feet lands as far to the right");
});

test("a design with a mistake says what to fix", () => {
  const idle = grid(1, 1);
  assert.throws(() => design({ walk: idle }), /idle\.png is required/);
  assert.throws(() => design({ idle: grid(1, 3) }), /1, 5 or 8 full rows/);
  assert.throws(() => design({ idle: [1, 8, [[0, 0]]] }), /row 2 is empty/);
  assert.throws(() => design({ idle }, { gender: "x" }), /"gender"/);
  assert.throws(() => design({ idle }, { scale: 3 }), /"scale"/);
  assert.throws(() => design({ idle }, { name: { fr: "Menthe" } }), /"name"/);
  assert.throws(() => design({ idle }, { feet: [4, 11] }), /"feet"/);
  assert.throws(() => design({ idle }, { speed: { idle: 5 } }), /speed\.idle/);
});

test("packing keeps the pixels and foot point, and stores equal frames once", () => {
  const { actions } = design({ idle: grid(2, 1) }, { scale: 2 }), cells = actions.idle.dirs.slice(0, 2).flat();
  const { png, frames } = pack(cells, 2);
  assert.deepEqual(frames[0], frames[2]);
  assert.notDeepEqual(frames[0], frames[1]);
  frames.forEach(([x, y, w, h, ox, oy], i) => {
    assert.ok([x, y, w, h, ox, oy].every(Number.isInteger));
    let found;
    for (let py = 0; py < h * 2; py++) for (let px = 0; px < w * 2; px++) {
      const at = ((y * 2 + py) * png.width + x * 2 + px) * 4;
      if (png.data[at + 3]) found = [png.data[at], px - ox * 2, py - oy * 2];
    }
    assert.deepEqual(found, [red(cells[i]), 1 - 4, 5 - 9]);
  });
});
