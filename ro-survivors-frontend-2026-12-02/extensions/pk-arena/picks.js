// What a player chooses before the arena: skills from their own list, then the
// guild war's skill upgrades. Taken by hand, filled in automatically, or the same as
// last time. The service works out both lists again from the character.
import { saveKey } from "../../save-slots.js";
import { addLevel, levelHand } from "../../standalone-guild-war-rolls.js";
import { PK_PICKS, pkPicks, pkSeed } from "./protocol.js";

const KEY = "ro-survivors:pk-arena";

function read() {
  try { const value = JSON.parse(localStorage.getItem(saveKey(KEY)) ?? "null"); return value && typeof value === "object" ? value : {}; }
  catch { return {}; }
}
function write(change) {
  try { localStorage.setItem(saveKey(KEY), JSON.stringify({ ...read(), ...change })); }
  catch { /* Storage is full or blocked: the choice lasts for this battle only. */ }
}
export function savedChoice(id) {
  const value = read().choices?.[id];
  return value && Array.isArray(value.skills) && value.skills.every(skill => typeof skill === "string") && pkPicks(value.picks) ? value : null;
}
export function saveChoice(id, { skills, picks }) {
  // Only the characters used last, so old ones do not pile up.
  const rest = Object.entries(read().choices ?? {}).filter(([key]) => key !== id).slice(-11);
  write({ choices: Object.fromEntries([...rest, [id, { skills, picks }]]) });
}
export const savedRoom = () => { const { code } = read(); return typeof code === "string" ? code : ""; };
export const saveRoom = code => write({ code });

// kit: what the service says about this character {basic, pool, fixed, max}.
export function skillPlan({ pool, fixed, max }, wanted) {
  const chosen = [...new Set(wanted)].filter(id => pool.includes(id) && !fixed.includes(id)).slice(0, max - fixed.length), equipped = [...fixed, ...chosen];
  return { pool, fixed, max, chosen, equipped };
}
// In the service's order: the upgrades on offer depend on it.
export const ordered = (kit, wanted) => { const { equipped } = skillPlan(kit, wanted); return kit.pool.filter(id => equipped.includes(id)); };
// Whether the last choice still fits: talents, weapon or shield may have changed.
export function stillFits(kit, choice) {
  if (!choice) return false;
  const now = ordered(kit, choice.skills);
  return now.length === Math.min(kit.max, kit.pool.length) && now.length === choice.skills.length && now.every(id => choice.skills.includes(id));
}

// The upgrade hands of one set of skills, one after another.
export function upgradeHands(basic, skills, picks = []) {
  const row = [basic, ...skills], seed = pkSeed(row), levels = {}, taken = [];
  const hand = () => taken.length < PK_PICKS ? levelHand(seed, taken.length, row, levels) : [];
  const take = index => { const card = hand()[index]; if (card) { addLevel(levels, card); taken.push(index); } return card ?? null; };
  for (const index of picks) if (!take(index)) break;
  return { hand, take, taken, get done() { return taken.length >= PK_PICKS; } };
}
// The rarest upgrade on offer, skills before the basic attack.
export const bestUpgrade = (cards, basic) => cards.reduce((best, card, i) => { const worth = c => c.rarity * 2 + (c.id === basic ? 0 : 1); return worth(card) > worth(cards[best]) ? i : best; }, 0);
