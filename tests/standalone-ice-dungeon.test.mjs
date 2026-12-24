import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  ICE_ID, ICE_NAME, ICE_HINT, ICE_STAGE as stage, ICE_MONSTERS as monsters, ICE_GEAR as gear, ICE_TRAITS as traits,
  SNOWFLAKE, snowflakes, snowflakeBranches, linkIceDrops, registerIceCards, iceText,
} from "../ro-survivors-frontend-2026-12-02/standalone-ice-dungeon.js";
import { TURTLE_GEAR, TURTLE_MONSTERS, TURTLE_STAGE } from "../ro-survivors-frontend-2026-12-02/standalone-turtle-island.js";
import { SPHINX_GEAR } from "../ro-survivors-frontend-2026-12-02/standalone-sphinx.js";
import { KNIGHTS_GEAR, PRISON_GEAR } from "../ro-survivors-frontend-2026-12-02/standalone-glast-heim.js";
import { ABYSS_GEAR } from "../ro-survivors-frontend-2026-12-02/standalone-abyss-lake.js";
import { usesSweptMovement } from "../ro-survivors-frontend-2026-12-02/standalone-pyramid.js";
import { PARTY_STAGES } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";
import { WAR_CARDS } from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-catalog.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const read = name => readFileSync(new URL(name, assets));
const json = name => JSON.parse(read(name));
const manifest = json("manifest.json");
const folder = "maps/ice_dun03/";
const map = json(manifest.maps[stage.map]);
const provenance = json(folder + "import-provenance.json");
const languages = ["en", "zh-TW", "pt-BR", "ja"];

test("the Ice Dungeon loads its map, preview, sounds and complete directional animations", () => {
  assert.equal(map.source, "ice_dun03");
  assert.equal(map.name, ICE_ID);
  assert.ok(read("stages/" + ICE_ID + ".jpg").length);
  assert.equal(manifest.bgm[stage.bgm], "bgm/ice_dun03.mp3");
  assert.deepEqual(provenance.bgm, { track: "96.mp3", source: "data/mp3nametable.txt → ice_dun03.rsw" });
  assert.match(provenance.notes, /five pits are filled/, "the changed terrain is on record");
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

test("the field is small, open and connected, inside the camera margin", () => {
  const { w, h, file } = map.collision, mask = read(folder + file);
  assert.deepEqual([w, h, mask.length], [132, 132, w * h]);
  assert.deepEqual(stage.start, map.start);
  assert.ok(usesSweptMovement({ script: stage }));
  const cell = ([x, y]) => y * w + x, visited = new Set([cell(stage.start)]);
  let [left, top, right, bottom] = [w, h, 0, 0];
  for (const i of visited) {
    assert.equal(mask[i], 1);
    const x = i % w, y = Math.floor(i / w);
    assert.ok(x >= 14 && x < w - 14 && y >= 14 && y < h - 14, `cell ${x},${y}`);
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
    for (const n of [i - w, i + w, i - 1, i + 1]) if (mask[n]) visited.add(n);
  }
  const floor = mask.reduce((n, bit) => n + bit, 0), turtle = json("maps/tur_dun01/map.json").collision;
  assert.equal(visited.size, floor);
  // Half of Turtle Island and a third of the native floor.
  assert.ok(floor < read("maps/tur_dun01/" + turtle.file).reduce((n, bit) => n + bit, 0) * .55, String(floor));
  assert.ok(floor < provenance.map.reshaped.nativeWalkableCells * .35);
  assert.ok(right - left > 88 && bottom - top > 88, "one hall, not corridors");
  // Rocks and crystals take less than 3% of the floor, and the five pits are gone.
  assert.ok(provenance.map.reshaped.blockedCells < floor * .03);
  for (const spot of [[66, 66], [66, 30], [66, 102], [30, 66], [102, 66]]) {
    assert.ok([-3, 0, 3].some(dx => visited.has(cell([spot[0] + dx, spot[1]]))), String(spot));
  }
  const altitude = new Float32Array(read(folder + map.altitude.file).buffer.slice(0));
  assert.equal(altitude.length, w * h * 4);
  for (const i of visited) for (let corner = 0; corner < 4; corner++) assert.equal(Math.abs(altitude[i * 4 + corner]), 0);
});

test("levels 90-95, one step above Turtle Island, with names and gear for every encounter", () => {
  assert.equal(iceText("zh-TW", ICE_NAME), "冰之洞窟");
  assert.ok(PARTY_STAGES.includes(ICE_ID));
  const [mine, theirs] = [stage.mobCurve, TURTLE_STAGE.mobCurve], step = (value, target) => assert.ok(Math.abs(value - target) < .015, value);
  step(mine.mult / theirs.mult, 1.16);
  step(mine.mult * mine.hpMult / (theirs.mult * theirs.hpMult), 1.25);
  const [mvp, general] = [monsters, TURTLE_MONSTERS].map(list => list.find(m => m.boss === "mvp"));
  step(mvp.hp / general.hp, 1.25);
  step(mvp.damage / general.damage, 1.14);
  assert.ok(stage.mobExp > TURTLE_STAGE.mobExp);
  assert.deepEqual(monsters.map(m => m.level), [90, 92, 94, 94, 94, 94, 95]);
  assert.deepEqual(stage.bosses, [{ t: 180, id: "cave_titan" }, { t: 360, id: "gazeti" }, { t: 540, id: "ktullanux" }]);
  assert.deepEqual(stage.bosses.map(b => b.id), monsters.filter(m => m.boss).map(m => m.id));
  assert.equal(stage.bosses.at(-1).t + stage.mvpTime, stage.runLength);
  assert.deepEqual(new Set(stage.waves.flatMap(w => w.pool)), new Set(monsters.filter(m => !m.boss).map(m => m.id)));
  let end = 0;
  for (const wave of stage.waves) { assert.equal(wave.from, end); end = wave.to; }
  assert.equal(end, stage.runLength);
  // zh-TW names follow the Taiwan client's card names (idnum2itemdisplaynametable.txt).
  assert.deepEqual(Object.fromEntries(monsters.map(m => [m.id, iceText("zh-TW", m.name)])), {
    siroma: "小雪獸", cave_snowier: "雪獸", cave_gazeti: "蓋俄斯提", cave_titan: "冰巨人", sasquatch: "雪熊", gazeti: "蓋俄斯提", ktullanux: "水晶龍",
  });
  const elsewhere = new Set([KNIGHTS_GEAR, PRISON_GEAR, ABYSS_GEAR, SPHINX_GEAR, TURTLE_GEAR].flatMap(table => Object.values(table).flat().map(d => d.id)));
  for (const { id, name, boss } of monsters) {
    for (const lang of languages) assert.ok(iceText(lang, name) && iceText(lang, ICE_HINT), lang + name);
    assert.equal(traits[id].length, 3, id);
    for (const drop of gear[id]) {
      assert.ok(manifest.items[drop.id] && drop.rate > 0, id);
      assert.ok(!elsewhere.has(drop.id), `${drop.id} already drops in another expedition after the Biolab`);
    }
    if (boss) assert.ok(gear[id].reduce((sum, drop) => sum + drop.rate, 0) <= 700, id);
  }
});

test("the second snowflake covers the gaps of the first, and both leave room to stand", () => {
  const { arms, reach, width, branch, branchAt, branchWidth } = SNOWFLAKE;
  const parts = center => center.flatMap(ang => {
    const arm = { x: 0, y: 0, ang, len: reach };
    return [{ ...arm, w: width }, ...snowflakeBranches(arm).map(part => ({ ...part, len: part.reach }))];
  });
  // Distance from a point to a lane, less its half width and the hero's own radius.
  const clear = (list, x, y) => Math.min(...list.map(part => {
    const dx = x - part.x, dy = y - part.y, along = Math.max(0, Math.min(part.len, dx * Math.cos(part.ang) + dy * Math.sin(part.ang)));
    return Math.hypot(dx - along * Math.cos(part.ang), dy - along * Math.sin(part.ang)) - part.w / 2 - 14;
  }));
  const [first, second] = snowflakes(0), step = Math.PI * 2 / arms;
  assert.deepEqual([first.length, second.length], [arms, arms]);
  assert.ok(Math.abs(second[0] - first[0] - step / 2) < 1e-9);
  for (const r of [190, 230]) {
    const gap = [r * Math.cos(step / 2), r * Math.sin(step / 2)];
    assert.ok(clear(parts(first), ...gap) > 20, "a gap to stand in at " + r);
    assert.ok(clear(parts(second), ...gap) < 0, "which the second flake closes");
    assert.ok(clear(parts(second), r, 0) > 20, "while the first arm's place opens");
  }
  assert.equal(SNOWFLAKE.interval * 1000, SNOWFLAKE.warning, "one flake is marked at a time");
  // A hero of ordinary speed crosses from one gap to the next between the bursts.
  assert.ok(2 * 190 * Math.sin(step / 4) / SNOWFLAKE.interval < 150);
  assert.equal(snowflakeBranches({ x: 0, y: 0, ang: 0, len: reach * branchAt - 1 }).length, 0, "no branches beyond a cliff");
  assert.ok(branch > branchWidth);
});

test("borrowed sheets keep their cards, and the four new cards match the agreed effects", () => {
  assert.deepEqual(monsters.filter(m => m.sprite).map(m => [m.id, m.sprite]),
    [["cave_snowier", "snowier"], ["cave_gazeti", "gazeti"], ["cave_titan", "ice_titan"]]);
  const drops = {};
  linkIceDrops(drops);
  assert.deepEqual(drops, { cave_snowier: 4415, cave_titan: 4417, cave_gazeti: 4418 });
  const cards = {}, plain = key => amount => key + ":" + amount;
  registerIceCards((id, monster, slot, bonuses) => { cards[id] = [monster, slot, ...bonuses]; },
    Object.fromEntries(["int", "dex", "vit", "haste", "hp"].map(key => [key, plain(key)])));
  assert.deepEqual(cards, {
    4216: ["sasquatch", "armor", "vit:2", "hp:60"],
    4416: ["siroma", "accessory", "int:3"],
    4418: ["gazeti", "accessory", "dex:2", "haste:0.03"],
    4419: ["ktullanux", "armor", "int:4", "haste:0.06"],
  });
  const sql = readFileSync(new URL("../server/game-security.sql", import.meta.url), "utf8");
  const [known, rare] = ["cards", "rare_cards"].map(name =>
    JSON.parse(`[${sql.match(new RegExp(`  ${name} constant integer\\[\\] := '\\{([\\d,]+)\\}'`))[1]}]`));
  for (const [id, [monster, slot]] of Object.entries(cards)) {
    assert.equal(manifest.cards[id].name.toLowerCase(), monster + " card");
    assert.ok(read(manifest.cards[id].image).length);
    assert.ok(known.includes(+id) && rare.includes(+id), "the save guard knows card " + id);
    assert.equal(WAR_CARDS[id].slot, slot, "the guild war knows card " + id);
  }
});
