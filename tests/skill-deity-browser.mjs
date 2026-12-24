import assert from "node:assert/strict";

// Exercise selection, auto-casting, the enemy grid and actual HP loss together.
export async function verifySkillDeitySplash(page) {
  const results = await page.evaluate(async () => {
    const t = window.__roTest;
    t.close();
    const hero = { ...t.make("monk"), spec: 2, talents: {} };
    try {
      await t.start(hero, undefined, t.An, "prontera");
      const game = t.getWorld();
      await game.world3d.whenReady();
      const { x, y } = game.player;
      game.walk = null;
      game.spawn = () => {};
      game.god = true;
      const hits = [], damage = game.damageEnemy;
      game.damageEnemy = function (target, raw, hit) {
        const before = target.hp;
        const result = damage.call(this, target, raw, hit);
        hits.push({ target, raw, hit, lost: before - target.hp });
        return result;
      };
      const cast = (id, deity, { talent = false, wide = false, lethal = false } = {}) => {
        for (const w of game.weapons) w.destroy(game);
        game.weapons = [];
        game.slots = [];
        game.runItems.slots.clear();
        game.buffs.clear();
        game.scheduled.length = game.dueNow.length = 0;
        for (const enemy of game.enemies) { enemy.setState("dead"); enemy.removed = true; }
        game.updateEnemies(0, 0);
        Object.assign(game.player, { x, y });
        game.time = 10;
        game.state = "playing";
        game.level = t.skillDeityMinimum;
        game.loadout = t.yg({ ...hero, talents: talent ? { "monk.2.s2": 1, "monk.2.s2a1": 2 } : {} });
        game.addWeapon(id);
        game.recomputeStats();
        if (deity) game.chooseSkillDeity(id);
        game.stats.doubleChance = 0;
        if (wide) Object.assign(game.stats, { areaBase: .5, areaMult: 1.5 });
        // Off the knockback line, with a third monster just outside normal splash range.
        const targets = [0, 90, 205].map((dy, i) => {
          const enemy = game.spawnEnemy("poring", 1, false, { x: x + 80, y: y + dy });
          enemy.def = { ...enemy.def, speed: 0, damage: 0 };
          enemy.hp = enemy.maxHp = (lethal ? 12 : 1e6) - i;
          return enemy;
        });
        game.rebuildGrid();
        hits.length = 0;
        const weapon = game.weapons[0];
        weapon.timer = 0;
        for (let i = 0; i < 60 && !targets[0].dead; i++) game.step(.05);
        const own = hits.filter(h => h.hit.src === id && h.lost > 0);
        const direct = own.filter(h => h.target === targets[0] && !h.hit.part);
        const splash = own.filter(h => h.hit.part === "Salpicadura");
        return { id, deity, talent, wide, lethal, casts: weapon.casts, direct: direct.length,
          count: splash.length, ratios: splash.filter(h => h.target === targets[1])
            .map((h, i) => Math.round(100 * h.raw / direct[i]?.raw)),
          losses: targets.map(e => e.maxHp - e.hp) };
      };
      const ids = ["new_moon_kick", "asura_strike", "charge_attack", "bowling_bash", "back_stab",
        "advanced_spiral", "advanced_investigate", "advanced_shield_chain", "advanced_falcon_assault",
        "advanced_chain_crush", "advanced_preserve"];
      return [...ids.flatMap(id => [cast(id, false), cast(id, true)]),
        cast("new_moon_kick", true, { wide: true }), cast("asura_strike", true, { talent: true }),
        cast("new_moon_kick", true, { lethal: true }), cast("asura_strike", true, { lethal: true })];
    } finally { t.close(); }
  });
  for (const row of results) {
    const label = JSON.stringify(row);
    assert.equal(row.casts, 1, label);
    assert.ok(row.direct > 0 && row.losses[0] > 0, label);
    assert.equal(row.count, row.deity ? row.direct * (row.wide ? 2 : 1) : 0, label);
    assert.deepEqual(row.ratios, row.deity ? Array(row.direct).fill(row.talent ? 121 : 21) : [], label);
    assert.equal(row.losses[1] > 0, row.deity, label);
    assert.equal(row.losses[2] > 0, row.wide, label);
  }
  return results.length;
}
