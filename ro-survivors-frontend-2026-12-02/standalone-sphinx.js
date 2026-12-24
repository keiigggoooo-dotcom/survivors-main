// The Pharaoh's chamber in the middle of Sphinx Dungeon B5 (in_sphinx5), the
// expedition after the Glast Heim Underprison. A gallery runs around the inner
// hall, and a ramp from the north leads down to the throne.
export const SPHINX_ID = "in_sphinx5";
export const SPHINX_NAME = "Mazmorra de la Esfinge B5";
export const SPHINX_HINT = "Colócate entre los rayos de sol del Faraón y cambia de hueco: la segunda ráfaga cubre los de la primera.";

export const SPHINX_MONSTERS = [
  { id: "zerom", name: "Zerom", level: 76, hp: 4700, speed: 106, damage: 45, exp: 23, radius: 17 },
  { id: "requiem", name: "Requiem", level: 77, hp: 4900, speed: 118, damage: 47, exp: 24, radius: 17 },
  { id: "pasana", name: "Pasana", level: 78, hp: 5300, speed: 114, damage: 50, exp: 25, radius: 18 },
  { id: "marduk", name: "Marduk", level: 79, hp: 4500, speed: 98, damage: 47, exp: 26, radius: 19,
    ranged: { range: 340, cd: 4.4, warn: 0, windup: .35, radius: 0, fx: "fx_fireball", arrow: 380 } },
  { id: "minorous", name: "Minorous", level: 80, hp: 3_400_000, speed: 120, damage: 142, exp: 1750, radius: 34, scale: 1.6, boss: "mini" },
  { id: "anubis", name: "Anubis", level: 82, hp: 4_200_000, speed: 122, damage: 162, exp: 2150, radius: 34, scale: 1.5, boss: "mini" },
  { id: "pharaoh", name: "Pharaoh", level: 84, hp: 10_000_000, speed: 132, damage: 215, exp: 5600, radius: 38, scale: 1.6, boss: "mvp", lootRolls: 2 },
];

export const SPHINX_TRAITS = {
  zerom: ["demihuman", "fire", "medium"], requiem: ["demihuman", "shadow", "medium"],
  pasana: ["demihuman", "fire", "medium"], marduk: ["demihuman", "fire", "large"],
  minorous: ["brute", "fire", "large"],
  anubis: ["demihuman", "undead", "large"], pharaoh: ["demihuman", "shadow", "large"],
};

export const SPHINX_STAGE = {
  // The extracted client has no music, so the chamber shares the Pyramid's theme.
  map: SPHINX_ID, bgm: "glast", runLength: 720, mvpTime: 180, jobCap: 100, jobExp: 4, mobExp: 3.8,
  syncWaveStats: true,
  // The impact of the Pharaoh's eclipse, borrowed from the Pyramid.
  preload: ["fx_pyramid_blackbubble"],
  // The north door of the chamber and the throne at the foot of the ramp, in
  // local north-up GAT cells.
  start: [54, 18], mvpAt: [54, 50],
  waves: [
    { from: 0, to: 90, pool: ["zerom", "requiem", "zerom"], perSecond: 1.5, maxAlive: 66 },
    { from: 90, to: 180, pool: ["zerom", "requiem", "pasana"], perSecond: 2.2, maxAlive: 104 },
    { from: 180, to: 360, pool: ["requiem", "pasana", "zerom", "marduk"], perSecond: 3, maxAlive: 150 },
    { from: 360, to: 480, pool: ["pasana", "marduk", "requiem", "pasana"], perSecond: 4, maxAlive: 205 },
    { from: 480, to: 720, pool: ["pasana", "requiem", "marduk", "pasana", "requiem"], perSecond: 4.75, maxAlive: 230 },
  ],
  bosses: [{ t: 180, id: "minorous" }, { t: 360, id: "anubis" }, { t: 540, id: "pharaoh" }],
  // This stage spans eight levels, not four, so its monsters stand more than one step above the
  // Underprison: about 37% more HP and 29% more damage. `mult` raises both, `hpMult` only the HP.
  mobCurve: { like: "payon_cave", mult: 1.3 * 1.15 * 1.1 * 1.12 ** 11.25, hpMult: 1.1 ** 3.6 },
  ramp: { hp: .104, damage: .3, gems: .25, full: 450, early: { hp: .24, until: 60 } },
  climb: 2.059, hpClimb: 2.091, mobHp: .791, mobAtk: .857, mobDmg: .75, gemExp: 1.38,
};

// Body armor, shields, belts and physical weapons that Glast Heim and the Abyss Lake do not drop.
// Pasana carries the ninja gear: the Huuma Shuriken otherwise only drops from one Biolab boss.
// The Pharaoh brings the Diary, a book for sages and priests that no other monster drops.
export const SPHINX_GEAR = {
  zerom: [{ id: 1234, rate: 30 }, { id: 2627, rate: 15 }],
  requiem: [{ id: 13151, rate: 30 }, { id: 2314, rate: 15 }],
  pasana: [{ id: 1711, rate: 25 }, { id: 13011, rate: 25 }, { id: 13301, rate: 15 }],
  marduk: [{ id: 1524, rate: 30 }, { id: 2110, rate: 15 }],
  minorous: [{ id: 1355, rate: 200 }, { id: 2316, rate: 150 }, { id: 2627, rate: 100 }],
  anubis: [{ id: 1466, rate: 250 }, { id: 1809, rate: 200 }, { id: 2107, rate: 150 }, { id: 1234, rate: 100 }],
  pharaoh: [{ id: 1558, rate: 250 }, { id: 1163, rate: 200 }, { id: 2115, rate: 150 }, { id: 2316, rate: 100 }],
};

// Two volleys of sunlight leave the Pharaoh: the second one shines through the
// middle of the gaps left by the first.
export const SUN_RAYS = Object.freeze({ count: 6, reach: 560, width: 68, warning: 1350, interval: .75, damage: 2.3 });
export function sunRayVolleys(center) {
  const step = Math.PI * 2 / SUN_RAYS.count;
  return [0, .5].map(shift => Array.from({ length: SUN_RAYS.count }, (_, i) => center + (i + shift) * step));
}

// Cards: attack for weapons and protection for most of the rest. Zerom keeps its original DEX,
// and the Pharaoh shortens cooldowns in place of its original SP discount.
export function registerSphinxCards(define, { str, dex, vit, haste, armor, damageReduction, extra, text }) {
  const percent = amount => Math.round(amount * 100) + "%";
  const physicalDamage = extra("physicalDamage", amount => text(
    `Daño físico +${percent(amount)}`, `Physical damage +${percent(amount)}`, `物理傷害 +${percent(amount)}`,
    `Dano físico +${percent(amount)}`, `物理ダメージ +${percent(amount)}`
  ));
  const physicalResist = extra("physicalResist", amount => text(
    `Daño físico recibido -${percent(amount)}`, `Physical damage taken -${percent(amount)}`,
    `受到的物理傷害 -${percent(amount)}`, `Dano físico recebido -${percent(amount)}`, `受ける物理ダメージ -${percent(amount)}`
  ));
  define(4148, "pharaoh", "headgear", [dex(3), haste(.06)]);
  define(4138, "anubis", "shield", [physicalResist(.10)]);
  define(4126, "minorous", "weapon", [
    str(1), extra("physicalLargeDamage", amount => text(
      `Daño físico a monstruos grandes +${percent(amount)}, jefes incluidos.`,
      `Physical damage to Large monsters +${percent(amount)}, bosses included.`,
      `對大型魔物的物理傷害 +${percent(amount)}，包含頭目。`,
      `Dano físico contra monstros Grandes +${percent(amount)}, incluindo chefes.`,
      `大型モンスターへの物理ダメージ +${percent(amount)}。ボスを含む。`
    ))(.15),
  ]);
  define(4112, "marduk", "headgear", [vit(1), damageReduction(.03)]);
  define(4104, "requiem", "weapon", [physicalDamage(.06)]);
  define(4099, "pasana", "armor", [
    armor(1), extra("fireResist", amount => text(
      `Daño de fuego recibido -${percent(amount)}`, `Fire damage taken -${percent(amount)}`,
      `受到火屬性傷害 -${percent(amount)}`, `Dano de Fogo recebido -${percent(amount)}`,
      `火属性攻撃から受けるダメージ -${percent(amount)}`
    ))(.20),
  ]);
  define(4064, "zerom", "accessory", [dex(3)]);
  // The Turtle General Card shares this bonus.
  return { physicalDamage };
}

export function sphinxCardDamage(ext, hit, { tags, size }) {
  const { physicalDamage = 0, physicalLargeDamage = 0 } = ext;
  if (!(physicalDamage || physicalLargeDamage) || hit.final || !tags?.includes("physical")) return 1;
  return (1 + physicalDamage) * (size === "large" ? 1 + physicalLargeDamage : 1);
}

const names = {
  [SPHINX_NAME]: ["Sphinx Dungeon B5", "人面獅身像 地下 5 樓", "Masmorra da Esfinge B5", "スフィンクスダンジョン B5"],
  "Cámara del Faraón": ["Pharaoh's Chamber", "法老王寢宮", "Câmara do Faraó", "ファラオの間"],
  [SPHINX_HINT]: [
    "Stand between the Pharaoh's rays of sunlight, then step across: the second volley fills the gaps of the first.",
    "站在法老王射出的日光之間，接著往旁邊移動：第二波會照向第一波的空隙。",
    "Fique entre os raios de sol do Faraó e depois mude de lugar: a segunda rajada cobre os vãos da primeira.",
    "ファラオの陽光の隙間に立ち、すぐ横へ移動しよう。二波目は一波目の隙間を照らす。",
  ],
  Zerom: ["Zerom", "傑洛米", "Zerom", "ゼロム"],
  Requiem: ["Requiem", "諾可伊", "Réquiem", "レクイエム"],
  Pasana: ["Pasana", "帕莎納", "Pasana", "パサナ"],
  Marduk: ["Marduk", "馬爾杜克", "Marduk", "マルドゥーク"],
  Minorous: ["Minorous", "米洛斯", "Minorous", "ミノタウロス"],
  Anubis: ["Anubis", "安畢斯", "Anubis", "アヌビス"],
  Pharaoh: ["Pharaoh", "法老王", "Faraó", "ファラオ"],
  "Embestida del minotauro": ["Minotaur Charge", "蠻牛衝撞", "Investida do Minotauro", "猛牛の突進"],
  "Martillazo sísmico": ["Seismic Hammer", "震地重錘", "Martelada Sísmica", "地響きの鉄槌"],
  "Derrumbe": ["Cave-in", "落石崩塌", "Desmoronamento", "崩落"],
  "Tajo del chacal": ["Jackal Slash", "胡狼橫斬", "Corte do Chacal", "ジャッカルの薙ぎ払い"],
  "Juicio de almas": ["Judgment of Souls", "靈魂審判", "Julgamento das Almas", "魂の審判"],
  "Cortejo fúnebre": ["Funeral Procession", "送葬隊伍", "Cortejo Fúnebre", "葬列"],
  "Rayos del sol": ["Rays of the Sun", "太陽神光", "Raios do Sol", "太陽の光"],
  "Maldición del Faraón": ["Pharaoh's Curse", "法老王的詛咒", "Maldição do Faraó", "ファラオの呪い"],
  "Guardia real de la Esfinge": ["Sphinx Royal Guard", "獅身像禁衛", "Guarda Real da Esfinge", "スフィンクスの近衛"],
  "Eclipse del desierto": ["Desert Eclipse", "沙漠日蝕", "Eclipse do Deserto", "砂漠の日食"],
};
const languages = { en: 0, "zh-TW": 1, "pt-BR": 2, ja: 3 };
export function sphinxText(lang, key) {
  return Object.hasOwn(names, key) ? names[key][languages[lang]] : undefined;
}
