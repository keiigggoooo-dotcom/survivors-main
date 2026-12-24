// Two players: each sees the other's costume at the south gate and in a party battle.
// Runs the real battle service locally. No message can reach real players.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createPartyServer } from "../server/party-server.mjs";
import { townRealtimeFixture } from "./fixtures/town-realtime.mjs";

const repo = new URL("../", import.meta.url), game = new URL("ro-survivors-frontend-2026-12-02/", repo);
const results = fileURLToPath(new URL("test-results/costumes/", repo));
await mkdir(results, { recursive: true });
const main = await readFile(new URL("build/main-B5fPZH1M.js", game), "utf8");
const town = JSON.parse(await readFile(new URL("standalone-town-config.json", game), "utf8"));
town.room += "-costume-test-" + crypto.randomUUID().slice(0, 8);
delete town.chatRelay;
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const battle = createPartyServer(), battleURL = await battle.listen(), bus = await townRealtimeFixture();
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0", "--party-server", battleURL], { cwd: repo });
let browser;
const people = [];
try {
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Server startup timeout")), 10000);
    let output = "";
    server.stdout.on("data", data => {
      const match = (output += data).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true,
    args: ["--enable-unsafe-swiftshader", "--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
  const hook = `
    Be.fpsCap=true;Be.fpsLimit=15;
    window.costumeTest = {
      make(name, look) {
        io({...OI("swordsman"), id:"online", name, slot:0, job:"swordsman", look:{hair:1,hairColor:0,cloth:0,...look},
          record:II(), createdAt:Date.now(), level:1, jobLevel:1});
        window.dispatchEvent(new Event("ro-local-save-imported"));
      },
      plaza:()=>ce, world:()=>W, designer:()=>ce?.npcs.find(npc=>npc.id==="costume-designer"),
      other:()=>[...(ce?.others.values()??[])][0]?.player, mate:()=>[...(W?.coop?.mates.values()??[])][0]?.avatar?.player,
      wears:player=>player ? player.sprite.sheets.custom?.id ?? "normal" : null,
      roles:player=>[...player.sprite.sprites].filter(([,s])=>s.visible).map(([role])=>role),
    };`;
  async function join(name, look) {
    const context = await browser.newContext({ serviceWorkers: "block", locale: "zh-TW", viewport: { width: 1100, height: 760 } });
    await context.grantPermissions(["local-network-access"]);
    const page = await context.newPage();
    page.errors = [];
    page.setDefaultTimeout(30000);
    page.on("pageerror", error => page.errors.push(error.message));
    await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
    await page.route("**/standalone-town-config.json", route => route.fulfill({ json: town }));
    await page.route("**/cloud-save-config.json", route => route.fulfill({ json: {} }));
    await page.route("**/vendor/supabase-client.js", route => route.fulfill({ contentType: "text/javascript", body: bus.vendorSource }));
    await page.route(url, async route => {
      const response = await route.fetch(), headers = { ...response.headers() };
      headers["content-security-policy"] = headers["content-security-policy"].replace("connect-src 'self'", `connect-src 'self' ${bus.address}`);
      await route.fulfill({ response, headers });
    });
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.costumeTest && !document.querySelector("#sp-play").disabled, null, { timeout: 90000 });
    await page.locator("#sp-play").click();
    await page.locator("#charselect:not(.hidden)").waitFor();
    await page.evaluate(([name, look]) => costumeTest.make(name, look), [name, look]);
    await page.locator("#btn-town").click();
    await page.locator('#south-gate-town[data-connection="online"]').waitFor();
    await page.locator("#loading").waitFor({ state: "hidden", timeout: 90000 });
    people.push(page);
    return page;
  }
  // The second player wears a costume that this copy of the game does not have.
  const [a, b] = await Promise.all([join("時裝甲", { gender: "f" }), join("時裝乙", { gender: "m", costume: "not-here" })]);
  await b.waitForFunction(() => costumeTest.wears(costumeTest.other()) === "normal");

  // She stands in the bottom left corner, out of sight from the arrival point.
  await a.waitForFunction(() => costumeTest.designer());
  const place = await a.evaluate(() => { const { x, y } = costumeTest.designer(), p = costumeTest.plaza().player; return { x: x / 32, y: y / 32, away: Math.hypot(x - p.x, y - p.y) / 32 }; });
  assert.ok(place.x < 140 && place.y > 105 && place.away > 50, JSON.stringify(place));
  assert.ok(!await a.evaluate(() => { const r = costumeTest.designer().label.getBoundingClientRect(); return r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight && r.width > 0; }), "not visible on arrival");
  // Walk the whole way, as a player would.
  await a.evaluate(() => { const { x, y } = costumeTest.designer(); costumeTest.plaza().moveTo(x, y); });
  await a.locator(".costume-list").waitFor({ timeout: 60000 });
  await a.locator('.costume-option[data-costume="mint"]').click();
  await a.waitForTimeout(700);
  await a.screenshot({ path: `${results}online-designer-window.png` });
  await a.locator("#st-ok").click();
  await a.locator("#st-close").click();
  await b.waitForFunction(() => costumeTest.wears(costumeTest.other()) === "mint");
  await a.waitForTimeout(400);
  await a.screenshot({ path: `${results}online-designer.png` });
  // The rest happens side by side again.
  await b.evaluate(() => { const p = costumeTest.plaza(), o = [...p.others.values()][0]; p.player.x = o.x + 60; p.player.y = o.y; });
  await a.waitForFunction(() => costumeTest.wears(costumeTest.other()) === "normal");
  await b.waitForTimeout(400);
  await b.screenshot({ path: `${results}online-town.png` });
  console.log("Town: the designer is found, the costume is seen, an unknown one shows the normal look.");

  const open = async page => { if (!await page.locator(".standalone-party").isVisible()) await page.locator("#town-party").click(); };
  await open(a);
  await a.locator('[data-party-action="create"]').click();
  await a.locator(".party-members").waitFor();
  // The code arrives a moment after the window opens.
  await a.waitForFunction(() => /^[A-Z0-9]{6}$/.test(document.querySelector("#party-current-code")?.value ?? ""));
  const code = await a.locator("#party-current-code").inputValue();
  await open(b);
  await b.locator(".party-more summary").click();
  await b.locator("#party-room-code").fill(code);
  assert.equal(await b.locator("#party-room-code").inputValue(), code);
  await b.locator('[data-party-action="join"]').click();
  await b.locator(".party-members").waitFor();
  await a.locator('[data-party-action="trip"]').click();
  await a.locator('#stg-list .stg-card[data-i="0"]').click();
  await a.locator("#stg-go").click();
  await a.locator("#npc-options button.primary").click();
  for (const page of [a, b]) {
    await page.waitForFunction(() => document.querySelector(".standalone-party .party-trip-text")?.textContent);
    if(page===b)await page.locator('[data-party-action="ready"]').click();
  }
  await a.locator('[data-party-action="start"]').click();
  for (const page of [a, b]) await page.waitForFunction(() => costumeTest.world()?.coop?.started && costumeTest.mate(), null, { timeout: 90000 });
  await b.waitForFunction(() => costumeTest.wears(costumeTest.mate()) === "mint");
  assert.equal(await a.evaluate(() => costumeTest.wears(costumeTest.mate())), "normal");
  // The other player's attacks flash on this screen as well.
  await b.waitForFunction(() => costumeTest.roles(costumeTest.mate()).includes("customTop"), null, { polling: 30 });
  await b.screenshot({ path: `${results}online-battle.png` });
  for (const page of [a, b]) assert.deepEqual(page.errors, []);
  console.log("Battle: the costume and its attack flashes are seen.");
} catch (error) {
  for (const [i, page] of people.entries()) await page.screenshot({ path: `${results}online-failed-${i}.png` }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  server.kill();
  await bus.close();
  await battle.close();
}
