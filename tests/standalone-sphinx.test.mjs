import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  SPHINX_ID, SPHINX_NAME, SPHINX_HINT, SPHINX_STAGE as stage, SPHINX_MONSTERS as monsters, SPHINX_GEAR as gear,
  SPHINX_TRAITS as traits, SUN_RAYS, sunRayVolleys, registerSphinxCards,
  sphinxCardDamage, sphinxText,
} from "../ro-survivors-frontend-2026-12-02/standalone-sphinx.js";
import { KNIGHTS_GEAR, PRISON_GEAR, PRISON_MONSTERS, PRISON_STAGE } from "../ro-survivors-frontend-2026-12-02/standalone-glast-heim.js";
import { ABYSS_GEAR } from "../ro-survivors-frontend-2026-12-02/standalone-abyss-lake.js";
import { usesSweptMovement } from "../ro-survivors-frontend-2026-12-02/standalone-pyramid.js";
import { PARTY_STAGES } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";
import { scoreStatChanges } from "../ro-survivors-frontend-2026-12-02/standalone-gear-score.js";
import { duelDamage } from "../ro-survivors-frontend-2026-12-02/standalone-duel-protocol.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const read = name => readFileSync(new URL(name, assets));
const json = name => JSON.parse(read(name));
const manifest = json("manifest.json");
const folder = "maps/in_sphinx5/";
const map = json(manifest.maps[stage.map]);
const provenance = json(folder + "import-provenance.json");

test("the Pharaoh's chamber loads its map, preview, sounds and complete directional animations", () => {
  assert.equal(map.source, "in_sphinx5");
  assert.equal(map.name, SPHINX_ID);
  assert.ok(read("stages/" + SPHINX_ID + ".jpg").length);
  assert.equal(manifest.bgm[stage.bgm], provenance.bgm.source);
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

test("the gallery, the inner hall and the throne are one connected area inside the camera margin", () => {
  const { w, h, file } = map.collision, mask = read(folder + file);
  assert.equal(mask.length, w * h);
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
  assert.ok(visited.has(cell(stage.mvpAt)));
});

test("levels 76-84, one step above the Underprison, with names and gear for every encounter", () => {
  assert.equal(sphinxText("zh-TW", SPHINX_NAME), "人面獅身像 地下 5 樓");
  assert.ok(PARTY_STAGES.includes(SPHINX_ID));
  // Against the Underprison: monsters 29% more damage and 37% more HP, the MVP 39% more HP and 26% more damage.
  const [mine, theirs] = [stage.mobCurve, PRISON_STAGE.mobCurve], step = (value, target) => assert.ok(Math.abs(value - target) < .015, value);
  step(mine.mult / theirs.mult, 1.29);
  step(mine.mult * mine.hpMult / (theirs.mult * theirs.hpMult), 1.37);
  const [mvp, witch] = [monsters, PRISON_MONSTERS].map(list => list.find(m => m.boss === "mvp"));
  step(mvp.hp / witch.hp, 1.39);
  step(mvp.damage / witch.damage, 1.26);
  assert.ok(stage.mobExp > PRISON_STAGE.mobExp);
  const levels = monsters.map(m => m.level);
  assert.deepEqual([Math.min(...levels), Math.max(...levels)], [76, 84]);
  assert.deepEqual(stage.bosses, [
    { t: 180, id: "minorous" }, { t: 360, id: "anubis" }, { t: 540, id: "pharaoh" },
  ]);
  assert.deepEqual(stage.bosses.map(b => b.id), monsters.filter(m => m.boss).map(m => m.id));
  assert.equal(monsters.at(-1).boss, "mvp");
  assert.equal(stage.bosses.at(-1).t + stage.mvpTime, stage.runLength);
  assert.deepEqual(new Set(stage.waves.flatMap(w => w.pool)), new Set(monsters.filter(m => !m.boss).map(m => m.id)));
  let end = 0;
  for (const wave of stage.waves) { assert.equal(wave.from, end); end = wave.to; }
  assert.equal(end, stage.runLength);
  // zh-TW names follow the Taiwan client's card names (idnum2itemdisplaynametable.txt).
  assert.deepEqual(Object.fromEntries(monsters.map(m => [m.id, sphinxText("zh-TW", m.name)])), {
    zerom: "傑洛米", requiem: "諾可伊", pasana: "帕莎納", marduk: "馬爾杜克",
    minorous: "米洛斯", anubis: "安畢斯", pharaoh: "法老王",
  });
  const elsewhere = new Set([KNIGHTS_GEAR, PRISON_GEAR, ABYSS_GEAR].flatMap(table => Object.values(table).flat().map(d => d.id)));
  for (const { id, name, boss } of monsters) {
    for (const lang of ["en", "zh-TW", "pt-BR", "ja"]) assert.ok(sphinxText(lang, name) && sphinxText(lang, SPHINX_HINT), lang + name);
    assert.equal(traits[id].length, 3, id);
    for (const drop of gear[id]) {
      assert.ok(manifest.items[drop.id] && drop.rate > 0, id);
      assert.ok(!elsewhere.has(drop.id), `${drop.id} already drops in Glast Heim or the Abyss Lake`);
    }
    if (boss) assert.ok(gear[id].reduce((sum, drop) => sum + drop.rate, 0) <= 700, id);
  }
  // Ninja gear: the Huuma Shuriken has a second source here, the stronger one stays in the Biolab.
  assert.deepEqual(monsters.filter(m => gear[m.id].some(drop => drop.id === 13301)).map(m => m.id), ["pasana"]);
  assert.ok(!Object.values(gear).flat().some(drop => drop.id === 13303));
  // The Crescent Scythe belongs to Anubis, the Pharaoh drops a book instead.
  const droppers = item => monsters.filter(m => gear[m.id].some(drop => drop.id === item)).map(m => m.id);
  assert.deepEqual([droppers(1466), droppers(1558)], [["anubis"], ["pharaoh"]]);
});

test("the second volley of sun rays shines through the middle of the first one's gaps", () => {
  const [first, second] = sunRayVolleys(.4);
  assert.equal(first[0], .4, "the first ray points at the hero");
  const gap = Math.PI / SUN_RAYS.count;
  for (const angle of second) assert.ok(Math.abs(Math.min(...first.map(a => Math.abs(a - angle))) - gap) < 1e-9);
  // At 150 units the gap between two rays still fits a hero.
  assert.ok(150 * Math.sin(gap) > SUN_RAYS.width / 2 + 16);
});

test("the seven cards use their client IDs and match the agreed effects", () => {
  const cards = {};
  registerSphinxCards((id, monster, slot, bonuses) => { cards[id] = [monster, slot, ...bonuses]; }, {
    str: amount => ["str", amount], dex: amount => ["dex", amount], vit: amount => ["vit", amount],
    haste: amount => ["haste", amount],
    armor: amount => ["armor", amount], damageReduction: amount => ["damageReduction", amount],
    extra: (key, describe) => amount => [key, amount, describe(amount)], text: (...languages) => languages,
  });
  const effects = Object.fromEntries(Object.entries(cards).map(([id, [monster, slot, ...bonuses]]) =>
    [id, [monster, slot, ...bonuses.map(([key, amount]) => key + ":" + amount)]]));
  assert.deepEqual(effects, {
    4064: ["zerom", "accessory", "dex:3"],
    4099: ["pasana", "armor", "armor:1", "fireResist:0.2"],
    4104: ["requiem", "weapon", "physicalDamage:0.06"],
    4112: ["marduk", "headgear", "vit:1", "damageReduction:0.03"],
    4126: ["minorous", "weapon", "str:1", "physicalLargeDamage:0.15"],
    4138: ["anubis", "shield", "physicalResist:0.1"],
    4148: ["pharaoh", "headgear", "dex:3", "haste:0.06"],
  });
  const sql = readFileSync(new URL("../server/game-security.sql", import.meta.url), "utf8");
  const [known, rare] = ["cards", "rare_cards"].map(name =>
    JSON.parse(`[${sql.match(new RegExp(`  ${name} constant integer\\[\\] := '\\{([\\d,]+)\\}'`))[1]}]`));
  for (const id of Object.keys(cards)) {
    assert.equal(manifest.cards[id].name.toLowerCase(), cards[id][0] + " card");
    assert.ok(read(manifest.cards[id].image).length);
    assert.ok(known.includes(+id) && rare.includes(+id), "the save guard knows card " + id);
    for (const bonus of cards[id].slice(2)) if (bonus[2]) assert.equal(new Set(bonus[2]).size, 5, id);
  }
});

test("attack cards need a physical skill", () => {
  const ext = { physicalDamage: .06, physicalLargeDamage: .15 };
  const factor = (tags, size, hit = {}) => +sphinxCardDamage(ext, hit, { tags, size }).toFixed(4);
  assert.equal(factor(["physical", "melee"], "medium"), 1.06);
  assert.equal(factor(["physical"], "large"), 1.219);
  assert.equal(factor(["physical"], "large", { final: true }), 1);
  assert.equal(factor(["magic"], "large"), 1);
  assert.equal(factor(undefined, "large"), 1);
  assert.equal(sphinxCardDamage({}, {}, { tags: ["physical"], size: "large" }), 1);
});

test("card score counts half of the physical resistance and a quarter of the fire resistance", () => {
  const weights = { damageMult: 250, damageReduction: 250, bossEliteMult: 70, speedMult: 120, stunChance: 120, maxHpPct: 180,
    expMult: 60, endureReflect: 40, lifesteal: 300, dotDmg: 80 };
  const value = ext => +scoreStatChanges({ ext: {} }, { ext }, weights, {}, true).toFixed(1);
  assert.equal(value({ physicalResist: .1 }), 12.5);
  assert.equal(value({ physicalDamage: .06 }), 15);
  assert.equal(value({ physicalLargeDamage: .15 }), 9.4);
  assert.equal(value({ fireResist: .2 }), 12.5);
});

test("the shield cards also soften an opponent's physical hits, but not magic or hits of unknown kind", () => {
  const defender = { mhp: 1e6, physicalResist: .1, magicResist: .5 };
  assert.equal(duelDamage(1000, defender, false), 180);
  assert.equal(duelDamage(1000, defender, true), 100);
  assert.equal(duelDamage(1000, defender, null), 200);
  // Fire is separate from magic and physical, so the two reductions multiply.
  assert.equal(duelDamage(1000, { ...defender, fireResist: .2 }, false, true), 144);
  assert.equal(duelDamage(1000, { ...defender, fireResist: .2 }, true, true), 80);
  assert.equal(duelDamage(1000, { ...defender, fireResist: .2 }, false), 180);
});
