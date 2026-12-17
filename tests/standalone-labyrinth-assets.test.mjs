import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { LABYRINTH_MONSTERS, LABYRINTH_WAVES, LABYRINTH_MOB_LEVELS, LABYRINTH_GEAR_SOURCES, registerLabyrinthGearDrops } from "../ro-survivors-frontend-2026-12-02/standalone-labyrinth.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const read = path => readFileSync(new URL(path, assets));
const json = path => JSON.parse(read(path));
const manifest = json("manifest.json");
const folder = "maps/prt_maze02/", map = json(folder + "map.json");
const provenance = json(folder + "import-provenance.json");
const data = readFileSync(new URL("../build/soul_linker-JI7_ZzFw.js", assets), "utf8");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
// prt_maze03 residents from the client's navi_mob_tw.lub; Baphomet Jr. is BAPHOMET_ there.
const NATIVE_REGULARS = ["stem_worm", "side_winder", "hunter_fly", "mantis", "killer_mantis", "baphomet_jr"];

test("every shipped Labyrinth Forest output is covered by the client import provenance", () => {
  assert.equal(provenance.installer, "RAGNAROK_261002.exe");
  assert.deepEqual(provenance.missing, []);
  const files = [];
  function collect(relative) {
    for (const entry of readdirSync(new URL(relative, assets), { withFileTypes: true })) {
      const path = relative + entry.name;
      if (entry.isDirectory()) collect(path + "/");
      else if (entry.name !== "import-provenance.json") files.push(path);
    }
  }
  for (const directory of [folder, "sprites/labyrinth/", "sounds/labyrinth/"]) collect(directory);
  files.push("bgm/labyrinth.mp3");
  assert.deepEqual(provenance.outputs.map(output => output.file).sort(), files.sort());
  for (const output of [...provenance.outputs, ...provenance.sharedOutputs]) {
    const bytes = read(output.file);
    assert.equal(bytes.length, output.bytes, output.file);
    assert.equal(sha(bytes), output.sha256, output.file);
  }
  assert.ok(provenance.sources.some(source => source.file.endsWith("/" + map.minimapSource)));
});

test("Labyrinth Forest plays on the native prt_maze02 forest with the client's maze BGM", () => {
  // prt_maze03's rooms are only joined by server-side warps, so the stage uses the connected 2F forest.
  assert.equal(map.name, "prt_maze02");
  assert.equal(map.source, "prt_maze02");
  assert.ok(provenance.map.walkableCells > 9000, provenance.map.walkableCells);
  for (const file of ["prt_maze02.gnd", "prt_maze02.gat", "prt_maze02.rsw"]) {
    assert.ok(provenance.sources.some(source => source.file.endsWith("/data/" + file)), file);
  }
  assert.equal(provenance.bgm.track, "16.mp3");
  const bgm = read(manifest.bgm.labyrinth);
  assert.ok(provenance.sources.some(source => source.file === "extracted/app/BGM/16.mp3" && source.sha256 === sha(bgm)));
  assert.match(data, /labyrinth:\{map:"prt_maze02",bgm:"labyrinth",waves:laO,mobLevels:LABYRINTH_MOB_LEVELS,runLength:720,enemyLevels:\{vagabond_wolf:50,ghostring:51\},mobExp:1\.94,jobCap:46,/);
  assert.match(data, /laO=LABYRINTH_WAVES,/);
  assert.match(data, /bosses:\[\{t:180,id:"vagabond_wolf"\},\{t:360,id:"ghostring"\},\{t:540,id:"baphomet"\}\]/);
  assert.doesNotMatch(data, /mood:"maze"/);
});

test("Labyrinth Forest waves only spawn prt_maze03 residents with client sprites", () => {
  const added = new Set(LABYRINTH_MONSTERS.map(monster => monster.id));
  for (const monster of provenance.monsters) {
    assert.equal(manifest.sprites[monster.id], `sprites/labyrinth/${monster.id}.json`);
    assert.ok(added.has(monster.id) || monster.id === "baphomet_jr", monster.id);
  }
  assert.equal(provenance.monsters.find(monster => monster.id === "baphomet_jr").source, "data/sprite/몬스터/baphomet_");
  // Baphomet Jr. now uses its own client sprite instead of a shrunken Baphomet.
  assert.match(data, /Q\(\{id:"baphomet_jr",name:"Baphomet Jr\.",level:50,hp:5500,speed:112,damage:40,exp:26,radius:18\}\)/);
  for (const wave of LABYRINTH_WAVES) {
    for (const id of wave.pool) {
      assert.ok(NATIVE_REGULARS.includes(id), id);
      assert.ok(manifest.sprites[id], id);
    }
  }
  const table = Object.fromEntries(Object.values(LABYRINTH_GEAR_SOURCES).map((source, i) => [source, [{ id: i, rate: 1 }]]));
  registerLabyrinthGearDrops(table);
  for (const [id, source] of Object.entries(LABYRINTH_GEAR_SOURCES)) {
    assert.deepEqual(table[id], table[source]);
    assert.notEqual(table[id], table[source]);
  }
});

test("every Labyrinth Forest regular counts as a Lv 48–52 monster for EXP on this stage only", () => {
  const regulars = new Set(LABYRINTH_WAVES.flatMap(wave => wave.pool));
  regulars.add("baphomet_jr"); // Baphomet's summons
  assert.deepEqual(Object.keys(LABYRINTH_MOB_LEVELS).sort(), [...regulars].sort());
  for (const [id, level] of Object.entries(LABYRINTH_MOB_LEVELS)) assert.ok(level >= 48 && level <= 52, id);
  // Other stages keep the shared monster levels.
  assert.match(data, /Q\(\{id:"baphomet_jr",name:"Baphomet Jr\.",level:50,/);
});
