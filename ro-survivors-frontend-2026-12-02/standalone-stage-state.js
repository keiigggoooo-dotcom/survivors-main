// Pyramid checkpoints retain persistent combat state. Pending visual effects
// are discarded on load, while their remaining cast lock is kept for safety.
import { capturePyramidEffects, restorePyramidEffects } from "./standalone-pyramid-status.js";
const active = enemy => enemy && !enemy.dead && !enemy.removed;
const amount = (value, maximum = 300) => Number.isFinite(value) && value > 0 ? Math.min(maximum, value) : 0;
const left = (until, now, maximum) => amount(until - now, maximum);
const inPyramid = game => game.stageId === "pyramid";

export function capturePyramidCombat(game, enemy, adapters = {}) {
  if (!inPyramid(game)) return;
  const brain = game.bossBrains.get(enemy);
  const effects = capturePyramidEffects(game, enemy);
  return {
    v: 1,
    ...(effects ? { effects } : {}),
    ...(brain ? { gcd: amount(brain.gcd, 30), cooldowns: brain.skills.map((skill, index) =>
      ({ skill: skill.name, remaining: amount(brain.ready[index]) })) } : {}),
    busy: left(enemy.busyUntil, game.time, 30),
    hitGrace: left(adapters.getHitUntil?.(enemy), game.time, 3),
    buffs: { revenge: left(enemy.revUntil, game.time, 5), totem: left(enemy.totUntil, game.time, 5) },
  };
}

// Called once for each newly constructed boss or modifier enemy.
export function restorePyramidCombat(game, enemy, saved, adapters = {}) {
  if (!inPyramid(game) || saved?.v !== 1) return;
  restorePyramidEffects(game, enemy, saved.effects);
  const brain = game.bossBrains.get(enemy);
  if (brain) {
    if (Number.isFinite(saved.gcd) && saved.gcd >= 0) brain.gcd = amount(saved.gcd, 30);
    const cooldowns = Array.isArray(saved.cooldowns) ? saved.cooldowns : [];
    brain.skills.forEach((skill, index) => {
      const entry = cooldowns.find(entry => entry?.skill === skill.name
        && Number.isFinite(entry.remaining) && entry.remaining >= 0);
      if (entry) brain.ready[index] = amount(entry.remaining);
    });
  }
  enemy.busyUntil = game.time + amount(saved.busy, 30);
  const grace = amount(saved.hitGrace, 3);
  if (grace) adapters.setHitUntil?.(enemy, game.time + grace);
  if (!game.t3 || enemy.def.t3 || typeof adapters.applyBuffDamage !== "function") return;
  const revenge = game.t3Revenge && Number.isFinite(adapters.revengeSpeed) ? amount(saved.buffs?.revenge, 5) : 0;
  const totem = game.t3Totem ? amount(saved.buffs?.totem, 5) : 0;
  if (revenge) {
    enemy.revUntil = game.time + revenge;
    enemy.speedMult *= adapters.revengeSpeed;
  }
  if (totem) enemy.totUntil = game.time + totem;
  if (revenge || totem) {
    adapters.applyBuffDamage(enemy);
    game.t3.buffed.push(enemy);
  }
}

function captureModifier(game, enemy, adapters) {
  return { id: enemy.def.id, x: enemy.x, y: enemy.y, hp: enemy.hp, maxHp: enemy.maxHp,
    damage: enemy.damage, speedMult: enemy.speedMult, combat: capturePyramidCombat(game, enemy, adapters) };
}

export function capturePyramidModifiers(game, adapters = {}) {
  if (!inPyramid(game) || !game.t3 || game.coop?.replica) return;
  const controller = game.t3;
  return { v: 1, minute: controller.minute, mvp: controller.mvp, tick: controller.tick,
    totems: controller.totems.filter(({ e }) => active(e)).map(({ e, next }) =>
      ({ ...captureModifier(game, e, adapters), pulseIn: left(next, game.time, 10) })),
    casters: controller.casters.filter(active).map(enemy => captureModifier(game, enemy, adapters)),
  };
}

function restoreModifier(game, saved, id) {
  if (saved?.id !== id || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)
      || !Number.isFinite(saved.hp) || saved.hp <= 0 || !Number.isFinite(saved.maxHp) || saved.maxHp <= 0) return;
  const position = game.walk ? game.walk.nearestReachable(saved.x, saved.y) : [saved.x, saved.y];
  if (!position) return;
  const enemy = game.spawnElite(id, ...position);
  if (!enemy) return;
  enemy.maxHp = saved.maxHp;
  enemy.hp = Math.min(saved.hp, saved.maxHp);
  if (Number.isFinite(saved.damage) && saved.damage >= 0) enemy.damage = saved.damage;
  if (Number.isFinite(saved.speedMult) && saved.speedMult >= 0) enemy.speedMult = Math.min(10, saved.speedMult);
  return enemy;
}

// The player and bosses must already be restored so reachability and MVP
// progress are authoritative. Older saves skip past turns instead of replaying
// every historical spawn at once; their missing live enemies cannot be inferred.
export function restorePyramidModifiers(game, snapshot, adapters = {}) {
  if (!inPyramid(game) || !game.t3 || game.coop?.replica) return;
  const controller = game.t3, saved = snapshot.pyramidModifiers;
  const elapsed = Math.max(0, Math.floor(game.runSecs() / 60));
  const valid = saved?.v === 1;
  controller.minute = valid && Number.isSafeInteger(saved.minute) && saved.minute >= 0
    ? Math.min(saved.minute, elapsed) : elapsed;
  controller.tick = valid ? amount(saved.tick, .25) : 0;
  const lastBoss = game.script.bosses.at(-1)?.id;
  controller.mvp = (valid && saved.mvp === true) || game.nextBoss >= game.script.bosses.length
    || game.bosses.some(enemy => active(enemy) && enemy.def.boss === "mvp")
    || (!!lastBoss && game.mvpsKilled.includes(lastBoss));
  if (controller.mvp || !valid) return;
  const turns = Math.min(controller.minute, Math.max(0, Math.ceil(game.runLength() / 60) - 1));
  if (game.t3Totem && Array.isArray(saved.totems)) {
    for (const record of saved.totems.slice(0, Math.ceil(turns / 2))) {
      const enemy = restoreModifier(game, record, "t3_totem");
      if (!enemy) continue;
      controller.totems.push({ e: enemy, next: game.time + amount(record.pulseIn, 10) });
      restorePyramidCombat(game, enemy, record.combat, adapters);
    }
  }
  if (game.t3Caster && Array.isArray(saved.casters)) {
    for (const record of saved.casters.slice(0, Math.floor(turns / 2))) {
      const enemy = restoreModifier(game, record, "t3_caster");
      if (!enemy) continue;
      adapters.addCasterBrain(game, enemy);
      controller.casters.push(enemy);
      restorePyramidCombat(game, enemy, record.combat, adapters);
    }
  }
}
