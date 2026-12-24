// Exercise the shipped job, shop, promotion and combat code in an isolated save.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = new URL("../", import.meta.url);
const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", root), "utf8");
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], {cwd:fileURLToPath(root)});
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Game server timeout")), 15000);
    server.stdout.on("data", data => {
      const match = String(data).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  browser = await chromium.launch({...(existsSync(chrome) ? {executablePath:chrome} : {}), args:["--enable-unsafe-swiftshader"]});
  const page = await browser.newPage({ locale:"zh-TW", serviceWorkers:"block" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({
    contentType:"text/javascript", body:main + "\nwindow.testKnuckles = " + testKnuckles.toString()
  }));
  await page.goto(url, {waitUntil:"domcontentloaded"});
  await page.waitForFunction(() => window.testKnuckles && !document.querySelector("#sp-play").disabled, null, {timeout:120000});
  const measurements = await page.evaluate(() => window.testKnuckles());
  assert.deepEqual(errors, []);
  console.table(measurements);
} finally {
  server.kill();
  await browser?.close();
}

async function testKnuckles() {
  Es.ticker.stop();
  Gt.hide();
  function check(condition, message) { if (!condition) throw Error(message); }
  const create = (id, slot, gender) => {
    io({...OI("taekwon"), id, name:id, slot, job:"taekwon", look:{gender,hair:1,hairColor:0,cloth:0},
      record:II(), createdAt:Date.now(), level:60, jobLevel:50});
    return st(id);
  };
  const shared = [1803,1805,1809,1812,1813];
  const allowed = (job, id) => Ao({job}, Ae[id]);
  for (const id of [1801,1806,...shared]) {
    for (const job of ["taekwon","star_gladiator"]) {
      check(allowed(job,id), job + " cannot equip " + id);
      for (const gender of ["m","f"]) {
        const parts = await Ta(job, {gender,hair:1,hairColor:0,cloth:0}, {weapon:id});
        check(parts.body && parts.weaponType === "너클", "Missing kick animation or type for " + job);
      }
    }
    check(allowed("monk",id) === shared.includes(id), "Monk equipment changed");
    check(!allowed("soul_linker",id) && !allowed("swordsman",id), "Unintended knuckle job");
  }
  check(allowed("soul_linker",1601) && allowed("soul_linker",1607), "Soul Linker rods unavailable");
  const hero = create("kicker",0,"m");
  const kick = "tornado_kick", quickSpin = It["taekwon.0.tornado_cd"];
  const firstRow = {"taekwon.0.tornado_dmg":5};
  check(!yg(hero).starts.length, "Taekwon should start without a kick by default");
  check(Object.values(It).filter(t=>t.start?.skill===kick).length===1, "Unexpected separate starting kick talent");
  check(quickSpin.maxRank===3 && !ob(quickSpin,hero.job,50,{"taekwon.0.tornado_dmg":4},Mv(hero)) &&
    ob(quickSpin,hero.job,50,firstRow,Mv(hero)), "Quick Spin should still require five points in the first row");
  check(quickSpin.name==="快速迴旋" && quickSpin.desc(1).includes("開局即擁有迴旋踢"), "Missing starting kick tooltip: " + quickSpin.desc(1));
  const starter = hero.inventory.find(item => item.uid === hero.equipped.weapon);
  check(starter?.itemId === 1801 && starter.owner === hero.id && Ae[1801].starter && k_.includes(1801), "Starter / buyback");
  check(Y5(hero,"armor")?.id === 2301, "Starter armor missing");
  const [reward] = NI(hero,"sunken_story");
  check(reward?.id === 1806 && reward.tier === 1 && !NI(hero,"sunken_story").length, "Story reward must be given once");
  io(hero);
  const shop = createStandaloneCollectionStore(collectionAdapters);
  Yo({...Pt(),kafra:100000});
  const offered = id => shop.catalog(id).gear.map(item => item.id);
  const before = offered(hero.id);
  check(shared.every(id=>before.includes(id)) && !before.includes(1801) && !before.includes(1806), "Shop selection");
  const purchase = shop.buyGear(hero.id,1809).item;
  const fighter = st(hero.id);
  fighter.talents = {"taekwon.0.mild_wind":5,[quickSpin.id]:1};
  check(X5(fighter,purchase.uid) && Aw(fighter,"star_gladiator"), "Equip and promote");
  check(st(hero.id).equipped.weapon === purchase.uid && shared.every(id=>offered(hero.id).includes(id)), "Star Gladiator lost gear");
  const caster = create("caster",1,"f");
  const story = {...Lh(1806,ig(1806,4)),tier:1,quality:4,affixes:[],refine:2};
  story.cards[0] = 4003;
  caster.inventory.push(story);
  check(X5(caster,story.uid) && Aw(caster,"soul_linker"), "Story gear and promotion");
  const promoted = st(caster.id);
  check(Y5(promoted,"weapon")?.id === 1601 && !X5(promoted,story.uid), "Soul Linker should use a rod");
  check(!offered(caster.id).some(id=>shared.includes(id)), "Soul Linker shop shows knuckles");
  const kept = promoted.inventory.find(item=>item.uid===story.uid);
  check(kept?.refine === 2 && kept.cards[0] === 4003, "Promotion lost equipment or cards");
  // Load an old Soul Linker save with the story knuckle still equipped.
  const saved = Tn();
  saved.find(entry => entry.id === caster.id).equipped.weapon = story.uid;
  sd(saved);
  check(st(caster.id).equipped.weapon === promoted.equipped.weapon, "Legacy save must reuse the rod");
  check(st(caster.id).inventory.filter(item=>item.itemId===1601 && item.owner===caster.id).length === 1, "Duplicate rod");
  check(qi.geffen_ghoul.some(item=>item.id===1809) && qi.doppelganger.some(item=>item.id===1813), "Geffen drops");

  // Same character, level, stats, skill ranks and target conditions for every sample.
  // Use the actual pre-variance skill damage, not a single random critical hit.
  const c = st(hero.id);
  c.stats.str = 40;
  await Zi(c, undefined, {...An,bank:1}, "prontera");
  await W.world3d.whenReady();
  check(W.basicAttack === "atk_knuckle", "Wrong basic attack");
  check(c.talents[quickSpin.id]===1 && W.slots.join()===kick, "Promotion lost the invested kick talent");
  const target = W.spawnEnemy("poring",1,false,{x:W.player.x+35,y:W.player.y});
  W.rebuildGrid();
  let impact;
  W.damageEnemy = (enemy, damage) => {
    if (enemy === target) impact = damage * W.damageMultiplier();
  };
  const samples = [];
  for (const [id,tier] of [[0,0],[1801,0],[1806,1],[1809,2],[1813,3],[1813,4]]) {
    delete c.equipped.weapon;
    const quality = tier ? reward.quality : 0;
    if (id) {
      const item = {...Lh(id,ig(id,quality)),tier,quality,affixes:[]};
      c.inventory.push(item);
      c.equipped.weapon = item.uid;
    }
    W.loadout = yg(c);
    W.recomputeStats();
    const row = {id,tier,quality,atk:W.stats.atk};
    for (const key of ["tornado_kick","heel_drop","roundhouse","counter_kick"]) {
      const skill = we[key].create();
      const scale = 1 + skill.mod(W).dmg;
      check(Math.abs(scale / skill.power(W) / skill.dmgScale - 6) < 1e-6, "Unexpected kick multiplier " + key);
      row[key] = Math.round(skill.cfg.dmg(skill.level) * scale * W.damageMultiplier() * 100) / 100;
      check(row[key] > 0, "Invalid kick damage " + key);
      if (key === "tornado_kick") {
        impact = undefined;
        const before = W.scheduled.length;
        check(skill.fire(W), "Tornado Kick missed the target");
        for (const event of W.scheduled.splice(before)) event.fn();
        check(Math.abs(impact - row[key]) < .01, "Tornado Kick impact diverged from preview");
      }
    }
    samples.push(row);
  }
  check(samples[0].tornado_kick === samples[1].tornado_kick, "Starter must follow zero-stat starter rules");
  for (const key of ["tornado_kick","heel_drop","roundhouse","counter_kick"]) {
    check(samples[5][key] > samples[4][key], "T4 should improve the same T3 knuckle for " + key);
  }
  cl();

  // Test both promotions in the same 2.5x HP Knights' Hall opening.
  const star = st(hero.id), linker = st(caster.id);
  const spell = "estin", node = It["soul_linker.0.s2"];
  const enter = async (character,save) => {
    await Zi(character,save,{...An,hp:2.5,bank:1},KNIGHTS_ID);
    await W.world3d.whenReady();
    Es.ticker.stop();
  };
  const checkOpening = basic => {
    check(W.basicAttack === basic && W.level === 1 && W.slots.join() === kick, "Expected only the starting kick with " + basic);
    check(W.skillLevel(kick) === 1 && !W.freshChoices().some(card=>card.id===kick), "Duplicate new kick card");
    // Follow the first dropped EXP gem.
    sw(555);
    for (let i=0; i<10/Is.STEP && W.level===1 && !W.player.dead; i++) {
      W.step(Is.STEP);
      const gem = W.pickups.find(pickup=>!pickup.dead && pickup.kind.startsWith("gem_"));
      if (gem && !W.movePath) W.moveTo(gem.x,gem.y);
    }
    check(W.dmgLog.has(kick) && W.kills && W.level>1 && !W.player.dead, "Kick did not help reach the first level-up with " + basic);
  };
  ad({...wa(),perks:{...wa().perks,skill_seal:1}});
  for (const [character,weapon,stat,basic] of [[star,1813,"str","atk_knuckle"],[linker,1613,"int","atk_rod"]]) {
    character.level = 72;
    character.jobLevel = 50;
    character.stats[stat] = 85;
    character.stats.dex = 25;
    for (const id of [weapon,2235,2353,2507,2418,2678,2614,2296,2297]) {
      const item = {...Lh(id,ig(id,3)),tier:4,quality:3,affixes:[],refine:8};
      character.inventory.push(item);
      check(X5(character,item.uid), "Cannot equip T4 item " + id);
    }
    check(hl(character) >= We.find(stage=>stage.id===KNIGHTS_ID).gsMin, "Below the Knights' Hall gear requirement for " + character.job);
    character.talents = {...firstRow};
    await enter(character);
    check(!W.slots.length && !W.skillLevel(kick) && W.rollChoices().some(card=>card.id===kick && card.isNew),
      "Without Quick Spin the kick should still be offered on the first draft");
    cl();
    for (const rank of [1,2,3]) {
      const loadout = yg({...character,talents:{...firstRow,[quickSpin.id]:rank}});
      check(loadout.starts.length===1 && loadout.starts[0].skill===kick && loadout.starts[0].level===1,
        "Quick Spin should grant one Lv.1 kick at rank " + rank);
      check(Math.abs(loadout.mods[kick].cd - .05*rank)<1e-8, "Quick Spin lost its cooldown reduction");
    }
    for (const spec of [undefined,0,1,2]) {
      character.spec = spec;
      character.talents = {...firstRow};
      if (spec != null) character.talents[`${character.job}.${spec}.s1`] = 1;
      check(!yg(character).starts.length, "Specializing alone granted a kick");
      const tree = new DOMParser().parseFromString(FA(character,0,false,"taekwon"),"text/html");
      check(tree.querySelector(`[data-t="${quickSpin.id}"].can`), "Cannot select Quick Spin from the shared Taekwon tree");
      character.talents[quickSpin.id] = spec == null ? 1 : spec+1;
      const tower = nativeTowerSkills(character,[kick]);
      check(tower.fixed.join()===kick && !tower.chosen.length, "Tower should count the talent kick once");
      await enter(character);
      check(!W.freshChoices().some(card=>card.id===spell), "Unlearned Estin entered the deck");
      checkOpening(basic);
      const upgrade = W.upgradeChoices().find(card=>card.id===kick);
      check(upgrade && !upgrade.isNew, "Missing kick upgrade");
      W.choose(upgrade);
      check(W.skillLevel(kick)===2 && W.slots.join()===kick, "Upgrading the kick should keep its slot");
      cl();
    }
    character.sealedSkills = [kick];
    await enter(character);
    check(!W.slots.length && !W.skillLevel(kick) && !W.freshChoices().some(card=>card.id===kick), "Sealed kick granted");
    cl();
    character.sealedSkills = [];
  }

  // Learning Estin adds a card and never grants either skill on its own.
  linker.spec = 0;
  linker.talents = {"soul_linker.0.p0":5,"soul_linker.0.p1":5,"soul_linker.0.p2":5};
  check(!yg(linker).starts.length, "Specializing alone granted a spell");
  check(ob(node,linker.job,linker.jobLevel,linker.talents,Mv(linker)), "Estin should unlock at 15 points");
  linker.talents[node.id] = 1;
  check(node.learn === spell && !node.start && !node.desc(1).includes("開局即擁有"), "Estin should only unlock a card");
  const tower = nativeTowerSkills(linker,[spell]);
  check(!tower.fixed.length && tower.chosen.join() === spell, "Estin should be optional in the Tower");
  await enter(linker);
  check(!W.slots.length && W.freshChoices().some(card=>card.id===spell), "Learning Estin forced a starting skill");
  cl();
  linker.talents = {...linker.talents,...firstRow,[quickSpin.id]:1};
  await enter(linker);
  checkOpening("atk_rod");
  const estin = W.freshChoices().find(card=>card.id===spell);
  check(estin?.isNew && !W.skillLevel(spell), "Missing new Estin card after learning the talent");
  W.choose(estin);
  check(W.skillLevel(spell)===1 && W.slots.join()===[kick,spell].join(), "Drafted Estin should use a second slot");
  const learned = W.snapshot();
  cl();
  linker.sealedSkills = [spell];
  await enter(linker);
  check(W.slots.join()===kick && !W.freshChoices().some(card=>card.id===spell), "Sealing Estin affected the kick or draft");
  cl();
  await enter(linker,learned);
  check(W.slots.join()===[kick,spell].join() && W.weapons.filter(w=>w.id===kick).length===1, "Resume lost or duplicated a skill");
  cl();
  // An older expedition could have just Estin. Do not retrofit a kick on resume.
  const legacy = {...learned,slots:[spell],weapons:learned.weapons.filter(w=>w.id!==kick)};
  await enter(linker,legacy);
  check(W.slots.join()===spell && !W.skillLevel(kick) && W.skillLevel(spell)===1, "Legacy Estin loadout changed");
  cl();
  return samples;
}
