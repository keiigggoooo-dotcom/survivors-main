import assert from "node:assert/strict";

export async function verifyPyramidNativeCombat(page) {
  const navigation = await page.evaluate(async () => {
    const t = window.__roTest;
    t.close();
    await t.start(t.make("knight"), undefined, { ...t.An, bank: 1 }, "pyramid");
    const w = t.getWorld();
    await w.world3d.whenReady();
    w.god = true; w.bossArena = true;
    w.walk.updateFlow(w.player.x, w.player.y);
    let fixture;
    outer: for (let y = 4; y < w.walk.h - 4; y++) for (let x = 4; x < w.walk.w - 4; x++) {
      if (!w.walk.mask[y * w.walk.w + x] || w.walk.mask[y * w.walk.w + x + 1]
          || !w.walk.mask[y * w.walk.w + x + 2]) continue;
      const a = { x: (x + 1) * 32 - .25, y: (y + .5) * 32 };
      const b = { x: (x + 2) * 32 + .25, y: (y + .5) * 32 };
      if (!w.spawnable(a.x, a.y) || !w.spawnable(b.x, b.y) || w.walk.lineClear(a.x, a.y, b.x, b.y)) continue;
      Object.assign(w.player, b); w.walk.updateFlow(b.x, b.y);
      if (w.walk.pathTo(a.x, a.y, b.x, b.y)?.length > 1 && w.walk.flowDir(a.x, a.y)) {
        fixture = { a, b }; break outer;
      }
    }
    if (!fixture) throw Error("No close-wall fixture in the real Pyramid collision map");
    const clearEnemies = () => {
      for (const enemy of w.enemies) enemy.setState("dead");
      w.bosses = []; w.bossBrains.clear();
    };
    const hits = [], results = [];
    w.hurtPlayer = (damage, enemy) => hits.push({ id: enemy.def.id, damage,
      blocked: !w.walk.lineClear(enemy.x, enemy.y, w.player.x, w.player.y) });
    for (const id of ["mummy", "ancient_mummy", "isis", "matyr", "mimic"]) {
      clearEnemies();
      const enemy = w.spawnEnemy(id, 1, false, fixture.a);
      enemy.speedMult = 0; enemy.attackCd = 0;
      const before = hits.length;
      for (let i = 0; i < 35; i++) { w.time += .05; w.updateEnemies(.05, 50); }
      const throughWall = hits.length - before;
      // A clear contact hit still works; the fix must not disable melee damage.
      Object.assign(w.player, { x: fixture.a.x - 4, y: fixture.a.y });
      enemy.attackCd = 0;
      const positiveBefore = hits.length;
      w.time += .05; w.updateEnemies(.05, 50);
      results.push({ id, throughWall, clearContact: hits.length - positiveBefore });
      Object.assign(w.player, fixture.b);
    }
    const chases = [];
    for (const id of ["mummy", "ancient_mummy", "isis", "matyr", "mimic", "ghostring", "deviling", "osiris"]) {
      clearEnemies();
      Object.assign(w.player, fixture.b); w.walk.updateFlow(fixture.b.x, fixture.b.y);
      const enemy = t.Xe[id].boss ? w.spawnBoss(id, fixture.a.x, fixture.a.y) : w.spawnEnemy(id, 1, false, fixture.a);
      // Isolate ordinary chase movement from teleport/leap skills and random casts.
      w.bossBrains.clear();
      const before = w.walk.dist[w.walk.cellOf(enemy.x, enemy.y)];
      for (let i = 0; i < 200; i++) { w.time += .05; w.updateEnemies(.05, 50); }
      chases.push({ id, moved: Math.hypot(enemy.x - fixture.a.x, enemy.y - fixture.a.y), before,
        after: w.walk.dist[w.walk.cellOf(enemy.x, enemy.y)],
        walkable: w.walk.walkable(enemy.x, enemy.y),
        lineClear: w.walk.lineClear(enemy.x, enemy.y, w.player.x, w.player.y) });
    }
    const corners = [];
    const legacy = new w.walk.constructor(w.walk.w, w.walk.h, w.walk.mask);
    for (let y = 1; y < w.walk.h - 1; y++) for (let x = 1; x < w.walk.w - 1; x++) {
      const nw = w.walk.mask[y * w.walk.w + x], ne = w.walk.mask[y * w.walk.w + x + 1];
      const sw = w.walk.mask[(y + 1) * w.walk.w + x], se = w.walk.mask[(y + 1) * w.walk.w + x + 1];
      if (!(nw && se && !ne && !sw) && !(ne && sw && !nw && !se)) continue;
      const a = { x: (x + 1) * 32 + (nw ? -.25 : .25), y: (y + 1) * 32 - .25 };
      const b = { x: (x + 1) * 32 + (nw ? .25 : -.25), y: (y + 1) * 32 + .25 };
      const cell = p => w.walk.cellOf(p[0], p[1]);
      corners.push({ a, b, forward: w.walk.resolve(a.x, a.y, b.x, b.y),
        swept: w.walk.resolveSwept(a.x, a.y, b.x, b.y),
        reverse: w.walk.resolveSwept(b.x, b.y, a.x, a.y),
        lineClear: w.walk.lineClear(a.x, a.y, b.x, b.y),
        pathLength: w.walk.pathTo(a.x, a.y, b.x, b.y)?.length,
        otherStage: legacy.resolveSwept(a.x, a.y, b.x, b.y),
        cellA: w.walk.cellOf(a.x, a.y), cellB: w.walk.cellOf(b.x, b.y) });
      const last = corners.at(-1);
      Object.assign(last, { forwardCell: cell(last.forward), sweptCell: cell(last.swept), reverseCell: cell(last.reverse) });
    }
    t.close();
    return { fixture, contacts: results, chases, corners, blockedHits: hits.filter(hit => hit.blocked) };
  });
  for (const contact of navigation.contacts) {
    assert.equal(contact.throughWall, 0, `${contact.id} damaged the player through a wall`);
    assert.equal(contact.clearContact, 1, `${contact.id} lost its valid contact attack`);
  }
  assert.deepEqual(navigation.blockedHits, []);
  for (const chase of navigation.chases) {
    assert.ok(chase.moved > 1, `${chase.id} stayed stuck beside a close wall`);
    assert.ok(chase.walkable && (chase.lineClear || chase.after < chase.before), `${chase.id} failed to follow the walkable route`);
  }
  assert.equal(navigation.corners.length, 9, "all nine zero-width wall corners must be covered");
  for (const corner of navigation.corners) {
    // Wall clearance may move the actor away from the corner, but never into the other cell.
    assert.equal(corner.forwardCell, corner.cellA);
    assert.equal(corner.sweptCell, corner.cellA);
    assert.equal(corner.reverseCell, corner.cellB);
    for (const point of [corner.forward, corner.swept, corner.reverse]) {
      assert.ok(point[0] % 32 >= 15.99 && point[0] % 32 <= 16.01 && point[1] % 32 >= 15.99 && point[1] % 32 <= 16.01,
        `an actor beside a zero-width corner keeps half a cell from both walls: ${point}`);
    }
    assert.equal(corner.lineClear, false);
    assert.ok(corner.pathLength > 1, "click-to-move must use the real corridor");
    assert.deepEqual(corner.otherStage, [corner.b.x, corner.b.y], "ordinary maps retain their existing collision policy");
  }

  const loot = await page.evaluate(async () => {
    const t = window.__roTest;
    await t.start(t.make("knight"), undefined, { ...t.An, bank: 1 }, "pyramid");
    const w = t.getWorld();
    await w.world3d.whenReady();
    w.god = true; w.bossArena = true;
    w.walk.updateFlow(w.player.x, w.player.y);
    const sources = { mummy: "zombie", ancient_mummy: "skel_soldier", isis: "orc_skeleton", matyr: "baby_desert_wolf", mimic: "skel_archer" };
    const results = [];
    window.__roGearDropRoll = 0;
    try {
      for (const [id, source] of Object.entries(sources)) {
        w.mobLoot = 0;
        const start = w.pickups.length, before = w.runLoot.length;
        const enemy = w.spawnEnemy(id, 1, false, { x: w.player.x - 40, y: w.player.y });
        w.forceKill(enemy);
        const drops = w.pickups.slice(start).filter(drop => drop.kind === "loot" && drop.src === id);
        const after = w.pickups.length;
        w.forceKill(enemy);
        if (w.pickups.length !== after) throw Error(`Duplicate death rewards from ${id}`);
        for (const drop of drops) {
          if (!t.Ae[drop.ref]) throw Error(`Unregistered ${id} item: ${drop.ref}`);
          w.collect(drop, undefined, true); drop.dead = true;
        }
        results.push({ id, table: t.gearDrops[id], sourceTable: t.gearDrops[source],
          dropped: drops.map(drop => drop.ref), collected: w.runLoot.slice(before).map(item => item.id) });
      }
      w.mobLoot = 1e6;
      const start = w.pickups.length;
      w.forceKill(w.spawnEnemy("mummy", 1, false, { x: w.player.x - 40, y: w.player.y }));
      return { monsters: results, exceededCap: w.pickups.slice(start).some(drop => drop.kind === "loot") };
    } finally {
      delete window.__roGearDropRoll; t.close();
    }
  });
  for (const enemy of loot.monsters) {
    assert.deepEqual(enemy.table, enemy.sourceTable, `${enemy.id} gear rates differ from its previous wave role`);
    assert.ok(enemy.dropped.length > 0, `${enemy.id} still has no equipment rewards`);
    assert.deepEqual(enemy.collected, enemy.dropped);
  }
  assert.equal(loot.exceededCap, false);
  return { navigation, loot };
}
