import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PYRAMID_MONSTERS, PYRAMID_WAVES } from "../ro-survivors-frontend-2026-12-02/standalone-pyramid.js";

const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
const read = path => readFileSync(new URL(path, assets));
const json = path => JSON.parse(read(path));
const manifest = json("manifest.json");
const folder = "maps/pyramid/", map = json(folder + "map.json");
const floats = path => {
  const bytes = read(folder + path);
  assert.equal(bytes.length % 4, 0);
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
};

test("every shipped Pyramid output is covered by the client import provenance", () => {
  const provenance = json(folder + "import-provenance.json");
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
  for (const directory of ["maps/pyramid/", "sprites/pyramid/", "sounds/pyramid/"]) collect(directory);
  assert.deepEqual(provenance.outputs.map(output => output.file).sort(), files.sort());
  for (const output of [...provenance.outputs, ...provenance.sharedOutputs]) {
    const bytes = read(output.file);
    assert.equal(bytes.length, output.bytes, output.file);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), output.sha256, output.file);
  }
  const sharedFiles = [...new Set(Object.entries(manifest.sounds)
    .filter(([id, path]) => id.startsWith("pyramid_") && !path.startsWith("sounds/pyramid/"))
    .map(([, path]) => path))].sort();
  assert.deepEqual(provenance.sharedOutputs.map(output => output.file).sort(), sharedFiles);
  assert.ok(sharedFiles.length > 0, "byte-identical sounds must reuse existing URLs");
  for (const output of provenance.sharedOutputs) {
    assert.ok(provenance.sources.some(source => source.sha256 === output.sha256), output.file);
  }
  assert.ok(provenance.sources.some(source => source.file.endsWith("/" + map.minimapSource)));
  const effect = provenance.effects.find(effect => effect.id === "fx_pyramid_blackbubble");
  assert.equal(effect.source, "data/sprite/이팩트/black_bubble/large/blackbubble_large");
  for (const suffix of [".spr", ".act"]) {
    assert.ok(provenance.sources.some(source => source.file.endsWith("/" + effect.source + suffix)));
  }
  const animation = json(manifest.sprites[effect.id]);
  assert.equal(animation.actions.a0.delay, 100);
  assert.equal(animation.actions.a0.dirs[0].length, 8);
});

test("Pyramid sheets share mirrored pixels through the existing frame format", () => {
  const provenance = json(folder + "import-provenance.json");
  for (const monster of provenance.monsters) {
    const sheet = json(manifest.sprites[monster.id]);
    const packed = new Set(sheet.frames.map(frame => frame.slice(0, 4).join(",")));
    assert.equal(packed.size, monster.packedFrames);
    assert.ok(packed.size < sheet.frames.length, monster.id);
    assert.equal(sheet.frames.filter(frame => frame[7] === 1).length, monster.mirroredFrames);
    assert.ok(monster.mirroredFrames > 0, monster.id);
    for (const frame of sheet.frames) {
      assert.ok(frame.length === 6 || frame.length === 8);
      if (frame.length === 8) assert.deepEqual(frame.slice(6), [1, 1]);
    }
  }
});

test("Pyramid uses native 6F terrain, models and collision rather than sewer geometry", () => {
  assert.equal(map.source, "moc_pryd06");
  assert.deepEqual([map.width, map.height, map.collision.w, map.collision.h], [102, 102, 204, 204]);
  assert.equal(floats(map.cells).length, map.width * map.height * 8);
  assert.equal(floats(map.heights).length, map.width * map.height * 4);
  assert.equal(floats(map.altitude.file).length, map.collision.w * map.collision.h * 4);
  assert.equal(floats(map.walls).length % 20, 0);
  assert.ok(floats(map.walls).length > 0);
  assert.ok([...floats(map.heights), ...floats(map.altitude.file)].every(Number.isFinite));
  const models = json(folder + map.models), vertices = floats("models.bin");
  assert.equal(models.models.length, 11);
  assert.equal(models.instances.length, 553);
  for (const model of models.models) for (const mesh of model.meshes) {
    assert.ok(mesh.offset >= 0 && mesh.offset + mesh.count * 5 <= vertices.length);
    assert.equal(mesh.count % 3, 0);
    assert.ok(existsSync(new URL(folder + models.textures[mesh.tex], assets)));
  }
  assert.ok(vertices.every(Number.isFinite));
  assert.ok(map.fires.length > 0, "native torches must remain lit");
});

test("every spawnable Pyramid tile is connected to the start and has terrain below it", () => {
  const { w, h } = map.collision, mask = read(folder + map.collision.file);
  assert.equal(mask.length, w * h);
  assert.ok(mask.every(value => value === 0 || value === 1));
  const [x, y] = map.start;
  assert.ok(Number.isInteger(x) && Number.isInteger(y));
  const start = y * w + x;
  assert.equal(mask[start], 1);
  const seen = new Set([start]), queue = [start], cells = floats(map.cells);
  for (let at = 0; at < queue.length; at++) {
    const index = queue[at], gx = index % w, gy = Math.floor(index / w);
    assert.ok(Number.isFinite(cells[(Math.floor(gy / 2) * map.width + Math.floor(gx / 2)) * 8]), "walkable cell over missing ground");
    for (const [nx, ny] of [[gx - 1, gy], [gx + 1, gy], [gx, gy - 1], [gx, gy + 1]]) {
      const next = ny * w + nx;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h && mask[next] && !seen.has(next)) {
        seen.add(next); queue.push(next);
      }
    }
  }
  assert.equal(seen.size, mask.reduce((count, value) => count + value, 0));
});

test("native monster sheets have valid bounds, five actions, eight directions and available sounds", () => {
  for (const id of [...PYRAMID_MONSTERS.map(monster => monster.id), "osiris"]) {
    const path = manifest.sprites[id];
    assert.equal(path, `sprites/pyramid/${id}.json`);
    const sheet = json(path), image = read(path.replace(/[^/]+$/, sheet.image));
    assert.equal(image.subarray(1, 4).toString(), "PNG");
    const width = image.readUInt32BE(16), height = image.readUInt32BE(20);
    assert.ok(sheet.frames.length > 20);
    for (const [x, y, w, h, ax, ay] of sheet.frames) {
      assert.ok([x, y, w, h, ax, ay].every(Number.isFinite));
      assert.ok(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= width && y + h <= height);
    }
    for (const state of ["idle", "walk", "attack", "hurt", "die"]) {
      const action = sheet.actions[state];
      assert.ok(action.delay > 0);
      assert.equal(action.dirs.length, 8);
      for (const direction of action.dirs) {
        assert.ok(direction.length > 0);
        assert.ok(direction.every(index => Number.isInteger(index) && sheet.frames[index]));
      }
      for (const sound of Object.values(action.sounds)) {
        assert.ok(manifest.sounds[sound], `unregistered sound: ${sound}`);
        assert.ok(existsSync(new URL(manifest.sounds[sound], assets)));
      }
    }
  }
});

test("Pyramid waves include all imported monsters with continuous difficulty progression", () => {
  const pool = new Set(PYRAMID_WAVES.flatMap(wave => wave.pool));
  assert.equal(pool.size, 9);
  for (const monster of PYRAMID_MONSTERS) {
    assert.ok(pool.has(monster.id));
    assert.ok(monster.hp > 0 && monster.damage > 0 && monster.exp > 0 && monster.level < 41);
    assert.ok(manifest.sprites[monster.id]);
  }
  assert.ok(!pool.has("skel_archer"), "the imported melee Mimic must not inherit an archer's ranged attack");
  assert.equal(PYRAMID_WAVES[0].from, 0);
  assert.equal(PYRAMID_WAVES.at(-1).to, 720);
  for (let i = 1; i < PYRAMID_WAVES.length; i++) {
    assert.equal(PYRAMID_WAVES[i].from, PYRAMID_WAVES[i - 1].to);
    assert.ok(PYRAMID_WAVES[i].perSecond >= PYRAMID_WAVES[i - 1].perSecond);
  }
});

test("asset cache revision changes when terrain bytes change at the same URL", () => {
  const result = spawnSync("python3", ["-c", `
import importlib.util, pathlib, tempfile
spec = importlib.util.spec_from_file_location('precache', ${JSON.stringify(fileURLToPath(new URL("../scripts/precache.py", import.meta.url)))})
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
with tempfile.TemporaryDirectory() as directory:
    root = pathlib.Path(directory)
    (root / 'map.json').write_text('{"collision":"walk.bin"}')
    (root / 'walk.bin').write_bytes(bytes([1,0,1]))
    first = module.asset_identity(root)
    assert first == module.asset_identity(root), 'revision is not deterministic'
    (root / 'walk.bin').write_bytes(bytes([0,1,1]))
    assert first != module.asset_identity(root), 'same-size changed terrain kept stale cache'
`], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});
