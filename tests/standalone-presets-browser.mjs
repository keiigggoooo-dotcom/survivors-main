import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = fileURLToPath(new URL("../", import.meta.url));
const results = new URL("../test-results/presets/", import.meta.url);
await mkdir(results, { recursive: true });
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: repo });
const url = await new Promise((resolve, reject) => {
  let output = "";
  const timer = setTimeout(() => { server.kill(); reject(new Error("Preset test server did not start")); }, 10000);
  server.stdout.on("data", chunk => {
    output += chunk;
    const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (match) { clearTimeout(timer); resolve(match[0]); }
  });
  server.once("error", error => { clearTimeout(timer); reject(error); });
});
// Only test responses expose these helpers; the shipped bundle has no test API.
const hook = `
window.__presetTest={
 open:id=>k9(id,()=>{}), state:id=>v9(st(id)), list:NB, remove:ZI, reset:eR,
 make(id,slot){
  const c={...OI('swordsman'),id,name:id,slot,job:'swordsman',
   look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:60,jobLevel:50};
  io(c);const current=st(id);rC(current);
  const talent=Object.values(It).find(t=>t.job==='swordsman'&&t.row===0&&!t.req);
  current.talents[talent.id]=1;current.stats.str=20;
  const pets=Bc();pets.pets.poring={intimacy:1000,at:Date.now()};ww(pets);current.pet='poring';
  io(current);return v9(st(id));
 },
 change(id,str){const c=st(id);c.stats.str=str;c.talents={};c.equipped={};delete c.pet;io(c);},
 seals(rank){
   const account=wa();account.perks.skill_seal=rank;ad(account);
 },
 knight(branches,sealedSkills,advanced=false,invest=true){
   const id="preset-knight";
   if(!st(id))io({...OI("knight",true),id,slot:0,name:"騎士",job:"knight",promotion:"knight",
     level:99,jobLevel:50,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now()});
   const hero=st(id);
   // Pierce requires a spear. Switching back must restore the weapon as well as the talent.
   if(branches.includes(1)){
     if(!hero.inventory.some(item=>item.uid==="preset-spear"))
       hero.inventory.push({...Lh(1402,ig(1402,4)),uid:"preset-spear",quality:4,tier:3,affixes:[]});
     hero.equipped.weapon="preset-spear";
   }else delete hero.equipped.weapon;
   hero.spec=branches[0];hero.secondarySpec=branches[1];
   hero.advancedJob=advanced?"lord_knight":undefined;
   hero.talents={};
   if(invest)for(const branch of branches){
     const node=Object.values(It).find(t=>t.job==="knight"&&t.branch===branch&&t.row===0&&t.learn);
     hero.talents[node.id]=1;
     if(advanced)hero.talents[advancedSkillsFor(hero).find(s=>s.branch===branch).id+".mastery"]=2;
   }
   hero.sealedSkills=sealedSkills;
   io(hero);
   return this.build();
 },
 build(){
   const hero=st("preset-knight"),loadout=yg(hero);
   return {branches:chosenSpecializations(hero),talents:hero.talents,learned:loadout.learned,
     advanced:loadout.advancedSkills,seals:hero.sealedSkills,kafra:Ho(),capacity:Yu(wa(),skillSealPerk.id)};
 },
 // Four katars were daggers before: old saves and presets can pair one with a shield or a second weapon.
 oldKatars(job){
   const id="preset-"+job;
   io({...OI(job,true),id,slot:2,name:job,job,promotion:job==="thief"?undefined:job,level:99,jobLevel:50,
     look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now()});
   // The bag is shared, so each job brings its own three pieces.
   const hero=st(id),ids={dagger:1207,katar:1265,shield:2104},own=name=>job+"-"+name,name=uid=>uid?.replace(job+"-","");
   for(const [key,item] of Object.entries(ids))hero.inventory.push({...Lh(item,ig(item,4)),uid:own(key),quality:4,tier:4,affixes:[],cards:[4035]});
   io(hero);
   // Name a starter weapon by its item, since it has a random uid.
   const now=()=>{const {equipped,inventory}=st(id),main=inventory.find(item=>item.uid===equipped.weapon);
     return [ids[name(equipped.weapon)]?name(equipped.weapon):main?.itemId,name(equipped.shield)];};
   const worn=(weapon,shield)=>{
     const all=Tn();all.find(h=>h.id===id).equipped={weapon:own(weapon),shield:own(shield)};sd(all);
     return [...now(),Object.keys(ids).every(key=>st(id).inventory.find(item=>item.uid===own(key))?.cards[0]===4035)];};
   const preset=(weapon,shield)=>{const c=st(id),notes=w9(c,{...v9(c),e:{weapon:[own(weapon),ids[weapon]],shield:[own(shield),ids[shield]]}});
     return [...now(),notes.length];};
   return {saves:[worn("katar","shield"),worn("dagger","katar"),worn("dagger","shield")],
     presets:[preset("katar","shield"),preset("dagger","katar"),preset("dagger","shield")]};
 },
 async expedition(){
   cl();
   await Zi(st("preset-knight"),undefined,An,"prontera");
   await W.world3d.whenReady();
   Es.ticker.stop();
   const result={seals:W.sealedSkills,cards:W.freshChoices().map(card=>card.id)};
   cl();
   return result;
 },
 async legacy(slot,otherJob=false){
   const id="preset-knight",data=v9(st(id));
   if(otherJob)data.j="swordsman";
   else delete data.sealedSkills;
   await OB(id,slot,data);
 },
 ready(){Es.ticker.stop();Gt.hide();},
 serverMode(){isStandaloneGame=()=>false;},
 async serverRequests(){
   const calls=[];
   en=()=>true;
   et=async(method,path,body)=>{calls.push([method,path,body]);return {presets:[],name:'Boss'};};
   const id='hero one';
   await NB(id);await OB(id,1,null);await FB(id,1,' Boss ');zB(id);
   return calls;
 }
};`;
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const report = { errors: [], presetRequests: [] };
let browser, page;
try {
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true, args: ["--enable-unsafe-swiftshader"] });
  const context = await browser.newContext({ locale: "zh-TW", viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  page = await context.newPage();
  page.on("pageerror", error => report.errors.push(error.message));
  page.on("request", request => {
    if (/\/presets(?:[/?]|$)/.test(request.url())) report.presetRequests.push(request.url());
  });
  // The test needs only the local game, never an account server or chat service.
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(url).origin ? route.continue() : route.abort());
  const main = await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  const ready = async () => {
    await page.waitForFunction(() => window.__presetTest && !document.querySelector("#sp-play").disabled, null, { timeout: 120000 });
    await page.evaluate(() => window.__presetTest.ready());
  };
  const open = async id => {
    await page.evaluate(id => window.__presetTest.open(id), id);
    await page.locator("#presets:not(.hidden) [data-save='0']:not([disabled])").waitFor();
  };
  const close = () => page.locator("#ps-close").click();
  const confirm = () => page.locator("#npc-dialog:not(.hidden) .primary").click();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await ready();
  const expected = await page.evaluate(() => window.__presetTest.make("preset-alice", 0));
  assert.ok(Object.keys(expected.e).length > 0, "the fixture has actual equipment to restore");
  assert.ok(Object.keys(expected.t).length > 0, "the fixture has talents to restore");
  await open("preset-alice");
  assert.equal(await page.locator("#ps-list [data-save]").count(), 5);
  assert.match(await page.locator("#ps-note").innerText(), /5 組預設組合/);
  assert.match(await page.locator("#ps-note").innerText(), /專精.*技能封印/);

  await context.setOffline(true);
  for (const slot of [0, 1, 2, 3, 4]) {
    if (slot === 3) await page.evaluate(() => window.__presetTest.change("preset-alice", 14));
    await page.locator(`#ps-list [data-save='${slot}']`).click();
    await page.locator(`#ps-list [data-load='${slot}']:not([disabled])`).waitFor();
  }
  await page.locator("#ps-list [data-load='0']").click();
  assert.deepEqual(await page.evaluate(() => window.__presetTest.state("preset-alice")), expected);
  await page.locator("#ps-list [data-name='4']").click();
  await page.locator("#ps-name-input").fill("打王配置");
  await confirm();
  await page.waitForFunction(() => document.querySelector("#ps-list .ps-row:last-child b")?.textContent === "打王配置");
  // Overwriting a named slot keeps its name and still asks for confirmation.
  await page.locator("#ps-list [data-save='4']").click();
  await confirm();
  await page.locator("#ps-list [data-load='4']:not([disabled])").waitFor();
  assert.equal(await page.locator("#ps-list .ps-row b").last().innerText(), "打王配置");
  await page.evaluate(() => window.__presetTest.change("preset-alice", 1));
  await page.locator("#ps-list [data-load='4']").click();
  assert.deepEqual(await page.evaluate(() => window.__presetTest.state("preset-alice")), expected);
  report.offlineSaveRenameOverwriteAndLoad = true;

  await context.setOffline(false);
  await page.reload({ waitUntil: "domcontentloaded" });
  await ready();
  await open("preset-alice");
  assert.equal(await page.locator("#ps-list .ps-row b").last().innerText(), "打王配置");
  assert.equal(await page.locator("#ps-list [data-load]").count(), 5);
  await page.evaluate(() => window.__presetTest.change("preset-alice", 1));
  await page.locator("#ps-list [data-load='4']").click();
  assert.deepEqual(await page.evaluate(() => window.__presetTest.state("preset-alice")), expected);
  await page.screenshot({ path: fileURLToPath(new URL("saved-and-reloaded.png", results)), animations: "disabled" });
  report.persistedAcrossReload = true;
  await page.setViewportSize({ width: 375, height: 667 });
  await page.locator("#ps-list [data-load='3']").click();
  assert.equal((await page.evaluate(() => window.__presetTest.state("preset-alice"))).s[0], 14);
  await page.locator("#ps-list [data-load='4']").click();
  assert.deepEqual(await page.evaluate(() => window.__presetTest.state("preset-alice")), expected);
  await page.screenshot({ path: fileURLToPath(new URL("mobile-fifth-slot.png", results)), animations: "disabled" });
  report.mobileLoad = true;
  await close();

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => window.__presetTest.make("preset-bob", 1));
  await open("preset-bob");
  assert.equal(await page.locator("#ps-list [data-load]").count(), 0, "another character starts with empty slots");
  await page.locator("#ps-list [data-save='0']").click();
  await page.locator("#ps-list [data-load='0']:not([disabled])").waitFor();
  await close();
  await open("preset-alice");
  const beforeClear = await page.evaluate(() => window.__presetTest.state("preset-alice"));
  await page.locator("#ps-list [data-clear='0']").click();
  await confirm();
  await page.waitForFunction(() => !document.querySelector("#ps-list [data-load='0']"));
  assert.equal(await page.locator("#ps-list [data-load]").count(), 4);
  assert.deepEqual(await page.evaluate(() => window.__presetTest.state("preset-alice")), beforeClear, "clearing a slot leaves the equipped build alone");
  await close();
  await page.evaluate(() => window.__presetTest.remove("preset-alice"));
  assert.deepEqual(await page.evaluate(() => window.__presetTest.list("preset-alice")), []);
  assert.equal((await page.evaluate(() => window.__presetTest.list("preset-bob"))).length, 1);
  report.characterIsolationClearAndDeletion = true;

  const knight = (...args) => page.evaluate(args => window.__presetTest.knight(...args), args);
  const build = () => page.evaluate(() => window.__presetTest.build());
  const save = async slot => {
    await page.locator(`#ps-list [data-save='${slot}']`).click();
    await page.locator(`#ps-list [data-load='${slot}']:enabled`).waitFor();
  };
  const load = async slot => {
    await page.locator(`#ps-list [data-load='${slot}']`).click();
    return build();
  };
  await page.evaluate(() => window.__presetTest.seals(3));
  const rider = await knight([0], ["magnum", "bash", "endure"]);
  assert.ok(rider.learned.includes("brandish_spear"));
  await open("preset-knight");
  await save(0);
  const spear = await knight([1], []);
  await save(1);
  assert.match(await page.locator("#ps-list .ps-row").nth(1).innerText(), /未封印技能/);
  assert.deepEqual(await load(0), rider, "restore the saved branch, skills and seal order for free");
  assert.deepEqual(await load(1), spear, "an explicitly empty list clears seals");
  await close();

  const dual = await knight([1,0], ["provoke", "bash"], true);
  assert.equal(dual.advanced.length, 2);
  await open("preset-knight");
  await save(2);
  await knight([0,2], ["sword_dance"], true);
  await close();
  await page.reload({waitUntil:"domcontentloaded"});
  await ready();
  await page.setViewportSize({width:375,height:667});
  await open("preset-knight");
  const summary = await page.locator("#ps-list .ps-row").nth(2).innerText();
  assert.match(summary, /長矛.*騎兵/);
  assert.match(summary, /挑釁.*狂擊/);
  assert.ok(await page.locator("#ps-list").evaluate(list => list.scrollWidth <= list.clientWidth));
  assert.deepEqual(await load(2), dual, "switch both branches in saved order and restore mastery unlocks");
  await close();
  await page.setViewportSize({width:1280,height:900});
  const run = await page.evaluate(() => window.__presetTest.expedition());
  assert.deepEqual(run.seals, dual.seals);
  for (const id of [...dual.advanced, "pierce", "brandish_spear"]) assert.ok(run.cards.includes(id), id);
  for (const id of [...dual.seals, "auto_counter"]) assert.ok(!run.cards.includes(id), id);
  await open("preset-knight");
  assert.deepEqual(await load(0), rider, "a single-branch build releases a stale second branch");
  assert.deepEqual(await load(2), dual);
  const unspent = await knight([2], ["bash"], true, false);
  await save(3);
  await load(2);
  assert.deepEqual(await load(3), unspent, "remember a chosen specialization even before spending points");
  await close();

  await page.evaluate(() => window.__presetTest.legacy(4));
  await knight([0,1], ["provoke"], true);
  await open("preset-knight");
  assert.match(await page.locator("#ps-list .ps-row").nth(4).innerText(), /保留目前的技能封印/);
  assert.deepEqual(await load(4), {...unspent, seals:["provoke"]}, "old presets leave current seals alone");
  await page.evaluate(() => window.__presetTest.seals(1));
  assert.deepEqual(await load(0), {...rider, capacity:1, seals:["magnum"]}, "respect unlocked slots");
  assert.match(await page.locator("#ps-note").innerText(), /部分技能封印無法套用/);
  const regular = await knight([2], ["endure"]);
  assert.deepEqual(await load(2), regular, "a regular knight cannot gain a second specialization");
  assert.match(await page.locator("#ps-note").innerText(), /無法使用預設的專精/);
  await close();
  await page.evaluate(() => window.__presetTest.legacy(4,true));
  const current = await knight([0], ["bash"]);
  await open("preset-knight");
  assert.deepEqual(await load(4), current, "old job presets cannot change the new job's build or seals");
  await close();
  report.specializationsAndSeals = true;
  assert.deepEqual(await page.evaluate(() => window.__presetTest.oldKatars("assassin")), {
    saves: [["katar", undefined, true], ["dagger", undefined, true], ["dagger", "shield", true]],
    presets: [["katar", undefined, 1], ["dagger", undefined, 1], ["dagger", "shield", 0]],
  }, "the main weapon stays, the other piece goes back to the bag");
  for (const job of ["thief", "rogue"]) assert.deepEqual(await page.evaluate(job => window.__presetTest.oldKatars(job), job), {
    saves: [[1201, "shield", true], ["dagger", undefined, true], ["dagger", "shield", true]],
    presets: [[1201, "shield", 1], ["dagger", undefined, 1], ["dagger", "shield", 0]],
  }, `${job}: a katar goes back to the bag and is never replaced by bare hands`);
  report.oldKatarSavesAndPresets = true;

  await open("preset-bob");
  // A full browser storage disk must show failure, never a false success.
  await page.evaluate(() => {
    window.__originalStorageSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.endsWith("presets.v1")) throw new DOMException("Storage full", "QuotaExceededError");
      return window.__originalStorageSet.call(this, key, value);
    };
  });
  await page.locator("#ps-list [data-save='1']").click();
  await page.locator("#ps-note .error").waitFor();
  assert.equal(await page.locator("#ps-list [data-load='1']").count(), 0);
  assert.equal((await page.evaluate(() => window.__presetTest.list("preset-bob"))).length, 1);
  await page.evaluate(() => { Storage.prototype.setItem = window.__originalStorageSet; });
  await close();
  await page.evaluate(() => window.__presetTest.reset());
  assert.equal(await page.evaluate(() => localStorage.getItem("ro-survivors.presets.v1")), null);
  await page.evaluate(() => {
    window.__presetTest.make("preset-online", 0);
    localStorage.setItem("ro-survivors.presets.v1", "{broken");
    window.__presetTest.open("preset-online");
  });
  await page.locator("#ps-note").getByText(/無法讀取此瀏覽器/).waitFor();
  assert.equal(await page.locator("#ps-list [data-save]:disabled").count(), 5);
  await close();
  report.storageFailureAndFullReset = true;
  assert.deepEqual(report.presetRequests, [], "standalone presets must not call a server");
  // The account server still has three slots and requires a session.
  await page.evaluate(() => {
    const test = window.__presetTest;
    test.serverMode();
    test.open("preset-online");
  });
  await page.locator("#ps-note").getByText(/需要帳號/).waitFor();
  assert.equal(await page.locator("#ps-list [data-save]:disabled").count(), 3);
  assert.equal(await page.locator("#ps-list [data-save]").count(), 3);
  assert.deepEqual(await page.evaluate(() => window.__presetTest.serverRequests()), [
    ["GET", "presets?char=hero%20one", undefined],
    ["POST", "presets/save", {char: "hero one", slot: 1, data: null}],
    ["POST", "presets/rename", {char: "hero one", slot: 1, name: "Boss"}],
    ["POST", "presets/forget", {char: "hero one"}],
  ]);
  assert.equal(await page.evaluate(() => localStorage.getItem("ro-survivors.presets.v1")), "{broken");
  report.serverModeUnchanged = true;
  assert.deepEqual(report.errors, []);
  console.log("Standalone preset browser checks passed:", JSON.stringify(report));
} catch (error) {
  if (page) await page.screenshot({ path: fileURLToPath(new URL("failure.png", results)), animations: "disabled" }).catch(() => {});
  throw error;
} finally {
  await writeFile(new URL("report.json", results), JSON.stringify(report, null, 2));
  await browser?.close();
  server.kill();
}
