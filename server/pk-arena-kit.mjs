// What a player brings into the PK arena. The browser only names its gear; this
// service checks every piece against the game's own rules (pk-arena-data.mjs) and
// adds up the stats and the power itself, so nobody can report numbers of their own.
// Rolls above what the game can produce are cut back, pieces that do not exist or do
// not fit count for nothing. Saves live on the player's side, as everywhere in this
// game: whether they really found a legal piece cannot be told from here.
import { JOBS, RULES, ITEMS, AFFIXES, CARDS, JEWELS, PETS, PACE } from "./pk-arena-data.mjs";
import { WAR_JOBS, WAR_CARDS, WAR_WEAPONS, WAR_ACTIONS, validWarTalents, warSkillSelection, warTotals } from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";
import { AWAKENING, isAwakeningJob, trimStats } from "../ro-survivors-frontend-2026-12-02/standalone-awakening.js";
import { applyKnightsCardStats } from "../ro-survivors-frontend-2026-12-02/standalone-glast-heim.js";

const ABILITIES = ["str", "agi", "vit", "int", "dex", "luk"], ISSUED = 30, MAX_LEVEL = 99, MAX_REFINE = RULES.refine.length;
const GEAR = new Map(RULES.slots), GROUP_MAX = [2, 1, 1], SKILL_ROLL = .2, BASIC_ROLL = .05;
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const whole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
// The game rounds each scaled attribute or count before stacking bonuses.
// Rates, armor and regeneration keep their fractions.
const INTEGER_BONUSES = new Set([...ABILITIES, "extraProjectiles", "revives"]);
function add(out, values, times = 1) {
  for (const [key, n] of Object.entries(values ?? {})) {
    const amount = n * times;
    out[key] = (out[key] ?? 0) + (INTEGER_BONUSES.has(key) ? Math.round(amount) : amount);
  }
}
const knownId = (table, id) => (typeof id === "number" || typeof id === "string") && Object.hasOwn(table, id);
const points = n => Math.max(0, Math.round(n));

// Stat points, as the character screen counts them.
const price = n => { let sum = 0; for (let from = 1; from < n; from++) sum += Math.floor((from - 1) / 10) + 2; return sum; };
const allowance = level => { let sum = 48; for (let from = 1; from < level; from++) sum += Math.floor(from / 5) + 3; return sum; };

function pieces(list, line, gender) {
  const worn = new Map();
  let dropped = 0;
  for (const row of list) {
    const [slot, id, tier, quality, refine, affixes, cards, jewels] = row, item = knownId(ITEMS, id) ? ITEMS[id] : null, gear = GEAR.get(slot);
    const second = gear === "shield" && item?.slot === "weapon" && !!RULES.offhand[line[0]]?.includes(item.type);
    if (!item || !gear || worn.has(slot) || item.slot !== gear && !second || item.gender && item.gender !== gender || item.jobs && !item.jobs.includes(line[0])) { dropped++; continue; }
    worn.set(slot, { slot, id, item, tier: whole(tier, 1, RULES.tiers.length) ? tier : 1, quality: whole(quality, 0, RULES.quality.length - 1) ? quality : 0, refine: item.refine && whole(refine, 0, MAX_REFINE) ? refine : 0, affixes, cards, jewels });
  }
  if (worn.get("weapon")?.item.two && worn.delete("shield")) dropped++;
  return { worn: RULES.slots.map(([slot]) => worn.get(slot)).filter(Boolean), dropped };
}

export function pkKit(look, value) {
  if (!record(value) || !record(value.stats) || !record(value.talents) || !Array.isArray(value.gear) || value.gear.length > RULES.slots.length || Object.keys(value.talents).length > 250) return { error: "bad_request" };
  if (!value.gear.every(row => Array.isArray(row) && row.length === 8 && row.slice(5).every(list => Array.isArray(list) && list.length <= 8))) return { error: "bad_request" };
  if (!whole(value.level, 1, 1e4) || !ABILITIES.every(key => whole(value.stats[key], 1, 1e4))) return { error: "bad_request" };
  const job = look.promotion ?? look.job, scored = JOBS.indexOf(look.job), { gender } = look;
  if (!Object.hasOwn(WAR_JOBS, job)) return { error: "bad_request" };
  const line = [job, ...WAR_JOBS[job].base ? [WAR_JOBS[job].base] : []];
  // Old saves keep the first job beside the promotion. Any other pair would count the
  // gear by another class's weights and get a strong character into a weaker room.
  if (scored < 0 || !line.includes(look.job)) return { error: "bad_request" };
  const awakened = value.awakened === true && isAwakeningJob(job);

  // --- Level, stats and talents
  const level = Math.min(MAX_LEVEL, value.level);
  const stats = trimStats(Object.fromEntries(ABILITIES.map(key => [key, Math.min(MAX_LEVEL, value.stats[key])])), next => ABILITIES.reduce((sum, key) => sum + price(next[key]), 0) <= allowance(level));
  const spec = value.spec ?? null, advancedJob = value.advancedJob ?? undefined, secondarySpec = value.secondarySpec ?? undefined;
  const talents = Object.fromEntries(Object.entries(value.talents).filter(([, rank]) => rank !== 0).sort());
  if (!validWarTalents(job, talents, spec, gender, { advancedJob, secondarySpec, ...awakened ? { points: AWAKENING.jobCap } : {} })) return { error: "talents" };

  // --- Gear, cards, jewels and the pet
  const forJob = scores => Array.isArray(scores) ? scores[scored] : scores;
  const { worn, dropped: refused } = pieces(value.gear, line, gender), total = {}, skillMods = {}, seen = new Set();
  let dropped = refused, power = 0;
  const improve = (skill, key, n) => { const mods = skillMods[skill] ??= {}; mods[key] = (mods[key] ?? 0) + n; };
  for (const { item, tier, quality, refine, affixes, cards, jewels } of worn) {
    const [mult] = RULES.tiers[tier - 1], better = 1 + RULES.refine.slice(0, refine).reduce((sum, n) => sum + n, 0), weapon = item.slot === "weapon";
    let score = 0, extra = 0;
    if (item.base) {
      const [flat, sharp] = RULES.tiers[Math.min(RULES.tiers.length, tier + (item.rare ? 1 : 0)) - 1], scale = (weapon ? sharp * RULES.quality[quality] : flat) * better;
      const atk = Math.round(item.base[0] * scale), matk = Math.round(item.base[1] * scale), def = Math.round(item.base[2] * scale * 10) / 10;
      add(total, { power: atk, matk, def });
      score += RULES.score.atk[scored] * atk + RULES.score.matk[scored] * matk + RULES.score.def * def;
    }
    add(total, item.stats, better); add(total, item.special, mult * better);
    let rolled = forJob(item.score[tier - 1]);
    const groups = [0, 0, 0], rolls = new Set();
    let special = false;
    for (const affix of affixes) {
      const [stat, amount, skill] = Array.isArray(affix) ? affix : [], row = typeof stat === "string" && Object.hasOwn(AFFIXES, stat) ? AFFIXES[stat] : null;
      if (!Number.isFinite(amount) || amount <= 0) { dropped++; continue; }
      if (row) {
        if (rolls.has(stat) || rolls.size >= RULES.affixes[quality] || ++groups[row.group] > GROUP_MAX[row.group]) { dropped++; continue; }
        rolls.add(stat);
        const max = row.max[tier - 1], n = Math.min(amount, max);
        add(total, row.stats, n * better);
        // Keep smaller rolls from older saves proportional. Current drops have exact tier scores.
        rolled += n === max ? forJob(row.rollScore[tier - 1]) : row.score[scored] * n;
      } else {
        const basic = stat === "basic";
        if (special || quality < 4 || !basic && (stat !== "skill" || typeof skill !== "string" || !Object.hasOwn(WAR_ACTIONS, skill))) { dropped++; continue; }
        special = true;
        const n = Math.min(amount, basic ? BASIC_ROLL * mult : SKILL_ROLL) * better;
        improve(basic ? "basic" : skill, "dmg", n);
        if (basic || RULES.damaging[look.job]?.includes(skill)) extra += n * RULES.score.skill;
      }
    }
    score = points(score + rolled * better + extra + (item.starter ? 0 : RULES.score.piece * tier * (1 + RULES.score.pieceQuality * quality)));
    // Empty sockets still occupy their positions in the character save.
    const sockets = item.sockets[quality];
    for (const [index, id] of cards.entries()) {
      if (id === null || id === 0) continue;
      const card = knownId(CARDS, id) ? CARDS[id] : null;
      if (!card || (card.slot ?? WAR_CARDS[id].slot) !== RULES.bodySlots[item.slot] || index >= sockets) { dropped++; continue; }
      // The second copy of a unique card stays in its socket without an effect.
      if (card.unique) { if (seen.has(card)) continue; seen.add(card); }
      add(total, card.stats ?? WAR_CARDS[id].stats); score += card.score[scored];
    }
    if (item.two) score = Math.round(score * RULES.score.twoHanded);
    const holes = JEWELS.sockets[tier - 1][quality];
    const strength = item.two ? JEWELS.twoHanded : 1;
    for (const [index, key] of jewels.entries()) {
      if (key === null || key === "" || key === 0) continue;
      if (index >= holes || typeof key !== "string" || key.length > 48) { dropped++; continue; }
      const parts = key.split("."), [color, what] = parts, util = color === "y" ? parts[2] : null;
      if (parts.length !== (color === "y" ? 4 : 3) || !/^[0-4]$/.test(parts.at(-1)) ||
          !Object.hasOwn(JEWELS.slots, color) || JEWELS.slots[color] && !JEWELS.slots[color].includes(item.slot)) { dropped++; continue; }
      const step = Number(parts.at(-1));
      if (color === "r" || color === "y") {
        const recipe = Object.hasOwn(JEWELS.recipes, what) ? JEWELS.recipes[what] : null, ruby = color === "r";
        if (!recipe || !(ruby ? recipe.dmg : recipe.utils.includes(util))) { dropped++; continue; }
        // The bag is shared: a jewel for another class stays in the gear without an effect.
        if (!(ruby && recipe.any) && !recipe.jobs.some(id => line.includes(id) || id === advancedJob)) continue;
        const n = JEWELS.values[ruby ? "dmg" : "u:" + util][step] * strength;
        improve(recipe.skill, ruby ? "dmg" : JEWELS.utils[util], n);
        score += points(n * (ruby ? RULES.score.skill : RULES.score.util));
      } else {
        if (!JEWELS.colors[color].includes(what)) { dropped++; continue; }
        const n = JEWELS.values[what][step] * strength, row = JEWELS.stats[what];
        add(total, row.stats, n); score += row.points[item.two ? 1 : 0][scored][step];
      }
    }
    power += score;
  }
  if (value.pet !== null && value.pet !== undefined) {
    const [id, intimacy, accessory] = Array.isArray(value.pet) ? value.pet : [], pet = typeof id === "string" && Object.hasOwn(PETS, id) ? PETS[id] : null;
    if (pet && whole(intimacy, 0, 1000)) {
      const bond = RULES.intimacy.findLast(([min]) => intimacy >= min)[1] * (accessory === true && pet.acc ? RULES.petAccessory : 1);
      add(total, pet.stats, bond); power += forJob(pet.points[bond]);
    } else dropped++;
  }

  // --- The same combat stats the guild war gives its standard kit, which has 30 in everything.
  const hand = worn.find(piece => piece.slot === "weapon"), off = worn.find(piece => piece.slot === "shield");
  const weapon = hand?.item.war?.[job];
  if (weapon === undefined) return { error: "weapon" };
  // Card thresholds use the checked allocation, excluding equipment and pets.
  // PK stores the game's extended stats directly in total and calls ATK power.
  if (total.giantWhisper || total.counterStunChance) {
    const card = { ext: total, atk: 0, critChance: 0 };
    applyKnightsCardStats(card, stats);
    if (card.atk) add(total, { power: card.atk });
    if (card.critChance) add(total, { critChance: card.critChance });
  }
  add(total, Object.fromEntries(ABILITIES.map(key => [key, stats[key] - ISSUED])));
  const combat = warTotals(job, total, talents, advancedJob);
  // The walking speed of the game itself, in map pixels per second.
  const pace = PACE.jobs[job] * (1 + (total.speedMult ?? 0) + Object.entries(talents).reduce((sum, [id, rank]) => sum + (PACE.talents[id] ?? 0) * rank, 0));
  combat.attack = Math.max(0, combat.attack); combat.mhp = Math.max(1, combat.mhp);
  const gear = { weapon, ...off ? off.item.slot === "weapon" ? { offhand: off.item.war?.[job] ?? weapon } : { shield: 0 } : {} };
  const basic = WAR_WEAPONS[weapon].attack;
  if (skillMods.basic) { skillMods[basic] = skillMods.basic; delete skillMods.basic; }
  const build = { gear, talents, spec, ...advancedJob ? { advancedJob } : {}, ...secondarySpec !== undefined ? { secondarySpec } : {} };
  const limit = awakened ? WAR_JOBS[job].limit + 1 : undefined;
  return { job, build, stats: combat, body: awakened ? { rank: AWAKENING.rank } : null, skillMods, basic, power, pace, dropped, select: skills => warSkillSelection(job, { ...build, skills }, gender, limit) };
}
