// The PK arena lets players bring their own gear. The battle service checks every
// piece and adds up its stats itself, so it needs the game's item rules as data.
// They are read from the game's own code: run this again after changing gear, cards,
// jewels or pets. --check only compares. The service never runs the browser bundle.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url), target = new URL("../server/pk-arena-data.mjs", import.meta.url);
const bundle = new URL("build/main-B5fPZH1M.js", root), registry = new URL("build/soul_linker-JI7_ZzFw.js", root).href;
globalThis.document = { createElement: () => ({ relList: { supports: () => true }, getContext: () => ({}) }), addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, documentElement: { dataset: {} } };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.localStorage = { getItem() { return null; }, setItem() {} };
globalThis.location = new URL("http://localhost/");

// The parts of the game bundle that turn gear into numbers, with just the imports
// they use. A renamed anchor stops the build instead of producing old data.
const main = await readFile(bundle, "utf8");
function part(from, to) {
  const start = main.indexOf(from), end = main.indexOf(to, start);
  if (start < 0 || end < 0 || main.indexOf(from, start + 1) >= 0) throw Error(`Game code moved: ${start < 0 || main.indexOf(from, start + 1) >= 0 ? from : to}`);
  return main.slice(start, end);
}
const source = [
  // This site is always the standalone game; the second only picks a language.
  "const isStandaloneGame = () => true, S = (_, english) => english;",
  part('const bd=["g","r","y","o","b"]', "function applyEquippedJewels"),
  part("const Ut={phracon", ",hb={") + ";",
  "const " + part("zs=10,I5=", "function D_("),
  part('const bw="ro-survivors.pets.v1"', "function N5("),
  part("const H5={", "// Keep all sockets intact"),
  // Advanced skills join the registry when the game starts; the drawing helpers stay unused.
  "registerAdvancedTalents(It, za, S); registerAdvancedSkills(we, ActiveWeapon, { text: S });",
  part("const skillJewels = createSkillJewelCatalog({", "async function loadStoryParty"),
].join("\n");
const names = new Set(source.match(/[\w$]+/g)), wanted = [], defined = new Set([...source.matchAll(/(?:function |(?:const |[,;])(?=[\w$]+=[^=>]))([\w$]+)/g)].map(m => m[1]));
for (const [, list, from] of main.matchAll(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)) for (const entry of list.split(",")) {
  const [name, local = name] = entry.trim().split(/\s+as\s+/);
  if (local && names.has(local) && !defined.has(local)) wanted.push(`import { ${name} as ${local} } from ${JSON.stringify(new URL(from, bundle).href)};`);
}
const tierOf = part("function En(a)", "const gy=new Map").replace("const e=fI(a);", "throw Error('Give the item its tier');");
const game = await import("data:text/javascript," + encodeURIComponent(`${[...new Set(wanted)].join("\n")}
${source}
${tierOf}
export { fw, hy, bc, yw, h_, ub, Vl, skillJewels, zs, P_, B_, R5, Fo, tl, gn, Wl, gg, G5, W_, Q_, Z_, xw, sI, oI, It };`))
  .catch(error => { throw Error("Review the anchors in build-pk-arena-data.mjs: " + error.message); });
const { bg: items, bG: cards, bq: tiers, bs: quality, bm: tierBonuses, bn: affixBonuses, br: rare, bf: twoHanded, bV: itemJobs, c2: cardSlot, bU: slots,
  cL: assets, d0: itemName, e: settings, cf: sockets, bH: damaging, J: first, c: second, equipmentBaseStats, offhandTypes, cv: rollAffixes, d2: affixCount, f7: walking } = await import(registry);
const { WAR_CARDS, WAR_WEAPONS } = await import(new URL("standalone-guild-war-catalog.js", root));

// The dashboard lists the items by their Chinese names.
assets.manifest = JSON.parse(await readFile(new URL("assets/manifest.json", root), "utf8"));
function chineseName(id) {
  const lang = settings.lang;
  settings.lang = "zh-TW";
  try { return itemName(id); } finally { settings.lang = lang; }
}

const round = n => Math.round(n * 1e6) / 1e6, jobs = [...first, ...second].map(job => job.id);
const same = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
// One bonus as {stat: amount}. Everything the service adds up has to be additive.
function amounts(bonuses, times = 1) {
  const zero = data => new Proxy(data, { get: (o, key) => Object.hasOwn(o, key) ? o[key] : 0 }), stats = zero({ ext: zero({}) });
  for (const bonus of bonuses) bonus.apply(stats, times);
  const { ext, ...plain } = stats;
  return Object.fromEntries(Object.entries({ ...plain, ...ext }).filter(([, n]) => n !== 0).map(([key, n]) => { if (!Number.isFinite(n)) throw Error("Not a number: " + key); return [key, round(n)]; }));
}
function perUnit(name, make) {
  const one = amounts(make(1)), three = amounts(make(3));
  for (const key in one) if (!same(three[key], 3 * one[key])) throw Error(`${name} is not additive: ${key}`);
  const score = jobs.map(job => { const unit = game.gg(make(1)[0], job); if (!same(game.gg(make(3)[0], job), 3 * unit)) throw Error(`${name} has a curved score`); return round(unit); });
  return { stats: one, score };
}
// Keep the engine's precision and order of addition up to the final item rounding.
// Store a single number when the value is the same for every job.
function byJob(score) {
  const values = jobs.map(score);
  return values.every(n => n === values[0]) ? values[0] : values;
}
function tierScores(make) {
  return tiers.map(({ tier }) => {
    const bonuses = make(tier);
    return byJob(job => bonuses.reduce((sum, bonus) => sum + game.gg(bonus, job), 0));
  });
}

const ITEMS = {};
for (const item of Object.values(items)) {
  const weapon = item.slot === "weapon", special = tierBonuses(item.id, 1), allowed = itemJobs(item);
  for (const { tier } of tiers.slice(1)) for (const [key, n] of Object.entries(amounts(tierBonuses(item.id, tier)))) if (!same(n, amounts(special)[key] * tiers[tier - 1].mult)) throw Error("Uneven tiers: " + item.id);
  const base = item.starter ? null : equipmentBaseStats(item, 1, 0), stats = amounts(item.bonuses), extra = amounts(special);
  ITEMS[item.id] = { slot: item.slot, jobs: allowed, gender: item.gender, starter: item.starter, rare: rare(item.id) || undefined, two: weapon && twoHanded(item) || undefined, type: item.wtype,
    base: base ? [round(base.atk), round(base.matk), round(base.def)] : undefined, refine: !!game.R5(item) || undefined,
    sockets: Array.from(quality, (_, q) => sockets(item.id, q)), stats: Object.keys(stats).length ? stats : undefined, special: special.length ? extra : undefined,
    score: tierScores(tier => [...item.bonuses, ...tierBonuses(item.id, tier)]),
    // The guild war's representative of this kind of weapon, per job: basic attack and weapon talents.
    war: weapon ? Object.fromEntries(jobs.filter(job => !allowed || allowed.includes(job)).map(job => [job, Object.keys(WAR_WEAPONS).find(i => items[WAR_WEAPONS[i].id].wtype === item.wtype && WAR_WEAPONS[i].jobs.includes(job))]).filter(([, i]) => i !== undefined).map(([job, i]) => [job, Number(i)])) : undefined };
}
const NAMES = Object.fromEntries(Object.keys(ITEMS).map(id => [id, chineseName(id)]));
// The game rolls two distinct attributes, one offensive and one defensive
// affix on epic armor. Sample each tier directly, including its own rounding.
const groups = { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0, crit: 1, cd: 1, area: 1, pierce: 1, hp: 2, armor: 2, spd: 2, flee: 2, discovery: 2 };
const rolls = tiers.map(({ tier }) => {
  const values = new Map();
  for (let i = 0; i < 1000; i++) for (const { stat, value } of rollAffixes(3, tier, 2303)) {
    if (!Object.hasOwn(groups, stat) || values.has(stat) && values.get(stat) !== value) throw Error("Unexpected affix roll: " + stat);
    values.set(stat, value);
  }
  return values;
});
const AFFIXES = {};
for (const [stat, group] of Object.entries(groups)) {
  const make = value => affixBonuses([{ stat, value }]);
  const max = rolls.map(values => values.get(stat));
  if (max.some(n => !(n > 0))) throw Error("No roll for " + stat);
  AFFIXES[stat] = { ...perUnit("Affix " + stat, make), group, max, rollScore: tierScores(tier => make(max[tier - 1])) };
}
const CARDS = {};
for (const card of Object.values(cards)) CARDS[card.id] = { slot: WAR_CARDS[card.id] ? undefined : card.compound, stats: WAR_CARDS[card.id] ? undefined : amounts(card.bonuses), unique: card.uniquePerCharacter || undefined, score: jobs.map(job => game.Wl(card.id, job)) };
const recipes = {};
for (const job of jobs) for (const gender of ["m", "f"]) for (const advanced of [false, true]) {
  const character = { job, promotion: second.some(s => s.id === job) ? job : undefined, look: { gender } };
  const routes = advanced ? await import(new URL("standalone-glast-heim-story.js", root)).then(m => m.glastAdvancement(character)) : null;
  if (advanced && !routes) continue;
  if (routes) character.advancedJob = routes.id;
  for (const color of ["r", "y"]) for (const { job: group, entries } of game.skillJewels.groupsFor(character, color)) for (const entry of entries) {
    const row = recipes[entry.what] ??= { skill: entry.skill, dmg: entry.dmg || undefined, utils: [...entry.utils, ...entry.legacy ?? []], jobs: [], any: undefined };
    if (!row.jobs.includes(group)) row.jobs.push(group);
  }
}
for (const [what, row] of Object.entries(recipes)) {
  const stranger = jobs.find(job => !row.jobs.includes(job) && !second.some(s => s.id === job && row.jobs.includes(s.base)));
  if (row.dmg && game.skillJewels.canUse({ job: stranger, look: { gender: "m" } }, { color: "r", what })) row.any = true;
}
const JEWELS = { slots: game.h_, values: game.hy, colors: game.fw, stats: Object.fromEntries(Object.entries(game.bc).map(([what, make]) => {
  const { stats, score } = perUnit("Jewel " + what, n => [make(n)]);
  // Points as the game rounds them: [one-handed or worn, two-handed][job][step].
  const points = [1, game.Vl].map(times => jobs.map((job, i) => game.hy[what].map(n => { const exact = game.gg(make(n * times), job); if (!same(exact, score[i] * n * times)) throw Error("Curved jewel score: " + what); return Math.max(0, Math.round(exact)); })));
  return [what, { stats, points }];
})), utils: game.yw, twoHanded: game.Vl, recipes,
  // Same arguments as the jeweler. Each row is a tier, each column a quality.
  sockets: tiers.map(({ tier }) => quality.map((_, q) => game.ub(tier, q))),
};
const PETS = {};
// The character sheet scores a pet as a whole, with its bond applied before
// diminishing returns on regeneration. A single per-unit score cannot express this.
for (const pet of game.Fo) {
  const scales = game.tl.flatMap(({ mult }) => pet.acc ? [mult, mult * game.gn] : [mult]);
  const points = {};
  for (const scale of new Set(scales)) points[scale] = byJob(job => Math.max(0, Math.round(game.gg(pet, job, "pet", scale))));
  PETS[pet.id] = { stats: amounts(pet.bonuses), acc: !!pet.acc || undefined, points };
}
const RULES = {
  slots: slots.map(({ id, gear }) => [id, gear]), offhand: offhandTypes, refine: game.P_, tiers: tiers.map(({ mult, weaponMult }) => [mult, weaponMult]), quality: quality.map(({ baseMult }) => baseMult),
  intimacy: game.tl.map(({ min, mult }) => [min, mult]), petAccessory: game.gn, bodySlots: Object.fromEntries([...new Set(slots.map(({ gear }) => gear))].map(gear => [gear, cardSlot(gear)])),
  affixes: quality.map((_, q) => affixCount(q)), score: { atk: jobs.map(job => game.G5(job).atk ?? 0), matk: jobs.map(job => game.G5(job).matk ?? 0), def: game.W_, piece: game.Q_, pieceQuality: game.Z_, skill: game.xw, util: game.sI, twoHanded: game.oI },
  damaging: Object.fromEntries(jobs.map(job => [job, damaging(job)])),
};
// How fast each class walks, in map pixels per second, and the talents that add to it per rank.
const PACE = { jobs: Object.fromEntries([...first, ...second].map(job => [job.id, round(job.speed * walking)])), talents: {} };
for (const [id, talent] of Object.entries(game.It)) if (talent.stat) {
  const faster = rank => { const zero = data => new Proxy(data, { get: (o, key) => Object.hasOwn(o, key) ? o[key] : 0 }), stats = zero({ ext: zero({}) }); talent.stat(stats, rank); return stats.speedMult; };
  const ranks = talent.maxRank ?? 1, one = faster(1);
  if (!one) continue;
  if (!same(faster(ranks), one * ranks)) throw Error("Uneven walking speed: " + id);
  PACE.talents[id] = round(one);
}
const table = (name, rows) => `export const ${name} = {\n${Object.entries(rows).map(([key, row]) => `  ${JSON.stringify(key)}: ${JSON.stringify(row)},`).join("\n")}\n};\n`;
const text = "// Generated by scripts/build-pk-arena-data.mjs from the game's item rules.\n" + `export const JOBS = ${JSON.stringify(jobs)};\n` + table("RULES", RULES) + table("ITEMS", ITEMS) + table("NAMES", NAMES) + table("AFFIXES", AFFIXES) + table("CARDS", CARDS) + table("JEWELS", JEWELS) + table("PETS", PETS) + table("PACE", PACE);
if (process.argv.includes("--check")) {
  if (await readFile(target, "utf8").catch(() => "") !== text) throw Error("Run node scripts/build-pk-arena-data.mjs: " + fileURLToPath(target) + " is out of date");
} else await writeFile(target, text);
console.log(Object.keys(ITEMS).length, "items,", Object.keys(CARDS).length, "cards,", Object.keys(PETS).length, "pets,", Object.keys(recipes).length, "skill jewels");
