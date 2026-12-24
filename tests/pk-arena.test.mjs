// The PK arena MOD: its rules, the rooms in the battle service and the target lock.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { WebSocket } from "ws";
import * as P from "../ro-survivors-frontend-2026-12-02/extensions/pk-arena/protocol.js";
import { aimAtLocked, aimAgain, nextTarget, playerAt } from "../ro-survivors-frontend-2026-12-02/extensions/pk-arena/targets.js";
import { registerAdvancedSkills } from "../ro-survivors-frontend-2026-12-02/standalone-advanced-skills.js";
import { bestUpgrade, ordered, savedChoice, saveChoice, savedRoom, saveRoom, skillPlan, stillFits, upgradeHands } from "../ro-survivors-frontend-2026-12-02/extensions/pk-arena/picks.js";
import { PARTY_LIMIT, PARTY_PK_ARENA_TRIP, partyHuntTrip, partyTripLimit, validatePartyTrip } from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";
import { openParty } from "../ro-survivors-frontend-2026-12-02/standalone-party-client.js";
import { mountNews, pkCall, pkCalls } from "../ro-survivors-frontend-2026-12-02/extensions/pk-arena/news.js";
import { closingText, hoursText, nextOpening } from "../ro-survivors-frontend-2026-12-02/extensions/pk-arena/hours.js";
import { arenaOpen, arenaStatus } from "../ro-survivors-frontend-2026-12-02/extensions/pk-arena/service.js";
import { pkArena as mod } from "../ro-survivors-frontend-2026-12-02/extensions/pk-arena/index.js";
import { HALL, WAR_JOBS, WAR_MAP, WAR_TALENTS, targetNid } from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";
import { createPkArena, pkNetwork, pkWalkable } from "../server/pk-arena.mjs";
import { pkKit } from "../server/pk-arena-kit.mjs";
import { AFFIXES, CARDS, ITEMS, PETS } from "../server/pk-arena-data.mjs";
import { defaults as WAR } from "../server/guild-war-settings.mjs";
import { createGuildWar } from "../server/guild-war.mjs";
import { createPartyServer } from "../server/party-server.mjs";

const look = { job: "knight", gender: "m", hair: 1, hairColor: 0, cloth: 0, equip: { weapon: 1101 }, pet: "poring" };
const TOKEN = name => (name + "-token-for-testing").slice(0, 40).replace(/[^A-Za-z0-9_-]/g, "_");
const POINTS = { str: 60, agi: 30, vit: 50, int: 1, dex: 40, luk: 1 };
// [slot, item, tier, quality, refine, affixes, cards, jewels]
const SWORD = ["weapon", 1105, 3, 3, 5, [["str", 3], ["crit", .03]], [4035, 4035], ["r.basic-swordsman.2"]];
const ARMOR = ["armor", 2303, 3, 3, 5, [["vit", 3], ["hp", 15]], [4003], ["b.hp.2"]];
const plain = (over = {}) => ({ level: 80, stats: POINTS, talents: {}, spec: null, awakened: false, gear: [SWORD, ARMOR], pet: null, ...over });
const kitFor = (over, who = look) => pkKit(who, plain(over));
const PICKS = Array(P.PK_PICKS).fill(0);

// Milliseconds since 1970 at a time of the day in Taiwan. The clock of these tests starts at 21:00,
// while the public rooms are open. Tests with the real clock keep them open all day.
const taiwan = (hour, minute = 0, day = 1) => (day * 24 + hour - 8) * 36e5 + minute * 6e4;
const setHours = (arena, openFrom, openUntil) => { const { version } = arena.manage("gm", { mode: "read" }); return arena.manage("gm", { mode: "now", version, rules: { openFrom, openUntil } }); };
const allDay = options => { const arena = createPkArena(options); setHours(arena, 0, 0); return arena; };
const ALL_DAY = { open: true, from: 0, until: 0, left: null };

function setup({ cap = 16, random = () => .5, file = null } = {}) {
  const clock = { at: taiwan(21) }, arena = createPkArena({ now: () => clock.at, random, cap, file });
  // power and mhp replace what the gear is worth, for tests about rooms.
  function enter(name, { code = null, ticket = null, power, mhp, who = look, gear = {}, skills, picks = PICKS, stay = false, token = TOKEN(name), address = null } = {}) {
    const client = { name, ticket, out: [], closed: null }, kit = kitFor(gear, who);
    assert.equal(kit.error, undefined);
    if (power !== undefined) kit.power = power;
    if (mhp !== undefined) kit.stats = { ...kit.stats, mhp };
    const result = arena.join({ token, address, code, ticket, kit, profile: { name, look: who }, send: data => client.out.push(JSON.parse(data)), close: reason => { client.closed = reason; } });
    client.error = result.error; client.p = result.player;
    client.of = type => client.out.filter(m => m.t === type);
    client.say = message => arena.handle(client.p, message);
    client.move = (x, y, actions) => client.say({ t: "move", x, y, f: 0, life: client.p.life, ...actions ? { a: actions } : {} });
    // Every skill this player has, aimed at somebody or at nobody.
    client.fight = (other, list = [client.p.kit.basic, ...client.p.skills]) => client.move(client.p.x, client.p.y, list.slice(0, P.PK_MAX_ACTIONS).map(skill => [skill, other?.p.id ?? null, other?.p.life ?? null]));
    if (client.p && !client.p.ready && !stay) { const { pool, max } = client.of("welcome").at(-1).kit; client.say({ t: "enter", skills: skills ?? pool.slice(0, max), picks }); }
    return client;
  }
  // One player per letter, all in one party: its places are reserved together.
  function party(names, { owner = "p", code, power, ...rest } = {}) {
    const { tickets, error } = arena.reserve(owner, names.length, code, power);
    assert.equal(error, undefined);
    return [...names].map((name, i) => enter(name, { ticket: tickets[i], power, ...rest }));
  }
  const run = (ms, each) => { for (let t = 0; t < ms; t += P.PK_TICK_MS) { clock.at += P.PK_TICK_MS; each?.(); arena.tick(); } };
  // Everyone in one spot, past the protection after entering.
  const gather = (...clients) => { run(P.PK_PROTECT_MS + 100); clients.forEach((c, i) => Object.assign(c.p, { x: 2000 + i * 12, y: 1616 })); };
  return { clock, arena, enter, party, run, gather };
}

test("spawn points are open cells of the arena map and reach each other", () => {
  const root = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
  const map = JSON.parse(readFileSync(new URL(`maps/${P.PK_MAP.map}/map.json`, root))), walk = readFileSync(new URL(`maps/${P.PK_MAP.map}/walk.bin`, root));
  assert.equal(map.collision.w, P.PK_WIDTH); assert.equal(walk.length, map.collision.w * map.collision.h);
  // The guild war's hall, on the same map.
  assert.deepEqual([P.PK_MAP.map, { ...P.PK_HALL }], [WAR_MAP, { ...HALL }]);
  assert.equal(JSON.parse(readFileSync(new URL("manifest.json", root))).maps[P.PK_MAP.map], `maps/${P.PK_MAP.map}/map.json`);
  const cell = ([x, y]) => Math.floor(y / P.PK_CELL) * P.PK_WIDTH + Math.floor(x / P.PK_CELL);
  const seen = new Set([cell(P.PK_SPAWNS[0])]), queue = [...seen];
  while (queue.length) {
    const at = queue.pop();
    for (const next of [at - 1, at + 1, at - P.PK_WIDTH, at + P.PK_WIDTH]) if (!seen.has(next) && pkWalkable(next % P.PK_WIDTH * P.PK_CELL, Math.floor(next / P.PK_WIDTH) * P.PK_CELL)) { seen.add(next); queue.push(next); }
  }
  for (const spawn of P.PK_SPAWNS) assert.ok(seen.has(cell(spawn)), String(spawn));
  // The way out of the hall is open on the map, and closed here.
  const out = [70 * P.PK_CELL, 101 * P.PK_CELL]; assert.equal(walk[cell(out)], 1); assert.equal(pkWalkable(...out), false);
});

test("room codes ignore case and spaces, and refuse markup", () => {
  assert.equal(P.pkTag("  red  team "), "RED TEAM");
  assert.equal(P.pkTag("紅隊"), "紅隊");
  assert.equal(P.pkTag(""), null);
  assert.equal(P.pkTag(undefined), null);
  for (const bad of ["<b>", "1234567890123", 5, {}]) assert.equal(P.pkTag(bad), undefined);
});

test("the item rules of the service are the game's current ones", () => {
  execFileSync(process.execPath, ["scripts/build-pk-arena-data.mjs", "--check"]);
  for (const id of [1, 5, 16]) assert.equal(P.pkNid(id), targetNid(id));
});

test("the service works out stats and power from the gear, whatever else the browser claims", () => {
  const kit = kitFor(), bare = kitFor({ gear: [["weapon", 1105, 1, 0, 0, [], [], []]] });
  assert.equal(kit.dropped, 0); assert.equal(kit.basic, "atk_sword");
  assert.ok(kit.stats.mhp > bare.stats.mhp && kit.stats.attack > bare.stats.attack && kit.power > bare.power);
  assert.equal(JSON.stringify(kitFor({ mhp: 1e9, power: 1e6, attack: 1e9, skillMods: { bash: { dmg: 99 } } })), JSON.stringify(kit), "made-up totals are not even read");
  // Cards, jewels, refining and pets all count.
  const change = (piece, at, value) => { const next = [...piece]; next[at] = value; return next; };
  const cardless = kitFor({ gear: [change(SWORD, 6, []), ARMOR] }); assert.ok(cardless.power < kit.power && cardless.stats.damageMult === undefined);
  assert.ok(kitFor({ gear: [change(SWORD, 4, 0), ARMOR] }).stats.power < kit.stats.power);
  assert.equal(kit.skillMods.atk_sword.dmg > 0, true);
  const [pet] = Object.keys(PETS), [low, high] = [100, 1000].map(bond => kitFor({ pet: [pet, bond, false] }).power);
  assert.ok(high > low && low > kit.power);
});

test("max HP follows the expedition: the job's own HP, two percent per VIT and the advancement", () => {
  const hp = (job, starter, over) => kitFor({ level: 99, stats: { str: 1, agi: 1, vit: 99, int: 1, dex: 1, luk: 1 }, gear: [["weapon", starter, 1, 0, 0, [], [], []]], ...over }, { job, promotion: job, gender: "m" }).stats.mhp;
  for (const [job, starter, advancedJob] of [["knight", 1101, "lord_knight"], ["wizard", 1601, "high_wizard"]]) {
    const base = WAR_JOBS[job].hp;
    assert.equal(hp(job, starter), Math.round(base * 2.98));
    assert.equal(hp(job, starter, { advancedJob, spec: 0 }), Math.floor(base * 2.98 * 1.25));
  }
});

test("a high priest's ten relics keep every card and jewel and the displayed GS per piece", () => {
  // The character panel shows the following ten scores. Exclude the unseen pet.
  const who = { job: "priest", promotion: "priest", gender: "m" };
  const twice = value => [value, value];
  const gear = [
    ["head_top", 5038, 4, 5, 6, [["str", 4], ["agi", 4], ["area", 0.04], ["flee", 0.04], ["skill", 0.14, "holy_smite"]], twice(4110), twice("o.critDmg.4")],
    ["head_mid", 5089, 4, 5, 0, [["int", 4], ["agi", 4], ["crit", 0.04], ["discovery", 0.12], ["skill", 0.18, "holy_light"]], twice(4110), twice("o.critDmg.4")],
    ["head_low", 2292, 4, 5, 0, [["dex", 4], ["int", 4], ["crit", 0.04], ["flee", 0.04], ["skill", 0.12, "holy_light"]], twice(4110), twice("o.critDmg.4")],
    ["weapon", 1557, 4, 5, 8, [["agi", 4], ["int", 4], ["crit", 0.04], ["flee", 0.04], ["basic", 0.2]], [4147, 4625, 4251, 4251], twice("r.holy_light.4")],
    ["armor", 2367, 4, 5, 8, [["agi", 4], ["vit", 4], ["crit", 0.04], ["discovery", 0.12], ["skill", 0.16, "holy_light"]], [4195, 4419], twice("g.int.4")],
    ["shield", 2107, 4, 5, 7, [["vit", 4], ["dex", 4], ["crit", 0.04], ["spd", 0.04], ["skill", 0.15, "holy_light"]], twice(4066), twice("r.holy_light.4")],
    ["garment", 2507, 4, 5, 7, [["vit", 4], ["dex", 4], ["crit", 0.04], ["discovery", 0.12], ["skill", 0.12, "holy_light"]], [4174, 4525], twice("g.int.4")],
    ["shoes", 2418, 4, 5, 7, [["agi", 4], ["dex", 4], ["cd", 0.04], ["flee", 0.04], ["skill", 0.12, "holy_light"]], [300297, 4100], twice("g.int.4")],
    ["acc1", 2678, 4, 5, 0, [["dex", 4], ["str", 4], ["crit", 0.04], ["discovery", 0.12], ["skill", 0.18, "holy_light"]], [4225, 4384], twice("g.int.4")],
    ["acc2", 2678, 4, 5, 0, [["agi", 4], ["dex", 4], ["crit", 0.04], ["discovery", 0.12], ["skill", 0.17, "holy_light"]], twice(4225), twice("y.signum_crucis.area.4")]
  ];
  const score = (gear, pet = null) => kitFor({ level: 60, advancedJob: "high_priest", spec: 0, gear, pet }, who);
  const book = gear.find(([slot]) => slot === "weapon"), bookPower = score([book]).power;
  assert.deepEqual(gear.map(row => row === book ? bookPower : score([book, row]).power - bookPower),
    [167, 129, 130, 385, 227, 176, 210, 205, 139, 133]);
  const all = score(gear);
  assert.deepEqual([all.dropped, all.power], [0, 1901]);
  for (const pet of [["dark_snake_lord", 910, false], ["goblin_leader", 1000, true]]) {
    const withPet = score(gear, pet);
    assert.deepEqual([withPet.dropped, withPet.power], [0, 1920]);
  }
  const single = score(gear.map(row => row[4] ? row : [...row.slice(0, 7), row[7].slice(0, 1)]));
  assert.equal(all.power - single.power, 34);
  assert.equal(all.stats.int - single.stats.int, 5);
  assert.ok(Math.abs(all.stats.critMult - single.stats.critMult - .30) < 1e-9);
  assert.equal(all.skillMods.signum_crucis.area, .30);
});

test("jewel capacity follows tier and quality at every refine, including sparse sockets", () => {
  for (let tier = 1; tier <= 4; tier++) for (let quality = 0; quality <= 5; quality++) for (let refine = 0; refine <= 10; refine++) {
    const count = tier < 3 ? 0 : quality === 5 ? 2 : 1;
    const run = jewels => kitFor({ gear: [["weapon", 1105, tier, quality, refine, [], [], jewels]] });
    const label = `T${tier} quality ${quality} +${refine}`;
    const full = run(Array(3).fill("g.str.4")), second = run([null, "g.str.4"]), bare = run([]);
    assert.equal(full.dropped, 3 - count, label);
    assert.equal(full.stats.str - bare.stats.str, count * 5, label);
    assert.equal(second.dropped, count === 2 ? 0 : 1, label);
    assert.equal(second.stats.str - bare.stats.str, count === 2 ? 5 : 0, label);
    assert.equal(run(Array(count).fill("g.str.4")).power, full.power, label);
  }
});

test("empty slots retain their position, and duplicate unique cards are counted only once", () => {
  const shield = ["shield", 2107, 4, 5, 0, [], [], ["g.str.4", "g.str.4"]];
  const run = cards => kitFor({ gear: [[...SWORD.slice(0, 6), cards, []], shield] });
  const one = run([4625]), two = run([null, 4625, 4625]), over = run([null, null, null, 4625]);
  assert.equal(two.dropped, 0);
  assert.equal(two.power, one.power);
  assert.equal(run([4625, "4625"]).power, one.power);
  assert.equal(two.stats.timeholderMatk, .15);
  assert.equal(over.dropped, 1);
  assert.equal(over.power, run([]).power);
  assert.equal(one.stats.str - kitFor({ gear: [[...SWORD.slice(0, 6), [4625], []]] }).stats.str, 10);
});

test("skill jewels respect advancement, universal basic rubies and two-handed strength", () => {
  const use = (id, jewels, who, extra) => kitFor({ gear: [["weapon", id, 4, 5, 0, [], [], jewels]], ...extra }, who);
  const priest = { job: "priest", gender: "m" }, pair = ["r.advanced_basilica.4", "r.holy_light.4"];
  const early = use(1557, pair, priest), late = use(1557, pair, priest, { advancedJob: "high_priest" });
  assert.deepEqual([early.dropped, late.dropped], [0, 0]);
  assert.deepEqual(early.skillMods, { holy_light: { dmg: .12 } });
  assert.equal(late.skillMods.advanced_basilica.dmg, .12);
  const sword = use(1117, ["r.basic-mage.4", "r.bash.4"]);
  assert.equal(sword.dropped, 0);
  assert.equal(sword.skillMods[sword.basic].dmg, .24);
  assert.equal(sword.skillMods.bash.dmg, .24);
});

test("at a half point the final score rounds exactly as on the character sheet", () => {
  const score = (job, id, quality, affixes) => kitFor({ gear: [["weapon", id, 2, quality, 0, affixes, [], []]] }, { job, gender: "m" }).power;
  assert.equal(score("monk", 1504, 5, [["agi", 2], ["dex", 2], ["area", .02], ["armor", .8], ["skill", .18, "aqua_benedicta"]]), 108);
  assert.equal(score("star_gladiator", 1813, 3, [["str", 2], ["luk", 2], ["crit", .02], ["flee", .02]]), 113);
});

test("regeneration pets score their bonded HP/s before diminishing returns", () => {
  const base = kitFor();
  const petPower = (id, intimacy, acc = false) => kitFor({ pet: [id, intimacy, acc] }).power - base.power;
  assert.deepEqual([0, 749, 750, 909, 910, 1000].map(value => petPower("maya", value)), [26, 26, 33, 33, 40, 40]);
  assert.equal(petPower("cat_o_nine_tail", 801), 10);
  assert.equal(petPower("cat_o_nine_tail", 978), 12);
  assert.equal(petPower("rocker", 221, true), 8);
});

test("pet and refine bonuses round individual attributes, keeping fractional rates", () => {
  const base = kitFor().stats, withPet = (...pet) => kitFor({ pet }).stats;
  assert.deepEqual([0, 250, 749, 750, 909, 910, 1000].map(n => withPet("poring", n, false).luk - base.luk), [2, 2, 2, 2, 2, 3, 3]);
  assert.equal(withPet("poring", 910, true).luk - base.luk, 5);
  assert.equal(withPet("picky", 750, false).attack - base.attack, 4);
  assert.equal(withPet("rocker", 750, true).regen, .5625);
  assert.equal(withPet("maya", 250, false).armor, (base.armor ?? 0) + 1.5);
  // The sword and the affix each give 2 * 1.28 INT, independently rounded to 3.
  const sword = kitFor({ gear: [["weapon", 1128, 2, 3, 6, [["int", 2]], [], []]] });
  assert.equal(sword.stats.int, POINTS.int - 30 + 6);
  const bow = refine => kitFor({ gear: [["weapon", 1722, 4, 5, refine, [], [], []]] }, { job: "hunter", gender: "m" });
  assert.equal(bow(8).stats.extraProjectiles, 1);
  assert.equal(bow(9).stats.extraProjectiles, 2);
});

test("pet slots accept evolutions and empty saves, and reject malformed bonds once", () => {
  const base = kitFor();
  for (const pet of [null, undefined, ["aliza", 250, false], ["mastering", 1000, false]])
    assert.equal(kitFor({ pet }).dropped, 0);
  for (const pet of [{}, ["poring_acc", 750, true], ["poring", "910"], ["poring", -1], ["poring", 250.1], ["poring", 1001]]) {
    const kit = kitFor({ pet });
    assert.deepEqual([kit.dropped, kit.power, kit.stats], [1, base.power, base.stats]);
  }
});

test("stackable cards use each copy and check allocated points before gear", () => {
  const priest = { job: "priest", gender: "m" }, book = ["weapon", 1557, 4, 5, 0, [], [], []];
  const hat = cards => kitFor({ gear: [book, ["head_top", 5038, 4, 5, 0, [], cards, []]] }, priest);
  const bare = hat([]), books = hat([4185, 4185]);
  assert.equal(books.dropped, 0);
  assert.equal(books.stats.int - bare.stats.int, 4);
  assert.equal(books.stats.armor, 2);
  const cloak = ["garment", 2507, 4, 5, 0, [], [4303, 4303], ["g.str.4"]];
  const giant = (key, value) => kitFor({ level: 99, stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1, [key]: value }, gear: [SWORD, cloak] }).stats;
  assert.ok(giant("str", 79).str + 30 > 80);
  assert.equal(giant("str", 80).attack - giant("str", 79).attack, 42);
  assert.equal(giant("vit", 79).giantWhisperHp, undefined);
  assert.equal(giant("vit", 80).giantWhisperHp, .06);
  assert.ok(Math.abs(giant("luk", 80).critChance - giant("luk", 79).critChance - .06) < 1e-9);
  const stun = (level, dex) => kitFor({ level, stats: { ...POINTS, dex }, gear: [SWORD, ["armor", 2303, 4, 5, 0, [], [4194], ["g.dex.4"]]] }).stats.counterStunChance;
  assert.equal(stun(99, 76), .03);
  assert.equal(stun(99, 77), .09);
  assert.equal(stun(80, 77), .03, "the allocation exceeds the level 80 budget");
});

test("forged gear is cut back to what the game can produce, or does not count", () => {
  const kit = kitFor(), swap = (piece, at, value) => { const next = [...piece]; next[at] = value; return next; };
  const sword = (at, value) => kitFor({ gear: [swap(SWORD, at, value), ARMOR] });
  // Rolls above the maximum count as the maximum.
  assert.deepEqual(sword(5, [["str", 1e9], ["crit", 50]]).stats, kit.stats);
  assert.ok(Number.isFinite(sword(5, [["str", Infinity], ["crit", NaN]]).stats.attack));
  // Too many rolls, the same one twice, a skill roll on ordinary gear, a refine that does not exist.
  assert.equal(sword(5, [["str", 3], ["str", 3]]).dropped, 1);
  assert.equal(sword(5, [["str", 3], ["dex", 3], ["crit", .03], ["hp", 15], ["armor", 1]]).dropped, 1);
  assert.equal(sword(5, [["skill", 5, "bash"]]).skillMods.bash, undefined);
  assert.equal(kitFor({ gear: [["weapon", 1105, 4, 5, 10, [["skill", 99, "bash"]], [], []]] }).skillMods.bash.dmg.toFixed(3), (.2 * 1.7).toFixed(3));
  assert.equal(sword(4, 99).stats.power, sword(4, 0).stats.power); assert.equal(sword(4, -5).stats.power, sword(4, 0).stats.power);
  // Cards: no more than the sockets, in the right kind of gear, unique ones once.
  assert.equal(sword(6, Array(8).fill(4035)).dropped, 8 - ITEMS[1105].sockets[3]);
  assert.equal(sword(6, [4003]).dropped, 1); assert.equal(sword(6, [123456]).dropped, 1);
  assert.equal(sword(6, [[4625]]).dropped, 1);
  // Jewels: the right colour, quality and number of holes, and only for one's own skills.
  for (const bad of ["b.hp.4", "r.basic-swordsman.9", "r.nothing.4", "x.hp.1", "g.hp.4", "g.str.", "g.str.4.0.4", "r.bash..4", ["g.str.4"]]) assert.equal(sword(7, [bad]).dropped, 1, bad);
  assert.equal(sword(7, Array(5).fill("g.str.4")).dropped, 4);
  // The bag is shared by all characters: a jewel for another class is no cheating, and no use either.
  const foreign = sword(7, ["r.storm_gust.4"]), none = sword(7, []); assert.deepEqual([foreign.dropped, foreign.power, foreign.skillMods], [0, none.power, none.skillMods]);
  // Items of another class, slot or sex, or none at all; a second weapon; names from every object.
  const bow = Object.keys(ITEMS).find(id => ITEMS[id].war?.hunter !== undefined && !ITEMS[id].jobs.includes("knight"));
  for (const [slot, id] of [["armor", Number(bow)], ["acc1", 2303], ["head_top", 999999], ["shield", 1105], ["belt", 2303], ["shoes", "constructor"], ["__proto__", 2404]])
    assert.equal(kitFor({ gear: [SWORD, [slot, id, 4, 5, 10, [], [], []]] }).dropped, 1, slot + id);
  assert.equal(kitFor({ gear: [["weapon", Number(bow), 4, 5, 10, [], [], []], ARMOR] }).error, "weapon");
  assert.equal(kitFor({ gear: [ARMOR] }).error, "weapon");
  assert.equal(kitFor({ pet: ["dragon_god", 1000, true] }).dropped, 1); assert.equal(kitFor({ pet: [Object.keys(PETS)[0], 1e9, true] }).dropped, 1);
  // Two-handed weapons leave no hand for a shield.
  const big = Number(Object.keys(ITEMS).find(id => ITEMS[id].two && ITEMS[id].war?.knight !== undefined)), shield = Number(Object.keys(ITEMS).find(id => ITEMS[id].slot === "shield" && !ITEMS[id].jobs && !ITEMS[id].gender));
  assert.equal(kitFor({ gear: [["weapon", big, 1, 0, 0, [], [], []], ["shield", shield, 1, 0, 0, [], [], []]] }).build.gear.shield, undefined);
});

test("forged levels, stat points and talents gain nothing", () => {
  const all = n => Object.fromEntries(Object.keys(POINTS).map(key => [key, n]));
  const most = kitFor({ level: 99, stats: all(99) }), forged = kitFor({ level: 9999, stats: all(9999) });
  assert.deepEqual(forged.stats, most.stats); assert.ok(most.stats.str + 30 < 99, "not everything at 99");
  assert.ok(kitFor({ level: 1, stats: all(99) }).stats.vit < kitFor({ level: 99, stats: all(99) }).stats.vit);
  assert.equal(kitFor({ talents: { nothing: 5 } }).error, "talents"); assert.equal(kitFor({ advancedJob: "high_wizard" }).error, "talents");
  const [id, talent] = Object.entries(WAR_TALENTS).find(([, t]) => t.job === "swordsman" && !t.req && !(t.row > 0));
  assert.equal(kitFor({ talents: { [id]: talent.max } }).error, undefined); assert.equal(kitFor({ talents: { [id]: talent.max + 1 } }).error, "talents");
  assert.equal(kitFor({ awakened: true }).body, null, "only the classes that can awaken do");
  for (const bad of [null, 5, [], {}, plain({ gear: {} }), plain({ gear: Array(11).fill(SWORD) }), plain({ gear: [["weapon", 1105]] }), plain({ level: "80" }), plain({ stats: { ...POINTS, str: 1.5 } }), plain({ stats: null }), plain({ talents: [] }) && plain({ talents: null })])
    assert.equal(pkKit(look, bad).error, "bad_request", JSON.stringify(bad)?.slice(0, 60));
});

test("no combination of nonsense passes for more than perfect gear", () => {
  let seed = 11; const roll = n => { seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x9e3779b9 | 0; return ((seed ^ seed >>> 13) >>> 0) % n; }, any = list => list[roll(list.length)];
  const slots = ["weapon", "armor", "shield", "garment", "shoes", "head_top", "head_mid", "head_low", "acc1", "acc2"], ids = Object.keys(ITEMS), cards = Object.keys(CARDS), affixes = [...Object.keys(AFFIXES), "skill", "basic", "toString"], numbers = [1e9, -1e9, .5, 3, NaN, Infinity, "9", null];
  let strongest = 0;
  for (let i = 0; i < 3000; i++) {
    const gear = slots.map(slot => [slot, any([Number(any(ids)), Number(any(ids.filter(id => ITEMS[id].slot === slot.replace(/\d$/, "")))), 1105]), any([4, 99, -1]), any([5, 99]), any([10, 1e6]), Array.from({ length: 8 }, () => [any(affixes), any(numbers), any(["bash", "__proto__", 5])]), Array.from({ length: 8 }, () => Number(any(cards))), Array.from({ length: 8 }, () => any(["g.str.4", "r.basic-swordsman.4", "o.crit.4", "b.dr.4", "y.bash.cd.4", 7, "r.constructor.4"]))]);
    const kit = kitFor({ level: 1e4, stats: Object.fromEntries(Object.keys(POINTS).map(key => [key, 1e4])), gear, pet: [any(Object.keys(PETS)), 1000, true] });
    if (kit.error) { assert.equal(kit.error, "weapon"); continue; }
    for (const n of [...Object.values(kit.stats), kit.power, ...Object.values(kit.skillMods).flatMap(Object.values)]) assert.ok(Number.isFinite(n));
    strongest = Math.max(strongest, kit.power);
    assert.ok(kit.stats.mhp < 7000, String(kit.stats.mhp));
  }
  assert.ok(strongest > 300 && strongest < 5000, String(strongest));
});

test("many players share one room, and a full room opens another", () => {
  const { arena, enter } = setup({ cap: 4 });
  const crowd = Array.from({ length: 5 }, (_, i) => enter("P" + i, { power: 0 }));
  assert.deepEqual(crowd.map(c => c.p.room.id), [1, 1, 1, 1, 2]);
  assert.deepEqual(arena.status(), { v: P.PK_PROTOCOL, cap: 4, rooms: 2, players: 5, levels: [5, 0, 0], respawn: [7, 3, 30], hours: { open: true, from: 1230, until: 1380, left: 120 * 6e4 } });
  assert.equal(crowd[3].of("welcome")[0].players.length, 4);
  assert.equal(crowd[0].of("join").length, 3);
  assert.deepEqual(crowd[0].of("welcome")[0].players[0][2], look, "gear and pet are part of the look");
});

test("a room code opens a private room and brings nobody together", () => {
  const { enter } = setup({ cap: 6 });
  const a = enter("A"), b = enter("B", { code: "ROOM" }), c = enter("C", { code: "ROOM" }), d = enter("D");
  assert.equal(b.p.room, c.p.room); assert.notEqual(a.p.room, b.p.room); assert.equal(d.p.room, a.p.room);
  assert.deepEqual([a, b, c, d].map(m => m.p.team), [null, null, null, null], "players on their own have no team");
  const many = Array.from({ length: 6 }, (_, i) => enter("X" + i, { code: "ROOM" }));
  assert.deepEqual(many.map(m => m.error ?? null), [null, null, null, null, "full", "full"]);
});

test("public rooms are split by power, room codes are not", () => {
  assert.equal(P.PK_LEVEL_NAMES.length, P.PK_LEVELS.length + 1);
  assert.deepEqual([0, 1999, 2000, 2499, 2500, 9000].map(P.pkLevel), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual([2143.4, 0, -1, "2100", NaN, null, undefined].map(P.pkPower), [2143, 0, null, null, null, null, null]);
  const { arena, enter, run } = setup({ cap: 4 });
  const crowd = [1999, 2000, 2500, 0, 2499, 3100].map((power, i) => enter("P" + i, { power }));
  assert.deepEqual(crowd.map(c => c.p.room.level), [0, 1, 2, 0, 1, 2]);
  assert.equal(new Set(crowd.map(c => c.p.room)).size, 3); assert.equal(crowd[0].p.room, crowd[3].p.room);
  assert.deepEqual(crowd[4].of("welcome")[0].room, { id: 2, code: null, level: 1 });
  assert.deepEqual(arena.status(), { v: P.PK_PROTOCOL, cap: 4, rooms: 3, players: 6, levels: [2, 2, 2], respawn: [7, 3, 30], hours: { open: true, from: 1230, until: 1380, left: 120 * 6e4 } });
  // A full level opens another room of the same level, however empty the others are.
  const more = [2100, 2200, 2300].map((power, i) => enter("M" + i, { power }));
  assert.deepEqual(more.map(c => [c.p.room.id, c.p.room.level]), [[2, 1], [2, 1], [4, 1]]);
  // Friends with a code meet whatever they wear, and do not count for a level.
  const friends = [100, 2300, 3000].map((power, i) => enter("F" + i, { power, code: "ROOM" }));
  assert.ok(friends.every(c => c.p.room === friends[0].p.room)); assert.equal(friends[0].p.room.level, null);
  assert.deepEqual(arena.status().levels, [2, 5, 2]); run(200);
});

test("the strongest member decides the level of a party", () => {
  const { arena, enter, party, run } = setup();
  const low = enter("Low", { power: 1500 }), high = enter("High", { power: 2600 });
  const [a, b, c] = party("ABC", { power: 2600 });
  for (const mate of [a, b, c]) assert.equal(mate.p.room, high.p.room);
  assert.notEqual(low.p.room, high.p.room);
  // Another party stays below. A stronger member cannot follow it, and its room is not touched.
  const [d, e] = party("DE", { owner: "q", power: 1900 }); assert.equal(d.p.room, low.p.room);
  arena.leave(e.p, true);
  assert.deepEqual(arena.renew("q", e.ticket, 2000), { error: "level" });
  assert.ok(arena.renew("q", null, 1999).ticket);
  // Going down is fine: the party's level stays what it was.
  arena.leave(c.p, true); const back = enter("C", { power: 10, ticket: arena.renew("p", c.ticket, 10).ticket, token: TOKEN("C-again") });
  assert.equal(back.p.room, high.p.room); assert.equal(back.p.team, a.p.team);
  // What a browser told the party does not matter at the door: the service knows the gear.
  const [x] = party("XY", { owner: "liar", power: 100 }); arena.leave(x.p, true);
  assert.equal(enter("X", { power: 2600, ticket: arena.renew("liar", x.ticket, 100).ticket, token: TOKEN("X-again") }).error, "level");
  // With a code nobody is turned away.
  const [f, g] = party("FG", { owner: "r", code: "MIX", power: 100 }); arena.leave(g.p, true);
  assert.ok(arena.renew("r", g.ticket, 3000).ticket); assert.equal(f.p.room.level, null);
  // A party whose room is gone keeps its level.
  const solo = setup(), [h, i] = solo.party("HI", { power: 2200 }); solo.arena.leave(h.p); solo.arena.leave(i.p); solo.run(P.PK_OFFLINE_MS + 500);
  assert.equal(solo.enter("H", { ticket: h.ticket, token: TOKEN("H-new") }).p.room.level, 1); run(200);
});

test("a party of up to three gets places in one room and is one team there", () => {
  assert.equal(P.PK_TEAM_CAP, PARTY_LIMIT, "a team is a south gate party");
  for (const cap of [P.PK_TEAM_CAP, P.PK_CAP + 1]) assert.throws(() => createPkArena({ cap }), RangeError, "one party never fills a room");
  const { arena, enter, party, run } = setup({ cap: 6 });
  assert.deepEqual(arena.reserve("four", 4), { error: "team_full" });
  // Four players are here already: the three do not fit, so they open another room.
  for (let i = 0; i < 4; i++) enter("S" + i);
  const reds = party("ABC"), blues = party("DE", { owner: "blue" });
  assert.deepEqual([...reds, ...blues].map(m => m.p.room.id), [2, 2, 2, 1, 1]);
  assert.deepEqual([...reds, ...blues].map(m => m.p.team), ["A", "A", "A", "A", "A"], "the names are per room");
  assert.deepEqual(reds[2].of("welcome")[0].players.map(row => row[3]), ["A", "A", "A"]);
  assert.equal(reds[2].of("welcome")[0].team, "A");
  // Two parties with the same code meet, on different sides.
  const west = party("GH", { owner: "west", code: "duel" }), east = party("IJ", { owner: "east", code: "DUEL" });
  assert.equal(west[0].p.room, east[1].p.room); assert.equal(west[0].p.room.code, "DUEL");
  assert.deepEqual([...west, ...east].map(m => m.p.team), ["A", "A", "B", "B"]);
  // Four of six are taken. Three more would be split up, so nobody goes.
  assert.deepEqual(arena.reserve("late", 3, "DUEL"), { error: "full" });
  assert.equal(arena.reserve("late", 2, "DUEL").tickets.length, 2);
  run(200); assert.equal(arena.rooms.size, 3);
});

test("places of a party that is still loading are held, but not forever", () => {
  const { arena, clock, enter, run } = setup({ cap: 4 });
  const { tickets } = arena.reserve("p", 3); run(1000);
  assert.equal(arena.rooms.size, 1, "the empty room waits for them");
  assert.ok(tickets.every(arena.unused)); assert.ok(!tickets.some(arena.playing));
  const first = enter("S1"), second = enter("S2");
  assert.deepEqual([first.p.room.id, second.p.room.id], [1, 2], "strangers cannot take the held places");
  const a = enter("A", { ticket: tickets[0] });
  assert.equal(a.p.room.id, 1); assert.equal(arena.playing(tickets[0]), true); assert.equal(arena.unused(tickets[0]), false);
  clock.at += 121000; a.p.seenAt = first.p.seenAt = second.p.seenAt = clock.at; arena.tick();
  assert.equal(enter("S3").p.room.id, 1, "after two minutes the places are free");
  // Late, but there is still room beside the team.
  assert.equal(enter("B", { ticket: tickets[1] }).p.team, a.p.team);
  assert.equal(enter("C", { ticket: tickets[2] }).error, "full");
});

test("a party member never enters as an enemy of the party", () => {
  const { arena, enter, party, run } = setup();
  // The service was restarted, or the ticket is made up.
  assert.equal(enter("X", { ticket: "Z".repeat(32) }).error, "no_party");
  const [a, b] = party("AB");
  // Lost connection, longer than the body stays on the map: same room, same team, same score.
  b.p.kills = 4; arena.leave(b.p); assert.equal(arena.playing(b.ticket), false);
  run(P.PK_OFFLINE_MS + 200); assert.equal(a.of("leave").length, 1);
  const back = enter("B", { ticket: b.ticket });
  assert.deepEqual([back.p.room, back.p.team, back.p.kills], [a.p.room, a.p.team, 4]);
  // Going home ends the ticket.
  arena.leave(back.p, true); assert.equal(enter("B", { ticket: b.ticket }).error, "no_party");
  // Everyone dropped: the room waits for them.
  const [c, d] = party("CD", { owner: "two", code: "GONE" }), old = c.p.room;
  arena.leave(c.p); arena.leave(d.p); run(P.PK_OFFLINE_MS + 200);
  const [c2, d2] = [enter("C", { ticket: c.ticket }), enter("D", { ticket: d.ticket })];
  assert.equal(c2.p.room, d2.p.room); assert.equal(c2.p.room.code, "GONE"); assert.equal(c2.p.team, d2.p.team); assert.equal(c2.p.room, old);
  // The last one there opens a second window, which empties the room for a moment.
  arena.leave(d2.p, true); const c3 = enter("C", { ticket: c.ticket, token: TOKEN("C-second") });
  assert.equal(c2.closed, "replaced"); assert.equal(c3.p.room.code, "GONE"); assert.equal(c3.p.team, "A");
});

test("a member goes back to the team with a new ticket, and never as a fourth", () => {
  const { arena, enter, party, run } = setup();
  const [a, b, c] = party("ABC");
  // Home on purpose, then back.
  arena.leave(b.p, true);
  const again = arena.renew("p", b.ticket); assert.ok(again.ticket);
  assert.deepEqual(arena.renew("p"), { error: "team_full" }, "the place is taken by the new ticket");
  const b2 = enter("B", { ticket: again.ticket }); assert.equal(b2.p.team, a.p.team);
  // A reloaded page: the old body is still on the map and gives way at once.
  arena.leave(c.p); const c2 = enter("C", { ticket: arena.renew("p", c.ticket).ticket, token: TOKEN("C-reloaded") });
  assert.equal(c2.p.team, a.p.team); assert.equal([...a.p.room.players.values()].length, 3);
  // The same ticket in a second window replaces the first one.
  const c3 = enter("C", { ticket: c2.ticket, token: TOKEN("C-second") });
  assert.equal(c2.closed, "replaced"); assert.equal(c3.error, undefined); assert.equal(a.p.room.players.size, 3);
  // Someone who left the party can finish the fight, but the ticket of nobody is dropped.
  arena.release(c2.ticket); assert.equal(arena.playing(c2.ticket), true);
  for (const m of [a, b2, c3]) arena.leave(m.p, true);
  assert.deepEqual(arena.renew("p"), { error: "mates_gone" }); run(200);
  assert.equal(arena.rooms.size, 0); assert.equal(enter("A", { ticket: a.ticket }).error, "no_party");
});

const { pool: POOL } = kitFor().select([]);
test("skills and upgrades come from the service's own lists", () => {
  const { enter, arena } = setup(), a = enter("A", { stay: true }), { kit } = a.of("welcome")[0];
  assert.deepEqual(kit.pool, POOL); assert.ok(kit.max === WAR_JOBS.knight.limit && kit.pool.length >= kit.max);
  // Not in before choosing: neither moving nor casting.
  assert.equal(a.say({ t: "move", x: 1, y: 1, f: 0, life: 0 }), false);
  for (const bad of [{}, { skills: "bash", picks: PICKS }, { skills: [], picks: [0] }, { skills: [], picks: Array(15).fill(3) }, { skills: [5], picks: PICKS }]) assert.equal(a.say({ t: "enter", ...bad }), false);
  // Skills of another class and more than fit do not come along.
  a.say({ t: "enter", skills: ["storm_gust", "constructor", ...kit.pool], picks: PICKS });
  assert.ok(a.p.ready); assert.equal(a.p.skills.length, kit.max); assert.ok(a.p.skills.every(id => kit.pool.includes(id)));
  // The order of the skills does not reroll the upgrades, and the browser sees the same ones.
  const picked = kit.pool.slice(0, kit.max), b = enter("B", { skills: [...picked].reverse() }), c = enter("C", { skills: picked });
  assert.deepEqual(b.p.levels, c.p.levels); assert.deepEqual(b.p.skills, picked);
  const hands = upgradeHands(kit.basic, ordered(kit, [...picked].reverse()), PICKS); assert.deepEqual(hands.taken, PICKS); assert.ok(hands.done);
  assert.equal(b.p.training.length, P.PK_PICKS);
  // Choosing twice changes nothing.
  assert.equal(b.say({ t: "enter", skills: [], picks: Array(15).fill(1) }), true); assert.deepEqual(b.p.skills, picked); arena.tick();
});

const lost = c => c.p.mhp - c.p.hp;
test("the service works out hits; allies, protected and distant players stay unhurt", () => {
  const { enter, party, run, gather, arena } = setup();
  const [a, c] = party("AC"), b = enter("B");
  a.p.x = b.p.x; a.p.y = b.p.y; a.fight(b); assert.equal(lost(b), 0, "protected after entering");
  gather(a, b, c);
  a.fight(c); assert.equal(lost(c), 0, "team mates cannot hurt each other"); assert.equal(lost(a), 0);
  run(5000); const before = b.p.hp; a.fight(b);
  assert.ok(b.p.hp < before); arena.tick();
  const frame = c.of("f").findLast(m => m.e?.some(([, , , kind]) => kind === P.PK_HIT));
  assert.equal(frame.p.find(row => row[0] === b.p.id)[4], Math.ceil(b.p.hp));
  assert.ok(frame.e.some(([from, to, amount]) => from === a.p.id && to === b.p.id && amount > 0));
  assert.ok(c.of("f").some(m => m.c?.some(([from, , shot]) => from === a.p.id && (shot?.e?.includes(P.pkNid(b.p.id)) || shot?.r))));
  // The answer to a browser that fires too early: its real cooldowns.
  assert.ok(Object.values(a.of("wait").at(-1).cooldowns).every(ms => ms > 0));
  Object.assign(b.p, { y: 1616 + 1000 }); b.p.hp = b.p.mhp; run(8000); a.fight(b); assert.equal(lost(b), 0, "out of range");
});

const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`);
test("private damage rows split same-tick skills, cap overkill and sum AoE without rounding", () => {
  const { enter, gather, arena, run } = setup();
  const a = enter("A"), b = enter("B"), c = enter("C");
  gather(a, b, c); a.p.levels = {};
  a.fight(b, ["atk_sword"]);
  const basic = lost(b);
  a.fight(b, ["magnum"]);
  const first = lost(b) - basic, second = lost(c);
  a.fight(b, ["bash"]);
  const capped = lost(b) - basic - first;
  assert.equal(lost(b), WAR.pvpBurst);
  arena.tick();
  const rows = a.of("damage").at(-1).rows;
  assert.deepEqual(rows.map(([skill]) => skill), ["atk_sword", "magnum", "bash"]);
  closeTo(rows[0][1], basic); closeTo(rows[1][1], first + second);
  closeTo(rows[1][2], Math.max(first, second)); closeTo(rows[2][1], capped);
  assert.equal(b.of("damage").length + c.of("damage").length, 0);
  // The same tick has just one public hit on B, with no skill breakdown.
  assert.equal(b.of("f").at(-1).e.filter(([, to]) => to === b.p.id).length, 1);
  run(3000); b.p.hp = .25;
  a.fight(b, ["atk_sword"]); arena.tick();
  assert.equal(b.p.hp, 0);
  const update = a.of("damage").at(-1).rows;
  assert.equal(update.length, 1);
  closeTo(update[0][1], basic + .25); closeTo(update[0][2], basic);
  assert.equal(a.of("damage").length, 2);
  arena.leave(a.p);
  const rejoined = enter("A");
  assert.deepEqual(rejoined.of("welcome")[0].damage, [update[0], ...rows.slice(1)]);
  arena.leave(rejoined.p); run(P.PK_OFFLINE_MS + 200);
  assert.deepEqual(enter("A").of("welcome")[0].damage, [update[0], ...rows.slice(1)]);
});

test("misses and protected targets earn nothing, reflected damage belongs to the defender", () => {
  const { enter, gather, arena, clock } = setup();
  const a = enter("A"), b = enter("B", { stay: true, address: "192.0.2.1" });
  b.p.stats.reflect = .2;
  const { pool, max } = b.of("welcome")[0].kit;
  b.say({ t: "enter", skills: pool.slice(0, max), picks: PICKS });
  gather(a, b); a.p.levels = {};
  b.p.effects.advanced_reflect_shield = { until: clock.at + 10000, advancedReject: .3 };
  b.p.effects.mirror_image = { until: clock.at + 10000, charges: 1 };
  a.fight(b, ["atk_sword"]); arena.tick();
  assert.equal(a.of("damage").length + b.of("damage").length, 0);
  a.fight(b, ["magnum"]); arena.tick();
  const [attack] = a.of("damage").at(-1).rows, [counter, passive] = b.of("damage").at(-1).rows;
  assert.equal(attack[0], "magnum"); closeTo(attack[1], lost(b));
  assert.equal(counter[0], "advanced_reflect_shield"); closeTo(counter[1], lost(a) * .6);
  assert.equal(passive[0], "reflect"); closeTo(passive[1], lost(a) * .4);
  b.p.protect = clock.at + 5000;
  a.fight(b, ["bash"]); arena.tick();
  assert.equal(a.of("damage").length, 1);
  arena.leave(b.p, true);
  const neighbor = enter("C", { address: "192.0.2.1" });
  assert.deepEqual(neighbor.of("welcome")[0].damage, [], "a shared IP never inherits a private combat log");
});

test("Hindsight shares one real hit with the basic attack and cannot inflate its total", () => {
  const { enter, gather, arena, clock } = setup({ random: () => .27 });
  const a = enter("A"), b = enter("B");
  gather(a, b);
  a.p.effects.hindsight = { until: clock.at + 1000, hindsight: 1 };
  a.fight(b, ["atk_sword"]); arena.tick();
  const rows = a.of("damage").at(-1).rows;
  assert.deepEqual(rows.map(([id]) => id), ["atk_sword", "hindsight"]);
  closeTo(rows[0][1] + rows[1][1], lost(b));
});

test("firing faster, inventing skills or aiming at an old life does nothing", () => {
  const { enter, run, gather, clock } = setup(); const a = enter("A"), b = enter("B"); gather(a, b);
  a.fight(b); const once = lost(b); assert.ok(once > 0);
  for (let i = 0; i < 50; i++) a.fight(b);
  assert.equal(lost(b), once, "still cooling down");
  run(9000); b.p.hp = b.p.mhp; const { cooldowns } = a.p, frozen = JSON.stringify(cooldowns);
  a.fight(b, ["storm_gust", "advanced_gravity", "__proto__", "constructor", "atk_bow"]); assert.equal(lost(b), 0); assert.equal(JSON.stringify(a.p.cooldowns), frozen);
  // Defeated players do not fight, and messages from before a revival do not count.
  a.p.hp = 0; a.p.respawn = clock.at + 1e6; a.fight(b); assert.equal(lost(b), 0); a.p.hp = a.p.mhp;
  a.say({ t: "move", x: a.p.x, y: a.p.y, f: 0, life: a.p.life - 1, a: [["atk_sword", b.p.id, b.p.life]] }); assert.equal(lost(b), 0);
});

test("the locked player is hit first; out of reach, a skill takes somebody near", () => {
  const { enter, run, gather } = setup(); const a = enter("A"), near = enter("N"), locked = enter("L"); gather(a, near, locked);
  a.p.levels = {}; // no upgrades that hit several at once
  a.fight(locked, ["atk_sword"]); assert.ok(lost(locked) > 0); assert.equal(lost(near), 0);
  run(3000); for (const c of [near, locked]) c.p.hp = c.p.mhp;
  locked.p.y = 1616 + 800; a.fight(locked, ["atk_sword"]); assert.ok(lost(near) > 0); assert.equal(lost(locked), 0);
});

test("nobody takes more than the guild war's limit from one attacker", () => {
  const strong = { level: 99, stats: { str: 99, agi: 1, vit: 60, int: 1, dex: 60, luk: 1 }, gear: [["weapon", 1105, 4, 5, 10, [["str", 4], ["dex", 4], ["crit", .04], ["area", .04], ["basic", .2]], [4035, 4035, 4035, 4035], ["r.basic-swordsman.4", "g.str.4"]]] };
  const { enter, run, gather } = setup(), a = enter("A", { gear: strong }), b = enter("B", { mhp: 1e6 }); gather(a, b);
  let last = b.p.hp, most = 0; const window = [];
  run(60000, () => { b.p.protect = 0; a.fight(b); const now = last - b.p.hp; last = b.p.hp; window.push(now); most = Math.max(most, now); });
  assert.ok(most <= WAR.pvpBurst + 1e-6, String(most));
  for (let i = 10; i <= window.length; i++) assert.ok(window.slice(i - 10, i).reduce((x, y) => x + y, 0) <= WAR.pvpBurst + WAR.pvpRefill + 1, "in any second");
  assert.ok(lost(b) <= WAR.pvpBurst + 60 * WAR.pvpRefill + 1);
});

test("a fight takes a while, better gear wins it, and a crowd is faster", () => {
  const weak = { level: 50, gear: [["weapon", 1105, 1, 1, 0, [], [], []]] }, good = { level: 99, stats: { str: 99, agi: 1, vit: 70, int: 1, dex: 50, luk: 1 }, gear: [["weapon", 1105, 4, 5, 10, [["str", 4], ["crit", .04]], [4035, 4035, 4035, 4035], ["r.basic-swordsman.4", "g.str.4"]], ["armor", 2303, 4, 5, 10, [["vit", 4], ["hp", 20]], [4003, 4003], ["b.hp.4", "b.dr.4"]]] };
  const duel = (x, y, fighters = 1) => { const { enter, run, gather } = setup(), left = Array.from({ length: fighters }, (_, i) => enter("X" + i, { gear: x })), b = enter("Y", { gear: y }); gather(...left, b); let ms = 0; while (!b.p.deaths && !left[0].p.deaths && ms < 180000) { run(100, () => { for (const a of left) a.fight(b); b.fight(left[0]); }); ms += 100; } return { ms, won: b.p.deaths > 0 }; };
  const even = duel(good, good), better = duel(good, weak), worse = duel(weak, good), crowd = duel(good, good, 4);
  assert.ok(even.ms > 6000 && even.ms < 90000, String(even.ms)); assert.ok(better.won && better.ms > 2500, String(better.ms)); assert.equal(worse.won, false);
  // The first bursts of four attackers can add up to all of the HP.
  assert.ok(crowd.won && crowd.ms < even.ms, String(crowd.ms));
});

test("walking follows the map: no walls, no leaps, no running ahead", () => {
  const { enter, run, clock } = setup(); const a = enter("A"); run(1000);
  const at = () => [a.p.x, a.p.y], step = (dx, dy) => { clock.at += 85; a.move(a.p.x + dx, a.p.y + dy); };
  Object.assign(a.p, { x: 2000, y: 1616, moveCredit: 48, lastMove: clock.at });
  step(20, 0); assert.deepEqual(at(), [2020, 1616]);
  let far = 0; for (let i = 0; i < 40; i++) { const { x } = a.p; step(x > 2200 ? -60 : 60, 0); far += Math.abs(a.p.x - x); }
  assert.ok(far > 200 && far <= 220 + 40 * 85 * .55, `no faster than the guild war allows: ${far}`); assert.ok(pkWalkable(a.p.x, a.p.y));
  // A leap is refused and the browser is told where it really is.
  Object.assign(a.p, { x: 2000, y: 1616 }); clock.at += 1000; a.move(2800, 2600); assert.deepEqual(at(), [2000, 1616]); assert.deepEqual(a.of("put").at(-1), { t: "put", x: 2000, y: 1616 });
  // From every spawn point outwards: never into a wall, whatever is asked for.
  for (const [x, y] of P.PK_SPAWNS) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]]) {
    Object.assign(a.p, { x, y }); for (let i = 0; i < 60; i++) { clock.at += 400; a.move(a.p.x + dx * 150, a.p.y + dy * 150); assert.ok(pkWalkable(a.p.x, a.p.y)); }
  }
  for (const [x, y] of [[0, 0], [11007, 7423], [-5, 5], [1e9, 5], [2250, 3240]]) { a.move(x, y); assert.ok(pkWalkable(a.p.x, a.p.y)); }
});

test("a defeat gives a point, and the guild war's wait grows with every one", () => {
  const { enter, run, gather } = setup(); const a = enter("A"), b = enter("B"), waits = []; gather(a, b);
  for (let i = 0; i < 3; i++) {
    b.p.protect = 0; b.p.hp = 1; Object.assign(b.p, { x: a.p.x + 10, y: a.p.y }); run(3000, () => { if (!b.p.respawn) { b.p.hp = Math.min(b.p.hp, 1); a.fight(b); } });
    assert.equal(b.p.deaths, i + 1); waits.push(b.of("kill").at(-1).wait);
    b.fight(a); assert.equal(lost(a), 0, "the fallen do not fight");
    const { life } = b.p; run(waits[i]); assert.ok(b.p.hp > 0 && b.p.life === life + 1); assert.ok(Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y) > 400, "not next to the attacker");
    const { x } = b.p; b.say({ t: "move", x: x + 5, y: b.p.y, f: 0, life }); assert.equal(b.p.x, x, "a position from before the revival");
  }
  assert.deepEqual(waits, [7000, 10000, 13000]); assert.deepEqual([a.p.kills, a.p.streak], [3, 3]);
  const kill = a.of("kill").at(-1); assert.deepEqual([kill.by, kill.to, kill.streak], [a.p.id, b.p.id, 3]);
});

test("an Osiris card helps once, however many are worn", () => {
  const osiris = 4144, acc = Number(Object.keys(ITEMS).find(id => ITEMS[id].slot === "acc" && !ITEMS[id].jobs && !ITEMS[id].gender && ITEMS[id].sockets[5] === 2));
  const { enter, gather, run } = setup(), a = enter("A"), b = enter("B", { gear: { gear: [SWORD, ["acc1", acc, 4, 5, 0, [], [osiris, osiris], []], ["acc2", acc, 4, 5, 0, [], [osiris, osiris], []]] } }); gather(a, b);
  const { life } = b.p; b.p.hp = 1; a.fight(b); assert.equal(b.p.deaths, 0); assert.ok(b.p.hp > 1); assert.equal(b.p.life, life + 1); assert.deepEqual(b.of("life"), [{ t: "life", life: life + 1 }]);
  run(3000); Object.assign(b.p, { hp: 1 }); run(2000, () => a.fight(b)); assert.equal(b.p.deaths, 1);
});

test("healing is the service's too, and reaches the team only", () => {
  const priest = { ...look, job: "acolyte", promotion: "priest", equip: { weapon: 1504 } }, { enter, party, gather, run } = setup();
  const gear = { gear: [["weapon", 1504, 3, 3, 5, [], [], []]] }, [a, b] = party("AB", { who: priest, gear }), c = enter("C"); gather(a, b, c);
  assert.ok(a.p.skills.includes("heal"));
  for (const m of [b, c]) m.p.hp = 100;
  a.fight(null, ["heal"]); assert.ok(b.p.hp > 110, String(b.p.hp)); assert.ok(c.p.hp <= 100, "it burns the others, if anything");
  const hp = b.p.hp; for (let i = 0; i < 20; i++) a.fight(null, ["heal"]); assert.equal(b.p.hp, hp, "not without its cooldown");
  // There is no message for healing, hits or stats any more.
  for (const old of [{ t: "heal", n: 1e9 }, { t: "hits", a: [[c.p.id, 1e9, 0, 0, 0, 0, 0]] }, { t: "build", mhp: 1e9 }, { t: "frame", x: 1, y: 1 }, { t: "help", a: [] }]) assert.equal(a.say(old), false);
  run(20000); assert.ok(b.p.hp <= b.p.mhp);
});

test("a dropped player keeps HP, gear and score; leaving a fight counts as a defeat", () => {
  const { arena, enter, run, gather } = setup();
  const a = enter("A"), b = enter("B"), c = enter("C"); gather(a, b); Object.assign(c.p, { x: 2800, y: 2600 });
  a.fight(b); const mhp = b.p.mhp;
  arena.leave(b.p); run(1000);
  assert.ok(b.p.room.players.has(b.p.id), "still on the map"); assert.ok(a.of("f").at(-1));
  const hp = b.p.hp; a.fight(b); assert.ok(b.p.hp <= hp, "and still a target");
  // Coming back with other gear does not swap it in the middle of a fight.
  const again = enter("B", { gear: { gear: [SWORD] } }); assert.equal(again.p, b.p); assert.equal(again.p.mhp, mhp); assert.equal(again.of("welcome")[0].entered, true);
  arena.leave(again.p, true);
  assert.deepEqual([a.p.kills, a.of("leave").length], [1, 1]);
  // Nobody hit this one, so leaving is free.
  arena.leave(c.p, true); assert.equal(a.p.kills, 1); assert.equal(a.of("leave").length, 2);
  const d = enter("D"); d.p.kills = 7; arena.leave(d.p); run(P.PK_OFFLINE_MS + 200);
  assert.equal(a.of("leave").length, 3);
  assert.equal(enter("D").p.kills, 7, "the score is kept for a minute");
});

test("players who do nothing make room for others", () => {
  const { arena, clock, enter } = setup();
  const idle = enter("A"), picking = enter("B", { stay: true });
  clock.at += 299000; arena.tick(); assert.equal(idle.closed, null);
  clock.at += 2000; arena.tick(); assert.equal(idle.closed, "idle"); assert.equal(picking.closed, null, "picking skills may take longer");
  // Their body does not stay behind as a target.
  clock.at += P.PK_OFFLINE_MS + 200; arena.tick(); assert.deepEqual([...picking.p.room.players.values()], [picking.p]);
  clock.at += 300000; arena.tick(); assert.equal(picking.closed, "idle");
});

test("a class that does not go with the promotion is refused", () => {
  // The first job of a knight weighs the gear like a knight. A mage would count a
  // sword for next to nothing and enter a weaker public room at full strength.
  const as = job => kitFor({}, { ...look, job, promotion: "knight" });
  assert.equal(as("swordsman").power, as("knight").power);
  for (const job of Object.keys(WAR_JOBS)) if (!["swordsman", "knight"].includes(job)) assert.equal(as(job).error, "bad_request", job);
});

// How far one player gets in ten seconds by asking for much more than the game walks.
function dash(a, clock, each = () => {}) {
  let far = 0; const from = clock.at; a.p.moveCredit = 0; a.p.lastMove = from;
  while (clock.at - from < 10000) {
    clock.at += P.PK_SEND_MS; each();
    for (const step of [80, 60, 40, 30, 20, 10, 5]) { const { x, y } = a.p, dx = x > 2200 ? -step : step; a.move(x + dx, y); if (a.p.x !== x) { far += step; break; } }
  }
  return far / 10;
}
test("nobody walks faster than the character does in the game", () => {
  const { clock, enter, gather } = setup(), a = enter("A"), fast = enter("F", { gear: { gear: [SWORD, ["shoes", 2403, 3, 3, 0, [], [4123], []]] } }); gather(a, fast);
  const { pace } = kitFor(); assert.equal(pace, 195, "a knight without a mount");
  const speed = dash(a, clock); assert.ok(speed > pace * 1.05 && speed < pace * 1.3, `${speed} for ${pace}`);
  assert.ok(fast.p.kit.pace > pace * 1.05); assert.ok(dash(fast, clock) > speed, "gear that quickens still does");
  // An honest player on a connection that stalls for most of a second is not held up.
  const b = enter("B"); gather(b); let x = b.p.x;
  for (let i = 0; i < 8; i++) { clock.at += 800; for (let n = 0; n < 9; n++) { x += (i % 2 ? -1 : 1) * pace * .8 / 9; b.move(x, b.p.y); } assert.ok(Math.abs(b.p.x - x) < 1, `${b.p.x} for ${x}`); }
});

test("a player whose step was refused is put right after a second", () => {
  const { clock, enter, gather } = setup(), a = enter("A"); gather(a); Object.assign(a.p, { x: 1770, y: 2256 });
  // Behind the wall at 1792–1823, nearer than the distance that corrects at once.
  const step = () => { clock.at += P.PK_SEND_MS; a.move(1850, 2256); };
  for (let i = 0; i < 8; i++) step(); assert.equal(a.p.x, 1770); assert.equal(a.of("put").length, 0);
  for (let i = 0; i < 8; i++) step(); assert.deepEqual(a.of("put"), [{ t: "put", x: 1770, y: 2256 }]);
});

test("the server halves walking speed during slows and blocks movement during stuns", () => {
  const { clock, enter, gather } = setup(), a = enter("A"); gather(a);
  const free = dash(a, clock), at = clock.at;
  a.p.slowed = { from: at, until: at + 1e5 }; const slowed = dash(a, clock); assert.ok(slowed < free * .6, `${slowed} of ${free}`);
  a.p.slowed = null; a.p.stunnedUntil = clock.at + 1e5; assert.equal(dash(a, clock), 0);
  // The service sets both itself, a moment later than the message leaves.
  const { enter: join, gather: meet, run, clock: time } = setup(), mage = { ...look, job: "mage", promotion: "wizard", equip: { weapon: 1601 } };
  const b = join("B", { who: mage, skills: ["coldbolt"], gear: { gear: [["weapon", 1601, 3, 3, 5, [], [], []]] } }), c = join("C"); meet(b, c);
  run(4000, () => { if (!c.of("hold").length) b.fight(c, ["coldbolt"]); });
  assert.ok(c.of("hold").length); assert.ok(c.p.slowed.until > 0); assert.ok(c.p.slowed.from > 0 && c.p.slowed.until <= time.at + 1000);
});

test("PK napalm uses the defender's actual VIT and freezes the accepted position through reconnect", () => {
  const { enter, gather, clock } = setup();
  const who = { ...look, job: "mage", promotion: "wizard", equip: { weapon: 1601 } };
  const a = enter("A", { who, skills: ["napalm"], gear: { gear: [["weapon", 1601, 3, 3, 5, [], [], []]] } });
  const b = enter("B", { gear: { gear: [SWORD] }, mhp: 50000 });
  gather(a, b);
  const { x, y, life } = b.p;
  a.fight(b, ["napalm"]);
  const ms = 400; // 0.8 seconds at 50 VIT
  assert.equal(b.p.stunnedUntil, clock.at + ms);
  assert.deepEqual(b.of("hold").at(-1), { t: "hold", stun: .4, slow: 0, x, y });
  clock.at += ms - 1;
  b.p.room.welcome(b.p);
  assert.equal(b.of("welcome").at(-1).stun, .001);
  const step = () => b.move(x + 2, y, [[b.p.kit.basic, a.p.id, a.p.life]]);
  step();
  assert.equal(b.p.x, x); assert.deepEqual(b.p.cooldowns, {});
  clock.at++;
  step();
  assert.equal(b.p.x, x + 2); assert.ok(b.p.cooldowns.basic > clock.at);
  assert.equal(b.p.life, life);
});

test("leaving and coming back does not shorten the wait, heal or bring back a revival", () => {
  const { arena, enter, gather, run } = setup(), home = "203.0.113.7", a = enter("A"), b = enter("B", { address: home }); gather(a, b);
  for (const [token, name] of [["again-1".repeat(5), "B"], ["again-2".repeat(5), "Somebody else"]]) {
    const old = arena.rooms.get(1).players.get(b.p.id) ?? [...arena.rooms.get(1).players.values()].find(p => p.address === home);
    gather({ p: old }, a); old.hp = 1; run(3000, () => { if (old.hp > 0) { old.protect = 0; old.hp = 1; a.fight({ p: old }); } });
    const { deaths, respawn } = old; assert.ok(old.hp === 0 && deaths > 0);
    arena.leave(old, true); run(500);
    const back = enter(name, { token, address: home });
    assert.deepEqual([back.p.hp, back.p.deaths, back.p.respawn], [0, deaths, respawn]); assert.equal(back.of("spawn").length, 0);
    assert.ok(back.of("welcome").at(-1).entered && back.of("welcome").at(-1).dead > 0, "the browser hears how long");
    assert.equal(back.p.kills, 0, "but another token has no claim to the points");
    run(40000); assert.ok(back.p.hp > 0); assert.equal(back.of("spawn").length, 1);
  }
  const c = enter("C", { address: "203.0.113.9" }); c.p.hp = c.p.mhp / 4; arena.leave(c.p, true);
  const hurt = enter("C2", { address: "203.0.113.9" }); assert.ok(Math.abs(hurt.p.hp / hurt.p.mhp - .25) < .01);
  c.p.revive = 0; assert.equal(enter("D", { address: "203.0.113.10" }).p.hp, hurt.p.mhp, "other networks start afresh");
  arena.leave(hurt.p, true); run(P.PK_SEAT_MS + 500); assert.equal(enter("C3", { address: "203.0.113.9" }).p.hp, hurt.p.mhp, "and so does everybody after a minute");
});

test("one network cannot take all the places", () => {
  const { arena, enter } = setup(), home = "198.51.100.4", all = Array.from({ length: 8 }, (_, i) => enter("P" + i, { address: home }));
  assert.ok(all.every(c => c.p)); assert.equal(enter("P8", { address: home }).error, "address");
  assert.ok(enter("Q", { address: "198.51.100.5" }).p); assert.equal(enter("P0", { address: home }).p, all[0].p, "reconnecting is not another player");
  arena.leave(all[1].p, true); assert.ok(enter("P8", { address: home }).p);
  assert.equal(pkNetwork("198.51.100.4"), "198.51.100.4"); assert.equal(pkNetwork(null), null);
  assert.equal(pkNetwork("2001:db8:1:2:3:4:5:6"), pkNetwork("2001:db8:1:2::9")); assert.notEqual(pkNetwork("2001:db8:1:2::9"), pkNetwork("2001:db8:1:3::9"));
  assert.equal(pkNetwork("2001:db8::1"), "2001:db8:0:0::/64");
});

test("administrators change the limits while the arena is running", () => {
  const { arena, enter, gather, run } = setup(), read = arena.manage("gm", { mode: "read" });
  assert.deepEqual([read.rules.pvp, read.rules.pvpBurst, read.rules.pvpRefill, read.rules.respawn], [WAR.pvp, WAR.pvpBurst, WAR.pvpRefill, WAR.respawn]);
  const save = (rules, version = arena.manage("gm", { mode: "read" }).version) => arena.manage("gm", { mode: "now", version, rules: { ...read.rules, ...rules } });
  assert.equal(arena.manage("", { mode: "read" }).error, "denied");
  for (const bad of [{ pvpBurst: 0 }, { pvpBurst: 10001 }, { pvpRefill: 1.5 }, { pvp: "3" }, { pvp: 0 }, { respawn: 31 }, { perAddress: 0 }, { openFrom: -1 }, { openFrom: 1440 }, { openUntil: 60.5 }, { openUntil: null }, { extra: 1 }]) assert.equal(save(bad).error, "invalid", JSON.stringify(bad));
  for (const mode of [undefined, "next", "cancel"]) assert.equal(arena.manage("gm", { mode, version: read.version, rules: read.rules }).error, "invalid");
  // Two players of the same strength: the only difference is the rule.
  const taken = () => { const a = enter("A" + Math.random()), b = enter("B" + Math.random(), { mhp: 1e6 }); gather(a, b); a.p.stats.attack = 1e6; const hp = b.p.hp; a.fight(b); const lost = hp - b.p.hp; arena.leave(a.p, true); arena.leave(b.p, true); return lost; };
  assert.equal(Math.round(taken()), 400);
  const a = enter("X"), b = enter("Y", { mhp: 1e6 }); gather(a, b); a.p.stats.attack = 1e6; a.fight(b); let { hp } = b.p; a.fight(b); assert.ok(hp - b.p.hp < 1);
  const next = save({ pvpBurst: 50, pvpRefill: 10, respawn: 2, respawnStep: 0, respawnMax: 2 });
  assert.deepEqual([next.error, next.version, next.history.length, next.history[0].actor, next.history[0].prior.pvpBurst, next.history[0].rules.pvpBurst], [undefined, 1, 1, "gm", 400, 50]);
  assert.equal(Math.round(taken()), 50, "from the next hit on"); assert.deepEqual(arena.status().respawn, [2, 0, 2]);
  b.p.hp = 1; b.p.protect = 0; run(12000, () => { if (b.p.hp > 0 && !b.p.deaths) { b.p.hp = 1; a.fight(b); } }); assert.equal(b.of("kill").at(-1).wait, 2000);
  assert.equal(save({ pvpBurst: 60 }, 0).error, "changed", "somebody else was faster"); assert.equal(save({ pvpBurst: 50, pvpRefill: 10, respawn: 2, respawnStep: 0, respawnMax: 2 }).version, 1, "nothing to write down");
});

test("the changed limits are still there after a restart, and an unreadable file changes nothing", () => {
  const folder = mkdtempSync(join(tmpdir(), "ro-pk-settings-")), file = join(folder, "pk-arena");
  try {
    const first = setup({ file }).arena, { rules } = first.manage("gm", { mode: "read" });
    first.manage("gm", { mode: "now", version: 0, rules: { ...rules, pvpBurst: 777 } }); first.close();
    const again = setup({ file }).arena, saved = again.manage("gm", { mode: "read" }); assert.deepEqual([saved.rules.pvpBurst, saved.version, saved.history.length], [777, 1, 1]); again.close();
    // A rule added later starts with its usual value.
    const db = new DatabaseSync(file + ".settings.sqlite"); db.exec(`UPDATE changes SET rules = json_remove(rules, '$.perAddress')`); db.close();
    const newer = setup({ file }).arena; assert.deepEqual(newer.manage("gm", { mode: "read" }).rules, { ...rules, pvpBurst: 777 }); newer.close();
    writeFileSync(file + ".settings.sqlite", "not a database");
    const broken = setup({ file }), a = broken.enter("A"); assert.ok(a.p); assert.equal(broken.arena.manage("gm", { mode: "read" }).error, "unavailable");
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test("opening hours: across midnight, all day, and how long until the next change", () => {
  const at = (from, until, hour, minute, day) => { const { open, left } = P.pkHours(from, until, taiwan(hour, minute, day)); return [open, left === null ? null : left / 6e4]; };
  assert.deepEqual(at(1230, 1380, 20, 29), [false, 1]); assert.deepEqual(at(1230, 1380, 20, 30), [true, 150]);
  assert.deepEqual(at(1230, 1380, 22, 59, 20000), [true, 1]); assert.deepEqual(at(1230, 1380, 23, 0, 20000), [false, 1290]);
  assert.deepEqual(at(1230, 1380, 0, 0), [false, 1230]); assert.deepEqual(at(1230, 1380, 8, 0, 0), [false, 750]);
  assert.deepEqual(at(1320, 60, 23, 0), [true, 120]); assert.deepEqual(at(1320, 60, 0, 30), [true, 30]); assert.deepEqual(at(1320, 60, 1, 0), [false, 1260]);
  assert.deepEqual(at(600, 600, 3, 0), [true, null]); assert.deepEqual(at(0, 1439, 23, 59), [false, 1]);
  const next = (from, hour, minute = 0) => nextOpening(P.pkHours(from, (from + 60) % 1440, taiwan(hour, minute)));
  assert.deepEqual([next(1230, 12), next(1230, 0), next(1230, 23), next(600, 9), next(600, 12)], ["今晚 20:30", "今晚 20:30", "明晚 20:30", "今天 10:00", "明天 10:00"]);
  assert.match(hoursText({ from: 1230, until: 0, left: 1 }), /每天 20:30–24:00 開放/); assert.equal(closingText({ from: 1230, until: 1380, left: 1 }), "，開放到 23:00");
  // A service from before there were hours is open.
  for (const none of [undefined, ALL_DAY]) { assert.match(hoursText(none), /全天/); assert.equal(closingText(none), ""); }
});

test("outside the hours nobody new comes into a public room, and nobody inside has to go", () => {
  const { clock, arena, enter, gather, party, run } = setup(), fresh = name => ({ token: TOKEN(name) });
  clock.at = taiwan(23) - 5000;
  const a = enter("A"), b = enter("B"), dropped = enter("C"), left = enter("D"); gather(a, b); assert.equal(a.p.room, b.p.room);
  const { tickets } = arena.reserve("late", 2), [m, n] = party("MN", { owner: "p" });
  arena.leave(dropped.p); clock.at = taiwan(23); arena.leave(left.p, true);
  assert.deepEqual(arena.status().hours, { open: false, from: 1230, until: 1380, left: 1290 * 6e4 });
  assert.equal(enter("E").error, "hours"); assert.equal(enter("D").error, "hours", "who chose to leave is outside"); assert.deepEqual(arena.reserve("new", 2), { error: "hours" });
  // The fight goes on, and a lost connection is not a farewell, however long it takes.
  const { hp } = b.p; a.fight(b); assert.ok(b.p.hp < hp);
  run(P.PK_OFFLINE_MS + 2000); assert.equal(dropped.p.gone, true); assert.equal(enter("C").error, undefined);
  arena.leave(a.p); assert.equal(enter("A").p, a.p);
  // A party that left in time arrives, and its members find back to each other.
  assert.equal(enter("X", { ticket: tickets[0] }).p.team, enter("Y", { ticket: tickets[1] }).p.team);
  arena.leave(n.p, true); assert.equal(enter("N", { ticket: arena.renew("p", n.ticket).ticket, ...fresh("N2") }).p.room, m.p.room);
  // Friends with a code meet at any hour.
  assert.equal(enter("F", { code: "ROOM" }).p.room, enter("G", { code: "ROOM" }).p.room); assert.ok(arena.reserve("friends", 2, "ROOM").tickets);
  // The hours belong to the administrators, and count at once.
  assert.deepEqual([setHours(arena, 1380, 60).rules.openFrom, arena.status().hours.open], [1380, true]); assert.equal(enter("H").error, undefined);
  clock.at = taiwan(1, 0, 2); assert.equal(enter("I").error, "hours");
  setHours(arena, 0, 0); assert.equal(enter("J").error, undefined); assert.deepEqual(arena.status().hours, ALL_DAY);
});

test("an admin page from before the hours changes its own rules only", () => {
  const { arena } = setup(), { rules, version } = arena.manage("gm", { mode: "read" }), { openFrom, openUntil, ...older } = rules;
  assert.deepEqual([openFrom, openUntil], [1230, 1380]); setHours(arena, 600, 660);
  assert.equal(arena.manage("gm", { mode: "now", version: version + 1, rules: { ...older, pvpBurst: 500 } }).error, undefined);
  assert.deepEqual(arena.manage("gm", { mode: "read" }).rules, { ...older, pvpBurst: 500, openFrom: 600, openUntil: 660 });
  for (const rules of [null, undefined, "x", 5]) assert.equal(arena.manage("gm", { mode: "now", version: version + 2, rules }).error, "invalid");
});

test("the south gate calls players together before opening, after a guild war and before closing", async () => {
  const MIN = 6e4, at = (hour, minute, war = null, hours = [1230, 1380]) => pkCalls({ hours: P.pkHours(...hours, taiwan(hour, minute)), war }).map(({ kind, wait }) => [kind, wait / MIN]);
  assert.deepEqual(at(20, 0), [["soon", 20], ["open", 30]]); assert.deepEqual(at(20, 25), [["open", 5]]);
  assert.deepEqual(at(21, 0, 30 * MIN), [["war", 30.25], ["last", 90]]);
  assert.deepEqual(at(22, 0, 30 * MIN), [["warLast", 30.25]], "one call for both"); assert.deepEqual(at(22, 45), []);
  assert.deepEqual(at(20, 0, 5 * MIN), [["soon", 20], ["open", 30]], "a war that ends while the arena is closed calls nobody");
  assert.deepEqual(at(21, 0, 30 * MIN, [0, 0]), [["war", 30.25]]); assert.deepEqual(pkCalls({}), []);
  const say = (kind, hour, minute, players) => pkCall(kind, { hours: P.pkHours(1230, 1380, taiwan(hour, minute)), players });
  assert.deepEqual(say("soon", 20, 20, 0), ["PK 場快開放了", "公開場 20:30 開放，剩 10 分鐘"]);
  assert.deepEqual(say("open", 20, 30, 0), ["PK 場開放了", "找 PK 場管理員報名，開放到 23:00"]);
  assert.deepEqual(say("war", 21, 31, 3), ["公會戰結束，PK 場集合", "目前 3 人在場內，找 PK 場管理員報名，開放到 23:00"]);
  assert.match(say("warLast", 22, 30, 1)[0], /公會戰結束，PK 場最後半小時/); assert.equal(say("last", 22, 30, 1)[0], "PK 場最後半小時");
  assert.equal(say("soon", 20, 31), null); assert.equal(say("war", 23, 1), null, "closed earlier than planned");
});

test("the gate asks the service again at each call and stops with the visit", async context => {
  context.mock.timers.enable({ apis: ["setTimeout", "Date"], now: taiwan(20, 0) });
  const said = []; let asked = 0, broken = false, players = 0;
  const stop = mountNews({ random: () => .5, announce: (title, detail) => said.push([new Date(Date.now() + 288e5).toISOString().slice(11, 16), title, detail]),
    load: async () => { asked++; if (broken) throw Error("404"); return { players, hours: P.pkHours(1230, 1380, Date.now()), war: Date.now() >= taiwan(21) && Date.now() < taiwan(21, 30) ? taiwan(21, 30) - Date.now() : null }; } });
  const pass = async minutes => { for (let i = 0; i < minutes * 6; i++) { context.mock.timers.tick(1e4); for (let n = 0; n < 5; n++) await Promise.resolve(); } };
  await pass(35); assert.deepEqual(said.map(([time, title]) => [time, title]), [["20:20", "PK 場快開放了"], ["20:30", "PK 場開放了"]]);
  assert.ok(asked < 14, "a question every few minutes: " + asked); players = 4;
  await pass(60); assert.deepEqual(said[2], ["21:30", "公會戰結束，PK 場集合", "目前 4 人在場內，找 PK 場管理員報名，開放到 23:00"]);
  // Away for a moment: nothing to say, and back to work afterwards.
  broken = true; await pass(20); broken = false; await pass(45);
  assert.deepEqual(said.slice(3).map(([time, title]) => [time, title]), [["22:30", "PK 場最後半小時"]]);
  stop(); const before = asked; await pass(20); assert.equal(asked, before);
});

test("only the south gate has announcements", () => {
  const { town } = mod.hooks;
  assert.equal(town({ map: "prontera_plaza", announce() {} }), undefined); assert.equal(town({ map: "prt_fild08" }), undefined, "an engine without them");
});

test("malformed messages are refused", () => {
  const { enter } = setup(); const a = enter("A"), at = { t: "move", x: 1, y: 1, f: 0, life: 1 };
  for (const bad of [{ ...at, x: "1" }, { ...at, y: null }, { ...at, x: Infinity }, { ...at, f: 9 }, { ...at, life: 1.5 }, { ...at, a: {} }, { ...at, a: [[5, null, null]] }, { ...at, a: [["bash", null]] }, { ...at, a: Array(P.PK_MAX_ACTIONS + 1).fill(["bash", null, null]) }, { t: "nothing" }, {}])
    assert.equal(a.say(bad), false, JSON.stringify(bad));
  for (const target of ["x", -1, 0, 1.5, 99, {}]) assert.equal(a.move(a.p.x, a.p.y, [["bash", target, 1]]), true);
});

const until = async (check, ms = 4000) => { const end = Date.now() + ms; while (!check()) { if (Date.now() > end) throw Error("Timed out: " + check); await new Promise(resolve => setTimeout(resolve, 10)); } };

test("the battle service runs the arena on its own address", async t => {
  const pkArena = allDay({}), app = createPartyServer({ pkArena }), url = await app.listen();
  t.after(() => app.close());
  assert.deepEqual(await (await fetch(url + "/pk-arena")).json(), { v: P.PK_PROTOCOL, cap: 16, rooms: 0, players: 0, levels: [0, 0, 0], respawn: [7, 3, 30], hours: ALL_DAY, war: null });
  assert.deepEqual((await (await fetch(url + "/health")).json()).pkArena, { v: P.PK_PROTOCOL, cap: 16, rooms: 0, players: 0, levels: [0, 0, 0], respawn: [7, 3, 30], hours: ALL_DAY });
  const open = (hello, name) => {
    const ws = new WebSocket(url.replace("http", "ws") + "/pk-arena/socket", { headers: { origin: "http://127.0.0.1:8080" } }), c = { ws, out: [], reason: null };
    ws.on("open", () => ws.send(JSON.stringify({ t: "hello", v: P.PK_PROTOCOL, token: TOKEN(name ?? "x"), kit: plain(), profile: { name: name ?? "xx", look }, ...hello })));
    ws.on("message", data => c.out.push(JSON.parse(data))); ws.on("close", (code, reason) => { c.reason = String(reason) || code; });
    c.of = type => c.out.filter(m => m.t === type); c.say = m => ws.send(JSON.stringify(m)); return c;
  };
  const old = open({ v: 0 }), bad = open({ code: "<b>" }), forged = open({ ticket: "short" }), lost = open({ ticket: "Z".repeat(32) }, "Lost"), naked = open({ kit: plain({ gear: [] }) }), forgedKit = open({ kit: { power: 9000, mhp: 1e9 } }), talented = open({ kit: plain({ talents: { nothing: 1 } }) });
  const refused = [old, bad, forged, forgedKit, naked, talented, lost];
  await until(() => refused.every(c => c.reason)); assert.deepEqual(refused.map(c => c.reason), ["version", "bad_request", "bad_request", "bad_request", "weapon", "talents", "no_party"]);
  const crowd = ["Ann", "Bob", "Cid"].map(name => open({ code: "abc" }, name));
  await until(() => crowd.every(c => c.of("welcome").length));
  for (const c of crowd) c.say({ t: "enter", skills: c.of("welcome")[0].kit.pool, picks: PICKS });
  await until(() => crowd.every(c => c.of("spawn").length && c.of("f").some(m => m.p?.length === 3)));
  assert.equal(pkArena.status().players, 3); assert.equal([...pkArena.rooms.values()][0].code, "ABC");
  crowd[2].ws.close(1000); await until(() => crowd[0].of("leave").length === 1);
  crowd[0].say({ t: "nothing" }); await until(() => crowd[0].reason); assert.equal(crowd[0].reason, "bad_request");
  assert.equal((await fetch(url + "/pk-arena", { headers: { origin: "https://elsewhere.example" } })).status, 403);
  const off = createPartyServer({}), none = await off.listen(); assert.equal((await fetch(none + "/pk-arena")).status, 404); await off.close();
});

test("only an administrator reaches the settings, and players notice a change at once", async t => {
  const origin = "https://admin.example.test", passes = new Set(), pass = () => { const id = randomUUID(); passes.add(id); return id; };
  const pkArena = allDay({}), app = createPartyServer({ pkArena, guildWar: { arena: createGuildWar({}), adminOrigin: origin, redeemAdmin: id => passes.delete(id) ? "operator" : null } });
  t.after(() => app.close()); const url = await app.listen();
  const post = (data, from = origin) => fetch(url + "/pk-arena/control", { method: "POST", headers: { origin: from, "content-type": "application/json" }, body: JSON.stringify(data) });
  assert.equal((await post({ mode: "read", pass: pass() }, "https://elsewhere.invalid")).status, 403);
  for (const wrong of [undefined, "", randomUUID()]) assert.equal((await post({ mode: "read", pass: wrong })).status, 403);
  assert.equal((await fetch(url + "/pk-arena/control", { headers: { origin } })).status, 405);
  const once = pass(), state = await (await post({ mode: "read", pass: once })).json(); assert.equal((await post({ mode: "read", pass: once })).status, 403, "a pass works once");
  const rules = { ...state.rules, respawn: 5, respawnStep: 1, respawnMax: 9, perAddress: 1 };
  assert.equal((await post({ mode: "now", version: state.version, rules: { ...rules, pvpBurst: -1 }, pass: pass() })).status, 422);
  assert.equal((await post({ mode: "now", version: state.version, rules, pass: pass() })).status, 200);
  assert.equal((await post({ mode: "now", version: state.version, rules: state.rules, pass: pass() })).status, 409);
  const seen = await (await fetch(url + "/pk-arena")).json(); assert.deepEqual(seen.respawn, [5, 1, 9]); assert.ok(!JSON.stringify(seen).includes("operator"));
  // While a guild war is on, the gate learns when it will be over.
  assert.ok(seen.war > 0 && seen.war <= 36e5, String(seen.war));
  // One place per network now: the socket passes on where a player comes from.
  const open = name => { const ws = new WebSocket(url.replace("http", "ws") + "/pk-arena/socket", { headers: { origin: "http://127.0.0.1:8080" } }), c = { ws, seat: false, reason: null };
    ws.on("open", () => ws.send(JSON.stringify({ t: "hello", v: P.PK_PROTOCOL, token: TOKEN(name), kit: plain(), profile: { name, look } }))); ws.on("message", () => { c.seat = true; }); ws.on("close", (_, reason) => { c.reason = String(reason); }); return c; };
  const one = open("Ann"); await until(() => one.seat); const two = open("Bob"); await until(() => two.reason); assert.equal(two.reason, "address"); assert.equal(one.reason, null);
});

test("the arena is a destination for a south gate party", () => {
  assert.deepEqual(validatePartyTrip({ stage: "pk_arena", diff: { hp: 9 } }), { stage: "pk_arena", diff: { count: 1, damage: 1, hp: 1, speed: 1, events: 1, pace: 1 } });
  assert.equal(validatePartyTrip({ stage: "pk_arena", code: P.pkTag(" 紅隊 vs 藍隊 ") }).code, "紅隊 VS 藍隊");
  for (const code of ["", " A", "A ", "<b>", "X".repeat(13), 5, null]) assert.equal(validatePartyTrip({ stage: "pk_arena", code }), null, JSON.stringify(code));
  assert.equal(partyHuntTrip("pk_arena"), PARTY_PK_ARENA_TRIP); assert.equal(partyHuntTrip("prontera"), null);
  assert.equal(partyTripLimit(PARTY_PK_ARENA_TRIP), P.PK_TEAM_CAP);
  const [trip] = mod.partyTrips; assert.match(trip.summary({ code: "ABC" }), /不分戰力/); assert.match(trip.summary({}), /最高戰力/);
  assert.equal(trip.stage, PARTY_PK_ARENA_TRIP.stage);
  assert.match(trip.summary({ code: "ABC" }), /房號 ABC/); assert.match(trip.summary({}), /公開場/);
});

test("the leader takes the party in, and everyone keeps the party", async t => {
  class LocalSocket extends WebSocket { constructor(address) { super(address, { origin: "http://127.0.0.1" }); } }
  const pkArena = allDay({ cap: 4 }), app = createPartyServer({ pkArena }), url = await app.listen(); t.after(() => app.close());
  const hunts = [[], [], [], []], errors = [[], [], [], []], names = ["甲甲", "乙乙", "丙丙", "丁丁"], clients = [];
  const make = async (i, code) => {
    const client = await openParty({ serverUrl: url, profile: { name: names[i], look }, code, seats: code ? 0 : 5, storage: null, WebSocketImpl: LocalSocket, onHunt: hunt => hunts[i].push(hunt), onError: reason => errors[i].push(reason) });
    clients[i] = client; t.after(() => client.close()); await until(() => client.online); return client;
  };
  const lead = await make(0, null), code = lead.room.code;
  for (const i of [1, 2]) await make(i, code);
  const powers = [1500, 2600, 1900], ready = async list => { list.forEach((client, i) => client.ready(true, false, powers[i])); await until(() => list[0].room.members.every(m => m.ready)); };
  const enter = (i, ticket) => pkArena.join({ token: TOKEN("member" + i + ticket), ticket, kit: kitFor(), profile: { name: names[i], look }, send() {}, close() {} }).player;
  // A fourth member fits into the lobby, but not into the arena.
  const fourth = await make(3, code), trip = validatePartyTrip({ stage: "pk_arena", code: "TEST" });
  lead.setTrip(trip); await until(() => errors[0].length); assert.deepEqual(errors[0], ["party_too_large"]);
  fourth.close(); await until(() => lead.room.members.length === 3);
  lead.setTrip(trip); await until(() => clients[2].room.trip.code === "TEST");
  // Two strangers in that room: three more do not fit, so nobody leaves.
  const strangers = [1, 2].map(i => pkArena.join({ token: TOKEN("stranger" + i), code: "TEST", kit: kitFor(), profile: { name: "路人" + i, look }, send() {}, close() {} }).player);
  await ready(clients.slice(0, 3)); lead.start(); await until(() => errors[0].length === 2);
  assert.equal(errors[0][1], "pk_arena_full"); assert.ok(lead.room.members.every(m => m.ready));
  pkArena.leave(strangers[0], true); pkArena.leave(strangers[1], true);
  lead.start(); await until(() => hunts.slice(0, 3).every(list => list.length === 1));
  assert.ok(hunts.flat().every(hunt => hunt.stage === "pk_arena")); assert.equal(lead.room.phase, "lobby");
  assert.deepEqual(lead.room.members.map(m => [m.hunting, m.where]), Array(3).fill([true, "pk_arena"]));
  const players = [0, 1, 2].map(i => enter(i, hunts[i][0].ticket));
  assert.ok(players.every(p => p.room === players[0].room && p.team === "A")); assert.equal(players[0].room.code, "TEST");
  // One goes home. The party cannot leave without the others, but the member can go back to them.
  pkArena.leave(players[1], true); clients[1].huntOver(); await until(() => !lead.room.members[1].hunting);
  clients[1].rejoinHunt(); await until(() => hunts[1].length === 2);
  assert.equal(hunts[1][1].stage, "pk_arena"); assert.equal(enter(1, hunts[1][1].ticket).team, "A");
  // Still fighting: their party connection may drop without anyone removing them.
  clients[1].close(); await until(() => lead.room.members.length === 2);
  // Everyone home: the party is ready for the next destination.
  for (const i of [0, 2]) { pkArena.leave(players[i], true); clients[i].huntOver(); }
  await until(() => lead.room.members.every(m => !m.hunting));
  clients[2].rejoinHunt(); await until(() => errors[2].length); assert.deepEqual(errors[2], ["nobody_hunting"]);
  // Without a code: the members see each other's power, and the strongest one decides the level.
  lead.setTrip(validatePartyTrip({ stage: "pk_arena" })); await until(() => clients[2].room.trip.code === undefined);
  lead.ready(true); clients[2].ready(true, false, 2450); await until(() => lead.room.members[1].ready);
  assert.deepEqual(lead.room.members.map(m => [m.ready, m.power]), [[false, undefined], [true, 2450]], "ready needs the power");
  lead.ready(true, false, 1700); await until(() => lead.room.members[0].ready); lead.start(); await until(() => hunts[0].length === 2 && hunts[2].length === 2);
  assert.equal(lead.room.members[0].power, undefined);
  const pair = [0, 2].map(i => enter(i, hunts[i][1].ticket)); assert.deepEqual(pair.map(p => [p.room.level, p.team]), [[1, "A"], [1, "A"]]);
  // Better gear since then: the lower room is closed to them until the party leaves together.
  pkArena.leave(pair[1], true); clients[2].huntOver(); await until(() => !lead.room.members[1].hunting);
  clients[2].rejoinHunt(2500); await until(() => errors[2].length === 2); assert.equal(errors[2][1], "pk_arena_level");
  clients[2].rejoinHunt(2450); await until(() => hunts[2].length === 3);
  // Closing time: the member still finds the way back to the team, but the party cannot leave anew.
  pkArena.leave(enter(2, hunts[2][2].ticket), true); clients[2].huntOver(); await until(() => !lead.room.members[1].hunting);
  const minute = Math.floor((Date.now() / 6e4 + 480) % 1440); setHours(pkArena, (minute + 60) % 1440, (minute + 120) % 1440);
  clients[2].rejoinHunt(2450); await until(() => hunts[2].length === 4); assert.equal(enter(2, hunts[2][3].ticket).team, "A");
  for (const i of [0, 2]) { pkArena.leave([...pkArena.rooms.values()].flatMap(room => [...room.players.values()]).find(p => p.name === names[i]), true); clients[i].huntOver(); }
  await until(() => lead.room.members.every(m => !m.hunting));
  lead.ready(true, false, 1700); clients[2].ready(true, false, 2450); await until(() => lead.room.members.every(m => m.ready));
  lead.start(); await until(() => errors[0].length === 3); assert.equal(errors[0][2], "pk_arena_hours");
  assert.ok(lead.room.members.every(m => m.ready && !m.hunting), "nobody left");
});

test("a battle service without the arena keeps the party at the gate", async t => {
  class LocalSocket extends WebSocket { constructor(address) { super(address, { origin: "http://127.0.0.1" }); } }
  const app = createPartyServer({}), url = await app.listen(); t.after(() => app.close());
  const errors = [], open = (name, code) => openParty({ serverUrl: url, profile: { name, look }, code, storage: null, WebSocketImpl: LocalSocket, onError: reason => errors.push(reason) });
  const a = await open("甲甲", null), b = await open("乙乙", a.room.code); t.after(() => { a.close(); b.close(); });
  await until(() => a.online && b.online);
  a.setTrip(PARTY_PK_ARENA_TRIP); await until(() => b.room.trip.stage === "pk_arena");
  a.ready(true, false, 10); b.ready(true, false, 10); await until(() => a.room.members.every(m => m.ready));
  a.start(); await until(() => errors.length); assert.deepEqual(errors, ["pk_arena_closed"]);
});

// --- The target lock and the skill cards in the browser

function battlefield() {
  const spot = (id, x, y) => ({ id, x, y, dead: false, removed: false });
  const near = spot("near", 50, 0), middle = spot("middle", 100, 0), far = spot("far", 300, 0), away = spot("away", 5000, 0);
  const enemies = [near, middle, far, away], at = (x, y) => (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y);
  const within = (range, x = 0, y = 0) => enemies.filter(e => !e.dead && Math.hypot(e.x - x, e.y - y) < range).sort(at(x, y));
  const g = {
    player: { x: 0, y: 0 }, inView: x => x < 1000,
    nearestEnemies: (n, range) => within(range).slice(0, n), priorityEnemies: (n, range) => within(range).slice(0, n),
    priorityEnemiesOrVisible: (n, range) => within(range).slice(0, n), randomEnemiesOrVisible: (n, range) => within(range).slice(0, n),
    randomVisibleEnemies: n => within(1000).slice(0, n), clusterTargets: n => within(1000).slice(0, n), strongestVisibleEnemies: n => within(1000).slice(0, n),
    clusterSpot: () => ({ x: 75, y: 0, e: near }),
    nearestEnemyTo: (x, y, range, except) => within(range, x, y).find(e => e !== except) ?? null,
  };
  const lock = { target: null };
  aimAtLocked(g, () => lock.target, weapon => lock.only === weapon.id);
  return { g, lock, near, middle, far, away };
}
const LISTS = ["nearestEnemies", "priorityEnemies", "priorityEnemiesOrVisible", "randomEnemiesOrVisible", "randomVisibleEnemies", "clusterTargets", "strongestVisibleEnemies"];

test("every way a skill picks a target puts the locked player first", () => {
  const { g, lock, near, middle, far } = battlefield();
  for (const name of LISTS) assert.deepEqual(g[name](2, 600), [near, middle], name + " without a lock");
  lock.target = far;
  for (const name of LISTS) {
    assert.deepEqual(g[name](1, 600), [far], name);
    assert.deepEqual(g[name](3, 600), [far, near, middle], name + " lists nobody twice and keeps the count");
  }
  assert.deepEqual(g.clusterSpot(90), { x: 300, y: 0, e: far });
  assert.equal(g.nearestEnemyTo(60, 0, 400), far, "a chain jumps to the locked player");
  assert.equal(g.nearestEnemyTo(300, 0, 400, far), middle, "but not from the locked player to the same one");
});

test("a locked player who is out of reach, out of view or down does not stop the skills", () => {
  const { g, lock, near, middle, far, away } = battlefield();
  lock.target = far;
  assert.deepEqual(g.nearestEnemies(2, 200), [near, middle], "short skills hit whoever stands close");
  assert.deepEqual(g.priorityEnemies(2, 200), [near, middle]);
  assert.equal(g.priorityEnemiesOrVisible(2, 200)[0], far, "these skills reach the whole screen");
  assert.equal(g.nearestEnemyTo(0, 0, 100), near);
  lock.target = away;
  for (const name of LISTS) assert.equal(g[name](1, 600)[0], near, name);
  assert.equal(g.clusterSpot(90).e, near);
  lock.target = far; far.dead = true;
  for (const name of LISTS) assert.equal(g[name](1, 600)[0], near, name);
  far.dead = false; far.removed = true;
  assert.equal(g.nearestEnemies(1, 600)[0], near);
});

test("advanced skills follow the lock, and take the nearest target when it is out of reach", () => {
  const { g, lock, near, far } = battlefield(), skills = {};
  class Weapon { constructor(id) { this.id = id; } mod() { return { area: 0 }; } }
  registerAdvancedSkills(skills, Weapon, { text: (...names) => names[0] });
  Object.assign(g, { time: 1, stats: { areaMult: 1 }, enemiesInRadius: () => [near, far] });
  const aim = skills.advanced_sharpshot.create();
  for (const e of [near, far]) Object.assign(e, { hiddenUntil: 0, def: {} });
  assert.equal(aim.aim(g).e, near);
  lock.target = far;
  assert.equal(aim.aim(g).e, far);
  far.x = 5000;
  assert.equal(aim.aim(g).e, near);
});

test("a skill saved for the locked target waits, everything else goes on", () => {
  const { g, lock, near, away } = battlefield();
  Object.assign(lock, { target: away, only: "bash" });
  g.aimer = { id: "bash" };
  for (const name of LISTS) assert.deepEqual(g[name](2, 600), [], name);
  assert.equal(g.clusterSpot(90), null);
  g.aimer = { id: "heal" };
  for (const name of LISTS) assert.equal(g[name](1, 600)[0], near, name + " for another skill");
  g.aimer = null;
  for (const name of LISTS) assert.equal(g[name](1, 600)[0], near, name + " for the basic attack");
  g.aimer = { id: "bash" }; lock.target = near;
  assert.deepEqual(g.nearestEnemies(1, 600), [near], "in reach again");
  lock.target = null;
  assert.equal(g.nearestEnemies(1, 600)[0], near, "without a lock nothing waits");
});

test("a new lock turns the skills that are being cast, and leaves no aimer behind", () => {
  const { g, lock, near, far } = battlefield(), st = { aim: { e: near } };
  g.aimer = null;
  g.weapons = [{ id: "bolt", isCasting: () => true, casting: { st }, aim: game => ({ e: game.nearestEnemies(1, 600)[0] }) }, { id: "idle", isCasting: () => false }];
  lock.target = far; aimAgain(g);
  assert.equal(st.aim.e, far); assert.equal(g.aimer, null);
});

test("Tab takes the nearest player on screen, then the next, and starts over", t => {
  Object.assign(globalThis, { innerWidth: 800, innerHeight: 600 });
  t.after(() => { delete globalThis.innerWidth; delete globalThis.innerHeight; });
  const row = (name, x, at = { x: 400, y: 300 }) => ({ person: { name, avatar: { x, y: 0 } }, at });
  const people = [row("far", 300), row("near", 50), row("hidden", 10, { x: 900, y: 300 })], from = { x: 0, y: 0 };
  const near = nextTarget(people, null, from), far = nextTarget(people, near, from);
  assert.deepEqual([near.name, far.name, nextTarget(people, far, from).name], ["near", "far", "near"]);
  assert.equal(nextTarget([], null, from), null);
});

test("a click finds the player under it, a finger a little more", () => {
  const people = [{ person: "left", at: { x: 100, y: 200 } }, { person: "right", at: { x: 150, y: 200 } }];
  assert.equal(playerAt(people, 100, 160), "left");
  assert.equal(playerAt(people, 140, 160), "right", "the closer one of two");
  assert.equal(playerAt(people, 100, 260), null, "ground below the feet");
  assert.equal(playerAt(people, 58, 160), null);
  assert.equal(playerAt(people, 58, 160, true), "left");
  assert.equal(playerAt([], 0, 0), null);
});

test("the last choice is kept for each character while it still fits", () => {
  const store = new Map(), native = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)) } });
  try {
    assert.equal(savedChoice("a"), null); assert.equal(savedRoom(), "");
    const choice = { skills: POOL.slice(0, 5), picks: PICKS };
    saveChoice("a", choice); saveRoom("TEST");
    assert.deepEqual(savedChoice("a"), choice); assert.equal(savedRoom(), "TEST");
    for (let i = 0; i < 12; i++) saveChoice("n" + i, choice);
    assert.equal(savedChoice("a"), null, "only the latest characters are kept"); assert.ok(savedChoice("n11"));
    saveChoice("bad", { skills: ["bash"], picks: [9] }); assert.equal(savedChoice("bad"), null);
    store.forEach((_, key) => store.set(key, "{broken")); assert.equal(savedChoice("n11"), null);
  } finally { if (native === undefined) delete globalThis.localStorage; else Object.defineProperty(globalThis, "localStorage", { configurable: true, value: native }); }
  const kit = { basic: "atk_sword", pool: ["x", "a", "b", "c", "d"], fixed: ["x"], max: 3 };
  assert.deepEqual(skillPlan(kit, ["b", "x", "gone", "b", "a", "c"]), { pool: kit.pool, fixed: kit.fixed, max: 3, chosen: ["b", "a"], equipped: ["x", "b", "a"] });
  assert.deepEqual(ordered(kit, ["b", "a"]), ["x", "a", "b"]);
  assert.equal(stillFits(kit, { skills: ["x", "a", "b"], picks: PICKS }), true);
  // A lost skill, a new free place or another fixed skill means choosing again.
  for (const skills of [["x", "a", "gone"], ["a", "b", "c"], ["x", "a"]]) assert.equal(stillFits(kit, { skills, picks: PICKS }), false);
  assert.equal(stillFits(kit, null), false);
});

test("the upgrade hands are the service's, card for card", () => {
  const { enter } = setup(), { kit } = enter("A", { stay: true }).of("welcome")[0], skills = ordered(kit, POOL.slice(0, kit.max)), hands = upgradeHands(kit.basic, skills);
  while (!hands.done) { const offer = hands.hand(); assert.ok(offer.length); assert.ok(hands.take(bestUpgrade(offer, kit.basic))); }
  assert.equal(hands.taken.length, P.PK_PICKS); assert.deepEqual(hands.hand(), []); assert.equal(hands.take(0), null);
  const b = enter("B", { skills, picks: hands.taken }); assert.ok(b.p.ready); assert.deepEqual(b.p.training, hands.taken);
  assert.equal(bestUpgrade([{ id: "atk", rarity: 1 }, { id: "bash", rarity: 1 }, { id: "bash", rarity: 0 }], "atk"), 1);
  assert.equal(bestUpgrade([{ id: "atk", rarity: 3 }, { id: "bash", rarity: 2 }], "atk"), 0);
});

test("the NPC is away while the service is closed or has another version", async context => {
  let answer; const config = { enabled: true, serverUrl: "https://party.example/v2" };
  context.mock.method(globalThis, "fetch", async url => String(url).endsWith("standalone-party-config.json") ? Response.json(config) : answer(String(url)));
  const npc = mod.townNpcs[0], { arena } = setup();
  let asked; answer = url => { asked = url; return Response.json(arena.status()); };
  assert.equal(await npc.available(), true); assert.equal(asked, "https://party.example/v2/pk-arena");
  // The service before this one did not name its version.
  for (const other of [undefined, P.PK_PROTOCOL - 1, P.PK_PROTOCOL + 1]) {
    answer = () => Response.json({ ...arena.status(), v: other }); assert.equal(await npc.available(), false);
    await assert.rejects(arenaStatus("https://party.example/v2/pk-arena"), /version/);
  }
  answer = () => Response.json({ error: "disabled" }, { status: 404 }); assert.equal(await arenaOpen(), false);
  // A bad connection is not a closed arena: the window says what is wrong.
  answer = () => Response.json({ error: "rate" }, { status: 429 }); assert.equal(await arenaOpen(), true);
  answer = () => { throw TypeError("Failed to fetch"); }; assert.equal(await arenaOpen(), true);
  config.enabled = false; assert.equal(await arenaOpen(), false);
});

test("a PK kit, move or forged status cannot activate a rental, and reconnect always needs fresh proof", t => {
  const {arena, enter}=setup();
  t.after(()=>arena.close());
  const normal=kitFor(), forged={artifact:2410,guildArtifact:2410,battle_key:randomUUID(),mhp:99999999};
  const a=enter("rentals",{gear:forged});
  const p=a.p, pace=p.pace;
  assert.deepEqual(p.stats,normal.stats);
  assert.equal(p.mhp,normal.stats.mhp);
  assert.equal(a.say({t:"artifact",item:2410,...forged}),false);
  assert.ok(a.say({t:"move",life:p.life,x:p.x,y:p.y,f:0,...forged}));
  assert.equal(p.mhp,normal.stats.mhp);
  assert.equal(a.of("artifact").length,0);
  p.hp=p.mhp/2;
  p.room.setArtifact(p,2410);
  assert.equal(p.mhp,Math.round(normal.stats.mhp*1.12));
  assert.equal(p.hp,p.mhp/2);
  assert.ok(Math.abs(p.pace-pace*1.12)<1e-6);
  assert.equal(p.kit.power,normal.power);
  const other=enter("witness");
  const row=other.of("welcome")[0].players.find(([id])=>id===p.id);
  assert.equal(row[9],2410);
  const back=enter("rentals",{gear:forged});
  assert.equal(back.p,p);
  assert.equal(back.p.mhp,normal.stats.mhp);
  assert.equal(back.p.hp,normal.stats.mhp/2);
  assert.equal(back.p.pace,pace);
  assert.equal(other.of("artifact").at(-1).item,0);
});
