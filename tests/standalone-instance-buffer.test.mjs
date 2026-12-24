import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { InstanceBuffer, SPRITE_LAYOUT, DECAL_LAYOUT } from "../ro-survivors-frontend-2026-12-02/standalone-instance-buffer.js";

const engine = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js", import.meta.url), "utf8");
const geometry = () => ({ attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } });

test("places every input of a sprite side by side", () => {
  const buffer = new InstanceBuffer(SPRITE_LAYOUT, 4), geo = geometry();
  buffer.attach(geo);
  assert.equal(buffer.stride, 16);
  assert.equal(buffer.array.length, 64);
  assert.deepEqual(Object.entries(geo.attributes).map(([name, a]) => [name, a.itemSize, a.offset]),
    [["iCenter", 3, 0], ["iRect", 4, 3], ["iUv", 4, 7], ["iColor", 4, 11], ["iBias", 1, 15]]);
  for (const attribute of Object.values(geo.attributes)) {
    assert.equal(attribute.data, buffer);
    assert.equal(attribute.isInterleavedBufferAttribute, true);
    assert.equal(attribute.count, 4);
  }
});

test("uploads only the sprites in use, and nothing for an empty batch", () => {
  const buffer = new InstanceBuffer(DECAL_LAYOUT, 128);
  buffer.commit(0);
  assert.equal(buffer.version, 0);
  buffer.commit(5);
  buffer.commit(3); // the first commit was never drawn
  assert.equal(buffer.version, 2);
  assert.deepEqual(buffer.updateRanges, [{ start: 0, count: 27 }]);
  buffer.clearUpdateRanges();
  assert.equal(buffer.updateRanges.length, 0);
});

test("keeps the sprites already written when a batch grows", () => {
  const small = new InstanceBuffer(SPRITE_LAYOUT, 2);
  small.array.set(Array.from({ length: 32 }, (_, i) => i + 1));
  const big = new InstanceBuffer(SPRITE_LAYOUT, 4, small);
  assert.deepEqual([...big.array.subarray(0, 32)], [...small.array]);
  assert.ok(big.array.subarray(32).every(value => value === 0));
});

test("the engine writes with the same strides as the layouts", () => {
  const size = layout => layout.reduce((sum, [, n]) => sum + n, 0);
  assert.match(engine, new RegExp(`const f=this\\.count\\+\\+\\*${size(SPRITE_LAYOUT)},v=this\\.buffer\\.array`));
  assert.match(engine, new RegExp(`const l=this\\.count\\+\\+\\*${size(DECAL_LAYOUT)},d=this\\.buffer\\.array`));
  assert.equal(engine.split("this.buffer.commit(this.count)").length, 3);
});
