// Nameless Island Abbey, the second large expedition, at Lv 95–99 and five steps
// above the Abyss Lake. Its three native floors (abbey01 to abbey03) share one map file, and their
// undead and demons serve Beelzebub. The run itself is in standalone-abyss-raid.js.
import { ABYSS_BOSS_HIT, ABYSS_LEVELS } from "./standalone-abyss-lake.js";

export const ABBEY_ID = "abbey_03";
export const ABBEY_NAME = "Abadía de la Isla sin Nombre";
export const ABBEY_RAID_NAME = "大型遠征・無名島修道院";
export const ABBEY_HINT = "Pégate al Obispo Caído durante su Juicio infernal. Cruza los anillos de Belcebú en cuanto estallen.";

// The floors in the shared map, in whole-map GAT cells: a square around the part that
// scripts/build-nameless-abbey-map.py places. Everyone arrives at `start`, and `gate` is
// the portal down, on the red dot of the client's own minimap.
export const ABBEY_FLOORS = Object.freeze([
  { title: "無名島修道院 1樓", name: "Abadía sin Nombre 1F", x0: 196, y0: 232, size: 160, start: [287, 298], gate: [332, 301] },
  { title: "無名島修道院 地下1樓", name: "Abadía sin Nombre B1", x0: 500, y0: 188, size: 160, start: [580, 204], gate: [579, 339] },
  { title: "無名島修道院 地下2樓", name: "Abadía sin Nombre B2", x0: 750, y0: 80, size: 70, start: [782, 109] },
].map(({ size, ...floor }) => Object.freeze({ ...floor, x1: floor.x0 + size, y1: floor.y0 + size })));

// Follow Ice Dungeon's EXP progression (+0.4 to mobExp and about 23% per boss).
export const ABBEY_MONSTERS = [
  { id: "hell_poodle", name: "Hell Poodle", level: 95, hp: 2700, speed: 162, damage: 40, exp: 30, radius: 14 },
  { id: "flame_skull", name: "Flame Skull", level: 95, hp: 3000, speed: 150, damage: 42, exp: 31, radius: 14 },
  { id: "ragged_zombie", name: "Ragged Zombie", level: 96, hp: 5700, speed: 104, damage: 52, exp: 32, radius: 19, undead: true },
  { id: "zombie_slaughter", name: "Zombie Slaughter", level: 97, hp: 6400, speed: 96, damage: 56, exp: 34, radius: 21, undead: true },
  { id: "banshee", name: "Banshee", level: 98, hp: 4300, speed: 112, damage: 49, exp: 35, radius: 18,
    ranged: { range: 340, cd: 4.4, warn: 1.3, windup: .3, radius: 50, fx: "fx_pyramid_blackbubble" } },
  { id: "necromancer", name: "Necromancer", level: 97, hp: 7_200_000, speed: 114, damage: 281, exp: 3250, radius: 62, scale: 2.6, boss: "mini", undead: true, lootRolls: 2, uniqueLoot: true },
  { id: "fallen_bishop", name: "Fallen Bishop Hibram", level: 98, hp: 8_800_000, speed: 116, damage: 322, exp: 4000, radius: 66, scale: 2.7, boss: "mini", lootRolls: 2, uniqueLoot: true },
  { id: "beelzebub", name: "Beelzebub", level: 99, hp: 17_500_000, speed: 126, damage: 381, exp: 10200, radius: 84, scale: 2.3, boss: "mvp", lootRolls: 4, uniqueLoot: true },
];

export const ABBEY_TRAITS = {
  hell_poodle: ["demon", "shadow", "small"], flame_skull: ["demon", "ghost", "small"],
  ragged_zombie: ["undead", "undead", "medium"], zombie_slaughter: ["undead", "undead", "medium"],
  banshee: ["demon", "shadow", "medium"], necromancer: ["undead", "undead", "medium"],
  fallen_bishop: ["demon", "shadow", "medium"], beelzebub: ["demon", "ghost", "large"],
};

// Beelzebub. A marked player carries the swarm for a few seconds, and a pool that
// never dries stays where it is set down. Standing in any of them costs a share of
// max HP each tick; overlapping pools do not add up.
export const SWARM_POOLS = Object.freeze({ boss: "beelzebub", first: 8, every: 15, fast: 10, below: .35, fuse: 4,
  radius: 90, max: 15, tick: .5, share: .05, slow: .3 });

// Once a floor boss falls, one hero has `secs` to reach the portal, which takes the whole
// party down after `leave` seconds. If nobody does, the expedition is lost. The radius is in
// GAT cells, and the last `warn` seconds are shown as an alarm.
export const ABBEY_GATE = Object.freeze({ secs: 90, leave: 3, radius: 2.6, warn: 15 });

export const ABBEY_STAGE = {
  // The extracted client has no music, so the abbey shares the Glast Heim theme.
  map: "nameless_abbey", bgm: "glast_heim", runLength: 720, mvpTime: 300, jobCap: 100, jobExp: 4, mobExp: 5,
  syncWaveStats: true,
  start: ABBEY_FLOORS[0].start,
  // The five-player levels are shared by every expedition with floors.
  raidLevels: ABYSS_LEVELS, raidFloors: ABBEY_FLOORS, raidBurst: "破盾失敗・詛咒爆發", raidPools: SWARM_POOLS, raidGate: ABBEY_GATE,
  areas: ABBEY_FLOORS.map(({ name, x0, y0, x1, y1 }) => ({ name, x0, y0, x1, y1 })),
  // Three minutes of monsters per floor, then up to five (mvpTime) for its boss.
  waves: [
    { from: 0, to: 90, pool: ["hell_poodle", "ragged_zombie", "hell_poodle"], perSecond: 1.5, maxAlive: 66 },
    { from: 90, to: 180, pool: ["ragged_zombie", "zombie_slaughter", "hell_poodle", "flame_skull"], perSecond: 2.2, maxAlive: 104 },
    { from: 180, to: 360, pool: ["banshee", "flame_skull", "ragged_zombie", "hell_poodle", "zombie_slaughter"], perSecond: 3, maxAlive: 150 },
    { from: 360, to: 450, pool: ["zombie_slaughter", "banshee", "flame_skull", "ragged_zombie"], perSecond: 3.9, maxAlive: 90 },
    { from: 450, to: 720, pool: ["zombie_slaughter", "ragged_zombie", "banshee", "flame_skull", "zombie_slaughter", "hell_poodle"], perSecond: 4.5, maxAlive: 100 },
  ],
  bosses: [{ t: 180, id: "necromancer" }, { t: 360, id: "fallen_bishop" }, { t: 540, id: "beelzebub" }],
  bossDmg: { necromancer: ABYSS_BOSS_HIT, fallen_bishop: ABYSS_BOSS_HIT, beelzebub: ABYSS_BOSS_HIT },
  mobCurve: { like: "payon_cave", mult: 1.3 * 1.15 * 1.1 * 1.12 ** 15, hpMult: 1.1 ** 9 },
  ramp: { hp: .104, damage: .3, gems: .25, full: 450, early: { hp: .24, until: 60 } },
  climb: 2.059, hpClimb: 2.091, mobHp: .791, mobAtk: .857, mobDmg: .75, gemExp: 1.38,
};

// The mobs carry gear that no other expedition drops. The bosses carry top rare weapons
// that few monsters have, next to the coat, horn, Infiltrator and Bloody Roar found only
// here. No item is in two tables, and one kill never drops the same item twice (uniqueLoot).
export const ABBEY_GEAR = {
  hell_poodle: [{ id: 1250, rate: 15 }, { id: 1519, rate: 15 }],
  flame_skull: [{ id: 1901, rate: 15 }, { id: 13150, rate: 15 }],
  ragged_zombie: [{ id: 1222, rate: 15 }, { id: 13006, rate: 15 }],
  zombie_slaughter: [{ id: 1124, rate: 15 }, { id: 1504, rate: 15 }],
  banshee: [{ id: 2234, rate: 15 }, { id: 1553, rate: 30 }],
  necromancer: [{ id: 1557, rate: 150 }, { id: 1613, rate: 150 }, { id: 2311, rate: 150 }],
  fallen_bishop: [{ id: 1138, rate: 150 }, { id: 1722, rate: 100 }, { id: 5013, rate: 100 }, { id: 1261, rate: 100 }],
  beelzebub: [{ id: 1265, rate: 150 }, { id: 1466, rate: 150 }, { id: 1370, rate: 150 }, { id: 13160, rate: 150 }, { id: 5038, rate: 100 }],
};

// Necromancer. Lightning falls on a grid around the target in two beats: first the
// corners and the middle, then the squares between them.
export const GRAVE_THUNDER = Object.freeze({ gap: 170, radius: 88, warning: 1300, beat: 850, damage: 2.4 });
export function thunderGrid({ x, y }, beat) {
  const cells = [];
  for (let row = -1; row <= 1; row++) for (let col = -1; col <= 1; col++)
    if (((row + col) % 2 === 0) === (beat === 0)) cells.push({ x: x + col * GRAVE_THUNDER.gap, y: y + row * GRAVE_THUNDER.gap });
  return cells;
}
// Graves burst one after another along three lanes, from the boss towards the target.
export const GRAVE_MARCH = Object.freeze({ spread: .42, step: 105, count: 6, radius: 58, warning: 900, interval: .16, damage: 2.2 });

// Fallen Bishop. A cross on the target, then the same cross turned by 45 degrees.
export const DARK_CROSS = Object.freeze({ length: 760, width: 104, warning: 1250, beat: 900, damage: 2.6 });
export const crossAngles = (turn, beat) => [0, 1].map(arm => turn + beat * Math.PI / 4 + arm * Math.PI / 2);
// Everything burns except the ground at the bishop's feet.
export const HELL_JUDGEMENT = Object.freeze({ safe: 180, reach: 540, warning: 2100, damage: 3.5 });

// Beelzebub. Three charges, each aimed again, and three rings that go outwards:
// the ground inside a ring that already burst is safe.
export const SPIRAL_PIERCE = Object.freeze({ times: 3, interval: 1.35, reach: 720, width: 130, warning: 1050, damage: 5 });
export const PULSE_STRIKE = Object.freeze({ radii: [200, 370, 540], beat: 750, warning: 1400, damage: 8 });

// Cards.
const soulSkills = new Set(["soul_strike", "napalm", "advanced_napalm_vulcan"]);

// No penalties: the battle service refuses card tables with negative HP.
export function registerAbbeyCards(define, { int, crit, meat, cast, haste, hpPct, extra, text }) {
  const percent = amount => Math.round(amount * 100) + "%";
  const magic = extra("magicDamage", amount => text(
    `Daño mágico +${percent(amount)}`, `Magic damage +${percent(amount)}`,
    `魔法傷害 +${percent(amount)}`, `Dano mágico +${percent(amount)}`, `魔法ダメージ +${percent(amount)}`));
  const human = extra("humanDamage", amount => text(
    `Daño a monstruos semihumanos y jugadores +${percent(amount)}`, `Damage to Demi-Human monsters and players +${percent(amount)}`,
    `對人類系魔物和玩家的傷害 +${percent(amount)}`, `Dano a monstros Semi-Humanos e jogadores +${percent(amount)}`,
    `人間型モンスターとプレイヤーへのダメージ +${percent(amount)}`));
  define(4145, "beelzebub", "accessory", [cast(.15), haste(.05), magic(.05)]);
  define(4441, "fallen_bishop", "shoes", [magic(.06)]);
  define(4440, "necromancer", "weapon", [int(4), magic(.05)]);
  define(4435, "zombie_slaughter", "shoes", [
    human(.03),
    extra("killHeal", amount => text(
      `Recuperas ${amount} PS al matar un monstruo`, `Recover ${amount} HP on killing a monster`, `擊殺魔物時回復 ${amount} HP`,
      `Recupera ${amount} HP ao matar um monstro`, `モンスターを倒した時、HPを${amount}回復`
    ))(3),
    hpPct(.03),
  ]);
  define(4436, "ragged_zombie", "accessory", [human(.05), crit(.03)]);
  define(4437, "hell_poodle", "accessory", [crit(.02), meat(.2)]);
  define(4438, "banshee", "headgear", [
    extra("soulDamage", amount => text(
      `Daño de Soul Strike, Napalm Beat y Napalm Vulcan +${percent(amount)}`, `Soul Strike, Napalm Beat and Napalm Vulcan damage +${percent(amount)}`,
      `聖靈召喚、心靈爆破和念力連擊的傷害 +${percent(amount)}`, `Dano de Espíritos Anciões, Ataque Espiritual e Napalm Vulcan +${percent(amount)}`,
      `ソウルストライク、ナパームビート、ナパームバルカンのダメージ +${percent(amount)}`
    ))(.15),
  ]);
  define(4439, "flame_skull", "shield", [
    extra("controlResist", amount => text(
      `-${percent(amount)} de duración de aturdimientos, silencios, ralentizaciones y petrificaciones enemigos`, `-${percent(amount)} duration of enemy stuns, silence, slows and petrification`,
      `敵人造成的暈眩、沉默、緩速和石化時間 -${percent(amount)}`, `-${percent(amount)} de duração de atordoamento, silêncio, lentidão e petrificação causados por inimigos`,
      `敵によるスタン・沈黙・移動速度低下・石化の持続時間 -${percent(amount)}`
    ))(.30),
  ]);
}

// The battle service applies the same factor to guild wars.
export function abbeyDamageFactor(stats, { skill, magic, human }) {
  let factor = 1;
  if (stats.soulDamage && soulSkills.has(skill)) factor *= 1 + stats.soulDamage;
  if (stats.magicDamage && magic) factor *= 1 + stats.magicDamage;
  if (stats.humanDamage && human) factor *= 1 + stats.humanDamage;
  return factor;
}
export const controlTime = (stats, seconds) => seconds * Math.max(0, 1 - (stats.controlResist ?? 0));

const names = {
  [ABBEY_NAME]: ["Nameless Island Abbey", "無名島修道院", "Abadia da Ilha sem Nome", "名もなき島の修道院"],
  ...Object.fromEntries(ABBEY_FLOORS.map(({ name, title }, i) => {
    const floor = ["1F", "B1", "B2"][i];
    return [name, [`Nameless Abbey ${floor}`, title, `Abadia sem Nome ${floor}`, `修道院 ${floor}`]];
  })),
  "Reliquia del enjambre": ["Relic of the Swarm", "蟲群遺物", "Relíquia do Enxame", "蟲群の遺物"],
  [ABBEY_HINT]: [
    "Stay next to the Fallen Bishop during Hell Judgement. Cross Beelzebub's rings as soon as they burst.",
    "墮落大神官施放死亡天譴時，貼近牠腳邊才安全。貝雷傑的脈震衝撞由內往外炸，炸過的地方馬上就能站。",
    "Fique junto ao Bispo Decadente durante o Julgamento Infernal. Atravesse os anéis de Belzebu assim que explodirem.",
    "堕ちた大神官のヘルジャッジメント中は足元が安全。ベルゼブブの輪は内側から順に爆発し、爆発した場所はすぐ安全になる。",
  ],
  "Hell Poodle": ["Hell Poodle", "地獄貴賓狗", "Poodle Infernal", "ヘルプードル"],
  "Flame Skull": ["Flame Skull", "火焰骷髏頭", "Caveira Flamejante", "フレイムスカル"],
  "Ragged Zombie": ["Ragged Zombie", "襤褸腐屍", "Zumbi Esfarrapado", "ラギッドゾンビ"],
  "Zombie Slaughter": ["Zombie Slaughter", "屠殺腐屍", "Zumbi Carniceiro", "ゾンビスローター"],
  Banshee: ["Banshee", "惡耗女妖", "Banshee", "バンシー"],
  Necromancer: ["Necromancer", "行妖術者", "Necromante", "ネクロマンサー"],
  "Fallen Bishop Hibram": ["Fallen Bishop Hibram", "墮落大神官", "Bispo Decadente", "堕ちた大神官ヒバム"],
  Beelzebub: ["Beelzebub", "貝雷傑", "Belzebu", "ベルゼブブ"],
  "Tormenta de la cripta": ["Thunderstorm", "雷鳴術", "Tempestade de Raios", "サンダーストーム"],
  "Marcha de las tumbas": ["March of Graves", "墓地連爆", "Marcha dos Túmulos", "墓の行進"],
  "Lodazal de la cripta": ["Quagmire", "泥沼地", "Pântano", "クァグマイア"],
  "Cruz de las tinieblas": ["Grand Darkness", "黑暗十字審判", "Cruz das Trevas", "グランドダークネス"],
  "Juicio infernal": ["Hell Judgement", "死亡天譴", "Julgamento Infernal", "ヘルジャッジメント"],
  "Columnas malditas": ["Cursed Pillars", "詛咒之柱", "Pilares Amaldiçoados", "呪いの柱"],
  "Estocada en espiral": ["Spiral Pierce", "螺旋擊刺", "Perfurar em Espiral", "スパイラルピアース"],
  "Golpe de pulsos": ["Pulse Strike", "脈震衝撞", "Golpe Pulsante", "パルスストライク"],
  "Paso del enjambre": ["Swarm Step", "蟲群瞬移", "Passo do Enxame", "蟲群の歩み"],
};
const languages = { en: 0, "zh-TW": 1, "pt-BR": 2, ja: 3 };
export function abbeyText(lang, key) {
  return Object.hasOwn(names, key) ? names[key][languages[lang]] : undefined;
}
