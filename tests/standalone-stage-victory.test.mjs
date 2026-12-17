import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const main = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
function extract(start,end) {
  assert.equal(main.split(start).length-1,1);
  const from=main.indexOf(start),to=main.indexOf(end,from+start.length);
  assert.ok(to>from);
  return main.slice(from,to);
}
const context=vm.createContext({});
vm.runInContext(extract("function restoreStageVictory(","const _2="),context);
function fixture(patch={}) {
  return { time:104,nextBoss:3,script:{bosses:[{},{},{}]},bosses:[],closeAt:-1,lootUntil:-1,...patch };
}

test("victory pickup time survives repeated resumes without restarting its fifteen seconds",()=>{
  const game=fixture(),snapshot={closeAt:115,bosses:[]};
  context.restoreStageVictory(game,snapshot);
  assert.equal(game.closeAt,115);
  assert.equal(game.lootUntil,115);
  game.time=108;
  context.restoreStageVictory(game,snapshot);
  assert.equal(game.closeAt-game.time,7);
});

test("an already expired victory checkpoint finishes immediately rather than receiving a new grace period",()=>{
  const game=fixture({time:120});
  context.restoreStageVictory(game,{closeAt:115,bosses:[]});
  assert.equal(game.closeAt,120);
  assert.equal(game.lootUntil,120);
});

test("old saves and malformed countdowns retain the existing unset state",()=>{
  for(const closeAt of [undefined,null,-1,NaN,Infinity,"115"]){
    const game=fixture();
    context.restoreStageVictory(game,{closeAt,bosses:[]});
    assert.equal(game.closeAt,-1);
    assert.equal(game.lootUntil,-1);
  }
});

test("a checkpoint cannot finish while scheduled or living bosses remain",()=>{
  for(const patch of [{nextBoss:2},{bosses:[{}]}]){
    const game=fixture(patch);
    context.restoreStageVictory(game,{closeAt:115,bosses:[]});
    assert.equal(game.closeAt,-1);
  }
  const game=fixture();
  context.restoreStageVictory(game,{closeAt:115,bosses:[{id:"unknown"}]});
  assert.equal(game.closeAt,-1);
});

test("story, tower and replica clocks remain controlled by their own modes",()=>{
  for(const patch of [{isStory:true},{endless:{}},{coop:{replica:true}}]){
    const game=fixture(patch);
    context.restoreStageVictory(game,{closeAt:115,bosses:[]});
    assert.equal(game.closeAt,-1);
  }
});

test("tomb rings create separate purple warning zones and use the shared hard-mode damage handler",()=>{
  const scheduled=[],zones=[],hits=[];
  const sandbox=vm.createContext({ke:(_g,_b,zone,warning,hit)=>zones.push({zone,warning,hit}),ti:(_g,_b,damage)=>hits.push(damage),pyramidNativeImpact(){}});
  vm.runInContext(extract("function pyramidTombRings(","const Ql="),sandbox);
  const cast=sandbox.pyramidTombRings([140,280,420],1.2,1500,.3);
  const boss={x:50,y:80,setState(){}},game={schedule:(at,fn)=>scheduled.push({at,fn})};
  assert.equal(cast(game,boss),4.2);
  assert.deepEqual(scheduled.map(s=>s.at),[0,1.2,2.4]);
  for(const event of scheduled)event.fn();
  assert.deepEqual(zones.map(({zone})=>[zone.r0,zone.r]),[[0,140],[140,280],[280,420]]);
  for(const {zone,warning,hit}of zones){assert.ok(zone.purple);assert.equal(warning,1500);hit();}
  assert.deepEqual(hits,[.3,.3,.3]);
});

test("killing or removing Osiris cancels unstarted rings",()=>{
  for(const state of ["dead","removed"]){
    const pending=[],zones=[];
    const sandbox=vm.createContext({ke:()=>zones.push(true),ti(){},pyramidNativeImpact(){}});
    vm.runInContext(extract("function pyramidTombRings(","const Ql="),sandbox);
    const boss={x:0,y:0,setState(){}},game={schedule:(_at,fn)=>pending.push(fn)};
    sandbox.pyramidTombRings([140,280,420],1.2,1500,.3)(game,boss);
    pending.shift()();
    boss[state]=true;
    for(const event of pending)event();
    assert.equal(zones.length,1);
  }
});

test("Pyramid impacts use untinted client animation and honor the visual effect budget",()=>{
  const sprites=[],effects=[];
  const sandbox=vm.createContext({ze:(...args)=>{sprites.push(args);return {};}});
  vm.runInContext(extract("function pyramidNativeImpact(","function pyramidTombRings("),sandbox);
  const game={fxRoom:()=>true,addFx:effect=>effects.push(effect)};
  sandbox.pyramidNativeImpact(game,20,40,160);
  assert.equal(sprites[0][0],"fx_pyramid_blackbubble");
  assert.deepEqual(sprites[0].slice(1,3),[20,40]);
  assert.equal(sprites[0][3].scale,2);
  assert.equal(sprites[0][3].tint,undefined);
  assert.equal(sprites[0][3].add,false);
  assert.equal(effects[0].upright,true);
  game.fxRoom=()=>false;
  sandbox.pyramidNativeImpact(game,20,40,160);
  assert.equal(sprites.length,1);
});

test("Pyramid cone and chain attacks replace every procedural impact while retaining their hit zones",()=>{
  const zones=[],native=[];
  const sandbox=vm.createContext({Math,Ne:Math.atan2,ee:Math.cos,Q:Math.sin,Ze(){},ti(){},
    Fe(){throw Error("custom smoke impact called");},Ra(){throw Error("custom lightning called");},
    Fm(){throw Error("custom chain beam called");},
    ke:(_game,_boss,zone,_warning,_hit,impact)=>{zones.push(zone);impact();}});
  vm.runInContext(extract("function rz(","function lz("),sandbox);
  vm.runInContext(extract("function dz(","function uz("),sandbox);
  const game={schedule:(_time,callback)=>callback()},boss={x:0,y:0,setState(){}},
    aim={aim:()=>({x:0,y:100}),rnd:()=>.25},impact=(...args)=>native.push(args);
  sandbox.rz(540,42,1500,.3,impact)(game,boss,aim);
  assert.equal(zones.filter(zone=>zone.kind==="cone").length,2);
  assert.equal(native.length,6);
  sandbox.dz(3,240,75,42,1300,.45,.3,impact)(game,boss,aim);
  assert.equal(zones.filter(zone=>zone.kind==="circle").length,3);
  assert.equal(zones.filter(zone=>zone.kind==="line").length,2);
  assert.equal(native.length,11);
});
