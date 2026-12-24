// Saves edited to an impossible level load as Lv 99 with Lv 99's stat points.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = new URL("../", import.meta.url);
const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", root), "utf8");
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(root) });
let browser;
const hook = `
window.levelCap = {
  // Written straight to storage, the way an edited save arrives.
  seed: edits => jw(xa(Cw), edits.map((edit, i) => ({ ...OI("swordsman"), id: "cap-" + i, name: "等級測試" + i, slot: i, job: "swordsman",
    look: { gender: "m", hair: 1, hairColor: 0, cloth: 0 }, record: II(), createdAt: Date.now(), jobLevel: 50, ...edit }))),
  read: id => { const { level, exp, stats } = st(id); return { level, exp, stats, left: _r(level, stats) }; },
  hp: id => { const hero = st(id), stats = Ia(Oc(hero)); yg(hero).applyStats(stats); Q0(stats); return stats.maxHp; },
  stored: () => ds.getItem(xa(Cw)),
  save: id => { io(st(id)); return JSON.parse(ds.getItem(xa(Cw))).find(hero => hero.id === id); },
};`;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Game did not start")), 10000);
    server.stdout.on("data", data => {
      const match = String(data).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ locale: "zh-TW", serviceWorkers: "block" });
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.levelCap);
  const legal = { str: 90, agi: 60, vit: 60, int: 1, dex: 40, luk: 1 };
  const greedy = { str: 99, agi: 99, vit: 99, int: 1, dex: 90, luk: 1 };
  const full = { str: 99, agi: 99, vit: 99, int: 99, dex: 99, luk: 99 };
  const got = await page.evaluate(edits => {
    window.levelCap.seed(edits);
    return edits.map((_, i) => ({ ...window.levelCap.read("cap-" + i), hp: window.levelCap.hp("cap-" + i) }));
  }, [
    { level: 99, exp: 0, stats: legal }, { level: 120, exp: 500, stats: legal }, { level: 120, exp: 500, stats: greedy },
    { level: 9999, stats: full }, { level: "120", stats: greedy }, { level: 60, exp: 25, stats: { ...legal, str: 30, agi: 30, vit: 30, dex: 30 } },
  ]);
  const [honest, sameStats, trimmed, extreme, text, young] = got;
  assert.deepEqual([honest.level, honest.stats], [99, legal]);
  assert.deepEqual(sameStats, honest, "stats Lv 99 can afford stay");
  for (const hero of [trimmed, extreme, text]) {
    assert.equal(hero.level, 99);
    assert.equal(hero.exp, 0);
    assert.ok(hero.left >= 0 && hero.left < 12, `spends only Lv 99's points: ${JSON.stringify(hero)}`);
  }
  assert.deepEqual([trimmed.stats.int, trimmed.stats.luk], [1, 1]);
  assert.deepEqual([young.level, young.exp, young.stats.str], [60, 25, 30], "ordinary characters are untouched");
  const stored = await page.evaluate(() => JSON.parse(window.levelCap.stored()).map(hero => hero.level));
  assert.deepEqual(stored, [99, 99, 99, 99, 99, 60], "loading corrects the local save at once");
  const saved = await page.evaluate(() => window.levelCap.save("cap-2"));
  assert.deepEqual([saved.level, saved.stats], [99, trimmed.stats], "the next save keeps the corrected character");
  console.log("Level cap checks passed", trimmed);
} finally { await browser?.close(); server.kill(); }
