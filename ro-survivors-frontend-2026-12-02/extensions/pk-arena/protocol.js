// Rules shared by the PK arena MOD and the battle service (server/pk-arena.mjs).
// The arena fights by the guild war's rules, with the players' own gear. Browsers send
// where they walk and which skill they want to use on whom. Everything else, from the
// stats to the damage, is worked out by the service.
// No imports here: the title page and the party service read this file too.
export const PK_PROTOCOL = 3;
export const PK_CAP = 16;          // players per room
export const PK_TEAM_CAP = 3;      // a team is a party from the south gate (PARTY_LIMIT)
// Public rooms are split by power (the gear score): below 2000, from 2000, from 2500.
export const PK_LEVELS = Object.freeze([2000, 2500]);
export const PK_LEVEL_NAMES = Object.freeze(["未滿 2000", "2000–2499", "2500 以上"]);
export const pkLevel = power => PK_LEVELS.filter(from => power >= from).length;
// The public rooms are open at the same hours every day, so that players meet. Rooms with
// a code are always open. from and until: minutes of the day in Taiwan. An earlier end is
// on the next day, and the same time twice means the whole day.
// left: milliseconds until the rooms open or close, or null when they never do.
const PK_DAY = 1440, MINUTE = 60000;
export function pkHours(from, until, at) {
  const length = (until - from + PK_DAY) % PK_DAY;
  if (!length) return { open: true, from, until, left: null };
  const since = (at + (480 - from + PK_DAY) * MINUTE) % (PK_DAY * MINUTE), open = since < length * MINUTE;
  return { open, from, until, left: (open ? length : PK_DAY) * MINUTE - since };
}
export const PK_PICKS = 15;        // skill upgrades picked before entering
export const PK_BATTLE_LEVEL = PK_PICKS + 1; // the guild war battle level that goes with them
export const PK_TICK_MS = 100;
export const PK_SEND_MS = 85;
export const PK_PROTECT_MS = 2200; // after entering or reviving; attacking ends it
export const PK_COMBAT_MS = 6000;  // leaving this soon after a hit counts as a defeat
export const PK_OFFLINE_MS = 8000; // a dropped player stays on the map this long
export const PK_SEAT_MS = 60000;   // and can come back to the same score this long
export const PK_MAX_ACTIONS = 8;   // skills in one message
export const PK_REACH = 170;       // a browser this far from its real place is put back

// The guild war's battlefield: the throne room of Prontera Castle, with its light and
// music. The city on the same map stays closed (WAR_MAP and HALL in standalone-guild-war-rules.js).
export const PK_MAP = Object.freeze({
  map: "prt_throne", bgm: "prontera", mood: "hall",
  areas: Object.freeze([Object.freeze({ name: "PK 場", x0: 49, y0: 12, x1: 91, y1: 102 })]),
});
export const PK_CELL = 32, PK_WIDTH = 344; // the map's walk cells per row
export const PK_HALL = Object.freeze({ x0: 50 * PK_CELL, x1: 90 * PK_CELL - 1, y0: 15 * PK_CELL, y1: 100 * PK_CELL - 1 });
// None further south: from row 78 on the roof in the foreground hides players.
export const PK_SPAWNS = Object.freeze([
  [53, 18], [86, 18], [53, 34], [86, 34], [70, 30], [53, 61], [86, 61], [70, 62],
  [53, 76], [86, 76], [70, 75], [62, 46], [77, 46], [62, 54], [77, 54], [70, 38],
].map(([x, y]) => Object.freeze([(x + .5) * PK_CELL, (y + .5) * PK_CELL])));

// A player's row in every frame: [id, x, y, facing, hp, state]. Ids start at 1.
export const PK_IN = 1, PK_DOWN = 2, PK_SAFE = 4, PK_HELD = 8, PK_AWAY = 16;
// An effect row: [from, to, amount, kind].
// Private damage rows in welcome.damage and {t: "damage", rows} are
// [skill id, cumulative HP removed, largest hit], before display rounding.
export const PK_HIT = 0, PK_MISS = 1, PK_HEAL = 2, PK_REVIVE = 3;

const pkNumber = (n, max = 1e9) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
export const pkPower = value => pkNumber(value, 1e6) ? Math.round(value) : null;
export const pkToken = value => typeof value === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(value);

// Room codes are typed by hand, so spaces and case do not matter.
// null means the field was left empty; undefined means it cannot be used.
export function pkTag(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return undefined;
  const tag = value.normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase();
  if (!tag) return null;
  return tag.length <= 12 && /^[\p{L}\p{N} _-]+$/u.test(tag) ? tag : undefined;
}

// The upgrades on offer follow from the skills alone. Entering again cannot reroll
// them, and players with the same skills choose from the same cards.
export function pkSeed(kit) {
  let seed = 2166136261;
  for (const char of kit.join("|")) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  return seed >>> 0;
}
export const pkPicks = value => Array.isArray(value) && value.length === PK_PICKS && value.every(n => Number.isInteger(n) && n >= 0 && n <= 2);
// A player's number as a target of skill pictures; the same as in the guild war.
export const pkNid = id => id * 2 + 1;
