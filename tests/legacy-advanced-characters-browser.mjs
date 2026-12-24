import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

// Run against the selected game with isolated browser storage.
const site = process.env.RO_GAME_URL ?? "https://irons163.github.io/ro-survivors-github-page/";
const root = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);
const results = new URL("../test-results/legacy-advanced-characters/", import.meta.url);
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const expected = await readFile(new URL("build/main-B5fPZH1M.js", root));
const browser = await chromium.launch({ headless: true, args: ["--enable-unsafe-swiftshader"] });
const report = { site, errors: [] };
try {
  const page = await browser.newPage({ locale: "zh-TW", serviceWorkers: "block",
    viewport: { width: 1280, height: 900 } });
  page.on("pageerror", error => report.errors.push(error.message));
  // Only append a test API to the exact published bundle.
  await page.route("**/build/main-B5fPZH1M.js", async route => {
    const response = await route.fetch();
    const body = await response.body();
    assert.equal(sha(body), sha(expected), "Published game must match the checked version");
    report.sourceSha256 = sha(body);
    await route.fulfill({ response, contentType: "text/javascript", body: body.toString() + `
      function startingStats(hero) {
        const stats = Ia(Oc(hero));
        yg(hero).applyStats(stats);
        Q0(stats);
        return stats;
      }
      function expectedAdvancedHp(hero) {
        const stats = startingStats(hero);
        const vit = 1 + .02 * stats.vit;
        const base = Math.floor(stats.baseMaxHp * vit * 1.25);
        return Math.round((base + (stats.maxHp - stats.baseMaxHp) * vit) * (1 + stats.maxHpPct));
      }
      window.legacyAdvancedTest = {
        seed() {
          const characters = [], inventory = [];
          const spriteJobs = ["knight","crusader","wizard","sage","hunter","bard","priest","monk",
            "assassin","rogue","blacksmith","alchemist","knight_peco","crusader_peco"];
          for (const spriteJob of spriteJobs) {
            for (const gender of ["m","f"]) {
              const mounted = spriteJob.endsWith("_peco"), job = spriteJob.replace("_peco","");
              const id = "legacy-advanced-" + characters.length;
              const specs = mounted ? [0,1] : [1,2];
              const character = {
                ...OI(job,true),id,slot:characters.length,name:"舊進階角色" + characters.length,
                job,promotion:job,advancedJob:glastAdvancement({job,look:{gender}}).id,
                glastRescued:true,level:99,exp:17,jobLevel:70,jobExp:0,
                createdAt:1700000000000+characters.length,record:II(),
                spec:specs[0],secondarySpec:specs[1],
                look:{gender,hair:1,hairColor:0,cloth:2},
                stats:{str:32,agi:24,vit:20,int:30,dex:18,luk:8},
                standalonePromotion:{version:1,baseJob:_e(job).base,baseJobLevel:50,baseJobExp:0},
                stagesCleared:["prt_castle","glast_heim"],mvpsDefeated:["dark_lord"],
              };
              const wanted = Object.values(It).filter(talent => ao(job).includes(talent.job) &&
                !talent.advanced && talent.row===0 && (talent.job!==job || specs.includes(talent.branch)))
                .map(talent=>[talent.id,1]);
              if (mounted) wanted.push([DL(job),1]);
              character.talents = PE(wanted,job,70,specs);
              const legacyPrimary={lord_knight:"spiral",paladin:"martyr",high_wizard:"gravity",
                professor:"fog",sniper:"sharpshot",clown:"marionette",gypsy:"tarot",
                high_priest:"assumptio",champion:"glacier_fist",assassin_cross:"soul_rend",
                stalker:"full_strip",whitesmith:"shatter",creator:"acid_bomb"};
              // These stable IDs existed when advanced talents lived outside the three specializations.
              character.talents["advanced_"+legacyPrimary[character.advancedJob]+".mastery"]=2;
              if (mounted && !(character.talents[DL(job)]>0)) throw Error("Invalid riding fixture");
              for (const item of character.inventory) item.owner=id;
              inventory.push(...character.inventory);
              delete character.inventory;
              delete character.cards;
              characters.push(character);
            }
          }
          // The serialized records contain only fields that existed before
          // the original outfits, Job 80 and automatic combat bonuses shipped.
          jw(xa(Ir),{inventory,cards:{[dg.poring]:3},kafra:321,materials:{},unlocks:[]});
          jw(xa(Cw),characters);
          sessionStorage.setItem("legacy-advanced-fixtures",JSON.stringify({characters,inventory}));
          return characters.length;
        },
        async verify() {
          const {characters,inventory} = JSON.parse(sessionStorage.getItem("legacy-advanced-fixtures"));
          const equal=(actual,expected,label)=>{
            if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error(label+" changed");
          };
          const close=(actual,expected,label)=>{
            if(Math.abs(actual-expected)>1e-8)throw Error(label+" incorrect");
          };
          const rows = [];
          for (const saved of characters) {
            const loaded = st(saved.id);
            for (const key of ["job","promotion","advancedJob","level","exp","jobLevel","jobExp",
              "stats","talents","equipped","look","spec","secondarySpec","record","standalonePromotion"]) {
              equal(loaded[key],saved[key],saved.id+" "+key);
            }
            equal(Pt().inventory,inventory,"Account inventory");
            equal(Pt().cards,{[dg.poring]:3},"Account cards");
            if (loaded.jobLevel!==70 || Wi(loaded)!==100) throw Error("Old level or new cap incorrect");
            if (Rk(loaded.job,100,loaded.job)-Rk(loaded.job,70,loaded.job)!==30) throw Error("Talent budget incorrect");
            const owned=Object.keys(saved.talents).filter(id=>It[id].advanced);
            if(owned.some(id=>!yg(loaded).advancedSkills.includes(It[id].mod.skill)))
              throw Error("Legacy off-branch mastery lost its skill");
            const look=characterSpriteLook(loaded);
            if (saved.look.advancedOutfit!==undefined || look.advancedOutfit!==true) throw Error("Appearance did not apply automatically");
            const nativeJob=loaded.advancedJob+(cC(loaded)?"_peco":"");
            const parts=await Ta(Cn(loaded),look,Qs(loaded));
            const native=await Ta(nativeJob,loaded.look,Qs(loaded));
            if (parts.body!==native.body || parts.weapon!==native.weapon || parts.shield!==native.shield) {
              throw Error("Original job or equipment layers incorrect for "+saved.id);
            }
            const ordinary = {...loaded,advancedJob:undefined};
            const before=K5(ordinary),after=K5(loaded),starting=startingStats(ordinary);
            close(after.maxHp,expectedAdvancedHp(loaded),"Automatic HP bonus");
            for (const [key, gearKey] of [["atk", "atk"], ["atkRanged", "atk"], ["matk", "matk"]]) {
              const gearAttack = starting[gearKey];
              close(after[key],gearAttack + (before[key] - gearAttack) * 1.15,key);
            }
            rows.push({id:saved.id,job:nativeJob,gender:saved.look.gender,jobLevel:loaded.jobLevel,
              maximum:Wi(loaded),hpBefore:before.maxHp,hpAfter:after.maxHp,powerRatio:after.powerMelee/before.powerMelee});
          }
          return rows;
        },
        async resume() {
          const hero=st("legacy-advanced-0");
          Gt.hide();
          document.getElementById("splash").classList.add("hidden");
          await Zi(hero,undefined,An,"glast_heim");
          await W.world3d.whenReady();
          Es.ticker.stop();
          W.god=true;
          W.time=42;W.hp=150;W.charExp.job=123;
          const snapshot=W.snapshot();
          sessionStorage.setItem("legacy-advanced-run",JSON.stringify(snapshot));
          cl();
        },
        async verifyResume() {
          Gt.hide();
          document.getElementById("splash").classList.add("hidden");
          const hero=st("legacy-advanced-0");
          const snapshot=JSON.parse(sessionStorage.getItem("legacy-advanced-run"));
          await Zi(hero,snapshot,An,"glast_heim");
          await W.world3d.whenReady();
          Es.ticker.stop();
          const start=W.startStats();
          if(W.time!==42||W.hp!==150||W.charExp.job!==123) throw Error("Suspended run progress changed");
          if(W.charExp.jobCap!==100||W.charExp.jobMax!==100||hero.jobLevel!==70) throw Error("Resumed run cap incorrect");
          const native=await Ta("lord_knight",hero.look,Qs(hero));
          if(W.player.sprite.sheets.body!==native.body) throw Error("Resumed run did not load the original body");
          if(start.maxHp!==expectedAdvancedHp(hero)) throw Error("Resumed HP bonus missing");
          return {time:W.time,hp:W.hp,jobExp:W.charExp.job,maximum:W.charExp.jobMax,appearance:"lord_knight"};
        },
      };
    ` });
  });
  await page.goto(site, { waitUntil: "domcontentloaded" });
  // Reload the browser after seeding the raw legacy records.
  await page.waitForFunction(() => window.legacyAdvancedTest && !document.querySelector("#sp-play").disabled,
    null, { timeout: 120000 });
  assert.equal(await page.evaluate(() => window.legacyAdvancedTest.seed()),28);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.legacyAdvancedTest && !document.querySelector("#sp-play").disabled,
    null, { timeout: 120000 });
  report.characters=await page.evaluate(() => window.legacyAdvancedTest.verify());
  assert.equal(report.characters.length,28);
  await page.evaluate(() => window.legacyAdvancedTest.resume());
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.legacyAdvancedTest && !document.querySelector("#sp-play").disabled,
    null, { timeout: 120000 });
  report.resumedRun=await page.evaluate(() => window.legacyAdvancedTest.verifyResume());
  assert.deepEqual(report.errors,[]);
  report.passed=true;
  await mkdir(results,{recursive:true});
  await writeFile(new URL("verification.json",results),JSON.stringify(report,null,2)+"\n");
  console.log("Live old-save verification passed for 28 character variants and a resumed run.");
} finally {
  await browser.close();
}
