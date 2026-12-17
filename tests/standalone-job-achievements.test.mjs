import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const build = new URL("../ro-survivors-frontend-2026-12-02/build/", import.meta.url);
const main = readFileSync(new URL("main-B5fPZH1M.js", build), "utf8");
const soul = readFileSync(new URL("soul_linker-JI7_ZzFw.js", build), "utf8");

// The shipped job catalog: second jobs also carry tier "first" (their line), told apart by rank 2.
const catalog = [...soul.matchAll(/\{id:"([a-z_]+)",(?:base:"([a-z_]+)",)?name:"[^"]+",[^{}]*?tier:"(\w+)"[^{}]*?\}/g)]
  .map(([entry, id, base, tier]) => ({ id, ...(base ? { base } : {}), tier, ...(/rank:2\b/.test(entry) ? { rank: 2 } : {}) }));
const baseJobs = catalog.filter(job => !job.rank);

function slice(start, end) {
  assert.equal(main.split(start).length - 1, 1, `unique start: ${start}`);
  const from = main.indexOf(start), to = main.indexOf(end, from);
  assert.ok(to > from, `following boundary: ${end}`);
  return main.slice(from, to);
}

// Run the shipped helper and achievement definitions verbatim against the real catalog.
const achievements = (() => {
  const defined = [];
  const context = { jL: catalog, Wt: baseJobs, za: catalog.filter(job => job.rank === 2), Bt: (cat, id, _n, _d, points, goal, progress) => defined.push({ id, goal, progress }) };
  vm.createContext(context);
  vm.runInContext([
    slice("function standaloneFirstJobsPlayed(", "const lx="),
    slice("const lx=", "Bt(\"jobs\",\"job_50\""),
  ].join("\n"), context);
  return Object.fromEntries(defined.map(a => [a.id, a]));
})();
const progress = (id, jobs) => achievements[id].progress({ jobs });

test("the job catalog parse sees six classic first jobs and fourteen second jobs", () => {
  assert.deepEqual(baseJobs.filter(job => job.tier === "first").map(job => job.id),
    ["swordsman", "mage", "archer", "acolyte", "thief", "merchant"]);
  assert.equal(catalog.filter(job => job.rank === 2).length, 14);
  assert.equal(achievements.first_jobs_all.goal, 6);
});

test("runs as promoted second jobs do not count as extra first jobs", () => {
  // Three first jobs played, then each promoted and played again as its second job.
  const jobs = ["swordsman", "archer", "merchant", "knight", "hunter", "blacksmith"];
  assert.equal(progress("first_jobs_all", jobs), 3);
  assert.equal(progress("first_jobs_3", jobs), 3);
});

test("a second-job run still credits its own first job when the base run was never recorded", () => {
  assert.equal(progress("first_jobs_all", ["knight", "crusader", "wizard"]), 2);
  assert.equal(progress("first_jobs_3", ["hunter"]), 1);
});

test("all six classic first jobs complete the achievement; extended first jobs only count toward Curious", () => {
  const classic = ["swordsman", "mage", "archer", "acolyte", "thief", "merchant"];
  assert.equal(progress("first_jobs_all", classic), 6);
  assert.equal(progress("first_jobs_all", ["taekwon", "ninja", "star_gladiator"]), 0);
  assert.equal(progress("first_jobs_3", ["taekwon", "ninja", "star_gladiator"]), 2);
});
