import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { verifyStartupRecovery } from "./startup-recovery-browser.mjs";
import { verifyExtensions } from "./extensions-browser.mjs";
import { verifyCharacterPreviews } from "./character-previews-browser.mjs";

const root = new URL("../", import.meta.url);
const index = JSON.parse(await readFile(new URL("ro-survivors-frontend-2026-12-02/assets/startup-packs.json", root)));
const serviceWorkers = process.env.RO_STARTUP_WORKER === "1" ? "allow" : "block";
const runs = Number(process.env.RO_STARTUP_RUNS || 1);
const mbps = Number(process.env.RO_STARTUP_MBPS || 0);
assert.ok(Number.isSafeInteger(runs) && runs > 0, "RO_STARTUP_RUNS must be a positive integer");
assert.ok(Number.isFinite(mbps) && mbps >= 0, "RO_STARTUP_MBPS must be a nonnegative number");
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(root), stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  const [line] = await once(server.stdout, "data", { signal: AbortSignal.timeout(10000) });
  const url = line.toString().match(/http:\/\/127\.0\.0\.1:\d+\//)[0];
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--enable-unsafe-swiftshader"] });
  const samples = [];
  for (let i = 0; i < runs; i++) {
    const context = await browser.newContext({ serviceWorkers, locale: "zh-TW" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => { if (!response.ok() && response.status() >= 400) errors.push(response.url()); });
    page.on("console", msg => { if (msg.text().includes("[startup assets]")) errors.push(msg.text()); });
    await page.addInitScript(() => performance.setResourceTimingBufferSize(5000));
    if (mbps) {
      const session = await context.newCDPSession(page);
      await session.send("Network.enable");
      await session.send("Network.emulateNetworkConditions", {
        offline: false, latency: 30, downloadThroughput: mbps * 125000, uploadThroughput: -1,
      });
    }
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => ["sp-play", "sp-town"].every(id => document.getElementById(id)?.disabled === false));
    const sample = await page.evaluate(() => {
      const resources = [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")]
        // Some builds of Chrome also list the tab icon, which is not part of the game.
        .filter(entry => entry.name.startsWith(location.origin + "/") && !entry.name.endsWith("/favicon.ico"))
        .map(entry => ({ path: entry.name.slice(location.origin.length), bytes: entry.encodedBodySize, decoded: entry.decodedBodySize, start: Math.round(entry.startTime), end: Math.round(entry.responseEnd) }));
      return {
        readyMs: Math.round(performance.now()), requests: resources.length,
        bytes: resources.reduce((n, item) => n + item.bytes, 0),
        decodedBytes: resources.reduce((n, item) => n + item.decoded, 0), resources,
      };
    });
    sample.serviceWorkers = serviceWorkers;
    if (serviceWorkers === "allow") await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    assert.deepEqual(errors, []);
    const {resources, ...metrics} = sample;
    const paths = resources.map(row => row.path);
    const packed = paths.filter(path => path.startsWith("/assets/packs/"));
    assert.deepEqual(packed.sort(), index.startup.packs.map(pack => "/assets/" + pack.file).sort());
    assert.ok(!paths.includes("/standalone-town.js"));
    assert.ok(!paths.some(path => /\/standalone-(stage-state|pyramid-status)\.js/.test(path)), "load checkpoint effects when entering the pyramid");
    assert.ok(!paths.some(path=>/^\/standalone-guild-(artifact|wearable)/.test(path)), "load rentals and costumes after the title screen");
    assert.ok(!paths.includes("/standalone-party-ui.js"), "the party menu loads at the south gate");
    assert.ok(!paths.includes("/standalone-party-chat.js"), "party chat loads when joining a battle");
    assert.ok(!paths.includes("/standalone-smith-reroll.js"), "the skill reroll loads with the smith");
    assert.ok(!paths.includes("/build/collision.wasm"), "no collision download on the title screen");
    assert.ok(!paths.some(path => /\/pk-arena\/(?!index\.js)/.test(path)), "the PK arena loads when its NPC is asked");
    // 9 100 000 until Phreeoni: 9 142 371 with his skills and the text of both bosses.
    // 9 173 527 with the New Year Festival and its cards.
    assert.ok(metrics.decodedBytes <= 9_200_000, "decoded title byte budget exceeded: " + metrics.decodedBytes);
    // 126: the Snow Festival module (standalone-xmas.js) registers its stage at startup.
    // 127: its cards (standalone-xmas-cards.js) register with the other monster cards.
    // 128: the raid menus (standalone-raid-menu.js) and interface text
    // (standalone-ui-text.js) are both imported by the game.
    // 129: the Abyss Lake stage and its cards (standalone-abyss-lake.js). The rules of its raid load with the run.
    assert.ok(!paths.includes("/standalone-abyss-raid.js"), "raid rules load when the run starts");
    assert.ok(!paths.includes("/standalone-dark-lord-raid.js"), "raid battles load when the run starts");
    assert.ok(!paths.some(path => /^\/standalone-card-cooldowns\.(js|css)$/.test(path)), "card cooldowns load with the battle HUD");
    assert.ok(!paths.includes("/standalone-battle-controls.js") && !paths.includes("/standalone-party-loot-feed.js"),
      "load shortcuts and drop notifications with the battle HUD");
    assert.ok(!paths.includes("/standalone-raid-threat.js"), "threat rings load with the raid HUD");
    // 130: battle pacing (standalone-battle-pace.js) is shared by the engine and the renderer.
    // 131: the Sphinx Dungeon B5 stage and its cards (standalone-sphinx.js).
    // 132: the title and character screens pace their own drawing (standalone-idle-ticker.js).
    // 133: the per-skill auto-cast switch (standalone-skill-toggle.js) is part of the engine.
    // 134: the costume MOD (extensions/costumes/index.js) registers its hooks at startup.
    // 135: the Turtle Island stage and its cards (standalone-turtle-island.js).
    // 136: translated release notes (release-translations.json) are kept out of release.json.
    // 137: the PK arena MOD (extensions/pk-arena/index.js) registers its NPC.
    // 138: the librarian MOD (extensions/guide/index.js) registers its Wiki page at startup.
    assert.ok(!paths.some(path => /^\/extensions\/guide\/(?!index\.js)/.test(path)), "the librarian's page loads when it is opened");
    // 139: the search which leads monsters to the player (standalone-flow-field.js) is part of the engine.
    // 140: the sprite batches' GPU buffer (standalone-instance-buffer.js) is part of the renderer.
    // 141: the Sograt Desert stage and Phreeoni (standalone-phreeoni.js).
    // 142: the Ice Dungeon stage and its cards (standalone-ice-dungeon.js).
    // 143: the Nameless Island Abbey stage and its cards (standalone-nameless-abbey.js).
    // 144: with them the startup images and sounds need a fourth pack.
    // 147: the New Year Festival MOD (extensions/new-year/) and the module that connects festivals
    // to the engine (standalone-festivals.js) register the stage at startup.
    // 148: its cards (extensions/new-year/cards.js) register with the other monster cards.
    assert.ok(metrics.requests <= 148, "title request budget exceeded");
    // Worker responses can appear as already decompressed in Resource Timing.
    if (serviceWorkers === "block") assert.ok(metrics.bytes <= 4_000_000, "compressed title byte budget exceeded");
    console.log(metrics);
    samples.push(sample);
    await context.close();
  }
  await mkdir(new URL("test-results/", root), { recursive: true });
  await writeFile(new URL("test-results/startup.json", root), JSON.stringify(samples, null, 2));
  await verifyExtensions(browser, url, index);
  await verifyCharacterPreviews(browser, url);
  await verifyStartupRecovery(browser, url, index);
} finally {
  server.kill();
  await browser?.close();
}
