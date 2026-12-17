// These functions are self-contained so Playwright executes the original game
// module in a fresh browser, without a second implementation of its validators.
export function validateHistoricalControls(cases, controls) {
  const key = c => JSON.stringify([c.job, [...c.paths].sort(), c.row]);
  const expected = new Set(cases.filter(c => c.branch === 0 && ["knight", "crusader"].includes(c.job))
    .flatMap(c => [2, 5].map(row => key({ ...c, row }))));
  const seen = new Set(controls.map(key));
  if (expected.size < 16 || controls.length !== expected.size || seen.size !== expected.size
    || [...seen].some(k => !expected.has(k))) throw Error("Historical gate-control coverage mismatch");
  if (!controls.every(c => c.passed === true && c.current === "sat" && c.legacy === "unsat")) {
    throw Error("Historical gate control failed to reject the old gate");
  }
}

export async function collectTalentCatalog(bundleUrl) {
  const m = await import(bundleUrl);
  for (const key of ["talentRowRequirement", "w", "cp", "cq"]) {
    if (typeof m[key] !== "function") throw Error(`Missing talent runtime export: ${key}`);
  }
  const classes = [...m.J, ...m.c].map(c => ({ id: c.id, name: c.name, rank: c.rank ?? 1 }));
  const nodes = Object.values(m.d).map(n => ({ id: n.id, name: n.name, job: n.job, branch: n.branch,
    row: n.row, col: n.col, maxRank: n.maxRank, req: n.req, req2: n.req2, path: n.path,
    requiredPoints: m.talentRowRequirement(n.job, n.branch, n.row) }));
  const trees = Object.entries(m.k).flatMap(([job, branches]) => branches.map((tree, branch) => {
    const paths = Object.keys(tree.paths ?? {}).sort();
    const observed = [...new Set(nodes.filter(n => n.job === job && n.branch === branch && n.path).map(n => n.path))].sort();
    if (JSON.stringify(paths) !== JSON.stringify(observed)) throw Error(`Path metadata differs from talents: ${job}/${branch}`);
    return { job, branch, name: tree.name, paths };
  }));
  // Prevent an empty, partial or wrongly bound module from reporting a green audit.
  // New content is included automatically; intentional removals need a baseline review.
  if (classes.length < 23 || trees.length < 69 || nodes.length < 1494) throw Error("Talent catalog is smaller than the audited baseline (23/69/1494)");
  return { classes, trees, nodes };
}

export async function replayTalentPlans({ bundleUrl, catalog, solved }) {
  const m = await import(bundleUrl), budget = 50;
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const sameKeys = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  const actualNodes = new Map(Object.values(m.d).map(n => [n.id, n]));
  check(actualNodes.size === catalog.nodes.length && new Set(catalog.nodes.map(n => n.id)).size === actualNodes.size, "Talent catalog coverage mismatch");
  check(sameKeys([...m.J, ...m.c].map(c => c.id), catalog.classes.map(c => c.id)), "Class catalog coverage mismatch");
  check(sameKeys(Object.entries(m.k).flatMap(([job, trees]) => trees.map((_, branch) => `${job}/${branch}`)),
    catalog.trees.map(t => `${t.job}/${t.branch}`)), "Tree catalog coverage mismatch");
  for (const n of catalog.nodes) {
    const actual = actualNodes.get(n.id);
    check(actual && ["job", "branch", "row", "col", "maxRank", "path", "req", "req2"].every(key => actual[key] === n[key])
      && m.talentRowRequirement(n.job, n.branch, n.row) === n.requiredPoints, `Catalog changed: ${n.id}`);
  }
  const caseKey = c => JSON.stringify([c.job, c.branch, [...c.paths].sort()]);
  const expectedCases = new Map();
  for (const [job, branches] of Object.entries(m.k)) for (let branch = 0; branch < branches.length; branch++) {
    const nodes = [...actualNodes.values()].filter(n => n.job === job && n.branch === branch), groups = new Map();
    for (const node of nodes) if (node.path) {
      const group = node.path.slice(0, node.path.lastIndexOf("."));
      if (!groups.has(group)) groups.set(group, new Set());
      groups.get(group).add(node.path);
    }
    let choices = [[]];
    for (const paths of groups.values()) choices = choices.flatMap(prefix => [...paths].map(path => [...prefix, path]));
    for (const paths of choices) expectedCases.set(caseKey({ job, branch, paths }),
      nodes.filter(n => !n.path || paths.includes(n.path)));
  }
  check(solved.cases.length === expectedCases.size && new Set(solved.cases.map(caseKey)).size === expectedCases.size,
    "Path-case coverage mismatch");
  const expectedTargets = new Set();
  for (const [index, info] of solved.cases.entries()) {
    const nodes = expectedCases.get(caseKey(info));
    check(info.id === index && nodes && info.allowedNodes === nodes.length, `Invalid path case: ${index}`);
    for (const node of nodes) expectedTargets.add(`${index}/${node.id}`);
  }
  check(solved.plans.length === expectedTargets.size, "Target-plan coverage mismatch");
  const seen = new Set(), covered = new Set();
  let pointAdds = 0, normalizations = 0, maxUsed = 0;
  for (const [index, plan] of solved.plans.entries()) {
    const key = `${plan.case}/${plan.target}`, info = solved.cases[plan.case];
    check(expectedTargets.has(key) && !seen.has(key), `Duplicate or unexpected target plan: ${key}`);
    seen.add(key);
    const target = actualNodes.get(plan.target), desired = Object.entries(plan.points);
    check(plan.rank === target.maxRank && plan.points[plan.target] === target.maxRank, `Target is not maxed: ${key}`);
    for (const [id, rank] of desired) {
      const node = actualNodes.get(id);
      check(node && node.job === info.job && node.branch === info.branch && (!node.path || info.paths.includes(node.path)), `Unexpected talent in plan: ${key}/${id}`);
      check(Number.isSafeInteger(rank) && rank > 0 && rank <= node.maxRank, `Invalid rank in plan: ${key}/${id}`);
    }
    const total = desired.reduce((sum, [, rank]) => sum + rank, 0);
    check(total <= budget, `Talent budget exceeded: ${key} uses ${total}`);
    for (const path of info.paths) check(desired.some(([id]) => actualNodes.get(id).path === path), `Missing path commitment: ${key}/${path}`);
    desired.sort(([a], [b]) => m.d[a].row - m.d[b].row || m.d[a].col - m.d[b].col);
    const points = Object.create(null);
    let changed = true;
    while (changed) {
      changed = false;
      for (const [id, rank] of desired) while ((points[id] ?? 0) < rank && m.w(m.d[id], info.job, budget, points, info.branch)) {
        points[id] = (points[id] ?? 0) + 1;
        pointAdds++;
        changed = true;
      }
    }
    check(Object.keys(points).length === desired.length && desired.every(([id, rank]) => points[id] === rank), `Game replay cannot reach target: ${key}`);
    check(m.cp(points), `Game save validation rejected plan: ${key}`);
    const normalized = m.cq(Object.entries(points), info.job, budget, info.branch);
    check(Object.keys(normalized).length === desired.length && desired.every(([id, rank]) => normalized[id] === rank), `Game save normalization changed plan: ${key}`);
    normalizations++;
    maxUsed = Math.max(maxUsed, total);
    covered.add(plan.target);
    if ((index + 1) % 500 === 0) {
      console.log(`Talent replay: ${index + 1}/${solved.plans.length}`);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  check(seen.size === expectedTargets.size && covered.size === actualNodes.size, "Incomplete runtime talent coverage");
  return { plansChecked: seen.size, talentsCovered: covered.size, pointAdds, normalizations, maxUsed };
}
