// Run with RO_SKILL_BASELINE pointing to a directory containing the four
// pre-change modules (flat) to compare the combat traces as well as the art.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {cp, mkdir, mkdtemp, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {applyCustomAssets} from "../scripts/custom-assets.mjs";
import {GAME_DIRECTORY} from "../scripts/game-content.mjs";
import {join} from "node:path";
import {chromium} from "playwright";
import {skillAnimations, animationFor} from "../ro-survivors-frontend-2026-12-02/standalone-skill-animations.js";

const root = new URL("../", import.meta.url);
const server = spawn("python3", ["serve_local.py","--no-browser","--port","0"], {cwd:root});
const files = ["build/main-B5fPZH1M.js","build/soul_linker-JI7_ZzFw.js","standalone-advanced-skills.js",
  "standalone-skill-animations.js"];
const ids = Object.keys(skillAnimations);
assert.equal(ids.length, 105);

async function arena() {
  const hero = {...OI("swordsman", true), job:"swordsman", name:"特效測試", id:"str-test", slot:0,
    level:99, jobLevel:100, spec:0, secondarySpec:1, talents:{},
    look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),
    stats:{str:20,agi:20,vit:20,int:20,dex:20,luk:10}};
  cl(); Gt.hide(); document.getElementById("splash").classList.add("hidden");
  await Zi(hero, undefined, An, "prontera");
  const game = W;
  await game.world3d.whenReady();
  Es.ticker.stop();
  game.walk = null;
  game.spawn = () => {};
  game.nextEnvCheck = game.mvpUntil = 1e9;
  game.incenseNote = null;
  const {x,y} = game.player;
  game.bounds = {x0:x-2500,x1:x+2500,y0:y-2500,y1:y+2500};
  const damage = game.damageEnemy;
  const addFx = game.addFx;
  let mobs, hits, clips, areas, segments, statuses, starts, quakes;
  const shake = game.shake;
  game.shake = function(seconds, amplitude) {
    if (seconds===.65 && amplitude===3) quakes?.push(Math.round((this.time-100)*1000));
    return shake.call(this,seconds,amplitude);
  };
  for (const name of ["enemiesInRadius","enemiesOnSegment"]) {
    const query = game[name];
    game[name] = function(...args) {
      const targets = query.apply(this,args);
      const trace = name==="enemiesInRadius" ? areas : segments;
      if (trace) trace.push([this.time,...args.slice(0,name==="enemiesInRadius" ? 3 : 5),
        targets.map(target=>mobs.indexOf(target))]);
      return targets;
    };
  }
  const applyStatus = game.applyStatus;
  game.applyStatus = function(target, status) {
    if (statuses) statuses.push([this.time, mobs.indexOf(target), status.src, status.stun, status.stunChance,
      status.freeze, status.freezeChance, status.slow, status.mark, status.markTime, status.blind, status.poison,
      status.knock, status.weaken, status.weakenTime]);
    return applyStatus.call(this, target, status);
  };
  game.damageEnemy = function(target, raw, status) {
    const before = target.hp;
    const result = damage.call(this, target, raw, status);
    hits.push([this.time, mobs.indexOf(target), raw, before-target.hp, status.src, status.knock]);
    return result;
  };
  game.addFx = function(fx, ...args) {
    if (fx.animation) {
      clips.push(fx);
      starts.push([fx.animation, fx.anchor===game.player ? "caster" :
        fx.anchor && mobs.includes(fx.anchor) ? "target" : "fixed"]);
    }
    return addFx.call(this, fx, ...args);
  };
  const native = await import("./soul_linker-JI7_ZzFw.js");
  window.castSkill = async (id, quality, preview, boosted, cold) => {
    Be.fxQuality = quality;
    for (const w of game.weapons) w.destroy(game);
    game.weapons=[];game.slots=[];game.buffs.clear();game.scheduled.length=game.dueNow.length=0;
    for(const enemy of game.enemies){enemy.setState("dead");enemy.removed=true;}
    game.updateEnemies(0,0);
    game.time=100;game.state="playing";game.closeAt=game.lootUntil=-1;
    game.player.x=x;game.player.y=y;game.keys.clear();game.movePath=null;
    game.pendingLevelUps=0;game.deterministic=false;game.basicAttack=null;
    game.recomputeStats();game.hp=game.stats.maxHp*.7;
    const seed = native.eh; // lJ, the native battle RNG
    seed(800);
    game.addWeapon(id);
    const weapon=game.weapons[0];weapon.timer=Infinity;
    if (boosted) {
      weapon.level=5;
      game.stats.areaMult=1.35;
      game.stats.reachMult=1.2;
    }
    seed(12345);
    mobs=[[47,0],[83,10],[118,-18],[150,0],[230,0],[0,150],[550,0]].map(([dx,dy])=>{
      const mob=game.spawnEnemy("poring",1,false,{x:x+dx,y:y+dy});
      mob.def={...mob.def,speed:0,damage:0};mob.damage=0;
      mob.hp=mob.maxHp=1e8;mob.hiddenUntil=0;return mob;
    });
    game.rebuildGrid();
    hits=[];clips=[];areas=[];segments=[];statuses=[];starts=[];quakes=[];
    if (native.skillFX && !cold) await native.skillFX.preload(id);
    seed(42891);
    if (id==="auto_counter" || id==="counter_kick") {
      weapon.timer=0;
      weapon.onPlayerHit(game,mobs[0]);
      weapon.timer=Infinity;
    } else if (id==="call_spirits" || id==="ruwach") {
      weapon.timer=0;
      weapon.update(.001,game);
      weapon.timer=Infinity;
    } else if (!weapon.fire(game)) throw Error("Cast failed: "+id);
    // Even on a cold load combat must start without awaiting the graphics.
    if (native.skillFX && cold) await native.skillFX.preload(id);
    let lordMs=0, trailCount=0, spearLead=null;
    const atCast=clips.map(f=>f.animation);
    if (id==="advanced_poison_react") weapon.onPlayerHit(game,mobs[0]);
    if (id==="auto_guard") {
      // Make one incoming hit a guaranteed block, in both runs.
      const value=game.buffValue;
      game.buffValue=function(key) { return key==="autoguard"?1:value.call(this,key); };
      try { game.hurtPlayer(1,mobs[0]); } finally { game.buffValue=value; }
    }
    const visible = new Set(), axeFrames = new Set();
    function observe(view, name) {
      if (!name || view.destroyed || visible.has(name)) return;
      const layers=view.children[0]?.children[0]?.children ?? [];
      if(layers.some(s=>s.visible && s.alpha>.05 && s.width>0 && s.height>0)) visible.add(name);
    }
    for(let i=0;i<480;i++){
      game.step(.025);
      if ((id==="shield_boomerang" || id==="spear_boomerang") && i<12) {
        game.renderWorld();
        Es.render();
        for (const {view} of game.projectiles) {
          const copies = view.children.slice(1).filter(v=>v.visible && v.texture && v.width>0);
          trailCount=Math.max(trailCount,copies.length);
          if (view.animation==="mix_spear_flight") {
            // The blade is at the bottom of the ACT texture. In the projected
            // projectile's local space it must point along the positive X axis.
            const sprite=view.children[0]?.children[0]?.children[0]?.children[0];
            if (sprite?.visible) {
              const tail=view.toLocal({x:0,y:-1},sprite);
              const tip=view.toLocal({x:0,y:1},sprite);
              const lead=(tip.x-tail.x)/Math.hypot(tip.x-tail.x,tip.y-tail.y);
              spearLead=Math.min(spearLead ?? 1,lead);
            }
          }
        }
      }
      for(const orb of weapon.orbs ?? []) observe(orb.children[0],orb.animation);
      for(const {view} of game.projectiles) observe(view.children[0],view.animation);
      if(id==="demonstration") {
        for(const view of game.fxLayer.children) if(view.animation) observe(view.children[0],view.animation);
      }
      if (id==="axe_boomerang") {
        const sprite=game.projectiles[0]?.view.children.at(-1)?.children[0]?.children[0]?.children[0];
        if (sprite?.visible && sprite.texture) axeFrames.add(sprite.texture);
      }
      for(const fx of clips){
        if(fx.view.destroyed) continue;
        if(fx.animation==="lord" || fx.animation==="lord_min") lordMs=(i+1)*25;
        observe(fx.view.animation ? fx.view.children[0] : fx.view,fx.animation);
      }
      if (preview && i===preview) {
        game.renderWorld();Es.render();
        await window.captureSkill(id);
      }
    }
    return {atCast, starts, quakes, lordMs, trailCount, spearLead, visible:[...visible], axeFrames:axeFrames.size, playing:clips.filter(f=>!f.view.destroyed).length,
      trace:{hits, areas, segments, statuses, hp:game.hp, buff:[...game.buffs.keys()], rng:native.e9(),
        targets:mobs.map(m=>[m.hp,m.x,m.y,m.stunUntil,m.freezeUntil,m.poisonUntil,m.weakenUntil,m.markUntil])}};
  };
}

// Stage a mixed fork with only one layer for each multi-part replacement.
// The same game instance must also run the current art for untouched skills.
async function stageFork(tmp) {
  const source=join(tmp,"custom-assets");
  const folder="str/skills/";
  const archive=new URL("scripts/legacy-skill-assets/",root);
  const assets=new URL(GAME_DIRECTORY+"/assets/",root);
  await mkdir(join(source,folder),{recursive:true});
  await cp(new URL(folder,assets),join(tmp,"assets",folder),{recursive:true});
  await cp(new URL("manifest.json",assets),join(tmp,"assets/manifest.json"));
  for(const name of ["black_hammerfall","new_cartboost_bottom","mix_signum_crucis","mix_holy_light",
    "mix_chain_combo","mix_shield_boomerang","mix_venom_knife","mix_earth_spike",
    "mix_auto_guard","mix_tarot","mix_asura_strike","mix_spider_web"])
    await cp(new URL(name+".json",archive),join(source,folder,name+".json"));
  for(const name of ["lord","new_axetornado_bottom","spearboomerang","poisonreact","lexaeterna","lexaeterna_min",
    "holy_cross","magnus","brandish","bowling","pierce","sonicblow","soulburn","strip_armor","strip_weapon",
    "safetywall","shield_charge","claymore","steal_coin","fullmoon_kick","asum","melt","venomdust","firepillar","sanctuary"])
    await cp(new URL(folder+name+".json",assets),join(source,folder,name+".json"));
  const quake=JSON.parse(await readFile(new URL("mix_quake_ground.json",archive)));
  const png=quake.layers[0].tex[0];
  await cp(new URL(png,archive),join(source,folder,png));
  applyCustomAssets(tmp,source);
  return JSON.parse(await readFile(join(tmp,"assets/manifest.json")));
}

let browser, tmp;
try {
  const url = await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error("Startup timeout")),10000);
    server.stdout.on("data",data=>{
      const match=String(data).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if(match){clearTimeout(timeout);resolve(match[0]);}
    });
    server.once("error",reject);
  });
  browser=await chromium.launch({args:["--enable-unsafe-swiftshader"]});
  async function run(baseline, fork) {
    const page=await browser.newPage({viewport:{width:1080,height:720},serviceWorkers:"block",locale:"zh-TW"});
    const errors=[], traces={};
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>route.request().url().startsWith(url)?route.continue():route.abort());
    await page.route("**/cloud-save-config.json",route=>route.fulfill({json:{}}));
    for (const file of files) {
      const src = baseline ? join(baseline,file.split("/").at(-1)) : new URL("ro-survivors-frontend-2026-12-02/"+file,root);
      const body = await readFile(src,"utf8") + (file===files[0] ? "\nwindow.startArena="+arena.toString()+";" : "");
      await page.route("**/"+file,route=>route.fulfill({body,contentType:"text/javascript"}));
    }
    if (baseline && process.env.RO_SKILL_BASELINE_ASSETS) {
      await page.route("**/assets/str/skills/*",route=>route.fulfill({
        path:join(process.env.RO_SKILL_BASELINE_ASSETS,new URL(route.request().url()).pathname.split("/").at(-1))
      }));
    }
    if (fork) {
      await page.route("**/assets/manifest.json*",route=>route.fulfill({json:fork}));
      await page.route("**/assets/str/skills/*",route=>route.fulfill({
        path:join(tmp,"assets/str/skills",new URL(route.request().url()).pathname.split("/").at(-1))
      }));
    }
    const shots = !baseline && process.env.RO_SKILL_PREVIEWS;
    const preview = shots ? {storm_gust:33,magnus_exorcismus:36,sonic_blow:8,advanced_gloria:40,advanced_assumptio:26,
      lord_of_vermilion:54,axe_tornado:24,advanced_lex_aeterna:54,sanctuary:33,impositio:31,
      bash:3,magnum:6,napalm:6,double_strafe:2,arrow_shower:4,sand_attack:6,heal:12,ruwach:10,
      grand_cross:12,earth_spike:9,heavens_drive:8,frost_nova:10,volcano:14,deluge:16,
      asura_strike:21,advanced_tarot:22,advanced_spider_web:17,advanced_falcon_assault:10,
      chain_combo:10,lullaby:18,call_spirits:12,grimtooth:7,demonstration:24,counter_kick:10,
      kaizel:15,shield_boomerang:8,spear_boomerang:9,signum_crucis:24,advanced_reflect_shield:13,
      potion_pitcher:6,acid_terror:2,venom_knife:1,jupitel_thunder:2,auto_guard:17,holy_light:8} : {};
    if(shots) await page.exposeFunction("captureSkill",async id=>{await page.screenshot({path:join(shots,id+(fork?"-legacy":"")+".png")});});
    await page.goto(url,{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.startArena&&!document.querySelector("#sp-play").disabled,null,{timeout:90000});
    await page.evaluate(()=>window.startArena());
    // Keep the same cast order and arena history in all three runs.
    for (const boosted of [false,true]) for (const id of [...ids,...ids.map(n=>n+"_low")]) {
      const skill=id.replace(/_low$/,"");
      const quality=id===skill?"high":"low";
      const cold=!boosted && ["axe_boomerang","advanced_assumptio","storm_gust","magnum","advanced_tarot","shield_boomerang","call_spirits"].includes(skill);
      const result=await page.evaluate(args=>window.castSkill(...args),[skill,quality,!boosted&&preview[id],boosted,cold]);
      const spec=animationFor(skill,quality,fork);
      if (fork && (fork.legacySkillAnimations[skill] || skill==="axe_tornado")) {
        for (const clip of [spec.name,spec.bottom,spec.second,spec.projectile,spec.hit].filter(Boolean))
          assert.ok(result.visible.includes(clip),id+" missing "+clip+" ("+result.visible+")");
        if (skill==="lord_of_vermilion") assert.deepEqual(result.atCast,["lord"]);
        if (skill==="signum_crucis") assert.deepEqual(result.atCast,["mix_signum_crucis"]);
        if (skill==="advanced_cart_boost") assert.deepEqual(result.atCast,["new_cartboost_bottom","new_cartboost"]);
        if (skill==="advanced_poison_react") assert.deepEqual(result.atCast,["poisonreact_1st","poisonreact"]);
        if (skill==="auto_guard") assert.deepEqual(result.atCast,["mix_auto_guard"]);
        if (skill==="heavens_drive") assert.ok(result.visible.includes("mix_quake_ground"));
        if (skill==="axe_tornado" && quality==="low")
          assert.deepEqual(result.atCast,["new_axetornado_bottom","new_axetornado_min"]);
        if (skill==="advanced_lex_aeterna")
          assert.ok(result.visible.includes(quality==="low"?"lexaeterna_min":"lexaeterna"));
        assert.equal(result.playing,0,id+" custom animation cleanup");
      } else if (!baseline) {
        const anchored = (name,anchor) => {
          const layers=result.starts.filter(([clip])=>clip===name);
          assert.ok(layers.length && layers.every(([,at])=>at===anchor),id+" wrong anchor for "+name);
        };
        if (spec.self) anchored(spec.name,"caster");
        if (spec.caster) anchored(spec.caster,"caster");
        if (spec.field) anchored(spec.field,"fixed");
        if (["brandish_spear","shield_charge","holy_cross","chain_combo","divest_weapon",
          "advanced_lex_aeterna","advanced_strip_armor","advanced_soul_burn","advanced_tarot"].includes(skill))
          anchored(spec.name,"target");
        if (skill==="safety_wall" || skill==="lord_of_vermilion") anchored(spec.name,"fixed");
        if (skill==="lord_of_vermilion") {
          assert.deepEqual(result.atCast,[quality==="low"?"lord_min":"lord"]);
          const expected=quality==="low"?[]:[50,100,150,200];
          assert.equal(result.quakes.length,expected.length);
          expected.forEach((frame,i)=>assert.ok(Math.abs(result.quakes[i]-frame*1000/60)<=25,
            "quake timing "+result.quakes));
          const end=quality==="low"?230:240;
          assert.ok(Math.abs(result.lordMs-end*1000/60)<=25,"Lord duration "+result.lordMs);
        }
        if (skill==="shield_boomerang" || skill==="spear_boomerang")
          assert.equal(result.trailCount,3,skill+" flight trail");
        if (skill==="spear_boomerang") assert.ok(result.spearLead>.99,id+" blade should lead");
        if (skill==="advanced_poison_react") assert.deepEqual(result.atCast,["poisonreact_1st"]);
        if (skill==="auto_guard") assert.deepEqual(result.atCast,[]);
        for (const name of [spec.name,spec.bottom,spec.second,spec.hit,spec.caster,spec.field,spec.reaction,spec.waiting].filter(Boolean)) {
          assert.ok(result.visible.includes(name),id+" missing "+name+" ("+result.visible+")");
        }
        assert.equal(result.playing,0,id+" animation cleanup");
        if(skill==="axe_boomerang") assert.ok(result.axeFrames>1,"animated axe in flight");
        else if(spec.projectile) assert.ok(result.visible.includes(spec.projectile),id+" missing projectile");
      }
      traces[id+(boosted?"_boosted":"")]=result.trace;
      console.log(baseline?"baseline":fork?"custom":"render",id,result.trace.hits.length,result.visible.join(","));
    }
    assert.deepEqual(errors,[]);
    await page.close();
    return traces;
  }
  const before = process.env.RO_SKILL_BASELINE && await run(process.env.RO_SKILL_BASELINE);
  const current = await run();
  if(before) for(const key of Object.keys(current)) assert.deepEqual(current[key],before[key],key);
  tmp=await mkdtemp(join(tmpdir(),"ro-skill-"));
  const fork=await stageFork(tmp);
  assert.equal(fork.legacySkillAnimations.heavens_drive.bottom,"mix_quake_ground");
  const custom=await run(null,fork);
  for(const key of Object.keys(custom)) assert.deepEqual(custom[key],current[key],key+" custom combat");
  console.log(Object.keys(custom).length+" custom cases, identical combat traces");
  console.log(ids.length+" skills, "+Object.keys(current).length+" cases passed across both qualities and levels"+(before?", identical combat traces":""));
} finally {
  await browser?.close();
  server.kill();
  if(tmp)await rm(tmp,{recursive:true,force:true});
}
