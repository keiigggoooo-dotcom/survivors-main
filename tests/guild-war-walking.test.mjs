import test from "node:test";
import assert from "node:assert/strict";
import {createLedger} from "./fixtures/guild-war-ledger.mjs";
import {walkPace,pickLoot} from "../server/guild-war-combat.mjs";
import {walkRate,WALK_MAX} from "../server/walking.mjs";
import {freshBuild,warStats,CENTER} from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";
import {chestHand,lootStats} from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rolls.js";

const STEP=85; // the browser reports this often
function field(t,job="swordsman",patch={}){
  let at=0;
  const arena=createLedger({now:()=>at,random:()=>.5},true);
  t.after(()=>arena.close());
  const build={...freshBuild(job),...patch};
  const joined=arena.join({seat:"a",guild:"a",name:"a",emblem:1},{name:"test",look:{job,gender:"m"}},build,arena.start);
  assert.ok(joined.id,joined.error);
  let seq=0;
  const p=arena.player(joined.id);
  const send=(x=p.x,y=p.y,extra={})=>arena.control(p.id,{t:"native",life:p.life,seq:++seq,x,y,...extra});
  send();
  // Around in the open hall, so that no wall ever decides the result.
  function walk(speed,ms,step=STEP){
    Object.assign(p,{x:CENTER.x-150,y:CENTER.y+150,moveCredit:0,lastMove:at});
    let far=0,refused=0,dir=1;
    for(let gone=0;gone<ms;gone+=step){
      at+=step;
      let x=p.x+dir*speed*step/1000;
      if(Math.abs(x-CENTER.x)>150){dir=-dir;x=p.x+dir*speed*step/1000;}
      const from=p.x;send(x,p.y);
      if(p.x===from)refused++;else far+=Math.abs(p.x-from);
    }
    return {speed:far/ms*1000,refused};
  }
  return {arena,p,send,walk,build,get at(){return at;},pass:ms=>{at+=ms;}};
}

test("nobody crosses the war map faster than their own character could",t=>{
  const game=field(t),pace=walkPace(game.p);
  assert.equal(pace,195*(1+(warStats("swordsman",game.build).speedMult??0)));
  let best=0;
  for(const speed of [250,300,400,540,900])best=Math.max(best,game.walk(speed,10000).speed);
  assert.ok(best<=pace*1.3,`${best} against ${pace}`);
});
test("an honest player is never refused, also on a connection that stalls",t=>{
  for(const job of ["swordsman","mage","archer","thief","wizard","assassin"]){
    const game=field(t,job),pace=walkPace(game.p);
    // Longer gaps than this were always corrected: the browser itself goes back
    // to the service's position once the two are 170 px apart.
    for(const step of [STEP,200,600])assert.equal(game.walk(pace,10000,step).refused,0,job+" every "+step+" ms");
  }
});
test("wind artifact rounds the combined speed percentage before adding potions",()=>{
  const speed=(...vals)=>lootStats({deity:{item:"g_wind",vals},potion:{item:"p_speed",vals:[.15]}}).speedMult;
  assert.equal(speed(13),.15+.07);
  assert.equal(speed(13,13),.15+.13);
  assert.equal(speed(18),.15+.09);
});

test("speed from gear, cards and battle loot raises the limit with the real speed",t=>{
  const slow=field(t),quick=field(t,"swordsman",{gear:{...freshBuild("swordsman").gear,garment:1,shoes:1}});
  assert.ok(Math.abs(walkPace(quick.p)-walkPace(slow.p)-195*((warStats("swordsman",quick.build).speedMult??0)-(warStats("swordsman",slow.build).speedMult??0)))<1e-9);
  assert.ok(walkPace(quick.p)>walkPace(slow.p));
  // The first chest that offers a speed potion.
  const {p}=quick,before=walkPace(p),kit=["atk_sword",...p.skills];
  p.rollKit=kit;p.rollSeed=0;
  let hand;
  while(!(hand=chestHand(p.rollSeed,0,kit,p.loot)).some(card=>card.item==="p_speed"))p.rollSeed++;
  const choice=hand.findIndex(card=>card.item==="p_speed"),found=hand[choice].value;
  pickLoot(p,0,choice);
  assert.ok(found>0&&Math.abs(walkPace(p)-before-195*found/(1+found/2))<1e-9);
});
test("a skill that speeds its owner up leaves room for it, and nobody saves up a jump",()=>{
  assert.equal(walkRate(200,["bash"]),.25);
  assert.equal(walkRate(200,["bash","sprint"]),.4);
  assert.equal(walkRate(400,["sprint"]),.55);
  assert.equal(walkRate(500,["sprint"]),.625,"someone really that fast is not held back");
  assert.equal(WALK_MAX,220);
});
test("a slow halves the allowance shortly after the browser hears of it; a stun also stops movement",t=>{
  const game=field(t),{p}=game,free=game.walk(400,4000).speed;
  p.stunnedUntil=game.at+50*STEP+1;
  assert.equal(game.walk(walkPace(p),50*STEP).speed,0);
  game.pass(1);
  p.slowed={from:game.at,until:game.at+1e6};
  assert.ok(game.walk(400,4000).speed<free*.6);
  p.slowed=null;
  // A real one: a cold bolt from an enemy.
  const {arena}=game,foe=arena.join({seat:"b",guild:"b",name:"b",emblem:1},{name:"test",look:{job:"mage",gender:"m"}},{...freshBuild("mage"),skills:["coldbolt"]},arena.start);
  let seq=0;const mage=arena.player(foe.id);
  arena.control(foe.id,{t:"native",life:mage.life,seq:++seq});
  for(let i=0;i<30&&!p.slowed;i++){
    game.pass(1000);p.protect=mage.protect=0;p.hp=p.mhp;Object.assign(mage,{x:p.x+60,y:p.y});
    arena.control(foe.id,{t:"native",life:mage.life,seq:++seq,actions:[{skill:"coldbolt",target:p.id,life:p.life}]});
    arena.tick();
  }
  assert.deepEqual(p.slowed,{from:game.at+500,until:game.at+1000});
});
