import test from "node:test";
import assert from "node:assert/strict";
import { collectTalentCatalog, replayTalentPlans, validateHistoricalControls } from "./talent-reachability-runtime.mjs";

function fixture({ replay = true, save = true, normalize = true, maxRank = 1, pathOptions = false } = {}) {
  const nodes = ["one", "two"].map((id, col) => ({ id, name: id, job: "fixture", branch: 0, row: 0, col,
    maxRank, ...(pathOptions ? { path: `skill.${id}` } : {}) }));
  const catalog = { classes: [{ id: "fixture" }], trees: [{ job: "fixture", branch: 0 }],
    nodes: nodes.map(n => ({ ...n, requiredPoints: 0 })) };
  const code = `export const J=[{id:'fixture'}],c=[],k={fixture:[{}]},d=${JSON.stringify(Object.fromEntries(nodes.map(n => [n.id, n])))};
    export function talentRowRequirement(){return 0;}
    export function w(node,job,budget,points){return ${replay}&&(points[node.id]??0)<node.maxRank;}
    export function cp(){return ${save};}
    export function cq(entries){return ${normalize ? "Object.fromEntries(entries)" : "{}"};}`;
  const solved = { cases: [{ id: 0, job: "fixture", branch: 0, paths: [], allowedNodes: 2 }],
    plans: nodes.map(n => ({ case: 0, target: n.id, rank: maxRank, points: { [n.id]: maxRank } })) };
  return { bundleUrl: "data:text/javascript," + encodeURIComponent(code), catalog, solved };
}

test("runtime replay proves every target and preserves its save", async () => {
  const report = await replayTalentPlans(fixture());
  assert.equal(report.plansChecked, 2);
  assert.equal(report.talentsCovered, 2);
  assert.equal(report.normalizations, 2);
});

test("a wrong or partial module cannot pass catalog collection", async () => {
  await assert.rejects(collectTalentCatalog(fixture().bundleUrl), /baseline/);
});

test("missing talent plans fail coverage instead of silently shrinking the audit", async () => {
  const input = fixture(); input.solved.plans.pop();
  await assert.rejects(replayTalentPlans(input), /coverage/);
});

test("duplicate plans cannot conceal an untested talent", async () => {
  const input = fixture(); input.solved.plans[1] = input.solved.plans[0];
  await assert.rejects(replayTalentPlans(input), /Duplicate/);
});

test("missing binary path combinations fail independently of target counts", async () => {
  await assert.rejects(replayTalentPlans(fixture({ pathOptions: true })), /Path-case coverage/);
});

test("a solver witness is insufficient when the actual game cannot allocate it", async () => {
  await assert.rejects(replayTalentPlans(fixture({ replay: false })), /Game replay cannot/);
});

test("the game's save validation is mandatory", async () => {
  await assert.rejects(replayTalentPlans(fixture({ save: false })), /save validation/);
});

test("normalization may not silently remove a reachable talent", async () => {
  await assert.rejects(replayTalentPlans(fixture({ normalize: false })), /normalization changed/);
});

test("witnesses exceeding fifty points are rejected before replay", async () => {
  await assert.rejects(replayTalentPlans(fixture({ maxRank: 51 })), /budget exceeded/);
});

test("proving a lower rank cannot substitute for proving the full talent", async () => {
  const input = fixture(); input.solved.plans[0].rank = 0;
  await assert.rejects(replayTalentPlans(input), /Target is not maxed/);
});

function historicalFixture() {
  const cases = ["knight", "crusader"].flatMap(job => ["a", "b"].flatMap(first =>
    ["a", "b"].map(second => ({ job, branch: 0, paths: [`first.${first}`, `second.${second}`] }))));
  const controls = cases.flatMap(c => [2, 5].map(row => ({ ...c, row, current: "sat", legacy: "unsat", passed: true })));
  return { cases, controls };
}

test("historical controls cover both old gates for every mounted path combination", () => {
  const { cases, controls } = historicalFixture();
  validateHistoricalControls(cases, controls);
});

test("duplicate historical controls cannot conceal a missing fifth-row case", () => {
  const { cases, controls } = historicalFixture();
  controls[1] = controls[0];
  assert.throws(() => validateHistoricalControls(cases, controls), /coverage mismatch/);
});

test("a missing historical control fails even if all supplied controls pass", () => {
  const { cases, controls } = historicalFixture(); controls.pop();
  assert.throws(() => validateHistoricalControls(cases, controls), /coverage mismatch/);
});

test("historical results cannot pass by setting only their success flag", () => {
  for (const legacy of ["sat", "unknown"]) {
    const { cases, controls } = historicalFixture(); controls[0].legacy = legacy;
    assert.throws(() => validateHistoricalControls(cases, controls), /failed to reject/);
  }
});
