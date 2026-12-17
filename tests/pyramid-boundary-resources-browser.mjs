import assert from "node:assert/strict";

export async function verifyPyramidBoundaryResources(page) {
  const result = await page.evaluate(async () => {
    const t = window.__roTest, originalCharacter = structuredClone(t.st("browser-test"));
    const originalAccount = structuredClone(t.Pt()), originalAchievements = structuredClone(t.achievements());
    const camera = { yaw: t.camera.yaw, targetYaw: t.camera.targetYaw };
    let w;
    const prepare = async (snapshot, stage = "pyramid") => {
      t.close();
      await t.start(snapshot ? t.st("browser-test") : t.make("knight"), snapshot, { ...t.An, bank: 1 }, stage);
      w = t.getWorld(); await w.world3d.whenReady();
      w.god = true; w.bossArena = true;
      w.walk?.updateFlow(w.player.x, w.player.y);
      w.events.onDrop = () => { w.state = "playing"; };
      w.events.onLoot = () => {};
    };
    try {
      await prepare();
      const points = [];
      for (let y = 0; y < w.walk.h; y++) for (let x = 0; x < w.walk.w; x++) {
        if (w.walk.mask[y * w.walk.w + x]) points.push({ x: (x + .5) * 32, y: (y + .5) * 32 });
      }
      const inside = point => point.x > w.bounds.x0 && point.x < w.bounds.x1 && point.y > w.bounds.y0 && point.y < w.bounds.y1;
      const playable = points.filter(point => inside(point) && w.spawnable(point.x, point.y)).length;
      const routes = [];
      for (const target of [{ x: 464, y: 464 }, { x: 6064, y: 464 }, { x: 464, y: 6064 }, { x: 6064, y: 6064 }]) {
        const point = points.reduce((best, point) => Math.hypot(point.x - target.x, point.y - target.y)
          < Math.hypot(best.x - target.x, best.y - target.y) ? point : best);
        w.moveTo(point.x, point.y);
        const path = w.movePath;
        routes.push({ target: point, steps: path?.length ?? 0, staysInside: !!path?.every(inside),
          reachesTarget: !!path?.length && Math.hypot(path.at(-1).x - point.x, path.at(-1).y - point.y) < 1 });
      }
      const bounds = { area: { ...w.bounds }, expectedWidth: w.map.width * 64, expectedHeight: w.map.height * 64,
        walkable: points.length, playable, routes };
      await prepare(undefined, "prontera");
      bounds.ordinaryInset = [w.bounds.x0, w.bounds.y0];

      await prepare();
      let fixture;
      outer: for (let y = 5; y < w.walk.h - 5; y++) for (let x = 5; x < w.walk.w - 5; x++) {
        const a = { x: (x + 1) * 32 - .25, y: (y + .5) * 32 }, b = { x: (x + 2) * 32 + .25, y: a.y };
        if (w.spawnable(a.x, a.y) && w.spawnable(b.x, b.y) && !w.walk.lineClear(a.x, a.y, b.x, b.y)) { fixture = { a, b }; break outer; }
      }
      if (!fixture) throw Error("No fast-movement wall fixture");
      t.camera.yaw = t.camera.targetYaw = 0;
      const distance = fixture.b.x - fixture.a.x;
      // Reproduce a movement buff stack whose normal frame crosses a full cell.
      w.stats.speedMult = distance / (w.classDef.speed * t.movementScale * .05);
      Object.assign(w.player, fixture.a); w.movePath = null;
      w.keys.add("d"); w.tick(.05); w.keys.clear();
      const movement = { distance, crossedWall: !w.walk.lineClear(fixture.a.x, fixture.a.y, w.player.x, w.player.y),
        walkable: w.walk.walkable(w.player.x, w.player.y) };
      const start = { x: (w.map.start[0] + .5) * 32, y: (w.map.start[1] + .5) * 32 };
      Object.assign(w.player, start); w.movePath = null;
      const target = { x: start.x + distance / 2, y: start.y };
      w.moveTo(target.x, target.y);
      for (let i = 0; i < 10; i++) w.tick(.05);
      movement.clickDistance = Math.hypot(w.player.x - target.x, w.player.y - target.y);
      movement.remainingWaypoints = w.movePath?.length ?? 0;
      const open = points.find(point => w.spawnable(point.x, point.y) && w.walk.lineClear(point.x, point.y, point.x + distance, point.y));
      if (!open) throw Error("No open movement fixture");
      Object.assign(w.player, open); w.movePath = null;
      w.keys.add("d"); w.tick(.05); w.keys.clear();
      movement.openDistance = Math.hypot(w.player.x - open.x, w.player.y - open.y);

      await prepare();
      const [x, y] = w.walk.nearestReachable(w.player.x - 500, w.player.y);
      for (const [kind, value] of [["gem_blue", 2], ["gem_yellow", 8], ["gem_red", 21], ["zeny", 37]]) w.dropPickup(kind, x, y, value);
      for (const [kind, value] of [["meat", 20], ["magnet", 0]]) w.dropPickup(kind, w.player.x + 40, w.player.y - 20, value);
      w.dropPickup("loot", x, y, 0, 2212, 0, "mummy");
      w.vacuum(); w.updatePickups(.001);
      const signature = () => w.pickups.filter(pickup => !pickup.dead).map(pickup => ({ kind: pickup.kind,
        value: pickup.value, magnet: pickup.magnet, vacuum: pickup.vacuum, ref: pickup.ref, quality: pickup.quality ?? null,
        src: pickup.src ?? "" })).sort((a, b) => a.kind.localeCompare(b.kind));
      const before = signature(), resumes = [];
      let snapshot = JSON.parse(JSON.stringify(w.snapshot()));
      const oldSave = structuredClone(snapshot);
      oldSave.pickups = oldSave.pickups.filter(pickup => pickup.kind === "loot");
      for (const pickup of oldSave.pickups) { delete pickup.magnet; delete pickup.vacuum; }
      for (let i = 0; i < 3; i++) {
        await prepare(snapshot); resumes.push(signature());
        snapshot = JSON.parse(JSON.stringify(w.snapshot()));
      }
      const oldZeny = w.zeny;
      let experience = 0;
      // Observe collection amounts without opening an unrelated level-up modal.
      w.gainExp = value => { experience += value; };
      for (let i = 0; i < 40 && w.pickups.length; i++) w.tick(.05);
      const collection = { experience, zeny: w.zeny - oldZeny, remaining: w.pickups.length,
        gear: w.runLoot.filter(item => item.id === 2212 && item.src === "mummy").length };
      await prepare(JSON.parse(JSON.stringify(w.snapshot())));
      collection.afterResume = { remaining: w.pickups.length, zeny: w.zeny - oldZeny,
        gear: w.runLoot.filter(item => item.id === 2212 && item.src === "mummy").length };
      await prepare(oldSave);
      const legacy = { pickups: w.pickups.length, kind: w.pickups[0]?.kind, magnet: w.pickups[0]?.magnet, vacuum: w.pickups[0]?.vacuum };
      return { bounds, movement, resources: { before, resumes, collection, legacy } };
    } finally {
      Object.assign(t.camera, camera);
      t.close(); t.hideGameover();
      if (originalCharacter) t.io(originalCharacter);
      t.Yo(originalAccount); t.saveAchievements(originalAchievements);
    }
  });
  assert.deepEqual(result.bounds.area, { x0: 0, y0: 0, x1: result.bounds.expectedWidth, y1: result.bounds.expectedHeight });
  assert.equal(result.bounds.playable, result.bounds.walkable);
  assert.equal(result.bounds.walkable, 27829);
  assert.deepEqual(result.bounds.ordinaryInset, [448, 448]);
  for (const route of result.bounds.routes) assert.ok(route.steps && route.staysInside && route.reachesTarget);
  assert.ok(result.movement.walkable && !result.movement.crossedWall);
  assert.ok(result.movement.clickDistance < 1e-6);
  assert.equal(result.movement.remainingWaypoints, 0);
  assert.ok(Math.abs(result.movement.openDistance - result.movement.distance) < 1e-6);
  const resources = result.resources;
  assert.equal(resources.before.length, 7);
  for (const resume of resources.resumes) assert.deepEqual(resume, resources.before);
  assert.equal(resources.collection.experience, 31);
  assert.equal(resources.collection.zeny, resources.before.find(pickup => pickup.kind === "zeny").value);
  assert.equal(resources.collection.remaining, 0);
  assert.equal(resources.collection.gear, 1);
  assert.deepEqual(resources.collection.afterResume, { remaining: 0, zeny: resources.collection.zeny, gear: 1 });
  assert.deepEqual(resources.legacy, { pickups: 1, kind: "loot", magnet: false, vacuum: false });
  return result;
}
