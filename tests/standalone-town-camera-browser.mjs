import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const repo = fileURLToPath(new URL("../", import.meta.url));
const results = new URL("../test-results/town-camera/", import.meta.url);
await mkdir(results, { recursive: true });
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: repo });
const url = await new Promise((resolve, reject) => {
  let text = "";
  const timer = setTimeout(() => reject(new Error("Camera test server did not start")), 10000);
  server.stdout.on("data", chunk => {
    text += chunk;
    const match = text.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (match) { clearTimeout(timer); resolve(match[0]); }
  });
});
const config = JSON.parse(await readFile(new URL("../ro-survivors-frontend-2026-12-02/standalone-town-config.json", import.meta.url), "utf8"));
config.room += "-camera-" + Date.now().toString(36);
const main = await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
const hook = `window.__cameraHarness={camera:ut,lobby:()=>ce,cellSize:ta,tileSize:dt,make(){const c={...OI('swordsman'),id:crypto.randomUUID(),name:'鏡頭測試',slot:0,job:'swordsman',look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:1,jobLevel:1};io(c);window.dispatchEvent(new Event('ro-local-save-imported'));}};`;
let browser;
const report = { cases: [], pageErrors: [] };
async function participant(mobile) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 859, height: 1694 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: "block" });
  const page = await context.newPage();
  page.on("pageerror", error => report.pageErrors.push(error.message));
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  await page.route("**/standalone-town-config.json", route => route.fulfill({ json: config }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__cameraHarness && !document.querySelector("#sp-play").disabled, null, { timeout: 120000 });
  await page.locator("#sp-play").click();
  await page.locator("#charselect:not(.hidden)").waitFor();
  await page.evaluate(() => { const h = window.__cameraHarness; h.make(); h.camera.zoom = h.camera.targetZoom = 0.9; });
  await page.locator("#btn-town").click();
  await page.locator('#south-gate-town[data-connection="online"]').waitFor({ timeout: 120000 });
  await page.locator("#loading").waitFor({ state: "hidden", timeout: 120000 });
  return { context, page };
}
async function inspectView(page, name, zoom, yaw, capture = false, grid = { x: 168.5, y: 22.5 }) {
  await page.evaluate(({ zoom, yaw, grid }) => {
    const h = window.__cameraHarness, lobby = h.lobby(), p = lobby.walk.nearestWalkable(grid.x * h.cellSize, grid.y * h.cellSize);
    lobby.keys.clear(); lobby.movePath = null;
    [lobby.player.x, lobby.player.y] = p;
    h.camera.zoom = h.camera.targetZoom = zoom;
    h.camera.yaw = h.camera.targetYaw = yaw;
    lobby.bubble(lobby.myId, "南門鏡頭範圍測試");
  }, { zoom, yaw, grid });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
  const value = await page.evaluate(async () => {
    const h = window.__cameraHarness, lobby = h.lobby(), world = lobby.world3d;
    const camera = await import('/standalone-town-camera.js');
    const protocol = await import('/standalone-town-protocol.js');
    const area = protocol.createTownArea(lobby.map.walk, h.cellSize);
    const bounds = camera.terrainCameraBounds(lobby.map, area, h.tileSize);
    const footprint = camera.groundViewFootprint(world);
    const outside = !footprint ? Infinity : Math.max(0, ...footprint.flatMap(p => [bounds.x0 - p.x, p.x - bounds.x1, bounds.y0 - p.y, p.y - bounds.y1]));
    const feet = world.project(lobby.player.x, lobby.player.y);
    const head = world.project(lobby.player.x, lobby.player.y, world.spriteLift(92));
    const bubble = lobby.bubbles.get(lobby.myId).el.getBoundingClientRect();
    const heading = document.querySelector('.town-heading').getBoundingClientRect();
    const bubbleBehindHeading = bubble.x < heading.right && bubble.right > heading.x && bubble.y < heading.bottom && bubble.bottom > heading.y;
    return { viewport: [innerWidth, innerHeight], effectiveZoom: h.camera.zoom, outside, bounds, focus: { x: world.target.x, y: world.target.z }, feet, head, bubble: { x: bubble.x, y: bubble.y, right: bubble.right, bottom: bubble.bottom }, bubbleBehindHeading, boundaryElements: document.querySelectorAll('.town-boundary').length, validPlayerCell: lobby.walk.walkable(lobby.player.x, lobby.player.y) };
  });
  report.cases.push({ name, requestedZoom: zoom, yaw, ...value });
  assert.equal(value.validPlayerCell, true, name + ': original walking area must remain valid');
  assert.ok(value.outside < 1.5, name + ': frustum reaches missing terrain by ' + value.outside);
  assert.equal(value.boundaryElements, 0);
  assert.ok(value.head.x >= 0 && value.head.x < value.viewport[0] && value.head.y >= 0 && value.feet.y < value.viewport[1], name + ': player is outside the viewport');
  assert.ok(value.bubble.y >= 0 && value.bubble.x >= 0 && value.bubble.right <= value.viewport[0], name + ': speech bubble is clipped');
  assert.equal(value.bubbleBehindHeading, false, name + ': speech bubble is hidden behind the status window');
  if (capture) await page.screenshot({ path: fileURLToPath(new URL(name + '.png', results)), animations: "disabled" });
}
try {
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true, args: ["--enable-unsafe-swiftshader"] });
  const desktop = await participant(false);
  for (const [name, width, height] of [["tall", 859, 1694], ["desktop", 1280, 900], ["landscape", 859, 540]]) {
    await desktop.page.setViewportSize({ width, height });
    for (const zoom of [0, 0.3, 1]) for (const yaw of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      const caseName = `${name}-zoom-${zoom}-yaw-${Math.round(yaw * 100)}`;
      await inspectView(desktop.page, caseName, zoom, yaw, yaw === 0 || name === "tall" && zoom === 0.3);
      if (name === "tall" && zoom === 0.3 && yaw === 0) {
        const target = await desktop.page.evaluate(() => {
          const h = window.__cameraHarness, lobby = h.lobby(), player = lobby.player;
          for (const [dx, dy] of [[0, 3], [2, 2], [-2, 2], [0, 2], [2, 0]]) {
            const x = player.x + dx * h.cellSize, y = player.y + dy * h.cellSize;
            if (!lobby.walk.lineClear(player.x, player.y, x, y)) continue;
            const screen = lobby.world3d.project(x, y);
            if (screen.x > 250 && screen.x < innerWidth - 160 && screen.y > 160 && screen.y < innerHeight - 280) return { x, y, screen };
          }
          throw new Error('No visible camera-edge click destination');
        });
        await desktop.page.mouse.click(target.screen.x, target.screen.y);
        await desktop.page.waitForFunction(target => {
          const lobby = window.__cameraHarness.lobby();
          return !lobby.movePath && Math.hypot(lobby.player.x - target.x, lobby.player.y - target.y) < 12;
        }, target, { timeout: 20000 });
        report.clickPickingAtClampedCamera = true;
      }
    }
  }
  await desktop.page.setViewportSize({ width: 859, height: 1694 });
  await inspectView(desktop.page, 'tall-northmost', 1, 0, true, { x: 168.5, y: 18.5 });
  report.walkingAreaStillBlocks = await desktop.page.evaluate(() => {
    const h = window.__cameraHarness, lobby = h.lobby();
    h.app?.ticker?.stop();
    lobby.keys.add('w');
    for (let i = 0; i < 600; i++) {
      lobby.tick(0.05);
      if (!lobby.walk.walkable(lobby.player.x, lobby.player.y) || lobby.player.y < 18 * h.cellSize) throw new Error('Walking boundary changed');
    }
    lobby.keys.clear(); lobby.tick(0.016);
    h.app?.ticker?.start();
    return true;
  });
  await desktop.page.locator("#town-exit").click();
  await desktop.page.locator("#charselect:not(.hidden)").waitFor();
  assert.equal(await desktop.page.evaluate(() => window.__cameraHarness.camera.targetZoom), 0.9);
  await desktop.page.locator("#btn-play").click();
  await desktop.page.waitForFunction(() => window.__cameraHarness.lobby()?.map.name === 'prontera_plaza', null, { timeout: 120000 });
  assert.equal(await desktop.page.evaluate(() => Object.hasOwn(window.__cameraHarness.lobby().world3d, 'setView')), false);
  report.guardRestoredOnExit = true;
  await desktop.context.close();
  const mobile = await participant(true);
  for (const zoom of [0, 0.3, 1]) for (const yaw of [0, Math.PI / 2]) {
    await inspectView(mobile.page, `mobile-zoom-${zoom}-yaw-${Math.round(yaw * 100)}`, zoom, yaw, true);
  }
  assert.deepEqual(report.pageErrors, []);
  report.ok = true;
} catch (error) {
  report.ok = false; report.error = error.stack; process.exitCode = 1;
  for (const context of browser?.contexts() ?? []) for (const page of context.pages()) await page.screenshot({ path: fileURLToPath(new URL('failure.png', results)) }).catch(() => {});
} finally {
  let timer;
  await Promise.race([Promise.resolve(browser?.close()), new Promise(resolve => { timer = setTimeout(resolve, 10000); })]);
  clearTimeout(timer); server.kill('SIGKILL');
  await writeFile(new URL('report.json', results), JSON.stringify(report, null, 2));
}
process.stdout.write(JSON.stringify({ ok: report.ok, cases: report.cases.length, lastCase: report.cases.at(-1), clickPickingAtClampedCamera: report.clickPickingAtClampedCamera, walkingAreaStillBlocks: report.walkingAreaStillBlocks, guardRestoredOnExit: report.guardRestoredOnExit, error: report.error }, null, 2) + '\n', () => process.exit(process.exitCode ?? 0));
