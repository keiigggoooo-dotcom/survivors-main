// Turtle Island (tur_dun01), the expedition after Sphinx Dungeon B5. The whole island
// is open, from the pier in the south to the mouth of the cave in the north.
export const TURTLE_ID = "tur_dun01";
export const TURTLE_NAME = "Isla Tortuga";
export const TURTLE_HINT = "El General Tortuga gira en su caparazón y embiste tres veces en triángulo: entra en el centro del triángulo.";

// The Spring Rabbit and the Dragon Tail reuse the sheets of the festival boss and the
// Payon monster under their own combat IDs, so those stages keep their stats.
export const TURTLE_MONSTERS = [
  { id: "island_rabbit", name: "Island Spring Rabbit", sprite: "spring_rabbit", level: 84, hp: 5000, speed: 118, damage: 47, exp: 25, radius: 17 },
  { id: "pest", name: "Pest", level: 84, hp: 4600, speed: 124, damage: 46, exp: 25, radius: 15 },
  { id: "island_dragon_tail", name: "Island Dragon Tail", sprite: "dragon_tail", level: 85, hp: 4800, speed: 128, damage: 48, exp: 26, radius: 15 },
  { id: "permeter", name: "Permeter", level: 85, hp: 5300, speed: 104, damage: 49, exp: 26, radius: 18 },
  { id: "solider", name: "Solider", level: 86, hp: 5800, speed: 100, damage: 52, exp: 27, radius: 18 },
  { id: "heater", name: "Heater", level: 87, hp: 4700, speed: 98, damage: 48, exp: 28, radius: 18,
    ranged: { range: 340, cd: 4.4, warn: 0, windup: .35, radius: 0, fx: "fx_fireball", arrow: 380 } },
  { id: "freezer", name: "Freezer", level: 88, hp: 4_300_000, speed: 118, damage: 162, exp: 2150, radius: 34, scale: 1.6, boss: "mini" },
  { id: "assulter", name: "Assulter", level: 89, hp: 5_200_000, speed: 130, damage: 185, exp: 2650, radius: 34, scale: 1.6, boss: "mini" },
  { id: "turtle_general", name: "Turtle General", level: 90, hp: 12_500_000, speed: 126, damage: 245, exp: 6800, radius: 40, scale: 1.6, boss: "mvp", lootRolls: 2,
    preload: ["fx_waterball"] },
];

export const TURTLE_TRAITS = {
  island_rabbit: ["brute", "earth", "medium"], island_dragon_tail: ["insect", "wind", "medium"],
  pest: ["brute", "shadow", "small"], permeter: ["brute", "neutral", "medium"],
  solider: ["brute", "earth", "medium"], heater: ["brute", "fire", "medium"],
  freezer: ["brute", "water", "medium"], assulter: ["demihuman", "wind", "medium"],
  turtle_general: ["brute", "earth", "large"],
};

export const TURTLE_STAGE = {
  map: TURTLE_ID, bgm: TURTLE_ID, runLength: 720, mvpTime: 180, jobCap: 100, jobExp: 4, mobExp: 4.2,
  syncWaveStats: true,
  // The beach by the pier, in north-up GAT cells. The island is large, so every boss,
  // the Turtle General too, appears near the heroes.
  start: [154, 254],
  waves: [
    { from: 0, to: 90, pool: ["island_rabbit", "island_dragon_tail", "pest", "permeter"], perSecond: 1.5, maxAlive: 66 },
    { from: 90, to: 180, pool: ["island_rabbit", "island_dragon_tail", "pest", "permeter", "solider"], perSecond: 2.2, maxAlive: 104 },
    { from: 180, to: 360, pool: ["island_rabbit", "island_dragon_tail", "permeter", "solider", "pest", "heater"], perSecond: 3, maxAlive: 150 },
    { from: 360, to: 480, pool: ["solider", "heater", "permeter", "solider", "island_rabbit", "island_dragon_tail"], perSecond: 4, maxAlive: 205 },
    { from: 480, to: 720, pool: ["solider", "permeter", "heater", "solider", "pest", "island_rabbit", "island_dragon_tail"], perSecond: 4.75, maxAlive: 230 },
  ],
  bosses: [{ t: 180, id: "freezer" }, { t: 360, id: "assulter" }, { t: 540, id: "turtle_general" }],
  // One step above the Sphinx: 25% more HP and 16% more damage. `mult` raises both, `hpMult` only the HP.
  mobCurve: { like: "payon_cave", mult: 1.3 * 1.15 * 1.1 * 1.12 ** 11.25 * 1.16, hpMult: 1.1 ** 3.6 * 1.25 / 1.16 },
  ramp: { hp: .104, damage: .3, gems: .25, full: 450, early: { hp: .24, until: 60 } },
  climb: 2.059, hpClimb: 2.091, mobHp: .791, mobAtk: .857, mobDmg: .75, gemExp: 1.38,
};

// Weapons that only the Biolab dropped until now, one for most classes, with shoes and
// headgear that Glast Heim, the Abyss Lake and the Sphinx do not drop.
export const TURTLE_GEAR = {
  island_rabbit: [{ id: 2406, rate: 25 }, { id: 2504, rate: 15 }, { id: 2262, rate: 15 }],
  island_dragon_tail: [{ id: 2505, rate: 25 }, { id: 2608, rate: 15 }],
  pest: [{ id: 1228, rate: 25 }, { id: 2607, rate: 15 }],
  permeter: [{ id: 1718, rate: 25 }, { id: 2411, rate: 15 }, { id: 1408, rate: 25 }],
  solider: [{ id: 1377, rate: 25 }, { id: 2411, rate: 15 }, { id: 1302, rate: 25 }],
  // 13104 is the only pistol with stats, so the prison drops it too.
  heater: [{ id: 13104, rate: 25 }, { id: 1258, rate: 25 }, { id: 1909, rate: 15 }, { id: 1958, rate: 15 }],
  freezer: [{ id: 1256, rate: 200 }, { id: 1613, rate: 200 }, { id: 2607, rate: 100 }, { id: 1302, rate: 100 }, { id: 1408, rate: 100 }],
  assulter: [{ id: 1734, rate: 200 }, { id: 1812, rate: 200 }, { id: 13001, rate: 150 }, { id: 13104, rate: 150 }],
  turtle_general: [{ id: 1370, rate: 200 }, { id: 1528, rate: 200 }, { id: 13156, rate: 150 }, { id: 2235, rate: 100 }, { id: 2262, rate: 50 }],
};

// The borrowed sheets keep their original cards.
export function linkTurtleDrops(drops) {
  drops.island_rabbit = 4227;
  drops.island_dragon_tail = 4178;
}

// The Turtle General spins in its shell along a triangle. Every charge is drawn
// before the first one starts, and the inside of the triangle stays safe.
export const SHELL_SPIN = Object.freeze({ legs: 3, reach: 430, width: 84, warning: 1300, leg: 420, damage: 7, minimum: 130 });
// `lengthOf(x, y, angle, reach)` cuts a charge at the walls. A charge that would end at
// once turns the other way.
export function shellSpinPath({ x, y }, angle, side, lengthOf) {
  const { legs, reach, minimum } = SHELL_SPIN, turn = Math.PI * 2 / legs, path = [];
  for (let i = 0; i < legs; i++) {
    let len = lengthOf(x, y, angle, reach);
    if (i && len < minimum) {
      const other = angle - side * turn * 2, room = lengthOf(x, y, other, reach);
      if (room > len) { angle = other; len = room; side = -side; }
    }
    path.push({ x, y, ang: angle, len });
    x += Math.cos(angle) * len;
    y += Math.sin(angle) * len;
    angle += side * turn;
  }
  return path;
}

// The Assulter leaps straight back, or slants off when a wall is close behind it.
export const BACK_SLIDE = Object.freeze({ reach: 300, minimum: 180, time: .3 });
export function backSlide(away, lengthOf, minimum) {
  let best = [away, 0];
  for (const turn of [0, .6, -.6, 1.2, -1.2]) {
    const len = lengthOf(away + turn);
    if (len > best[1]) best = [away + turn, len];
    if (best[1] >= minimum) break;
  }
  return best;
}
// The Turtle General's Weapon Break: the share of damage lost, and for how long.
export const WEAPON_BREAK = Object.freeze({ damage: .3, seconds: 6 });

// Critical hits, health and physical damage. Every effect already exists on other cards.
export function registerTurtleCards(define, { str, int, vit, physicalDamage, crit, hp, armor }) {
  define(4305, "turtle_general", "weapon", [physicalDamage(.12)]);
  define(4246, "assulter", "weapon", [str(2), crit(.06)]);
  define(4319, "freezer", "shoes", [hp(100)]);
  define(4331, "heater", "accessory", [crit(.04)]);
  define(4220, "solider", "armor", [armor(3), vit(1)]);
  define(4311, "permeter", "headgear", [armor(2)]);
  define(4315, "pest", "armor", [int(2), hp(40)]);
}

const names = {
  [TURTLE_NAME]: ["Turtle Island", "烏龜島", "Ilha das Tartarugas", "タートルアイランド"],
  "Del muelle a la cueva": ["From the pier to the cave", "從碼頭到洞窟入口", "Do píer à caverna", "船着場から洞窟まで"],
  [TURTLE_HINT]: [
    "The Turtle General spins in its shell and charges three times along a triangle: step inside the triangle.",
    "烏龜將軍會縮進殼裡，沿三角形連撞三次：站進三角形的內側就能躲開。",
    "O General Tartaruga gira no casco e investe três vezes em triângulo: entre no centro do triângulo.",
    "タートルジェネラルは甲羅に籠もり、三角形に三回突進する。三角形の内側に入ろう。",
  ],
  "Island Spring Rabbit": ["Spring Rabbit", "彈簧兔", "Coelho da Primavera", "スプリングラビット"],
  "Island Dragon Tail": ["Dragon Tail", "刺尾蜻蜓", "Dragon Tail", "ドラゴンテイル"],
  Pest: ["Pest", "單眼蟲", "Pest", "ペスト"],
  Permeter: ["Permeter", "果樹龜", "Permeter", "パーメットタートル"],
  Solider: ["Solider", "岩石龜", "Solider", "ソリッドタートル"],
  Heater: ["Heater", "火焰龜", "Heater", "ヒートタートル"],
  Freezer: ["Freezer", "水靈龜", "Freezer", "フリーズタートル"],
  Assulter: ["Assulter", "風靈龜", "Assulter", "アサルトタートル"],
  "Turtle General": ["Turtle General", "烏龜將軍", "General Tartaruga", "タートルジェネラル"],
  "Saeta de hielo": ["Cold Bolt", "冰箭術", "Lanças de Gelo", "コールドボルト"],
  "Buceo glacial": ["Frost Diver", "冰凍術", "Rajada Congelante", "フロストダイバー"],
  "Buceo glacial triple": ["Triple Frost Diver", "三重冰凍術", "Rajada Congelante Tripla", "三連フロストダイバー"],
  "Ataque de agua": ["Water Attack", "水屬性攻擊", "Ataque de Água", "水属性攻撃"],
  "Traslación corporal": ["Snap", "弓身彈影", "Passo Etéreo", "残影"],
  "Ataque de viento": ["Wind Attack", "風屬性攻擊", "Ataque de Vento", "風属性攻撃"],
  "Salto atrás": ["Back Slide", "後退迴避", "Recuar", "バックステップ"],
  "Caparazón giratorio": ["Spinning Shell", "龜甲迴旋", "Casco Giratório", "回転甲羅"],
  "Bola de agua": ["Water Ball", "水球術", "Esfera d'Água", "ウォーターボール"],
  "Golpe de tierra aturdidor": ["Stunning Earth Attack", "大地暈眩擊", "Golpe de Terra Atordoante", "大地のスタン攻撃"],
  "Romper arma": ["Weapon Break", "破壞武器", "Quebrar Arma", "ウェポンブレイク"],
  "¡Arma rota! Infliges un 30% menos de daño durante 6 s": ["Weapon broken! You deal 30% less damage for 6 s",
    "武器被破壞！6 秒內造成的傷害 -30%", "Arma quebrada! Você causa 30% menos dano por 6 s", "武器破壊！6秒間与ダメージ-30%"],
  "Guardia de caparazones": ["Shell Guard", "龜甲衛隊", "Guarda dos Cascos", "甲羅の衛兵"],
};
const languages = { en: 0, "zh-TW": 1, "pt-BR": 2, ja: 3 };
export function turtleText(lang, key) {
  return Object.hasOwn(names, key) ? names[key][languages[lang]] : undefined;
}
