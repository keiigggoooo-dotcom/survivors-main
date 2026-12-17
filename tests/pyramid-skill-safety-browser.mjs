import assert from "node:assert/strict";

export async function verifyPyramidSkillSafety(page) {
  const result = await page.evaluate(async () => {
    const t = window.__roTest;
    const originalCharacter = structuredClone(t.st("browser-test"));
    const originalAccount = structuredClone(t.Pt()), originalAchievements = structuredClone(t.achievements());
    let w;
    const prepare = async snapshot => {
      t.close();
      await t.start(snapshot ? t.st("browser-test") : t.make("knight"), snapshot, { ...t.An, bank: 1 }, "pyramid");
      w = t.getWorld(); await w.world3d.whenReady();
      w.god = true; w.bossArena = true; w.nextBoss = w.script.bosses.length;
      w.walk.updateFlow(w.player.x, w.player.y);
      w.events.onDrop = () => { w.state = "playing"; };
    };

    await prepare();
    const osiris = w.spawnBoss("osiris", w.player.x - 50, w.player.y);
    const summon = w.bossBrain(osiris).skills[5];
    summon.run(w, osiris, { aim: () => w.player, rnd: () => .25 });
    const summons = w.enemies.filter(enemy => enemy !== osiris && !enemy.dead)
      .map(enemy => ({ id: enemy.def.id, level: enemy.def.level, spawnable: w.spawnable(enemy.x, enemy.y) }));
    // Exercise the existing story-arena restriction without changing production flags.
    Object.defineProperty(w, "noSummons", { get: () => true, configurable: true });
    const count = w.enemies.length;
    summon.run(w, osiris, { aim: () => w.player, rnd: () => .25 });
    const noSummonsRespected = w.enemies.length === count;

    const charges = [];
    // Run blocked and open casts sequentially: clipping must not mutate the
    // shared skill closure and shorten every subsequent charge.
    for (const blocked of [true, false]) {
      await prepare();
      let fixture;
      outer: for (let y = 5; y < w.walk.h - 5; y++) for (let x = 5; x < w.walk.w - 17; x++) {
        const a = { x: (x + .5) * 32, y: (y + .5) * 32 }, b = { x: a.x + 460, y: a.y };
        if (w.spawnable(a.x, a.y) && w.spawnable(b.x, b.y)
            && w.walk.lineClear(a.x, a.y, b.x, b.y) !== blocked) { fixture = { a, b }; break outer; }
      }
      if (!fixture) throw Error(`Missing ${blocked ? "blocked" : "open"} charge fixture`);
      Object.assign(w.player, fixture.b); w.walk.updateFlow(w.player.x, w.player.y);
      const boss = w.spawnBoss("deviling", fixture.a.x, fixture.a.y), skill = w.bossBrain(boss).skills[2];
      w.bossBrains.clear();
      const hits = [];
      w.hurtPlayer = (damage, enemy) => hits.push({ id: enemy?.def.id, damage,
        blocked: !w.walk.lineClear(enemy.x, enemy.y, w.player.x, w.player.y) });
      skill.run(w, boss, { aim: () => w.player, rnd: () => .25 });
      boss.busyUntil = w.time + 100;
      const positions = [];
      for (let i = 0; i < 34; i++) {
        w.tick(.05);
        positions.push({ x: boss.x, y: boss.y, walkable: w.walk.walkable(boss.x, boss.y),
          clearFromStart: w.walk.lineClear(fixture.a.x, fixture.a.y, boss.x, boss.y) });
      }
      charges.push({ blocked, fixture, hits, positions, distance: Math.hypot(boss.x - fixture.a.x, boss.y - fixture.a.y) });
    }

    await prepare();
    const [bossX, bossY] = w.walk.nearestWalkable(w.player.x - 500, w.player.y);
    const boss = w.spawnBoss("osiris", bossX, bossY);
    w.bossBrains.clear();
    const minion = w.spawnEnemy("mummy", 1, false, { x: w.player.x - 20, y: w.player.y });
    w.god = false; w.pickShieldUntil = 0; w.stats.revives = 0;
    w.hp = w.stats.maxHp;
    const fullHp = w.hp;
    w.hurtPlayer(10, undefined, true);
    const vulnerableDuringFight = w.hp < fullHp;
    w.hp = 1;
    window.__roGearDropRoll = 0;
    try {
      w.forceKill(boss);
      const beforeCountdown = w.closeAt;
      w.hurtPlayer(w.stats.maxHp + 100, minion, true);
      const sameFrameProtected = !w.player.dead && w.hp === 1;
      w.schedule(.2, () => w.hurtPlayer(w.stats.maxHp + 100, minion, true));
      for (let i = 0; i < 40; i++) w.tick(.05);
      const deadline = w.closeAt, minionsLeft = w.enemies.filter(enemy => !enemy.dead && !enemy.removed).length;
      const pending = () => w.pickups.filter(pickup => !pickup.dead && pickup.kind === "loot" && pickup.src === "osiris");
      const signature = () => pending().map(pickup => ({ ref: pickup.ref, quality: pickup.quality, src: pickup.src }))
        .sort((a, b) => a.ref - b.ref || a.quality - b.quality);
      const originalDrops = signature(), resumes = [];
      for (let i = 0; i < 2; i++) {
        const snapshot = JSON.parse(JSON.stringify(w.snapshot()));
        await prepare(snapshot);
        w.god = false; w.pickShieldUntil = 0; w.hp = 1;
        w.hurtPlayer(w.stats.maxHp + 100, undefined, true);
        resumes.push({ deadline: w.closeAt, drops: signature(), hp: w.hp, dead: w.player.dead });
        w.tick(.05);
      }
      for (const pickup of pending()) { w.collect(pickup, undefined, true); pickup.dead = true; }
      for (let i = 0; i < 400 && w.state !== "over"; i++) w.tick(.05);
      const saved = t.st("browser-test"), credited = JSON.stringify({ character: saved, stash: t.Pt(), achievements: t.achievements() });
      t.settle(true);
      const victory = { vulnerableDuringFight, beforeCountdown, sameFrameProtected, minionsLeft, deadline,
        originalDrops, resumes, state: w.state, wins: saved.record.wins, time: w.time,
        collected: w.runLoot.filter(item => item.src === "osiris").length,
        settledOnce: credited === JSON.stringify({ character: t.st("browser-test"), stash: t.Pt(), achievements: t.achievements() }) };
      return { summons, noSummonsRespected, charges, victory };
    } finally {
      delete window.__roGearDropRoll; t.close(); t.hideGameover();
      if (originalCharacter) t.io(originalCharacter);
      t.Yo(originalAccount); t.saveAchievements(originalAchievements);
    }
  });
  assert.equal(result.summons.length, 4);
  assert.ok(result.summons.every(enemy => enemy.id === "mummy" && enemy.level === 44 && enemy.spawnable));
  assert.ok(result.noSummonsRespected);
  for (const charge of result.charges) {
    assert.ok(charge.positions.every(position => position.walkable && position.clearFromStart), "ground charge crossed a wall");
    if (charge.blocked) {
      assert.equal(charge.hits.length, 0);
      assert.ok(charge.distance < 460);
    } else {
      assert.ok(charge.hits.length > 0, "open-ground charge stopped dealing damage");
      assert.ok(charge.hits.every(hit => !hit.blocked));
      assert.ok(Math.abs(charge.distance - 460) < 1, "a prior clipped charge changed the shared skill's range");
    }
  }
  const victory = result.victory;
  assert.ok(victory.vulnerableDuringFight);
  assert.equal(victory.beforeCountdown, -1);
  assert.ok(victory.sameFrameProtected);
  assert.equal(victory.minionsLeft, 0);
  assert.equal(victory.originalDrops.length, 2);
  for (const resume of victory.resumes) {
    assert.equal(resume.deadline, victory.deadline);
    assert.deepEqual(resume.drops, victory.originalDrops);
    assert.equal(resume.hp, 1);
    assert.equal(resume.dead, false);
  }
  assert.equal(victory.state, "over");
  assert.equal(victory.wins, 1);
  assert.equal(victory.collected, 2);
  assert.ok(victory.time >= victory.deadline && victory.time < victory.deadline + .1);
  assert.ok(victory.settledOnce);
  if (await page.locator("#npc-dialog").isVisible()) await page.locator("#npc-options button").last().click();
  return result;
}
