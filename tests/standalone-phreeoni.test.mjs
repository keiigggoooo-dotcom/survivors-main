import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { extensions } from "../ro-survivors-frontend-2026-12-02/extensions/index.js";
import {
  SOGRAT_STAGE, SOGRAT_SCRIPT, SOGRAT_MONSTERS, SOGRAT_WAVES, SOGRAT_TRAITS, SOGRAT_MOB_LEVELS, SOGRAT_WORLD_LAYOUT, SOGRAT_TEXT,
  PHREEONI, phreeoniPhase, quakeBoard, phreeoniMouth,
} from "../ro-survivors-frontend-2026-12-02/standalone-phreeoni.js";
import { ANT_NEST_SCRIPT } from "../ro-survivors-frontend-2026-12-02/standalone-ant-hell.js";
import { BOSSES, BOSS_MODES, defaultLoot, worldBossGear, worldBossBurrowItem, worldBossLastHitItem, worldBossPoints } from "../ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const read = path => readFileSync(new URL(path, assets)), json = path => JSON.parse(read(path));
const manifest = json("manifest.json"), folder = "maps/moc_fild17/";
const map = json(folder + "map.json"), provenance = json(folder + "import-provenance.json");
const main = readFileSync(new URL("../build/main-B5fPZH1M.js", assets), "utf8");
const data = readFileSync(new URL("../build/soul_linker-JI7_ZzFw.js", assets), "utf8");

test("both hunts feature Phreeoni on Sograt Desert", () => {
  assert.equal(BOSS_MODES.dungeon.boss, "phreeoni");
  assert.equal(BOSS_MODES.world.boss, "phreeoni");
  assert.equal(SOGRAT_STAGE, "sograt_desert");
  assert.doesNotMatch(main, /\{id:"sograt_desert"/, "not an expedition stage");
  assert.deepEqual(SOGRAT_WORLD_LAYOUT.bosses, [{ t: 0, id: "phreeoni" }]);
  assert.equal(SOGRAT_WORLD_LAYOUT.runLength, 900);
  // One bar is always 1000 points, so his HP has to be the queen's.
  // A bar twice as thick, and the same points for the same damage.
  assert.equal(SOGRAT_SCRIPT.bossHp.phreeoni, ANT_NEST_SCRIPT.bossHp.maya * 2);
  assert.equal(worldBossPoints(500, SOGRAT_SCRIPT.bossHp.phreeoni, BOSSES.phreeoni.bar), worldBossPoints(500, ANT_NEST_SCRIPT.bossHp.maya));
});

test("every shipped file of the desert is covered by the client import provenance", () => {
  const files = ["bgm/sograt_desert.mp3"];
  const collect = relative => {
    for (const entry of readdirSync(new URL(relative, assets), { withFileTypes: true })) {
      if (entry.isDirectory()) collect(relative + entry.name + "/");
      else if (entry.name !== "import-provenance.json") files.push(relative + entry.name);
    }
  };
  for (const directory of [folder, "sprites/sograt_desert/", "sounds/sograt_desert/"]) collect(directory);
  assert.deepEqual(provenance.missing, []);
  assert.deepEqual(provenance.outputs.map(output => output.file).sort(), files.sort());
  for (const { file, sha256 } of provenance.outputs) assert.equal(createHash("sha256").update(read(file)).digest("hex"), sha256, file);
});

test("the fight starts on open sand, with every resident drawn, named and typed", () => {
  const walk = read(folder + "walk.bin"), { w, h } = map.collision;
  assert.equal(walk.length, w * h);
  const minimap = ([x, y]) => [x, h - 1 - y];
  assert.deepEqual(minimap(SOGRAT_WORLD_LAYOUT.mvpAt), [98, 90]);
  assert.deepEqual(minimap(SOGRAT_WORLD_LAYOUT.start), [86, 90]);
  assert.deepEqual(SOGRAT_SCRIPT.start, SOGRAT_WORLD_LAYOUT.start);
  const [west, row] = SOGRAT_WORLD_LAYOUT.start;
  for (let x = west; x <= SOGRAT_WORLD_LAYOUT.mvpAt[0]; x++) assert.equal(walk[row * w + x], 1);
  for (const [x, y] of [SOGRAT_WORLD_LAYOUT.start, SOGRAT_WORLD_LAYOUT.mvpAt])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) assert.equal(walk[(y + dy) * w + x + dx], 1, `${x + dx},${y + dy}`);
  const registered = {};
  extensions.installMonsters(registered);
  for (const mob of SOGRAT_MONSTERS) {
    assert.deepEqual(registered[mob.id], mob);
    assert.ok(SOGRAT_TRAITS[mob.id] && manifest.sprites[mob.id] === `sprites/sograt_desert/${mob.id}.json`, mob.id);
    assert.ok(mob.boss || SOGRAT_MOB_LEVELS[mob.id], mob.id);
  }
  for (const wave of SOGRAT_WAVES) for (const id of wave.pool) assert.ok(registered[id], id);
  // The clips cut from his attack: mouth open for the swallow, tongue in a disc for the whirlwind.
  const { actions } = json(manifest.sprites.phreeoni);
  assert.ok(actions.inhale && actions.whirl);
  assert.ok(read("stages/sograt_desert.jpg").length);
});

test("phases, quake board and the walk out of every warning follow the design", () => {
  assert.deepEqual([100, 67, 66, 34, 33].map(hp => phreeoniPhase({ hp, maxHp: 100 })), [1, 1, 2, 2, 3]);
  const board = quakeBoard(0, 0);
  assert.deepEqual(board.map(wave => wave.length), [5, 4]);
  assert.equal(new Set(board.flat().map(spot => [spot.x ?? spot[0], spot.y ?? spot[1]].join())).size, 9);
  assert.deepEqual([PHREEONI.stone.warning, PHREEONI.stone.secs, PHREEONI.swallow.damage, PHREEONI.tongue.reach], [4, 6, 8, 550]);
  assert.deepEqual([PHREEONI.whirl.warning, PHREEONI.whirl.secs, PHREEONI.whirl.damage, PHREEONI.whirl.dizzy], [1, 6, 1.7, 2]);
  assert.ok(PHREEONI.swallow.pull < 1, "walking away always wins against the draught");
  // The fan holds his whole body, and the bonus follows it.
  const { back, half } = PHREEONI.swallow, radius = SOGRAT_MONSTERS.find(({ id }) => id === "phreeoni").radius;
  assert.ok(back * Math.sin(half) >= radius);
  const mouth = (x, y) => phreeoniMouth({ player: { x, y } }, { x: 0, y: 0, swallow: { angle: 0, done: false } });
  assert.deepEqual([mouth(200, 0), mouth(0, 70), mouth(-70, 0), mouth(-150, 0), mouth(0, 150)], [1.5, 1.5, 1.5, 1, 1]);
});

test("his prizes: five pieces with two stars each at 4:3:3:3:2, and a card no kill can drop", () => {
  const boss = BOSSES.phreeoni, loot = defaultLoot("dungeon");
  assert.deepEqual([0, 3.9, 4, 6.9, 7, 9.9, 10, 12.9, 13, 14.9].map(roll => worldBossGear(loot, () => roll / 15)), [2288, 2288, 2248, 2248, 2615, 2615, 2604, 2604, 1219, 1219]);
  assert.equal(worldBossBurrowItem(loot, () => .1), null);
  const last = Array.from({ length: 1000 }, (_, i) => worldBossLastHitItem(boss, loot, () => i / 1000));
  assert.deepEqual([4121, 2288, 2248, 2615, 2604, 1219].map(id => last.filter(v => v === id).length), [100, 180, 180, 180, 180, 180]);
  for (const { id } of boss.gear) assert.match(data, new RegExp(`[{,]${id}:\\["\\w+","\\w+"\\]`), `${id} has two stars`);
  for (const { id } of boss.gear) assert.ok(read(manifest.items[id].icon).length && new RegExp(`\\b(ae|te)\\(${id},`).test(data), String(id));
  assert.ok(read(manifest.cards[boss.card].image).length && read(manifest.items[boss.egg].icon).length);
  // Registered after the monster loot index is built, like Maya's.
  assert.match(data, /de\(4121, "phreeoni", "weapon", 4, \[X\(\.1\), v1\(5\)\]\);/);
  assert.ok(data.indexOf('de(4121, "phreeoni"') > data.indexOf('de(4146, "maya"'));
  const pet = json(manifest.sprites.phreeoni_pet);
  assert.deepEqual(Object.keys(pet.actions).sort(), ["idle", "walk"]);
});

test("the desert's text exists in every game language", () => {
  const keys = Object.keys(SOGRAT_TEXT.en);
  // The clock tower's own message reads 暫停 (time stops there); his says what happened.
  const key = "¡Petrificado! ({secs} s)";
  for (const lang of ["zh-TW", "en", "pt-BR", "ja"]) assert.match(extensions.translate(lang, key), /{secs}/);
  assert.equal(extensions.translate("zh-TW", key).replace("{secs}", 2.5), "石化（2.5 秒）");
  assert.ok(main.includes('stoneCurseHit(game, "¡Petrificado! ({secs} s)", secs)'));
  for (const lang of ["zh-TW", "en", "pt-BR", "ja"]) for (const key of keys) assert.ok(SOGRAT_TEXT[lang][key], `${lang}: ${key}`);
  for (const mob of SOGRAT_MONSTERS) for (const lang of ["zh-TW", "ja"]) assert.equal(extensions.translate(lang, mob.name), SOGRAT_TEXT[lang][mob.name]);
});

test("the prizes have clean icons and names in every language", () => {
  // Client bitmaps mark the empty area with pure magenta: it has to be transparent.
  const png = read(manifest.items[BOSSES.phreeoni.egg].icon), chunks = [];
  assert.equal(png[24], 8); assert.equal(png[25], 6, "8-bit RGBA");
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") chunks.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  const raw = inflateSync(Buffer.concat(chunks));
  // The first pixel has no neighbours, so every PNG filter leaves it as it is.
  assert.equal(raw[4], 0, "the corner of the icon is transparent");
  for (const [key, ...names] of [["Phreeoni Egg", "皮里恩寵物蛋", "Ovo de Phreeoni", "フリオニの卵"], ["Phreeoni Card", "皮里恩卡片", "Carta Phreeoni", "フリオニカード"]]) {
    for (const name of names) assert.ok(data.includes(`"${name}"`), `${key}: ${name}`);
  }
});
