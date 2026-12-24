// Seasonal stages defined as MODs. A festival is one object (see extensions/new-year/index.js and
// docs/extensions.md) with its stage, gacha, NPC, boss moves, sky and timed cues; this module
// connects the list to the engine, so the next festival needs no engine change.
// The Lantern and Snow Festivals predate it and keep their own code.
import { NEW_YEAR } from "./extensions/new-year/index.js";

export const FESTIVALS = Object.freeze([NEW_YEAR]);

const byStage = new Map(FESTIVALS.map(festival => [festival.stage, festival]));
const byBall = new Map(FESTIVALS.flatMap(festival => festival.balls.map(ball => [ball.index, festival])));
export const festivalOfStage = stage => byStage.get(stage) ?? null;
export const festivalOfBall = ball => byBall.get(ball) ?? null;
export const festivalBallIds = festival => festival.balls.map(ball => ball.index);

const merged = key => Object.freeze(Object.assign({}, ...FESTIVALS.map(festival => festival[key])));
export const FESTIVAL_TRAITS = merged("traits");
export const FESTIVAL_SCRIPTS = Object.freeze(Object.fromEntries(FESTIVALS.map(festival => [festival.stage, festival.script])));
export const FESTIVAL_MAP_NAMES = Object.freeze(Object.fromEntries(FESTIVALS.map(festival => [festival.map, festival.mapName])));
// The Ms008 arena keeps its own boss list.
export const FESTIVAL_BOSS_IDS = Object.freeze(FESTIVALS.flatMap(({ script }) => [...script.bosses.map(boss => boss.id), ...(script.rare ? [script.rare.id] : [])]));
export const FESTIVAL_COSMETICS = Object.freeze(FESTIVALS.flatMap(festival => festival.cosmetics));
export const FESTIVAL_SHEETS = Object.freeze(FESTIVALS.map(festival => festival.npc.sprite));

export function registerFestivalItemNames(dictionaries) {
  for (const { itemNames } of FESTIVALS) for (const [name, byLang] of Object.entries(itemNames)) {
    for (const [lang, text] of Object.entries(byLang)) {
      if (dictionaries[lang] && !Object.hasOwn(dictionaries[lang], name)) dictionaries[lang][name] = text;
    }
  }
}

// ── Gacha ──────────────────────────────────────────────────────────────────
// The engine's gacha tables are indexed by ball.
export function addFestivalBalls({ items, fragments, names, cards, bosses }) {
  for (const festival of FESTIVALS) {
    for (const ball of festival.balls) {
      items[ball.index] = ball.item;
      fragments[ball.index] = ball.fragment;
      names[ball.index] = ball.name;
      cards[ball.index] = [...(festival.ballCards?.[ball.index] ?? [])];
    }
    Object.assign(bosses, festival.ballBosses);
  }
}
export function addFestivalGlows(glows) {
  for (const { balls } of FESTIVALS) for (const ball of balls) glows[ball.index] = ball.glow;
}

// The panel's actions for one festival, over the account's own materials. The charm (the Lantern
// Festival's incense) is crafted from one kind of fragment, and one is used when a run starts.
// A festival without a rare boss has no charm; its panel sets noIncense.
// kit: { stash(), save(stash), info(materials), roll, fragments, text }.
export function festivalControls(festival, kit) {
  const { charm } = festival, balls = festivalBallIds(festival);
  let lit = false;
  const info = materials => ({ ...kit.info(materials), incense: charm ? materials[charm.item] ?? 0 : 0 });
  return Object.freeze({
    info: async () => info(kit.stash().materials),
    roll: kit.roll,
    craft(ball, count) {
      const stash = kit.stash(), materials = { ...stash.materials }, fragment = kit.fragments[ball];
      const cost = (charm?.costs[ball] ?? 0) * count;
      if (!balls.includes(ball) || !Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(cost) || cost < 1 ||
          (materials[fragment] ?? 0) < cost) throw new Error(kit.text("Ya no tienes lo necesario para hacerlo."));
      materials[fragment] -= cost;
      materials[charm.item] = (materials[charm.item] ?? 0) + count;
      kit.save({ ...stash, materials });
      return info(materials);
    },
    lit: () => lit,
    light: enabled => { lit = !!enabled; },
    // Uses one charm if it is on. A charm that ran out turns itself off.
    use() {
      const stash = kit.stash(), left = charm ? stash.materials[charm.item] ?? 0 : 0;
      if (!lit || !(left > 0)) { lit = false; return false; }
      kit.save({ ...stash, materials: { ...stash.materials, [charm.item]: left - 1 } });
      return true;
    },
  });
}

// ── Companions ─────────────────────────────────────────────────────────────
// register(id, egg, accessory, bonuses, evolvesFrom, extra) is the engine's pet table, and `stats`
// its bonus constructors by stat name. The same monster in another stage never drops the egg.
export function registerFestivalPets(register, stats) {
  for (const { stage, pets = [] } of FESTIVALS) for (const { id, egg, bonuses, ...extra } of pets) {
    register(id, egg, undefined, bonuses.map(([stat, amount]) => stats[stat](amount)), undefined, {
      ...extra, festivalStage: stage,
      canDrop: (game, enemy) => game.localStageLoot && game.stageId === stage && enemy.def.id === id && !!enemy.def.boss,
    });
  }
}

// ── Battle ─────────────────────────────────────────────────────────────────
// kit: the engine's boss move library under readable names (docs/extensions.md).
export function addFestivalMoves(kit, moves, phases) {
  for (const festival of FESTIVALS) {
    const own = festival.moves(kit);
    Object.assign(moves, own.moves);
    Object.assign(phases, own.phases);
  }
}

// kit: { graphics(), play(sound, volume, limit), weatherFx() }. Only the festival's own map changes.
export function applyFestivalSky(atmosphere, mapName, kit) {
  if (atmosphere) FESTIVALS.find(festival => festival.map === mapName)?.sky?.(atmosphere, kit);
  return atmosphere;
}

// Runs every step: tells the sky the battle's time and runs the cues that were just crossed.
// A resumed battle starts from its saved time and does not repeat the earlier ones.
const clocks = new WeakMap();
export function festivalStep(game, { play, text }) {
  const festival = byStage.get(game.stageId);
  if (!festival) return;
  const now = game.time, before = clocks.get(game) ?? now;
  clocks.set(game, now);
  game.atmosphere?.battleClock?.(now);
  for (const cue of festival.cues ?? []) {
    if (before < cue.at && now >= cue.at) cue.run({ game, play, text, announce: message => game.events.onAnnounce(message) });
  }
}

// The rare boss's arrival: a rising circle on the ground, bursts around it and a final blast.
// kit: { container(), impact(game, fx, x, y, radius, quiet), play, text }. False for other stages.
export function festivalRitual(game, x, y, secs, kit) {
  const ritual = byStage.get(game.stageId)?.ritual;
  if (!ritual) return false;
  const radius = 230, circle = game.zoneDecal("circle");
  circle.setTint(...ritual.tint);
  Object.assign(circle, { x, y, w: 2 * radius, h: 2 * radius, progress: 1, alpha: 0 });
  let elapsed = 0;
  game.addFx({ view: kit.container(), update(ms) {
    elapsed += ms;
    const done = Math.min(1, elapsed / (secs * 1000));
    circle.alpha = .15 + .55 * done;
    circle.w = circle.h = 2 * radius * (.4 + .6 * done);
    if (done < 1) return false;
    circle.dispose();
    return true;
  } });
  for (let i = 0; i < 8; i++) {
    const angle = i / 8 * Math.PI * 2;
    game.schedule(secs * (.1 + .1 * i), () => kit.impact(game, ritual.fx, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, 46, true));
  }
  for (const at of [.15, .5, .85]) game.schedule(secs * at, () => { game.shake(.4, 3 + at * 4); kit.play("bell_ding", .5, 2); });
  game.schedule(secs - .05, () => {
    kit.impact(game, ritual.fx, x, y, radius * 1.2);
    kit.impact(game, ritual.burst, x, y, radius, true);
    game.shake(.6, 9);
    game.events.onAnnounce(kit.text(ritual.done));
  });
  game.events.onAnnounce(kit.text(ritual.start));
  return true;
}
