import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(process.env.RO_TALENTS_BUNDLE ?? new URL(
  "../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js", import.meta.url,
), "utf8");
const start = "function gm(", end = "function NQ(";
assert.equal(source.split(start).length - 1, 1);
assert.equal(source.split(end).length - 1, 1);
const implementation = source.slice(source.indexOf(start), source.indexOf(end));

// Small catalogs isolate validation from rendering. The browser suite separately
// exercises the complete shipped catalogs and both talent interfaces.
function fixture(job = "knight", branch = 0) {
  const nodes = {}, prefix = `${job}.${branch}.`;
  function add(key, row, maxRank, path, req) {
    return nodes[key] = { id: prefix + key, job, branch, row, maxRank,
      ...(path ? { path } : {}), ...(req ? { req: nodes[req].id } : {}) };
  }
  add("s1", 0, 1);
  add("p0", 0, branch === 0 && ["knight", "crusader"].includes(job) ? 1 : 5);
  add("p1", 1, 5);
  add("p2", 2, 5);
  add("s2", 3, 1);
  add("p3", 4, 5);
  add("p4", 5, 5);
  add("p5", 7, 5);
  add("p6", 8, 5);
  for (const path of ["a", "b"]) {
    for (const [skill, rows] of [[1, [1, 3, 6]], [2, [4, 6, 7]]]) {
      rows.forEach((row, i) => add(`s${skill}${path}${i + 1}`, row, i === 2 ? 2 : 3,
        `skill${skill}.${path}`, i ? `s${skill}${path}${i}` : `s${skill}`));
      add(`s${skill}${path}f`, 9, 1, `skill${skill}.${path}`, `s${skill}${path}3`);
    }
  }
  const catalog = Object.fromEntries(Object.values(nodes).map(node => [node.id, node]));
  const context = {
    Js: catalog, JT: 5, cK: 4, XK: { 1: 50, 2: 50 },
    $n: () => ({ rank: 2 }), Wd: id => ["swordsman", id],
  };
  vm.createContext(context);
  vm.runInContext(implementation, context);
  function allocation(beforeRow, firstPath = "a", secondPath = "a") {
    return Object.fromEntries(Object.values(nodes).filter(node => node.row < beforeRow
      && (!node.path || node.path === `skill1.${firstPath}` || node.path === `skill2.${secondPath}`))
      .map(node => [node.id, node.maxRank]));
  }
  return { job, branch, nodes, context, allocation,
    canAdd: (node, points, spec = branch) => context.KK(node, job, 50, points, spec) };
}
const jobs = ["knight", "crusader"];
const ordinary = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45];
const mounted = [0, 2, 10, 15, 19, 25, 30, 35, 40, 45];
const plain = value => JSON.parse(JSON.stringify(value));

test("only rows two and five of the two mounted branches have different requirements", () => {
  const { context } = fixture();
  for (const job of ["swordsman", "knight", "crusader", "wizard", "sage", "hunter", "bard",
    "priest", "monk", "assassin", "rogue", "blacksmith", "alchemist", "taekwon",
    "ninja", "gunslinger", "star_gladiator", "soul_linker"]) {
    for (let branch = 0; branch < 3; branch++) {
      assert.deepEqual(Array.from({ length: 10 }, (_, row) => context.talentRowRequirement(job, branch, row)),
        jobs.includes(job) && branch === 0 ? mounted : ordinary, `${job}, branch ${branch}`);
    }
  }
});

test("the second row opens at two points and stays locked at one point", () => {
  for (const job of jobs) {
    const f = fixture(job), points = f.allocation(1);
    assert.equal(Object.values(points).reduce((a, b) => a + b, 0), 2);
    assert(f.canAdd(f.nodes.p1, points));
    assert(f.canAdd(f.nodes.s1a1, points));
    points[f.nodes.p0.id]--;
    assert.equal(f.context.o5(f.nodes.p1, points), false);
    assert.equal(f.canAdd(f.nodes.p1, points), false);
  }
});

test("the fifth row opens at nineteen points for either exclusive first-skill path", () => {
  for (const job of jobs) for (const path of ["a", "b"]) {
    const f = fixture(job), points = f.allocation(4, path);
    assert.equal(Object.values(points).reduce((a, b) => a + b, 0), 19);
    assert(f.canAdd(f.nodes.p3, points));
    assert(f.canAdd(f.nodes.s2a1, points));
    assert(f.canAdd(f.nodes.s2b1, points));
    points[f.nodes[`s1${path}2`].id]--;
    assert.equal(f.context.o5(f.nodes.p3, points), false);
    assert.equal(f.canAdd(f.nodes.p3, points), false);
  }
});

test("points in the same row, later rows or other branches cannot bypass a requirement", () => {
  for (const job of jobs) {
    const f = fixture(job), points = f.allocation(4);
    points[f.nodes.s1a2.id]--;
    points[f.nodes.p3.id] = 2;
    points[f.nodes.p4.id] = 1;
    f.context.Js[`${job}.1.other`] = { id: `${job}.1.other`, job, branch: 1, row: 0, maxRank: 5 };
    points[`${job}.1.other`] = 5;
    assert.equal(f.context.o5(f.nodes.p3, points), false);
    assert.equal(f.canAdd(f.nodes.p3, points), false);
  }
});

test("second-row refunds allow a legal reduction but cannot remove required first-row points", () => {
  for (const job of jobs) {
    const f = fixture(job), points = { ...f.allocation(1), [f.nodes.p1.id]: 2 };
    assert(f.context.jQ(f.nodes.p1, points));
    assert.equal(f.context.jQ(f.nodes.p0, points), false);
    assert.equal(points[f.nodes.p1.id], 2, "checking a refund must not write points");
  }
});

test("fifth-row refunds use nineteen and protect the nineteen points invested above it", () => {
  for (const job of jobs) {
    const f = fixture(job), points = { ...f.allocation(4), [f.nodes.p3.id]: 2 };
    assert(f.context.jQ(f.nodes.p3, points));
    assert.equal(f.context.jQ(f.nodes.s1a2, points), false);
    assert(f.context.HQ(points));
  }
});

test("loading and normalizing legal plans preserves second- and fifth-row investments", () => {
  for (const job of jobs) for (const path of ["a", "b"]) {
    const f = fixture(job);
    for (const points of [{ ...f.allocation(1), [f.nodes.p1.id]: 1 },
      { ...f.allocation(4, path), [f.nodes.p3.id]: 1 }]) {
      const before = structuredClone(points);
      assert(f.context.HQ(points));
      assert.deepEqual(plain(f.context.IQ(Object.entries(points), job, 50, 0)), before);
      assert.deepEqual(points, before, "validation and normalization preserve their input");
    }
  }
});

test("invalid fifth-row plans are still rejected and normalized without inventing points", () => {
  for (const job of jobs) {
    const f = fixture(job), points = { ...f.allocation(4), [f.nodes.p3.id]: 1 };
    points[f.nodes.s1a2.id]--;
    assert.equal(f.context.HQ(points), false);
    const normalized = f.context.IQ(Object.entries(points), job, 50, 0);
    assert.equal(normalized[f.nodes.p3.id], undefined);
    assert(f.context.HQ(normalized));
  }
});

test("specialization and mutually exclusive paths remain enforced", () => {
  for (const job of jobs) {
    const f = fixture(job), points = f.allocation(4);
    assert(f.context.o5(f.nodes.s1b1, points));
    assert.equal(f.canAdd(f.nodes.s1b1, points), false);
    assert.equal(f.canAdd(f.nodes.p3, points, 1), false);
  }
});

test("both mounted branches can reach their final row within the existing fifty-point budget", () => {
  for (const job of jobs) {
    const f = fixture(job), points = {};
    const nodes = Object.values(f.nodes).filter(node => !node.path || node.path.endsWith(".a"))
      .sort((a, b) => a.row - b.row);
    for (const node of nodes) while (f.canAdd(node, points)) points[node.id] = (points[node.id] ?? 0) + 1;
    assert.equal(Object.values(points).reduce((a, b) => a + b, 0), 50);
    assert(Object.values(f.nodes).some(node => node.row === 9 && points[node.id] === 1));
    assert(f.context.HQ(points));
    assert(nodes.every(node => !f.canAdd(node, points)), "the fifty-point limit still applies");
  }
});
