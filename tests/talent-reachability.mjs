import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright";
import { collectTalentCatalog, replayTalentPlans, validateHistoricalControls } from "./talent-reachability-runtime.mjs";

const execute = promisify(execFile);
const repo = fileURLToPath(new URL("../", import.meta.url));
const output = new URL("../test-results/talent-reachability/", import.meta.url);
const python = process.env.RO_TEST_PYTHON || "python3";
const bundle = "build/soul_linker-JI7_ZzFw.js";
const save = (name, value) => writeFile(new URL(name, output), JSON.stringify(value, null, 2) + "\n");

async function runPython(args) {
  try {
    const result = await execute(python, args, { cwd: repo, timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
    process.stdout.write(result.stdout);
    process.stderr.write(result.stderr);
  } catch (error) {
    process.stdout.write(error.stdout ?? "");
    process.stderr.write(error.stderr ?? "");
    throw Error(`Talent Python checks failed (${error.killed ? "timed out" : error.code}): ${args.join(" ")}`);
  }
}

async function within(promise, milliseconds, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(`${label} timed out`)), milliseconds);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

let browser, server, phase = "model regression tests";
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
try {
  await runPython(["-m", "unittest", "discover", "-s", "tests", "-p", "talent_*_test.py"]);
  phase = "catalog collection";
  const sourcePath = new URL(`../ro-survivors-frontend-2026-12-02/${bundle}`, import.meta.url);
  const sourceHash = createHash("sha256").update(await readFile(sourcePath)).digest("hex");
  server = spawn(python, ["serve_local.py", "--no-browser", "--port", "0"], { cwd: repo, stdio: ["ignore", "pipe", "pipe"] });
  let serverError = "";
  server.stderr.on("data", chunk => { serverError = (serverError + chunk).slice(-4000); });
  const baseUrl = await within(new Promise((resolve, reject) => {
    let text = "";
    server.stdout.on("data", chunk => {
      text = (text + chunk).slice(-8000);
      const match = text.match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) resolve(match[0]);
    });
    server.once("error", reject);
    server.once("exit", code => reject(Error(`Talent test server exited (${code}): ${serverError}`)));
  }), 10000, "Talent test server startup");
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  page.on("console", message => {
    if (message.text().startsWith("Talent replay:")) console.log(message.text());
  });
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.route(baseUrl, route => route.fulfill({ contentType: "text/html",
    body: "<!doctype html><html><body>Isolated talent reachability regression</body></html>" }));
  await page.goto(baseUrl);
  const bundleUrl = new URL(bundle, baseUrl).href;
  const catalog = await within(page.evaluate(collectTalentCatalog, bundleUrl), 60000, "Talent catalog import");
  await save("catalog.json", catalog);
  console.log(`Talent catalog: ${catalog.classes.length} classes, ${catalog.trees.length} trees, ${catalog.nodes.length} talents.`);

  phase = "bounded reachability solver";
  await runPython(["tests/talent_reachability.py", "--catalog", fileURLToPath(new URL("catalog.json", output)),
    "--output", fileURLToPath(output)]);
  const model = JSON.parse(await readFile(new URL("model-summary.json", output), "utf8"));
  assert.equal(model.status, "passed");
  assert.equal(model.budget, 50);
  assert.equal(model.classes, catalog.classes.length);
  assert.equal(model.trees, catalog.trees.length);
  assert.equal(model.nodes, catalog.nodes.length);
  assert(model.negativeControls >= 16, "Historical gate controls must not be skipped");
  const controls = JSON.parse(await readFile(new URL("negative-controls.json", output), "utf8"));
  assert.equal(controls.length, model.negativeControls);
  assert(controls.every(control => control.passed), "A historical gate control did not detect the old bug");
  assert.equal(model.issues.length, 0);
  assert.equal(model.unknown.length, 0);
  assert.equal(model.witnessPlans, model.targetChecks);
  const solved = JSON.parse(await readFile(new URL("witness-plans.json", output), "utf8"));
  validateHistoricalControls(solved.cases, controls);
  phase = "original-game replay and save validation";
  const replay = await within(page.evaluate(replayTalentPlans, { bundleUrl, catalog, solved }), 300000, "Talent runtime replay");
  await save("replay.json", replay);
  assert.equal(replay.plansChecked, model.targetChecks);
  assert.equal(replay.normalizations, model.targetChecks);
  assert.equal(replay.talentsCovered, catalog.nodes.length);
  assert.equal(pageErrors.length, 0, pageErrors.join("\n"));
  assert.equal(createHash("sha256").update(await readFile(sourcePath)).digest("hex"), sourceHash,
    "The game module changed during the audit; rerun against a stable version");
  const revision = await execute("git", ["rev-parse", "HEAD"], { cwd: repo }).then(r => r.stdout.trim(), () => null);
  await save("summary.json", { ...model, revision, sourceSha256: sourceHash, replay, pageErrors });
  console.log(`Passed: ${model.trees} talent trees, ${model.nodes} talents, ${model.configurations} path configurations, ${model.targetChecks} target plans; ${model.negativeControls} historical gate controls.`);
} catch (error) {
  await save("summary.json", { status: "failed", phase, error: error.message });
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
}
