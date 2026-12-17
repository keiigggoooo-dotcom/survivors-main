import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { capturePyramidCombat, restorePyramidCombat, capturePyramidModifiers, restorePyramidModifiers }
  from "../ro-survivors-frontend-2026-12-02/standalone-stage-state.js";

const main=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
function extract(start,end){
  assert.equal(main.split(start).length-1,1);
  const from=main.indexOf(start),to=main.indexOf(end,from+start.length);
  assert.ok(to>from);return main.slice(from,to);
}
const native=vm.createContext({w:(object,key,value)=>{object[key]=value;},be:class {},xz:.25,
  Mo:{buff:.22,secs:5},Au:{buff:.25,secs:5,every:10},oA:"t3_totem",mz:"t3_caster",pz:4/3});
vm.runInContext(extract("function Tp(a){","const pyramidStateAdapters="),native);
vm.runInContext(extract("class Sz{","const rA=")+";globalThis.Controller=Sz;",native);
const plain=value=>JSON.parse(JSON.stringify(value));
function enemy(id,boss=false){
  return {def:{id,t3:id.startsWith("t3_"),...(boss?{boss:"mini"}:{})},x:100,y:200,
    hp:10000,maxHp:10000,damage:81,speedMult:1,revUntil:0,totUntil:0,t3Dmg:0,busyUntil:0};
}
function brain(names=["storm","cluster","grid"]){return{skills:names.map(name=>({name})),ready:[.2,.4,.6],gcd:2.5};}
function fixture({time=120,stageId="pyramid"}={}){
  const gates=new WeakMap(),spawns=[],pulses=[];
  const game={stageId,time,bosses:[],enemies:[],bossBrains:new Map(),mvpsKilled:[],nextBoss:0,
    t3Revenge:true,t3Totem:true,t3Caster:true,script:{bosses:[{id:"ghostring"},{id:"deviling"},{id:"osiris"}]},
    runSecs(){return this.time;},runLength:()=>720,isThrone:()=>false,fxRoom:()=>false,addFx(){},
    zoneDecal:()=>({setTint(){},dispose(){}}),walk:{nearestReachable:(x,y)=>[x,y]},
    forceKill:e=>{e.dead=true;},
    spawnElite(id,x,y){const e=enemy(id);e.x=x;e.y=y;this.enemies.push(e);return e;},
    addBrain(e){this.bossBrains.set(e,brain());}};
  game.t3=new native.Controller(game);
  game.t3.minute=Math.floor(time/60);
  game.t3.spawn=(id,minute)=>{spawns.push({id,minute});return game.spawnElite(id,100,200);};
  const pulse=game.t3.pulse.bind(game.t3);
  game.t3.pulse=e=>{pulses.push({e,time:game.time});pulse(e);};
  const adapters={getHitUntil:e=>gates.get(e),setHitUntil:(e,t)=>gates.set(e,t),
    applyBuffDamage:native.Tp,revengeSpeed:1.22,addCasterBrain:(g,e)=>g.addBrain(e)};
  return{game,adapters,gates,spawns,pulses};
}

test("boss cooldowns follow skill names, retaining cast locks and shared hit protection",()=>{
  const f=fixture(),boss=enemy("ghostring",true),original=brain(["a","b","c"]);
  original.ready=[7,8,9];original.gcd=1.7;boss.busyUntil=121.3;
  f.game.bossBrains.set(boss,original);f.gates.set(boss,122.5);
  const saved=plain(capturePyramidCombat(f.game,boss,f.adapters));
  const next=fixture(),restored=enemy("ghostring",true),reordered=brain(["c","a","new"]);
  next.game.bossBrains.set(restored,reordered);
  restorePyramidCombat(next.game,restored,saved,next.adapters);
  assert.deepEqual(reordered.ready,[9,7,.6]);
  assert.equal(reordered.gcd,1.7);
  assert.ok(Math.abs(restored.busyUntil-121.3)<1e-8);
  assert.equal(next.gates.get(restored),122.5);
});

test("legacy or invalid combat records do not erase new skills or create non-finite clocks",()=>{
  const f=fixture(),boss=enemy("ghostring",true),ai=brain();
  f.game.bossBrains.set(boss,ai);
  restorePyramidCombat(f.game,boss,undefined,f.adapters);
  assert.deepEqual(ai.ready,[.2,.4,.6]);
  restorePyramidCombat(f.game,boss,{v:1,gcd:NaN,busy:Infinity,hitGrace:-1,
    cooldowns:[null,{skill:"storm",remaining:NaN},{skill:"cluster",remaining:-1}]},f.adapters);
  assert.deepEqual(ai.ready,[.2,.4,.6]);assert.equal(ai.gcd,2.5);
  assert.equal(boss.busyUntil,120);assert.equal(f.gates.get(boss),undefined);
  restorePyramidCombat(f.game,boss,{v:1,buffs:{revenge:5,totem:5}});
  assert.equal(boss.speedMult,1);assert.equal(boss.damage,81);
});

test("revenge and totem buffs resume once and expire through the real controller",()=>{
  const f=fixture(),boss=enemy("ghostring",true);
  f.game.enemies.push(boss);f.game.bosses.push(boss);
  restorePyramidCombat(f.game,boss,{v:1,buffs:{revenge:5,totem:2}},f.adapters);
  assert.equal(boss.damage,124);assert.equal(boss.speedMult,1.22);
  assert.equal(f.game.t3.buffed.length,1);
  f.game.time=122.5;f.game.t3.update(.3,true);
  assert.equal(boss.damage,99);assert.equal(boss.speedMult,1.22);
  f.game.time=125.5;f.game.t3.update(.3,true);
  assert.equal(boss.damage,81);assert.equal(boss.speedMult,1);
  assert.equal(f.game.t3.buffed.length,0);
});

test("a killed totem stays gone while a wounded caster and its cooldowns survive",()=>{
  const original=fixture(),caster=enemy("t3_caster"),dead=enemy("t3_totem");
  caster.hp=1234;dead.dead=true;
  original.game.t3.totems.push({e:dead,next:123});original.game.t3.casters.push(caster);
  original.game.bossBrains.set(caster,brain());
  const saved=plain(capturePyramidModifiers(original.game,original.adapters));
  const f=fixture();restorePyramidModifiers(f.game,{pyramidModifiers:saved},f.adapters);
  assert.equal(f.game.t3.minute,2);assert.equal(f.game.t3.totems.length,0);
  assert.equal(f.game.t3.casters.length,1);assert.equal(f.game.t3.casters[0].hp,1234);
  assert.deepEqual(f.game.bossBrains.get(f.game.t3.casters[0]).ready,[.2,.4,.6]);
  f.game.t3.update(.3,true);assert.equal(f.spawns.length,0);
  f.game.time=180.1;f.game.t3.update(.3,true);
  assert.deepEqual(f.spawns,[{id:"t3_totem",minute:3}]);
});

test("live totem health and the remaining pulse interval survive a checkpoint",()=>{
  const original=fixture(),totem=enemy("t3_totem");totem.hp=777;
  original.game.t3.totems.push({e:totem,next:122});
  const saved=plain(capturePyramidModifiers(original.game,original.adapters));
  const f=fixture();restorePyramidModifiers(f.game,{pyramidModifiers:saved},f.adapters);
  assert.equal(f.game.t3.totems[0].e.hp,777);assert.equal(f.game.t3.totems[0].next,122);
  f.game.time=121.5;f.game.t3.update(.3,true);assert.equal(f.pulses.length,0);
  f.game.time=122;f.game.t3.update(.3,true);assert.equal(f.pulses.length,1);
});

test("MVP progress prevents historical modifier waves after Osiris is already dead",()=>{
  for(const progress of ["saved","scheduled","killed","alive"]){
    const f=fixture({time:600}),record={v:1,minute:8,mvp:progress==="saved",totems:[{id:"t3_totem",x:1,y:1,hp:1,maxHp:10}],casters:[]};
    if(progress==="scheduled")f.game.nextBoss=3;
    if(progress==="killed")f.game.mvpsKilled=["osiris"];
    if(progress==="alive")f.game.bosses=[{def:{id:"osiris",boss:"mvp"}}];
    restorePyramidModifiers(f.game,progress==="saved"?{pyramidModifiers:record}:{},f.adapters);
    f.game.t3.update(.3,true);
    assert.equal(f.game.t3.mvp,true);assert.equal(f.game.t3.totems.length,0);assert.equal(f.spawns.length,0);
  }
});

test("legacy checkpoints skip past spawns and continue at the next minute",()=>{
  const f=fixture({time:480.1});restorePyramidModifiers(f.game,{},f.adapters);
  f.game.t3.update(.3,true);assert.equal(f.spawns.length,0);assert.equal(f.game.t3.minute,8);
  f.game.time=540.1;f.game.t3.update(.3,true);
  assert.deepEqual(f.spawns,[{id:"t3_totem",minute:9}]);
});

test("unsupported actors, invalid health and disabled modifiers are not restored",()=>{
  const f=fixture();
  restorePyramidModifiers(f.game,{pyramidModifiers:{v:1,minute:2,totems:[{id:"osiris",x:1,y:1,hp:1,maxHp:1}],casters:[{id:"t3_caster",x:1,y:1,hp:0,maxHp:100}]}},f.adapters);
  assert.equal(f.game.enemies.length,0);
  f.game.t3Totem=f.game.t3Caster=false;
  const record={id:"t3_totem",x:1,y:1,hp:1,maxHp:100};
  restorePyramidModifiers(f.game,{pyramidModifiers:{v:1,minute:2,totems:[record],casters:[]}},f.adapters);
  assert.equal(f.game.enemies.length,0);
});

test("non-pyramid stages retain their existing checkpoint behavior",()=>{
  const f=fixture({stageId:"payon"}),boss=enemy("ghostring",true);
  assert.equal(capturePyramidCombat(f.game,boss,f.adapters),undefined);
  assert.equal(capturePyramidModifiers(f.game,f.adapters),undefined);
  f.game.t3.minute=0;restorePyramidModifiers(f.game,{},f.adapters);
  assert.equal(f.game.t3.minute,0);
  const replica=fixture();replica.game.coop={replica:true};replica.game.t3.minute=0;
  assert.equal(capturePyramidModifiers(replica.game,replica.adapters),undefined);
  restorePyramidModifiers(replica.game,{},replica.adapters);
  assert.equal(replica.game.t3.minute,0);
});

test("a fresh repeat run does not inherit the character's previous Osiris clear",()=>{
  const f=fixture({time:0});f.game.character={mvpsDefeated:["osiris"]};
  restorePyramidModifiers(f.game,{pyramidModifiers:{v:1,minute:0,mvp:false,totems:[],casters:[]}},f.adapters);
  assert.equal(f.game.t3.mvp,false);
  f.game.time=60.1;f.game.t3.update(.3,true);
  assert.deepEqual(f.spawns,[{id:"t3_totem",minute:1}]);
});

test("repeated checkpoints neither stack buffs nor duplicate surviving modifier enemies",()=>{
  let combat={v:1,buffs:{revenge:5,totem:5}},modifiers={v:1,minute:2,mvp:false,totems:[],casters:[{id:"t3_caster",x:1,y:2,hp:1234,maxHp:128000,damage:12,speedMult:1}]};
  for(let i=0;i<4;i++){
    const f=fixture(),boss=enemy("ghostring",true);f.game.enemies.push(boss);f.game.bosses.push(boss);
    restorePyramidCombat(f.game,boss,combat,f.adapters);
    restorePyramidModifiers(f.game,{pyramidModifiers:modifiers},f.adapters);
    assert.equal(boss.damage,124);assert.equal(boss.speedMult,1.22);
    assert.equal(f.game.enemies.length,2);assert.equal(f.game.t3.casters[0].hp,1234);
    combat=plain(capturePyramidCombat(f.game,boss,f.adapters));
    modifiers=plain(capturePyramidModifiers(f.game,f.adapters));
  }
});
