import assert from "node:assert/strict";

export async function verifyPyramidGameplay(page) {
  const experience = await page.evaluate(async () => {
    const t = window.__roTest;
    t.close();
    const c = t.make("knight");
    c.level = 44; c.jobLevel = 20; t.io(c);
    await t.start(c, undefined, { ...t.An, bank: 1 }, "pyramid");
    const w = t.getWorld();
    await w.world3d.whenReady();
    const stage = w.script, outcomes = [];
    for (const id of new Set(stage.waves.flatMap(wave => wave.pool))) {
      const original = t.Xe[id], point = { x: w.player.x + 40, y: w.player.y };
      const enemy = w.spawnEnemy(id, 1, false, point);
      // Compare combat stats against the same stage without level overrides.
      w.script = { ...stage, mobLevel: undefined, enemyLevels: undefined };
      const baseline = w.spawnEnemy(id, 1, false, point);
      w.script = stage;
      const before = w.charExp.base;
      w.forceKill(enemy);
      outcomes.push({ id, level: enemy.def.level, originalLevel: t.Xe[id].level,
        expectedBase: original.exp * w.script.mobExp, baseGained: w.charExp.base - before,
        previousBase: original.exp * t.eb(44, original.level),
        hp: enemy.maxHp, previousHp: baseline.maxHp, damage: enemy.damage, previousDamage: baseline.damage });
    }
    t.close();
    return outcomes;
  });
  assert.equal(experience.length, 9);
  for (const enemy of experience) {
    assert.equal(enemy.level, 44, enemy.id);
    assert.ok(enemy.originalLevel < 44, "shared monster levels must remain unchanged");
    assert.ok(Math.abs(enemy.baseGained - enemy.expectedBase) < 1e-8, `${enemy.id} still loses stage-appropriate experience`);
    assert.ok(enemy.baseGained > enemy.previousBase * 50);
    assert.equal(enemy.hp, enemy.previousHp, `${enemy.id} combat HP changed`);
    assert.equal(enemy.damage, enemy.previousDamage, `${enemy.id} combat damage changed`);
  }

  const resumeAndDeath = await page.evaluate(async () => {
    const t = window.__roTest, c = t.make("knight");
    await t.start(c, undefined, { ...t.An, bank: 1 }, "pyramid");
    let w = t.getWorld();
    await w.world3d.whenReady();
    w.god = true;
    w.walk.updateFlow(w.player.x, w.player.y);
    const cell = w.map.width * 64 / w.walk.w;
    const offsets = [[0,6],[0,-6],[6,0],[-6,0],[4,4],[-4,4],[4,-4],[-4,-4],[0,10],[10,0]];
    let pair;
    outer: for (let gy = 8; gy < w.walk.h - 8; gy += 2) for (let gx = 8; gx < w.walk.w - 8; gx += 2) {
      const a = { x: (gx + .5) * cell, y: (gy + .5) * cell };
      if (!w.walk.walkable(a.x, a.y) || !w.walk.reachable(a.x, a.y)) continue;
      for (const [dx,dy] of offsets) {
        const b = { x: a.x + dx * cell, y: a.y + dy * cell };
        if (!w.walk.walkable(b.x,b.y) || !w.walk.reachable(b.x,b.y) || w.walk.lineClear(a.x,a.y,b.x,b.y)) continue;
        if (!w.walk.walkable((a.x+b.x)/2,(a.y+b.y)/2)) { pair = { a,b }; break outer; }
      }
    }
    if (!pair) throw Error("No wall-crossing jump path in the pyramid fixture");
    const { a,b } = pair;
    Object.assign(w.player, b);
    w.walk.updateFlow(b.x,b.y);
    w.nextBoss = w.script.bosses.length; w.bossArena = true;
    const boss = w.spawnBoss("osiris", a.x,a.y), skill = w.bossBrain(boss).skills[3];
    boss.hp = Math.floor(boss.maxHp * .6);
    w.bossBrains.delete(boss);
    boss.busyUntil = w.time + skill.run(w,boss,{ aim: () => b, rnd: () => .25 });
    for (let i=0;i<18;i++) w.tick(.05);
    const snapshot = JSON.parse(JSON.stringify(w.snapshot())), saved = snapshot.bosses.find(b => b.id === "osiris");
    const airborneInsideWall = !w.walk.walkable(saved.x,saved.y) && boss.sprite.y < 0;
    t.close();
    await t.start(t.st(c.id), snapshot, { ...t.An, bank: 1 }, "pyramid");
    w = t.getWorld();
    await w.world3d.whenReady();
    const restored = w.bosses.find(b => b.def.id === "osiris");
    const resumed = { walkable: w.walk.walkable(restored.x,restored.y), reachable: w.walk.reachable(restored.x,restored.y),
      hp: restored.hp, maxHp: restored.maxHp, level: restored.def.level, x: restored.x, y: restored.y };
    // Exercise lethal hits and the normal failure path in the isolated browser.
    w.god = false; w.pickShieldUntil = 0; w.stats.revives = 0; w.hp = 1;
    w.hurtPlayer(w.stats.maxHp + 1, undefined, true);
    const died = w.player.dead;
    for (let i=0;i<35;i++) w.tick(.05);
    const character = t.st(c.id), beforeRepeat = JSON.stringify({ character, account: t.Pt(), achievements: t.achievements() });
    t.settle(false);
    const settledOnce = beforeRepeat === JSON.stringify({ character: t.st(c.id), account: t.Pt(), achievements: t.achievements() });
    const result = { airborneInsideWall, saved, resumed, died, state: w.state, settledOnce,
      runs: character.record.runs, wins: character.record.wins,
      cleared: character.stagesCleared?.includes("pyramid") ?? false,
      defeated: character.mvpsDefeated?.includes("osiris") ?? false };
    t.close(); t.hideGameover();
    return result;
  });
  assert.ok(resumeAndDeath.airborneInsideWall, "fixture must save Osiris during a wall-crossing leap");
  assert.ok(resumeAndDeath.resumed.walkable && resumeAndDeath.resumed.reachable);
  assert.equal(resumeAndDeath.resumed.hp, resumeAndDeath.saved.hp);
  assert.equal(resumeAndDeath.resumed.maxHp, resumeAndDeath.saved.maxHp);
  assert.equal(resumeAndDeath.resumed.level, 44);
  assert.ok(resumeAndDeath.died && resumeAndDeath.settledOnce);
  assert.equal(resumeAndDeath.state, "over");
  assert.equal(resumeAndDeath.runs, 1);
  assert.equal(resumeAndDeath.wins, 0);
  assert.equal(resumeAndDeath.cleared, false);
  assert.equal(resumeAndDeath.defeated, false);
  return { experience, resumeAndDeath };
}
