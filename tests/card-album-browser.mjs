import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
import {mkdir, readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const root = new URL("../", import.meta.url);
const results = fileURLToPath(new URL("test-results/card-album/", root));
await mkdir(results, {recursive:true});
const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", root), "utf8");
// Only the intercepted test module uses these fixtures. Begin with a pre-album save.
const hook = `
window.albumTest = {
  async seed() {
    sd(["first","second"].map((id, slot) => ({...OI("swordsman"), id, slot, name:"測試劍士",
      starterGiven:true, job:"swordsman", level:35, jobLevel:20, record:II(), createdAt:Date.now(),
      look:{gender:"m",hair:1,hairColor:0,cloth:0}, equipped:slot ? {weapon:"sword"} : {}})));
    const gear = (uid, id) => {
      const item = {...Lh(1105, ig(1105,5)), uid, quality:5, tier:4, affixes:[]};
      item.cards[0] = id;
      return item;
    };
    const inventory = [gear("sword",4147)];
    for (const [key, piece] of [
      ["ro-survivors.warehouse.v1", gear("vault",4003)],
      ["ro-survivors.reserve.v1", gear("reserve",4008)]
    ]) {
      if (isProgressKey(key)) jw(xa(key), [piece]);
      else inventory.push(piece);
    }
    jw(xa(Ir), {inventory, cards:{4001:8,4002:2,4004:1,4006:1,4023:4,4115:2,94147:1},
      kafra:0, materials:{}, unlocks:[]});
    const {cardGachaPool}=await import("../standalone-card-gacha.js");
    return {pool:cardGachaPool(Zt),boss:bossOf("world").card};
  },
  open(id) {
    Es.ticker.stop(); Gt.hide(); Be.lang = "zh-TW";
    LG(id,{onBack:()=>{}});
  },
  read: () => Lw(xa(Ir)),
  consume(remaining) {
    const stash = Pt();
    if (remaining) stash.cards[4001] = remaining;
    else delete stash.cards[4001];
    Yo(stash);
    window.dispatchEvent(new Event("ro-save-replaced"));
  },
  collect(cards = [4146,4146]) {
    const hero = st("first");
    Rw(hero, { stage:"prt_fild08", time:60, kills:1, level:1, win:false, mvps:[], cards,
      loot:[], eggs:[], baseExp:0, jobExp:0, killsBy:{} });
    window.dispatchEvent(new Event("ro-save-replaced"));
  },
  stats: () => Object.fromEntries(Object.values(Zt).map(c => [c.id, {
    tier:c.tier, gs:Wl(c.id,"swordsman"), quantity:Pt().cards[c.id]??0, slot:c.compound
  }])),
  complete(pool) {
    Yo({...Pt(),cards:Object.fromEntries(pool.map(id=>[id,1]))});
    window.dispatchEvent(new Event("ro-save-replaced"));
  }
};`;
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const server = spawn("python3",["serve_local.py","--no-browser","--port","0"],{cwd:root});
let browser, page;
try {
  const url = await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error("Local server timeout")),15000);
    server.stdout.on("data",chunk=>{
      const address=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (address) { clearTimeout(timeout); resolve(address[0]); }
    });
    server.once("error", reject);
  });
  browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:["--enable-unsafe-swiftshader"]});
  page=await browser.newPage({locale:"zh-TW",serviceWorkers:"block",viewport:{width:1200,height:850},hasTouch:true});
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message); console.error(e.stack);});
  page.setDefaultTimeout(6000);
  await page.route("**/*",r=>r.request().url().startsWith(url) ? r.continue() : r.abort());
  await page.route("**/cloud-save-config.json",r=>r.fulfill({json:{}}));
  await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"text/javascript",body:main+hook}));
  const open=async id=>{
    await page.evaluate(id=>window.albumTest.open(id),id);
    await page.locator('#charpanel [data-tab="cards"]').click();
    await page.locator("#cp-card-summary progress").waitFor();
  };
  const ready=()=>page.waitForFunction(()=>window.albumTest&&!document.querySelector("#sp-play").disabled,null,{timeout:90000});
  const shot=async name=>{
    await page.evaluate(()=>Promise.all([...document.querySelectorAll("#cp-tab-cards img")].filter(i=>i.getBoundingClientRect().top<innerHeight).map(i=>i.decode().catch(()=>{}))));
    await page.locator("#save-indicator").waitFor({state:"hidden"});
    await page.screenshot({path:results+name+".png",animations:"disabled"});
  };
  const read=()=>page.evaluate(()=>window.albumTest.read());
  const summary=page.locator("#cp-card-summary");
  const progress=()=>summary.locator("progress").evaluate(p=>[p.value,p.max]);
  const grid=page.locator("#cp-cards");
  const cell=id=>grid.locator('[data-card="'+id+'"]');
  const ids=(group="")=>grid.locator("[data-card]"+(group?'[data-group="'+group+'"]':"")).evaluateAll(c=>c.map(el=>Number(el.dataset.card)));
  const detail=page.locator("#cp-card-detail");
  const owned=page.getByRole("checkbox",{name:"只看擁有"});
  const search=page.locator("#cp-card-tools input[type=search]");
  const sort=key=>page.locator('#cp-card-tools [data-sort="'+key+'"]');
  const slot=key=>page.locator('#cp-card-filters [data-f="'+key+'"]');
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await ready();
  assert.equal(await page.evaluate(()=>performance.getEntriesByType("resource").some(r=>r.name.includes("standalone-card-album.js"))),false);
  const {pool,boss}=await page.evaluate(()=>window.albumTest.seed());
  const before=await read();
  await open("first");
  assert.deepEqual(await progress(),[9,pool.length]);
  assert.equal((await ids()).length,pool.length+1);
  assert.deepEqual((await ids("inserted")).sort(),[4003,4008,4147]);
  assert.deepEqual((await ids()).slice(10),await ids("missing"));
  assert.equal(await cell(4001).locator(".qty").innerText(),"8");
  assert.equal(await cell(4146).locator("img").evaluate(el=>getComputedStyle(el).filter),"grayscale(1)");
  assert.equal(await cell(4147).locator("img").evaluate(el=>getComputedStyle(el).filter),"none");
  await cell(boss).click();
  assert.match(await detail.innerText(),/未擁有.*世界王/s);
  assert.equal(await detail.locator("img").evaluate(el=>getComputedStyle(el).filter),"grayscale(1)");
  await cell(4001).click();
  assert.match(await detail.innerText(),/波利卡片.*卡冊中有 8 張.*波利/s);
  await page.locator("#charpanel .panel-body").evaluate(el=>el.scrollTop=0);
  await shot("desktop");
  await owned.check();
  assert.equal((await ids()).length,10);
  await shot("owned");
  assert.deepEqual(await read(),before,"browsing does not write to the save");
  await page.evaluate(()=>window.albumTest.consume(1));
  assert.deepEqual(await progress(),[9,pool.length]);
  assert.equal(await cell(4001).locator(".qty").innerText(),"1");
  const beforeLoss=await slot("armor").locator("small").innerText();
  await page.evaluate(()=>window.albumTest.consume(0));
  assert.deepEqual(await progress(),[8,pool.length]);
  const [armorOwned,armorTotal]=beforeLoss.split("/").map(Number);
  assert.equal(await slot("armor").locator("small").innerText(),(armorOwned-1)+"/"+armorTotal);
  assert.equal(await cell(4001).count(),0);
  await owned.uncheck();
  assert.equal(await cell(4001).getAttribute("data-group"),"missing");
  assert.equal(await cell(4001).locator("img").evaluate(el=>getComputedStyle(el).filter),"grayscale(1)");
  await page.evaluate(()=>window.albumTest.collect());
  assert.deepEqual(await progress(),[9,pool.length]);
  assert.equal(await cell(4146).locator(".qty").innerText(),"2");
  assert.equal(Object.hasOwn(await read(),"cardCollection"),false);
  const stats=await page.evaluate(()=>window.albumTest.stats());
  for (const key of ["quantity","gs","tier"]) {
    for (const direction of (key==="quantity"?[-1,1]:[1,-1])) {
      await sort(key).click();
      for (const group of ["available","inserted","missing"]) {
        const values=(await ids(group)).map(id=>stats[id][key]);
        assert.deepEqual(values,[...values].sort((a,b)=>direction*(a-b)));
      }
      assert.deepEqual((await ids()).slice(10),await ids("missing"));
    }
  }
  await slot("weapon").click();
  assert.ok((await ids()).every(id=>stats[id].slot==="weapon"));
  assert.deepEqual(await progress(),[9,pool.length]);
  await slot("all").click();
  await search.fill("波利卡片");
  assert.ok((await ids()).includes(4001));
  await owned.check();
  assert.ok(!(await ids()).includes(4001));
  await search.fill("找不到的卡片");
  assert.match(await grid.innerText(),/沒有符合/);
  await page.reload({waitUntil:"domcontentloaded"});
  await ready();
  await open("second");
  assert.deepEqual(await progress(),[9,pool.length]);
  assert.equal(await cell(4001).getAttribute("data-group"),"missing");
  assert.equal(await cell(4001).locator("img").evaluate(el=>getComputedStyle(el).filter),"grayscale(1)");
  for (const [width,height] of [[390,844],[320,640],[844,390]]) {
    await page.setViewportSize({width,height});
    await page.locator("#charpanel .panel-body").evaluate(el=>el.scrollTop=0);
    await shot("mobile-"+width);
    await grid.locator('[data-group=missing]').first().tap();
    await detail.waitFor({state:"visible"});
    await shot("detail-"+width);
    assert.match(await detail.innerText(),/未擁有/);
    assert.ok(await page.locator("#cp-tab-cards").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if (width<700) await detail.getByRole("button").tap();
  }
  await page.evaluate(()=>window.albumTest.collect([4001]));
  assert.deepEqual(await progress(),[10,pool.length]);
  assert.equal(await cell(4001).getAttribute("data-group"),"available");
  assert.equal(await cell(4001).locator("img").evaluate(el=>getComputedStyle(el).filter),"none");
  await page.evaluate(pool=>window.albumTest.complete(pool),pool);
  assert.deepEqual(await progress(),[pool.length,pool.length]);
  assert.match(await summary.innerText(),/100%/);
  assert.deepEqual(await ids("missing"),[]);
  assert.deepEqual(errors,[]);
  console.log("Album, active and stored sockets, sort, filter, settlement, reload and mobile layouts passed.", pool.length, "permanent cards.");
} catch (error) {
  await page?.screenshot({path:results+"failure.png"});
  throw error;
} finally {await browser?.close();server.kill();}
