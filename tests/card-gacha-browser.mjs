import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
import {mkdir,readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const repo = new URL("../",import.meta.url);
const results = fileURLToPath(new URL("test-results/card-gacha/",repo));
await mkdir(results,{recursive:true});
const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",repo),"utf8");
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const server = spawn("python3",["serve_local.py","--no-browser","--port","0"],{cwd:repo});
let browser, page;
try {
  const url = await new Promise((resolve,reject) => {
    const timeout = setTimeout(() => reject(Error("Server startup timeout")),10000);
    let output = "";
    server.stdout.on("data", data => {
      output += data;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    });
    server.once("error",reject);
  });
  browser = await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,
    args:["--enable-unsafe-swiftshader"]});
  await testGacha(url, false);
  await testGacha(url, true);
} catch (error) {
  await page?.screenshot({path:results+"failure.png"});
  throw error;
} finally {await browser?.close();server.kill();}

async function testGacha(url, hasTouch) {
  const context = await browser.newContext({viewport:{width:1280,height:850},serviceWorkers:"block",locale:"zh-TW",hasTouch,reducedMotion:"no-preference"});
  page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror",error => {errors.push(error.message);console.error(error);});
  await page.route("**/*",route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.route("**/cloud-save-config.json",r => r.fulfill({json:{}}));
  // This harness is appended only to the intercepted module, never the site.
  await page.route("**/build/main-B5fPZH1M.js",r => r.fulfill({contentType:"text/javascript",body:main+`
    window.gachaTest = {
      make() {
        const hero = {...OI("swordsman"), id:"gacha-test", name:"測試角色", slot:0, job:"swordsman",
          look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:1,jobLevel:1};
        io(hero);
        window.dispatchEvent(new Event("ro-local-save-imported"));
      },
      ready: () => ce?.npcs.some(n => n.id === "card-gacha") && gi("lobby-ui") && !gi("loading"),
      pool: async () => (await import("../standalone-card-gacha.js")).cardGachaPool(Zt),
      stats: () => Object.fromEntries(Object.values(Zt).map(c => [c.id, {gs:Wl(c.id,"swordsman"),tier:c.tier}])),
      cardIds: () => Object.values(Zt).map(card => card.id),
      mvpCards: () => Object.values(Zt).filter(card => Xe[card.monster]?.boss === "mvp").map(card => card.id),
      read: () => Lw(xa(Ir)),
      seed: ({cards,kafra}) => Yo({...Pt(), cards, kafra, prizeEnd:{94147:Date.now()+86400000}}),
    };
  `}));
  const ready = () => page.waitForFunction(()=>window.gachaTest&&!document.querySelector("#sp-play").disabled,null,{timeout:90000});
  const shot = name => page.screenshot({path:results+name+".png",animations:"disabled"});
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await ready();
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource")
    .some(entry => entry.name.includes("standalone-card-gacha."))), false, "the title screen skips the machine");
  await page.locator("#sp-play").click();
  await page.locator("#charselect:not(.hidden)").waitFor();
  await page.evaluate(()=>window.gachaTest.make());
  await page.locator("#btn-play").click();
  await page.waitForFunction(()=>window.gachaTest.ready());
  const pool = await page.evaluate(()=>window.gachaTest.pool());
  const mvps = await page.evaluate(()=>window.gachaTest.mvpCards());
  console.log("Pool:", pool.length, "MVP:",pool.filter(id=>mvps.includes(id)).length);
  const ids = await page.evaluate(()=>window.gachaTest.cardIds());
  assert.deepEqual(pool, ids.filter(id=>id!==94147 && id!==94148));
  assert.ok([4001,4003,4146,4147,4625,4318,4196,4210,4330].every(id=>pool.includes(id)));

  const seed = (cards,kafra=1_500_000) => page.evaluate(c=>window.gachaTest.seed(c),{cards,kafra});
  const read = () => page.evaluate(()=>window.gachaTest.read());
  const cards = {4001:37,4002:5,4004:1,4006:1,4008:4,4023:2,4147:2,4625:1,94147:12,94148:11};
  await seed(cards);
  const before = await read();
  await shot("plaza");
  await page.locator(".card-gacha-label").click();
  const picker = page.locator(".cg-pick");
  await picker.waitFor();
  assert.ok((await picker.locator(".cg-hint").innerText()).includes(`卡池共 ${pool.length} 種，包含節慶卡和世界王卡`));
  assert.equal(await picker.locator("[data-card='94147'],[data-card='94148']").count(),0);
  assert.equal(await picker.locator("[data-card='4147']").count(),1);
  const primary = page.locator("#npc-options .primary");
  const checkGrid = async () => {
    const counts = await picker.locator(".cg-slots").evaluate(el=>{
      const rows = new Map();
      for (const item of el.children) rows.set(item.offsetTop,(rows.get(item.offsetTop) ?? 0)+1);
      return [...rows.values()];
    });
    assert.deepEqual(counts,[10,10,10,10]);
  };
  await checkGrid();
  assert.match(await picker.locator(".cg-funds").innerText(),/卡普拉點數 1,500,000.*需支付 500,000/s);
  const op = (id,action) => picker.locator(`[data-card="${id}"] [data-op="${action}"]`);
  assert.ok(await primary.isDisabled());
  const search = picker.locator("input[type=search]");
  const exclude = picker.locator(".cg-exclude input");
  const sort = key => picker.locator(`[data-sort="${key}"]`);
  const inspect = id => picker.locator(`[data-card="${id}"] .cg-inspect`);
  const displayed = () => picker.locator(".cg-row:visible").evaluateAll(rows => rows.map(row => Number(row.dataset.card)));
  const stats = await page.evaluate(() => window.gachaTest.stats());
  const sorted = async (key, ascending) => {
    await sort(key).click();
    const values = (await displayed()).map(id => stats[id][key]);
    assert.deepEqual(values, [...values].sort((a,b) => ascending ? a-b : b-a));
    assert.ok(new Set(values).size > 1);
  };
  assert.equal((await displayed())[0],4001);
  await sorted("gs",true);
  await sorted("gs",false);
  await sorted("tier",true);
  await sorted("tier",false);
  const tip = page.locator(".tooltip.item-tip:not(.hidden)");
  if (!hasTouch) {
    await inspect(4147).locator("img").hover();
    await tip.waitFor();
    assert.match(await tip.innerText(), /巴風特卡片.*武器.*卡冊中有 2 張/s);
    await op(4147,"plus").hover();
    await tip.waitFor({state:"hidden"});
    await inspect(4625).locator("b").hover();
    await tip.waitFor();
    assert.match(await tip.innerText(), /時間支配者卡片.*MATK.*同名卡片效果只計一次/s);
    assert.equal(await picker.locator(".cg-slots img, .cg-details").count(),0);
    await shot("hover");
    await page.mouse.wheel(0,210);
    await tip.waitFor({state:"hidden"});
  }
  await inspect(4147).click();
  await tip.waitFor({state:"hidden"});
  assert.ok((await inspect(4147).innerText()).includes(`GS ${stats[4147].gs}`));
  assert.match(await picker.locator(".cg-details").innerText(),/武器/);
  assert.equal(await picker.locator(".cg-slots img").count(),0,"inspecting a card never selects it");
  await op(4147,"max").click();
  await op(4001,"max").click();
  await op(4002,"plus").click();
  assert.ok(await primary.isEnabled());
  if (!hasTouch) {
    await picker.locator(".cg-slots [data-preview='4147']").first().hover();
    await tip.waitFor();
    assert.match(await tip.innerText(), /巴風特卡片.*卡冊中有 2 張/s);
    await primary.focus();
    await page.keyboard.press("Enter");
    await tip.waitFor({state:"hidden"});
    await page.locator(".cg-review [data-card='4001'] .cg-inspect").hover();
    await tip.waitFor();
    assert.match(await tip.innerText(), /波利卡片.*護甲.*卡冊中有 37 張/s);
    const reviewTip = await tip.innerHTML();
    await page.keyboard.press("Escape");
    await tip.waitFor({state:"hidden"});
    await page.locator(".cg-review").waitFor({state:"hidden"});
    assert.deepEqual(await read(),before);
    await page.locator("#lobby-char").click();
    await page.locator('#charpanel [data-tab="cards"]').click();
    await page.locator('#cp-cards [data-card="4001"]').hover();
    await tip.waitFor();
    assert.equal(await tip.innerHTML(),reviewTip,"review and inventory share the same card tooltip");
    assert.deepEqual(errors,[]);
    await context.close();
    console.log("Card hover, payment preview and dismissal passed");
    return;
  }
  await search.fill("巴風特");
  await exclude.check();
  assert.deepEqual(await displayed(),[]);
  assert.ok(await primary.isDisabled(),"excluding MVPs removes even a previously selected card");
  assert.equal(await picker.locator(".cg-slots img").count(),38);
  const eligible = Object.keys(cards).map(Number).filter(id=>pool.includes(id)&&!mvps.includes(id));
  assert.equal(Number(await picker.locator(".cg-total").innerText()),eligible.reduce((n,id)=>n+cards[id],0));
  await picker.locator(".cg-slots [data-preview='4001']").first().click();
  assert.match(await picker.locator(".cg-details").innerText(),/護甲/);
  assert.deepEqual((await displayed()).sort(),eligible.sort());
  await picker.locator(".cg-clear").click();
  await sorted("gs",true);
  assert.deepEqual(await read(),before);
  await op(4001,"max").click();
  await op(4002,"max").click();
  await op(4001,"minus").click();
  assert.ok(await primary.isDisabled());
  await op(4001,"plus").click();
  assert.ok(await op(4002,"plus").isDisabled());
  assert.ok(await op(4002,"max").isDisabled());
  assert.match(await picker.locator(".cg-progress").innerText(),/40 \/ 40.*可抽 1 張/s);
  assert.ok(await picker.locator('[data-card="4001"] .cg-details').isVisible());
  await shot("picker");
  for (const [width,height] of [[390,844],[320,640],[844,390]]) {
    await page.setViewportSize({width,height});
    await checkGrid();
    await inspect(4002).tap();
    await picker.locator('[data-card="4002"] .cg-details').waitFor();
    await shot("picker-"+width);
    await inspect(4001).tap();
    assert.ok(await picker.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.querySelector(".cg-list").scrollWidth<=el.clientWidth+1));
  }
  await page.setViewportSize({width:1280,height:850});
  await primary.click();
  assert.deepEqual(await read(),before);
  await page.locator(".cg-review .cg-inspect").first().click();
  await page.locator(".cg-review .cg-details").waitFor();
  await shot("review");
  await page.locator("#npc-options button:last-child").click();
  assert.ok(await exclude.isChecked());
  assert.equal(await sort("gs").getAttribute("aria-pressed"),"true");
  await exclude.uncheck();
  await picker.locator(".cg-clear").click();
  assert.ok(await primary.isDisabled());
  await picker.locator("input[type=search]").fill("巴風特");
  assert.equal(await picker.locator(".cg-row:visible").count(),1);
  await picker.locator("input[type=search]").fill("");
  await op(4001,"max").click();
  await op(4002,"max").click();
  await primary.click();
  await primary.evaluate(btn=>{btn.click();btn.click();});
  const reward = Number(await page.locator(".cg-result").getAttribute("data-reward"));
  assert.ok(pool.includes(reward));
  const expected = {...before,kafra:before.kafra-500_000,cards:{...cards,4002:2}};
  delete expected.cards[4001];
  expected.cards[reward]=(expected.cards[reward]??0)+1;
  assert.deepEqual(await read(),expected);
  await shot("reward");
  await primary.click();
  await picker.waitFor();
  assert.ok(await primary.isDisabled());
  await page.keyboard.press("Escape");
  await picker.waitFor({state:"hidden"});
  await page.reload({waitUntil:"domcontentloaded"});
  await ready();
  assert.deepEqual(await read(),expected);
  await page.locator("#sp-play").click();
  await page.locator("#btn-play").click();
  await page.waitForFunction(()=>window.gachaTest.ready());
  await page.locator(".card-gacha-label").click();
  await picker.waitFor();
  await page.keyboard.press("Escape");
  // A later inventory change must invalidate the pending exchange.
  const prompt = page.locator("#lobby-prompt").filter({hasText:"卡片轉蛋機"});
  await seed({4001:40,94147:1});
  await prompt.click();
  await op(4001,"max").click();
  await primary.click();
  await seed({4001:39,94147:1});
  const changed = await read();
  await primary.click();
  await page.locator("#npc-text").filter({hasText:"抽卡失敗"}).waitFor();
  assert.deepEqual(await read(),changed);
  await page.keyboard.press("Escape");
  await prompt.click();
  await picker.locator(".cg-low").filter({hasText:"還差 1 張"}).waitFor();
  await op(4001,"max").click();
  assert.ok(await primary.isDisabled());
  await page.keyboard.press("Escape");
  // Even with 80 cards and enough points, a click only fills one draw.
  // A balance change after review must invalidate the pending payment.
  const stock = {4001:80,94147:1};
  await seed(stock,1_000_000);
  await prompt.click();
  await op(4001,"max").click();
  assert.equal(await picker.locator(".cg-slots img").count(),40);
  assert.ok(await op(4001,"plus").isDisabled());
  assert.ok(await op(4001,"max").isDisabled());
  assert.equal(await picker.locator(".cg-fee").innerText(),"500,000");
  await primary.click();
  assert.equal((await read()).kafra,1_000_000);
  await seed(stock,499_999);
  const short = await read();
  await primary.click();
  await page.locator("#npc-text").filter({hasText:"抽卡失敗"}).waitFor();
  assert.deepEqual(await read(),short);
  await page.keyboard.press("Escape");
  await prompt.click();
  await op(4001,"max").click();
  assert.ok(await primary.isDisabled());
  assert.match(await picker.locator(".cg-progress").innerText(),/點數不足/);
  await shot("insufficient-points");
  await page.keyboard.press("Escape");

  // Control only the synchronous draw in this test. Freeze the reveal so a slow
  // browser can inspect the saved card and exercise skip before it finishes.
  const stage = page.locator(".cg-stage");
  const drawForPreview = async id => {
    await seed({4002:40,94147:1},500_000);
    await prompt.click();
    await exclude.check(); // Payment protection must not change the MVP reward pool.
    await op(4002,"max").click();
    await checkGrid();
    await primary.click();
    assert.match(await page.locator(".cg-review > b").innerText(),/消耗 40 張卡片和 500,000 卡普拉點數，隨機抽 1 張/);
    assert.equal((await read()).kafra,500_000);
    assert.ok(pool.includes(id));
    await primary.evaluate((btn, roll) => {
      const random = Math.random;
      try {
        Math.random = () => roll;
        btn.click();
      } finally { Math.random = random; }
      const scene = document.querySelector(".cg-stage");
      for (const anim of scene?.getAnimations({subtree:true}) ?? []) anim.pause();
    }, (pool.indexOf(id) + .5) / pool.length);
    assert.deepEqual((await read()).cards, {[id]:1,94147:1});
    assert.equal((await read()).kafra,0);
  };

  await page.setViewportSize({width:390,height:844});
  await drawForPreview(4147);
  await stage.getByText("MVP").waitFor();
  assert.equal(await stage.locator(".cg-prize").count(),1);
  assert.equal(await stage.locator(".cg-capsule").count(),1);
  assert.ok(await stage.evaluate(s => {
    const names = s.getAnimations({subtree:true}).map(a => a.animationName);
    return ["cg-shake","cg-drop","cg-lid","cg-base","cg-flip","cg-emblem"].every(n => names.includes(n));
  }));
  const saved = await read();
  await stage.tap();
  await page.locator('.cg-result.cg-mvp[data-reward="4147"]').waitFor();
  assert.deepEqual(await read(),saved);
  await page.keyboard.press("Escape");

  await page.setViewportSize({width:844,height:390});
  await drawForPreview(4001);
  assert.ok(await stage.isVisible());
  assert.equal(await stage.locator(".cg-emblem").count(),0);
  assert.ok(await stage.evaluate(s => {
    const box = s.querySelector(".cg-skip").getBoundingClientRect();
    return box.top >= 0 && box.bottom <= innerHeight;
  }));
  await page.keyboard.press("Escape");
  await prompt.click();
  await picker.waitFor();
  assert.deepEqual((await read()).cards,{4001:1,94147:1});
  await page.keyboard.press("Escape");

  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:1280,height:850});
  await drawForPreview(4147);
  assert.equal(await stage.count(),0);
  await page.locator('.cg-result.cg-mvp[data-reward="4147"]').waitFor();
  assert.deepEqual(errors,[]);
  console.log("Card gacha plaza, selection, draw and reload passed");
}
