// Boss event rules shared by the browser and the battle service
// (server/world-boss.mjs). The damage each player deals, as "討伐點" (hunt
// points), comes off one server-wide pool. Design: docs/world-boss-design.md.

// Two separate events with the same rules, each with its own pool, ranking,
// rewards and timetable:
// - world (世界王): everyone shares one map (standalone-world-boss-arena-protocol.js);
// - dungeon (副本王): the original event. Each player or party fights in their own
//   copy. It keeps the original /world-boss address, so its saved records, its
//   settings and game pages cached before the split go on working.
// The rewards are separate so that one event can be tuned without the other.
// attack and size multiply the queen's own damage and body (worldBossHunt in
// build/main); the soldiers she calls are the same in both. They are defaults:
// the dashboard can change them (server/world-boss-settings.mjs), and the event
// then carries the values in force (bossStrength).
// boss is the key of who appears, in BOSSES below and BOSS_TEXT in
// standalone-world-boss.js. The last-hit hint there states the numbers they share.
export const BOSS_MODES = Object.freeze({
  world: Object.freeze({ boss: "phreeoni", path: "shared-boss", startMinute: 30, attack: 3, size: 1.5, rewards: Object.freeze({ lastHitCard: .1, rankLimit: 5, burrowLoot: .1 }) }),
  dungeon: Object.freeze({ boss: "phreeoni", path: "world-boss", startMinute: 0, attack: 1, size: 1, rewards: Object.freeze({ lastHitCard: .1, rankLimit: 5, burrowLoot: .1 }) }),
});

// Exported collision cell. Both modes spawn at its centre, minimap (98, 90).
export const SOGRAT_BOSS_AT = Object.freeze([98, 107]);

// Times are game seconds. A hunt runs at a fixed 2x pace, so they pass twice as fast.
export const PHREEONI = Object.freeze({
  tongue: Object.freeze({ cooldown: 6, reach: 550, width: 90, warning: 1, damage: 1.8, slowSecs: .8, perHode: .1, maxHodes: 3 }),
  quake: Object.freeze({ cooldown: 11, radius: 58, gap: 130, warning: 1, second: .8, damage: 1.7 }),
  burrow: Object.freeze({ cooldown: 14, warning: 1.1, dive: .45, open: .35, sink: .25, rest: 1.5, bursts: Object.freeze([
    Object.freeze({ radius: 95, damage: 1.6 }), Object.freeze({ radius: 95, damage: 1.6 }), Object.freeze({ radius: 130, damage: 2.2 }),
  ]) }),
  stone: Object.freeze({ cooldown: 20, radius: 200, warning: 4, secs: 6 }),
  // The fan opens `back` px behind his middle, so that all of his body is inside:
  // standing on him is no way out. reach and bite are measured from his middle.
  swallow: Object.freeze({
    cooldown: 16, secs: 4, reach: 480, half: 40 * Math.PI / 180, back: 122, bite: 170, damage: 8, push: 180,
    pull: .6, hodePull: 300, mouth: 1.5, blink: 1,
  }),
  whirl: Object.freeze({ cooldown: 12, warning: 1, secs: 6, radius: 190, tick: .5, damage: 1.7, dizzy: 2 }),
  fury: Object.freeze({ damage: 1.3, speed: 1.3, haste: .7, tint: 0xff9a90 }),
  // No swallow or whirlwind right after the tongue slowed someone. A hero turned to
  // stone gets no such mercy: he follows up with whatever is ready.
  guard: 2,
});

// The multipliers of the current hunt. An older service does not send them.
export function bossStrength(mode, event) {
  const { attack, size } = BOSS_MODES[mode], sent = event?.strength;
  const pick = (value, fallback) => Number.isFinite(value) && value > 0 && value <= 50 ? value : fallback;
  return { attack: pick(sent?.attack, attack), size: pick(sent?.size, size) };
}

// Damage worth one plain bar of your own boss is 1000 points, whatever the HP.
export const WORLD_BOSS_POINTS_PER_BAR = 1000;
// When her bar empties she burrows, comes back at full HP, and this is added.
export const WORLD_BOSS_BURROW_BONUS = 200;
// Real seconds from the shared event opening. Joining or restarting a run
// does not reset the rate.
export const WORLD_BOSS_INITIAL_POINTS_PER_SEC = 220;
export const WORLD_BOSS_MAX_POINTS_PER_SEC = 300;
export const WORLD_BOSS_RAMP_SECS = 300;
// Who reports: an anonymous id per browser profile now; accounts later. The
// service turns {kind, id} into its player key ("anon:…", "account:…").
export const WORLD_BOSS_KINDS = Object.freeze(["anon", "account"]);
export const WORLD_BOSS_REPORT_SECS = 2;
// Personal countdown in game seconds. The shared hunt uses a separate real-time clock.
export const WORLD_BOSS_RUN_SECS = 15 * 60;
// Solo and party hunts use the same fixed battle speed. Reports use real time.
export const WORLD_BOSS_PACE = 2;
// The service keeps the latest happenings of an event (who made the queen burrow,
// phase changes, the last hit) so every player sees that others are fighting too.
export const WORLD_BOSS_FEED_KEEP = 30;
export const WORLD_BOSS_FEED_SHOWN = 12;
// The south gate subscribes to announcements from the battle service: the coming
// event this many minutes ahead, its start, and these feed entries (not every join
// or burrow). The single-player fountain plaza does not subscribe.
export const WORLD_BOSS_NOTICE_MINUTES = 15;
// After an event ends the south gate shows how it ended for this long.
export const WORLD_BOSS_RESULT_MINUTES = 15;
export const WORLD_BOSS_NOTICES = Object.freeze(["phase", "low", "defeated", "escaped"]);
// What belongs to a boss rather than to an event: the stage it is fought on, its
// card (last hit only), its pet egg (eggIcon is the picture) and its gear.
// bar: how many plain bars its own bar holds. A thicker one takes longer to empty,
// so the boss burrows less often, and the points for the same damage stay the same.
// gear weights: burrows and participation use them locally, the battle service for
// the top-five contribution award. The last hit draws evenly from the same items.
// These are defaults: the dashboard can replace the items and every chance (bossLoot).
export const BOSSES = Object.freeze({
  maya: Object.freeze({ stage: "ant_nest", bar: 1, card: 4146, egg: 9149, eggIcon: 9009, gear: Object.freeze([
    Object.freeze({ id: 2234, weight: 4 }), // Tiara
    Object.freeze({ id: 2235, weight: 3 }), // Crown
    Object.freeze({ id: 2615, weight: 3 }), // Safety Ring
  ]) }),
  phreeoni: Object.freeze({ stage: "sograt_desert", bar: 2, card: 4121, egg: 9151, eggIcon: 9151, gear: Object.freeze([
    Object.freeze({ id: 2288, weight: 4 }), // Mr. Scream
    Object.freeze({ id: 2248, weight: 3 }), // Western Grace
    Object.freeze({ id: 2615, weight: 3 }), // Safety Ring
    Object.freeze({ id: 2604, weight: 3 }), // Glove
    Object.freeze({ id: 1219, weight: 2 }), // Gladius: rarer, as not every class can use it
  ]) }),
});
export const bossOf = mode => BOSSES[BOSS_MODES[mode].boss];
// A request says which boss the player's game has. Pages from before the first
// change of boss say nothing, and they all have Maya.
export const FIRST_BOSS = "maya";
export const isBossCard = id => Object.values(BOSSES).some(boss => boss.card === id);
// Hunt gear is top-tier whatever stage tier the map has (it is not on the stage
// list, so it would count as tier 1, item level 10): tier 4 at the level of the T4
// stage (Geffen Dungeon, Lv 56–60). Burrow and participation gear use the usual
// tier 3+ MVP roll. Contribution and last-hit gear are always Relic.
export const WORLD_BOSS_LOOT_TIER = 4;
export const WORLD_BOSS_LOOT_LEVEL = 60;
export const WORLD_BOSS_RELIC_QUALITY = 5;
export const WORLD_BOSS_RANK_LIMIT = BOSS_MODES.dungeon.rewards.rankLimit;
// What a hunt gives: { card, burrow, gear: [[id, weight, last], …] }. card and
// burrow are the chances in % of the card on the last hit and of an item when the
// boss burrows. weight is an item's share of the burrow, participation and
// contribution draws, last its share of the last hit's when that is not the card.
// The service sends a table only while the dashboard has set one.
export const WORLD_BOSS_LOOT_ROWS = 12;
export const WORLD_BOSS_LOOT_WEIGHT = 1000;
export function defaultLoot(mode, boss = bossOf(mode)) {
  const { lastHitCard, burrowLoot } = BOSS_MODES[mode].rewards;
  return { card: lastHitCard * 100, burrow: burrowLoot * 100, gear: boss.gear.map(({ id, weight }) => [id, weight, 1]) };
}
// known(id) says whether an item exists.
export function validLoot(loot, known = () => true) {
  // Chances go in steps of 0.1%.
  const chance = n => Number.isFinite(n) && n >= 0 && n <= 100 && Math.abs(n * 10 - Math.round(n * 10)) < 1e-6;
  const share = n => Number.isSafeInteger(n) && n >= 0 && n <= WORLD_BOSS_LOOT_WEIGHT;
  if (!loot || typeof loot !== "object" || Object.keys(loot).sort().join() !== "burrow,card,gear" || !chance(loot.card) || !chance(loot.burrow) ||
    !Array.isArray(loot.gear) || !loot.gear.length || loot.gear.length > WORLD_BOSS_LOOT_ROWS) return false;
  if (!loot.gear.every(row => Array.isArray(row) && row.length === 3 && Number.isSafeInteger(row[0]) && row[0] > 0 && known(row[0]) &&
    share(row[1]) && share(row[2]) && row[1] + row[2] > 0)) return false;
  // Participation always gives an item to those who have the egg, so one must be left to draw.
  return new Set(loot.gear.map(row => row[0])).size === loot.gear.length && loot.gear.some(row => row[1]) &&
    (loot.card === 100 || loot.gear.some(row => row[2]));
}
// The table in force, from what the service sent.
export const bossLoot = (mode, sent) => validLoot(sent) ? sent : defaultLoot(mode);
// Each row's chance (0–1) in the draws of column 1 (weight) or 2 (last), among themselves.
export function lootShares(loot, column) {
  const total = loot.gear.reduce((sum, row) => sum + row[column], 0);
  return loot.gear.map(row => total ? row[column] / total : 0);
}
// One server-side draw for the winning report. The separate participation roll
// has different weights and can never award the card.
export function worldBossLastHitItem(boss, loot, random = Math.random) {
  const card = loot.card / 100, roll = random();
  if (roll < card) return boss.card;
  const rows = loot.gear.filter(row => row[2]), each = (1 - card) / rows.reduce((sum, row) => sum + row[2], 0);
  let upTo = 0;
  return (rows.find(row => roll < card + (upTo += row[2]) * each) ?? rows.at(-1))[0];
}
export function worldBossGear(loot, random = Math.random) {
  const rows = loot.gear.filter(row => row[1]);
  let roll = random() * rows.reduce((sum, row) => sum + row[1], 0);
  for (const [id, weight] of rows) if ((roll -= weight) < 0) return id;
  return rows.at(-1)[0];
}
// The item one burrow drops, or null.
export function worldBossBurrowItem(loot, random = Math.random) {
  return random() < loot.burrow / 100 ? worldBossGear(loot, random) : null;
}

// The stream's state is sent at most this often, and only when it changed.
export const WORLD_BOSS_STREAM_SECS = 5;
// The shared pool is announced once when it drops to this share.
export const WORLD_BOSS_LOW_SHARE = .1;
// Burrows one report may claim; each needs a full bar of damage, so a couple per
// two-second report is already generous.
export const WORLD_BOSS_MAX_BURROWS = 3;
// Phases of the shared pool, the same thresholds as the practice queen's HP.
export const WORLD_BOSS_PHASES = Object.freeze({ eggs: .66, enraged: .33 });
export const WORLD_BOSS_FIRST_POOL = 90000;
// The pool never drops below this. Raised 50 times (from 1000) after a pool at the
// old floor lasted about 30 s against twenty players; a saved pool from before is
// multiplied by WORLD_BOSS_POOL_SCALE once when the service loads it.
export const WORLD_BOSS_MIN_POOL = 50000;
// With a pool that grows with the crowd, every hunter who has earned this many
// points (one solo bar) brings their own part of HP. The part is calibrated
// like a whole pool, from this first value.
export const WORLD_BOSS_CROWD_POINTS = 1000;
export const WORLD_BOSS_FIRST_PART = 50000;
export const WORLD_BOSS_MIN_PART = 5000;
export const WORLD_BOSS_POOL_SCALE = 50;
// An hourly start and the length of the hunt are independent.
export const WORLD_BOSS_DEFAULT_TIMES = "always";
export const WORLD_BOSS_DEFAULT_MINUTES = 30;

const ID = /^[A-Za-z0-9_-]{16,64}$/, RUN = /^[A-Za-z0-9_-]{8,40}$/;

// A fresh claim ID belongs to one settlement attempt, including its retries.
// The service supplies the player key, final rank and prize.
export function validWorldBossRankClaim(value) {
  if (!value || !WORLD_BOSS_KINDS.includes(value.kind) ||
      typeof value.id !== "string" || !ID.test(value.id) ||
      typeof value.run !== "string" || !RUN.test(value.run) ||
      typeof value.eventId !== "string" || !/^T?\d{12}$/.test(value.eventId) ||
      typeof value.claimId !== "string" || !/^[a-f0-9]{24}$/.test(value.claimId)) return null;
  const { kind, id, run, eventId, claimId } = value;
  return { kind, id, run, eventId, claimId };
}

export function worldBossShare(left, max) {
  return max > 0 ? Math.max(0, Math.min(1, left / max)) : 0;
}

export function worldBossPhase(share) {
  return share <= WORLD_BOSS_PHASES.enraged ? 3 : share <= WORLD_BOSS_PHASES.eggs ? 2 : 1;
}

// Points for damage on one's own boss: 1000 for each plain bar (BOSSES) in its HP.
export function worldBossPoints(damage, maxHp, bar = 1) {
  return maxHp > 0 && damage > 0 ? damage / maxHp * bar * WORLD_BOSS_POINTS_PER_BAR : 0;
}

// The dashboard can change all three: first and max in points, ramp in seconds.
export const WORLD_BOSS_RATE = Object.freeze({
  first: WORLD_BOSS_INITIAL_POINTS_PER_SEC, max: WORLD_BOSS_MAX_POINTS_PER_SEC, ramp: WORLD_BOSS_RAMP_SECS,
});
export function worldBossPointsPerSecond(elapsedSecs, { first, max, ramp } = WORLD_BOSS_RATE) {
  const progress = Math.max(0, Math.min(1, elapsedSecs / ramp));
  return first + (max - first) * progress;
}

// Integrate over one reporting interval in milliseconds since event start.
// The midpoint is the exact average for the linear part. Split off any time
// beyond the ramp so crossing its end is counted correctly.
export function worldBossPointLimit(fromMs, toMs, rate = WORLD_BOSS_RATE) {
  const start = Math.max(0, fromMs);
  if (toMs <= start) return 0;
  const rampMs = Math.max(0, Math.min(toMs, rate.ramp * 1000) - start);
  const flatMs = toMs - start - rampMs;
  const average = worldBossPointsPerSecond((start + rampMs / 2) / 1000, rate);
  return (rampMs * average + flatMs * rate.max) / 1000;
}

// Summing fractional reports can leave a whole point just below an integer.
// Keep full precision for damage and ranking, correct only the displayed total.
export function worldBossWholePoints(points) {
  return Math.floor(points + 1e-8);
}

export function cleanName(value, length = 16) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, length) : "";
}

// A status request says who asks ({kind, id}); a report adds a run, a sequence
// number and the points earned since the last accepted report. Null if invalid.
export function validWorldBossRequest(value) {
  if (!value || typeof value !== "object" || !WORLD_BOSS_KINDS.includes(value.kind) || !ID.test(value.id ?? "")) return null;
  const request = { kind: value.kind, id: value.id, name: cleanName(value.name), job: cleanName(value.job, 24),
    boss: typeof value.boss === "string" && /^[a-z_]{1,24}$/.test(value.boss) ? value.boss : FIRST_BOSS };
  if (value.run === undefined) return request;
  if (!RUN.test(value.run) || !Number.isSafeInteger(value.seq) || value.seq < 1 || value.seq > 1e6) return null;
  if (typeof value.points !== "number" || !Number.isFinite(value.points) || value.points < 0 || value.points > 1e6) return null;
  // Optional diagnostics from newer clients must never affect scoring.
  if (Number.isFinite(value.rawDamage) && value.rawDamage >= 0 && value.rawDamage <= Number.MAX_SAFE_INTEGER)
    request.rawDamage = value.rawDamage;
  if (!request.name) return null;
  if (value.eventId !== undefined) {
    if (typeof value.eventId !== "string" || !/^T?\d{12}$/.test(value.eventId)) return null;
    request.eventId = value.eventId;
  }
  const burrows = value.burrows ?? 0;
  if (!Number.isSafeInteger(burrows) || burrows < 0 || burrows > WORLD_BOSS_MAX_BURROWS) return null;
  return { ...request, run: value.run, seq: value.seq, points: value.points, burrows };
}

// The two cutoffs include their endpoints in the stable interval. Older
// settings only specify the upper cutoff (goal).
export const WORLD_BOSS_TUNING = Object.freeze({ goal: 5, grow: .25, shrink: .2 });
// Measure real minutes from the event opening, independent of the hunt window.
export function nextWorldBossPool(pool, { result, minutes, share, players = 1, min = WORLD_BOSS_MIN_POOL, goal = WORLD_BOSS_TUNING.goal, growBefore = goal * 9 / 10, grow = WORLD_BOSS_TUNING.grow, shrink = WORLD_BOSS_TUNING.shrink }) {
  let next = pool;
  if (result === "defeated") {
    if (minutes < growBefore && grow) next = Math.max(pool, Math.round(pool * (1 + grow) / 100) * 100);
    // Round up to a hundred so the reduction never exceeds shrink.
    if (minutes > goal && shrink) next = Math.min(pool, Math.ceil(pool * (1 - shrink) / 100) * 100);
  } else if (result === "escaped" && players > 0 && shrink) {
    next = Math.min(pool, Math.round(pool * Math.max(1 - shrink, 1 - share) / 100) * 100);
  }
  return Math.max(min, next);
}

// "always" starts a hunt every hour at startMinute. Explicit HH:MM lists use the given
// UTC offset. An empty interval still reports the next scheduled start.
export function worldBossWindow(at, { times = WORLD_BOSS_DEFAULT_TIMES, minutes = WORLD_BOSS_DEFAULT_MINUTES, offset = 480, startMinute = 0 } = {}) {
  if (times === "always") {
    const duration = minutes * 6e4;
    // Longer custom hunts retain their old cadence rather than overlapping.
    const interval = Math.max(36e5, duration);
    const first = startMinute * 6e4, start = first + Math.floor((at - first) / interval) * interval;
    // Preserve the service's UTC IDs so a restart can resume an open event.
    const window = startsAt => ({
      id: "T" + new Date(startsAt).toISOString().slice(0, 16).replace(/[-:T]/g, ""),
      startsAt, endsAt: startsAt + duration,
    });
    return { current: at < start + duration ? window(start) : null, next: window(start + interval) };
  }
  const day = 864e5, local = at + offset * 6e4, midnight = Math.floor(local / day) * day - offset * 6e4;
  const starts = [];
  for (const dayStart of [midnight - day, midnight, midnight + day]) for (const time of times) {
    const [h, m] = time.split(":").map(Number);
    starts.push(dayStart + (h * 60 + m) * 6e4);
  }
  starts.sort((a, b) => a - b);
  const current = starts.find(start => start <= at && at < start + minutes * 6e4) ?? null;
  const next = starts.find(start => start > at) ?? null;
  const id = start => new Date(start + offset * 6e4).toISOString().slice(0, 16).replace(/[-:T]/g, "");
  return {
    current: current === null ? null : { id: id(current), startsAt: current, endsAt: current + minutes * 6e4 },
    next: next === null ? null : { id: id(next), startsAt: next, endsAt: next + minutes * 6e4 },
  };
}
