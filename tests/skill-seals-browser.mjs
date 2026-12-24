import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = new URL("../", import.meta.url);
const output = fileURLToPath(new URL("test-results/skill-seals/", repo));
await mkdir(output, { recursive: true });
const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", repo), "utf8");
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(repo) });

// Only the isolated test page can seed progression or inspect the native draft.
const hook = `
window.sealTest = {
  create() {
    for (const [slot,job] of ["mage","swordsman"].entries()) {
      io({...OI(job),job,id:"seal-"+slot,slot,name:slot?"劍士":"魔法師",
        look:{gender:"f",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now()});
    }
    const swordsman = st("seal-1");
    swordsman.inventory.push({...Lh(2104,ig(2104,1)),uid:"test-shield"});
    swordsman.equipped.shield="test-shield";
    io(swordsman);
  },
  unequip() { const hero=st("seal-1");delete hero.equipped.shield;io(hero); },
  earn() { ad({...wa(),stages:Object.keys(pt)}); },
  show(slot=0) {
    Gt.hide();ve("splash");
    pc="seal-"+slot;RG(()=>{});
  },
  balance() { return kb(wa()); },
  saved(slot=0) { return st("seal-"+slot).sealedSkills ?? []; },
  prepareTalents() {
    cl();
    const mage = st("seal-0");
    mage.jobLevel=50;
    mage.talents={"mage.0.firebolt_dmg":5,"mage.0.firewall_dmg":5,"mage.0.inner_heat":5,
      "mage.0.fire_infusion":1,"mage.0.firewall_cd":1,"mage.0.fire_conduit":1,
      "mage.0.sight_count":3,"mage.0.orbit_flames":1};
    io(mage);
    const archer={...OI("archer"),job:"archer",id:"seal-2",slot:2,name:"弓箭手",jobLevel:50,
      look:{gender:"f",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now()};
    for (const node of Object.values(It).filter(n=>n.job==="archer" && n.branch===0 && n.row<=6))
      archer.talents[node.id]=node.maxRank;
    io(archer);
  },
  async talentRun(slot, resume=false) {
    cl();
    const hero=st("seal-"+slot), original=yg(hero);
    await Zi(hero,resume?this.snapshot:undefined,An,"prontera");
    await W.world3d.whenReady();Es.ticker.stop();
    if (!resume) this.snapshot=W.snapshot();
    return {starts:original.starts.map(entry=>entry.skill),slots:W.slots,weapons:W.weapons.map(w=>w.id),
      seals:W.sealedSkills, cards:[...W.freshChoices(),...W.upgradeChoices()].map(card=>card.id),
      conduit:W.conduitOthers("firebolt"),fireWallCd:W.loadout.mods.fire_wall?.cd};
  },
  critProc() {
    const target=W.spawnEnemy("poring",1,false,{x:W.player.x+70,y:W.player.y});
    target.hp=target.maxHp=1000000;
    target.def={...target.def,speed:0,damage:0};
    W.rebuildGrid();
    for(const weapon of W.weapons)weapon.timer=Infinity;
    W.stats.critChance=1;
    for(let volley=1;volley<=100 && !target.strafeVolley;volley++)
      W.damageEnemy(target,1,{src:W.basicAttack,volley});
    for(let i=0;i<12;i++)W.step(.05);
    return {fired:W.dmgLog.has("double_strafe"),level:W.skillLevel("double_strafe"),slots:W.slots,
      offered:W.rollChoices().some(card=>card.id==="double_strafe")};
  },
  closeRun() { cl(); },
  async start() {
    await Zi(st("seal-0"),undefined,An,"prontera");
    await W.world3d.whenReady();Es.ticker.stop();
    const game=W;
    const base=eligibleSkillCards(game.classDef.id,game.loadout);
    const fresh=()=>game.freshChoices().map(card=>card.id);
    const blocked=game.sealedSkills;
    const before=fresh(), hands=[];
    game.perksLeft.reroll=50;game.perksLeft.banish=1;
    for(let n=0;n<50;n++){
      const cards=game.rollChoices();
      hands.push(cards,game.rerollDeck(cards));
    }
    const replacement=game.banishCard(hands[0][0],hands[0]);
    const snapshot=game.snapshot();
    game.sealedSkills=[];game.restore(snapshot);
    const restored=[...game.sealedSkills], resumed=fresh();
    game.addWeapon(blocked[0]);
    const upgrades=game.upgradeChoices().map(card=>card.id);
    delete snapshot.perks.sealedSkills;
    game.restore(snapshot);
    return {base,starter:game.classDef.start,before,blocked,hands:hands.flat().map(card=>card.id),
      replacement:replacement?.id,restored,resumed,upgrades,legacy:fresh()};
  }
};`;

let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Local server failed to start")), 10000);
    server.stdout.on("data", chunk => {
      const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  browser = await chromium.launch({ headless:true, args:["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ locale:"zh-TW", serviceWorkers:"block", viewport:{width:1280,height:850} });
  const errors = [];
  let loadedSeals = false;
  page.on("request", request => {
    if (request.url().endsWith("/standalone-skill-seals.js")) loadedSeals = true;
  });
  page.on("pageerror", error => { errors.push(error.message); console.error(error); });
  await page.route("https://**", route => route.abort());
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType:"text/javascript", body:main+hook }));
  await page.goto(url, { waitUntil:"domcontentloaded" });
  const ready = async () => {
    await page.waitForFunction(() => window.sealTest && !document.querySelector("#sp-play").disabled, null, { timeout:90000 });
    await page.mouse.click(2,2);
    await page.waitForSelector('link[href="./standalone-skill-seals.css"]', {state:"attached"});
  };
  await ready();
  assert.equal(loadedSeals,false,"the seal panel should not load on the title screen");
  page.setDefaultTimeout(6000);
  const show = async (slot=0) => {
    await page.evaluate(slot => sealTest.show(slot), slot);
    await page.click('[data-chr="seals"]');
    await page.waitForSelector("#chr-seals .seal-grid");
  };
  const balance = () => page.evaluate(() => sealTest.balance());
  const saved = () => page.evaluate(() => sealTest.saved());
  const unlock = page.locator("[data-unlock-seal]");
  const tiles = page.locator("[data-seal]");
  const panel = page.locator("#chronicle .ro-window");
  await page.evaluate(() => sealTest.create());
  await show();
  assert.equal(await balance(), 0);
  assert.ok(await unlock.isDisabled());
  assert.equal(await page.locator("[data-seal]:enabled").count(),0);
  await page.click("#chr-close");
  await page.evaluate(() => sealTest.earn());
  await show();
  const initial = await balance();
  const prices = [10,20,30];
  const locked = page.locator("#chr-seals .seal-slot.locked");
  assert.deepEqual(await locked.allTextContents(),prices.map(price => price+" 點"));
  await panel.screenshot({path:output+"/prices.png"});
  await unlock.click();
  await page.click("#chr-seals [data-cancel]");
  assert.equal(await balance(),initial);
  for (const [index, spent] of [10,30,60].entries()) {
    assert.equal(await unlock.innerText(),"解鎖封印欄 · "+prices[index]+" 點");
    await unlock.click();
    assert.ok((await page.locator("#chr-seals .seal-confirm").textContent()).includes("花費 "+prices[index]+" 點"));
    await page.click("#chr-seals [data-confirm]");
    assert.equal(await balance(),initial-spent);
    assert.equal(await page.locator("#chr-points b").textContent(),String(initial-spent));
    await tiles.nth(index).click();
    assert.equal(await page.locator("[data-seal]:enabled").count(),index+1);
    if (!index) await panel.screenshot({path:output+"/first.png"});
  }
  assert.equal(await unlock.count(),0);
  assert.ok(await tiles.nth(3).isDisabled());
  assert.equal((await saved()).length,3);
  await panel.screenshot({path:output+"/full.png"});
  for (const [width,height] of [[390,844],[844,390]]) {
    await page.setViewportSize({width,height});
    await panel.screenshot({path:output+"/"+width+".png"});
    assert.ok(await panel.evaluate(p => [...p.querySelectorAll(".ro-body,.seal-grid,.seal-slots")]
      .every(node => node.scrollWidth<=node.clientWidth+1)));
  }
  await page.locator("[data-release]").last().click();
  await tiles.nth(3).click();
  const chosen = await saved();
  assert.equal(chosen.length,3);
  assert.equal(await balance(),initial-60);
  await page.click("#chr-close");
  await show(1);
  assert.equal(await unlock.count(),0);
  assert.equal(await page.locator("[data-release]").count(),0);
  await page.click('[data-seal="shield_bash"]');
  await page.click("#chr-close");
  await page.evaluate(() => sealTest.unequip());
  await show(1);
  assert.equal(await page.locator('[data-seal="shield_bash"]').count(),0);
  const shield = page.locator('[data-release="shield_bash"]');
  assert.match(await shield.textContent(),/目前不在卡池/);
  await shield.click();
  assert.deepEqual(await page.evaluate(() => sealTest.saved(1)),[]);
  assert.deepEqual(await saved(),chosen);
  await page.evaluate(async () => (await import("./save-storage.js")).progressStorage.flush());
  await page.reload({waitUntil:"domcontentloaded"});
  await ready();
  assert.deepEqual(await saved(),chosen);
  assert.equal(await balance(),initial-60);
  const run = await page.evaluate(() => sealTest.start());
  assert.ok(chosen.includes(run.starter));
  assert.deepEqual(run.before,run.base.filter(id=>!chosen.includes(id)));
  assert.deepEqual(run.blocked,chosen);
  assert.deepEqual(run.restored,chosen);
  assert.ok(run.upgrades.includes(chosen[0]), "a previously acquired skill can still be upgraded");
  assert.ok(run.replacement);
  assert.equal(run.hands.length,300);
  for (const id of chosen) {
    assert.ok(!run.hands.includes(id) && run.replacement!==id && !run.resumed.includes(id));
    assert.ok(run.legacy.includes(id));
  }

  // Fire Bolt was sealed before learning its talent. Seal Fire Wall afterwards.
  await page.evaluate(() => sealTest.prepareTalents());
  await page.setViewportSize({width:390,height:844});
  await show();
  const firebolt = page.locator('[data-seal="firebolt"]');
  assert.equal(await firebolt.getAttribute("aria-pressed"),"true");
  assert.match(await firebolt.textContent(),/天賦自帶/);
  await page.click('[data-release="coldbolt"]');
  await page.click('[data-seal="fire_wall"]');
  await panel.screenshot({path:output+"/talents.png"});
  await page.click("#chr-close");
  const mage = await page.evaluate(() => sealTest.talentRun(0));
  assert.deepEqual(mage.starts.sort(),["fire_wall","firebolt","sight"]);
  assert.deepEqual(mage.slots,["sight"]);
  assert.deepEqual(mage.conduit.sort(),["coldbolt","lightning"]);
  assert.ok(mage.fireWallCd>0);
  for (const id of mage.seals) assert.ok(!mage.weapons.includes(id) && !mage.cards.includes(id));
  await page.evaluate(() => sealTest.closeRun());
  await show();
  await firebolt.click();
  await page.click("#chr-close");
  const resumed = await page.evaluate(() => sealTest.talentRun(0,true));
  assert.deepEqual(resumed.slots,mage.slots);
  assert.deepEqual(resumed.seals,mage.seals);
  const next = await page.evaluate(() => sealTest.talentRun(0));
  assert.deepEqual(next.slots.sort(),["firebolt","sight"]);
  assert.ok(!next.cards.includes("fire_wall"));
  await page.evaluate(() => sealTest.closeRun());
  await show(2);
  await page.click('[data-seal="double_strafe"]');
  await page.click("#chr-close");
  const archer = await page.evaluate(() => sealTest.talentRun(2));
  assert.ok(archer.starts.includes("double_strafe"));
  assert.ok(!archer.weapons.includes("double_strafe") && !archer.cards.includes("double_strafe"));
  const proc = await page.evaluate(() => sealTest.critProc());
  assert.deepEqual(proc,{fired:true,level:0,slots:archer.slots,offered:false});
  assert.deepEqual(errors,[]);
  console.log("Verified purchases, three slots, swaps, mobile UI, rolls, resume, talent grants and passive triggers.");
} finally {
  await browser?.close();
  server.kill();
}
