import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import {
  ABBEY_FLOORS, ABBEY_GATE, ABBEY_ID, ABBEY_NAME, ABBEY_HINT, ABBEY_STAGE as stage, ABBEY_MONSTERS as monsters, ABBEY_GEAR as gear,
  ABBEY_TRAITS as traits, abbeyText, GRAVE_THUNDER, thunderGrid, GRAVE_MARCH, DARK_CROSS, crossAngles, HELL_JUDGEMENT, PULSE_STRIKE,
  registerAbbeyCards, abbeyDamageFactor, controlTime,
} from "../ro-survivors-frontend-2026-12-02/standalone-nameless-abbey.js";
import { ABYSS_GEAR, ABYSS_LEVELS, ABYSS_MONSTERS, ABYSS_STAGE } from "../ro-survivors-frontend-2026-12-02/standalone-abyss-lake.js";
import { ICE_MONSTERS, ICE_STAGE } from "../ro-survivors-frontend-2026-12-02/standalone-ice-dungeon.js";
import { PRISON_GEAR } from "../ro-survivors-frontend-2026-12-02/standalone-glast-heim.js";
import { usesSweptMovement } from "../ro-survivors-frontend-2026-12-02/standalone-pyramid.js";
import { ABBEY_RAID, PARTY_STAGES } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const read = name => readFileSync(new URL(name, assets));
const json = name => JSON.parse(read(name));
const manifest = json("manifest.json");
const folder = "maps/nameless_abbey/";
const map = json(manifest.maps[stage.map]);
const provenance = json(folder + "import-provenance.json");
const main = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
const HERO = 24;

test("the abbey loads its native map, preview, sounds and complete directional animations", () => {
  assert.equal(map.source, "nameless_abbey");
  assert.equal(provenance.map.floors.length, ABBEY_FLOORS.length);
  provenance.map.floors.forEach((f, i) => {
    const { x0, y0, x1, y1 } = ABBEY_FLOORS[i];
    assert.equal(f.source, "abbey0" + (i + 1));
    assert.ok(f.left >= x0 && f.top >= y0 && f.left + f.width <= x1 && f.top + f.height <= y1, f.source);
  });
  assert.ok(read("stages/" + ABBEY_ID + ".jpg").length);
  assert.ok(read(manifest.bgm[stage.bgm]).length);
  for (const { file, sha256 } of [...provenance.outputs, ...provenance.sharedOutputs ?? []]) {
    assert.equal(createHash("sha256").update(read(file)).digest("hex"), sha256, file);
  }
  for (const { id } of monsters) {
    const { actions, frames } = json(manifest.sprites[id]);
    for (const key of ["idle", "walk", "attack", "hurt", "die"]) {
      const action = actions[key];
      assert.equal(action.dirs.length, 8, id);
      for (const dir of action.dirs) assert.ok(dir.length && dir.every(i => frames[i]), id);
      for (const sound of Object.values(action.sounds)) assert.ok(read(manifest.sounds[sound]).length, id);
    }
  }
});

test("each floor is one reachable area inside the camera margin and starts on open ground", () => {
  const { w, h, file } = map.collision;
  const mask = read(folder + file);
  assert.ok(usesSweptMovement({ script: stage }));
  const cell = ([x, y]) => y * w + x;
  assert.deepEqual(stage.start, ABBEY_FLOORS[0].start);
  // The floors are not connected: only the raid moves the party between them.
  const visited = new Set();
  for (const { start, x0, y0, x1, y1 } of ABBEY_FLOORS) {
    const floor = new Set([cell(start)]);
    for (const i of floor) {
      const x = i % w, y = Math.floor(i / w);
      assert.ok(x >= x0 && x < x1 && y >= y0 && y < y1);
      for (const n of [i - w, i + w, i - 1, i + 1]) if (mask[n]) floor.add(n);
    }
    assert.ok(floor.size > 2000);
    for (const i of floor) visited.add(i);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) assert.ok(mask[cell([start[0] + dx, start[1] + dy])]);
  }
  for (const i of visited) {
    assert.equal(mask[i], 1);
    const x = i % w, y = Math.floor(i / w);
    assert.ok(x >= 14 && x < w - 14 && y >= 14 && y < h - 14, `cell ${x},${y} is inside the camera margin`);
  }
  assert.equal(visited.size, mask.reduce((n, bit) => n + bit, 0));
});

test("five steps above Abyss Lake, with the same party levels and local names for every encounter", () => {
  assert.equal(abbeyText("zh-TW", ABBEY_NAME), "無名島修道院");
  assert.equal(ABBEY_ID, ABBEY_RAID);
  assert.equal(PARTY_STAGES.includes(ABBEY_ID), false, "a large expedition is not in the regular picker");
  assert.equal(stage.raidLevels, ABYSS_LEVELS);
  assert.deepEqual(ABBEY_FLOORS.map(f => abbeyText("zh-TW", f.name)), ABBEY_FLOORS.map(f => f.title));
  assert.ok(Math.abs(stage.mobCurve.mult / ABYSS_STAGE.mobCurve.mult - 1.12 ** 5) < 1e-9);
  assert.ok(Math.abs(stage.mobCurve.hpMult / ABYSS_STAGE.mobCurve.hpMult - 1.1 ** 5) < 1e-9);
  assert.ok(stage.mobExp > ABYSS_STAGE.mobExp);
  assert.deepEqual([Math.min(...monsters.map(m => m.level)), Math.max(...monsters.map(m => m.level))], [95, 99]);
  const before = ABYSS_MONSTERS.filter(m => m.boss);
  monsters.filter(m => m.boss).forEach((boss, i) => {
    for (const key of ["hp", "damage", "exp"]) assert.ok(boss[key] > before[i][key], boss.id + " " + key);
  });
  assert.deepEqual(stage.bosses.map(b => b.id), monsters.filter(m => m.boss).map(m => m.id));
  assert.equal(monsters.find(m => m.id === "beelzebub").boss, "mvp");
  assert.deepEqual(new Set(stage.waves.flatMap(w => w.pool)), new Set(monsters.filter(m => !m.boss).map(m => m.id)));
  let end = 0;
  for (const w of stage.waves) {
    assert.equal(w.from, end);
    assert.ok(w.to > w.from && w.maxAlive > 0 && w.perSecond > 0);
    end = w.to;
  }
  assert.equal(end, stage.runLength);
  // zh-TW names follow the Taiwan client's card names (idnum2itemdisplaynametable.txt).
  assert.deepEqual(Object.fromEntries(monsters.map(m => [m.id, abbeyText("zh-TW", m.name)])), {
    hell_poodle: "地獄貴賓狗", flame_skull: "火焰骷髏頭", ragged_zombie: "襤褸腐屍", zombie_slaughter: "屠殺腐屍",
    banshee: "惡耗女妖", necromancer: "行妖術者", fallen_bishop: "墮落大神官", beelzebub: "貝雷傑",
  });
  for (const { id, name, level } of monsters) {
    assert.ok(level >= 95 && level <= 99, id);
    for (const lang of ["en", "zh-TW", "pt-BR", "ja"]) for (const key of [name, ABBEY_HINT]) assert.ok(abbeyText(lang, key), `${lang} ${key}`);
    assert.ok(["undead", "demon"].includes(traits[id][0]), id);
    assert.ok(gear[id].length && gear[id].every(({ id, rate }) => manifest.items[id] && rate > 0), id);
  }
});

test("abbey EXP exceeds Ice Dungeon for every ordinary monster and each corresponding boss", () => {
  assert.ok(stage.mobExp > ICE_STAGE.mobExp);
  const iceMax = Math.max(...ICE_MONSTERS.filter(m => !m.boss).map(m => m.exp * ICE_STAGE.mobExp));
  for (const mob of monsters.filter(m => !m.boss)) {
    assert.ok(mob.exp * stage.mobExp > iceMax, mob.id);
  }
  // Bosses award their own EXP without the ordinary monster multiplier.
  for (const [i, { id }] of stage.bosses.entries()) {
    const boss = monsters.find(m => m.id === id);
    const iceBoss = ICE_MONSTERS.find(m => m.id === ICE_STAGE.bosses[i].id);
    assert.ok(boss.exp > iceBoss.exp, id);
  }
});

test("the abbey repeats only Zealotus's Mysteltainn from the two expeditions before it", () => {
  const before = new Set([PRISON_GEAR, ABYSS_GEAR].flatMap(gear => Object.values(gear).flat()).map(drop => drop.id));
  assert.deepEqual(Object.values(gear).flat().map(drop => drop.id).filter(id => before.has(id)), [1138]);
  for (const id of ["necromancer", "fallen_bishop", "beelzebub"])
    assert.ok(gear[id].reduce((sum, drop) => sum + drop.rate, 0) <= 700, id);
});

test("each portal stands on open ground that its floor can reach", () => {
  const { w, h } = map.collision, walk = read(folder + "walk.bin");
  const open = (x, y) => x >= 0 && y >= 0 && x < w && y < h && walk[y * w + x] === 1;
  assert.equal(ABBEY_FLOORS[2].gate, undefined, "the last boss ends the run");
  for (const { title, start, gate } of ABBEY_FLOORS.slice(0, 2)) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) assert.ok(open(gate[0] + dx, gate[1] + dy), title);
    const steps = new Map([[gate.join(), 0]]), queue = [gate];
    for (const [x, y] of queue) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = [x + dx, y + dy];
      if (open(...next) && !steps.has(next.join())) { steps.set(next.join(), steps.get(x + "," + y) + 1); queue.push(next); }
    }
    assert.ok(steps.has(start.join()), title);
    assert.ok(Math.hypot(start[0] - gate[0], start[1] - gate[1]) > ABBEY_GATE.radius * 4, "nobody arrives inside the next portal");
  }
});

test("no abbey monster shares gear, and one boss kill never drops an item twice", () => {
  const ids = Object.values(gear).flat().map(drop => drop.id);
  assert.equal(new Set(ids).size, ids.length);
  const begin = main.indexOf("dropEnemyGear(enemy,"), source = main.slice(begin, main.indexOf("\nrollGearQuality(", begin));
  const pick = (at, rows) => { let left = at * rows.reduce((sum, row) => sum + row[1], 0); return (rows.find(row => (left -= row[1]) < 0) ?? rows.at(-1))[0]; };
  const dropEnemyGear = vm.runInNewContext(`({${source}}).dropEnemyGear`, { qi: gear, ry: () => .4, ge: Math.random, bP: pick, Fl: () => 99 });
  for (const def of monsters.filter(m => m.boss)) for (let kill = 0; kill < 300; kill++) for (const rolls of [def.lootRolls, gear[def.id].length + 2]) {
    const got = [];
    dropEnemyGear.call({ rollGearQuality: () => 0, dropPickup: (kind, x, y, value, id) => got.push(id) }, { def, x: 0, y: 0 }, 0, 100, rolls);
    assert.equal(got.length, rolls, "a sure drop never misses");
    // A party that rolls more often than the table is long gets every item before any repeats.
    assert.equal(new Set(got).size, Math.min(rolls, gear[def.id].length), `${def.id}: ${got}`);
  }
});

test("every boss skill leaves ground to stand on", () => {
  // The second beat fills the squares that the first one leaves, and neither overlaps itself.
  const beats = [thunderGrid({ x: 0, y: 0 }, 0), thunderGrid({ x: 0, y: 0 }, 1)];
  assert.deepEqual(beats.map(cells => cells.length), [5, 4]);
  assert.equal(new Set(beats.flat().map(({ x, y }) => x + "," + y)).size, 9);
  // Corners of the squares are outside every circle.
  const corner = Math.hypot(GRAVE_THUNDER.gap / 2, GRAVE_THUNDER.gap / 2);
  assert.ok(corner - GRAVE_THUNDER.radius > HERO);
  // At a normal casting distance the lanes of graves leave a gap wider than the hero.
  assert.ok(2 * 420 * Math.sin(GRAVE_MARCH.spread / 2) - 2 * GRAVE_MARCH.radius > HERO);
  // The second cross stands exactly between the arms of the first.
  assert.ok(Math.abs(crossAngles(0, 1)[0] - Math.PI / 4) < 1e-9);
  assert.ok(2 * 260 * Math.sin(Math.PI / 8) - DARK_CROSS.width > HERO);
  assert.ok(HELL_JUDGEMENT.safe > monsters.find(m => m.id === "fallen_bishop").radius + 4 * HERO);
  const rings = [0, ...PULSE_STRIKE.radii].map((r, i, all) => (all[i + 1] ?? Infinity) - r).slice(0, 3);
  assert.ok(rings.every(width => width > 4 * HERO));
});

test("the eight abbey cards use their client IDs, slots and effects", () => {
  const cards = {}, stat = key => amount => [key, amount];
  registerAbbeyCards((id, monster, slot, bonuses) => { cards[id] = [monster, slot, ...bonuses]; }, {
    int: stat("int"), crit: stat("crit"), meat: stat("meat"), cast: stat("cast"), haste: stat("haste"), hpPct: stat("hpPct"),
    extra: (key, describe) => amount => [key, amount, describe(amount)], text: (...languages) => languages,
  });
  assert.deepEqual(Object.fromEntries(Object.entries(cards).map(([id, [monster, slot, ...bonuses]]) =>
    [id, [monster, slot, ...bonuses.map(([key, amount]) => key + ":" + amount)]])), {
    4145: ["beelzebub", "accessory", "cast:0.15", "haste:0.05", "magicDamage:0.05"], 4441: ["fallen_bishop", "shoes", "magicDamage:0.06"],
    4440: ["necromancer", "weapon", "int:4", "magicDamage:0.05"], 4435: ["zombie_slaughter", "shoes", "humanDamage:0.03", "killHeal:3", "hpPct:0.03"],
    4436: ["ragged_zombie", "accessory", "humanDamage:0.05", "crit:0.03"], 4437: ["hell_poodle", "accessory", "crit:0.02", "meat:0.2"],
    4438: ["banshee", "headgear", "soulDamage:0.15"], 4439: ["flame_skull", "shield", "controlResist:0.3"],
  });
  for (const id of Object.keys(cards)) {
    assert.ok(read(manifest.cards[id].image).length);
    for (const bonus of cards[id].slice(2)) if (bonus[2]) assert.equal(new Set(bonus[2]).size, 5, id);
  }
});

test("card damage only grows for its own skills and targets, and control times never go below zero", () => {
  const stats = { soulDamage: .15, magicDamage: .05, humanDamage: .03 };
  const factor = (skill, magic, human) => +abbeyDamageFactor(stats, { skill, magic, human }).toFixed(6);
  assert.equal(factor("bash", false, false), 1);
  assert.equal(factor("bash", false, true), 1.03);
  assert.equal(factor("firebolt", true, false), 1.05);
  assert.equal(factor("advanced_napalm_vulcan", true, false), +(1.15 * 1.05).toFixed(6));
  assert.equal(factor("napalm", true, true), +(1.15 * 1.05 * 1.03).toFixed(6));
  assert.equal(abbeyDamageFactor({}, { skill: "napalm", magic: true, human: true }), 1);
  assert.deepEqual([controlTime({}, 5), controlTime({ controlResist: .2 }, 5), controlTime({ controlResist: 2 }, 5)], [5, 4, 0]);
});
