// How far a browser may move its own player. The guild war and the PK arena share this.
// The browser reports positions, so each player has an allowance that fills up with time:
// their real speed, and some room for uneven connections and short bonuses.
const SLACK = 1.25;
// Whoever carries a skill that speeds them up gets this on top, up to TOP px per ms.
const SKILL = 1.6, TOP = .55;
const SWIFT = new Set(["retreat", "hiding", "shadowstep", "sprint", "union", "advanced_wind_walk", "advanced_chase_walk", "advanced_cart_boost"]);
// Speed found during a battle counts less the more there is, as in the game.
export const battleSpeed = found => found > 0 ? found / (1 + found / 2) : found;
// A slow takes this long to reach the browser and come back in its messages.
const GRACE_MS = 500;
// The most a player can save up, and what a new one starts with.
export const WALK_MAX = 220, WALK_START = 48;

// pace: the character's own speed in map pixels per second. Returns pixels per ms.
export function walkRate(pace, skills) {
  const own = pace / 1000 * SLACK;
  return Math.max(own, Math.min(TOP, own * (skills.some(id => SWIFT.has(id)) ? SKILL : 1)));
}
// The browser halves its own speed. This is for one that does not.
export function slowDown(p, at, seconds) {
  if (!p || !seconds) return;
  const old = p.slowed;
  p.slowed = { from: old?.until > at ? old.from : at + GRACE_MS, until: Math.max(old?.until ?? 0, at + seconds * 1000) };
}
// Called for every position that arrives. A connection may stall for a second.
export function walkCredit(p, at, rate) {
  // Stunned players cannot bank the missed steps for a burst on release.
  const since = Math.max(p.lastMove, p.stunnedUntil ?? 0);
  const slowed = p.slowed && at >= p.slowed.from && at < p.slowed.until;
  p.moveCredit = Math.min(WALK_MAX, p.moveCredit + Math.max(0, Math.min(1000, at - since)) * (slowed ? rate / 2 : rate));
  p.lastMove = at;
  return p.moveCredit;
}
