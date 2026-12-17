import assert from "node:assert/strict";

// Dash and leap skills used to place the player on the far side of a thin
// Pyramid wall when their target stood behind it. Cast each one in the real
// game loop beside a wall with its targets beyond it.
export async function verifyPyramidDashWalls(page) {
  const results = await page.evaluate(async () => {
    const t = window.__roTest, original = structuredClone(t.st("browser-test"));
    const dashes = [["knight", "charge_attack"], ["crusader", "shield_charge"], ["star_gladiator", "new_moon_kick"]];
    const out = [];
    try {
      for (const [job, skill] of dashes) {
        t.close();
        await t.start(t.make(job), undefined, { ...t.An, bank: 1 }, "pyramid");
        const w = t.getWorld(); await w.world3d.whenReady();
        w.god = true; w.bossArena = true; w.nextBoss = w.script.bosses.length;
        w.events.onDrop = () => { w.state = "playing"; };
        const walk = w.walk, mask = (x, y) => walk.mask[y * walk.w + x];
        walk.updateFlow(w.player.x, w.player.y);
        // A straight, two-cell wall with open floor on both sides, three cells wide.
        const spots = [];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          outer: for (let gy = 12; gy < walk.h - 12; gy++) for (let gx = 12; gx < walk.w - 12; gx++) {
            const at = (k, s = 0) => mask(gx + dx * k + dy * s, gy + dy * k + dx * s);
            let ok = true;
            for (const s of [-1, 0, 1]) for (let k = -2; k <= 7; k++) if (!!at(k, s) !== !(k === 1 || k === 2)) ok = false;
            if (ok && walk.reachable((gx + .5) * 32, (gy + .5) * 32)) { spots.push({ gx, gy, dx, dy }); break outer; }
          }
        }
        for (const spot of spots) {
          for (const enemy of w.enemies) { enemy.dead = true; enemy.removed = true; }
          w.enemies = []; w.weapons = []; w.addWeapon(skill);
          const start = { x: (spot.gx + .5) * 32, y: (spot.gy + .5) * 32 };
          Object.assign(w.player, start); walk.updateFlow(start.x, start.y);
          for (let k = 4; k <= 6; k++) {
            const enemy = w.spawnEnemy("mummy", 1, false, { x: (spot.gx + spot.dx * k + .5) * 32, y: (spot.gy + spot.dy * k + .5) * 32 });
            enemy.hp = enemy.maxHp = 1e9; enemy.speedMult = 0;
          }
          w.rebuildGrid?.();
          const weapon = w.weapons.find(entry => entry.id === skill);
          let crossed = false, previous = { ...start }, cast = 0;
          for (let tick = 0; tick < 40; tick++) {
            if (tick === 0) weapon.timer = 0;
            const before = weapon.casts ?? 0;
            w.state = "playing"; w.tick(.05);
            if ((weapon.casts ?? 0) > before || weapon.timer > 1) cast++;
            const p = w.player;
            if (!walk.walkable(p.x, p.y) || !walk.lineClear(previous.x, previous.y, p.x, p.y)) crossed = true;
            previous = { x: p.x, y: p.y };
          }
          const p = w.player;
          const side = (p.x - start.x) * spot.dx + (p.y - start.y) * spot.dy;
          out.push({ job, skill, dir: [spot.dx, spot.dy], cast: cast > 0, crossed, side });
        }
      }
    } finally {
      t.close(); t.hideGameover();
      if (original) t.io(original);
    }
    return out;
  });
  assert.equal(results.length, 12, "every dash must be checked against walls in all four directions");
  for (const result of results) {
    assert.ok(result.cast, `${result.skill} did not fire`);
    assert.ok(!result.crossed, `${result.skill} moved the player through a wall: ${JSON.stringify(result)}`);
    assert.ok(result.side < 32, `${result.skill} left the player beyond the wall: ${JSON.stringify(result)}`);
  }
  return results;
}
