import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {createGuildRental, applyGuildAttributes, applyGuildBoots, guildTownEquip, refreshGuildArtifact,
  setGuildArtifact} from "../ro-survivors-frontend-2026-12-02/standalone-guild-artifacts.js";
import {canHoldGuildHammer, syncGuildOutfit} from "../ro-survivors-frontend-2026-12-02/standalone-guild-wearables.js";
import {drawGuildNecklace} from "../ro-survivors-frontend-2026-12-02/standalone-guild-artifact-fx.js";
import {createSharedPartyLoot} from "../ro-survivors-frontend-2026-12-02/standalone-party-combat.js";

const server = Date.UTC(2026,0,1);
const at = ms=>new Date(server+ms).toISOString();
const snapshot = borrower=>({member_id:"me",artifact_chest:{artifacts:{
  1530:{total:1,loans:[{borrower:"other",expires_at:at(60000)}]},
  2630:{total:2,loans:[{borrower:"other2",expires_at:at(60000)},
    ...(borrower?[{borrower,expires_at:at(7200000)}]:[])]},
}}});

test("only my active loan applies, and the server deadline overrides a recent confirmation", t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const changes=[];
  const rental=createGuildRental(item=>changes.push(item),()=>{});
  rental.sync(snapshot("other"),at(0));
  assert.equal(rental.current(),undefined);
  rental.sync(snapshot("me"),at(0));
  t.mock.timers.tick(15000);
  rental.sync(snapshot("me"),at(7199000));
  t.mock.timers.tick(999);
  assert.equal(rental.current(),2630);
  t.mock.timers.tick(1);
  assert.deepEqual(changes,[2630,undefined]);
});

test("an offline borrower loses an unconfirmed bonus until the server verifies it",t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const changes=[];
  let reads=0;
  const rental=createGuildRental(item=>changes.push(item),()=>reads++);
  rental.sync(snapshot("me"),at(0),100);
  t.mock.timers.tick(59899);
  assert.equal(rental.current(),2630);
  t.mock.timers.tick(1);
  assert.equal(rental.current(),undefined);
  assert.ok(reads>0);
  rental.sync(snapshot("me"),at(75000));
  assert.equal(rental.current(),2630);
  rental.sync(snapshot(null),at(76000));
  t.mock.timers.tick(7200000);
  assert.deepEqual(changes,[2630,undefined,2630,undefined]);
});

test("a cosmetic ID, missing member, expired or conflicting loans grant nothing",()=>{
  const rental=createGuildRental(()=>assert.fail("unexpected bonus"),()=>{});
  rental.sync({member_id:"me",artifact:1530},at(0));
  rental.sync({...snapshot("me"),member_id:undefined},at(0));
  rental.sync(snapshot("me"),at(7200000));
  rental.sync(snapshot("me"),"invalid");
  const conflict=snapshot("me");
  conflict.artifact_chest.artifacts[1530].loans[0].borrower="me";
  rental.sync(conflict,at(0));
  assert.equal(rental.current(),undefined);
});

test("recall, a lease change and a new rental cancel old timers",t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const rental=createGuildRental(()=>{},()=>{});
  rental.sync(snapshot("me"),at(7199999));
  rental.sync(snapshot(null),at(7199999));
  assert.equal(rental.current(),undefined);
  rental.sync(snapshot("me"),at(0));
  t.mock.timers.tick(1);
  assert.equal(rental.current(),2630);
  rental.sync();
  assert.equal(rental.current(),undefined);
});

test("rental changes preserve HP ratio, never stack and restore baseline in solo and party runs",()=>{
  const base={str:2,agi:3,vit:4,int:5,dex:6,luk:7,maxHp:100,speedMult:1,damageMult:2,damageReduction:.2};
  for (const standaloneParty of [undefined,{}]) {
    const game={guildExpedition:true,standaloneParty,stats:{...base},hp:50,recomputeStats(){
      this.stats={...base};
      applyGuildAttributes(this.stats,this.guildArtifact);
      applyGuildBoots(this.stats,this.guildArtifact);
      this.stats.maxHp=Math.round(this.stats.maxHp);
    }};
    for (const hp of [50,0]) {
      game.hp=hp;
      for (const [id,expected] of [
        [2410,{maxHp:112,speedMult:1.12}],
        [2630,{str:10,agi:11,vit:12,int:13,dex:14,luk:15}],
        [2629,{str:17,int:20,dex:21}],
        [5022,{damageReduction:.2+.1}],
        [1530,{damageMult:2.2}],
        [undefined,{}],
      ]) {
        refreshGuildArtifact(game,id);
        refreshGuildArtifact(game,id);
        assert.deepEqual(game.stats,{...base,...expected});
        assert.equal(game.hp/game.stats.maxHp,hp/base.maxHp);
      }
    }
    game.guildExpedition=false;
    for (const item of [1530,2629,2410,2630,5022]) assert.equal(setGuildArtifact(game,item),false);
  }
});

test("the helm overlays town headgear and never changes saved gear",()=>{
  const gear=Object.freeze({headTop:1,headMid:2,headLow:3});
  assert.deepEqual(guildTownEquip(gear,5022),{headTop:5022,headMid:undefined,headLow:3});
  assert.equal(guildTownEquip(gear,1530),gear);
  assert.equal(guildTownEquip(gear),gear);
});

test("the necklace follows body frames, stays under hair and shows a clasp from behind",()=>{
  const {frames,actions}=JSON.parse(readFileSync(new URL(
    "../ro-survivors-frontend-2026-12-02/assets/parts/body_mage_f.json",import.meta.url),"utf8"));
  const textures=frames.map(()=>({}));
  const body={visible:true}, shield={visible:false,alpha:1};
  const sprite={visible:true,sprites:new Map([["body",body]]),children:[shield,body],
    sheets:{body:{textures,action:name=>actions[name]}}};
  function pose(actionName,dir,frame=0) {
    Object.assign(sprite,{actionName,dir});
    body.texture=textures[actions[actionName].dirs[dir][frame][0]];
    let result;
    drawGuildNecklace(sprite,(tile,x,y,width,height,color,alpha,depth)=>{
      result={tile,x,y,width,alpha,depth};
    },.8);
    return result;
  }
  const front=pose("idle",0);
  assert.equal(front.alpha,.8);
  assert.ok(front.depth>28 && front.depth<28.6);
  assert.deepEqual(pose("idle",0,2),front);
  assert.equal(pose("walk",0,2).y,front.y-3);
  assert.equal(pose("sit",0).y,28);
  assert.equal(pose("ready",0).width,pose("ready",1).width);
  assert.equal(pose("idle",2).width,-pose("idle",6).width);
  shield.visible=true;
  const back=pose("idle",4);
  assert.notEqual(back.tile,front.tile);
  assert.ok(back.depth>28.6 && back.depth<29.2);
  assert.equal(pose("dead",0),undefined);
  body.visible=false;
  assert.equal(pose("idle",0),undefined);
});

test("the necklace leaves ordinary and boss drop rates and the ordinary monster cap intact",()=>{
  const main=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
  const begin=main.indexOf("dropEnemyGear(enemy,");
  const end=main.indexOf("\nrollGearQuality(",begin);
  assert.ok(begin>=0 && end>begin);
  let roll=.21;
  const drop=vm.runInNewContext("({"+main.slice(begin,end)+"}).dropEnemyGear",{
    qi:{enemy:[{id:123,rate:.1}]},ge:()=>roll,Fl:()=>1,ry:(_,rate)=>rate,
  });
  const game={guildExpedition:true,mobLoot:0,drops:0,rollGearQuality:()=>1,dropPickup(){this.drops++;}};
  const mob={def:{id:"enemy"}};
  drop.call(game,mob,0,1,1);
  assert.equal(game.drops,0);
  setGuildArtifact(game,2630);
  const boss={def:{id:"enemy",boss:"mvp",gearRollChance:.2}};
  drop.call(game,mob,0,1,1);
  drop.call(game,boss,0,1,1);
  assert.equal(game.drops,0);
  roll=.19;
  drop.call(game,mob,0,1,1);
  drop.call(game,mob,0,1,1);
  assert.equal(game.drops,1);
  drop.call(game,boss,0,1,1);
  assert.equal(game.drops,2);
  setGuildArtifact(game);
  drop.call(game,boss,0,1,1);
  assert.equal(game.drops,3);
});

test("the necklace grants no extra shared loot, even on a reconnect",t=>{
  t.mock.method(Math,"random",()=>.099);
  for(const item of [undefined,2630]){
    const got=[];
    const game={guildExpedition:true,standaloneParty:{},netGot:kind=>got.push(kind)};
    setGuildArtifact(game,item);
    const loot=createSharedPartyLoot(game);
    for (const kind of ["egg","loot","card"]) {
      assert.equal(loot.receive({kind,id:kind}),true);
      assert.equal(loot.receive({kind,id:kind}),false);
    }
    assert.deepEqual(got,["egg","loot","card"]);
  }
});

test("hammer costumes cover exactly the three job families with native sheets, including mounts",()=>{
  const manifest=JSON.parse(readFileSync(new URL(
    "../ro-survivors-frontend-2026-12-02/assets/manifest.json",import.meta.url),"utf8"));
  for (const [job,genders] of Object.entries(manifest.characters.bodies)) {
    for (const gender of Object.keys(genders)) {
      const sheet=manifest.equipment.weapons[job]?.[gender]?.[1530];
      assert.equal(canHoldGuildHammer(job),!!sheet,job+" "+gender);
    }
  }
  for (const job of ["swordsman","acolyte","merchant","knight_peco","high_priest","creator"]) {
    assert.equal(canHoldGuildHammer(job),true);
  }
  for (const job of ["mage","wizard","archer","thief","novice",undefined]) {
    const weapon={},sprite={sheets:{bodyJob:job,weapon}};
    syncGuildOutfit(sprite,1530,()=>assert.fail("unexpected hammer request"));
    assert.equal(sprite.guildOutfit,undefined);
    assert.equal(sprite.sheets.weapon,weapon);
    const stats={damageMult:1};
    applyGuildAttributes(stats,1530);
    assert.equal(stats.damageMult,1.1);
  }
});

test("recall or change of job prevents a late hammer load from replacing the equipped weapon",async()=>{
  const sheets={bodyJob:"acolyte",gender:"f",weapon:{}};
  let resolve, refreshed=0;
  const sprite={sheets,refresh(){refreshed++}};
  const request=(job,gender)=>{
    assert.equal(job,"acolyte");
    assert.equal(gender,"f");
    return new Promise(r=>{resolve=r});
  };
  for (const changeJob of [false,true]) {
    syncGuildOutfit(sprite,1530,request);
    const {loading,pose}=sprite.guildOutfit;
    assert.equal(pose.call(sprite.guildOutfit,sprite),undefined);
    if (changeJob) sprite.sheets={bodyJob:"mage",weapon:{}};
    syncGuildOutfit(sprite,changeJob?1530:undefined,request);
    resolve({});
    await loading;
    assert.equal(sprite.guildOutfit,undefined);
  }
  assert.equal(refreshed,2);
});
