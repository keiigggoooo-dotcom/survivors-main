// The ice field of Ice Dungeon 3F (ice_dun03), the expedition after Turtle Island. The
// narrow ring in the middle of the native map is frozen over into one open field, about
// half the size of Turtle Island (scripts/build-ice-dungeon-map.py).
import { TURTLE_STAGE } from "./standalone-turtle-island.js";

export const ICE_ID = "ice_dun03";
export const ICE_NAME = "Cueva de Hielo";
export const ICE_HINT = "El copo de nieve de Ktullanux estalla dos veces: colócate entre sus brazos y cambia de hueco, porque el segundo copo sale girado.";

// Snowier and the Ice Titan reuse the sheets of the Snow Festival bosses under their own
// combat IDs, and Gazeti returns as a miniboss, so every encounter keeps its own stats.
export const ICE_MONSTERS = [
  { id: "siroma", name: "Siroma", level: 90, hp: 4600, speed: 122, damage: 47, exp: 27, radius: 15 },
  { id: "cave_snowier", name: "Cave Snowier", sprite: "snowier", level: 92, hp: 5400, speed: 116, damage: 51, exp: 28, radius: 18 },
  { id: "cave_gazeti", name: "Cave Gazeti", sprite: "gazeti", level: 94, hp: 4700, speed: 98, damage: 49, exp: 29, radius: 18,
    ranged: { range: 340, cd: 4.4, warn: 0, windup: .35, radius: 0, fx: "fx_arrow", arrow: 420 } },
  { id: "sasquatch", name: "Sasquatch", level: 94, hp: 6600, speed: 92, damage: 56, exp: 32, radius: 22 },
  { id: "cave_titan", name: "Cave Ice Titan", sprite: "ice_titan", level: 94, hp: 5_400_000, speed: 108, damage: 185, exp: 2650, radius: 40, scale: 1.6, boss: "mini" },
  { id: "gazeti", name: "Gazeti", level: 94, hp: 6_500_000, speed: 116, damage: 211, exp: 3250, radius: 34, scale: 1.7, boss: "mini" },
  { id: "ktullanux", name: "Ktullanux", level: 95, hp: 15_600_000, speed: 126, damage: 280, exp: 8300, radius: 44, scale: 1.4, boss: "mvp", lootRolls: 2 },
];

export const ICE_TRAITS = {
  siroma: ["formless", "water", "small"], cave_snowier: ["formless", "water", "medium"],
  cave_gazeti: ["demon", "water", "medium"], cave_titan: ["formless", "water", "large"],
  sasquatch: ["brute", "neutral", "large"], gazeti: ["demon", "water", "medium"],
  ktullanux: ["brute", "water", "large"],
};

export const ICE_STAGE = {
  ...TURTLE_STAGE,
  map: ICE_ID, bgm: ICE_ID, mobExp: 4.6,
  // The south of the field, in local north-up GAT cells.
  start: [66, 100],
  waves: [
    { from: 0, to: 90, pool: ["siroma", "cave_snowier", "siroma"], perSecond: 1.5, maxAlive: 66 },
    { from: 90, to: 180, pool: ["siroma", "cave_snowier", "cave_gazeti"], perSecond: 2.2, maxAlive: 104 },
    { from: 180, to: 360, pool: ["siroma", "cave_snowier", "cave_gazeti", "cave_snowier"], perSecond: 3, maxAlive: 150 },
    { from: 360, to: 480, pool: ["cave_snowier", "sasquatch", "siroma", "cave_gazeti"], perSecond: 4, maxAlive: 205 },
    { from: 480, to: 720, pool: ["sasquatch", "cave_snowier", "cave_gazeti", "cave_snowier", "siroma"], perSecond: 4.75, maxAlive: 230 },
  ],
  bosses: [{ t: 180, id: "cave_titan" }, { t: 360, id: "gazeti" }, { t: 540, id: "ktullanux" }],
  // One step above Turtle Island: 25% more HP and 16% more damage.
  mobCurve: { ...TURTLE_STAGE.mobCurve, mult: TURTLE_STAGE.mobCurve.mult * 1.16, hpMult: TURTLE_STAGE.mobCurve.hpMult * 1.25 / 1.16 },
};

// The Biolab weapons that Turtle Island leaves out, with the hats, shoes and armor of the Clock Tower.
export const ICE_GEAR = {
  siroma: [{ id: 1805, rate: 25 }, { id: 2260, rate: 15 }],
  cave_snowier: [{ id: 1525, rate: 25 }, { id: 2252, rate: 15 }],
  cave_gazeti: [{ id: 13303, rate: 25 }, { id: 2419, rate: 10 }],
  sasquatch: [{ id: 1254, rate: 25 }, { id: 2324, rate: 15 }],
  cave_titan: [{ id: 1813, rate: 200 }, { id: 13046, rate: 200 }, { id: 2419, rate: 100 }],
  gazeti: [{ id: 1724, rate: 200 }, { id: 13160, rate: 200 }, { id: 2252, rate: 100 }],
  ktullanux: [{ id: 1262, rate: 200 }, { id: 1557, rate: 200 }, { id: 1612, rate: 150 }, { id: 2246, rate: 100 }],
};

// Every borrowed sheet keeps its original card.
export function linkIceDrops(drops) {
  drops.cave_snowier = 4415;
  drops.cave_titan = 4417;
  drops.cave_gazeti = 4418;
}

// The Ice Titan strikes one side of itself and then the other. As with the snowflake,
// the second warning starts when the first one strikes.
export const TWIN_FISTS = Object.freeze({ reach: 250, warning: 1000, interval: 1, damage: 4 });
// It slams down on its target, and then a shock wave runs outwards. The middle is safe from the wave.
export const QUAKE_SLAM = Object.freeze({ radius: 115, warning: 1000, damage: 4.5, reach: 270, wave: 900, waveDamage: 3 });
// Three rifts open one after another, and each runs to where its target stands at that moment.
export const ICE_RIFTS = Object.freeze({ count: 3, reach: 560, width: 84, warning: 950, interval: .6, damage: 3.5 });
// Ktullanux's Storm Gust: a hero hit three times by one cast freezes, so keep walking.
export const STORM_GUST = Object.freeze({ count: 8, radius: 74, warning: 1100, interval: .2, spread: 240, damage: 4,
  slow: .55, slowSeconds: 2, freezeHits: 3, freezeSeconds: 3 });
// Ktullanux's snowflake: six arms, each with a pair of side branches. The second flake
// is turned half a step, so its arms cover the gaps of the first one. Its warning starts
// when the first flake bursts: both at once would paint the whole floor red.
export const SNOWFLAKE = Object.freeze({ arms: 6, reach: 540, width: 60, warning: 1200, interval: 1.2, damage: 7,
  branchAt: .62, branch: 130, branchWidth: 44, turn: Math.PI / 3 });
export function snowflakes(center) {
  const step = Math.PI * 2 / SNOWFLAKE.arms;
  return [0, .5].map(shift => Array.from({ length: SNOWFLAKE.arms }, (_, i) => center + (i + shift) * step));
}
// The branches of an arm that is `len` long. An arm cut short by the cliff has none.
export function snowflakeBranches({ x, y, ang, len }) {
  const { reach, branchAt, branch, branchWidth, turn } = SNOWFLAKE, at = reach * branchAt;
  if (len < at) return [];
  return [-turn, turn].map(side => ({ x: x + Math.cos(ang) * at, y: y + Math.sin(ang) * at, ang: ang + side, reach: branch, w: branchWidth }));
}

// Intelligence, cooldowns and toughness, after the physical cards of the last two stages.
export function registerIceCards(define, { int, dex, vit, haste, hp }) {
  define(4419, "ktullanux", "armor", [int(4), haste(.06)]);
  define(4418, "gazeti", "accessory", [dex(2), haste(.03)]);
  define(4416, "siroma", "accessory", [int(3)]);
  define(4216, "sasquatch", "armor", [vit(2), hp(60)]);
}

const names = {
  [ICE_NAME]: ["Ice Dungeon", "冰之洞窟", "Caverna de Gelo", "氷の洞窟"],
  "Campo helado": ["Frozen Field", "冰封大廳", "Campo Congelado", "氷原"],
  [ICE_HINT]: [
    "Ktullanux's snowflake bursts twice: stand between its arms, then change gaps, because the second flake is turned.",
    "水晶龍的雪花會爆開兩次：站在雪花的枝條之間，再換到旁邊的空隙，因為第二片會轉一個角度。",
    "O floco de neve de Ktullanux explode duas vezes: fique entre os braços e troque de vão, pois o segundo floco sai girado.",
    "クトルラナックスの雪の結晶は二度弾ける。枝の間に立ち、二度目は向きが変わるので隣の隙間へ移ろう。",
  ],
  Siroma: ["Siroma", "小雪獸", "Siroma", "シロマ"],
  "Cave Snowier": ["Snowier", "雪獸", "Snowier", "スノーアー"],
  "Cave Gazeti": ["Gazeti", "蓋俄斯提", "Gazeti", "ガジェティ"],
  "Cave Ice Titan": ["Ice Titan", "冰巨人", "Titã de Gelo", "アイスタイタン"],
  Sasquatch: ["Sasquatch", "雪熊", "Sasquatch", "サスカッチ"],
  Gazeti: ["Gazeti", "蓋俄斯提", "Gazeti", "ガジェティ"],
  Ktullanux: ["Ktullanux", "水晶龍", "Ktullanux", "クトルラナックス"],
  "Puños alternos": ["Twin Fists", "左右重拳", "Punhos Alternados", "左右の鉄拳"],
  "Aplastamiento glacial": ["Quake Slam", "震地砸擊", "Golpe Sísmico", "大地の一撃"],
  "Grietas de hielo": ["Ice Rifts", "冰刺地裂", "Fendas de Gelo", "氷の地割れ"],
  "Rugido del titán": ["Titan's Roar", "巨人怒吼", "Rugido do Titã", "巨人の咆哮"],
  "Flechas congelantes": ["Freezing Arrows", "冰凍箭", "Flechas Congelantes", "フリージングアロー"],
  "Lluvia de carámbanos": ["Icicle Rain", "冰柱雨", "Chuva de Estalactites", "つららの雨"],
  "Copo de nieve": ["Snowflake", "冰晶雪花", "Floco de Neve", "雪の結晶"],
  "Tormenta de nieve": ["Storm Gust", "暴風雪", "Nevasca", "ストームガスト"],
  "Congelación (3 s)": ["Frozen (3 s)", "凍結（3 秒）", "Congelado (3 s)", "凍結（3秒）"],
  "Aleta glacial": ["Glacial Sweep", "冰霜橫掃", "Varrida Glacial", "氷河の一薙ぎ"],
  "Cero absoluto": ["Absolute Zero", "絕對零度", "Zero Absoluto", "絶対零度"],
};
const languages = { en: 0, "zh-TW": 1, "pt-BR": 2, ja: 3 };
export function iceText(lang, key) {
  return Object.hasOwn(names, key) ? names[key][languages[lang]] : undefined;
}
