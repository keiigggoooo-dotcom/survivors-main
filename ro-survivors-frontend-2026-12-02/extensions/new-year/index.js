// New Year Festival (天津跨年祭): the seasonal stage after the Snow Festival, on the native Amatsu
// Field (ama_fild01) with Lv 95–99 monsters. It keeps the festivals' waves, boss schedule and
// fixed difficulty, one step above the Ice Dungeon. The engine reads this definition through
// standalone-festivals.js; docs/new-year-festival.md explains the design.
import { ICE_GEAR, ICE_STAGE } from "../../standalone-ice-dungeon.js";
import { TURTLE_GEAR } from "../../standalone-turtle-island.js";
import { NEW_YEAR_BALL_CARDS } from "./cards.js";
import { NEW_YEAR_MONSTERS, NEW_YEAR_PETS, NEW_YEAR_TRAITS, newYearMoves } from "./monsters.js";
import { MIDNIGHT, NEW_YEAR_CUES, applyNewYearSky } from "./sky.js";
import { NEW_YEAR_ITEM_NAMES, NEW_YEAR_TRANSLATIONS, NEW_YEAR_WIKI } from "./texts.js";

const STAGE = "newyear", MAP = "ama_fild01";

// The other festivals' waves with Amatsu's residents. The last one is the crowd that counts down.
const waves = [
  { from: 0, to: 90, pool: ["karakasa", "increase_soil"], perSecond: 1.2, maxAlive: 55 },
  { from: 90, to: 180, pool: ["karakasa", "increase_soil", "poison_toad"], perSecond: 2, maxAlive: 97 },
  { from: 180, to: 330, pool: ["increase_soil", "poison_toad", "blazzer", "antique_firelock"], perSecond: 2.8, maxAlive: 138 },
  { from: 330, to: 540, pool: ["poison_toad", "blazzer", "antique_firelock", "amatsu_kapha"], perSecond: 3.6, maxAlive: 193 },
  { from: 540, to: 720, pool: ["blazzer", "amatsu_kapha", "antique_firelock", "karakasa"], perSecond: 4.6, maxAlive: 248 },
  { from: 720, to: 1020, pool: ["amatsu_kapha", "blazzer", "poison_toad", "antique_firelock", "increase_soil"], perSecond: 7.7, maxAlive: 358 },
];
const bosses = [
  { t: 150, id: "miyabi_ningyo" }, { t: 300, id: "shinobi" }, { t: 450, id: "tengu" }, { t: 600, id: "event_ricecake" },
  { t: MIDNIGHT, id: "kasa" },
];
// The Samurai Specter may follow the firebird: always in a party, and in solo by chance or with an amulet.
const rare = { id: "incantation_samurai", t: MIDNIGHT + 6, chance: .2 };

// Kept mutable like the engine's own stage scripts.
export const NEW_YEAR_SCRIPT = {
  map: MAP, bgm: "new_year", waves, runLength: 1020, mvpTime: 180, season: true,
  // As much EXP per minute as the Nameless Island Abbey (Lv 95–99) at the same difficulty, set before the last 15% HP.
  jobCap: 100, jobExp: 4, mobExp: 4,
  // The foot of the bridge to the lake shrine, between its stone lanterns, in GAT cells of the cropped map.
  start: [140, 189],
  bosses, rare, bossLull: 15,
  ramp: { hp: .104, damage: .3, gems: .25, full: 450, early: { hp: .24, until: 60 } },
  // Above the Ice Dungeon: 16% more damage and 25% more HP, plus another 15% HP after the first playtests.
  mobCurve: { ...ICE_STAGE.mobCurve, mult: ICE_STAGE.mobCurve.mult * 1.16, hpMult: ICE_STAGE.mobCurve.hpMult * 1.25 * 1.15 / 1.16 },
  bossHp: Object.fromEntries([...bosses, rare].map(({ id }) => [id, NEW_YEAR_MONSTERS.find(def => def.id === id).hp])),
  mobDmg: .75, gemExp: .42,
};

// Each regular drops the tables of the Ice Dungeon and Turtle Island monsters closest to its role.
const GEAR = {
  karakasa: ICE_GEAR.siroma, increase_soil: ICE_GEAR.cave_snowier, poison_toad: TURTLE_GEAR.island_rabbit,
  blazzer: TURTLE_GEAR.heater, antique_firelock: ICE_GEAR.cave_gazeti, amatsu_kapha: ICE_GEAR.sasquatch,
};
export const NEW_YEAR_GEAR_DROPS = Object.freeze(Object.fromEntries(Object.entries(GEAR)
  .map(([id, rows]) => [id, Object.freeze(rows.map(row => Object.freeze({ ...row })))])));

// Crafted from fragments and carried into a solo run: one is used, and the samurai shows up.
const charm = Object.freeze({ item: 6499, used: "{name} lleva un amuleto del santuario.", costs: Object.freeze({ 6: 20, 7: 10, 8: 5 }), chance: 1 });

const cosmetics = (ball, slots) => Object.entries(slots).flatMap(([slot, ids]) => ids.map(id => Object.freeze({ id, slot, ball })));

export const NEW_YEAR = Object.freeze({
  id: "new-year", stage: STAGE, map: MAP, mapName: "Campos de Amatsu", script: NEW_YEAR_SCRIPT, traits: NEW_YEAR_TRAITS,
  entry: Object.freeze({ id: STAGE, name: "Festival de Año Nuevo", place: "Amatsu", levels: "95–99", tier: 4, gsMin: 0 }),
  npc: Object.freeze({ id: "new-year", sprite: "npc_shrine_maiden", name: "Doncella del santuario", talk: "Hablar con la doncella del santuario", x: 517, y: 150, dir: 0 }),
  // Gacha balls continue after the Snow Festival's 3–5. The four minibosses give the wish capsule.
  balls: Object.freeze([
    Object.freeze({ index: 6, item: 14712, fragment: 12311, name: "Cápsula de los deseos", glow: 0xff9ec8 }),
    Object.freeze({ index: 7, item: 14408, fragment: 12018, name: "Cápsula de Año Nuevo", glow: 0xffd45e }),
    Object.freeze({ index: 8, item: 22891, fragment: 7023, name: "Cápsula sellada", glow: 0x7fe0c4 }),
  ]),
  ballBosses: Object.freeze({ miyabi_ningyo: 6, shinobi: 6, tengu: 6, event_ricecake: 6, kasa: 7, incantation_samurai: 8 }),
  ballCards: NEW_YEAR_BALL_CARDS,
  cosmetics: Object.freeze([
    ...cosmetics(6, { head_top: [20262, 5458, 5575, 5673, 5768, 18834, 19804, 20284], head_low: [18712] }),
    ...cosmetics(7, { head_top: [18940, 19806, 5069], head_mid: [5933, 20047], head_low: [19112] }),
    ...cosmetics(8, { head_top: [18661, 5502], head_low: [5767] }),
  ]),
  charm,
  // The samurai rises from a ring of spirit fire.
  ritual: Object.freeze({ tint: [.45, .95, .8], fx: "dark", burst: "holy",
    start: "Una hoja maldita sale de su vaina…", done: "¡Ha llegado el Samurai Specter!" }),
  pets: NEW_YEAR_PETS,
  itemNames: NEW_YEAR_ITEM_NAMES,
  ballSource: "Sale en: {ball}. Ábrela con la doncella del santuario de la plaza.",
  fragmentSource: "Sale al repetir un cosmético en la gacha de la doncella del santuario.",
  // The shrine maiden's panel: the Festival Host's gacha and collection, for these balls only.
  panel: Object.freeze({
    theme: "new-year", balls: Object.freeze([6, 7, 8]), stock: charm.item, costs: charm.costs,
    stockChance: charm.chance, rareChance: rare.chance,
    title: "Festival de Año Nuevo", subtitle: "Temporada de Año Nuevo · Amatsu",
    hint: "Cada premio da un cosmético de su colección. Un cosmético repetido da un fragmento, que se guarda en tu cuenta.",
    stockTab: "Amuleto", stockName: "Amuleto del santuario", stockLight: "Llevar el amuleto",
    stockMade: "+{n} amuleto", fragments: "Fragmentos: con ellos se hace un amuleto del santuario",
    stockHint: "Lleva el amuleto con el check de encima de Jugar: se gasta uno al entrar y el Samurai Specter sale en el {p} de las partidas (sin amuleto, en el {q}). En grupo no hace falta: sale siempre y no se gasta amuleto.",
  }),
  moves: newYearMoves,
  sky: applyNewYearSky,
  cues: NEW_YEAR_CUES,
  wiki: NEW_YEAR_WIKI,
});

export const newYear = {
  id: "new-year", apiVersion: 1, monsters: NEW_YEAR_MONSTERS, translations: NEW_YEAR_TRANSLATIONS, gearDrops: NEW_YEAR_GEAR_DROPS,
};
