// The New Year Festival's cards (docs/new-year-cards.md): definitions, drops, each effect, and what
// they do against players, where a server owns the HP.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import * as C from "../ro-survivors-frontend-2026-12-02/extensions/new-year/cards.js";
import { NEW_YEAR } from "../ro-survivors-frontend-2026-12-02/extensions/new-year/index.js";
import { NEW_YEAR_MONSTERS } from "../ro-survivors-frontend-2026-12-02/extensions/new-year/monsters.js";
import { addFestivalBalls } from "../ro-survivors-frontend-2026-12-02/standalone-festivals.js";
import { WAR_CARDS, freshBuild, warStats } from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";
import { createWarCombat, prepareCombat } from "../server/guild-war-combat.mjs";
import { createGuildWar } from "../server/guild-war.mjs";
import { createDuelMatch } from "../server/duel-match.mjs";
import { createPkArena } from "../server/pk-arena.mjs";
import { PK_PICKS } from "../ro-survivors-frontend-2026-12-02/extensions/pk-arena/protocol.js";
import { CARDS as PK_CARDS } from "../server/pk-arena-data.mjs";
import { pkKit } from "../server/pk-arena-kit.mjs";

const root = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);
const main = readFileSync(new URL("build/main-B5fPZH1M.js", root), "utf8");
const data = readFileSync(new URL("build/soul_linker-JI7_ZzFw.js", root), "utf8");
const manifest = JSON.parse(readFileSync(new URL("assets/manifest.json", root), "utf8"));
const IDS = Object.values(C.NEW_YEAR_CARDS);

// Records what each helper was given, so the card definitions can be read back.
function readCards(lang = 2) {
  const cards = {}, stat = name => value => ({ [name]: value });
  C.registerNewYearCards((id, monster, slot, bonuses) => { cards[id] = { monster, slot, bonuses }; }, {
    ...Object.fromEntries(["agi", "int", "luk", "armor", "flee", "damage", "maxHp", "meat"].map(name => [name, stat(name)])),
    extra: (key, text) => value => ({ [key]: value, text: text(value), apply: (stats, times) => { stats[key] = (stats[key] ?? 0) + value * times; } }),
    text: (...copies) => copies[lang],
  });
  return cards;
}
const plain = card => Object.assign({}, ...card.bonuses.map(({ text, apply, ...stats }) => stats));
const words = card => card.bonuses.map(bonus => bonus.text).filter(Boolean).join("\n");

function fakeGame(ext = {}) {
  const scheduled = [];
  return {
    time: 100, hp: 1000, hiddenUntil: 0, lost: [], burns: [], stats: { maxHp: 1000, atk: 200, matk: 300, ext }, player: { x: 0, y: 0, dead: false },
    schedule(t, fn) { scheduled.push(fn); }, run() { for (const fn of scheduled.splice(0)) fn(); },
    ignite(enemy, total, src, noChain, secs) { this.burns.push([total, src, noChain, secs]); enemy.burnUntil = this.time + secs; },
    hidePlayer(secs) { this.hiddenUntil = this.time + secs; },
    losePlayerHp(amount) { this.lost.push(amount); this.hp -= amount; },
  };
}
const enemy = (extra = {}) => ({ hp: 5000, dead: false, removed: false, hiddenUntil: 0, def: { radius: 20 }, ...extra });

test("eleven cards on the agreed slots, with the client's names and art", () => {
  const cards = readCards();
  assert.deepEqual(Object.fromEntries(Object.entries(cards).map(([id, card]) => [card.monster, [Number(id), card.slot, plain(card)]])), {
    karakasa: [4286, "armor", { armor: 1, newYearUmbrella: 1 }],
    increase_soil: [4231, "shield", { newYearBossGuard: .05 }],
    poison_toad: [4175, "accessory", { newYearMeleeDamage: .08 }],
    blazzer: [4215, "accessory", { newYearBurnChance: .05 }],
    antique_firelock: [4160, "shoes", { xmasRangedPhysicalDamage: .08 }],
    miyabi_ningyo: [4208, "shoes", { int: 3, newYearIceDamage: .06 }],
    shinobi: [4230, "accessory", { agi: 3, newYearCloakChance: .05 }],
    tengu: [4282, "accessory", { meat: .15, newYearMeatSpeed: .1 }],
    event_ricecake: [95103, "headgear", { luk: 3, maxHp: 30 }],
    kasa: [4431, "garment", { flee: .03, newYearBoltChance: .08 }],
    incantation_samurai: [4263, "weapon", { damage: .2, newYearCurse: .03 }],
  });
  // Every monster of the stage has a card. Amatsu Kaphas share the Kapha card.
  assert.deepEqual([...Object.keys(C.NEW_YEAR_CARDS), ...Object.keys(C.NEW_YEAR_SHARED_CARDS)].sort(), NEW_YEAR_MONSTERS.map(def => def.id).sort());
  assert.match(data, /\.map\(t=>\[t\.monster,t\.id\]\)\);\nObject\.assign\(Dr, NEW_YEAR_SHARED_CARDS\);/);
  const names = new Map(C.NEW_YEAR_CARD_NAMES.map(([en, ...rest]) => [en, rest]));
  assert.equal(names.size, IDS.length);
  for (const id of IDS) {
    const entry = manifest.cards[id];
    assert.ok(names.get(entry.name)?.every(Boolean), entry.name);
    assert.equal(entry.image, `cards/${id}.png`);
    assert.ok(existsSync(new URL("assets/" + entry.image, root)), entry.image);
    assert.ok(entry.description.includes("Compound on: " + { headgear: "Headgear", armor: "Armor", shield: "Shield", garment: "Garment", shoes: "Shoes", accessory: "Accessory", weapon: "Weapon" }[cards[id].slot]), id);
  }
  // All five languages describe the same cards, and falling to the drain is not advertised.
  for (let lang = 0; lang < 5; lang++) for (const [id, card] of Object.entries(readCards(lang))) {
    assert.ok(id === "95103" || words(card), id);
    assert.doesNotMatch(words(card), /undefined|NaN/);
  }
  assert.equal(words(cards[4263]), "每秒回復 HP 的效果無效。每 10 秒失去最大 HP 的 3%。");
  assert.equal(words(cards[4160]), "遠程物理傷害 +8%。鞋子精煉 +9 以上時再 +2%。");
});

test("boss cards come from the capsules at the festivals' odds, and two count once per character", () => {
  for (const [boss, ball] of Object.entries(NEW_YEAR.ballBosses)) assert.ok(NEW_YEAR.ballCards[ball].includes(C.NEW_YEAR_CARDS[boss]), boss);
  assert.equal(Object.values(NEW_YEAR.ballCards).flat().length, Object.keys(NEW_YEAR.ballBosses).length);
  assert.deepEqual(C.NEW_YEAR_BALL_CARD_RATES, { 6: .01, 7: .02, 8: .02 });
  assert.match(main, /localFestivalCardRates=Object\.assign\(\[\.01,\.02,\.02\],XMAS_BALL_CARD_RATES,NEW_YEAR_BALL_CARD_RATES\);/);
  const cards = [];
  addFestivalBalls({ items: [], fragments: [], names: [], cards, bosses: [] });
  assert.deepEqual([cards[6], cards[7], cards[8]], [[4208, 4230, 4282, 95103], [4431], [4263]]);
  assert.deepEqual([...C.NEW_YEAR_UNIQUE_CARDS], [4431, 4263]);
  assert.match(data, /for \(const id of NEW_YEAR_UNIQUE_CARDS\) Df\[id\]\.uniquePerCharacter = true;/);
});

test("the Firelock card adds 2% on shoes refined to +9", () => {
  const [bonus] = readCards()[4160].bonuses;
  const total = item => { const stats = {}; bonus.apply(stats, 1, item); return Math.round(stats.xmasRangedPhysicalDamage * 1e6) / 1e6; };
  assert.deepEqual([undefined, { refine: 0 }, { refine: 8 }, { refine: 9 }, { refine: 10 }].map(total), [.08, .08, .08, .1, .1]);
  assert.match(main, /E\.apply\(\$,1,v\)/);
});

test("melee and ice damage", () => {
  const game = fakeGame({ newYearMeleeDamage: .16, newYearIceDamage: .06 }), melee = id => id === "bash";
  const mult = (src, extra) => C.newYearCardDamage(game, { src, ...extra }, melee);
  assert.deepEqual(["bash", "atk_bow", "coldbolt", "frost_diver", "frost_nova", "storm_gust", "firebolt", undefined].map(src => mult(src)), [1.16, 1, 1.06, 1.06, 1.06, 1.06, 1, 1]);
  assert.equal(mult("storm_gust", { final: true }), 1);
  // Against players the melee bonus rests, like the Toy Soldier's. Better spells stay better.
  game.pvp = {};
  assert.deepEqual([mult("bash"), mult("storm_gust")], [1, 1.06]);
});

test("Increase Soil guards against minibosses and MVPs only", () => {
  const game = fakeGame({ newYearBossGuard: .05 });
  assert.deepEqual(["mini", "mvp", undefined].map(boss => C.newYearBossGuard(game, { def: { boss } })), [.05, .05, 0]);
  assert.equal(C.newYearBossGuard(game, undefined), 0);
  game.pvp = {};
  assert.equal(C.newYearBossGuard(game, { def: { boss: "mvp" } }), 0);
});

test("Blazer burns for three seconds and never restarts a burn", () => {
  const game = fakeGame({ newYearBurnChance: .05 }), target = enemy();
  const hit = roll => C.newYearCardOnHit(game, target, 10, { src: "bash" }, { tags: ["physical"], random: () => roll });
  hit(.05); assert.equal(game.burns.length, 0);
  hit(.049); hit(0);
  assert.deepEqual(game.burns, [[300 * .5 * 3, undefined, true, 3]]);
  game.time += 3; hit(0); assert.equal(game.burns.length, 2);
  game.time += 3; game.pvp = {}; hit(0); assert.equal(game.burns.length, 2);
});

test("Kasa casts Lv 5 Fire Bolt on a physical hit, once per hit", () => {
  const game = fakeGame({ newYearBoltChance: .08 }), target = enemy(), shots = [];
  const bolt = () => ({ fire: (g, aim) => shots.push(aim) });
  const hit = (tags, roll, extra = {}) => { C.newYearCardOnHit(game, target, 10, { src: "x", ...extra }, { tags, bolt, random: () => roll }); game.run(); };
  hit(["physical"], .08); hit(["magic"], 0); hit(["physical"], 0, { part: "splash" }); hit(["physical"], 0, { final: true }); hit(undefined, 0);
  assert.equal(shots.length, 0);
  hit(["physical", "melee"], .079); hit(["physical"], 0);
  assert.equal(shots.length, 2, "no cooldown");
  assert.deepEqual([shots[0].kind, shots[0].e, shots[0].only], ["enemy", target, true]);
  assert.deepEqual([C.KASA_BOLT.skill, C.KASA_BOLT.level], ["firebolt", 5]);
  C.newYearCardOnHit(game, target, 10, { src: "x" }, { tags: ["physical"], bolt, random: () => 0 });
  target.dead = true; game.run();
  assert.equal(shots.length, 2, "not on a target that died meanwhile");
});

test("Karakasa blocks one projectile every ten seconds", () => {
  const game = fakeGame({ newYearUmbrella: 2 });
  assert.deepEqual([C.newYearUmbrella(game), C.newYearUmbrella(game)], [true, false]);
  game.time += 9.9; assert.equal(C.newYearUmbrella(game), false);
  game.time += .1; assert.equal(C.newYearUmbrella(game), true);
  game.time += 60; game.pvp = {}; assert.equal(C.newYearUmbrella(game), false);
});

test("Shinobi vanishes for two seconds, at most every fifteen", () => {
  const game = fakeGame({ newYearCloakChance: .05 });
  assert.equal(C.newYearCloak(game, null, () => .05), false);
  assert.equal(C.newYearCloak(game, null, () => .049), true);
  assert.equal(game.hiddenUntil, 102);
  game.time += 14.9; assert.equal(C.newYearCloak(game, null, () => 0), false);
  game.time += .1; game.hp = 0; assert.equal(C.newYearCloak(game, null, () => 0), false, "not after falling");
  game.hp = 1; assert.equal(C.newYearCloak(game, null, () => 0), true);
});

test("Tengu runs for five seconds after picking up meat", () => {
  const game = fakeGame({ newYearMeatSpeed: .2 });
  assert.equal(C.newYearSpeed(game), 1);
  C.newYearMeat(game); assert.equal(C.newYearSpeed(game), 1.2);
  game.time += 5; assert.equal(C.newYearSpeed(game), 1);
});

test("the Samurai Specter takes 3% of max HP every ten seconds, also in the PvP race", () => {
  const game = fakeGame({ newYearCurse: .03 });
  const run = seconds => { for (let i = 0; i < seconds * 10; i++) { C.newYearCurseTick(game); game.time = Math.round((game.time + .1) * 10) / 10; } };
  run(10); assert.deepEqual(game.lost, []);
  run(20); assert.deepEqual(game.lost, [30, 30]);
  game.pvp = { team: 0 }; run(10); assert.equal(game.lost.length, 3);
  // The services take it in duels and guild wars.
  game.pvp = { duel: true }; run(20); game.pvp = null; game.guildWar = {}; run(20); assert.equal(game.lost.length, 3);
  assert.match(main, /if\(k>0&&!n&&!newYearCursed\(this\)&&this\.trickleHeal\(k\*e\)/);
});

test("saved runs keep the time left of every effect", () => {
  const game = fakeGame();
  Object.assign(game, { newYearUmbrellaAt: 104, newYearCloakAt: 112, newYearMeatUntil: 99, newYearCurseAt: 103 });
  const saved = JSON.parse(JSON.stringify(C.captureNewYearCardState(game)));
  assert.deepEqual(saved, { newYearCardState: { newYearUmbrellaAt: 4, newYearCloakAt: 12, newYearCurseAt: 3 } });
  const next = { time: 50 };
  C.restoreNewYearCardState(next, { ...saved.newYearCardState, newYearCloakAt: 1e9, other: 5 });
  assert.deepEqual(next, { time: 50, newYearUmbrellaAt: 54, newYearCloakAt: 65, newYearCurseAt: 53 });
  C.restoreNewYearCardState(next, undefined);
  assert.deepEqual(C.captureNewYearCardState({ time: 5 }), {});
});

const soldier = cards => ({ ...freshBuild("swordsman"), cards });
function fighter(cards) {
  const build = soldier(cards), stats = warStats("swordsman", build);
  const p = { id: 1, guild: 1, look: { job: "swordsman" }, build, skills: [], stats, mhp: stats.mhp, hp: stats.mhp / 2, picks: [], rollSeed: 0, ready: true, life: 1, x: 0, y: 0, fields: {} };
  prepareCombat(p, 0, true);
  return p;
}

test("in the shared player combat the samurai stops per-second recovery and keeps draining", () => {
  const drained = [], combatFor = p => createWarCombat({ players: new Map([[1, p]]), targets: () => [], level: () => 1, random: () => .9, record() {}, strike() {},
    drain: (who, amount, at) => { drained.push([amount, at]); who.hp -= amount; } });
  const free = fighter([]), cursed = fighter([4263]), before = cursed.hp;
  combatFor(free).sustain(free, 4000);
  assert.ok(free.hp > before, "regular recovery");
  const combat = combatFor(cursed);
  cursed.effects.regen = { until: 60000, from: 0, regen: 5 };
  combat.sustain(cursed, 4000);
  assert.equal(cursed.hp, before);
  for (let at = 4100; at <= 20000; at += 100) combat.sustain(cursed, at);
  assert.deepEqual(drained.map(([, at]) => at), [10000, 20000]);
  for (const [amount] of drained) assert.ok(Math.abs(amount - cursed.mhp * .03) < 1e-9);
  // A new life starts a new ten seconds.
  cursed.life++; cursed.regenAt = 26000; combat.sustain(cursed, 26100); assert.equal(drained.length, 2);
});

test("falling to the drain in a guild war gives nobody the kill", t => {
  let at = 0, players;
  const arena = createGuildWar({ now: () => at, random: () => .5, combatFactory(context) { players = context.players; return createWarCombat(context); } });
  t.after(() => arena.close());
  const joined = arena.join({ guild: "a", seat: "a", name: "a", emblem: 1 }, { name: "test", look: { job: "swordsman", gender: "f" } }, soldier([4263]), arena.start);
  assert.ok(joined.id, joined.error);
  let seq = 0;
  const send = () => arena.control(joined.id, { t: "native", life: joined.spawn[6], seq: ++seq });
  send();
  const p = players.get(joined.id);
  p.revive = 0; p.hp = p.mhp * .02;
  at = 9900; send(); assert.ok(p.hp > 0);
  at = 10100; send();
  assert.equal(p.hp, 0);
  assert.equal(p.deaths, 1);
  assert.ok(p.respawn > at);
  assert.ok(!arena.tick().events.some(event => event.kind === "kill"));
});

test("a duel's service takes the samurai's HP, and it can decide the duel", () => {
  let time = 1e6;
  const members = new Map([1, 2].map((mid, team) => [mid, { mid, team, running: true, preparing: false, online: true }]));
  const match = createDuelMatch({ members, phase: "running" }, { now: () => time, send() {}, broadcast() {}, live: m => m?.online });
  const build = (mid, cards = {}) => match.handle(members.get(mid), { t: "duelBuild", skills: 20, chests: 20, ready: true, mhp: 1000, stats: { def: 0, mdef: 0, armor: 0, reduction: 0, ...cards } });
  build(1, { newYearCurse: .03 }); build(2);
  const hp = () => match.view().players.map(p => Math.round(p.hp)), pass = ms => { time += ms; match.tick(); };
  pass(3000); pass(9900); assert.deepEqual(hp(), [1000, 1000]);
  pass(100); assert.deepEqual(hp(), [970, 1000]);
  pass(20000); assert.deepEqual(hp(), [910, 1000]);
  match.handle(members.get(2), { t: "duelBuild", newYearCurse: 9 });
  while (hp()[0] > 30) { match.handle(members.get(2), { t: "duelHit", seq: time, damage: 100, control: 0, slow: 0 }); time += 1; }
  assert.equal(match.view().result, null);
  pass(10000);
  assert.deepEqual([match.view().result.winner, match.view().result.reason], [1, "elimination"]);
});

test("the PK arena accepts the card, and a fall during a fight counts for the last attacker", () => {
  assert.ok(PK_CARDS[4263].unique && PK_CARDS[4431].unique);
  for (const id of IDS) assert.ok(WAR_CARDS[id] && [PK_CARDS[id].score].flat().every(Number.isFinite), id);
  const clock = { at: (24 + 21 - 8) * 36e5 }, arena = createPkArena({ now: () => clock.at, random: () => .5 });
  const look = { job: "knight", gender: "m", hair: 1, hairColor: 0, cloth: 0, equip: { weapon: 1101 } };
  const enter = (name, cards) => {
    const kit = pkKit(look, { level: 80, stats: { str: 60, agi: 30, vit: 50, int: 1, dex: 40, luk: 1 }, talents: {}, spec: null, awakened: false, pet: null,
      gear: [["weapon", 1105, 3, 3, 5, [["str", 3], ["crit", .03]], cards, []]] });
    assert.equal(kit.error, undefined);
    const out = [], { player } = arena.join({ token: name.repeat(30), address: null, code: null, ticket: null, kit, profile: { name, look }, send: text => out.push(JSON.parse(text)), close() {} });
    const { pool, max } = out.find(m => m.t === "welcome").kit;
    arena.handle(player, { t: "enter", skills: pool.slice(0, max), picks: Array(PK_PICKS).fill(0) });
    return { p: player, out };
  };
  const a = enter("a", [4263]), b = enter("b", []);
  if (!a.p.ready) return assert.fail("the arena did not let the card in");
  const run = ms => { for (const end = clock.at + ms; clock.at < end;) { clock.at += 100; arena.tick(); } };
  a.p.protect = 0; a.p.revive = 0;
  a.p.hp = a.p.mhp * .02; a.p.lastHitBy = b.p; a.p.lastHitAt = clock.at + 9000;
  run(10200);
  assert.equal(a.p.deaths, 1);
  assert.equal(b.p.kills, 1);
  // Outside a fight nobody earns it.
  run(20000);
  Object.assign(a.p, { hp: a.p.mhp * .02, revive: 0, protect: 0, lastHitBy: null });
  run(10200);
  assert.deepEqual([a.p.deaths, b.p.kills], [2, 1]);
});
