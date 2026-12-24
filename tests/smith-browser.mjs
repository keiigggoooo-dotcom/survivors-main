import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

// A large bag must not freeze the blacksmith: only one page of rows in the DOM,
// while the selection and the refines still work across pages.
const root = new URL("../", import.meta.url);
const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", root), "utf8");
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: root });
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Local server timeout")), 15000);
    server.stdout.on("data", chunk => {
      const address = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (address) { clearTimeout(timeout); resolve(address[0]); }
    });
    server.once("error", reject);
  });
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true, args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ locale: "zh-TW", serviceWorkers: "block", viewport: { width: 1200, height: 850 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => localStorage.setItem("ro-survivors:settings", JSON.stringify({ lang: "zh-TW", muted: true })));
  await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({
    contentType: "text/javascript",
    body: main + `
      window.smithTest = {
        make(count) {
          const ids = Object.keys(Ae).map(Number).filter(id => au(Ae[id]) && !Ae[id].starter);
          const inventory = Array.from({ length: count }, (_, index) => {
            const itemId = ids[index % ids.length], quality = index % 5;
            return { ...Lh(itemId, ig(itemId, quality)), uid: "piece-" + index, itemId, quality, refine: 0,
              tier: 1 + index % 4, affixes: quality === 4 ? [{ stat: CL, value: 0.05 }] : [], cards: Array(ig(itemId, quality)).fill(null) };
          });
          Yo({ ...Pt(), inventory, kafra: 1_000_000, materials: Object.fromEntries(Object.values(Ut).map(id => [id, 500])) });
          const weapon = inventory.find(item => Ae[item.itemId].slot === "weapon" && item.tier === 1);
          io({ ...OI("swordsman"), starterGiven: true, id: "smith", name: "測試鐵匠", slot: 0, job: "swordsman",
            look: { gender: "m", hair: 1, hairColor: 0, cloth: 0 }, record: II(), createdAt: Date.now(),
            equipped: { weapon: weapon.uid } });
        },
        open: () => WU("smith", () => {}),
        // Worn first, then by score, then in bag order: what the list showed before paging.
        order(slot) {
          const hero = st("smith");
          return hero.inventory.filter(item => au(Ae[item.itemId]) && (!slot || Ae[item.itemId].slot === slot))
            .map((item, index) => ({ item, index, worn: Jn(hero, item.uid), score: Xo(item, hero.job, hero) }))
            .sort((a, b) => b.worn - a.worn || b.score - a.score || a.index - b.index).map(({ item }) => item.uid);
        },
        kafra: () => Pt().kafra,
        refine: uid => Pt().inventory.find(item => item.uid === uid)?.refine,
        // Work done in one call, including the layout the browser needs to show it.
        time(run) {
          const start = performance.now();
          run();
          document.getElementById("smith-list").getBoundingClientRect();
          return Math.round((performance.now() - start) * 10) / 10;
        },
      };`
  }));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator("#sp-play:enabled").waitFor({ timeout: 90000 });

  const count = Number(process.env.SMITH_PIECES ?? 300);
  await page.evaluate(size => window.smithTest.make(size), count);
  await page.locator("#sp-play").click();
  await page.locator("#charselect:not(.hidden)").waitFor();
  const timing = await page.evaluate(() => {
    const { time, open } = window.smithTest;
    const chip = id => document.querySelector(`#smith-filters [data-f="${id}"]`).click();
    return { open: time(open), weapons: time(() => chip("weapon")), all: time(() => chip("all")),
      rows: document.querySelectorAll("#smith-list .cand").length };
  });
  console.log("Blacksmith timing (ms):", { pieces: count, ...timing });

  const rows = () => page.locator("#smith-list .cand").evaluateAll(nodes => nodes.map(node => node.dataset.uid));
  const order = slot => page.evaluate(value => window.smithTest.order(value), slot);
  const pages = page.locator("#smith-list-pages select"), next = page.locator("#smith-list-pages [data-next]");
  const go = page.locator("#smith-go"), auto = page.locator("#smith-auto"), confirm = page.locator("#npc-options button.primary");
  const refine = uid => page.evaluate(value => window.smithTest.refine(value), uid);
  const current = () => pages.evaluate(select => select.selectedIndex);

  const initial = await order(), seen = [], total = Math.ceil(count / 24);
  assert.equal(initial.length, count);
  assert.equal(await pages.locator("option").count(), total);
  for (let index = 0; index < total; index++) {
    if (index) await next.click();
    const uids = await rows();
    assert.ok(uids.length <= 24);
    seen.push(...uids);
  }
  assert.ok(await next.isDisabled());
  assert.deepEqual(seen, initial, "every piece appears once, in the original order");

  // Refining moves the piece to an earlier page. The player keeps their place,
  // and the piece stays selected for the next refine.
  await pages.selectOption({ index: 5 });
  const target = (await rows())[20], scroll = () => page.locator("#smith-list").evaluate(node => node.scrollTop);
  await page.locator(`#smith-list [data-uid="${target}"]`).click();
  const before = await scroll();
  assert.ok(before > 0);
  // A row taken out of the page, even for a moment, loses a click in progress.
  await page.evaluate(() => {
    window.detached = [];
    new MutationObserver(changes => changes.forEach(change =>
      change.removedNodes.forEach(node => window.detached.push(node.dataset.uid))))
      .observe(document.getElementById("smith-list"), { childList: true });
  });
  while (await refine(target) < 4) await go.click();
  assert.deepEqual([...new Set(await page.evaluate(() => window.detached))], [target], "refining leaves other rows alone");
  const moved = await order();
  assert.ok(moved.indexOf(target) < 120, "the refined piece belongs on an earlier page");
  assert.equal(await current(), 5);
  // Rows with a skill bonus can be a little taller, so allow less than half a row.
  assert.ok(Math.abs(await scroll() - before) < 20, "refining keeps the scroll position");
  assert.deepEqual(await rows(), moved.slice(120, 144));
  assert.match(await page.locator("#smith-detail .eq-name b").first().innerText(), /^\+4 /);

  // Auto-refine still works on a piece that is no longer on the visible page.
  const worker = (await rows())[10];
  await page.locator(`#smith-list [data-uid="${worker}"]`).click();
  await auto.click();
  await confirm.click();
  await next.click();
  await page.waitForFunction(uid => window.smithTest.refine(uid) === 4, worker);
  assert.equal(await current(), 6, "browsing pages does not stop auto-refine");
  await page.locator("#smith-target").selectOption("5");
  assert.ok(await auto.isEnabled(), "a piece on another page can still be auto-refined");

  // Reopening goes to the page and row of the last piece.
  await page.locator("#smith-close").click();
  await page.evaluate(() => window.smithTest.open());
  const place = (await order()).indexOf(worker);
  assert.equal(await current(), Math.floor(place / 24));
  const selected = page.locator("#smith-list .cand.sel");
  assert.equal(await selected.getAttribute("data-uid"), worker);
  assert.ok(await selected.evaluate(node => {
    const row = node.getBoundingClientRect(), box = node.parentElement.getBoundingClientRect();
    return row.top >= box.top - 1 && row.bottom <= box.bottom + 1;
  }), "the last piece is in view");

  // A broken piece leaves the list and the next page fills the gap.
  await pages.selectOption({ index: 1 });
  const broken = (await rows())[0];
  await page.locator(`#smith-list [data-uid="${broken}"]`).click();
  while (await refine(broken) < 4) await go.click();
  await go.click();
  await confirm.evaluate(button => {
    const random = Math.random;
    try { Math.random = () => 0.999; button.click(); } finally { Math.random = random; }
  });
  assert.equal(await refine(broken), undefined);
  assert.equal(await current(), 1);
  assert.deepEqual(await rows(), (await order()).slice(24, 48));

  // Skill reroll: turning the page keeps the piece ready, and switching modes finds it again.
  await page.locator('#smith-modes [data-mode="reroll"]').click();
  await page.locator('#smith-modes [data-mode="reroll"][aria-pressed="true"]').waitFor();
  assert.equal(await current(), 0);
  const last = await pages.locator("option").count() - 1;
  assert.ok(last > 0);
  await pages.selectOption({ index: last });
  const rolled = (await rows())[0];
  await page.locator(`#smith-list [data-uid="${rolled}"]`).click();
  await pages.selectOption({ index: 0 });
  assert.equal(await page.locator("#smith-list .cand.sel").count(), 0);
  await go.click();
  await confirm.click();
  assert.equal(await page.evaluate(() => window.smithTest.kafra()), 900_000, "a piece on another page can be rerolled");
  await page.locator("#npc-options button:not(.primary):enabled").click();
  await page.locator('#smith-modes [data-mode="reroll"]').evaluate(node => node.parentElement.querySelector('[data-mode]:not([data-mode="reroll"])').click());
  assert.equal(await page.locator("#smith-list .cand.sel").getAttribute("data-uid"), rolled);

  // A new filter starts from its first page.
  await page.locator('#smith-filters [data-f="armor"]').click();
  await page.locator('#smith-parts [data-part="shield"]').click();
  const shields = await order("shield");
  assert.deepEqual(await rows(), shields.slice(0, 24));
  await page.locator('#smith-filters [data-f="all"]').click();
  assert.equal(await current(), 0);

  if (process.env.SMITH_SHOT) await page.locator("#smith").screenshot({ path: process.env.SMITH_SHOT });
  await page.setViewportSize({ width: 390, height: 844 });
  const bar = await page.locator("#smith-list-pages").boundingBox();
  assert.ok(bar.x >= 0 && bar.x + bar.width <= 390, "pages fit on a phone");
  if (process.env.SMITH_SHOT) await page.screenshot({ path: process.env.SMITH_SHOT.replace(".png", "-phone.png") });
  await page.setViewportSize({ width: 1200, height: 850 });

  // A short list needs no page bar.
  await page.locator("#smith-close").click();
  await page.evaluate(() => { window.smithTest.make(20); window.smithTest.open(); });
  assert.equal((await rows()).length, 20);
  assert.ok(await page.locator("#smith-list-pages").isHidden());
  assert.deepEqual(errors, []);
  console.log("Blacksmith pages passed:", { pieces: count, pages: total });
} finally {
  await browser?.close();
  server.kill();
}
