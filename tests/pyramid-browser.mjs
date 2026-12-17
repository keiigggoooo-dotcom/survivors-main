import assert from "node:assert/strict";

export async function verifyPyramid(page) {
  const setup = await page.evaluate(async () => {
    const t = window.__roTest;
    t.close();
    t.pyramidReady = async () => {
      const w = t.getWorld();
      await w.world3d.whenReady();
      w.god = true;
      // Confirm pickup reveals without waiting for real-time UI animations
      // during the synchronous simulation; collection and rewards stay real.
      w.events.onDrop = () => { w.state = "playing"; };
      return w;
    };
    const stage = t.stage("pyramid"), index = t.We.findIndex(s => s.id === "pyramid");
    const c = t.make("knight"), gate = gs => t.Ym(c, index, gs);
    const prerequisite = t.stage("goblin_throne").bosses.at(-1).id;
    const lockedWithoutMvp = !gate(370).unlocked;
    c.mvpsDefeated = ["goblin_king"];
    const campBossInsufficient = !gate(370).unlocked;
    c.mvpsDefeated = [prerequisite];
    const lockedBelowGs = !gate(369).unlocked, unlockedAtGs = gate(370).unlocked;
    t.io(c);
    await t.start(c, undefined, { ...t.An, bank: 1 }, "pyramid");
    const w = await t.pyramidReady();
    return { map: w.map.name, walkable: !!w.walk, runLength: stage.runLength,
      schedule: stage.bosses.map(b => ({ id: b.id, t: b.t })),
      lockedWithoutMvp, campBossInsufficient, lockedBelowGs, unlockedAtGs };
  });
  assert.equal(setup.map, "pyramid");
  assert.ok(setup.walkable);
  assert.equal(setup.runLength, 720);
  assert.deepEqual(setup.schedule, [
    { id: "ghostring", t: 180 }, { id: "deviling", t: 360 }, { id: "osiris", t: 540 },
  ]);
  for (const key of ["lockedWithoutMvp", "campBossInsufficient", "lockedBelowGs", "unlockedAtGs"]) assert.ok(setup[key], key);

  // Advance the actual game clock and spawn schedule in small batches. The
  // player is invulnerable; bosses, waves, skills and collisions run normally.
  const samples = [];
  async function advanceTo(until) {
    let time = await page.evaluate(() => window.__roTest.getWorld().time);
    while (time < until) {
      const sample = await page.evaluate(until => {
        const w = window.__roTest.getWorld(), from = w.time;
        for (let i = 0; i < 600 && w.time < until; i++) {
          if (w.state !== "playing") throw Error(`Pyramid stopped at ${w.time}: ${w.state}`);
          w.tick(.05);
        }
        if (w.time <= from) throw Error("Pyramid clock did not advance");
        const mobs = w.enemies.filter(e => !e.dead && !e.def.boss);
        return { time: w.time, timeUp: w.timeUp, meteorsOn: w.meteorsOn,
          bosses: w.bosses.map(b => b.def.id), mobs: mobs.length,
          mobKinds: [...new Set(mobs.map(e => e.def.id))] };
      }, until);
      samples.push(sample);
      time = sample.time;
    }
  }

  const resumes = [];
  for (const { id, t: at } of setup.schedule) {
    await advanceTo(at - .1);
    assert.equal(await page.evaluate(id => window.__roTest.getWorld().bosses.some(b => b.def.id === id), id), false, `${id} spawned early`);
    await advanceTo(at + 1);
    const resume = await page.evaluate(async id => {
      const t = window.__roTest, w = t.getWorld();
      if (!w.bosses.some(b => b.def.id === id)) throw Error(`Scheduled boss did not spawn: ${id}`);
      const stats = game => game.bosses.map(b => ({ id: b.def.id, level: b.def.level,
        damage: b.damage, hp: b.hp, maxHp: b.maxHp, x: b.x, y: b.y,
        walkable: game.walk.walkable(b.x,b.y), reachable: game.walk.reachable(b.x,b.y) }));
      const before = stats(w), timeUp = w.timeUp, snapshot = JSON.parse(JSON.stringify(w.snapshot()));
      if (id === "osiris") {
        // Reproduce a battle saved by the old two-minute MVP timer.
        delete snapshot.mvpTime;
        snapshot.mvpUntil -= 60;
      }
      const c = t.st("browser-test");
      t.close();
      await t.start(c, snapshot, { ...t.An, bank: 1 }, "pyramid");
      const restored = await t.pyramidReady();
      let migratedSnapshot;
      if (id === "osiris") {
        migratedSnapshot = JSON.parse(JSON.stringify(restored.snapshot()));
        if (migratedSnapshot.mvpTime !== 180) throw Error("Pyramid save did not record the migrated timer");
        t.close();
        await t.start(c, migratedSnapshot, { ...t.An, bank: 1 }, "pyramid");
        await t.pyramidReady();
      }
      const current = t.getWorld();
      return { id, before, after: stats(current), timeUp, restoredTimeUp: current.timeUp,
        legacyDeadline: id === "osiris" ? snapshot.mvpUntil : undefined,
        migratedDeadline: migratedSnapshot?.mvpUntil,
        nextBoss: current.nextBoss, savedNextBoss: snapshot.nextBoss };
    }, id);
    const combatStats = ({ x,y,walkable,reachable,...stats }) => stats;
    assert.deepEqual(resume.after.map(combatStats), resume.before.map(combatStats), `${id} resume changed live boss stats`);
    for (let i=0;i<resume.after.length;i++) {
      const before = resume.before[i], after = resume.after[i];
      assert.ok(after.walkable && after.reachable, `${after.id} resumed outside reachable ground`);
      if (before.walkable && before.reachable) assert.deepEqual([after.x,after.y], [before.x,before.y]);
      assert.equal(after.level, { ghostring:44,deviling:44,osiris:44 }[after.id]);
    }
    assert.equal(resume.restoredTimeUp, resume.timeUp, `${id} resume changed the deadline`);
    if (id === "osiris") assert.ok(Math.abs(resume.timeUp - setup.runLength) < .1, "Osiris must have three minutes before timeout");
    assert.equal(resume.nextBoss, resume.savedNextBoss);
    resumes.push(resume);
  }
  await advanceTo(719);
  assert.equal(samples.at(-1).meteorsOn, false, "Pyramid timed out before twelve minutes");
  await advanceTo(720.2);
  assert.equal(samples.at(-1).meteorsOn, true, "Pyramid must apply timeout pressure after twelve minutes");
  assert.ok(samples.some(s => s.mobs > 0));
  for (const { id } of setup.schedule) assert.ok(samples.some(s => s.bosses.includes(id)), id);

  const ending = await page.evaluate(() => {
    const t = window.__roTest, w = t.getWorld();
    for (const boss of w.bosses) {
      const [x, y] = w.walk.nearestWalkable(boss.x, boss.y);
      if (!Number.isFinite(boss.x) || !Number.isFinite(boss.y)
          || Math.hypot(x - boss.x, y - boss.y) > 90) throw Error(`Boss left pyramid: ${boss.def.id}`);
    }
    const osiris = w.bosses.find(b => b.def.id === "osiris");
    const skills = w.bossBrain(osiris).skills.length;
    // Only the isolated response's gear roll is overridden, so every test run
    // exercises Osiris's two real loot rolls and the normal collect/settle path.
    window.__roGearDropRoll = 0;
    try {
      for (const boss of [...w.bosses]) w.forceKill(boss);
      const drops = w.pickups.filter(p => !p.dead && p.kind === "loot" && p.src === "osiris");
      if (drops.length !== 2) throw Error(`Osiris should drop two gear rolls, got ${drops.length}`);
      for (const drop of drops) {
        if (!t.Ae[drop.ref]) throw Error(`Undefined Osiris loot: ${drop.ref}`);
        w.collect(drop, undefined, true);
        drop.dead = true;
      }
      const osirisLoot = w.runLoot.filter(item => item.src === "osiris").map(item => item.id);
      const before = t.Pt().inventory.map(item => item.uid);
      // Repeated death notifications must not produce extra loot.
      const count = w.pickups.length;
      w.forceKill(osiris);
      if (w.pickups.length !== count) throw Error("Osiris awarded duplicate death loot");
      for (let i = 0; i < 1000 && w.state !== "over"; i++) w.tick(.05);
      if (w.state !== "over") throw Error(`Pyramid did not finish: ${w.state}, time ${w.time}, closeAt ${w.closeAt}`);
      const loot = w.runLoot.map(item => item.id);
      const character = t.st("browser-test"), achievements = t.achievements();
      const credited = JSON.stringify({ stash: t.Pt(), character, achievements });
      t.settle(true);
      if (JSON.stringify({ stash: t.Pt(), character: t.st("browser-test"), achievements: t.achievements() }) !== credited) {
        throw Error("Repeated pyramid settlement duplicated rewards");
      }
      w.renderWorld();
      return { skills, loot, osirisLoot, newItems: t.Pt().inventory.filter(item => !before.includes(item.uid)).map(item => item.itemId),
        cleared: character.stagesCleared?.includes("pyramid"), defeated: character.mvpsDefeated?.includes("osiris"),
        achievementClear: achievements.stages.includes("pyramid"),
        kills: Object.fromEntries(["ghostring", "deviling", "osiris"].map(id => [id, achievements.kills[id] ?? 0])),
        wins: character.record.wins, finishTime: w.time };
    } finally {
      window.__roGearDropRoll = undefined;
    }
  });
  assert.equal(ending.skills, 6);
  assert.equal(ending.osirisLoot.length, 2);
  assert.deepEqual(ending.newItems.sort(), ending.loot.sort());
  assert.ok(ending.cleared && ending.defeated && ending.achievementClear);
  for (const { id } of setup.schedule) assert.equal(ending.kills[id], 1);
  assert.equal(ending.wins, 1);
  return { ...setup, samples, resumes, ending };
}
