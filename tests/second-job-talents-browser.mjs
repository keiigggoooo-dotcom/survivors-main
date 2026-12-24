import assert from "node:assert/strict";

// Use the shipped talent catalog, loadout, weapons, enemy grid and damage paths.
// Hold the world clock between hits so a second auto-cast cannot mask a reset.
export async function verifySecondJobTalents(page) {
  const result = await page.evaluate(async () => {
    const t = window.__roTest;
    const nodes = Object.values(t.It).filter(node => !node.advanced);
    const final = path => nodes.find(n => n.path === path && n.row === 9);
    const { eh: seed } = await import("./build/soul_linker-JI7_ZzFw.js");
    const failures = [];
    let checks = 0;
    function check(ok, label, actual) {
      checks++;
      if (!ok) failures.push([label, actual]);
    }
    t.close();
    try {
      await t.start(t.make("rogue"), undefined, t.An, "prontera");
      const game = t.getWorld();
      await game.world3d.whenReady();
      const { x, y } = game.player;
      game.walk = null;
      game.god = true;
      const hits = [], damage = game.damageEnemy;
      game.damageEnemy = function (enemy, raw, hit) {
        const hp = enemy.hp;
        const value = damage.call(this, enemy, raw, hit);
        if (hp > enemy.hp) hits.push({ enemy, raw, src: hit.src });
        return value;
      };
      function setup(id, node, rank = 1) {
        game.clearCombatFx();
        for (const weapon of game.weapons) weapon.destroy(game);
        game.weapons = [];
        game.slots = [];
        game.runItems.slots.clear();
        game.buffs.clear();
        game.scheduled.length = game.dueNow.length = hits.length = 0;
        for (const enemy of game.enemies) { enemy.setState("dead"); enemy.removed = true; }
        game.updateEnemies(0, 0);
        Object.assign(game.player, { x, y });
        game.time += 20;
        game.state = "playing";
        game.loadout = t.yg({ ...t.OI(node.job), job: node.job, spec: node.branch,
          talents: rank ? { [node.id]: rank } : {} });
        game.recomputeStats();
        Object.assign(game.stats, { areaBase: 0, areaRun: 0, areaMult: 1, reachMult: 1,
          doubleChance: 0, critChance: 0, damageMult: 1, dotDmg: 0, extraProjectiles: 0 });
        game.addWeapon(id);
        const weapon = game.weapons[0];
        weapon.timer = 0;
        return weapon;
      }
      function spawn(dx = 80, dy = 0, hp = 1e6) {
        const enemy = game.spawnEnemy("poring", 1, false, { x: x + dx, y: y + dy });
        enemy.hp = enemy.maxHp = hp;
        enemy.def = { ...enemy.def, speed: 0, damage: 0 };
        game.rebuildGrid();
        return enemy;
      }
      function resolveHits() {
        for (const event of game.scheduled.splice(0).sort((a, b) => a.t - b.t)) event.fn();
      }
      for (const path of ["back_stab.a", "new_moon_kick.a", "charge_attack.b", "shield_charge.b"]) {
        const id = path.split(".")[0];
        for (const [rank, hp] of [[0, 1], [1, 1e6], [1, 1]]) {
          const weapon = setup(id, final(path), rank);
          const enemy = spawn(80, 0, hp);
          weapon.update(.01, game);
          resolveHits();
          const reset = rank === 1 && hp === 1;
          check(weapon.casts === 1 && enemy.dead === (hp === 1) &&
            (reset ? weapon.timer === 0 : weapon.timer > 1), id + " rank " + rank + " hp " + hp,
            [weapon.casts, enemy.dead, weapon.timer]);
          if (reset) {
            spawn(game.player.x - x + 60, 0, 1);
            weapon.update(.01, game);
            resolveHits();
            check(weapon.casts === 2 && weapon.timer > 1, id + " one reset per second", weapon.timer);
          }
        }
      }
      let normal;
      for (const rank of [0, 1]) {
        const weapon = setup("full_moon_kick", final("full_moon_kick.b"), rank);
        spawn();
        weapon.update(.01, game);
        if (rank) check(game.scheduled.length === 2 && game.scheduled[1].t > game.scheduled[0].t,
          "separate pulse times", game.scheduled.map(event => event.t));
        resolveHits();
        if (!rank) normal = hits[0]?.raw;
        check(hits.length === 1 + rank && hits.every(h => Math.abs(h.raw / normal - (1 + .3 * rank)) < 1e-6),
          "full_moon_kick rank " + rank, hits.map(h => h.raw));
      }

      // Single-target strikes extend their targeting distance without needing Deity splash.
      for (const [id, range] of [["holy_cross", 160], ["earth_spike", 420], ["steal_coin", 125], ["estun", 765]]) {
        for (const [rank, distance] of [[0, range - 1], [0, range + 1], [1, range * 1.5 - 1], [1, range * 1.5 + 1]]) {
          const weapon = setup(id, final(id + ".b"), rank);
          const enemy = spawn(distance);
          weapon.fire(game);
          resolveHits();
          const within = distance < range * (1 + .5 * rank);
          if (!rank && within) normal = hits[0]?.raw;
          check((enemy.hp < enemy.maxHp) === within && (!within || Math.abs(hits[0].raw / normal - (1 + 1.5 * rank)) < 1e-6),
            id + " at " + distance, [enemy.hp, hits[0]?.raw, normal]);
        }
      }
      for (const [id, radius] of [["jupitel_thunder", 16], ["arrow_vulcan", 10], ["finger_offensive", 12]]) {
        for (const rank of [0, 1]) {
          const weapon = setup(id, final(id + ".b"), rank);
          const enemy = spawn(180);
          weapon.fire(game);
          resolveHits();
          const shot = game.projectiles[0];
          if (!rank) normal = shot.damage;
          check(game.projectiles.every(p => p.radius === radius * (1 + .5 * rank)) &&
            Math.abs(shot.damage / normal - (1 + 1.5 * rank)) < 1e-6, id + " radius", shot.radius);
          // Move the target just outside the original projectile corridor after aiming.
          const slope = shot.vy / shot.vx;
          enemy.y = shot.y + 30 + slope * (enemy.x - shot.x) + radius * 1.25 + enemy.def.radius * .6;
          game.rebuildGrid();
          for (const p of game.projectiles.slice(1)) p.dead = true;
          game.updateProjectiles(0, 0);
          game.updateProjectiles(.45, 450);
          check((enemy.hp < enemy.maxHp) === !!rank, id + " grazing hit " + rank, enemy.hp);
        }
      }

      for (const [id, path, row] of [["meteor_storm", "meteor_storm.b", 6],
        ["claymore_trap", "claymore_trap.b", 6], ["warmth_sun", "warmth_sun.b", 3]]) {
        const node = nodes.find(n => n.path === path && n.row === row);
        for (const rank of [0, 1, node.maxRank]) {
          const weapon = setup(id, node, rank);
          Object.assign(game.stats, { poisonTime: 8, poisonDmg: 2, poisonFast: .4, poisonVuln: .5 });
          const enemy = spawn(20);
          // Cover the full scatter of the first meteor and both trap placements.
          enemy.def.radius = 250;
          weapon.fire(game);
          game.scheduled[0].fn();
          const left = enemy.burnUntil - game.time;
          const before = enemy.hp;
          check(hits.length === 1 && !enemy.poisons.size && (rank
            ? left === 3 && enemy.burnSrc === id && enemy.burnDps === 3 * rank
            : left <= 0), id + " burn rank " + rank, [hits.length, left, enemy.burnDps, enemy.poisons.size]);
          if (rank) {
            for (let i = 0; i < 7; i++) {
              game.updateEnemies(.5, 500);
              game.time += .5;
            }
            check(before - enemy.hp === 9 * rank && !enemy.burnDps, id + " burn total", before - enemy.hp);
          }
        }
      }

      setup("detecting", final("detecting.a"));
      const source = spawn(), far = spawn(-100), near = spawn(110);
      game.applyStatus(source, { src: "detecting", mark: .27, markTime: .25 });
      game.killEnemy(source);
      check(near.markOf("detecting", game.time) === .27 && near.markUntil === game.time + .25 &&
        !far.markOf("detecting", game.time), "nearest prey keeps remaining time", [near.markUntil, far.markUntil, game.time]);
      const detecting = setup("detecting", final("detecting.b"));
      const prey = spawn();
      detecting.update(.01, game);
      check(detecting.timer > 1 && prey.markOf("detecting", game.time) > 0, "detecting marked prey", detecting.timer);
      game.killEnemy(prey);
      check(detecting.timer === 0, "kill order", detecting.timer);

      const auto = final("divest_weapon.b");
      const loggedBonus = () => game.dmgLog.get("divest_weapon")?.get("Despojo reflejo") ?? 0;
      const normalDivest = setup("divest_weapon", auto);
      const ordinary = spawn();
      normalDivest.update(.01, game);
      check(ordinary.hp === ordinary.maxHp && ordinary.weak === .35 && normalDivest.timer > 0,
        "scheduled disarm has no damage", ordinary.hp);

      // The two strongest enemies get the debuff, but the extra hit belongs to
      // the basic attack's target even when it was not selected for disarming.
      for (const critical of [false, true]) {
        const divest = setup("divest_weapon", auto);
        const target = spawn(), second = spawn(100, 0, 2e6), third = spawn(120, 0, 2e6);
        divest.timer = 9;
        game.applyStatus(target, { src: "detecting", mark: .25, markTime: 5 });
        game.stats.critChance = critical ? .5 : 0;
        const before = loggedBonus();
        let hit, lost;
        seed(42);
        try {
          window.__roCritRoll = critical ? 0 : 1;
          for (let i = 0; i < 100 && second.weakUntil <= game.time; i++) {
            const hp = target.hp;
            hit = {};
            game.damageEnemy(target, 100, { src: game.basicAttack, combo: hit });
            lost = hp - target.hp;
          }
        } finally { delete window.__roCritRoll; }
        const bonus = Math.round(hit.last * .6);
        check(hit.crit === critical && lost === hit.last + bonus && loggedBonus() - before === bonus,
          "60% of resolved basic damage, crit " + critical, [hit.last, hit.crit, lost, loggedBonus() - before]);
        check(second.weakUntil === game.time + 8 && second.weak === .35 && third.weak === .35 &&
          target.weakUntil <= game.time && divest.timer === 9 && second.hp === second.maxHp && third.hp === third.maxHp,
          "extra disarm during cooldown, single bonus hit", [second.weakUntil, third.weak, divest.timer]);
        const last = loggedBonus();
        for (let i = 0; i < 50; i++) game.damageEnemy(target, 1, { src: game.basicAttack });
        check(loggedBonus() === last, "respect auto-cast interval", loggedBonus() - last);
      }
      for (const [rank, src, part] of [[0, game.basicAttack], [1, "back_stab"], [1, game.basicAttack, "splash"]]) {
        setup("divest_weapon", auto, rank);
        const target = spawn(), before = loggedBonus();
        seed(42);
        for (let i = 0; i < 100; i++) game.damageEnemy(target, 1, {src, part});
        check(loggedBonus() === before && target.weakUntil <= game.time, "no bonus " + [rank,src,part],
          [loggedBonus() - before, target.weakUntil]);
      }
      setup("divest_weapon", auto);
      const lone = spawn(80, 0, 150);
      const beforeKill = loggedBonus(), kills = game.kills;
      seed(42);
      for (let i = 0; i < 100 && !lone.dead; i++) {
        lone.hp = lone.maxHp;
        game.damageEnemy(lone, 100, { src: game.basicAttack, final: true });
      }
      check(lone.dead && game.kills === kills + 1 && loggedBonus() - beforeKill === 60,
        "100 + 60 can finish the same target exactly once", [lone.hp, game.kills - kills, loggedBonus() - beforeKill]);

      setup("divest_weapon", auto);
      const inRaid = spawn(), beforeRaid = loggedBonus(), raid = game.raid;
      try {
        game.raid = { outgoing: amount => Math.round(amount * .8), damage: amount => amount };
        seed(42);
        for (let i = 0; i < 100 && inRaid.weakUntil <= game.time; i++) {
          game.damageEnemy(inRaid, 100, { src: game.basicAttack, final: true });
        }
        check(loggedBonus() - beforeRaid === 48, "raid penalty applies only to the original 80 damage",
          loggedBonus() - beforeRaid);
      } finally { game.raid = raid; }

      // Other auto-casts still scale the skill's own damage, not the basic hit.
      const cross = setup("holy_cross", final("holy_cross.a"));
      const mob = spawn();
      cross.fire(game);
      resolveHits();
      const full = hits[0]?.raw;
      hits.length = 0;
      seed(42);
      for (let i = 0; i < 100 && !hits.some(hit => hit.src === cross.id); i++) {
        game.damageEnemy(mob, 1, { src: game.basicAttack });
        resolveHits();
      }
      const triggered = hits.filter(hit => hit.src === cross.id);
      check(triggered.length === 2 && triggered.every(hit => Math.abs(hit.raw / full - .6) < 1e-6),
        "holy cross auto-cast keeps its skill multiplier", [full, triggered.map(hit => hit.raw)]);

      const original = t.settings.lang;
      try {
        for (const lang of ["zh-TW", "en", "es", "pt-BR", "ja"]) {
          t.settings.lang = lang;
          const text = auto.desc(1);
          check(text.includes("12%") && text.includes("60%") && final("holy_cross.a").desc(1).includes("60%") &&
            (lang !== "zh-TW" || text.includes("該次普攻傷害的 60%")), "auto talent description " + lang, text);
        }
      } finally { t.settings.lang = original; }
      return { checks, failures };
    } finally { t.close(); }
  });
  assert.deepEqual(result.failures, []);
  return result.checks;
}
