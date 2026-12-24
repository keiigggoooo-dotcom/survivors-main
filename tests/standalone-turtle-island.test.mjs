import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  TURTLE_ID, TURTLE_NAME, TURTLE_HINT, TURTLE_STAGE as stage, TURTLE_MONSTERS as monsters, TURTLE_GEAR as gear,
  TURTLE_TRAITS as traits, SHELL_SPIN, shellSpinPath, BACK_SLIDE, backSlide, WEAPON_BREAK, linkTurtleDrops, registerTurtleCards, turtleText,
} from "../ro-survivors-frontend-2026-12-02/standalone-turtle-island.js";
import { SPHINX_GEAR, SPHINX_MONSTERS, SPHINX_STAGE } from "../ro-survivors-frontend-2026-12-02/standalone-sphinx.js";
import { KNIGHTS_GEAR, PRISON_GEAR } from "../ro-survivors-frontend-2026-12-02/standalone-glast-heim.js";
import { ABYSS_GEAR } from "../ro-survivors-frontend-2026-12-02/standalone-abyss-lake.js";
import { usesSweptMovement } from "../ro-survivors-frontend-2026-12-02/standalone-pyramid.js";
import { PARTY_STAGES } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";
import { WAR_CARDS } from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-catalog.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const read = name => readFileSync(new URL(name, assets));
const json = name => JSON.parse(read(name));
const manifest = json("manifest.json");
const folder = "maps/tur_dun01/";
const map = json(manifest.maps[stage.map]);
const provenance = json(folder + "import-provenance.json");
const languages = ["en", "zh-TW", "pt-BR", "ja"];

test("Turtle Island loads its map, preview, sounds and complete directional animations", () => {
  assert.equal(map.source, "tur_dun01");
  assert.equal(map.name, TURTLE_ID);
  assert.ok(read("stages/" + TURTLE_ID + ".jpg").length);
  assert.equal(manifest.bgm[stage.bgm], "bgm/tur_dun01.mp3");
  assert.deepEqual(provenance.bgm, { track: "65.mp3", source: "data/mp3nametable.txt → tur_dun01.rsw" });
  const models = json(folder + map.models).models.map(model => model.file);
  for (const name of ["거북_등대.rsm", "거북_던젼입구.rsm", "이지루드-배.rsm"]) {
    assert.ok(models.some(file => file.endsWith(name)), "the lighthouse, the cave and the ship stay: " + name);
  }
  // Palm leaves stay at the edge of the island, never over the floor.
  assert.deepEqual(provenance.map.treetopsOverFloor, { "거북_나무잎.rsm": 140 });
  assert.ok(models.some(file => file.endsWith("거북_나무잎.rsm")));
  for (const { file, sha256 } of [...provenance.outputs, ...provenance.sharedOutputs]) {
    assert.equal(createHash("sha256").update(read(file)).digest("hex"), sha256, file);
  }
  for (const { id, sprite = id } of monsters) {
    const { actions, frames } = json(manifest.sprites[sprite]);
    for (const key of ["idle", "walk", "attack", "hurt", "die"]) {
      const action = actions[key];
      assert.equal(action.dirs.length, 8, id);
      for (const dir of action.dirs) assert.ok(dir.length && dir.every(i => frames[i]), id);
      for (const sound of Object.values(action.sounds)) assert.ok(read(manifest.sounds[sound]).length, id);
    }
  }
});

test("the whole island is one connected area inside the camera margin, from the pier to the cave", () => {
  const { w, h, file } = map.collision, mask = read(folder + file);
  assert.deepEqual([w, h, mask.length], [300, 300, w * h]);
  assert.deepEqual(stage.start, map.start);
  assert.ok(usesSweptMovement({ script: stage }));
  const cell = ([x, y]) => y * w + x, visited = new Set([cell(stage.start)]);
  for (const i of visited) {
    assert.equal(mask[i], 1);
    const x = i % w, y = Math.floor(i / w);
    assert.ok(x >= 14 && x < w - 14 && y >= 14 && y < h - 14, `cell ${x},${y}`);
    for (const n of [i - w, i + w, i - 1, i + 1]) if (mask[n]) visited.add(n);
  }
  assert.equal(visited.size, mask.reduce((n, bit) => n + bit, 0));
  // The cave, the four fins, and the roots over both lakes.
  for (const spot of [[150, 58], [92, 112], [224, 110], [92, 240], [212, 230], [176, 124], [122, 184]]) {
    assert.ok(visited.has(cell(spot)), String(spot));
  }
  // The island is too large to walk back for a boss that waits in one place.
  assert.equal(stage.mvpAt, undefined);
});

test("the sea and the lakes keep the native water plane and its 32 frames", () => {
  const { water } = json(folder + map.models);
  assert.deepEqual(water, { level: -65, type: 2, waveHeight: 0, waveSpeed: 3, wavePitch: 50, animSpeed: 4, frames: 32 });
  for (let i = 0; i < water.frames; i++) assert.equal(read(`${folder}water/w${i}.jpg`).readUInt16BE(0), 0xffd8);
});

test("levels 84-90, one step above the Sphinx, with names and gear for every encounter", () => {
  assert.equal(turtleText("zh-TW", TURTLE_NAME), "烏龜島");
  assert.ok(PARTY_STAGES.includes(TURTLE_ID));
  const [mine, theirs] = [stage.mobCurve, SPHINX_STAGE.mobCurve], step = (value, target) => assert.ok(Math.abs(value - target) < .015, value);
  step(mine.mult / theirs.mult, 1.16);
  step(mine.mult * mine.hpMult / (theirs.mult * theirs.hpMult), 1.25);
  const [mvp, pharaoh] = [monsters, SPHINX_MONSTERS].map(list => list.find(m => m.boss === "mvp"));
  step(mvp.hp / pharaoh.hp, 1.25);
  step(mvp.damage / pharaoh.damage, 1.14);
  assert.ok(stage.mobExp > SPHINX_STAGE.mobExp);
  assert.deepEqual(monsters.map(m => m.level), [84, 84, 85, 85, 86, 87, 88, 89, 90]);
  assert.deepEqual(stage.bosses, [{ t: 180, id: "freezer" }, { t: 360, id: "assulter" }, { t: 540, id: "turtle_general" }]);
  assert.deepEqual(stage.bosses.map(b => b.id), monsters.filter(m => m.boss).map(m => m.id));
  assert.equal(stage.bosses.at(-1).t + stage.mvpTime, stage.runLength);
  assert.deepEqual(new Set(stage.waves.flatMap(w => w.pool)), new Set(monsters.filter(m => !m.boss).map(m => m.id)));
  let end = 0;
  for (const wave of stage.waves) { assert.equal(wave.from, end); end = wave.to; }
  assert.equal(end, stage.runLength);
  // zh-TW names follow the Taiwan client's card names (idnum2itemdisplaynametable.txt).
  assert.deepEqual(Object.fromEntries(monsters.map(m => [m.id, turtleText("zh-TW", m.name)])), {
    island_rabbit: "彈簧兔", island_dragon_tail: "刺尾蜻蜓", pest: "單眼蟲", permeter: "果樹龜", solider: "岩石龜", heater: "火焰龜",
    freezer: "水靈龜", assulter: "風靈龜", turtle_general: "烏龜將軍",
  });
  const elsewhere = new Set([KNIGHTS_GEAR, PRISON_GEAR, ABYSS_GEAR, SPHINX_GEAR].flatMap(table => Object.values(table).flat().map(d => d.id)));
  for (const { id, name, boss } of monsters) {
    for (const lang of languages) assert.ok(turtleText(lang, name) && turtleText(lang, TURTLE_HINT), lang + name);
    assert.equal(traits[id].length, 3, id);
    for (const drop of gear[id]) {
      assert.ok(manifest.items[drop.id] && drop.rate > 0, id);
      // The game has a single pistol with stats, so it repeats the prison's.
      assert.ok(drop.id === 13104 || !elsewhere.has(drop.id), `${drop.id} already drops in another tier 4 expedition`);
    }
    if (boss) assert.ok(gear[id].reduce((sum, drop) => sum + drop.rate, 0) <= 700, id);
  }
  // One-handed axe, one-handed spear, pistol and lower headgear: a regular monster and a boss each.
  for (const item of [1302, 1408, 13104, 2262]) {
    const from = monsters.filter(m => gear[m.id].some(drop => drop.id === item));
    assert.deepEqual([from.filter(m => m.boss).length, from.filter(m => !m.boss).length], [1, 1], String(item));
  }
});

test("the shell spin runs a closed triangle, and stays inside the walls", () => {
  const { reach, width, legs, minimum } = SHELL_SPIN, origin = { x: 500, y: 700 };
  for (const side of [-1, 1]) {
    const path = shellSpinPath(origin, .4, side, (_x, _y, _ang, want) => want);
    assert.equal(path.length, legs);
    assert.equal(path[0].ang, .4, "the first charge points at the hero");
    const last = path.at(-1);
    assert.ok(Math.hypot(last.x + Math.cos(last.ang) * last.len - origin.x, last.y + Math.sin(last.ang) * last.len - origin.y) < 1e-6);
    // A hero fits in the middle: every charge passes far enough from the centre.
    const [cx, cy] = ["x", "y"].map(key => path.reduce((sum, part) => sum + part[key], 0) / legs);
    for (const { x, y, ang } of path) {
      const away = Math.abs(-(cx - x) * Math.sin(ang) + (cy - y) * Math.cos(ang));
      assert.ok(away > width / 2 + 30, `${away}`);
    }
  }
  // A wall at x = 560: the first charge stops there and no later one crosses it.
  const wall = (x, _y, ang, want) => Math.cos(ang) > 1e-9 ? Math.max(0, Math.min(want, (560 - x) / Math.cos(ang))) : want;
  const path = shellSpinPath(origin, 0, 1, wall);
  assert.equal(path[0].len, 60);
  for (const { x, ang, len } of path) assert.ok(x + Math.cos(ang) * len <= 560 + 1e-6);
  assert.ok(path.slice(1).every(part => part.len >= minimum));
  assert.equal(reach > minimum, true);
});

test("Back Slide goes straight back, and slants off when a wall is close behind", () => {
  const { reach, minimum } = BACK_SLIDE;
  assert.deepEqual(backSlide(1, () => reach, minimum), [1, reach]);
  const [turned, length] = backSlide(1, angle => Math.abs(angle - 1) < .1 ? 40 : reach, minimum);
  assert.deepEqual([+Math.abs(turned - 1).toFixed(2), length], [.6, reach]);
  // Cornered: the longest way out.
  assert.deepEqual(backSlide(0, angle => angle === 1.2 ? 90 : 20, minimum), [1.2, 90]);
});

test("the Spring Rabbit and the Dragon Tail borrow their sheets and drop their original cards", () => {
  assert.deepEqual(monsters.filter(m => m.sprite).map(m => [m.id, m.sprite, m.boss]),
    [["island_rabbit", "spring_rabbit", undefined], ["island_dragon_tail", "dragon_tail", undefined]]);
  for (const wave of stage.waves) for (const id of ["island_rabbit", "island_dragon_tail"]) assert.ok(wave.pool.includes(id));
  const drops = {};
  linkTurtleDrops(drops);
  assert.deepEqual(drops, { island_rabbit: 4227, island_dragon_tail: 4178 });
  assert.ok(WAR_CARDS[4227]);
  assert.deepEqual(WAR_CARDS[4178].stats, { speedMult: .04, agi: 2 });
});

test("the Assulter is a Demi-Human, and Weapon Break names its real numbers", () => {
  assert.deepEqual(traits.assulter, ["demihuman", "wind", "medium"]);
  const notice = "¡Arma rota! Infliges un 30% menos de daño durante 6 s";
  for (const text of [notice, ...languages.map(lang => turtleText(lang, notice))]) {
    assert.ok(text.includes(WEAPON_BREAK.damage * 100 + "%") && text.includes(String(WEAPON_BREAK.seconds)), text);
  }
});

test("the seven cards use their client IDs and match the agreed effects", () => {
  const cards = {}, plain = key => amount => key + ":" + amount;
  registerTurtleCards((id, monster, slot, bonuses) => { cards[id] = [monster, slot, ...bonuses]; }, Object.fromEntries(
    ["str", "int", "vit", "physicalDamage", "crit", "hp", "armor"].map(key => [key, plain(key)])));
  assert.deepEqual(cards, {
    4220: ["solider", "armor", "armor:3", "vit:1"],
    4246: ["assulter", "weapon", "str:2", "crit:0.06"],
    4305: ["turtle_general", "weapon", "physicalDamage:0.12"],
    4311: ["permeter", "headgear", "armor:2"],
    4315: ["pest", "armor", "int:2", "hp:40"],
    4319: ["freezer", "shoes", "hp:100"],
    4331: ["heater", "accessory", "crit:0.04"],
  });
  const sql = readFileSync(new URL("../server/game-security.sql", import.meta.url), "utf8");
  const [known, rare] = ["cards", "rare_cards"].map(name =>
    JSON.parse(`[${sql.match(new RegExp(`  ${name} constant integer\\[\\] := '\\{([\\d,]+)\\}'`))[1]}]`));
  for (const [id, [monster, slot]] of Object.entries(cards)) {
    assert.equal(manifest.cards[id].name.toLowerCase(), monster.replace("_", " ") + " card");
    assert.ok(read(manifest.cards[id].image).length);
    assert.ok(known.includes(+id) && rare.includes(+id), "the save guard knows card " + id);
    assert.equal(WAR_CARDS[id].slot, slot, "the guild war knows card " + id);
  }
});

test("Water Ball uses the client's own spheres, trail and sound", () => {
  const report = JSON.parse(read("sprites/fx_waterball-sources.json"));
  assert.deepEqual(report.sources.map(entry => entry.file.split("/").pop()),
    ["water_out_a.bmp", "water_out_b.bmp", "water_out_c.bmp", "waterball.spr", "waterball.act", "wizard_waterball_chulung.wav"]);
  const sheet = JSON.parse(read(manifest.sprites.fx_waterball));
  assert.deepEqual(report.outputs.map(entry => entry.file),
    ["sprites/" + sheet.image, manifest.sprites.fx_waterball, manifest.sounds.wizard_waterball]);
  for (const { file, sha256 } of report.outputs) assert.equal(createHash("sha256").update(read(file)).digest("hex"), sha256);
  assert.deepEqual([sheet.actions.a0.dirs, sheet.actions.a1.dirs], [[[0, 1, 2]], [[3, 3, 4, 4, 5, 5]]]);
  // Every stage that can meet the General loads the art with it.
  assert.deepEqual(monsters.find(m => m.id === "turtle_general").preload, ["fx_waterball"]);
});
