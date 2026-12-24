import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { FlowField, FLOW_UNREACHED } from "../ro-survivors-frontend-2026-12-02/standalone-flow-field.js";

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// The search the engine ran over the whole map before standalone-flow-field.js.
function wholeMap(w, h, mask, source, links = new Map()) {
  const dist = new Uint16Array(w * h).fill(FLOW_UNREACHED), queue = [source];
  dist[source] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head], x = cell % w, y = (cell - x) / w, next = dist[cell] + 1;
    for (const [dx, dy] of STEPS) {
      const nx = x + dx, ny = y + dy, target = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || !mask[target] || dist[target] <= next
        || dx && dy && (!mask[y * w + nx] || !mask[ny * w + x])) continue;
      dist[target] = next;
      queue.push(target);
    }
    for (const target of links.get(cell) ?? []) if (dist[target] > next) { dist[target] = next; queue.push(target); }
  }
  return dist;
}

function random(seed) {
  let s = seed >>> 0;
  return n => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor(s / 4294967296 * n); };
}

test("labels match a search of the whole map, asked in any order", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const pick = random(seed), w = 5 + pick(40), h = 5 + pick(40);
    const mask = Uint8Array.from({ length: w * h }, () => pick(100) < 30 ? 0 : 1);
    const field = new FlowField(w, h, mask), links = new Map();
    for (let i = pick(4); i > 0; i--) links.set(pick(w * h), [pick(w * h), pick(w * h)]);
    for (let round = 0; round < 4; round++) {
      const source = pick(w * h), expected = wholeMap(w, h, mask, source, links);
      field.start(source, links);
      for (let i = 0; i < 25; i++) {
        const cell = pick(w * h);
        assert.equal(field.at(cell), expected[cell], `seed ${seed}, cell ${cell}`);
        // The way to the player only looks at nearer neighbours. They must be final.
        if (expected[cell] === FLOW_UNREACHED) continue;
        for (let near = 0; near < expected.length; near++) {
          if (expected[near] < expected[cell]) assert.equal(field.steps[near], expected[near]);
        }
      }
      if (round % 2) assert.deepEqual(field.complete(), expected);
    }
  }
});

test("a nearby question leaves the rest of the map alone", () => {
  const w = 200, h = 200, field = new FlowField(w, h, new Uint8Array(w * h).fill(1));
  field.start(100 * w + 100, new Map());
  assert.equal(field.at(100 * w + 110), 10);
  const labelled = field.steps.reduce((n, value) => n + (value !== FLOW_UNREACHED), 0);
  assert.ok(labelled < 600, `${labelled} cells labelled`);
  assert.equal(field.at(0), 100);
});

test("a party field can take over an unfinished search", () => {
  const field = new FlowField(20, 20, new Uint8Array(400).fill(1));
  field.start(0, new Map());
  field.at(21);
  field.abandon().fill(7);
  assert.equal(field.at(399), 7);
  assert.ok(field.complete().every(value => value === 7));
});

test("the engine reads the field through the lazy search", async () => {
  const main = await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
  assert.match(main, /get dist\(\)\{return this\.flow\.complete\(\)\}/);
  // Links are about to change: finish with the old ones first.
  assert.match(main, /buildWarps\(\)\{this\.flow\.complete\(\);/);
});
