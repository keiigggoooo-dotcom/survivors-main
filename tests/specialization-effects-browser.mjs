import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = new URL("../", import.meta.url);
const results = new URL("test-results/specialization-effects/", repo);
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(repo) });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Game server did not start")), 10000);
    server.stdout.on("data", bytes => {
      const match = String(bytes).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  browser = await chromium.launch({ headless: true, args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ locale: "zh-TW", serviceWorkers: "block",
    viewport: { width: 2400, height: 1400 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("https://**", route => route.abort());
  const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", repo), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({
    contentType: "text/javascript", body: main + `
    window.specializationFxTest = {
      open(scale) {
        document.documentElement.style.setProperty("--ui",scale);
        const character = {
          ...OI("hunter"),id:"spec-fx",name:"專精對齊測試",slot:0,job:"hunter",level:99,
          advancedJob:"sniper",jobLevel:100,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),
        };
        io(character);
        Gt.hide();
        document.getElementById("splash").classList.add("hidden");
        LG(character.id,{onBack(){}});
      },
      bounds(branch) {
        const tree=document.querySelector("#cp-trees .t"+branch);
        const canvas=document.querySelector(".spec-nova");
        if(!canvas)throw Error("Specialization animation did not start");
        const target=tree.getBoundingClientRect(),actual=canvas.getBoundingClientRect();
        return {
          expected:[target.left,target.top,target.right,target.bottom],
          actual:[actual.left+40,actual.top+40,actual.right-40,actual.bottom-40],
        };
      }
    };
    `,
  }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.specializationFxTest && !document.querySelector("#sp-play").disabled,
    null, { timeout: 90000 });
  await mkdir(results, { recursive: true });
  for (const scale of [1, 1.15, 1.35, 1.85]) {
    await page.evaluate(scale => window.specializationFxTest.open(scale), scale);
    await page.locator('#charpanel [data-tab="talents"]').click();
    for (const branch of [1, 0]) {
      await page.locator(`#cp-trees [data-spec="${branch}"]`).click();
      await page.locator("#npc-options button.primary").click();
      const bounds = await page.evaluate(branch => window.specializationFxTest.bounds(branch), branch);
      for (let edge = 0; edge < 4; edge++) {
        assert.ok(Math.abs(bounds.actual[edge] - bounds.expected[edge]) < 1.5,
          `scale ${scale}, branch ${branch}, edge ${edge}: ${JSON.stringify(bounds)}`);
      }
    }
    const labels = await page.locator("#cp-trees .spec-tag").evaluateAll(elements =>
      elements.map(element => ({ text: element.textContent, shadow: getComputedStyle(element).textShadow })));
    assert.ok(labels.some(label => label.text === "專精"));
    assert.ok(labels.some(label => label.text === "第二專精"));
    assert.ok(labels.every(label => label.shadow === "none"));
    if (scale === 1.85) {
      await page.locator("#charpanel").screenshot({
        path: fileURLToPath(new URL("effect-aligned.png", results)),
      });
      await page.locator(".spec-nova").waitFor({ state: "detached" });
      await page.locator("#cp-trees .tree-head").first().scrollIntoViewIfNeeded();
      await page.locator("#charpanel").screenshot({
        path: fileURLToPath(new URL("large-interface.png", results)),
      });
      const heads = await page.locator("#cp-trees .tree-head").evaluateAll(elements =>
        elements.slice(0, 2).map(element => {
          const { x,y,width,height } = element.getBoundingClientRect();
          return { x,y,width,height };
        }));
      await page.screenshot({
        path: fileURLToPath(new URL("specialization-labels.png", results)),
        clip: { x: heads[0].x, y: heads[0].y,
          width: heads[1].x + heads[1].width - heads[0].x, height: heads[0].height },
      });
    }
  }
  assert.deepEqual(errors, []);
  console.log("Primary and second specialization effects align at 1x, 1.15x, 1.35x and 1.85x; both labels have no text shadow.");
} finally {
  await browser?.close();
  server.kill();
}
