import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

export async function verifyPyramidAssets(page) {
  const report = await page.evaluate(async () => {
    const t = window.__roTest;
    t.close();
    await t.start(t.make("knight"), undefined, { ...t.An, bank: 1 }, "pyramid");
    const w = t.getWorld();
    await w.world3d.whenReady();
    const effect = t.scene().sheet("fx_pyramid_blackbubble");
    if (!effect.loaded) throw Error("Native Pyramid effect was not preloaded");
    if (w.gloom || w.script.mood) throw Error("Pyramid still applies a custom atmosphere");
    w.god = true; w.bossArena = true;
    w.events.onAnnounce = () => {};
    const ids = ["mummy", "ancient_mummy", "isis", "matyr", "mimic", "osiris"];
    const monsters = [];
    for (const [index, id] of ids.entries()) {
      const sheet = t.scene().sheet(id);
      await sheet.load();
      const [x, y] = w.walk.nearestWalkable(w.player.x + (index % 3 - 1) * 140, w.player.y - 80 + Math.floor(index / 3) * 160);
      const enemy = id === "osiris" ? w.spawnBoss(id, x, y) : w.spawnEnemy(id, 1, false, { x, y });
      if (!enemy) throw Error(`Native monster failed to spawn: ${id}`);
      for (const state of ["walk", "attack", "hurt", "die", "idle"]) enemy.setState(state);
      // Keep all six specimens visible while the real UI gets its first frames.
      enemy.hp = enemy.maxHp = 1e8;
      enemy.speedMult = 0;
      w.bossBrains.delete(enemy);
      monsters.push({ id, url: sheet.url, loaded: sheet.loaded, actions: Object.keys(sheet.actions), name: t.translate(enemy.def.name) });
    }
    w.tick(.05);
    w.renderWorld();
    await w.world3d.whenReady();
    w.renderWorld();
    t.app.render();
    return { width: w.map.width, height: w.map.height, walkW: w.walk.w, walkH: w.walk.h,
      nativeEffect: { url: effect.url, loaded: effect.loaded },
      nativeMinimap: w.map.minimapSource, customAtmosphere: !!w.gloom,
      start: w.map.start, player: { x: w.player.x, y: w.player.y }, models: w.map.models.instances.length,
      startWalkable: w.walk.walkable(w.player.x, w.player.y), monsters };
  });
  assert.deepEqual([report.width, report.height, report.walkW, report.walkH], [102, 102, 204, 204]);
  assert.equal(report.models, 553);
  assert.ok(report.nativeEffect.loaded);
  assert.ok(report.nativeEffect.url.endsWith("/sprites/pyramid/fx_pyramid_blackbubble.png"));
  assert.equal(report.customAtmosphere, false);
  assert.ok(report.startWalkable);
  assert.deepEqual([report.player.x, report.player.y], report.start.map(value => (value + .5) * 32));
  for (const monster of report.monsters) {
    assert.ok(monster.loaded);
    assert.ok(monster.url.endsWith(`/sprites/pyramid/${monster.id}.png`));
    assert.ok(["idle", "walk", "attack", "hurt", "die"].every(state => monster.actions.includes(state)));
  }
  await page.evaluate(() => window.__roTest.app.ticker.start());
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const t = window.__roTest; t.app.ticker.stop(); t.getWorld().renderWorld(); t.app.render();
  });
  await page.screenshot({ path: fileURLToPath(new URL("../test-results/pyramid-native-desktop.png", import.meta.url)) });
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => {
    const t = window.__roTest, w = t.getWorld();
    w.world3d.fitSize(); w.renderWorld(); await w.world3d.whenReady(); w.renderWorld(); t.app.render();
  });
  await page.screenshot({ path: fileURLToPath(new URL("../test-results/pyramid-native-mobile.png", import.meta.url)) });
  await page.setViewportSize(viewport);

  report.legacyResume = await page.evaluate(async () => {
    const t = window.__roTest;
    t.close();
    const c = t.make("knight");
    await t.start(c, undefined, { ...t.An, bank: 1 }, "pyramid");
    let w = t.getWorld();
    await w.world3d.whenReady();
    w.time = 195; w.nextBoss = 1;
    const boss = w.spawnBoss("ghostring", w.player.x - 80, w.player.y);
    boss.hp = Math.floor(boss.maxHp * .42);
    const saved = JSON.parse(JSON.stringify(w.snapshot()));
    // Old recolored-sewer saves can lie beyond the real 6F map boundary.
    saved.player.x = 8400; saved.player.y = 8400;
    saved.bosses[0].x = 8300; saved.bosses[0].y = 8300;
    t.close();
    await t.start(t.st(c.id), saved, { ...t.An, bank: 1 }, "pyramid");
    w = t.getWorld();
    await w.world3d.whenReady();
    const restored = w.bosses.find(enemy => enemy.def.id === "ghostring");
    const result = { time: w.time, nextBoss: w.nextBoss, hp: restored.hp, savedHp: saved.bosses[0].hp,
      playerWalkable: w.walk.walkable(w.player.x, w.player.y),
      bossReachable: w.walk.reachable(restored.x, restored.y),
      playerInBounds: w.player.x < w.map.width * 64 && w.player.y < w.map.height * 64 };
    t.close();
    return result;
  });
  assert.equal(report.legacyResume.time, 195);
  assert.equal(report.legacyResume.nextBoss, 1);
  assert.equal(report.legacyResume.hp, report.legacyResume.savedHp);
  assert.ok(report.legacyResume.playerWalkable && report.legacyResume.playerInBounds && report.legacyResume.bossReachable);
  return report;
}
