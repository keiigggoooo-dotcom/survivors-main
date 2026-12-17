import assert from "node:assert/strict";

export async function verifyTalentGates(page, context, baseUrl) {
  const report = await page.evaluate(async () => {
    const m = await import("./build/soul_linker-JI7_ZzFw.js"), t = window.__roTest;
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const ordinary = [5, 10, 15, 20, 25, 30, 35, 40, 45];
    const mounted = [2, 10, 15, 19, 25, 30, 35, 40, 45];
    const parse = html => new DOMParser().parseFromString(html, "text/html");
    const baseTalents = Object.values(m.d).filter(node => !node.advanced);
    let changedNodes = 0;
    for (const node of baseTalents) {
      const required = m.talentRowRequirement(node.job, node.branch, node.row);
      const target = ["knight", "crusader"].includes(node.job) && node.branch === 0;
      const expected = target && node.row === 1 ? 2 : target && node.row === 4 ? 19 : node.row * m.P;
      check(required === expected, `Unexpected gate: ${node.id}`);
      if (required !== node.row * m.P) changedNodes++;
    }
    const cases = [];
    for (const job of ["knight", "crusader"]) {
      const nodes = baseTalents.filter(n => n.job === job && n.branch === 0)
        .sort((a, b) => a.row - b.row || a.col - b.col);
      const groups = [...new Set(Object.keys(m.k[job][0].paths).map(p => p.slice(0, p.lastIndexOf("."))))]
        .map(group => Object.keys(m.k[job][0].paths).filter(p => p.startsWith(group + ".")));
      check(groups.length === 2 && groups.every(g => g.length === 2), `Unexpected paths: ${job}`);
      const firstRow = Object.fromEntries(nodes.filter(n => n.row === 0).map(n => [n.id, n.maxRank]));
      check(Object.values(firstRow).reduce((a, b) => a + b, 0) === 2, `First-row capacity: ${job}`);
      const row2 = nodes.find(n => n.row === 1 && !n.path), row5 = nodes.find(n => n.row === 4 && !n.path);
      check(m.w(row2, job, 50, firstRow, 0), `Second row remains locked: ${job}`);
      const onePoint = { ...firstRow }; onePoint[nodes.find(n => n.row === 0).id]--;
      check(!m.u(row2, onePoint), `Second row opens before two points: ${job}`);
      const hero = t.make(job); hero.spec = 0; hero.talents = {};
      let html = parse(t.talentTreeHtml(hero, 0));
      for (let branch = 0; branch < 3; branch++) {
        const labels = [...html.querySelectorAll(`.tree-col.t${branch} .tier span`)].map(n => Number(n.textContent));
        check(JSON.stringify(labels) === JSON.stringify(branch === 0 ? mounted : ordinary), `Game labels: ${job}/${branch}`);
      }
      for (const node of [row2, row5]) {
        const expected = m.t("Requiere {n} puntos en {branch}.", {
          n: m.talentRowRequirement(job, 0, node.row), branch: m.k[job][0].name,
        });
        check(parse(t.talentTooltip(hero, node)).body.textContent.includes(expected), `Game tooltip: ${node.id}`);
      }
      hero.talents = firstRow;
      check(parse(t.talentTreeHtml(hero, 0)).querySelector(".tree-col.t0 .tier").classList.contains("open"), `Game second-row marker: ${job}`);
      let uiPrefix;
      for (const firstPath of groups[0]) for (const secondPath of groups[1]) {
        const allowed = nodes.filter(n => !n.path || n.path === firstPath || n.path === secondPath);
        const prefix = Object.fromEntries(allowed.filter(n => n.row < 4).map(n => [n.id, n.maxRank]));
        check(Object.values(prefix).reduce((a, b) => a + b, 0) === 19, `Four-row capacity: ${job}/${firstPath}`);
        check(m.w(row5, job, 50, prefix, 0), `Fifth row remains locked: ${job}/${firstPath}`);
        const eighteen = { ...prefix }, lastEarlier = allowed.find(n => n.row === 3 && n.path);
        eighteen[lastEarlier.id]--;
        check(!m.u(row5, eighteen), `Fifth row opens before nineteen points: ${job}`);
        const saved = { ...prefix, [row5.id]: 2 };
        check(m.cp(saved), `Legal save rejected: ${job}`);
        const normalized = m.cq(Object.entries(saved), job, 50, 0);
        check(Object.keys(normalized).length === Object.keys(saved).length
          && Object.entries(saved).every(([id, rank]) => normalized[id] === rank), `Legal save pruned: ${job}`);
        check(m.l(row5, saved), `Legal fifth-row refund blocked: ${job}`);
        check(!m.l(lastEarlier, saved), `Refund can starve the fifth row: ${job}`);
        const points = {};
        for (const node of allowed) while (m.w(node, job, 50, points, 0)) points[node.id] = (points[node.id] ?? 0) + 1;
        check(Object.values(points).reduce((a, b) => a + b, 0) === 50, `Point budget: ${job}`);
        check(allowed.some(n => n.row === 9 && points[n.id] === 1) && m.cp(points), `Final row unreachable: ${job}`);
        if (!uiPrefix) uiPrefix = prefix;
      }
      hero.talents = uiPrefix;
      html = parse(t.talentTreeHtml(hero, 0));
      check(html.querySelectorAll(".tree-col.t0 .tier")[3].classList.contains("open"), `Game fifth-row marker: ${job}`);
      cases.push({ job, secondRow: 2, fifthRow: 19, pathCombinations: 4,
        row2: row2.id, row5: row5.id, prefix: Object.entries(uiPrefix), labels: mounted });
    }
    return { changedNodes, cases };
  });

  const talentPage = await context.newPage(), errors = [];
  talentPage.on("pageerror", error => errors.push(error.message));
  try {
    await talentPage.goto(new URL("talents.html", baseUrl).href);
    await talentPage.waitForSelector('.job[data-job="knight"]');
    await talentPage.locator('.lang button[data-l="en"]').click();
    for (const entry of report.cases) {
      await talentPage.locator(`.job[data-job="${entry.job}"]`).click();
      assert.deepEqual(await talentPage.locator(".tree").first().locator(".tier span").allTextContents(), entry.labels.map(String));
      await talentPage.locator(`[data-t="${entry.row2}"]`).hover();
      assert.match(await talentPage.locator("#tip").innerText(), /Requires 2 points/);
      const clicks = entry.prefix.flatMap(([id, rank]) => Array(rank).fill(id));
      for (const id of clicks.slice(0, -1)) await talentPage.locator(`[data-t="${id}"]`).click();
      await talentPage.locator(`[data-t="${entry.row5}"]`).hover();
      assert.match(await talentPage.locator("#tip").innerText(), /Requires 19 points/);
      assert.match(await talentPage.locator(`[data-t="${entry.row5}"]`).getAttribute("class"), /locked/);
      await talentPage.locator(`[data-t="${clicks.at(-1)}"]`).click();
      assert.match(await talentPage.locator(`[data-t="${entry.row5}"]`).getAttribute("class"), /can/);
      await talentPage.locator(`[data-t="${entry.row5}"]`).click();
      await talentPage.locator(`[data-t="${entry.row5}"]`).click();
      assert.equal(await talentPage.locator(`[data-t="${entry.row5}"] .rk`).innerText(), "2/5");
      await talentPage.locator(`[data-t="${entry.row5}"]`).click({ button: "right" });
      assert.equal(await talentPage.locator(`[data-t="${entry.row5}"] .rk`).innerText(), "1/5");
    }
    await talentPage.locator('.lang button[data-l="zh-TW"]').click();
    assert.match(await talentPage.locator("#foot").innerText(), /各排所需點數標示在該排旁/);
    await talentPage.locator('.lang button[data-l="en"]').click();
    assert.equal(errors.length, 0, errors.join("\n"));
    return { changedNodes: report.changedNodes, cases: report.cases.map(({ prefix, ...entry }) => entry),
      plannerClicksAndRefunds: "passed", pageErrors: errors };
  } finally {
    await talentPage.close();
  }
}
