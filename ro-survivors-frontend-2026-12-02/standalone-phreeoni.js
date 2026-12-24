// Sograt Desert (moc_fild17) and Phreeoni, shared and dungeon hunts.
// Design: docs/phreeoni-boss-design.md. The rules of the hunt itself (shared HP,
// points, burrows, prizes) are in standalone-world-boss.js.

import { BOSSES, PHREEONI, SOGRAT_BOSS_AT, WORLD_BOSS_PHASES, WORLD_BOSS_RUN_SECS } from "./standalone-world-boss-protocol.js";
import { ANT_NEST_SCRIPT } from "./standalone-ant-hell.js";

export const SOGRAT_STAGE = BOSSES.phreeoni.stage;

// Residents of moc_fild17. Strength comes from the stage's scaling, which is the
// ant nest's, so a hunt is as hard as it was with the queen.
export const SOGRAT_MONSTERS = Object.freeze([
  { id: "hode", name: "Hode", level: 46, hp: 5200, speed: 95, damage: 43, exp: 25, radius: 16 },
  { id: "scorpion", name: "Scorpion", level: 44, hp: 4600, speed: 110, damage: 42, exp: 24, radius: 15 },
  { id: "frilldora", name: "Frilldora", level: 47, hp: 6600, speed: 85, damage: 46, exp: 28, radius: 17 },
  { id: "magnolia", name: "Magnolia", level: 45, hp: 5000, speed: 90, damage: 44, exp: 26, radius: 15 },
  // The same HP as the ant queen: one bar is always 1000 points, so another
  // amount would change how fast points are earned. He hits harder but walks slower.
  { id: "phreeoni", name: "Phreeoni", level: 50, hp: 26e5, speed: 90, damage: 130, exp: 3400, radius: 78, scale: 2, boss: "mvp" },
].map(Object.freeze));

// The companion of those who fought him to the end. Only a hunt's settlement gives it.
export const PHREEONI_PET = Object.freeze({
  scale: .55,
  extraGap: 32,
  canDrop: () => false,
  hint: text => text(
    "Desierto de Sograt · Premio de participación en la caza",
    "Sograt Desert · Hunt participation reward",
    "蘇克拉特沙漠 · 皮里恩討伐參與獎",
    "Deserto de Sograt · Prêmio de participação",
    "ソグラト砂漠 · フリオニ討伐参加報酬"),
  lines: text => ({
    start: [text("¡Vamos! Ya tengo hambre.", "Let's go! I'm hungry already.", "出發！我已經餓了。", "Vamos! Já estou com fome.", "出発だ！もう腹ぺこだぞ。")],
    hurt: [text("¡Oye, a ese me lo como yo!", "Hey, I'm eating that one!", "敢打你？我把牠吞了！", "Ei, esse aí eu como!", "そいつはオレが食ってやる！")],
    streak: [text("¡Esto es un banquete!", "What a feast!", "吃到飽啦！", "Que banquete!", "食べ放題だ！")],
    death: [text("Con el estómago vacío no se gana.", "Nobody wins on an empty stomach.", "空著肚子果然打不贏。", "Ninguém vence de barriga vazia.", "腹が減っては勝てないな。")],
  }),
});

export const SOGRAT_TRAITS = Object.freeze({
  hode: ["brute", "earth", "medium"], scorpion: ["insect", "fire", "small"], frilldora: ["brute", "fire", "medium"],
  magnolia: ["demon", "water", "small"], phreeoni: ["brute", "neutral", "large"],
});

export const SOGRAT_MOB_LEVELS = Object.freeze({ hode: 46, scorpion: 44, frilldora: 47, magnolia: 45 });

// Hode twice: the most common one, and the one the swallow eats.
export const SOGRAT_WAVES = Object.freeze([
  { from: 0, to: 1e9, pool: Object.freeze(["hode", "hode", "scorpion", "scorpion", "frilldora", "magnolia"]), perSecond: 2.5, maxAlive: 60 },
].map(Object.freeze));

// Start 12 cells west of the fixed spawn, even on a late join after the boss has moved.
const HERO_AT = Object.freeze([SOGRAT_BOSS_AT[0] - 12, SOGRAT_BOSS_AT[1]]);
export const SOGRAT_SCRIPT = {
  ...ANT_NEST_SCRIPT,
  map: "moc_fild17", bgm: SOGRAT_STAGE, start: [...HERO_AT], waves: SOGRAT_WAVES, mobLevels: SOGRAT_MOB_LEVELS,
  bosses: [{ t: 0, id: "phreeoni" }], bossHp: { phreeoni: ANT_NEST_SCRIPT.bossHp.maya * BOSSES.phreeoni.bar },
};
export const SOGRAT_WORLD_LAYOUT = Object.freeze({
  runLength: WORLD_BOSS_RUN_SECS,
  start: HERO_AT, mvpAt: SOGRAT_BOSS_AT, bosses: Object.freeze([{ t: 0, id: "phreeoni" }]),
  waves: SOGRAT_WAVES, mobHp: .35, fullStart: true, keepWaves: true, eliteEvery: 15, worldRun: true,
});

export { PHREEONI };

export function phreeoniPhase(boss) {
  if (boss.huntPhase) return boss.huntPhase;
  const share = boss.worldShare ?? boss.hp / boss.maxHp;
  return share <= WORLD_BOSS_PHASES.enraged ? 3 : share <= WORLD_BOSS_PHASES.eggs ? 2 : 1;
}

// The two waves of the quake: the corners and centre of a 3 × 3 board, then the rest.
export function quakeBoard(x, y, gap = PHREEONI.quake.gap) {
  const waves = [[], []];
  for (let row = -1; row <= 1; row++) for (let col = -1; col <= 1; col++)
    waves[Math.abs(row + col) % 2].push({ x: x + col * gap, y: y + row * gap });
  return waves;
}

const angleBetween = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

const swallowFan = ({ x, y, def }, angle, reach) => {
  const { half } = PHREEONI.swallow;
  // A world hunt can enlarge the body. Keep its full radius inside the warning.
  const back = Math.max(PHREEONI.swallow.back, (def?.radius ?? 0) / Math.sin(half));
  return { kind: "cone", x: x - Math.cos(angle) * back, y: y - Math.sin(angle) * back, ang: angle, r: reach + back, half };
};

// The swallow's open mouth takes more damage from inside the fan only.
export function phreeoniMouth(game, boss) {
  const swallow = boss.swallow;
  if (!swallow || swallow.done) return 1;
  const { x, y, half } = swallowFan(boss, swallow.angle, 0);
  const angle = Math.atan2(game.player.y - y, game.player.x - x);
  return angleBetween(angle, swallow.angle) <= half ? PHREEONI.swallow.mouth : 1;
}

// Skills are functions of (game, boss, cast) that return how long he is busy. They
// run on every copy of a party's fight; the host alone chooses them, and settles the
// meal by casting a follow-up skill, which reaches the others in the same order. `native` is what they need from the game: see main's phreeoniNative.
export function createPhreeoniSkills(native) {
  const { skill, warn, hit, zone, inside, fx, dust, sink, lane, streak, turn, slow, petrify, swirl, playerSpeed, sound } = native;
  const isHost = game => !game.coop?.replica;
  const gone = boss => boss.dead || boss.removed;
  const until = (boss, key, time) => { boss[key] = Math.max(boss[key] ?? 0, time); };
  const steady = (game, boss) => game.time >= (boss.tongueUntil ?? 0);
  const canSwallow = (game, boss) => phreeoniPhase(boss) >= 2 && steady(game, boss);
  // The second phase opens with a swallow, as soon as it is allowed.
  const able = (game, boss) => !(boss.hungry && canSwallow(game, boss));
  const play = (boss, action) => {
    // Hold the pose: the enemy loop would return to walking after an attack.
    boss.stateTime = 0;
    if (boss.sprite.actionName !== action) { boss.sprite.play(action, true, true); boss.sprite.speed = 1; }
  };
  const follow = (game, boss, name) => {
    const brain = game.bossBrains.get(boss), index = brain?.skills.findIndex(item => item.name === name && item.followUp) ?? -1;
    return index < 0 ? null : target => brain.cast(game, index, target ?? { mid: 0, pos: () => ({ x: boss.x, y: boss.y }) });
  };

  // Read once at cast time. A change during a warning must not change its hit.
  const ruleFor = (base, cast) => cast.move ? { ...base, ...cast.move } : base;
  function tongue(game, boss, cast) {
    const { reach, width, warning, damage, slowSecs, perHode } = ruleFor(PHREEONI.tongue, cast);
    const { x, y } = cast.aim(), angle = Math.atan2(y - boss.y, x - boss.x);
    const line = lane(game, boss, angle, reach, width), power = damage * (1 + perHode * (boss.eaten ?? 0));
    boss.eaten = 0;
    turn(boss, x, y);
    // The host cannot see who was slowed in a party, so it assumes someone was.
    if (game.coop) until(boss, "tongueUntil", game.time + warning + PHREEONI.guard);
    warn(game, boss, line, warning * 1000, () => {
      hit(game, boss, power);
      slow(game, slowSecs);
      until(boss, "tongueUntil", game.time + PHREEONI.guard);
    }, () => { boss.setState("attack"); streak(game, line); sound("lick"); });
    return warning + .3;
  }

  function quake(game, boss, cast) {
    const { radius, warning, second, damage } = ruleFor(PHREEONI.quake, cast), { x, y } = cast.aim();
    turn(boss, x, y);
    boss.setState("attack");
    quakeBoard(x, y).forEach((wave, index) => game.schedule(index * second, () => {
      if (gone(boss)) return;
      wave.forEach((spot, at) => warn(game, boss, { kind: "circle", ...spot, r: radius }, warning * 1000,
        () => hit(game, boss, damage), () => dust(game, spot.x, spot.y, radius, at > 0)));
    }));
    return .9;
  }

  function burrow(game, boss, cast) {
    const { bursts, warning, dive, open, sink: down, rest } = PHREEONI.burrow;
    const powers = cast.move;
    const under = () => { boss.hiddenUntil = game.time + 60; };
    const hide = secs => { under(); sink(game, boss, secs * 1000); };
    const step = warning + open + down;
    hide(dive);
    sound("dig");
    let stopped = false;
    bursts.forEach(({ radius, damage }, index) => game.schedule(dive + index * step, () => {
      if (stopped || gone(boss)) return;
      const { x, y } = cast.aim();
      warn(game, boss, { kind: "circle", x, y, r: radius }, warning * 1000, () => hit(game, boss, powers ? (index === bursts.length - 1 ? powers.last : powers.damage) : damage), () => {
        if (gone(boss)) return;
        boss.x = x; boss.y = y;
        boss.view.alpha = 1; boss.sprite.y = 0;
        // Out of the sand he can be hit, for a moment or, after the last burst, for good.
        boss.hiddenUntil = 0;
        boss.setState("attack");
        dust(game, x, y, radius, false);
        if (index === bursts.length - 1) return;
        game.schedule(open, () => {
          // His bar ran out while he was up: the hunt has already sent him under.
          if (gone(boss) || boss.hiddenUntil > game.time) { stopped = true; return; }
          hide(down);
        });
      });
    }));
    return dive + bursts.length * step - open - down + rest;
  }

  function stone(game, boss, cast) {
    const { radius, warning, secs } = ruleFor(PHREEONI.stone, cast), { x, y } = cast.aim();
    turn(boss, x, y);
    boss.setState("attack");
    warn(game, boss, { kind: "circle", x, y, r: radius }, warning * 1000, () => petrify(game, secs), () => dust(game, x, y, radius, true));
    return .9;
  }

  function swallow(game, boss, cast) {
    const rule = ruleFor(PHREEONI.swallow, cast), aim = cast.aim();
    const angle = Math.atan2(aim.y - boss.y, aim.x - boss.x), { x, y } = boss;
    const wind = swallowFan(boss, angle, rule.reach), bite = swallowFan(boss, angle, rule.bite);
    // Only the red area bites. The sandy one shows how far he draws people in.
    const draught = zone(game, wind), red = zone(game, bite), state = { angle, done: false };
    draught.setTint(.42, .27, .12);
    draught.alpha = red.alpha = 0;
    boss.hungry = false;
    boss.swallow = state;
    const begun = game.time, brink = begun + rule.secs;
    let grain = 0;
    boss.setState("attack");
    const finish = () => {
      state.done = true;
      if (boss.swallow === state) boss.swallow = null;
      draught.dispose(); red.dispose();
      if (!gone(boss)) boss.setState("move");
      return true;
    };
    game.addFx({ view: fx(), update(ms) {
      // Dead, or under the sand with an empty bar. Nothing else stops him.
      if (gone(boss) || boss.hiddenUntil > game.time) return finish();
      const now = game.time - begun, { player } = game;
      play(boss, "inhale");
      boss.face(Math.cos(angle), Math.sin(angle));
      // Entering the last phase in the middle would otherwise set him walking.
      if (now < rule.secs) boss.busyUntil = Math.max(boss.busyUntil, brink);
      const rise = Math.min(1, now / .25);
      draught.alpha = .45 * rise;
      red.progress = Math.min(1, now / rule.secs);
      red.alpha = now > rule.secs - rule.blink && Math.floor(now * 8) % 2 ? .35 : rise;
      if ((grain -= ms) <= 0) { grain = 110; swirl(game, { ...wind, x, y, r: rule.reach }); }
      if (now >= rule.secs) {
        if (inside(bite, player.x, player.y) && !player.dead) { hit(game, boss, rule.damage); shove(game, boss, angle); }
        boss.setState("attack");
        dust(game, x + Math.cos(angle) * rule.bite * .6, y + Math.sin(angle) * rule.bite * .6, rule.bite * .5, false);
        if (isHost(game)) eat(game, boss);
        return finish();
      }
      if (inside(wind, player.x, player.y) && !player.dead) drag(game, player, boss, playerSpeed(game) * rule.pull * ms / 1000);
      if (isHost(game)) for (const enemy of game.enemies)
        if (enemy.def.id === "hode" && !gone(enemy) && inside(wind, enemy.x, enemy.y)) drag(game, enemy, boss, rule.hodePull * ms / 1000);
      return false;
    } });
    return rule.secs + .4;
  }
  function drag(game, unit, boss, step) {
    const dx = boss.x - unit.x, dy = boss.y - unit.y, distance = Math.hypot(dx, dy);
    if (distance < 40) return;
    const x = unit.x + dx / distance * step, y = unit.y + dy / distance * step;
    [unit.x, unit.y] = game.walk ? game.walk.resolve(unit.x, unit.y, x, y) : [x, y];
  }
  function shove(game, boss, angle) {
    const { player } = game, away = Math.hypot(player.x - boss.x, player.y - boss.y) < 20
      ? angle : Math.atan2(player.y - boss.y, player.x - boss.x);
    let left = PHREEONI.swallow.push;
    game.addFx({ view: fx(), update(ms) {
      if (player.dead) return true;
      const step = Math.min(left, ms * .9), x = player.x + Math.cos(away) * step, y = player.y + Math.sin(away) * step;
      left -= step;
      [player.x, player.y] = game.walk ? game.walk.resolve(player.x, player.y, x, y) : [x, y];
      return left <= 0;
    } });
  }
  function eat(game, boss) {
    // Any Hode at his lips: they jostle each other out of the red area.
    const caught = game.enemies.filter(enemy => enemy.def.id === "hode" && !gone(enemy)
      && Math.hypot(enemy.x - boss.x, enemy.y - boss.y) <= PHREEONI.swallow.bite);
    // Eaten, not killed: no experience and no drops.
    for (const enemy of caught) enemy.setState("dead");
    const count = Math.min(PHREEONI.tongue.maxHodes, caught.length);
    if (game.wbRun?.arena) boss.eaten = count;
    else if (count) follow(game, boss, MEALS[count - 1])?.(game.bossTarget(boss));
  }

  function whirl(game, boss, cast = {}) {
    const { warning, secs, radius, tick, damage, dizzy } = ruleFor(PHREEONI.whirl, cast);
    const area = { kind: "circle", x: boss.x, y: boss.y, r: radius }, ground = zone(game, area), begun = game.time;
    ground.alpha = 0;
    // Only his brain is locked: the enemy loop goes on walking him to a hero.
    boss.castLockUntil = begun + warning + secs + dizzy;
    boss.setState("attack");
    let ticks = 0, moving = false;
    const finish = calm => {
      ground.dispose();
      if (gone(boss)) return true;
      boss.castLockUntil = calm ? game.time + dizzy : 0;
      boss.setState("move");
      if (calm) boss.stunUntil = Math.max(boss.stunUntil, game.time + dizzy);
      return true;
    };
    game.addFx({ view: fx(), update() {
      if (gone(boss) || boss.hiddenUntil > game.time) return finish(false);
      const now = game.time - begun - warning, { player } = game;
      ground.x = area.x = boss.x; ground.y = area.y = boss.y;
      if (now < 0) { ground.progress = 1 + now / warning; ground.alpha = Math.min(1, (now + warning) * 5); play(boss, "inhale"); return false; }
      if (now >= secs) return finish(true);
      if (!moving) { moving = true; boss.setState("move"); sound("whirl"); }
      ground.progress = 1; ground.alpha = .8;
      play(boss, "whirl");
      while (ticks * tick <= now) {
        if (ticks++ % 3 === 0) sound("whirl");
        if (!player.dead && inside(area, player.x, player.y)) hit(game, boss, damage);
      }
      return false;
    } });
    return warning;
  }

  const make = (name, rule, range, run, can) => Object.assign(skill(name, rule.cooldown, range, run), { can });
  const followUp = (name, run) => Object.assign(skill(name, 0, 0, run), { can: () => false, followUp: true });
  const { whirl: spin } = PHREEONI;
  const skills = [
    make("Lengüetazo", PHREEONI.tongue, PHREEONI.tongue.reach + 10, tongue, able),
    make("Impulso celestial", PHREEONI.quake, 650, quake, able),
    make("Asalto de arena", PHREEONI.burrow, 650, native.solo(burrow), able),
    make("Mirada pétrea", PHREEONI.stone, 650, stone, able),
    make("Gran bocado", PHREEONI.swallow, PHREEONI.swallow.reach, swallow, canSwallow),
    // Its recharge counts from the end of the dizziness.
    make("Torbellino de lengua", { cooldown: spin.cooldown + spin.warning + spin.secs + spin.dizzy }, 700, whirl,
      (game, boss) => able(game, boss) && phreeoniPhase(boss) >= 3 && steady(game, boss)),
    ...MEALS.map((name, index) => followUp(name, (game, boss) => { boss.eaten = index + 1; return .5; })),
  ];
  const phases = [
    { at: WORLD_BOSS_PHASES.eggs, name: "Hambre", run(game, boss) {
      boss.hungry = true;
      boss.setState("attack");
      game.shake(.3, 5);
      return .8;
    } },
    { at: WORLD_BOSS_PHASES.enraged, name: "Gula", haste: PHREEONI.fury.haste, run(game, boss) {
      const { damage, speed, tint } = PHREEONI.fury;
      boss.def = Object.freeze({ ...boss.def, tint });
      boss.damage = Math.round(boss.damage * damage);
      boss.speedMult *= speed;
      boss.setState("attack");
      game.shake(.3, 6);
      dust(game, boss.x, boss.y, boss.def.radius * 2.5, false);
      return 1.2;
    } },
  ];
  return { skills, phases };
}

const MEALS = Object.freeze(["Hode ×1", "Hode ×2", "Hode ×3"]);

// The game's keys are its Spanish source strings. The Chinese names of the four
// field monsters are ours: the Taiwanese client's could not be checked.
export const SOGRAT_TEXT = Object.freeze({
  "zh-TW": Object.freeze({
    "Desierto de Sograt": "蘇克拉特沙漠",
    Phreeoni: "皮里恩", Hode: "霍德", Scorpion: "蠍子", Frilldora: "傘蜥", Magnolia: "瑪格諾利亞",
    "Lengüetazo": "巨舌鞭打", "Impulso celestial": "崩裂術", "Asalto de arena": "鑽沙突襲", "Mirada pétrea": "石化", "¡Petrificado! ({secs} s)": "石化（{secs} 秒）",
    "Gran bocado": "大口吞食", "Torbellino de lengua": "巨舌旋風",
    "Hode ×1": "吞下霍德 ×1", "Hode ×2": "吞下霍德 ×2", "Hode ×3": "吞下霍德 ×3", Hambre: "飢餓", Gula: "暴食",
  }),
  en: Object.freeze({
    "Desierto de Sograt": "Sograt Desert",
    "Lengüetazo": "Tongue Lash", "Impulso celestial": "Heaven's Drive", "Asalto de arena": "Sand Assault", "Mirada pétrea": "Petrify", "¡Petrificado! ({secs} s)": "Petrified ({secs}s)",
    "Gran bocado": "Big Swallow", "Torbellino de lengua": "Tongue Whirlwind",
    "Hode ×1": "Ate Hode ×1", "Hode ×2": "Ate Hode ×2", "Hode ×3": "Ate Hode ×3", Hambre: "Hunger", Gula: "Gluttony",
  }),
  "pt-BR": Object.freeze({
    "Desierto de Sograt": "Deserto de Sograt",
    "Lengüetazo": "Linguada", "Impulso celestial": "Fúria da Terra", "Asalto de arena": "Ataque da Areia", "Mirada pétrea": "Petrificar", "¡Petrificado! ({secs} s)": "Petrificado ({secs} s)",
    "Gran bocado": "Grande Bocada", "Torbellino de lengua": "Redemoinho de Língua",
    "Hode ×1": "Engoliu Hode ×1", "Hode ×2": "Engoliu Hode ×2", "Hode ×3": "Engoliu Hode ×3", Hambre: "Fome", Gula: "Gula",
  }),
  ja: Object.freeze({
    "Desierto de Sograt": "ソグラト砂漠",
    Phreeoni: "フリオニ", Hode: "ホード", Scorpion: "スコーピオン", Frilldora: "フリルドラ", Magnolia: "マグノリア",
    "Lengüetazo": "巨大な舌打ち", "Impulso celestial": "ヘヴンズドライブ", "Asalto de arena": "砂中強襲", "Mirada pétrea": "石化", "¡Petrificado! ({secs} s)": "石化（{secs}秒）",
    "Gran bocado": "大飲み込み", "Torbellino de lengua": "舌の竜巻",
    "Hode ×1": "ホードを飲み込んだ ×1", "Hode ×2": "ホードを飲み込んだ ×2", "Hode ×3": "ホードを飲み込んだ ×3", Hambre: "空腹", Gula: "暴食",
  }),
});
