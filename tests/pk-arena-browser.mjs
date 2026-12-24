// The PK arena with five real browsers against a local battle service, all from the
// South Gate: a party of two and players on their own, skill cards, everyone on one map, target lock and skill priority,
// defeats and revivals, a reconnect, and a save that stays as it was. Two parts run side by
// side, each with its own service and browser: "gate" (the NPC, opening hours and public
// rooms) and "arena" (the party and the fight). Name one of them to run it alone.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { battleAccounts } from "./fixtures/battle-artifacts.mjs";
import { createPartyServer } from "../server/party-server.mjs";
import { createPkArena } from "../server/pk-arena.mjs";
import { pkKit } from "../server/pk-arena-kit.mjs";
import { PK_HALL, pkNid } from "../ro-survivors-frontend-2026-12-02/extensions/pk-arena/protocol.js";
import { townRealtimeFixture } from "./fixtures/town-realtime.mjs";

const PARTS = ["gate", "arena"], part = process.argv[2];
if (!part) {
  const codes = await Promise.all(PARTS.map(name => new Promise(resolve => spawn(process.execPath, [fileURLToPath(import.meta.url), name], { stdio: "inherit" }).once("exit", code => resolve(code ?? 1)))));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
assert.ok(PARTS.includes(part), "gate or arena");
const repo = new URL("../", import.meta.url), results = fileURLToPath(new URL("test-results/pk-arena/", repo));
await mkdir(results, { recursive: true });
const frontend = new URL("ro-survivors-frontend-2026-12-02/", repo);
const main = await readFile(new URL("build/main-B5fPZH1M.js", frontend), "utf8");
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
// At the gate the arena's clock stands still at 20:29:20 in Taiwan until the opening hours are checked.
let pkClock = () => (24 + 20 - 8) * 36e5 + (29 * 60 + 20) * 1000;
const artifactService=battleAccounts();
const pkArena = createPkArena({ now: () => pkClock() }), app = createPartyServer({ pkArena, artifactService, battleEntry:part==="gate"?{}:null }), base = await app.listen();
function openAllDay() { const { version } = pkArena.manage("gm", { mode: "read" }); pkArena.manage("gm", { mode: "now", version, rules: { openFrom: 0, openUntil: 0 } }); pkClock = Date.now; }
if (part === "arena") openAllDay();
const town = JSON.parse(await readFile(new URL("standalone-town-config.json", frontend), "utf8")); town.chatRelay = { enabled: false };
const bus = await townRealtimeFixture();
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0", "--party-server", base], { cwd: fileURLToPath(repo) });
const HEROES = [
  { name: "騎士甲", job: "swordsman", promotion: "knight", weapon: 1105, pet: "poring" },
  { name: "巫師乙", job: "mage", promotion: "wizard", weapon: 1601, pet: "" },
  { name: "獵人丙", job: "archer", promotion: "hunter", weapon: 1708, pet: "" },
  { name: "祭司丁", job: "acolyte", promotion: "priest", weapon: 1504, pet: "" },
  { name: "商人戊", job: "merchant", promotion: "blacksmith", weapon: 1301, pet: "", byPlaza: true },
];
const hook = `
Be.fpsCap = true; Be.fpsLimit = 15;
window.pkTest = {
  power: () => Math.round(hl(js()[0])),
  kit: () => zo(st("pk-swordsman")).map(({ slot, inst }) => [slot, inst.itemId, inst.cards.filter(Boolean)]),
  plaza: () => ce, world: () => W, arena: () => W?.modScene, stats: () => equippedStatsForTest(),
  saved: async () => { const { progressStorage } = await import("../save-storage.js"); return JSON.stringify([...progressStorage.keys()].sort().map(key => [key, progressStorage.getItem(key)])); },
  make({ name, job, promotion, weapon, pet }) {
    const id = "pk-" + job;
    io({ ...OI(job), id, name, slot: 0, job, promotion, look: { gender: "m", hair: 3, hairColor: 2, cloth: 0 }, record: II(), createdAt: Date.now(), level: 70, jobLevel: 50 });
    const hero = st(id);
    Object.assign(hero.stats, { str: 60, agi: 40, vit: 50, int: 60, dex: 60, luk: 20 });
    // Hydra (+5% ATK) in the weapon and Pupa (+HP) in the armor.
    for (const [slot, item, card] of [["weapon", weapon, 4035], ["armor", 2303, 4003], ["shoes", 2404], ["garment", 2503]]) {
      if (!Ae[item] || card && !Zt[card]) throw Error("Missing item " + item);
      const gear = { ...Lh(item, ig(item, 4)), quality: 4, tier: 4, refine: 5, affixes: [] };
      if (card) gear.cards[0] = card;
      hero.inventory.push(gear); hero.equipped[slot] = gear.uid;
    }
    // A relic ring can hold two jewels even though the smith cannot refine it.
    if (job === "swordsman") {
      const ring = { ...Lh(2678, ig(2678, 5)), quality: 5, tier: 4, affixes: [], jewels: ["g.int.4", "g.int.4"] };
      hero.inventory.push(ring); hero.equipped.acc1 = ring.uid;
    }
    if (pet) { const all = Ln(); all.pets[pet] = { intimacy: 100, at: Date.now() }; ww(all); hero.pet = pet; }
    io(hero);
    window.dispatchEvent(new Event("ro-local-save-imported"));
  },
};`.replace(", stats: () => equippedStatsForTest()", "");
let browser;
const players = [], errors = [], checks = [];
const check = text => { checks.push(text); console.log("✓", text); };
const until = async (test, ms = 20000) => { const end = Date.now() + ms; for (;;) { const value = await test(); if (value) return value; if (Date.now() > end) throw Error("Timed out: " + test); await new Promise(resolve => setTimeout(resolve, 60)); } };
const seat = name => [...pkArena.rooms.values()].flatMap(room => [...room.players.values()]).find(p => p.name === name);

async function open(url, hero, viewport = { width: 1280, height: 850 }, extra = {}) {
  const context = await browser.newContext({ viewport, screen:{width:hero.early?1440:1920,height:1080}, serviceWorkers: "block", locale: "zh-TW", ...extra });
  await context.grantPermissions(["local-network-access"]).catch(() => {});
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", error => { errors.push(`${hero.name}: ${error.message}`); console.error(hero.name, error); });
  page.on("console", message => { if (["error", "warning"].includes(message.type()) && /pk-arena|MOD|ghost|\[endGame\]/.test(message.text())) { errors.push(`${hero.name}: ${message.text().slice(0, 300)}`); console.error(hero.name, message.text().slice(0, 300)); } });
  await page.route("**/*", route => route.request().url().startsWith(url) || route.request().url().startsWith(base) ? route.continue() : route.abort());
  await page.route("**/cloud-save-config.json", route => route.fulfill({ json: {} }));
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  // The South Gate talks to a local stand-in for its service.
  await page.route("**/standalone-town-config.json", route => route.fulfill({ json: town }));
  await page.route("**/vendor/supabase-client.js", route => route.fulfill({ contentType: "text/javascript", body: bus.vendorSource }));
  await page.route(url, async route => {
    const response = await route.fetch(), headers = { ...response.headers() };
    headers["content-security-policy"] = headers["content-security-policy"].replace("connect-src 'self'", `connect-src 'self' ${bus.address}`);
    await route.fulfill({ response, headers });
  });
  if(part==="arena"&&hero===HEROES[0])await artifactService.borrower(page);
  // The test can cut this player's connection to the arena.
  const link = { down: false, open: new Set() };
  await page.routeWebSocket(/\/pk-arena\/socket$/, ws => { if (link.down) return void ws.close({ code: 1011 }); ws.connectToServer(); link.open.add(ws); });
  const choose = async () => {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.pkTest && !document.querySelector("#sp-play").disabled, null, { timeout: 120000 });
    await page.locator("#sp-play").click();
    await page.locator("#charselect:not(.hidden)").waitFor();
    await page.evaluate(value => window.pkTest.make(value), hero);
  };
  if (hero.early) { // The service has another version still: everybody is at the gate but the arena's NPC.
    const older = route => { const { v, ...status } = pkArena.status(); return route.fulfill({ json: status, headers: { "access-control-allow-origin": "*" } }); };
    await page.route(base + "/pk-arena", older); await choose(); await page.locator("#btn-town").click();
    await page.waitForFunction(() => window.pkTest.plaza()?.npcs.some(npc => npc.id === "captain") && document.querySelector("#loading").classList.contains("hidden"), null, { timeout: 60000 });
    await page.waitForTimeout(1000); await page.screenshot({ path: results + "npc-away.png", animations: "disabled" });
    assert.equal(await page.evaluate(() => window.pkTest.plaza().npcs.some(npc => npc.id === "pk-arena")), false);
    check("the NPC is away until the service has the same version"); await page.unroute(base + "/pk-arena", older);
  }
  await choose();
  if (hero.byPlaza) { // The fountain plaza has no way in: its last NPC to load is there, the arena's is not.
    await page.locator("#btn-play").click();
    await page.waitForFunction(() => window.pkTest.plaza()?.npcs.some(npc => npc.id === "event") && document.querySelector("#loading").classList.contains("hidden"), null, { timeout: 60000 });
    await page.waitForTimeout(1000); await page.screenshot({ path: results + "plaza.png", animations: "disabled" });
    const ids = await page.evaluate(() => window.pkTest.plaza().npcs.map(npc => npc.id)); assert.ok(ids.includes("captain") && !ids.includes("pk-arena"), String(ids));
    await page.locator("#lobby-town").click();
  } else await page.locator("#btn-town").click();
  await page.waitForFunction(() => window.pkTest.plaza()?.npcs.some(npc => npc.id === "pk-arena") && document.querySelector("#loading").classList.contains("hidden"), null, { timeout: 60000 });
  const player = { page, link, hero, shot: name => page.screenshot({ path: results + name + ".png", animations: "disabled" }), state: () => page.evaluate(() => { const { people, ...rest } = window.pkTest.arena().state; return { ...rest, people: people.map(({ id, name, mate, state, hp, avatar, label }) => ({ id, name, mate, state, hp, avatar: !!avatar?.player, x: avatar?.x, y: avatar?.y, label: !!label })) }; }) };
  players.push(player);
  return player;
}
const skillWindow = ({ page }) => page.locator("#pka-skills[open]").waitFor({ timeout: 90000 });
// As many skills as fit, in the order shown.
async function pickSkills({ page }) { for (let i = 0; i < 12; i++) { const free = page.locator("#pka-skills button.tk-tile:not(.on):not(:disabled)"); if (!await free.count()) break; await free.first().click(); } }
async function autoPicks(player) { await pickSkills(player); await player.page.locator("#pka-skills-auto").click(); }
async function openNpc(player) {
  const { page } = player;
  await page.evaluate(() => { const plaza = window.pkTest.plaza(), npc = plaza.npcs.find(n => n.id === "pk-arena"); plaza.player.x = npc.x + 10; plaza.player.y = npc.y + 60; plaza.movePath = null; });
  const prompt = page.locator("#lobby-prompt").filter({ hasText: "PK 場管理員" });
  await prompt.waitFor(); return prompt;
}
const atGate = ({ page }) => page.locator('#south-gate-town[data-connection="online"]').waitFor({ timeout: 60000 });
async function partyWindow({ page }) { if (!await page.locator(".standalone-party").isVisible()) await page.locator("#town-party").click(); await page.locator(".standalone-party").waitFor(); }
const partyButton = ({ page }, key) => page.locator(`[data-party-action="${key}"]`);

try {
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Server startup timeout")), 10000); let output = "";
    server.stdout.on("data", data => { output += data; const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//); if (match) { clearTimeout(timeout); resolve(match[0]); } });
    server.once("error", reject);
  });
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true,
    args: ["--enable-unsafe-swiftshader", "--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });

  // Two parts that share nothing, so that they can run side by side.
  if (part === "gate") {
  // --- The NPC and the registration window
  const opening = open(url, HEROES[4]); opening.catch(() => {}); // The next player's game loads meanwhile.
  const a = await open(url, { ...HEROES[0], early: true });
  const prompt = await openNpc(a); await a.shot("npc"); await prompt.click();
  const status = a.page.locator("#pka-entry-status"), pick = a.page.locator("#pka-entry-pick");
  await status.filter({ hasText: "公開場今晚 20:30 開放。填房號現在就能進場" }).waitFor(); assert.match(await a.page.locator("#pka-entry-hours").innerText(), /20:30–23:00/);
  assert.equal(await pick.isDisabled(), true); await a.shot("entry-closed");
  await a.page.locator("#pka-entry-code").fill("ROOM"); assert.equal(await pick.isDisabled(), false, "a room code works all day");
  await a.page.locator("#pka-entry-code").fill(""); assert.equal(await pick.isDisabled(), true);
  pkClock = () => (24 + 20 - 8) * 36e5 + (30 * 60 + 5) * 1000; // The window notices by itself.
  await status.filter({ hasText: "公開場開放中，開放到 23:00" }).waitFor(); assert.equal(await pick.isDisabled(), false);
  await a.page.locator("#pka-entry-close").click();
  await a.page.locator(".town-war-news").filter({ hasText: "PK 場開放了" }).waitFor({ timeout: 60000 }); await a.shot("gate-call");
  await a.page.locator("#lobby-chat").filter({ hasText: "【PK 場開放了】找 PK 場管理員報名，開放到 23:00" }).waitFor();
  openAllDay();
  check("public rooms open at their hour: the window and the gate say so");
  await (await openNpc(a)).click();
  await a.page.locator("#pka-entry-status").filter({ hasText: "開放中" }).waitFor();
  assert.equal(await a.page.locator("#pka-entry-last").isVisible(), false, "nothing to take again yet");
  const power = await a.page.evaluate(() => window.pkTest.power()); assert.ok(power > 0 && power < 2000, String(power));
  assert.match(await a.page.locator("#pka-entry-level").innerText(), new RegExp(`你的戰力（裝備分數）${power}，公開場會進「未滿 2000」`));
  await a.shot("entry");
  await a.page.setViewportSize({ width: 390, height: 844 }); await a.shot("entry-phone"); await a.page.setViewportSize({ width: 1280, height: 850 });
  await a.page.locator("#pka-entry-code").fill("<b>"); await a.page.locator("#pka-entry-pick").click();
  assert.match(await a.page.locator("#pka-entry-note").innerText(), /只能用文字/);
  assert.match(await a.page.locator("#pka-entry-team").innerText(), /單獨參戰[\s\S]*最多 3 人/);
  assert.equal(await a.page.locator("#pka-entry-party").isVisible(), false);
  await a.page.locator("#pka-entry-close").click();
  check("the town NPC opens the registration window");

  // --- From the fountain plaza through the South Gate into the public room, and back.
  // Stronger players are in public rooms already: this one gets a room of their own level.
  const knight = { job: "knight", gender: "m", hair: 1, hairColor: 0, cloth: 0, equip: {} };
  const strong = [2100, 2600].map((value, i) => pkArena.join({ token: `strong-player-${i}-token`, kit: { ...pkKit(knight, { level: 80, stats: { str: 60, agi: 30, vit: 50, int: 1, dex: 40, luk: 1 }, talents: {}, spec: null, awakened: false, gear: [["weapon", 1105, 3, 3, 5, [], [], []]], pet: null }), power: value }, profile: { name: "高手" + i, look: knight }, send() {}, close() {} }).player);
  const friend = pkArena.join({ token: "friend-with-a-code-token", code: "ROOM", kit: strong[0].kit, profile: { name: "朋友", look: knight }, send() {}, close() {} }).player;
  const e = await opening;
  await e.page.locator('#south-gate-town[data-connection="online"]').waitFor({ timeout: 60000 });
  await e.page.waitForTimeout(500); const gatePrompt = await openNpc(e); await e.page.waitForTimeout(500); await e.shot("south-gate");
  await gatePrompt.click(); await e.page.locator("#pka-entry-status").filter({ hasText: "填房號的場有 1 人" }).waitFor();
  assert.deepEqual(await e.page.locator("#pka-entry-crowds div").allInnerTexts().then(all => all.map(text => text.replace(/\s+/g, " "))), ["未滿 2000 0 人", "2000–2499 1 人", "2500 以上 1 人"]);
  assert.match(await e.page.locator("#pka-entry-crowds .own").innerText(), /未滿 2000/); await e.shot("entry-crowds"); e.link.down = true; await e.page.locator("#pka-entry-pick:not(:disabled)").click();
  // The hall from the first picture on, also while the service has not answered yet: never the city around it.
  const inHall = () => e.page.evaluate(({ x0, x1, y0, y1 }) => { const { player } = window.pkTest.world(); return player.x >= x0 && player.x <= x1 && player.y >= y0 && player.y <= y1 && Math.hypot(player.view.x - player.x, player.view.y - player.y) < 40; }, PK_HALL);
  await e.page.locator("#pka-notice").filter({ hasText: "正在連線到 PK 場" }).waitFor({ timeout: 60000 }); assert.ok(await inHall()); await e.page.waitForTimeout(300); await e.shot("connecting"); e.link.down = false;
  await skillWindow(e); assert.ok(await inHall()); await e.shot("choosing"); check("the wait for the service is in the hall, not in the city");
  await autoPicks(e);
  await e.page.waitForFunction(() => window.pkTest.arena()?.state.entered, null, { timeout: 60000 });
  assert.equal(pkArena.rooms.size, 4, "the public room is another room"); assert.equal(seat("商人戊").room.players.size, 1);
  assert.deepEqual(pkArena.status().levels, [1, 1, 1]); await e.page.locator("#pka-board").filter({ hasText: "戰力 未滿 2000" }).waitFor();
  await e.page.waitForFunction(() => window.pkTest.world().hp > 0 && !/0 \/ 0/.test(document.querySelector("#hud").innerText.replace(/\d+ \/ [1-9]\d*/g, "")), null, { timeout: 10000 }); await e.page.waitForTimeout(300); await e.shot("public");
  for (const player of [...strong, friend]) pkArena.leave(player, true);
  await e.page.keyboard.press("Escape"); await e.page.locator("#btn-quit").click();
  await e.page.locator('#south-gate-town[data-connection="online"]').waitFor({ timeout: 60000 });
  await e.page.locator("#npc-dialog").filter({ hasText: "本場戰績" }).waitFor();
  await until(() => pkArena.rooms.size === 0);
  check("public rooms are split by power");
  check("the NPC stands only at the South Gate, and leads to the public room and back");

  // --- Leaving while down does not save the wait, and the window names the seconds in force
  await e.page.locator("#npc-dialog button", { hasText: "確定" }).click();
  const { version, rules } = pkArena.manage("gm", { mode: "read" }); assert.equal(pkArena.manage("gm", { mode: "now", version, rules: { ...rules, respawn: 9, respawnStep: 0, respawnMax: 9 } }).error, undefined);
  await (await openNpc(e)).click(); await e.page.locator("#pka-entry").filter({ hasText: "倒下後 9 秒復活。" }).waitFor();
  await e.page.locator("#pka-entry-last:not(:disabled)").click(); await until(() => seat("商人戊")?.ready, 60000);
  Object.assign(seat("商人戊"), { hp: 0, deaths: 2, respawn: Date.now() + 30000 }); await until(async () => (await e.state()).entered);
  await e.page.keyboard.press("Escape"); await e.page.locator("#btn-quit").click(); await atGate(e); await e.page.locator("#npc-dialog button", { hasText: "確定" }).click();
  await (await openNpc(e)).click(); await e.page.locator("#pka-entry-last:not(:disabled)").click(); await until(() => seat("商人戊")?.ready, 60000);
  assert.deepEqual([seat("商人戊").hp, seat("商人戊").deaths], [0, 2]);
  await e.page.locator("#pka-down").filter({ hasText: /\d+ 秒後復活/ }).waitFor(); await e.page.waitForTimeout(400);
  assert.ok(await e.page.evaluate(() => { const { player } = window.pkTest.world(); return Math.hypot(player.view.x - player.x, player.view.y - player.y) < 40; }), "the body lies where the player is"); await e.shot("down-after-return");
  await until(async () => { const state = await e.state(); return !state.dead && state.hp > 0; }, 40000); assert.equal(await e.page.locator("#pka-down").isVisible(), false);
  assert.equal(await e.page.evaluate(() => window.pkTest.world().state), "playing"); await e.shot("up-after-return");
  check("coming back while down shows the rest of the wait, then the player gets up");
  } else {
  const a = await open(url, HEROES[0]), [before, power] = await a.page.evaluate(async () => [await window.pkTest.saved(), window.pkTest.power()]);
  // --- The party system decides who is on a team. The priest plays on a phone.
  const d = await open(url, HEROES[3], { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await Promise.all([atGate(a), atGate(d)]);
  await partyWindow(a); await partyButton(a, "create").click(); await a.page.locator(".party-members").waitFor();
  const partyCode = await a.page.locator("#party-current-code").inputValue();
  await partyWindow(d); await d.page.locator(".party-more summary").click(); await d.page.locator("#party-room-code").fill(partyCode); await partyButton(d, "join").click();
  await a.page.waitForFunction(() => document.querySelectorAll(".party-members li:not(.party-empty)").length === 2);
  for (const player of [a, d]) { await partyButton(player, "close").click(); await player.page.locator("#npc-dialog").waitFor({ state: "hidden" }); }
  await (await openNpc(d)).click(); await d.page.locator("#pka-entry-status").filter({ hasText: "開放中" }).waitFor();
  assert.match(await d.page.locator("#pka-entry-team").innerText(), /由隊長來這裡報名/); assert.equal(await d.page.locator("#pka-entry-party").isDisabled(), true);
  await d.shot("entry-member"); await d.page.locator("#pka-entry-close").click();
  await (await openNpc(a)).click(); await a.page.locator("#pka-entry-party:not(:disabled)").waitFor();
  assert.equal(await a.page.locator("#pka-entry-pick").isVisible(), false, "the party is not left behind by accident");
  await a.page.locator("#pka-entry-code").fill("test 1"); await a.shot("entry-leader"); await a.page.locator("#pka-entry-party").click();
  await a.page.locator(".standalone-party .party-trip-text").filter({ hasText: "房號 TEST 1" }).waitFor();
  await partyWindow(d); await d.page.locator(".standalone-party .party-trip-text").filter({ hasText: /PK 場[\s\S]*房號 TEST 1/ }).waitFor();
  for (const player of [a, d]) await partyButton(player, "ready").click();
  await a.page.waitForFunction(() => document.querySelector('[data-party-action="start"]')?.disabled === false);
  await a.page.locator(".party-members li", { hasText: "騎士甲" }).filter({ hasText: `已準備 · 戰力 ${power}` }).waitFor();
  await a.shot("party-ready"); await partyButton(a, "start").click();
  await Promise.all([a, d].map(skillWindow));
  await d.shot("skills-phone");
  check("the leader signs the party up and both arrive in the arena");
  // First the skills, all from the service's list, then the upgrades.
  assert.equal(await a.page.locator("#pka-skills-start").isDisabled(), true); assert.match(await a.page.locator("#pka-skills-start").innerText(), /還要選 \d 個技能/);
  await a.page.locator("#pka-skills button.tk-tile").first().click(); await a.shot("skills"); await a.page.locator("#pka-skills button.tk-tile.on").first().click();
  await pickSkills(a); await a.page.locator("#pka-skills-start").click();
  await a.page.waitForFunction(() => document.querySelectorAll("#picker .card, #picker button").length > 1 && window.pkTest.world().state === "levelup");
  await a.shot("cards");
  // The picker ignores keys for a moment after it opens.
  await until(async () => { await a.page.keyboard.press("1"); await a.page.waitForTimeout(120); return /[2-9] \/ 15/.test(await a.page.locator("#pk-title").innerText()); });
  await a.page.evaluate(() => [...document.querySelectorAll("#picker button")].find(button => /自動技能/.test(button.textContent)).click());
  await until(() => seat("騎士甲")?.ready);
  await a.page.waitForFunction(() => window.pkTest.world().state === "playing" && window.pkTest.arena().state.entered);
  const kit = await a.page.evaluate(() => { const g = window.pkTest.world(), { kit, choice } = window.pkTest.arena().state; return { basic: g.weapons[0].id, equipped: window.pkTest.kit(), level: g.level, weapons: g.weapons.map(w => w.id), slots: g.slots, hp: g.hp, max: g.stats.maxHp, pet: !!g.pet, kit, choice }; }), known = seat("騎士甲");
  console.log({ level: kit.level, slots: kit.slots, hp: kit.hp, max: kit.max, power: kit.kit.power }); assert.equal(kit.level, 16); assert.equal(kit.slots.length, kit.kit.max);
  // Both sides have the same skills and upgrades, and the service came to the same power.
  assert.deepEqual([...kit.slots].sort(), [...known.skills].sort()); assert.deepEqual(kit.choice.picks, known.training);
  assert.equal(known.kit.power, power); assert.equal(known.kit.dropped, 0); assert.equal(known.mhp, kit.max); assert.ok(kit.pet, "the pet comes along");
  assert.ok(kit.equipped.some(([slot, id]) => slot === "acc1" && id === 2678));
  assert.equal(kit.kit.dropped, 0);
  assert.equal(known.shown.equip.weapon, 1105);
  check("skills, 15 upgrades, gear and the pet reach the arena, and the service counts the same power");
  await a.shot("alone");

  // --- Two more players on their own, with the same room code
  await pickSkills(d); await d.page.locator("#pka-skills-start").click();
  await d.page.waitForFunction(() => window.pkTest.world().state === "levelup");
  assert.equal(await d.page.locator("#pka-board").isVisible(), false, "on a phone the standings leave their place to the cards"); await d.shot("cards-phone");
  await d.page.evaluate(() => [...document.querySelectorAll("#picker button")].find(button => /自動技能/.test(button.textContent)).click());
  await d.page.waitForFunction(() => window.pkTest.arena()?.state.entered, null, { timeout: 60000 });
  await Promise.all(HEROES.slice(1, 3).map(async hero => {
    const player = await open(url, hero), { page } = player;
    await atGate(player); await (await openNpc(player)).click();
    await page.locator("#pka-entry-code").fill("TEST 1");
    await page.locator("#pka-entry-pick:not(:disabled)").click();
    await skillWindow(player); await autoPicks(player);
    await page.waitForFunction(() => window.pkTest.arena()?.state.entered, null, { timeout: 60000 });
  }));
  const [, b, c] = HEROES.map(hero => players.find(player => player.hero === hero));
  assert.equal(pkArena.rooms.size, 1);
  for (const player of players) await player.page.waitForFunction(() => { const { people } = window.pkTest.arena().state; return people.length === 3 && people.every(p => p.avatar?.player); }, null, { timeout: 30000 });
  assert.deepEqual((await a.state()).people.map(p => [p.name, p.mate]).sort(), [["巫師乙", false], ["獵人丙", false], ["祭司丁", true]].sort());
  assert.deepEqual((await b.state()).people.map(p => p.mate), [false, false, false], "players on their own fight everybody");
  assert.deepEqual(["騎士甲", "祭司丁", "巫師乙", "獵人丙"].map(name => seat(name).team), ["A", "A", null, null]);
  await b.page.locator("#pka-board li", { hasText: "[A 隊] 騎士甲" }).waitFor();
  check("four players see each other in one room; only the party member is an ally");
  const knight=seat("騎士甲"),withoutBoots=knight.mhp;
  const originalPace=await a.page.evaluate(()=>window.pkTest.world().stats.speedMult);
  artifactService.item=2410;
  await a.page.waitForFunction(()=>window.pkTest.world().guildArtifact===2410);
  await b.page.waitForFunction(()=>[...window.pkTest.world().guildPeers.values()].some(p=>p.avatar?.player?.sprite.guildOutfit?.item===2410));
  assert.equal(knight.mhp,Math.round(withoutBoots*1.12));
  assert.equal(await a.page.evaluate(()=>window.pkTest.world().stats.maxHp),knight.mhp);
  assert.ok(Math.abs(await a.page.evaluate(()=>window.pkTest.world().stats.speedMult)-originalPace*1.12)<1e-6);
  assert.equal(await b.page.evaluate(()=>window.pkTest.world().guildArtifact),undefined);
  artifactService.item=1530;
  await a.page.waitForFunction(()=>window.pkTest.world().player.sprite.guildOutfit?.parts?.weapon&&window.pkTest.world().guildArtifact===1530);
  await b.page.waitForFunction(()=>[...window.pkTest.world().guildPeers.values()].some(p=>p.avatar?.player?.sprite.guildOutfit?.item===1530));
  artifactService.item=undefined;
  await a.page.waitForFunction(()=>!window.pkTest.world().guildArtifact&&!window.pkTest.world().player.sprite.guildOutfit);
  assert.equal(knight.mhp,withoutBoots);
  check("verified PK boots and hammer, opponent appearance and live rental removal");
  // Zoomed out, the minimap spans 90 walk cells from (25, 12). It shows the hall, not the city of the map's own picture.
  const [hallway, wall, carpet] = await a.page.evaluate(cells => {
    const canvas = document.querySelector("#minimap canvas"), at = (cell, start) => Math.floor((cell - start + .5) / 90 * canvas.width);
    return cells.map(([x, y]) => [...canvas.getContext("2d").getImageData(at(x, 25), at(y, 12), 1, 1).data].slice(0, 3));
  }, [[62, 84], [56, 94], [70, 94]]);
  assert.deepEqual([hallway, wall, carpet], [[193, 176, 151], [37, 48, 68], [193, 176, 151]]);
  await a.shot("minimap"); check("the minimap shows the hall's floor and walls");
  // The party's chat goes on in the arena, and only there.
  await a.page.locator("#chat-input").fill("wasd 補我一下"); const stand = await a.page.evaluate(() => window.pkTest.world().player.x); await a.page.locator("#chat-input").press("Enter");
  await d.page.locator("#chat-log").filter({ hasText: "補我一下" }).waitFor({ state: "attached" });
  // The words follow the speaker, for both of them.
  await a.page.locator(".run-bubble", { hasText: "補我一下" }).waitFor();
  await a.page.waitForFunction(() => { const g = window.pkTest.world(), at = g.world3d.project(g.player.x, g.player.y), box = document.querySelector(".run-bubble").getBoundingClientRect(); return Math.abs(box.x + box.width / 2 - at.x) < 12 && box.bottom < at.y; });
  assert.equal(await d.page.locator(".run-bubble").count() <= 1, true); await a.shot("chat");
  assert.equal(await a.page.evaluate(() => window.pkTest.world().player.x), stand);
  assert.equal(await b.page.locator("#hud > #lobby-chat").count(), 0);
  check("the party chat works in the arena");

  // Everyone keeps their HP while the lock is checked.
  const casts = [], handle = pkArena.handle, sent = new Set(), who = id => [...pkArena.rooms.values()][0].players.get(id)?.name;
  pkArena.handle = (player, message) => {
    sent.add(message.t + ":" + Object.keys(message).sort());
    for (const [skill, target] of message.a ?? []) { const prey = seat("獵人丙"); casts.push({ from: player.name, skill, to: target === null ? null : who(target), away: prey ? Math.round(Math.hypot(prey.x - player.x, prey.y - player.y)) : null }); }
    return handle(player, message);
  };
  // What the service made of it: {from, to, amount}.
  const log = [], watched = new Set();
  const listen = player => { const p = seat(player.hero.name); if (watched.has(p)) return; watched.add(p); const { send } = p; p.send = data => { const m = JSON.parse(data); if (m.t === "f") for (const [from, to, amount, kind] of m.e ?? []) if (kind === 0) log.push({ from: who(from), to: who(to), amount }); send(data); }; };
  listen(b);
  const put = async (player, x, y) => { const p = seat(player.hero.name); Object.assign(p, { x, y, lastMove: Date.now(), dirty: true }); await player.page.evaluate(([x, y]) => { const g = window.pkTest.world(); g.player.x = x; g.player.y = y; g.movePath = null; g.walk.updateFlow(x, y); g.updateCamera(); }, [x, y]); };
  let calm = true;
  const keep = setInterval(() => { if (calm) for (const room of pkArena.rooms.values()) for (const p of room.players.values()) { if (p.hp > 0) p.hp = p.mhp; p.protect = 0; } }, 20);
  try {
    await put(b, 2000, 1600); await put(a, 2090, 1600); await put(c, 2260, 1640); await put(d, 2150, 1700);
    await until(async () => (await b.state()).people.every(p => Math.hypot(p.x - 2130, p.y - 1640) < 260));
    await b.page.waitForTimeout(600);
    const near = await b.page.evaluate(() => window.pkTest.world().nearestEnemies(3, 600).map(e => e.nid));
    assert.equal(near[0], pkNid(seat("騎士甲").id), "without a lock the closest player comes first");
    const spot = await b.page.evaluate(name => { const p = window.pkTest.arena().state.people.find(p => p.name === name), at = window.pkTest.world().world3d.project(p.avatar.x, p.avatar.y); return { x: at.x, y: at.y - 40 }; }, "獵人丙");
    await b.page.mouse.click(spot.x, spot.y);
    await until(async () => (await b.state()).locked === seat("獵人丙").id);
    assert.match(await b.page.locator("#pka-target").innerText(), /獵人丙/);
    assert.equal(await b.page.evaluate(() => window.pkTest.world().movePath), null, "the click did not also walk");
    const ring = await b.page.waitForFunction(() => {
      const g = window.pkTest.world(), { people, locked } = g.modScene.state;
      const { view } = people.find(p => p.id === locked).avatar.player;
      return g.world3d.groundSprites.find(r => r.visible && r.size === 86 && r.x === view.x && r.y === view.y);
    });
    await b.shot("locked");
    const aimed = await b.page.evaluate(() => { const g = window.pkTest.world(); return [g.nearestEnemies(1, 600)[0], g.priorityEnemies(1, 600)[0], g.priorityEnemiesOrVisible(1, 600)[0], g.randomEnemiesOrVisible(1, 600)[0], g.randomVisibleEnemies(1)[0], g.clusterSpot(90).e, g.clusterTargets(1, 90)[0], g.strongestVisibleEnemies(1)[0], g.nearestEnemy(600), g.clusterTarget()].map(e => e.nid); });
    assert.deepEqual(aimed, Array(10).fill(pkNid(seat("獵人丙").id)));
    // A skill keeps the target its cast began with: let those from before the lock finish.
    await b.page.evaluate(async () => { const g = window.pkTest.world(), begun = [...g.casts]; while (begun.some(cast => g.casts.includes(cast))) await new Promise(resolve => setTimeout(resolve, 30)); });
    // The hunter can jump between minimap redraws. Wait for a frame with the
    // yellow dot at the locked player's current position.
    await b.page.waitForFunction(name => {
      const { people, locked } = window.pkTest.arena().state;
      const peer = people.find(p => p.name === name);
      if (!peer?.avatar || peer.id !== locked) return false;
      const canvas = document.querySelector("#minimap canvas"), at = (value, start) => Math.floor((value / 32 - start) / 90 * canvas.width);
      const [r, g, b] = canvas.getContext("2d").getImageData(at(peer.avatar.x, 25), at(peer.avatar.y, 12), 1, 1).data;
      return r === 255 && g === 210 && b === 62;
    }, "獵人丙");
    log.length = casts.length = 0;
    await until(() => casts.filter(cast => cast.from === "巫師乙").length >= 12, 40000);
    const aims = casts.filter(cast => cast.from === "巫師乙"); console.log("wizard casts, hunter locked:", aims.map(cast => `${cast.skill}>${cast.to}@${cast.away}`).join(" "));
    // The hunter backs away, out of Napalm Beat's 380: that one may take somebody near instead.
    const reached = aims.filter(cast => cast.skill !== "napalm" || cast.away <= 380); assert.ok(reached.length >= 8, String(reached.length));
    assert.deepEqual([...new Set(reached.map(cast => cast.to))], ["獵人丙"]);
    await until(() => log.some(hit => hit.from === "巫師乙" && hit.to === "獵人丙"), 10000);
    // The browser reports steps and wishes. No damage, no HP, no healing.
    assert.deepEqual([...sent].filter(key => !["move:f,life,t,x,y", "move:a,f,life,t,x,y"].includes(key)), []);
    check("clicking a player locks them, and all skills aim at them first");
    assert.equal(log.some(hit => hit.from === "騎士甲" && hit.to === "祭司丁" || hit.from === "祭司丁" && hit.to === "騎士甲"), false);
    // Clicking the locked player again walks there and keeps the lock.
    await b.page.evaluate(() => { window.pkTest.world().movePath = null; });
    const again = await b.page.evaluate(name => { const p = window.pkTest.arena().state.people.find(p => p.name === name), at = window.pkTest.world().world3d.project(p.avatar.x, p.avatar.y); return { x: at.x, y: at.y - 40 }; }, "獵人丙");
    const stood = await b.page.evaluate(() => window.pkTest.world().player.x);
    await b.page.mouse.click(again.x, again.y);
    await until(() => b.page.evaluate(x => window.pkTest.world().player.x > x + 5, stood));
    assert.equal((await b.state()).locked, seat("獵人丙").id);
    // The button releases it; Tab and the standings lock too.
    await b.page.evaluate(() => { window.pkTest.world().movePath = null; });
    await put(b, 2000, 1600); await b.page.waitForTimeout(400);
    await b.page.locator("#pka-target button").click(); assert.equal((await b.state()).locked, null);
    await b.page.waitForFunction(r => !r.visible, ring);
    await b.page.keyboard.press("Tab"); assert.equal((await b.state()).locked, seat("騎士甲").id);
    await b.page.waitForFunction(r => {
      const { people, locked } = window.pkTest.arena().state, { view } = people.find(p => p.id === locked).avatar.player;
      return r.visible && r.mesh.position.x === view.x && r.mesh.position.z === view.y;
    }, ring);
    check("the same ground marker follows the new player's feet and hides on unlock");
    await b.page.locator("#pka-target button").click(); assert.equal((await b.state()).locked, null);
    await b.page.locator("#pka-board button", { hasText: "獵人丙" }).click(); assert.equal((await b.state()).locked, seat("獵人丙").id);
    // Allies cannot be locked.
    await a.page.evaluate(slot => window.pkTest.arena().lock(slot), seat("祭司丁").id); assert.equal((await a.state()).locked, null);
    check("the lock can be released, moved with Tab and taken from the standings; allies cannot be locked");
    for (const player of players) await player.shot("fight-" + player.hero.job);
  } finally { calm = false; }

  // Tapping on a phone locks too.
  const tap = await d.page.evaluate(name => { const p = window.pkTest.arena().state.people.find(p => p.name === name), at = window.pkTest.world().world3d.project(p.avatar.x, p.avatar.y); return { x: at.x, y: at.y - 40 }; }, "巫師乙");
  await d.page.touchscreen.tap(tap.x, tap.y);
  await until(async () => (await d.state()).locked === seat("巫師乙").id);
  await d.page.waitForTimeout(400); await d.shot("phone");
  await d.page.locator("#pka-board .ro-title").tap(); await d.shot("phone-board"); await d.page.locator("#pka-board .ro-title").tap();
  await d.page.setViewportSize({ width: 844, height: 390 }); await d.page.waitForTimeout(400); await d.shot("phone-landscape"); await d.page.setViewportSize({ width: 390, height: 844 });
  check("tapping a player on a phone locks them");

  // --- Now for real: somebody falls, the winner scores, the loser comes back
  const starts = Date.now();
  await until(() => players.some(player => seat(player.hero.name)?.deaths > 0), 60000);
  const loser = players.find(player => seat(player.hero.name).deaths > 0);
  console.log(loser.hero.name, "fell after", Date.now() - starts, "ms");
  await loser.page.locator("#pka-down").waitFor(); await loser.shot("down");
  assert.equal((await loser.state()).dead, true);
  await until(async () => !(await loser.state()).dead, 12000);
  await loser.shot("revived");
  assert.equal(await loser.page.locator("#pka-down").isVisible(), false);
  assert.ok(players.reduce((sum, player) => sum + seat(player.hero.name).kills, 0) >= 1);
  check("a defeat scores for the winner and the loser returns after seven seconds");
  clearInterval(keep);

  // --- A dropped connection: same place, same score, still locked
  const slot = seat("巫師乙").id, target = (await b.state()).locked, deaths = seat("巫師乙").deaths;
  for (const p of [...pkArena.rooms.values()][0].players.values()) p.protect = Infinity;
  const totals = [...seat("巫師乙").damage.values()];
  assert.ok(totals.length >= 2);
  const damage = () => b.page.evaluate(() => {
    const g = window.pkTest.world();
    return [...g.dmgLog].map(([id, parts]) => [id, parts.get("Golpe"), g.dmgMax.get(id + "|Golpe")]);
  });
  await b.page.keyboard.press("k");
  await until(async () => await b.page.locator("#dps .dps-row").count() === totals.length);
  assert.deepEqual(await damage(), totals);
  assert.equal(await b.page.locator("#dps .dps-empty").count(), 0);
  assert.doesNotMatch(await b.page.locator("#dps").innerText(), /其他/);
  await b.shot("damage"); await b.page.keyboard.press("k");
  b.link.down = true; for (const ws of b.link.open) await ws.close({ code: 1011 }).catch(() => {});
  await b.page.locator("#pka-notice").filter({ hasText: "重新連線中" }).waitFor(); await b.shot("lost");
  b.link.down = false;
  await until(async () => (await b.state()).online, 15000);
  assert.deepEqual([(await b.state()).id, (await b.state()).locked, seat("巫師乙").deaths], [slot, target, deaths]);
  assert.deepEqual(await damage(), totals);
  check("the damage panel matches the server per skill, including after reconnect");
  check("a dropped player returns to the same place, score and lock");
  // Defeated, dropped, and revived before the connection is back.
  const fallen = seat("巫師乙");
  await until(async () => {
    Object.assign(fallen, { hp: Math.min(fallen.hp, 1), protect: 0, effects: {} });
    // Whoever is not down at the moment, right beside them.
    for (const name of ["獵人丙", "騎士甲", "祭司丁"]) { const foe = seat(name); foe.cooldowns = {}; Object.assign(fallen, { x: foe.x, y: foe.y }); handle(foe, { t: "move", x: foe.x, y: foe.y, f: 0, life: foe.life, a: [[foe.kit.basic, fallen.id, fallen.life]] }); }
    return (await b.state()).dead;
  }); assert.equal(await b.page.locator("#pka-down").isVisible(), true);
  b.link.down = true; for (const ws of b.link.open) await ws.close({ code: 1011 }).catch(() => {});
  await b.page.locator("#pka-notice").filter({ hasText: "重新連線中" }).waitFor();
  Object.assign(fallen, { respawn: 0, hp: fallen.mhp, protect: Infinity, life: fallen.life + 1 });
  b.link.down = false;
  await until(async () => (await b.state()).online, 15000);
  assert.deepEqual(await b.page.evaluate(() => [window.pkTest.arena().state.dead, window.pkTest.world().player.dead, document.querySelector("#pka-down").hidden]), [false, false, true]);
  check("a revival during a dropped connection is not missed");

  // --- Walking at full speed is never corrected: the service's limit fits the real game
  const walker = seat("騎士甲"), send = walker.send; let pulled = 0, walked = 0;
  walker.send = data => { if (data.startsWith('{"t":"put"')) pulled++; send(data); };
  // Nobody fights meanwhile: being hit, slowed or defeated is another matter.
  const peace = setInterval(() => { for (const p of walker.room.players.values()) p.protect = Infinity; }, 40);
  await put(a, 2240, 1200); // open floor in every direction
  await until(async () => walker.hp > 0 && !(walker.slowed?.until > Date.now()) && !(await a.state()).dead);
  for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "ArrowLeft"]) {
    const { x, y } = walker; await a.page.keyboard.down(key); await a.page.waitForTimeout(1300); await a.page.keyboard.up(key);
    await until(async () => { const at = await a.page.evaluate(() => { const { x, y } = window.pkTest.world().player; return { x, y }; }); return Math.hypot(at.x - walker.x, at.y - walker.y) < 3; }, 3000);
    walked += Math.hypot(walker.x - x, walker.y - y);
  }
  console.log("walked", Math.round(walked), "at", Math.round(walker.kit.pace), "a second, corrected", pulled, "times");
  assert.equal(pulled, 0); assert.ok(walked > 400, String(walked)); walker.send = send;
  check("walking at full speed is never pulled back");
  const { x, y } = walker;
  walker.stunnedUntil = Date.now() + 1500;
  send(JSON.stringify({ t: "hold", stun: 1.5, slow: 0, x, y }));
  const stunned = () => a.page.evaluate(() => !!window.pkTest.world().player.stunMark?.visible);
  await until(stunned);
  await a.page.keyboard.down("ArrowRight");
  await a.page.waitForTimeout(450);
  await a.page.keyboard.up("ArrowRight");
  assert.deepEqual(await a.page.evaluate(() => {
    const p = window.pkTest.world().player;
    return [p.x, p.y, p.stunMark.visible];
  }), [x, y, true]);
  assert.deepEqual([walker.x, walker.y], [x, y]);
  await until(async () => !(await stunned()));
  clearInterval(peace);
  check("stun pins the player and shows stars only until expiry");

  // --- Leaving from the pause menu, and nothing written to the save
  await a.page.keyboard.press("Escape");
  await a.page.locator("#btn-quit").filter({ hasText: "離開 PK 場" }).waitFor(); await a.shot("pause");
  await a.page.locator("#btn-quit").click();
  await a.page.waitForFunction(() => !window.pkTest.world() && window.pkTest.plaza(), null, { timeout: 60000 });
  await a.page.locator("#npc-dialog").filter({ hasText: "本場戰績" }).waitFor(); await a.page.locator("#loading").waitFor({ state: "hidden" }); await a.shot("result");
  await until(() => !seat("騎士甲"));
  await until(async () => (await b.state()).people.length === 2);
  assert.equal(await a.page.evaluate(() => !!document.querySelector("#pka-hud, #pka-reticle, .pka-name") || document.body.classList.contains("pka-on")), false, "nothing of the arena stays on the page");
  const after = await a.page.evaluate(() => window.pkTest.saved()), changed = JSON.parse(after).filter(([key, value]) => !JSON.parse(before).some(([k, v]) => k === key && v === value)).map(([key]) => key);
  assert.deepEqual(changed, []);
  check("leaving returns to the South Gate with the result, and the save has not changed");

  // --- The party is still together: back to the other one, with the same cards
  await a.page.locator("#npc-dialog button", { hasText: "確定" }).click(); await atGate(a);
  await partyWindow(a); await a.page.locator(".party-members").filter({ hasText: "在 PK 場中" }).waitFor(); await a.shot("party-waiting");
  await partyButton(a, "rejoin").click();
  await a.page.locator("#pka-party-last").filter({ hasText: "沿用上次技能" }).waitFor(); await a.shot("cards-choice");
  await a.page.locator("#pka-party-last").click();
  await a.page.waitForFunction(() => window.pkTest.arena()?.state.entered, null, { timeout: 60000 });
  assert.deepEqual(await a.page.evaluate(() => { const g = window.pkTest.world(); return { level: g.level, weapons: g.weapons.map(w => w.id).sort() }; }), { level: 16, weapons: [...kit.weapons].sort() });
  assert.equal(seat("騎士甲").room, seat("祭司丁").room); assert.equal(seat("騎士甲").team, seat("祭司丁").team);
  await until(async () => (await d.state()).people.find(p => p.name === "騎士甲")?.mate);
  check("a party member goes back to the others and keeps the last cards");
  // Both home: one party, ready for the next trip.
  for (const player of [a, d]) { await player.page.evaluate(() => window.pkTest.arena().quit()); await atGate(player); await player.page.locator("#npc-dialog button", { hasText: "確定" }).click(); }
  for (const player of [a, d]) { await partyWindow(player); await player.page.waitForFunction(() => { const list = [...document.querySelectorAll(".party-members li:not(.party-empty)")]; return list.length === 2 && list.every(row => /尚未準備/.test(row.textContent)); }); }
  assert.equal(await a.page.locator("#hud > #lobby-chat").count(), 0, "the chat went back to its place");
  // Nobody chooses the cards: the last ones go in on their own, so the team is not kept waiting.
  for (const player of [a, d]) await partyButton(player, "ready").click();
  await a.page.waitForFunction(() => document.querySelector('[data-party-action="start"]')?.disabled === false); await partyButton(a, "start").click();
  await a.page.locator("#pka-party-last").waitFor(); await a.page.keyboard.press("Escape"); await d.page.locator("#pka-party-pick").tap();
  await skillWindow(d); await autoPicks(d);
  for (const player of [a, d]) await player.page.waitForFunction(() => window.pkTest.arena()?.state.entered, null, { timeout: 60000 });
  assert.equal(seat("騎士甲").team, seat("祭司丁").team);
  check("the party stays together afterwards and can go again");

  }
  assert.deepEqual(errors, []);
} finally {
  console.log({ part, errors, checks: checks.length });
  server.kill();
  // Chrome sometimes never reports that it has closed. Leaving ends it as well.
  const closed = await Promise.race([Promise.resolve(browser?.close()).then(() => true), new Promise(resolve => setTimeout(resolve, 15000, false))]);
  await app.close(); await bus.close?.();
  if (!closed) { console.warn("The browser did not close in time"); setTimeout(() => process.exit(), 500); }
}
