import assert from "node:assert/strict";

export async function verifyPyramidStatusPull(page) {
  const result = await page.evaluate(async () => {
    const t = window.__roTest, originalCharacter = structuredClone(t.st("browser-test"));
    const originalAccount = structuredClone(t.Pt()), originalAchievements = structuredClone(t.achievements());
    let w;
    const prepare = async saved => {
      t.close();
      await t.start(saved ? t.st("browser-test") : t.make("knight"), saved, { ...t.An, bank: 1 }, "pyramid");
      w = t.getWorld(); await w.world3d.whenReady();
      w.god = true; w.bossArena = true; w.weapons = [];
      w.stats.burnCrit = 0; w.walk.updateFlow(w.player.x, w.player.y); w.bossBrains.clear();
      for (const boss of w.bosses) boss.speedMult = 0;
    };
    const round = value => Math.round(value * 1e8) / 1e8;
    const state = enemy => {
      const left = value => round(Math.max(0, (value ?? 0) - w.time));
      return { hp: round(enemy.hp), slow: left(enemy.slowUntil), weak: left(enemy.weakUntil) ? enemy.weak : 0,
        weakFor: left(enemy.weakUntil), marks: enemy.markSum(w.time),
        poisonTick: round(enemy.poisonTick), poisons: [...enemy.poisons].flatMap(([key, source]) => {
          const charges = source.charges.filter(charge => charge.until > w.time)
            .map(charge => ({ dps: charge.dps, remaining: left(charge.until), secs: charge.secs }));
          return charges.length ? [{ key, src: source.src, part: source.part, stacks: source.stacks, charges }] : [];
        }), bleed: left(enemy.bleedUntil), bleedDps: enemy.bleedUntil > w.time ? enemy.bleedDps : 0,
        bleedTick: round(enemy.bleedTick), wound: enemy.wound, woundN: enemy.woundN,
        burn: left(enemy.burnUntil), burnDps: enemy.burnUntil > w.time ? enemy.burnDps : 0,
        burnTick: round(enemy.burnTick), burnAcc: round(enemy.burnAcc),
        burnNoChain: enemy.burnUntil > w.time && enemy.burnNoChain };
    };
    try {
      await prepare();
      let boss = w.spawnBoss("osiris", w.player.x - 100, w.player.y);
      w.bossBrains.clear(); boss.speedMult = 0;
      w.applyStatus(boss, { src: "provoke", slow: 8, weaken: .25, weakenTime: 4, mark: .15, markTime: 3 });
      w.addPoison(boss, "envenom", "Poison", 80, 3);
      w.addPoison(boss, "envenom", "Poison", 40, 1);
      w.addPoison(boss, "poison_bomb", "Poison", 90, 5);
      w.ignite(boss, 150, "firebolt", true, 3);
      w.damageEnemy(boss, 100, { src: "bash", bleed: .3, bleedDps: 4, final: true });
      w.damageEnemy(boss, 100, { src: "bash", bleed: .1, woundMax: 3, final: true });
      for (let i = 0; i < 3; i++) w.tick(.05);
      const before = state(boss), saved = JSON.parse(JSON.stringify(w.snapshot()));
      for (let i = 0; i < 40; i++) w.tick(.05);
      const uninterrupted = state(boss), resumes = [];
      await prepare(saved);
      for (let i = 0; i < 3; i++) {
        boss = w.bosses.find(enemy => enemy.def.id === "osiris");
        resumes.push(state(boss));
        if (i < 2) await prepare(JSON.parse(JSON.stringify(w.snapshot())));
      }
      for (let i = 0; i < 40; i++) w.tick(.05);
      const resumed = state(boss);
      for (let i = 0; i < 100; i++) w.tick(.05);
      const expired = state(boss), expiredSave = JSON.parse(JSON.stringify(w.snapshot()));
      await prepare(expiredSave);
      const expiredResume = state(w.bosses.find(enemy => enemy.def.id === "osiris"));
      const legacy = structuredClone(saved);
      for (const enemy of legacy.bosses) delete enemy.combat.effects;
      delete legacy.pyramidDotSeen;
      await prepare(legacy);
      const legacyBoss = w.bosses.find(enemy => enemy.def.id === "osiris");
      const legacyClean = legacyBoss.poisons.size === 0 && legacyBoss.burnDps === 0 && legacyBoss.weak === 0;

      // DOT effects can be gone by the time a player opens a stored chest.
      // Preserve the historical eligibility flag independently of live bosses.
      await prepare();
      const minion = w.spawnEnemy("mummy", 1, false, { x: w.player.x - 500, y: w.player.y });
      w.applyStatus(minion, { src: "envenom", poison: .1 });
      w.forceKill(minion);
      const historySave = JSON.parse(JSON.stringify(w.snapshot()));
      await prepare(historySave);
      const history = { saved: historySave.pyramidDotSeen, restored: w.dotSeen, bosses: w.bosses.length };

      const pulls = [];
      for (const kind of ["chain", "vortex"]) for (const blocked of [true, false]) {
        await prepare();
        let pair;
        outer: for (let y = 5; y < w.walk.h - 5; y++) for (let x = 5; x < w.walk.w - 9; x++) {
          const a = { x: (x + .5) * 32, y: (y + .5) * 32 }, b = { x: a.x + 256, y: a.y };
          // A blocked pull needs room before the wall: actors keep half a cell from walls.
          if (w.spawnable(a.x, a.y) && w.spawnable(b.x, b.y)
              && w.walk.lineClear(a.x, a.y, b.x, b.y) !== blocked
              && w.walk.lineClear(b.x, b.y, b.x - 64, b.y)) { pair = { a, b }; break outer; }
        }
        if (!pair) throw Error(`No ${kind} pull fixture`);
        Object.assign(w.player, pair.a); w.walk.updateFlow(w.player.x, w.player.y);
        const enemy = w.spawnEnemy("mummy", 1, false, pair.b);
        enemy.speedMult = 0; w.rebuildGrid();
        window.__roPullRoll = 0;
        if (kind === "chain") w.chainProvoked(400, 3);
        else w.vortexPull(w.player.x, w.player.y, 400, 3);
        const created = w.pulls.length, positions = [];
        for (let i = 0; i < 20; i++) {
          w.tick(.05);
          positions.push({ walkable: w.walk.walkable(enemy.x, enemy.y), clear: w.walk.lineClear(pair.b.x, pair.b.y, enemy.x, enemy.y) });
        }
        pulls.push({ kind, blocked, created, positions, moved: Math.hypot(enemy.x - pair.b.x, enemy.y - pair.b.y), remaining: w.pulls.length });
      }
      return { before, uninterrupted, resumes, resumed, expired, expiredResume, legacyClean, history, pulls };
    } finally {
      delete window.__roPullRoll;
      t.close(); t.hideGameover();
      if (originalCharacter) t.io(originalCharacter);
      t.Yo(originalAccount); t.saveAchievements(originalAchievements);
    }
  });
  assert.ok(result.before.poisons.length === 2 && result.before.burnDps > 0 && result.before.wound > 0);
  for (const state of result.resumes) assert.deepEqual(state, result.before);
  assert.deepEqual(result.resumed, result.uninterrupted, "checkpointing changed actual DOT damage or tick timing");
  assert.ok(result.uninterrupted.hp < result.before.hp);
  assert.equal(result.expired.slow, 0); assert.equal(result.expired.weakFor, 0);
  assert.equal(result.expired.poisons.length, 0); assert.equal(result.expired.burn, 0);
  assert.ok(result.expired.wound > 0);
  assert.deepEqual(result.expiredResume, result.expired, "expired effects restarted or permanent wounds disappeared");
  assert.ok(result.legacyClean);
  assert.deepEqual(result.history, { saved: true, restored: true, bosses: 0 });
  for (const pull of result.pulls) {
    assert.equal(pull.created, 1);
    assert.ok(pull.positions.every(position => position.walkable && position.clear), `${pull.kind} crossed a wall`);
    assert.ok(pull.moved > 10, `${pull.kind} stopped pulling altogether`);
    assert.equal(pull.remaining, 0);
  }
  return result;
}
