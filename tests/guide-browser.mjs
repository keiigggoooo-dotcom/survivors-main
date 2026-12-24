// Ask the librarian inside the Wiki and turn to the entries behind the answer.
// The guide server is real; a scripted reply stands in for the AI provider.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createGuideModel } from "../server/guide-model.mjs";
import { createGuideServer } from "../server/guide-server.mjs";
import { townRealtimeFixture } from "./fixtures/town-realtime.mjs";

const repo = new URL("../", import.meta.url), game = new URL("ro-survivors-frontend-2026-12-02/", repo);
const results = fileURLToPath(new URL("test-results/guide/", repo));
await mkdir(results, { recursive: true });
// Signing in has its own tests; here the page only needs an account.
const engine = await readFile(new URL("build/main-B5fPZH1M.js", game), "utf8"), main = engine.replace("account:()=>playerSession()", "account:()=>window.guideAccount");
assert.notEqual(main, engine);
const town = JSON.parse(await readFile(new URL("standalone-town-config.json", game), "utf8"));
town.room += "-guide-test-" + crypto.randomUUID().slice(0, 8);
delete town.chatRelay;

// Each reply cites the entries it names, so real evidence has to be there.
const replies = {
  "精煉有什麼風險？": [
    { text: "精煉失敗時，裝備和上面的卡片會一起消失。+4 以前一定成功，可以放心強化。", items: [], from: "精煉（鐵匠忽克連）" },
    { title: "開始前先確認", text: "", items: ["備好對應的礦石與卡普拉點數", "想保留的裝備停在 +4", "重要的卡片先別插進要衝高的裝備"], from: "精煉（鐵匠忽克連）" },
    { title: "一次精煉多級", text: "鐵匠也能連續精煉，途中失敗就會停下。", items: [], from: "連續精煉" }],
  "我現在能打哪些關卡？": [
    { text: "你的 GS 是 0，目前可以挑戰普隆德拉原野。", items: [], from: "目前角色存檔" },
    { title: "下一個目標", text: "普隆德拉地下水道還需要：", items: ["GS 20", "擊敗波利之王"], from: "普隆德拉地下水道" }],
  "暴風雪天賦怎麼點": [{ text: "先在巫師的天賦樹學會暴風雪，再選擇分支。", items: [], from: "talents" }],
};
const requests = [], rewrites = [];
let broken = false;
const generate = createGuideModel({ endpoint: "https://model.invalid/", model: "test-ai", async fetcher(url, { body }) {
  if (broken) return new Response("", { status: 500 });
  const { messages } = JSON.parse(body), input = JSON.parse(messages[1].content);
  let value = { inScope: true, grounded: true, answersQuestion: true };
  if (input.earlier) { rewrites.push(input); value = { question: "波利卡片在哪裡掉？" }; }
  if (input.evidence && !input.draft) {
    requests.push(input);
    await new Promise(resolve => setTimeout(resolve, 300));
    const reply = replies[input.originalQuestion];
    value = !reply ? { status: "unknown", paragraphs: [] } : { status: "answered", paragraphs: reply.map(({ from, title = "", ...block }) => {
      const source = input.evidence.find(source => source.title === from || source.section === from);
      assert.ok(source, `${from} is missing from ${input.evidence.map(source => source.title)}`);
      return { title, ...block, citations: [{ sourceId: source.id, quoteId: source.quotes[0].id }] };
    }) };
  }
  return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(value) } }] });
} });
const corpus = JSON.parse(await readFile(new URL("server/guide-corpus.json", repo), "utf8"));
const accountLimit = 9;
const guide = createGuideServer({ corpus, generate, allowLocalhost: true, accountLimit, rateLimit: 200, account: async session => session ?? null });
await new Promise(resolve => guide.listen(0, "127.0.0.1", resolve));
const bus = await townRealtimeFixture();
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0", "--guide-server", `http://127.0.0.1:${guide.address().port}/`], { cwd: repo });
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let browser;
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
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}),
    args: ["--enable-unsafe-swiftshader", "--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets"] });
  const hook = `
    Be.fpsCap=true;Be.fpsLimit=15;
    window.guideTest = {
      make() {
        io({...OI("swordsman"), id:"guide", name:"問答測試", slot:0, job:"swordsman", look:{gender:"f",hair:1,hairColor:0,cloth:0},
          record:II(), createdAt:Date.now(), level:12, jobLevel:9});
        window.dispatchEvent(new Event("ro-local-save-imported"));
      },
      wiki:()=>i3(), player:()=>({x:ce.player.x,y:ce.player.y}), character:()=>characterSummary(st("guide")),
    };`;

  const signIn = (page, name) => page.evaluate(name => { window.guideAccount = { token: async () => name }; }, name);
  async function enter(name, { language = "zh-TW", query = "", ...options }) {
    const context = await browser.newContext({ serviceWorkers: "block", locale: "zh-TW", ...options });
    await context.grantPermissions(["local-network-access"]);
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(30000);
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(lang => localStorage.setItem("ro-survivors:settings", JSON.stringify({ lang, muted: true })), language);
    await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
    await page.route("**/standalone-town-config.json", route => route.fulfill({ json: town }));
    await page.route("**/cloud-save-config.json", route => route.fulfill({ json: {} }));
    await page.route("**/vendor/supabase-client.js", route => route.fulfill({ contentType: "text/javascript", body: bus.vendorSource }));
    await page.route(url + query, async route => {
      const response = await route.fetch(), headers = { ...response.headers() };
      headers["content-security-policy"] = headers["content-security-policy"].replace("connect-src 'self'", `connect-src 'self' ${bus.address}`);
      await route.fulfill({ response, headers });
    });
    await page.goto(url + query, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.guideTest && !document.querySelector("#sp-play").disabled, null, { timeout: 90000 });
    const last = page.locator(".guide-librarian").last(), input = page.locator("#guide-panel textarea");
    const settled = async () => {
      await page.locator(".guide-librarian[data-status]").last().waitFor();
      await page.locator(".guide-wait").waitFor({ state: "detached" });
    };
    const ask = async question => {
      await input.fill(question);
      await page.keyboard.press("Enter");
      await settled();
    };
    const openWiki = async () => {
      await page.evaluate(() => void guideTest.wiki());
      await page.locator("#wk-search:enabled").waitFor();
    };
    const closeWiki = async () => {
      await page.keyboard.press("Escape");
      await page.locator("#wiki").waitFor({ state: "hidden" });
    };
    const enterTown = async () => {
      await page.locator("#sp-play").click();
      await page.locator("#charselect:not(.hidden)").waitFor();
      await page.evaluate(() => guideTest.make());
      await page.locator("#btn-town").click();
      await page.locator('#south-gate-town[data-connection="online"]').waitFor({ timeout: 90000 });
      await page.locator("#loading").waitFor({ state: "hidden", timeout: 90000 });
    };
    return { page, errors, last, input, ask, settled, openWiki, closeWiki, enterTown, shot: part => page.screenshot({ path: `${results}${name}-${part}.png` }) };
  }
  // The found entry is on screen, in its own chapter.
  async function found(page, title, section) {
    await page.locator("#wiki .wk-found").waitFor();
    assert.ok((await page.locator("#wiki .wk-found").innerText()).includes(title));
    assert.equal(await page.locator("#wk-select").inputValue(), section);
    assert.ok(await page.locator("#wiki .wk-found").evaluate(el => {
      const entry = el.getBoundingClientRect(), view = document.querySelector("#wk-detail").getBoundingClientRect();
      return entry.bottom > view.top && entry.top < view.bottom;
    }), "the entry is scrolled into view");
  }

  async function desktop() {
    const { page, errors, last, input, ask, settled, openWiki, closeWiki, enterTown, shot } = await enter("desktop", { viewport: { width: 1280, height: 850 } });
    // On the title screen no character is in play yet.
    await page.locator("#wiki-btn").click();
    await page.locator("#wk-detail .wk-ask").waitFor();
    await page.waitForTimeout(500);
    await shot("home");
    const frame = await page.locator("#wiki .wiki-window").evaluate(el => { const { x, right, y, bottom } = el.getBoundingClientRect(); return { x, right, y, bottom }; });
    assert.ok(frame.x >= 0 && frame.right <= 1280 && frame.y >= 0 && frame.bottom <= 850, "the whole window is on screen");
    await page.locator("#wk-detail .wk-ask").click();
    await input.waitFor();
    const quota = page.locator(".guide-quota"), left = number => quota.filter({ hasText: `今天還可以問 ${number} 題（每天 ${accountLimit} 題）` }).waitFor();
    // A guest sees why the field is closed.
    await quota.filter({ hasText: "登入帳號後才能發問" }).waitFor();
    assert.ok(await input.isDisabled());
    assert.ok(await page.locator(".guide-examples button").first().isDisabled());
    await shot("guest");
    await page.locator("#wk-close").click();
    await signIn(page, "desktop");
    await openWiki();
    await left(9);
    assert.ok(await input.isEnabled());
    assert.equal(await page.locator(".guide-examples button").count(), 2);
    await shot("welcome");
    await ask("我現在能打哪些關卡？");
    assert.equal(await last.getAttribute("data-status"), "unknown");
    assert.match(await last.innerText(), /先選角色進入廣場或南門/);
    await left(9);
    await page.locator("#wk-close").click();

    await enterTown();
    assert.equal(await page.locator("#guide-open").count(), 0, "the south gate has no extra button");
    await openWiki();
    // The Wiki reopens where it was left, with the conversation.
    assert.equal(await page.locator(".guide-player").count(), 1);
    await ask("精煉有什麼風險？");
    assert.equal(await last.locator(".guide-block").count(), 3);
    assert.deepEqual(await last.locator("h4").allTextContents(), ["開始前先確認", "一次精煉多級"]);
    assert.equal(await last.locator("li").count(), 3);
    assert.deepEqual(await last.locator(".guide-link b").allTextContents(), ["精煉（鐵匠忽克連）", "連續精煉"], "an entry is linked once");
    await left(8);
    await shot("answer");
    // A link turns to the entry; Back returns to the same place in the conversation.
    const place = await page.locator(".guide-log").evaluate(el => el.scrollTop);
    await last.locator(".guide-link").first().click();
    await found(page, "精煉（鐵匠忽克連）", "gear");
    await shot("entry");
    await page.locator("#wk-back").click();
    await input.waitFor();
    assert.equal(await page.locator(".guide-log").evaluate(el => el.scrollTop), place);
    // An entry in a lazily built tab.
    await ask("暴風雪天賦怎麼點");
    await last.locator(".guide-link").first().click();
    await found(page, "暴風雪", "talents");
    await page.locator("#wk-back").click();

    // The save is read for the question, without the character's name.
    await ask("我現在能打哪些關卡？");
    assert.equal(await last.locator(".guide-save").innerText(), "依據目前角色存檔");
    const save = requests.at(-1).evidence.find(source => source.id === "save:current").text;
    assert.match(save, /Base Lv 12，Job Lv 9/);
    assert.match(save, /可進入的關卡：普隆德拉原野/);
    assert.ok(!JSON.stringify(requests).includes("問答測試"));
    await shot("save-answer");

    // Search words can be handed over; they are asked once.
    await page.locator("#wk-search").fill("精煉有什麼風險？");
    await page.locator('#wk-detail .wk-ask[data-ask="guide"]').waitFor();
    assert.match(await page.locator("#wk-detail .wk-ask").innerText(), /問圖書館員：「精煉有什麼風險？」/);
    await shot("search");
    const asked = await page.locator(".guide-player").count();
    await page.locator("#wk-detail .wk-ask").click();
    // It is asked once the number of questions left has arrived.
    await page.locator(".guide-player").nth(asked).waitFor();
    await settled();
    const players = await page.locator(".guide-player").count();
    assert.ok(players > asked);
    assert.equal(await last.locator(".guide-block").count(), 3);
    await last.locator(".guide-link").first().click();
    await found(page, "精煉（鐵匠忽克連）", "gear");
    await page.locator("#wk-back").click();
    await input.waitFor();
    assert.equal(await page.locator(".guide-player").count(), players);

    // An answer arrives even while another chapter is open.
    await input.fill("精煉有什麼風險？");
    await page.keyboard.press("Enter");
    await page.locator('#wk-nav [data-sec="cards"]').click();
    await page.waitForTimeout(1200);
    await page.locator('#wk-nav [data-sec="guide"]').click();
    await settled();
    assert.equal(await last.locator(".guide-block").count(), 3);

    // No answer still leads somewhere; a failure can be retried.
    await ask("波利卡片有什麼效果？");
    assert.equal(await last.getAttribute("data-status"), "unknown");
    assert.equal(await last.locator(".guide-link b").first().innerText(), "波利卡片");
    // A follow-up goes with the question before it, and says how it was understood.
    await ask("那它在哪裡掉？");
    assert.match(await last.innerText(), /我理解的問題：波利卡片在哪裡掉？[^]*普隆德拉原野/);
    assert.match(rewrites.at(-1).earlier.at(-1).question, /^波利卡片有什麼效果/);
    await shot("follow-up");
    await ask("幫我寫程式");
    assert.equal(await last.getAttribute("data-status"), "refused");
    broken = true;
    await ask("精煉有什麼風險？");
    assert.match(await last.innerText(), /暫時無法使用/);
    broken = false;
    await left(2);
    await last.locator("button", { hasText: "再問一次" }).click();
    await last.locator(".guide-block").first().waitFor();
    await left(1);

    // Typing stays in the field: no walking, and Shift+Enter is a new line.
    const before = await page.evaluate(() => guideTest.player());
    await input.focus();
    await page.keyboard.type("wasd c", { delay: 60 });
    await page.keyboard.press("Shift+Enter");
    assert.equal(await input.inputValue(), "wasd c\n");
    assert.deepEqual(await page.evaluate(() => guideTest.player()), before);
    // The last question of the day closes the field.
    await ask("精煉有什麼風險？");
    await quota.filter({ hasText: "今天的 9 題已經問完，台灣時間午夜後可以再問。" }).waitFor();
    assert.ok(await input.isDisabled());
    await shot("used-up");
    // Another account has its own; a fork without the sign-in points to the game's site.
    await closeWiki();
    await signIn(page, "someone-else");
    await openWiki();
    await left(9);
    await closeWiki();
    await page.evaluate(() => { window.guideAccount = { officialSite: "https://ro.philforge.com" }; });
    await openWiki();
    assert.equal(await quota.locator("a").getAttribute("href"), "https://ro.philforge.com");
    assert.ok(await input.isDisabled());
    await closeWiki();
    await page.keyboard.down("a");
    await page.waitForFunction(({ x, y }) => { const now = guideTest.player(); return Math.hypot(now.x - x, now.y - y) > 20; }, before);
    await page.keyboard.up("a");
    assert.deepEqual(errors, []);
    console.log("Desktop: home, answers, entries, search, save, retry and keys work.");
  }

  async function phone() {
    const { page, errors, last, input, ask, shot } = await enter("phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await signIn(page, "phone");
    await page.locator("#wiki-btn").tap();
    await page.locator("#wk-detail .wk-ask").waitFor();
    await page.waitForTimeout(500);
    await shot("home");
    await page.locator("#wk-detail .wk-ask").tap();
    await page.locator(".guide-quota", { hasText: "今天還可以問 9 題" }).waitFor();
    assert.ok(await input.evaluate(el => el !== document.activeElement), "the keyboard stays closed");
    await ask("精煉有什麼風險？");
    assert.ok(await page.locator(".guide-log").evaluate(el => el.scrollWidth <= el.clientWidth));
    await shot("answer");
    await last.locator(".guide-link").first().tap();
    await found(page, "精煉（鐵匠忽克連）", "gear");
    await shot("entry");
    await page.locator("#wk-select").selectOption("guide");
    await input.waitFor();
    assert.equal(await page.locator(".guide-block").count(), 3);
    // Every katar and every place, without the model.
    await ask("哪裡可以打拳刃");
    assert.equal(await last.getAttribute("data-status"), "answered");
    assert.equal(await last.locator(".guide-block").first().locator("li").count(), 9);
    assert.match(await last.innerText(), /秘刃 闇嘯[^]*冰靈拳刃[^\n]*水靈龜[^]*收藏商店/u);
    assert.ok(await page.locator(".guide-log").evaluate(el => el.scrollWidth <= el.clientWidth));
    await shot("list");
    assert.deepEqual(errors, []);
    console.log("Phone: the answer fits, its links and the chapter list work.");
  }

  async function absent() {
    for (const options of [{ language: "en" }, { query: "?nomod=guide" }]) {
      const { page, errors } = await enter("absent", { viewport: { width: 1000, height: 700 }, ...options });
      await page.locator("#wiki-btn").click();
      await page.locator("#wk-search:enabled").waitFor();
      assert.equal(await page.locator('.wk-ask, [data-sec="guide"]').count(), 0);
      assert.deepEqual(errors, []);
      await page.context().close();
    }
    console.log("Other languages and ?nomod=guide have no such page.");
  }
  const only = process.argv[2];
  for (const [name, run] of Object.entries({ desktop, phone, absent })) if (!only || only === name) await run();
} catch (error) {
  for (const context of browser?.contexts() ?? []) for (const page of context.pages()) await page.screenshot({ path: `${results}failed.png` }).catch(() => {});
  throw error;
} finally {
  await browser?.close();
  server.kill();
  await bus.close();
  await new Promise(resolve => guide.close(resolve));
}
