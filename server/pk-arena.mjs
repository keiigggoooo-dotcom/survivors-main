// The PK arena (extensions/pk-arena): rooms of up to PK_CAP players who come and
// go as they like. It fights like the guild war and with the same code: browsers send
// where they walk and which skill they use on whom, and this service works out range,
// cooldowns, hits, damage, healing and HP. Players bring their own gear, which
// pk-arena-kit.mjs checks and adds up. It keeps everything in memory and never touches
// a character.
// Teams are parties from the south gate: the party service reserves their places
// here, one ticket per member, so a browser cannot name its own team mates.
// Public rooms are split by power. A room code is an agreement between players, so
// those rooms take everybody.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { WebSocket, WebSocketServer } from "ws";
import {
  PK_PROTOCOL, PK_CAP, PK_TEAM_CAP, PK_LEVELS, PK_BATTLE_LEVEL, PK_TICK_MS, PK_PROTECT_MS, PK_COMBAT_MS, PK_OFFLINE_MS, PK_SEAT_MS,
  PK_MAX_ACTIONS, PK_REACH, PK_MAP, PK_CELL, PK_WIDTH, PK_HALL, PK_SPAWNS,
  PK_IN, PK_DOWN, PK_SAFE, PK_HELD, PK_AWAY, PK_HIT, PK_MISS, PK_HEAL, PK_REVIVE,
  pkHours, pkLevel, pkPicks, pkSeed, pkTag, pkToken,
} from "../ro-survivors-frontend-2026-12-02/extensions/pk-arena/protocol.js";
import { validatePartyProfile } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";
import { createWarCombat, prepareCombat, train, artifactPace, setBattleArtifact, battleArtifact } from "./guild-war-combat.mjs";
import { WALK_START, slowDown, walkCredit, walkRate } from "./walking.mjs";
import { createPkSettings } from "./pk-arena-settings.mjs";
import { pkKit } from "./pk-arena-kit.mjs";

const REFRESH_TICKS = 10, IDLE_MS = 300000;
const HOLD_MS = 120000;            // an unused ticket keeps its place this long
const SIDES = "ABCDEFGHIJKLMNOP";  // a party's name in its room, at most one per player
const MESSAGE_RATE = 25, MESSAGE_BURST = 60;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// The same mask the browser walks on. Nobody stands inside a wall or crosses one.
const walk = readFileSync(new URL(`../ro-survivors-frontend-2026-12-02/assets/maps/${PK_MAP.map}/walk.bin`, import.meta.url));
export const pkWalkable = (x, y) => x >= PK_HALL.x0 && x <= PK_HALL.x1 && y >= PK_HALL.y0 && y <= PK_HALL.y1 && walk[Math.floor(y / PK_CELL) * PK_WIDTH + Math.floor(x / PK_CELL)] === 1;
if (!PK_SPAWNS.every(([x, y]) => pkWalkable(x, y))) throw Error("The PK arena map does not match its spawn points");
function clear(from, x, y) {
  const far = Math.hypot(x - from.x, y - from.y);
  let blocked = 0;
  for (let step = 8; step < far; step += 8) {
    // Two samples of a turn can cut the corner of a wall. The thinnest wall is wider.
    blocked = pkWalkable(from.x + (x - from.x) * step / far, from.y + (y - from.y) * step / far) ? 0 : blocked + 1;
    if (blocked > 2) return false;
  }
  return pkWalkable(x, y);
}

function createRoom(id, code, level, { now, random, cap, settings, depart }) {
  const players = new Map(), budgets = new Map();
  let ticks = 0, effects = new Map(), casts = [];
  const say = (p, message) => { if (p.online) p.send(JSON.stringify(message)); };
  function shout(message, except = null) {
    const text = JSON.stringify(message);
    for (const p of players.values()) if (p !== except && p.online) p.send(text);
  }
  const alive = p => p.ready && p.hp > 0;
  const row = p => [p.id, p.name, p.shown, p.team, p.kills, p.deaths, p.streak, p.ready ? 1 : 0, p.mhp, battleArtifact(p) ?? 0];
  const held = (p, at) => p.stunnedUntil > at;
  const state = (p, at) => (p.ready ? PK_IN : 0) | (p.ready && p.hp <= 0 ? PK_DOWN : 0) | (p.protect > at ? PK_SAFE : 0) | (held(p, at) ? PK_HELD : 0) | (p.online ? 0 : PK_AWAY);

  // Same pair and kind within one tick become one row, so an area skill with many
  // hits costs one message.
  function effect(from, to, amount, kind) {
    const key = `${from}:${to}:${kind}`, old = effects.get(key);
    if (old) old[2] += amount; else effects.set(key, [from, to, amount, kind]);
  }
  function record(kind, detail) {
    if (kind === "cast") { if (casts.length < 60) casts.push([detail.from, detail.cast[0], detail.cast[2]]); }
    else if (kind === "miss") effect(detail.to, detail.to, 0, PK_MISS);
    // Regeneration is not reported, as in the guild war.
    else if (kind === "heal") effect(detail.from, detail.to, detail.amount, PK_HEAL);
    else if (kind === "control") {
      const target = players.get(detail.to), at = now();
      if (!target) return;
      target.dirty = true;
      slowDown(target, at, detail.slow);
      say(target, { t: "hold", stun: detail.stun, slow: detail.slow, x: target.x, y: target.y });
    }
  }
  const targets = (p, at) => [...players.values()].filter(q => alive(q) && q.protect <= at && q.guild !== p.guild);
  // The public hit numbers are rounded and merged by victim. Keep exact, private
  // per-skill totals instead, including the largest hit on any one victim.
  function onDamage(p, skill, amount) {
    const row = p.damage.get(skill) ?? [skill, 0, 0];
    row[1] += amount;
    row[2] = Math.max(row[2], amount);
    p.damage.set(skill, row);
    p.changedDamage.add(row);
  }
  const combat = createWarCombat({ players, targets, level: () => PK_BATTLE_LEVEL, random, record, strike, drain, onDamage });

  // The guild war's rule: a few percent of a skill's damage reach a player, and one
  // attacker takes at most a burst (400 HP) and then so much a second (200) from one
  // target. Administrators can change these numbers (pk-arena-settings.mjs). The war counts
  // that before the defence, with issued gear that hardly has any. Here it is the HP
  // really lost: own gear can block nine tenths, and nobody would ever fall.
  function strike(p, id, raw, at, reflected = false, magic = false, fire = false) {
    const target = players.get(id);
    if (!target || !alive(p) || !alive(target) || target.guild === p.guild || !Number.isFinite(raw) || raw <= 0) return 0;
    const { rules } = settings, key = p.id + ":" + id, budget = budgets.get(key) ?? { at, credit: rules.pvpBurst };
    budget.credit = Math.min(rules.pvpBurst, budget.credit + Math.max(0, at - budget.at) / 1000 * rules.pvpRefill); budget.at = at;
    budgets.set(key, budget);
    if (budget.credit <= 0) return 0;
    p.protect = 0; p.dirty = true;
    const lost = hurt(p, target, raw * rules.pvp / 100, budget.credit, at, reflected, magic, fire);
    budget.credit -= lost;
    return lost;
  }
  function hurt(from, target, damage, most, at, reflected, magic, fire) {
    if (target.protect > at) return 0;
    combat.sustain(target, at);
    if (!alive(target)) return 0;
    const amount = Math.min(target.hp, most, combat.defend(target, damage, at, from, magic, fire));
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    effect(from.id, target.id, amount, PK_HIT);
    target.hp -= amount; target.lastHitBy = from; target.lastHitAt = at; target.dirty = true;
    if (target.hp > 0) { if (!reflected) combat.reflect(target, from, amount, at); }
    else fall(target, from, at);
    return amount;
  }
  // HP the player's own card takes. Falling to it in a fight counts for the last attacker.
  function drain(p, amount, at) {
    p.hp = Math.max(0, p.hp - amount); p.dirty = true;
    if (!p.hp) fall(p, p.lastHitBy && at - p.lastHitAt < PK_COMBAT_MS ? p.lastHitBy : null, at);
  }
  function fall(target, from, at) {
    const kaizel = target.effects.kaizel?.until > at ? target.effects.kaizel.revive : 0;
    target.effects = {}; target.fields = {}; target.stunnedUntil = 0;
    if (kaizel || target.revive > 0) {
      if (!kaizel) target.revive--;
      target.hp = target.mhp * (kaizel || 1); target.protect = at + 1000; target.life++;
      effect(target.id, target.id, 0, PK_REVIVE);
      // The same place, a new life: skills already on their way do not count.
      say(target, { t: "life", life: target.life });
      lives(target);
    } else defeat(target, from, at);
  }

  // As far as possible from everyone who could attack, with some variation.
  function spawnPoint(p) {
    const foes = [...players.values()].filter(o => o !== p && alive(o) && o.guild !== p.guild);
    const spots = PK_SPAWNS.map(([x, y]) => ({ x, y, far: Math.min(1e9, ...foes.map(o => distance(o, { x, y }))) }))
      .sort((a, b) => b.far - a.far);
    return spots[Math.floor(random() * (foes.length ? 3 : spots.length))];
  }
  const lives = p => shout({ t: "alive", id: p.id, life: p.life }, p);
  function place(p, at, share = 1) {
    const spot = spawnPoint(p);
    Object.assign(p, { x: spot.x, y: spot.y, hp: Math.max(1, p.mhp * share), respawn: 0, protect: at + PK_PROTECT_MS, life: p.life + 1, effects: {}, fields: {}, stunnedUntil: 0,
      regenAt: at, regen5At: at + 5000, lastMove: at, moveCredit: WALK_START, slowed: null, lastHitBy: null, lastHitAt: 0, dirty: true });
    say(p, { t: "spawn", x: p.x, y: p.y, life: p.life, hp: Math.ceil(p.hp), safe: PK_PROTECT_MS });
    lives(p);
  }

  // before: what this person left behind a moment ago (see depart() below).
  function join({ token, address, profile, kit, team, before, send, close }) {
    let id = 1; while (players.has(id)) id++;
    const at = now();
    const p = { id, token, address, room: null, name: profile.name, shown: profile.look, kit, team, guild: team ?? "solo:" + id, send, close, online: true, awayAt: 0, seenAt: at,
      // What the guild war's combat works with.
      look: { job: kit.job }, build: kit.build, stats: kit.stats, body: kit.body, skillMods: kit.skillMods, skills: [], picks: [], fields: {}, effects: {},
      ready: false, hp: 0, mhp: kit.stats.mhp,
      damage: before?.token === token ? before.damage : new Map(), changedDamage: new Set(),
      // The war takes one copy of a card, so one Osiris. Several would be several lives here.
      revive: Math.min(before?.revive ?? 1, kit.stats.revives || 0), x: PK_SPAWNS[0][0], y: PK_SPAWNS[0][1], f: 0, life: 0, respawn: before?.respawn ?? 0, share: before?.share ?? 1, protect: 0,
      lastMove: at, moveCredit: 0, movedAt: 0, putAt: 0, offAt: 0, slowed: null, kills: 0, deaths: before?.deaths ?? 0, streak: 0, best: 0, lastHitBy: null, lastHitAt: 0, dirty: true };
    players.set(id, p);
    shout({ t: "join", p: row(p) }, p);
    return p;
  }
  function setArtifact(p,item) {
    if (players.get(p.id)!==p || !setBattleArtifact(p,item)) return;
    if(p.ready)p.pace=walkRate(artifactPace(p,p.kit.pace),p.skills);
    p.dirty=true;
    shout({t:"artifact",id:p.id,item:battleArtifact(p)??0,mhp:p.mhp,hp:Math.ceil(p.hp)});
  }
  function welcome(p) {
    const { kit } = p, { pool, fixed, max } = kit.select([]), at = now();
    say(p, { t: "welcome", me: p.id, room: { id, code, level }, cap, team: p.team, entered: p.ready, skills: p.skills, x: p.x, y: p.y, life: p.life, hp: Math.ceil(p.hp),
      stun: held(p, at) ? (p.stunnedUntil - at) / 1000 : 0,
      dead: p.ready && p.hp <= 0 ? Math.max(0, p.respawn - at) : 0, cooldowns: p.ready ? waits(p, at) : {},
      kit: { power: kit.power, basic: kit.basic, mhp: p.mhp, pool, fixed, max, dropped: kit.dropped },
      damage: [...p.damage.values()],
      players: [...players.values()].map(row), lives: [...players.values()].map(o => [o.id, o.life]) });
    for (const other of players.values()) other.dirty = true;
  }
  function defeat(p, killer, at) {
    p.stunnedUntil = 0; p.hp = 0; p.deaths++; p.streak = 0; p.effects = {}; p.fields = {}; p.dirty = true;
    const wait = settings.respawnMs(p.deaths), by = killer && players.get(killer.id) === killer ? killer : null;
    p.respawn = at + wait;
    if (by) { by.kills++; by.streak++; by.best = Math.max(by.best, by.streak); }
    shout({ t: "kill", by: by?.id ?? null, to: p.id, streak: by?.streak ?? 0, score: [p, ...by ? [by] : []].map(o => [o.id, o.kills, o.deaths, o.streak]), wait });
  }
  // Leaving in the middle of a fight is a defeat, not an escape.
  function remove(p) {
    if (players.get(p.id) !== p) return;
    if (alive(p) && p.lastHitBy && now() - p.lastHitAt < PK_COMBAT_MS) defeat(p, p.lastHitBy, now());
    players.delete(p.id);
    for (const other of players.values()) {
      if (other.lastHitBy === p) other.lastHitBy = null;
      budgets.delete(p.id + ":" + other.id); budgets.delete(other.id + ":" + p.id);
    }
    shout({ t: "leave", id: p.id });
    depart(p);
  }

  // The chosen skills and upgrades, once per visit. The service lists the skills itself
  // and derives every upgrade on offer, so only positions in those lists count.
  function enter(p, { skills, picks }) {
    if (!Array.isArray(skills) || skills.length > 12 || !skills.every(id => typeof id === "string") || !pkPicks(picks)) return false;
    if (p.ready) return true;
    const at = now(), equipped = new Set(p.kit.select(skills).equipped);
    // Always in the same order, or the order would reroll the upgrades.
    p.skills = p.kit.select([]).pool.filter(id => equipped.has(id));
    p.rollSeed = pkSeed([p.kit.basic, ...p.skills]);
    prepareCombat(p, at, true);
    if (!picks.every((choice, index) => train(p, PK_BATTLE_LEVEL, index, choice))) { say(p, { t: "again" }); return true; }
    p.ready = true; p.cooldowns = {};
    p.pace = walkRate(artifactPace(p,p.kit.pace), p.skills);
    shout({ t: "enter", id: p.id }, p);
    // Still waiting to get up again: leaving and coming back does not shorten that.
    if (p.respawn > at) { p.hp = 0; p.dirty = true; welcome(p); return true; }
    place(p, at, p.share);
    return true;
  }
  const waits = (p, at) => Object.fromEntries(Object.entries(p.cooldowns).filter(([, until]) => until > at).map(([skill, until]) => [skill, until - at]));
  function move(p, { x, y, f, life, a }) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isInteger(f) || f < 0 || f > 7 || !Number.isSafeInteger(life)) return false;
    if (a !== undefined && (!Array.isArray(a) || a.length > PK_MAX_ACTIONS || !a.every(intent => Array.isArray(intent) && intent.length === 3 && typeof intent[0] === "string"))) return false;
    const at = now();
    p.seenAt = at;
    // Sent before the browser heard about the last revival.
    if (!alive(p) || life !== p.life) return true;
    combat.sustain(p, at);
    if (!alive(p)) return true;
    if (held(p, at)) return true;
    walkCredit(p, at, p.pace);
    const far = Math.hypot(x - p.x, y - p.y);
    if (far <= p.moveCredit && clear(p, x, y)) {
      p.moveCredit -= far; p.offAt = 0;
      if (far) p.movedAt = at;
      if (far > .5 || f !== p.f) p.dirty = true;
      p.x = x; p.y = y; p.f = f;
    } else {
      // Too far, or for a second somewhere else: a wall is in between, and it stays there.
      p.offAt ||= at;
      if ((far > PK_REACH || far > 3 && at - p.offAt > 1000) && at - p.putAt > 500) { p.putAt = at; p.offAt = 0; say(p, { t: "put", x: p.x, y: p.y }); }
    }
    if (!a?.length) return true;
    for (const [skill, target, targetLife] of a) {
      if (!alive(p)) break;
      const known = target !== null && Number.isSafeInteger(target) && players.get(target)?.life === targetLife, cooldown = skill === p.kit.basic ? "basic" : skill, before = p.cooldowns[cooldown];
      if (known) combat.cast(p, skill, target, at);
      // The locked player comes first, not alone: out of reach, the skill takes the nearest one.
      if (p.cooldowns[cooldown] === before) combat.cast(p, skill, null, at);
    }
    say(p, { t: "wait", cooldowns: waits(p, at) });
    return true;
  }
  function handle(p, message) {
    if (message.t === "move") return p.ready ? move(p, message) : false;
    if (message.t === "enter") return enter(p, message);
    return false;
  }

  function tick() {
    const at = now(); ticks++;
    for (const p of [...players.values()]) {
      if (!p.online) { if (at - p.awayAt > PK_OFFLINE_MS) { remove(p); p.gone = true; continue; } }
      // Picking skills takes longer.
      else if (at - p.seenAt > (p.ready ? IDLE_MS : IDLE_MS * 2)) { p.online = false; p.awayAt = at; p.done = p.dirty = true; p.close("idle"); }
      if (!p.ready) continue;
      if (p.hp <= 0) { if (at >= p.respawn) place(p, at); }
      else { const { hp } = p; combat.step(p, at); if (Math.ceil(hp) !== Math.ceil(p.hp)) p.dirty = true; }
      if (p.told !== state(p, at)) p.dirty = true;
      if (p.changedDamage.size) {
        say(p, { t: "damage", rows: [...p.changedDamage] });
        p.changedDamage.clear();
      }
    }
    const all = ticks % REFRESH_TICKS === 0, rows = [];
    for (const p of players.values()) if (p.ready && (p.dirty || all)) {
      p.told = state(p, at); p.dirty = false;
      rows.push([p.id, Math.round(p.x), Math.round(p.y), p.f, Math.ceil(p.hp), p.told]);
    }
    const seen = [...effects.values()].map(([from, to, amount, kind]) => [from, to, Math.ceil(amount), kind]);
    if (rows.length || seen.length || casts.length) shout({ t: "f", ...rows.length ? { p: rows } : {}, ...seen.length ? { e: seen } : {}, ...casts.length ? { c: casts } : {} });
    effects = new Map(); casts = [];
    // A forgotten allowance starts full again, so keep it until it would have refilled.
    if (all) for (const [key, budget] of budgets) if (at - budget.at > 1000 * settings.rules.pvpBurst / settings.rules.pvpRefill) budgets.delete(key);
  }
  return { id, code, level, players, join, welcome, setArtifact, remove, handle, tick, say };
}

// file: where the administrators' settings are kept.
export function createPkArena({ now = Date.now, random = Math.random, cap = PK_CAP, maxRooms = 20, file = null, log = () => {} } = {}) {
  // One party never fills a whole room.
  if (!Number.isInteger(cap) || cap <= PK_TEAM_CAP || cap > PK_CAP) throw new RangeError(`PK_ARENA_CAP must be ${PK_TEAM_CAP + 1}–${PK_CAP}`);
  const rooms = new Map(), seats = new Map(), settings = createPkSettings({ file, now, log });
  function open(code, level = null) {
    if (rooms.size >= maxRooms) return null;
    let id = 1; while (rooms.has(id)) id++;
    const room = createRoom(id, code, level, { now, random, cap, settings, depart });
    rooms.set(id, room);
    return room;
  }
  // Parties by owner (the party room), tickets by token. A ticket without a player
  // on the map still counts for the room while that member may come (back).
  const parties = new Map(), tickets = new Map();
  const present = ticket => !!ticket.player && !ticket.player.gone;
  const coming = ({ player, until }) => player ? player.gone && !player.done && now() - player.awayAt < PK_SEAT_MS : until > now();
  const active = ticket => present(ticket) || coming(ticket);
  const exists = room => rooms.get(room.id) === room;
  const taken = (room, except = null) => room.players.size + [...tickets.values()].filter(ticket => ticket !== except && ticket.party.room === room && coming(ticket)).length;
  // A code always leads to its own room. Without one, players go to the busiest room
  // of their power level with enough places: a fight should feel crowded.
  function place(code, level, size = 1) {
    if (code !== null) {
      const room = [...rooms.values()].find(value => value.code === code);
      return !room ? open(code) : taken(room) + size <= cap ? room : null;
    }
    return [...rooms.values()].filter(room => room.code === null && room.level === level && taken(room) + size <= cap)
      .sort((a, b) => taken(b) - taken(a) || a.id - b.id)[0] ?? open(null, level);
  }
  // The public rooms have opening hours, a room code works all day. The hours only close the
  // door: whoever is inside, or on the way in with the party, may stay as long as they like.
  const hours = () => pkHours(settings.rules.openFrom, settings.rules.openUntil, now());
  const shut = code => code === null && !hours().open;
  function settle(party, room) {
    const used = new Set([...room.players.values()].map(p => p.team));
    for (const other of parties.values()) if (other !== party && other.room === room && other.tickets.some(active)) used.add(other.team);
    Object.assign(party, { room, team: [...SIDES].find(side => !used.has(side)) });
  }
  function issue(party) {
    const ticket = { token: randomBytes(24).toString("base64url"), party, player: null, until: now() + HOLD_MS };
    party.tickets.push(ticket); tickets.set(ticket.token, ticket);
    return ticket.token;
  }
  function disband(party) {
    parties.delete(party.owner);
    for (const ticket of party.tickets) tickets.delete(ticket.token);
  }
  // Whoever leaves and comes back within a minute continues where they stopped: the
  // same HP, defeats, waiting time and used-up revival. A new page has a new token and a
  // changed browser any name, so without the token the address decides. In a household
  // the next one in may get it instead, for that one minute.
  const gone = [];
  function depart(p) {
    const at = now(), down = p.respawn > at;
    if (p.ready) gone.push({ at, token: p.token, address: p.address, kills: p.kills, deaths: p.deaths, damage: p.damage, revive: p.revive, respawn: down ? p.respawn : 0, share: down || p.hp <= 0 ? 1 : p.hp / p.mhp });
  }
  function returning(token, address) {
    const recent = gone.filter(old => now() - old.at < PK_SEAT_MS), own = recent.find(old => old.token === token);
    const before = own ?? (address === null ? null : recent.filter(old => old.address === address).sort((a, b) => b.respawn - a.respawn || b.deaths - a.deaths)[0]);
    gone.splice(0, gone.length, ...recent.filter(old => old !== before));
    return before ?? null;
  }
  const near = address => address === null ? 0 : [...rooms.values()].reduce((sum, room) => sum + [...room.players.values()].filter(p => p.address === address).length, 0);
  function drop(player) {
    seats.delete(player.token);
    player.room.remove(player);
    if (!taken(player.room)) rooms.delete(player.room.id);
  }
  // Gone at once, without the moment a dropped player stays on the map.
  function expel(player) {
    Object.assign(player, { online: false, awayAt: now(), gone: true, done: true });
    drop(player); player.close("replaced");
  }
  return {
    cap, rooms,
    // For the admin site: a new rule applies to everyone from the next hit, defeat or entry on.
    manage(actor, request) {
      const result = settings.manage(actor, request);
      return result.error ? result : { ...result, ...this.status() };
    },
    close: () => settings.close(),
    // levels: players in the public rooms of each power level.
    status() {
      const online = list => list.reduce((sum, room) => sum + [...room.players.values()].filter(p => p.online).length, 0), all = [...rooms.values()];
      return { v: PK_PROTOCOL, cap, rooms: rooms.size, players: online(all), levels: [0, ...PK_LEVELS].map((_, level) => online(all.filter(room => room.level === level))),
        respawn: [settings.rules.respawn, settings.rules.respawnStep, settings.rules.respawnMax], hours: hours() };
    },
    // Places for a whole party in one room, or none at all: {tickets} or {error}.
    // owner names the party; asking again gives up what it still held.
    // power: of its strongest member, who decides the level for all of them.
    reserve(owner, size, code = null, power = 0) {
      if (parties.has(owner)) disband(parties.get(owner));
      if (size > PK_TEAM_CAP) return { error: "team_full" };
      if (shut(pkTag(code) ?? null)) return { error: "hours" };
      const level = pkLevel(power), room = place(pkTag(code) ?? null, level, size);
      if (!room) return { error: "full" };
      const party = { owner, code: room.code, level, tickets: [] };
      settle(party, room); parties.set(owner, party);
      return { tickets: Array.from({ length: size }, () => issue(party)) };
    },
    // A new ticket for one member whose party is still here: someone who went home,
    // or who joined the party later. old: their previous ticket, which ends here, even
    // while its player is still on the map (a reloaded page). {ticket} or {error}.
    // Nobody follows the party into a public room below their own level.
    renew(owner, old = null, power = 0) {
      const party = parties.get(owner), last = tickets.get(old);
      if (last && present(last)) expel(last.player);
      this.release(old);
      if (!party?.tickets.some(active)) return { error: "mates_gone" };
      if (party.code === null && pkLevel(power) > party.level) return { error: "level" };
      if (party.tickets.filter(active).length >= PK_TEAM_CAP) return { error: "team_full" };
      if (exists(party.room) && taken(party.room) >= cap) return { error: "full" };
      return { ticket: issue(party) };
    },
    // The member left the party for good. Somebody still fighting stays in the room.
    release(token) {
      const ticket = tickets.get(token);
      if (!ticket || present(ticket)) return;
      tickets.delete(token);
      ticket.party.tickets = ticket.party.tickets.filter(other => other !== ticket);
    },
    playing(token) { const ticket = tickets.get(token); return !!ticket && present(ticket) && ticket.player.online; },
    // A ticket nobody has come in with yet, for a member who missed the start.
    unused(token) { const ticket = tickets.get(token); return !!ticket && !ticket.player && ticket.until > now(); },
    // kit: the checked gear from pkKit(), which also decides the power level.
    // ticket: a party member's place from reserve(). Without one the player is alone.
    // address: the network the player comes from, or null when it is not known.
    join({ token, address = null, profile, kit, code = null, ticket = null, send, close }) {
      const seat = seats.get(token);
      if (seat && !seat.gone) {
        // The same battle after a dropped connection: HP, score, place and gear stay.
        if (seat.online) { seat.online = false; seat.close("replaced"); }
        seat.room.setArtifact(seat,undefined);
        Object.assign(seat, { send, close, online: true, done: false, awayAt: 0, seenAt: now(), lastMove: now(), dirty: true });
        seat.room.welcome(seat);
        return { player: seat };
      }
      // Somebody whose connection was gone for longer still comes back, after closing time too.
      if (ticket === null && shut(code) && (!seat || seat.done)) return { error: "hours" };
      let pass = null, room;
      // One person could otherwise take every place, or bring a crowd against one player.
      const mine = ticket === null ? null : tickets.get(ticket)?.player;
      if (near(address) - (mine && !mine.gone && mine.address === address ? 1 : 0) >= settings.rules.perAddress) return { error: "address" };
      if (ticket === null) room = place(code, pkLevel(kit.power));
      else {
        // Never let a member in without the team: they would be an enemy.
        pass = tickets.get(ticket);
        if (!pass || pass.player?.done) return { error: "no_party" };
        if (present(pass)) expel(pass.player);
        const { party } = pass;
        // The power each member reported to the party decided its level. This is the real one.
        // The game and the service may round the same gear up to two points apart.
        if (party.code === null && pkLevel(kit.power - 2) > party.level) return { error: "level" };
        if (party.tickets.filter(other => other !== pass && active(other)).length >= PK_TEAM_CAP) return { error: "team_full" };
        if (exists(party.room)) room = taken(party.room, pass) < cap ? party.room : null;
        // Everyone was gone for a while. The party moves to a new room together.
        else if ((room = place(party.code, party.level, party.tickets.filter(active).length || 1))) settle(party, room);
      }
      if (!room) return { error: "full" };
      const before = returning(token, address), player = room.join({ token, address, profile, kit, team: pass?.party.team ?? null, before, send, close });
      player.room = room;
      if (pass) pass.player = player;
      if (before?.token === token) player.kills = before.kills;
      seats.set(token, player);
      room.welcome(player);
      return { player };
    },
    handle: (player, message) => player.gone || !player.online ? true : player.room.handle(player, message),
    // done: the player chose to leave. Otherwise the body stays for a moment.
    leave(player, done = false) {
      if (!player.online || player.gone) return;
      player.room.setArtifact(player,undefined);
      player.online = false; player.awayAt = now(); player.dirty = true; player.done = done;
      if (done || !player.ready) { player.gone = true; drop(player); }
    },
    tick() {
      for (const room of [...rooms.values()]) { room.tick(); if (!taken(room)) rooms.delete(room.id); }
      for (const party of [...parties.values()]) if (!party.tickets.some(active)) disband(party);
      while (gone.length && now() - gone[0].at >= PK_SEAT_MS) gone.shift();
      for (const [token, seat] of seats) if (seat.gone && now() - seat.awayAt > PK_SEAT_MS) seats.delete(token);
    },
  };
}

// One household has one IPv4 address, but a whole /64 of IPv6 ones.
export function pkNetwork(address) {
  if (!address?.includes(":")) return address ?? null;
  const [head, tail] = address.split("::").map(part => part ? part.split(":") : []);
  return (tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head).slice(0, 4).join(":") + "::/64";
}

export function mountPkArena(arena, { entry, allowedOrigin, limited, clientAddress, artifacts, joinsPerMinute = 60 }) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16384, perMessageDeflate: false });
  const ticker = setInterval(() => arena.tick(), PK_TICK_MS);
  ticker.unref();
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (ws.quiet) { ws.terminate(); continue; }
      ws.quiet = true; ws.ping();
    }
  }, 20000);
  heartbeat.unref();
  function upgrade(request, socket, head) {
    const address = pkNetwork(clientAddress(request));
    if (!allowedOrigin(request.headers.origin) || limited("pk-arena:" + address, 1, joinsPerMinute, 60000)) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); socket.destroy(); return;
    }
    sockets.handleUpgrade(request, socket, head, ws => connect(ws, address, clientAddress(request)));
  }
  function connect(ws, address, ip) {
    let player = null, allowance = MESSAGE_BURST, countedAt = Date.now();
    const dismiss = reason => {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ t: "error", error: reason })); ws.close(1008, reason);
    };
    const leave = done => { if (player) { const gone = player; player = null; arena.leave(gone, done); } };
    const timer = setTimeout(() => dismiss("hello"), 5000); timer.unref();
    ws.on("error", () => {});
    ws.on("pong", () => { ws.quiet = false; });
    // The game closes with 1000 when this player is done here.
    ws.on("close", code => { clearTimeout(timer); leave(code === 1000); });
    ws.on("message", (raw, binary) => {
      ws.quiet = false;
      const at = Date.now();
      allowance = Math.min(MESSAGE_BURST, allowance + (at - countedAt) / 1000 * MESSAGE_RATE) - 1; countedAt = at;
      if (allowance < 0) return dismiss("rate");
      let message; try { message = binary ? null : JSON.parse(raw.toString()); } catch { message = null; }
      if (!message || typeof message !== "object") return dismiss("bad_request");
      if (player && message.t==="battlePass") {
        const mine=player;
        void artifacts?.claim(ws,message.token,()=>player===mine && mine.online && !mine.gone && ws.readyState===WebSocket.OPEN,
          item=>{if(player===mine)mine.room.setArtifact(mine,item);});
        return;
      }
      if (player) { if (!arena.handle(player, message)) dismiss("bad_request"); return; }
      if (message.t !== "hello") return;
      if (message.v !== PK_PROTOCOL) return dismiss("version");
      const profile = validatePartyProfile(message.profile), code = pkTag(message.code), ticket = message.ticket ?? null;
      if (!profile || !pkToken(message.token) || code === undefined || ticket !== null && !pkToken(ticket)) return dismiss("bad_request");
      const kit = pkKit(profile.look, message.kit);
      if (kit.error) return dismiss(kit.error);
      clearTimeout(timer);
      const denied = entry?.attach(ws,message.entry,"pk",ip,message.token);
      if (denied) return dismiss(denied);
      const result = arena.join({ token: message.token, address, profile, kit, code, ticket,
        send(data) {
          if (ws.readyState !== WebSocket.OPEN) return;
          // A stalled connection must not pile up frames. It can come back.
          if (ws.bufferedAmount > 131072) { ws.terminate(); return; }
          ws.send(data);
        },
        close(reason) { player = null; dismiss(reason); } });
      if (result.error) return dismiss(result.error);
      entry?.joined(message.entry);
      player = result.player;
      if (artifacts) ws.send(JSON.stringify({t:"battlePass"}));
    });
  }
  return { upgrade, status: arena.status,
    close() { clearInterval(ticker); clearInterval(heartbeat); for (const ws of sockets.clients) ws.terminate(); sockets.close(); arena.close(); } };
}
