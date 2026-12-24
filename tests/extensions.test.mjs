import assert from "node:assert/strict";
import { test } from "node:test";
import { createRegistry } from "../ro-survivors-frontend-2026-12-02/extensions/registry.js";
import { builtins } from "../ro-survivors-frontend-2026-12-02/extensions/builtins.js";
import { fieldStudy } from "../ro-survivors-frontend-2026-12-02/extensions/examples/field-study.js";

const extensions = createRegistry(builtins);
const mod = (id, options = {}) => ({ apiVersion: 1, id, ...options });

test("all native packs use the same registry, including the cross-stage Geffen source", () => {
  assert.deepEqual(new Set(extensions.ids), new Set(builtins.map(pack => pack.id)));
  assert.ok(extensions.ids.indexOf("labyrinth") < extensions.ids.indexOf("geffen-dungeon"));
  const monsters = {}, drops = {};
  extensions.installMonsters(monsters);
  for (const pack of builtins) {
    for (const mob of pack.monsters) assert.equal(monsters[mob.id], mob);
    for (const [lang, table] of Object.entries(pack.translations)) {
      for (const [key, value] of Object.entries(table)) assert.equal(extensions.translate(lang, key), value);
    }
    for (const source of Object.values(pack.gearSources ?? {})) {
      if (!monsters[source]) drops[source] = [{ id: 7, rate: 123 }];
    }
  }
  assert.equal(extensions.translate("en", "constructor"), undefined);
  assert.equal(monsters.study_blob, undefined);
  const equipment = { 7: {} };
  for (const pack of builtins) {
    for (const row of Object.values({ ...pack.gearDrops, ...pack.gearExtras }).flat()) equipment[row.id] = {};
  }
  extensions.installGear(drops, equipment);
  assert.deepEqual(drops.geffen_hunter_fly, drops.horong);
  assert.notEqual(drops.geffen_hunter_fly[0], drops.hunter_fly[0]);
  assert.equal(drops.doppelganger.length, 5);
  assert.deepEqual(drops.doppelganger.at(-1), { id: 1813, rate: 100 });
  assert.deepEqual(drops.geffen_ghoul, [...drops.skel_soldier, { id: 1809, rate: 50 }]);
  assert.equal(drops.maya, undefined);
});

test("dependencies load once in order and unmount once in reverse, even if a hook fails", async () => {
  const calls = [], errors = [];
  const observed = id => ({ battle(context) {
    assert.ok(Object.isFrozen(context));
    calls.push(id);
    return () => { calls.push('-' + id); if (id === "a") throw Error("cleanup"); };
  } });
  const registry = createRegistry([
    mod("a", { requires: ["b", "c"], hooks: observed("a") }),
    mod("b", { requires: ["c"], hooks: observed("b") }),
    mod("c", { hooks: { battle() { throw Error("mount"); } } }),
    mod("d", { hooks: { async battle() { throw Error("async"); } } }),
  ], (id, name, error) => errors.push([id, name, error.message]));
  assert.deepEqual(registry.ids, ["c", "b", "a", "d"]);
  const cleanup = registry.mount("battle", { stage: "prontera" });
  cleanup();
  cleanup();
  await Promise.resolve();
  assert.deepEqual(calls, ["b", "a", "-a", "-b"]);
  assert.deepEqual(errors, [["c", "battle", "mount"], ["a", "battle", "cleanup"], ["d", "battle", "async"]]);
});

test("invalid manifests, collisions and dependency graphs are rejected", () => {
  for (const [list, error] of [
    [[mod("a"), mod("a")], /duplicate extension/],
    [[mod("a", { apiVersion: 2 })], /Unsupported/],
    [[mod("a", { requires: ["b"] })], /Missing extension/],
    [[mod("a", { requires: ["b"] }), mod("b", { requires: ["a"] })], /Circular/],
    [[mod("constructor")], /Invalid/],
    [[mod("a", { hooks: { tick() {} } })], /hook/],
    [[fieldStudy, { ...fieldStudy, id: "copy" }], /duplicate monster/],
    [[fieldStudy, mod("b", { translations: fieldStudy.translations })], /duplicate translation/],
    [[mod("a", { gearSources: { poring: "lunatic" } })], /gear source/],
    [[{ ...fieldStudy, gearDrops: { study_blob: [{ id: 1, rate: -1 }] } }], /gear drops/],
    [[{ ...fieldStudy, soloWaves: [{ monster: "missing", stage: "prontera", wave: 1 }] }], /solo wave/],
  ]) assert.throws(() => createRegistry(list), error);
});

test("registration leaves base tables intact on conflicts or missing dependencies", () => {
  const broken = mod("broken", {
    monsters: [{ ...fieldStudy.monsters[0], id: "other" }],
    gearSources: { other: "missing" },
  });
  const registry = createRegistry([fieldStudy, broken]);
  const monsters = { other: {} }, table = { poring: [{ id: 123, rate: 2 }] };
  assert.throws(() => registry.installMonsters(monsters), /already registered/);
  assert.deepEqual(monsters, { other: {} });
  assert.throws(() => registry.installGear(table, { 123: {} }), /Missing gear source/);
  assert.deepEqual(table, { poring: [{ id: 123, rate: 2 }] });
});

test("a bad drop cannot publish any part of a local mod, including copied drops", () => {
  const other = mod("other", {
    monsters: [{ ...fieldStudy.monsters[0], id: "another_blob" }],
    gearDrops: { another_blob: [{ id: 9999999, rate: 5 }] },
  });
  const tables = {
    stages: { prontera: { waves: [{ pool: ["poring"] }] } }, sprites: { poring: "poring.json" },
    definitions: { poring: {} }, drops: { poring: [{ id: 1202, rate: 50 }] }, equipment: { 1202: {} },
  };
  const before = structuredClone(tables);
  const registry = createRegistry([fieldStudy, other]);
  assert.throws(() => registry.installContent(tables), /Unknown gear ID 9999999/);
  assert.deepEqual(tables, before);
  assert.throws(() => registry.installContent({ ...tables, equipment: {} }), /Unknown gear ID 1202/);
  assert.deepEqual(tables, before);
  registry.installContent({ ...tables, equipment: { ...tables.equipment, 9999999: {} } });
  assert.deepEqual(tables.drops.another_blob, other.gearDrops.another_blob);
  assert.equal(tables.definitions.study_blob.sprite, "poring");
});

test("opt-in example clones only the selected solo wave without changing the shared stage", () => {
  const registry = createRegistry([fieldStudy]);
  const stage = { waves: [{ pool: ["poring"] }, { pool: ["lunatic"] }] };
  assert.throws(() => registry.validateContent({ prontera: stage }, {}), /Missing sprite/);
  assert.throws(() => registry.validateContent({}, { poring: "file" }), /Unknown solo wave/);
  registry.validateContent({ prontera: stage }, { poring: "file" });
  assert.equal(registry.soloStage("unrelated", stage), stage);
  assert.equal(extensions.soloStage("prontera", stage), stage);
  for (let i = 0; i < 2; i++) {
    const solo = registry.soloStage("prontera", stage);
    assert.deepEqual(solo.waves[0].pool, ["poring", "study_blob"]);
    assert.equal(solo.waves[1], stage.waves[1]);
  }
  assert.deepEqual(stage.waves[0].pool, ["poring"]);
});

test("a mod's town NPC needs its place, and a broken one reports itself", async () => {
  const at = { x: 1, y: 2, dir: 3 }, errors = [], seen = [];
  const npc = { id: "keeper", sheet: "npc_knight", name: "Keeper", action: "Talk", southGate: at, open: context => { seen.push(context); throw Error("closed"); } };
  const registry = createRegistry([mod("a", { townNpcs: [npc] })], (...error) => errors.push(error));
  assert.equal(registry.townNpcs.length, 1);
  assert.ok(Object.isFrozen(registry.townNpcs) && Object.isFrozen(registry.townNpcs[0]));
  registry.townNpcs[0].open("context");
  assert.deepEqual(seen, ["context"]);
  assert.equal(errors.length, 1);
  assert.deepEqual(createRegistry([mod("a")]).townNpcs, []);
  for (const wrong of [{ id: "Bad id" }, { sheet: "" }, { name: "" }, { action: "" }, { southGate: undefined }, { southGate: { x: 1, y: NaN, dir: 0 } }, { southGate: { x: 1, y: 1, dir: 8 } }, { open: null }, { available: true }]) {
    assert.throws(() => createRegistry([mod("a", { townNpcs: [{ ...npc, ...wrong }] })]), /Invalid town NPC/, JSON.stringify(wrong));
  }
  assert.throws(() => createRegistry([mod("a", { townNpcs: [npc] }), mod("b", { townNpcs: [npc] })]), /Invalid town NPC/);
  // Away only when its own check says so.
  errors.length = 0; let open = false;
  const some = createRegistry([mod("a", { townNpcs: [npc, { ...npc, id: "guest", available: async () => open }, { ...npc, id: "unsure", available: async () => { throw Error("offline"); } }] })], (...error) => errors.push(error));
  const there = async () => (await some.presentTownNpcs()).map(({ id }) => id);
  assert.deepEqual(await there(), ["keeper", "unsure"]); assert.equal(errors.length, 1);
  open = true; assert.deepEqual(await there(), ["keeper", "guest", "unsure"]);
});

test("a MOD's party destination is found by its stage, and bad ones are refused", () => {
  const trip = { stage: "my_arena", name: "Arena", summary: () => "text", enter() {} };
  const registry = createRegistry([mod("a", { partyTrips: [trip] })]);
  assert.equal(registry.partyTrip("my_arena").name, "Arena"); assert.ok(Object.isFrozen(registry.partyTrip("my_arena")));
  for (const stage of ["prontera", undefined, "constructor"]) assert.equal(registry.partyTrip(stage), undefined);
  for (const wrong of [{ stage: "Bad id" }, { name: "" }, { summary: "text" }, { enter: null }]) {
    assert.throws(() => createRegistry([mod("a", { partyTrips: [{ ...trip, ...wrong }] })]), /Invalid party trip/, JSON.stringify(wrong));
  }
  assert.throws(() => createRegistry([mod("a", { partyTrips: [trip] }), mod("b", { partyTrips: [trip] })]), /Invalid party trip/);
});
