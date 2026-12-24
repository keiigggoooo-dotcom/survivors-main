import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { FESTIVAL_BALLS, PARTY_DEFAULT_TRIP, PARTY_STAGES, validatePartyTrip } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";
import { NEW_YEAR, NEW_YEAR_GEAR_DROPS, NEW_YEAR_SCRIPT, newYear } from "../ro-survivors-frontend-2026-12-02/extensions/new-year/index.js";
import { NEW_YEAR_MONSTERS, NEW_YEAR_PETS, NEW_YEAR_TRAITS, newYearMoves } from "../ro-survivors-frontend-2026-12-02/extensions/new-year/monsters.js";
import { BLESSING, Fireworks, MIDNIGHT, SUNRISE, applyNewYearSky, fireworkGap, newYearClock, newYearPhase } from "../ro-survivors-frontend-2026-12-02/extensions/new-year/sky.js";
import { NEW_YEAR_ITEM_NAMES, NEW_YEAR_TRANSLATIONS, NEW_YEAR_WIKI } from "../ro-survivors-frontend-2026-12-02/extensions/new-year/texts.js";
import { FESTIVALS, addFestivalBalls, applyFestivalSky, festivalControls, festivalOfBall, festivalOfStage, festivalStep } from "../ro-survivors-frontend-2026-12-02/standalone-festivals.js";
import { ABBEY_MONSTERS, ABBEY_STAGE } from "../ro-survivors-frontend-2026-12-02/standalone-nameless-abbey.js";
import { KNIGHTS_MONSTERS, KNIGHTS_STAGE } from "../ro-survivors-frontend-2026-12-02/standalone-glast-heim.js";
import { ICE_MONSTERS, ICE_STAGE } from "../ro-survivors-frontend-2026-12-02/standalone-ice-dungeon.js";
import { XMAS_BALL_IDS, XMAS_COSMETICS, XMAS_MONSTERS, XMAS_SCRIPT } from "../ro-survivors-frontend-2026-12-02/standalone-xmas.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const read = path => readFileSync(new URL(path, assets));
const json = path => JSON.parse(read(path));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const manifest = json("manifest.json"), folder = "maps/ama_fild01/";
const provenance = json(folder + "import-provenance.json");
const defs = new Map(NEW_YEAR_MONSTERS.map(def => [def.id, def]));
const rare = NEW_YEAR_SCRIPT.rare, bosses = [...NEW_YEAR_SCRIPT.bosses, rare].map(boss => boss.id);
const main = readFileSync(new URL("../build/main-B5fPZH1M.js", assets), "utf8");
const languages = ["en", "zh-TW", "pt-BR", "ja"];

test("every shipped Amatsu Field output is covered by the client import provenance", () => {
  assert.equal(provenance.installer, "RAGNAROK_261002.exe");
  assert.deepEqual(provenance.missing, []);
  const files = ["bgm/new_year.mp3"];
  const collect = relative => {
    for (const entry of readdirSync(new URL(relative, assets), { withFileTypes: true })) {
      if (entry.isDirectory()) collect(relative + entry.name + "/");
      else if (entry.name !== "import-provenance.json") files.push(relative + entry.name);
    }
  };
  for (const directory of [folder, "sprites/new_year/", "sounds/new_year/"]) collect(directory);
  assert.deepEqual(provenance.outputs.map(output => output.file).sort(), files.sort());
  for (const output of [...provenance.outputs, ...provenance.sharedOutputs]) {
    const bytes = read(output.file);
    assert.equal(bytes.length, output.bytes, output.file);
    assert.equal(sha(bytes), output.sha256, output.file);
  }
  assert.ok(read("stages/newyear.jpg").length > 0);
});

test("every monster is Lv 95–99, has its sprite, traits, name and gear", () => {
  for (const def of NEW_YEAR_MONSTERS) {
    assert.ok(def.level >= 95 && def.level <= 99, def.id);
    assert.ok(manifest.sprites[def.sprite ?? def.id], def.id);
    assert.equal(NEW_YEAR_TRAITS[def.id].length, 3, def.id);
    if (def.name !== "Kapha") assert.ok(NEW_YEAR_TRANSLATIONS["zh-TW"][def.name], def.name);
  }
  assert.equal(NEW_YEAR.entry.levels, "95–99");
  const regulars = [...new Set(NEW_YEAR_SCRIPT.waves.flatMap(wave => wave.pool))].sort();
  assert.deepEqual(regulars, NEW_YEAR_MONSTERS.filter(def => !def.boss).map(def => def.id).sort());
  assert.deepEqual(Object.keys(NEW_YEAR_GEAR_DROPS).sort(), regulars);
  assert.equal(newYear.gearDrops, NEW_YEAR_GEAR_DROPS);
});

test("the stage keeps the festivals' schedule, one step above the Ice Dungeon", () => {
  // No duo at 12:00: the last two minutes of the year belong to the countdown.
  assert.deepEqual(NEW_YEAR_SCRIPT.bosses.map(boss => boss.t), [...new Set(XMAS_SCRIPT.bosses.map(boss => boss.t))].filter(t => t !== 720));
  // The firebird is the MVP. The samurai is the rare boss, on the Snow Festival's terms.
  assert.equal(NEW_YEAR_SCRIPT.bosses.at(-1).id, "kasa");
  assert.equal(defs.get("kasa").hp, ICE_MONSTERS.find(def => def.id === "ktullanux").hp * 1.25 * 1.15);
  assert.deepEqual(rare, { ...XMAS_SCRIPT.rare, id: "incantation_samurai" });
  assert.ok(defs.get(rare.id).hp > defs.get("kasa").hp && defs.get(rare.id).damage > defs.get("kasa").damage);
  assert.deepEqual(NEW_YEAR_SCRIPT.waves.map(({ from, to, perSecond, maxAlive }) => [from, to, perSecond, maxAlive]),
    XMAS_SCRIPT.waves.map(({ from, to, perSecond, maxAlive }) => [from, to, perSecond, maxAlive]));
  assert.ok(Math.abs(NEW_YEAR_SCRIPT.mobCurve.mult / ICE_STAGE.mobCurve.mult - 1.16) < 1e-9);
  const hp = curve => curve.mult * curve.hpMult;
  assert.ok(Math.abs(hp(NEW_YEAR_SCRIPT.mobCurve) / hp(ICE_STAGE.mobCurve) - 1.25 * 1.15) < 1e-9);
  for (const id of bosses) assert.equal(NEW_YEAR_SCRIPT.bossHp[id], defs.get(id).hp, id);
  // The run starts on open ground.
  const map = json(folder + "map.json"), walk = read(folder + map.collision.file), [sx, sy] = NEW_YEAR_SCRIPT.start;
  for (let y = sy - 3; y <= sy + 3; y++) for (let x = sx - 3; x <= sx + 3; x++) assert.equal(walk[y * map.collision.w + x], 1, `${x},${y}`);
  assert.deepEqual(map.start, NEW_YEAR_SCRIPT.start);
  assert.equal(map.lights.length, 8);
});

test("the map is only the lake shrine and its shore, with nothing but lake around them", () => {
  const block = [94, 42, 248, 208];
  assert.deepEqual(provenance.map.playableRoomsGAT, [block]);
  const map = json(folder + "map.json"), { file, w, h } = map.collision, walk = read(folder + file);
  const [left, top] = provenance.map.sourceBoundsGAT, at = (x, y) => (y - top) * w + x - left;
  assert.equal(walk.length, w * h);
  // Cells of the native map: the bridge, the shrine and both shores.
  for (const [x, y] of [[174, 140], [174, 95], [174, 75], [110, 172], [240, 170]]) assert.equal(walk[at(x, y)], 1, `${x},${y}`);
  // The lake and the meadow in the north-east corner.
  for (const [x, y] of [[130, 120], [215, 120], [240, 90]]) assert.equal(walk[at(x, y)], 0, `${x},${y}`);
  assert.equal(walk.reduce((sum, cell) => sum + cell, 0), provenance.map.walkableCells);
  // Outside the block there is no floor to stand on, only the bed of the lake, below its surface.
  const bytes = read(folder + map.altitude.file), altitude = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  const { water } = json(folder + "models.json");
  for (let y = top; y < top + h; y++) for (let x = left; x < left + w; x++) {
    const away = Math.max(block[0] - x, x - block[2] + 1, block[1] - y, y - block[3] + 1);
    if (away > 0) assert.equal(walk[at(x, y)], 0, `${x},${y}`);
    if (away > 8) assert.ok(altitude[at(x, y) * 4] > water.level, `${x},${y}`);
  }
  // The minimap shows the block and nothing else.
  assert.deepEqual(map.minimapBounds, { x0: block[0] - left, y0: block[1] - top, x1: block[2] - left, y1: block[3] - top });
});

// EXP per minute of a run that kills every regular its waves spawn and every scheduled boss.
function expPerMinute(script, monsters) {
  const exp = new Map(monsters.map(def => [def.id, def.exp])), end = script.runLength;
  const regulars = script.waves.reduce((sum, { from, to, perSecond, pool }) =>
    sum + Math.max(0, Math.min(to, end) - from) * perSecond * pool.reduce((total, id) => total + exp.get(id), 0) / pool.length, 0);
  return (regulars * script.mobExp + script.bosses.reduce((sum, { id }) => sum + exp.get(id), 0)) / (end / 60);
}

test("the festivals give a character the EXP of the regular stages of their level", () => {
  for (const [script, monsters, peer, peerMonsters] of [
    [NEW_YEAR_SCRIPT, NEW_YEAR_MONSTERS, ABBEY_STAGE, ABBEY_MONSTERS], [XMAS_SCRIPT, XMAS_MONSTERS, KNIGHTS_STAGE, KNIGHTS_MONSTERS],
  ]) {
    assert.equal(script.charExp, undefined, script.map);
    assert.deepEqual([script.jobCap, script.jobExp], [peer.jobCap, peer.jobExp], script.map);
    const ratio = expPerMinute(script, monsters) / expPerMinute(peer, peerMonsters);
    assert.ok(Math.abs(ratio - 1) < .05, `${script.map}: ${ratio}`);
  }
  // The Lantern Festival shares Payon Cave's level, roles and EXP.
  const stages = readFileSync(new URL("../build/soul_linker-JI7_ZzFw.js", assets), "utf8");
  assert.match(stages, /louyang:\{map:"festival",bgm:"louyang",waves:vO,runLength:1020,jobCap:49,jobExp:3,season:!0/);
  assert.doesNotMatch(stages, /charExp:\.\d/);
});

test("the sky goes from dusk through midnight to the first sunrise with the battle clock", () => {
  assert.equal(MIDNIGHT, NEW_YEAR_SCRIPT.bosses.at(-1).t);
  assert.deepEqual([0, 780, MIDNIGHT - 1, MIDNIGHT, SUNRISE].map(newYearClock), ["18:00", "23:45", "23:59", "00:00", "06:50"]);
  assert.equal(newYearPhase(0), .76);
  assert.equal(newYearPhase(MIDNIGHT), 0);
  assert.ok(Math.abs(newYearPhase(SUNRISE) - .27) < 1e-9);
  assert.equal(fireworkGap(MIDNIGHT - 1), Infinity);
  assert.ok(fireworkGap(MIDNIGHT) < fireworkGap(MIDNIGHT + 90));
  assert.equal(fireworkGap(SUNRISE), Infinity);
  // Fireworks never pile up, and burn out by themselves.
  const canvas = new Proxy({}, { get: () => () => canvas });
  const show = new Fireworks(null, () => .5);
  let most = 0;
  for (let time = MIDNIGHT; time < SUNRISE; time += .05) most = Math.max(most, show.draw(canvas, .05, 1280, 720, time));
  assert.ok(most > 3 && most <= 8, String(most));
  assert.equal(show.draw(canvas, 0, 1280, 720, SUNRISE), 0);
});

test("only the festival's own map gets its sky, and turning weather effects off hides the fireworks", () => {
  const other = { view: {} };
  assert.equal(applyFestivalSky(other, "prt_fild08", {}), other);
  assert.deepEqual(Object.keys(other), ["view"]);
  let cleared = 0, drawn = 0, enabled = true;
  const canvas = { clear() { cleared++; }, moveTo() { return this; }, lineTo() { return this; }, stroke() { drawn++; return this; }, circle() { return this; }, fill() { drawn++; return this; } };
  const sky = { view: { addChild() {} }, label: () => "夜晚" };
  applyNewYearSky(sky, { graphics: () => canvas, play() {}, weatherFx: () => enabled });
  sky.battleClock(MIDNIGHT + 1);
  assert.equal(sky.label(), "00:03 · 夜晚");
  sky.drawSky(.05, 1280, 720);
  assert.ok(drawn > 0);
  drawn = 0; enabled = false; cleared = 0;
  sky.drawSky(.05, 1280, 720);
  assert.deepEqual([drawn, cleared], [0, 1]);
});

function battle(time) {
  const log = [], game = { stageId: "newyear", time, player: { dead: false }, stats: { maxHp: 1000 }, events: { onAnnounce: text => log.push(text) },
    healPlayer: hp => log.push(["heal", hp]), addBuff: (...buff) => log.push(["buff", ...buff]) };
  const step = to => { game.time = to; festivalStep(game, { play() {}, text: (text, values) => text.replace("{n}", values?.n) }); return log.splice(0); };
  return { game, step };
}

test("the countdown and the blessing happen once, and never again in a resumed battle", () => {
  const { step } = battle(0);
  step(0);
  assert.deepEqual(step(MIDNIGHT - 60), ["Falta un minuto para el Año Nuevo"]);
  assert.deepEqual(step(MIDNIGHT - 11), []);
  assert.deepEqual(step(MIDNIGHT - .5), Array.from({ length: 10 }, (_, i) => `¡${10 - i}!`));
  assert.deepEqual(step(MIDNIGHT).slice(1), [["heal", 1000 * BLESSING.heal], ["buff", "speed", BLESSING.speed, BLESSING.secs]]);
  assert.deepEqual(step(MIDNIGHT + 1), []);
  assert.deepEqual(step(SUNRISE), ["El primer amanecer del año"]);
  assert.deepEqual(battle(MIDNIGHT + 5).step(MIDNIGHT + 5), []);
  // A fallen hero is not healed.
  const fallen = battle(MIDNIGHT - 1);
  fallen.step(MIDNIGHT - 1); fallen.game.player.dead = true;
  assert.equal(fallen.step(MIDNIGHT).filter(Array.isArray).length, 0);
  // Other stages have no cues.
  const other = battle(MIDNIGHT - 1); other.game.stageId = "xmas"; other.step(MIDNIGHT - 1);
  assert.deepEqual(other.step(MIDNIGHT), []);
});

test("every skill, phase and text has all its translations", () => {
  const names = [], kit = new Proxy({}, { get: (_, move) => (...args) => (move === "skill" ? { name: args[0] } : () => {}) });
  const { moves, phases } = newYearMoves(kit);
  assert.deepEqual(Object.keys(moves).sort(), [...bosses].sort());
  assert.deepEqual(Object.keys(phases).sort(), [...bosses].sort());
  for (const id of bosses) names.push(...moves[id].map(move => move.name), ...phases[id].map(phase => phase.name));
  const { panel, npc, entry, balls } = NEW_YEAR;
  names.push(panel.title, panel.subtitle, panel.hint, npc.name, npc.talk, entry.name, ...balls.map(ball => ball.name), NEW_YEAR.ballSource, NEW_YEAR.fragmentSource, NEW_YEAR.mapName,
    panel.stockTab, panel.stockName, panel.stockLight, panel.stockMade, panel.fragments, panel.stockHint, NEW_YEAR.charm.used, NEW_YEAR.ritual.start, NEW_YEAR.ritual.done);
  for (const text of names) for (const lang of languages) assert.ok(NEW_YEAR_TRANSLATIONS[lang][text], `${text} ${lang}`);
  for (const table of languages) assert.deepEqual(Object.keys(NEW_YEAR_TRANSLATIONS[table]).filter(key => !NEW_YEAR_TRANSLATIONS[table][key]), []);
  for (const paragraph of Object.values(NEW_YEAR_WIKI)) { assert.equal(paragraph.length, 5); assert.ok(paragraph.every(Boolean)); }
});

test("the gacha follows the Snow Festival's balls and only holds client cosmetics", () => {
  const ids = NEW_YEAR.balls.map(ball => ball.index);
  assert.deepEqual(ids, [6, 7, 8]);
  assert.deepEqual(NEW_YEAR.panel.balls, ids);
  for (const id of ids) { assert.ok(FESTIVAL_BALLS.includes(id)); assert.equal(festivalOfBall(id), NEW_YEAR); }
  const tables = { items: [], fragments: [], names: [], cards: [], bosses: {} };
  addFestivalBalls(tables);
  for (const id of bosses) assert.ok(ids.includes(tables.bosses[id]), id);
  assert.deepEqual(ids.map(id => tables.cards[id]), [[4208, 4230, 4282, 95103], [4431], [4263]]);
  assert.deepEqual([tables.bosses.kasa, tables.bosses[rare.id]], [7, 8]);
  const imported = json("parts/equip/new-year-import-provenance.json");
  for (const output of imported.outputs) assert.equal(sha(read(output.file)), output.sha256, output.file);
  const slots = new Map(imported.items.map(item => [item.id, item.slot]));
  const taken = new Set(XMAS_COSMETICS.map(cosmetic => cosmetic.id));
  assert.equal(new Set(NEW_YEAR.cosmetics.map(cosmetic => cosmetic.id)).size, 18);
  for (const { id, slot, ball } of NEW_YEAR.cosmetics) {
    assert.equal(slots.get(id), slot, id); assert.ok(ids.includes(ball)); assert.ok(!taken.has(id), id);
    for (const gender of ["m", "f"]) assert.equal(manifest.equipment.headgear[id][gender], `parts/equip/acc_${id}_${gender}.json`);
  }
  for (const item of imported.items) {
    const name = manifest.items[item.id].name;
    for (const lang of ["zh-TW", "pt-BR", "ja"]) assert.ok(NEW_YEAR_ITEM_NAMES[name]?.[lang], `${name} ${lang}`);
    // The client's own name, without its costume tag and card slots.
    if (item.zh) assert.equal(NEW_YEAR_ITEM_NAMES[name]["zh-TW"], item.zh.replace(/^\(服飾\)|\[\d\]$/g, ""), name);
  }
});

test("the four companions have their art, eggs, names and hints", () => {
  assert.equal(NEW_YEAR.pets, NEW_YEAR_PETS);
  assert.deepEqual(NEW_YEAR_PETS.map(pet => [pet.id, pet.egg]), [["miyabi_ningyo", 9048], ["shinobi", 9044], ["event_ricecake", 9028], ["incantation_samurai", 9152]]);
  for (const { id, egg, petName, hint } of NEW_YEAR_PETS) {
    assert.equal(defs.get(id).name, petName);
    assert.ok(defs.get(id).boss, id);
    const sheet = json(manifest.sprites[id + "_pet"]), item = manifest.items[egg];
    assert.deepEqual(Object.keys(sheet.actions), ["idle", "walk"], id);
    assert.ok(read("sprites/" + sheet.image).length < 250_000, "companions are loaded in town");
    assert.equal(item.name, petName + " Egg");
    assert.ok(read(item.icon).length && read(item.art).length);
    for (const lang of ["zh-TW", "pt-BR", "ja"]) assert.ok(NEW_YEAR_ITEM_NAMES[item.name]?.[lang], `${item.name} ${lang}`);
    const hints = hint((...texts) => texts);
    assert.equal(hints.length, 5);
    assert.match(hints[2], new RegExp(`^在天津跨年祭擊敗${NEW_YEAR_TRANSLATIONS["zh-TW"][petName]}，`));
  }
  assert.equal(NEW_YEAR_ITEM_NAMES["Rice Cake Egg"]["zh-TW"], "麻糬寵物蛋");
});

test("a festival's charm is paid for with its own fragments and spent only when it is on", () => {
  assert.deepEqual(NEW_YEAR.charm.costs, { 6: 20, 7: 10, 8: 5 });
  assert.deepEqual([NEW_YEAR.panel.stock, NEW_YEAR.panel.costs, NEW_YEAR.panel.rareChance], [6499, NEW_YEAR.charm.costs, rare.chance]);
  const fragments = Object.fromEntries(NEW_YEAR.balls.map(ball => [ball.index, ball.fragment]));
  let stash = { materials: { 12311: 45, 25: 3 } };
  const controls = festivalControls(NEW_YEAR, { stash: () => stash, save: next => { stash = next; }, info: () => ({}), roll() {}, fragments, text: text => text });
  assert.equal(controls.use(), false);
  controls.craft(6, 2);
  assert.deepEqual(stash.materials, { 12311: 5, 25: 3, 6499: 2 });
  for (const [ball, count] of [[6, 1], [7, 1], [3, 1], [6, 0], [6, -1], [6, .5], [6, NaN]]) assert.throws(() => controls.craft(ball, count));
  assert.equal(controls.use(), false, "a charm stays in the bag until it is on");
  controls.light(true);
  assert.equal(controls.use(), true); assert.equal(controls.use(), true); assert.equal(controls.use(), false);
  assert.equal(controls.lit(), false);
  assert.equal(stash.materials[6499], 0);
  // In a festival without a rare boss there is nothing to craft or use.
  stash = { materials: { 12311: 45, 6499: 1 } };
  const plain = festivalControls({ ...NEW_YEAR, charm: undefined }, { stash: () => stash, save: next => { stash = next; }, info: () => ({}), roll() {}, fragments, text: text => text });
  assert.throws(() => plain.craft(6, 1)); plain.light(true);
  assert.equal(plain.use(), false);
  assert.deepEqual(stash.materials, { 12311: 45, 6499: 1 });
});

test("the stage can be played in a party and stays after every saved stage index", () => {
  assert.equal(festivalOfStage("newyear"), NEW_YEAR);
  assert.equal(festivalOfStage("xmas"), null);
  assert.ok(PARTY_STAGES.includes("newyear"));
  assert.equal(validatePartyTrip({ stage: "newyear", diff: PARTY_DEFAULT_TRIP.diff })?.stage, "newyear");
  assert.equal(new Set(FESTIVALS.map(festival => festival.stage)).size, FESTIVALS.length);
  assert.match(main, /festivalStep\(this,festivalKit\)/);
});
