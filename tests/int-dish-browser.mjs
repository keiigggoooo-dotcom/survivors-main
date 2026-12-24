import assert from "node:assert/strict";

export async function verifyIntDish(page) {
  const result = await page.evaluate(async () => {
    const t = window.__roTest;
    t.close();
    const hero = t.make("thief");
    hero.talents = {};
    hero.equipped = {};
    hero.stats.int = 1;
    const armor = { ...t.Lh(2311, t.ig(2311, 2)), quality: 2, tier: 1, affixes: [{ stat: "int", value: 5 }] };
    hero.inventory.push(armor);
    try {
      await t.start(hero, undefined, t.An, "prontera");
      const game = t.getWorld();
      await game.world3d.whenReady();
      game.state = "playing";
      game.walk = null;
      game.god = true;
      const eligible = id => {
        game.weapons = [t.we[id].create()];
        const opts = game.chestOpts();
        return [game.runItems.slotItems("dish", [], opts).includes("d_int"), !opts.useless.has("g_thought")];
      };
      const pool = Object.fromEntries(["bash", "firebolt", "kunai", "poison_bomb", "venom_dust", "venom_knife",
        "enchant_poison", "advanced_create_poison", "envenom"].map(id => [id, eligible(id)]));
      game.loadout = t.yg({ ...hero, job: "ninja", talents: { "ninja.2.kunai_poison": 1 } });
      pool.poisonKunai = eligible("kunai");
      const envenom = t.we.envenom.create();
      game.weapons = [envenom];
      const describe = (vals, next) => t.chestText(game, "dish", "d_int", vals, next);
      const sample = (points, gear = false) => {
        game.loadout = t.yg({ ...hero, stats: { ...hero.stats, int: 1 + points },
          equipped: gear ? { armor: armor.uid } : {} });
        game.recomputeStats();
        // Use a fresh target so an earlier poison charge can't affect the next tick.
        for (const enemy of game.enemies) { enemy.setState("dead"); enemy.removed = true; }
        game.updateEnemies(0, 0);
        const enemy = game.spawnEnemy("poring", 1, false, { x: game.player.x + 38, y: game.player.y });
        enemy.hp = enemy.maxHp = 1e6;
        game.rebuildGrid();
        if (!envenom.release(game)) throw Error("Envenom failed to cast");
        const hp = enemy.hp;
        game.time += .5;
        game.updateEnemies(.5, .5);
        const { int, matk, poisonIntX } = game.stats;
        return { int, matk, poisonIntX, dps: enemy.poisonDps, tick: hp - enemy.hp };
      };
      const base = sample(0), gear = sample(0, true), allocated = sample(5);
      game.chooseChest({ slot: "dish", item: "d_int", quality: 4, value: 5, refine: 0 });
      const dish = sample(0);
      game.chooseChest({ slot: "dish", item: "d_int", quality: 0, value: 1, refine: 1 });
      const combined = sample(5, true);
      game.runItems.slots.clear();
      game.runItems.grant({ slot: "deity", item: "g_thought", vals: [10], quality: 0 });
      const artifact = sample(0);
      return { pool, base, gear, allocated, dish, combined, artifact, preview: describe([5], 1) };
    } finally { t.close(); }
  });
  const { base, gear, allocated, dish, combined, artifact } = result;
  assert.deepEqual(dish, allocated);
  assert.equal(dish.poisonIntX, 1.1);
  assert.ok(dish.tick > base.tick);
  assert.equal(gear.int, dish.int);
  assert.equal(gear.dps, base.dps);
  assert.equal(combined.int, 17);
  assert.equal(combined.poisonIntX, 1.22);
  assert.ok(Math.abs(combined.dps / base.dps - 1.22) < 1e-9);
  assert.ok(artifact.int > base.int);
  assert.equal(artifact.dps, base.dps);
  assert.deepEqual(result.pool.bash, [false, false]);
  assert.deepEqual(result.pool.kunai, [false, false]);
  assert.deepEqual(result.pool.firebolt, [true, true]);
  for (const id of ["poisonKunai", "poison_bomb", "venom_dust", "venom_knife",
    "enchant_poison", "advanced_create_poison", "envenom"]) {
    assert.deepEqual(result.pool[id], [true, false], id + " should allow only the INT dish");
  }
  assert.deepEqual(result.preview, ["+6 INT", "物理技能毒傷 +12%"]);
  return result;
}
