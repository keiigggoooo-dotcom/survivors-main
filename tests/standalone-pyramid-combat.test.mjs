import test from "node:test";
import assert from "node:assert/strict";
import { canPyramidMeleeHit, canPyramidStep, pyramidClearance, keepPyramidPlayerOnSide, registerPyramidGearDrops, PYRAMID_GEAR_SOURCES,
  pyramidSummonId, pyramidChargeDistance, pyramidLootProtected, capturePyramidResource, restorePyramidResource, pyramidMoveDistance } from "../ro-survivors-frontend-2026-12-02/standalone-pyramid.js";

test("Pyramid contact attacks require clear terrain, even at touching distance", () => {
  const enemy = { x: 31.75, y: 16 }, player = { x: 64.25, y: 16 };
  const calls = [], game = { stageId: "pyramid", walk: { lineClear(...args) { calls.push(args); return false; } } };
  assert.equal(canPyramidMeleeHit(game, enemy, player), false);
  assert.deepEqual(calls, [[31.75, 16, 64.25, 16]]);
  game.walk.lineClear = () => true;
  assert.equal(canPyramidMeleeHit(game, enemy, player), true);
});

test("Pyramid contact rules preserve ordinary stages and maps without collision", () => {
  const walk = { lineClear() { assert.fail("Other stages retain their existing melee rules"); } };
  assert.equal(canPyramidMeleeHit({ stageId: "payon", walk }, {}, {}), true);
  assert.equal(canPyramidMeleeHit({ stageId: "pyramid", walk: null }, {}, {}), true);
});

test("diagonal movement requires clear adjoining cells rather than slipping through a wall corner", () => {
  const cells = new Set(["0,0", "1,1"]);
  const walk = { walkable: (x, y) => cells.has(`${Math.floor(x / 32)},${Math.floor(y / 32)}`) };
  assert.equal(canPyramidStep(walk, 31.75, 31.75, 32.25, 32.25), false);
  cells.add("1,0");
  assert.equal(canPyramidStep(walk, 31.75, 31.75, 32.25, 32.25), false);
  assert.equal(canPyramidStep(walk, 31.75, 31.75, 32.25, 31.75), true, "sliding along the open side is allowed");
  cells.add("0,1");
  assert.equal(canPyramidStep(walk, 31.75, 31.75, 32.25, 32.25), true);
});

test("actors keep half a cell from walls without leaving their walkable cell", () => {
  const cells = new Set(["0,0", "1,0", "0,1", "2,2", "2,3"]);
  const walk = { walkable: (x, y) => x >= 0 && y >= 0 && cells.has(`${Math.floor(x / 32)},${Math.floor(y / 32)}`) };
  assert.deepEqual(pyramidClearance(walk, 31, 2), [31, 16], "the blocked side pushes back, the open side does not");
  assert.deepEqual(pyramidClearance(walk, 1, 1), [16, 16]);
  assert.deepEqual(pyramidClearance(walk, 40, 31), [40, 16]);
  const [x, y] = pyramidClearance(walk, 31.5, 31.5);
  assert.ok(Math.abs(Math.hypot(32 - x, 32 - y) - 16) < 1e-9, "a convex wall corner keeps the same distance");
  assert.ok(x < 32 && y < 32);
  assert.deepEqual(pyramidClearance(walk, 70, 100), [80, 100], "a one-cell corridor keeps its centre line");
  assert.deepEqual(pyramidClearance(walk, 100, 10), [100, 10], "points inside walls are left to the caller");
});

test("a dash that jumps a Pyramid wall stops the player at the wall", () => {
  // Open floor in columns 0-2 and 5-7, a two-cell wall in columns 3-4.
  const open = (x, y) => x >= 0 && y >= 0 && x < 256 && y < 96 && (x < 96 || x >= 160);
  const sweeps = [];
  const walk = {
    walkable: open,
    lineClear(x0, y0, x1, y1) { for (let i = 0; i <= 64; i++) if (!open(x0 + (x1 - x0) * i / 64, y0 + (y1 - y0) * i / 64)) return false; return true; },
    resolveSwept(x0, y0, x1, y1) { sweeps.push([x0, y0, x1, y1]); return [80, y1]; },
  };
  const game = { stageId: "pyramid", walk, player: { x: 208, y: 48 } };
  assert.equal(keepPyramidPlayerOnSide(game, 48, 48), true);
  assert.deepEqual([game.player.x, game.player.y], [80, 48]);
  assert.deepEqual(sweeps, [[48, 48, 208, 48]]);

  game.player = { x: 112, y: 48 };
  assert.equal(keepPyramidPlayerOnSide(game, 88, 48), true, "a short step that ends inside the wall is also undone");
  game.player = { x: 70, y: 48 };
  assert.equal(keepPyramidPlayerOnSide(game, 48, 48), false, "ordinary walking is left alone");
  game.player = { x: 16, y: 48 };
  assert.equal(keepPyramidPlayerOnSide(game, 80, 48), false, "a long dash on open floor is left alone");
  game.player = { x: 208, y: 48 };
  assert.equal(keepPyramidPlayerOnSide(game, 120, 48), false, "a player already inside a wall is not moved");
  assert.equal(keepPyramidPlayerOnSide({ ...game, stageId: "payon", player: { x: 208, y: 48 } }, 48, 48), false);
});

test("new monsters inherit independent gear tables with unchanged item IDs and probabilities", () => {
  const table = {
    zombie: [{ id: 2212, rate: 30 }, { id: 2608, rate: 30 }],
    skel_soldier: [{ id: 1216, rate: 50 }, { id: 1214, rate: 12 }],
    orc_skeleton: [{ id: 2609, rate: 20 }, { id: 1216, rate: 30 }],
    baby_desert_wolf: [{ id: 2306, rate: 80 }, { id: 13011, rate: 5 }],
    skel_archer: [{ id: 1708, rate: 35 }, { id: 2285, rate: 3 }],
  };
  registerPyramidGearDrops(table);
  for (const [id, source] of Object.entries(PYRAMID_GEAR_SOURCES)) {
    assert.deepEqual(table[id], table[source]);
    assert.notEqual(table[id], table[source]);
    assert.notEqual(table[id][0], table[source][0]);
  }
  table.mummy[0].rate = 99;
  assert.equal(table.zombie[0].rate, 30, "Pyramid loot edits must not change a shared monster's rewards");
  registerPyramidGearDrops(table);
  assert.equal(table.mummy[0].rate, 99, "registration is idempotent and preserves future dedicated loot tables");
});

test("Osiris summons native Mummies only in Pyramid", () => {
  const boss = { def: { id: "osiris" } };
  assert.equal(pyramidSummonId({ stageId: "pyramid" }, boss, "zombie"), "mummy");
  assert.equal(pyramidSummonId({ stageId: "mvp_arena" }, boss, "zombie"), "zombie");
  assert.equal(pyramidSummonId({ stageId: "pyramid" }, { def: { id: "ghostring" } }, "zombie"), "zombie");
  assert.equal(pyramidSummonId({ stageId: "pyramid" }, boss, "skeleton"), "skeleton");
});

test("Pyramid ground charges stop at walls and preserve open-ground distance", () => {
  const game = { stageId: "pyramid", bounds: { x0: 0, y0: 0, x1: 256, y1: 256 },
    walk: { walkable: x => x < 64 || x >= 96 } };
  const blocked = pyramidChargeDistance(game, 16, 16, 0, 160);
  assert.ok(blocked > 0 && blocked < 48);
  assert.equal(pyramidChargeDistance(game, 112, 16, 0, 80), 80);
  assert.equal(pyramidChargeDistance(game, 16, 16, Math.PI / 2, 160), 160);
  const edge = pyramidChargeDistance(game, 240, 16, 0, 160);
  assert.ok(edge >= 0 && 240 + edge < 256);
  assert.equal(pyramidChargeDistance({ stageId: "payon", walk: game.walk }, 16, 16, 0, 160), 160);
});

test("victory protection begins on the last boss's death frame and lasts through saved loot countdowns", () => {
  const game = { stageId: "pyramid", closeAt: -1, lootUntil: -1, nextBoss: 3,
    script: { bosses: [{ id: "ghostring" }, { id: "deviling" }, { id: "osiris" }] },
    mvpsKilled: [], enemies: [] };
  assert.equal(pyramidLootProtected(game), false);
  game.mvpsKilled.push("osiris");
  assert.equal(pyramidLootProtected(game), true);
  game.nextBoss = 2;
  assert.equal(pyramidLootProtected(game), false, "future scheduled bosses prevent early immunity");
  game.nextBoss = 3;
  game.enemies.push({ def: { boss: "mini" }, dead: false, removed: false });
  assert.equal(pyramidLootProtected(game), false, "remaining minibosses still fight normally");
  game.enemies[0].dead = true;
  assert.equal(pyramidLootProtected(game), true);
  game.closeAt = 20;
  assert.equal(pyramidLootProtected(game), true);
  game.stageId = "payon";
  assert.equal(pyramidLootProtected(game), false, "ordinary stages retain their existing rules");
});

test("Pyramid checkpoints retain ground resources and pickup motion without modifying live drops", () => {
  for (const [kind, value] of [["gem_blue", 2], ["gem_yellow", 8], ["gem_red", 21], ["zeny", 74], ["meat", 20], ["magnet", 0]]) {
    const drop = { kind, x: 96, y: 128, value, magnet: true, vacuum: true };
    const saved = capturePyramidResource({ stageId: "pyramid" }, drop);
    assert.deepEqual(saved, drop);
    assert.notEqual(saved, drop);
    assert.equal(capturePyramidResource({ stageId: "payon" }, drop), undefined);
    assert.equal(capturePyramidResource({ stageId: "pyramid" }, { ...drop, dead: true }), undefined);
  }
});

test("resource restore keeps saved coin amounts instead of applying currency bonuses repeatedly", () => {
  const game = { stageId: "pyramid", pickups: [], dropPickup(kind, x, y, value) {
    this.pickups.push({ kind, x, y, value: kind === "zeny" ? value * 7 : value, magnet: false, vacuum: false });
  } };
  const saved = { kind: "zeny", x: 96, y: 128, value: 74, magnet: true, vacuum: true };
  for (let i = 0; i < 3; i++) {
    assert.equal(restorePyramidResource(game, saved), true);
    assert.deepEqual(game.pickups.at(-1), saved);
  }
  assert.equal(restorePyramidResource(game, { kind: "loot" }), false);
  assert.equal(restorePyramidResource({ ...game, stageId: "payon" }, saved), false);
  const count = game.pickups.length;
  assert.equal(restorePyramidResource(game, { ...saved, value: NaN }), true);
  assert.equal(game.pickups.length, count);
});

test("fast click movement stops at its waypoint rather than oscillating across it", () => {
  const game = { stageId: "pyramid", movePath: [{ x: 116.25, y: 100 }] };
  assert.equal(pyramidMoveDistance(game, 100, 100, 32.5), 16.25);
  assert.equal(pyramidMoveDistance(game, 100, 100, 8), 8);
  assert.equal(pyramidMoveDistance(game, 116.25, 100, 32.5), 0);
  game.movePath = null;
  assert.equal(pyramidMoveDistance(game, 100, 100, 32.5), 32.5);
  game.stageId = "payon"; game.movePath = [{ x: 116.25, y: 100 }];
  assert.equal(pyramidMoveDistance(game, 100, 100, 32.5), 32.5);
});
