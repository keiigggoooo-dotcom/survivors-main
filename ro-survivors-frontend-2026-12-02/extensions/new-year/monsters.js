import { NEW_YEAR_TRANSLATIONS } from "./texts.js";

// Amatsu residents (Lv 95–99) and the rice cake of New Year's Eve. The regulars keep the relative
// stats of the other festivals' roles; NEW_YEAR_SCRIPT.mobCurve sets their real strength.
export const NEW_YEAR_MONSTERS = Object.freeze([
  { id: "karakasa", name: "Karakasa", level: 95, hp: 3300, speed: 135, damage: 40, exp: 27, radius: 15 },
  { id: "increase_soil", name: "Mi Gao", level: 95, hp: 3500, speed: 128, damage: 41, exp: 27, radius: 15 },
  { id: "poison_toad", name: "Poison Toad", level: 96, hp: 4300, speed: 130, damage: 45, exp: 30, radius: 17 },
  { id: "blazzer", name: "Blazer", level: 97, hp: 4300, speed: 120, damage: 48, exp: 31, radius: 17 },
  { id: "antique_firelock", name: "Firelock Soldier", level: 97, hp: 3900, speed: 60, damage: 45, exp: 31, radius: 18,
    ranged: { range: 380, cd: 2.8, warn: 0, windup: .3, radius: 0, fx: "fx_arrow", arrow: 540 } },
  { id: "amatsu_kapha", name: "Kapha", sprite: "kapha", level: 98, hp: 5600, speed: 108, damage: 54, exp: 34, radius: 18 },
  // Bosses sit above the Ice Dungeon's (5.4M, 6.5M and 15.6M HP). All of them, like the regulars,
  // got another 15% HP after the first playtests.
  { id: "miyabi_ningyo", name: "Miyabi Doll", level: 96, hp: 7_130_000, speed: 122, damage: 210, exp: 3000, radius: 34, scale: 1.8, boss: "mini" },
  { id: "shinobi", name: "Shinobi", level: 97, hp: 7_475_000, speed: 140, damage: 218, exp: 3200, radius: 34, scale: 1.8, boss: "mini" },
  { id: "tengu", name: "Tengu", level: 98, hp: 8_050_000, speed: 126, damage: 228, exp: 3400, radius: 38, scale: 1.7, boss: "mini" },
  { id: "event_ricecake", name: "Rice Cake", level: 98, hp: 8_510_000, speed: 110, damage: 235, exp: 3600, radius: 40, scale: 2.8, boss: "mini" },
  // 1.25 times Ktullanux's HP, and those 15%.
  { id: "kasa", name: "Kasa", level: 99, hp: 22_425_000, speed: 124, damage: 315, exp: 9000, radius: 46, scale: 1.4, boss: "mvp" },
  // The rare boss, as far above the MVP as Garm in the Snow Festival.
  { id: "incantation_samurai", name: "Samurai Specter", level: 99, hp: 36_800_000, speed: 130, damage: 355, exp: 12000, radius: 46, scale: 1.2, boss: "mvp" },
].map(def => Object.freeze(def.ranged ? { ...def, ranged: Object.freeze(def.ranged) } : def)));

// Race, element and size, for the cards and skills that care.
export const NEW_YEAR_TRAITS = Object.freeze({
  karakasa: ["formless", "neutral", "small"], increase_soil: ["formless", "earth", "small"],
  poison_toad: ["brute", "poison", "medium"], blazzer: ["demon", "fire", "medium"],
  antique_firelock: ["undead", "undead", "medium"], amatsu_kapha: ["fish", "water", "medium"],
  miyabi_ningyo: ["demon", "shadow", "medium"], shinobi: ["demihuman", "shadow", "medium"],
  tengu: ["demon", "earth", "large"], event_ricecake: ["formless", "neutral", "medium"],
  kasa: ["formless", "fire", "large"], incantation_samurai: ["demihuman", "shadow", "large"],
});

// The festival's companions. Each egg drops only from its own boss in this stage, at the usual 1%
// boss rate times the loot multiplier. Three of the eggs are the client's; it has none for the
// Samurai Specter, so 9152 is ours. Art: scripts/build-new-year-pets.py.
// The stage's hint in the pet panel and the Wiki; `text` takes (es, en, zh-TW, pt-BR, ja).
const hint = name => text => {
  const [en, zh, pt, ja] = ["en", "zh-TW", "pt-BR", "ja"].map(lang => NEW_YEAR_TRANSLATIONS[lang][name] ?? name);
  return text(
    `Derrota a ${name} en el Festival de Año Nuevo: un 1% de probabilidad base de que caiga su huevo.`,
    `Defeat ${en} in the New Year Festival for a 1% base chance to drop its egg.`,
    `在天津跨年祭擊敗${zh}，有 1% 基礎機率掉落寵物蛋。`,
    `Derrote ${pt} no Festival de Ano-Novo para ter 1% de chance base de obter o ovo.`,
    `アマツ年越し祭で${ja}を倒すと、基本確率1%で卵をドロップします。`,
  );
};

// bonuses: [stat, amount] at full loyalty, by the engine's stat names (registerFestivalPets).
export const NEW_YEAR_PETS = Object.freeze([
  { id: "miyabi_ningyo", egg: 9048, petName: "Miyabi Doll", scale: .85, bonuses: [["int", 4], ["castHaste", .04]] },
  { id: "shinobi", egg: 9044, petName: "Shinobi", scale: .75, bonuses: [["agi", 4], ["critChance", .04]] },
  { id: "event_ricecake", egg: 9028, petName: "Rice Cake", scale: 1.3, bonuses: [["luk", 4], ["maxHpPct", .05]] },
  { id: "incantation_samurai", egg: 9152, petName: "Samurai Specter", scale: .85,
    bonuses: [["critChance", .04], ["critMult", .08], ["damageReduction", .03]] },
].map(pet => Object.freeze({ ...pet, hint: hint(pet.petName) })));

// Boss skills and HP phases, built from the engine's own move library (standalone-festivals.js).
// Names are the game's Spanish source strings.
export function newYearMoves(m) {
  // Several moves as one, each at its own second. They stop if the boss dies or enters its next phase.
  const sequence = (...steps) => (game, boss, ctx) => {
    const phase = boss.tierFury, step = run => run(game, boss, ctx);
    let end = 0;
    for (const [at, run] of steps) {
      if (at) game.schedule(at, () => { if (!boss.dead && boss.tierFury === phase) step(run); });
      else end = step(run);
    }
    return Math.max(end, steps.at(-1)[0] + 1.3);
  };
  // One stroke of the mallet and the turn of the dough: strike near the boss, then around it.
  const pound = (warn, gap) => m.rhythm(2, 165, 390, warn, gap, 1.9);
  const grid = steps => steps.map(([dir, shift]) => ({ dir, shift }));
  return {
    moves: {
      miyabi_ningyo: [
        m.skill("Danza de abanicos", 9, 650, m.zigzag(5, 95, 900, .32, 1.8)),
        m.skill("Pétalos afilados", 10, 650, m.scatter(8, 62, 1100, .2, 220, 1.7, "peach")),
        m.skill("Hilos malditos", 7, 290, m.cone(280, .6, 1000, 2.2, "slash")),
        m.skill("Paso fantasma", 12, 520, m.teleport(130, 1100, 2.2, "dark")),
      ],
      shinobi: [
        m.skill("Lluvia de shuriken", 9, 650, m.scatter(9, 52, 950, .14, 230, 1.5, "slash")),
        m.skill("Red de alambre", 14, 700, m.grid(grid([["v", 0], ["h", 0]]), 240, 84, 1000, 1100, 1.1, 1.8)),
        m.skill("Paso de sombra", 11, 520, m.teleport(130, 1000, 2.2, "dark")),
        m.skill("Corte veloz", 8, 520, m.charge(480, 84, 950, 2.2, "slash", { streak: true })),
      ],
      tengu: [
        m.skill("Vendaval del abanico", 7, 320, m.cone(320, .6, 1000, 2.3, "slash")),
        m.skill("Salto del tengu", 10, 600, m.repeat(3, 1, m.leap(95, 900, 1.9, "dust"))),
        m.skill("Torbellino de hojas", 13, 300, m.safeCentre(110, 420, 1500, 2)),
        m.skill("Lluvia de plumas", 10, 650, m.scatter(8, 62, 1050, .18, 220, 1.6, "holy")),
      ],
      event_ricecake: [
        // Every bounce lands wider than the last.
        m.skill("Rebote creciente", 9, 600, sequence([0, m.leap(75, 850, 1.7, "flour")], [1, m.leap(110, 900, 1.9, "flour")], [2.1, m.leap(150, 1050, 2.2, "flour")])),
        // It stretches past the player and snaps back.
        m.skill("Mochi elástico", 11, 560, sequence([0, m.charge(560, 80, 950, 2, "flour", { streak: true })], [1.5, m.charge(560, 80, 700, 2, "flour", { streak: true })])),
        // Sticky dough underfoot, and then the whole rice cake on top.
        m.skill("Pegado al mortero", 14, 650, sequence([0, m.sticky(4, 80, 1000, .15, 190, 4, .45, 1.4)], [1.9, m.leap(135, 1200, 2.3, "flour")])),
        m.skill("Reparto de mochi", 18, 700, m.summon("increase_soil", 5)),
      ],
      kasa: [
        m.skill("Aliento abrasador", 7, 340, m.cone(330, .6, 1000, 2.4, "blaze")),
        m.skill("Picado ígneo", 9, 620, m.charge(620, 115, 1000, 2.4, "fire", { trailFire: { secs: 3.5, mult: .35 } })),
        m.skill("Plumas ardientes", 10, 700, m.fireballs(9, 60, 1100, .18, 240, 1.7, 2)),
        m.skill("Vuelo de llamas", 12, 600, m.repeat(3, 1, m.leap(105, 950, 2.1, "fire"))),
        m.skill("Halo de fuego", 13, 260, m.nova(240, 1300, 2.4, "blaze")),
      ],
      incantation_samurai: [
        m.skill("Tajo relámpago", 7, 330, m.cone(320, .65, 1000, 2.5, "slash")),
        m.skill("Carga del guerrero", 9, 560, m.charge(560, 110, 1000, 2.4, "dark", { streak: true })),
        m.skill("Talismanes malditos", 10, 700, m.scatter(9, 70, 1100, .16, 240, 1.7, "dark")),
        m.skill("Círculo de espadas", 13, 300, m.safeCentre(110, 430, 1500, 2)),
        m.skill("Fusileros", 20, 700, m.summon("antique_firelock", 4)),
      ],
    },
    phases: {
      miyabi_ningyo: [{ at: .5, name: "Último baile", run: m.rings([170, 340, 510], 1.3, 2400, 2.2), haste: .6 }],
      shinobi: [{ at: .5, name: "Cruz de acero", run: m.grid(grid([["v", 0], ["h", .5], ["v", .5], ["h", 0]]), 240, 84, 1000, 900, 1.1, 1.8), haste: .6 }],
      tengu: [{ at: .5, name: "Ojo del tifón", run: m.vortex(3, 600, 100, 220, 2.6, "water"), haste: .6 }],
      // The pounding speeds up like the last of the 108 bells.
      event_ricecake: [{ at: .5, name: "Los 108 golpes", haste: .6,
        run: sequence([0, pound(1000, 1)], [2.1, pound(900, .85)], [3.9, pound(800, .7)], [5.4, pound(700, .6)]) }],
      kasa: [
        { at: .66, name: "Alas de fuego", run: m.quadrants(3, 520, 1100, .45, 2.3) },
        // A spiral of fireballs that opens around the player.
        { at: .33, name: "Primer alba", run: m.fireballs(20, 62, 1200, .12, 440, 1.9, 3, 800, true), haste: .6 },
      ],
      incantation_samurai: [
        { at: .66, name: "Campanadas de medianoche", run: m.rings([180, 360, 540, 720], 1.4, 2800, 2.4) },
        { at: .33, name: "Filo del nuevo año", run: m.fallenLines(6, 820, 110, 1200, .45, 2.2), haste: .6 },
      ],
    },
  };
}
