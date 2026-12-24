import test from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {randomUUID} from "node:crypto";
import {battleArtifacts} from "../server/battle-artifacts.mjs";
import {battleArtifact, setBattleArtifact, prepareCombat, walkPace, createWarCombat} from "../server/guild-war-combat.mjs";
import {freshBuild,warStats,warMaxHp} from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";
import {validatePartyProfile} from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";
import {syncGuildOutfit} from "../ro-survivors-frontend-2026-12-02/standalone-guild-wearables.js";

test("only a redeemed connection may claim a loan, and concurrent sockets cannot duplicate it",async t=>{
  const id=randomUUID(),key=randomUUID(),ticket=randomUUID(),items=[],next=[];
  const service=battleArtifacts({
    redeem:token=>token===ticket?{seat:id,battle_key:key}:null,
    rentals:keys=>{assert.deepEqual(keys,[key]);return {[key]:{item:2410,ms:20000}};}
  });
  t.after(()=>service.close());
  const a=new EventEmitter(),b=new EventEmitter(),live=()=>true;
  await service.claim(new EventEmitter(),{seat:id,battle_key:key,item:2410},live,assert.fail);
  await service.claim(new EventEmitter(),randomUUID(),live,assert.fail);
  await service.poll();
  await service.claim(a,ticket,live,item=>items.push(item));
  await service.poll();await service.poll();
  assert.deepEqual(items,[2410]);
  service.bind(b,{seat:id,battle_key:key},live,item=>next.push(item));
  assert.deepEqual(items,[2410,undefined]);
  await service.poll();
  a.emit("close");
  assert.deepEqual(next,[2410]);
  b.emit("close");
  assert.deepEqual(next,[2410,undefined]);
});

test("expired, missing, malformed or stale verification fails closed, even during a pending refresh",async t=>{
  t.mock.timers.enable({apis:["setTimeout","setInterval"]});
  const seat=randomUUID(),battle_key=randomUUID(),ws=new EventEmitter();
  let loan={item:2629,ms:110}, time=0, resolve, source=()=>({[battle_key]:loan});
  const changes=[];
  const registry=battleArtifacts({redeem:()=>null,now:()=>time,rentals:()=>source()});
  t.after(()=>registry.close());
  registry.bind(ws,{seat,battle_key},()=>true,item=>changes.push(item));
  await registry.poll();
  assert.deepEqual(changes,[2629]);
  source=()=>new Promise(r=>{resolve=r;});
  const refreshing=registry.poll();
  time=120;t.mock.timers.tick(time);
  assert.deepEqual(changes,[2629,undefined]);
  resolve({[battle_key]:loan});await refreshing;
  source=()=>({[battle_key]:loan});
  for(const invalid of [{item:12345,ms:30},{item:2410,ms:-2},{item:5022,ms:"888"},null]){
    loan=invalid;await registry.poll();
  }
  assert.equal(changes.length,2);
  loan={item:5022,ms:18000};await registry.poll();
  source=()=>{throw Error("offline");};await registry.poll();
  assert.deepEqual(changes.slice(-2),[5022,undefined]);
  source=()=>new Promise(r=>{resolve=r;});
  const late=registry.poll();
  ws.emit("close");resolve({[battle_key]:loan});await late;
  assert.equal(changes.length,4);
});

test("normal profiles cannot smuggle a rental or its exclusive headgear",()=>{
  const profile=validatePartyProfile({name:"Test",artifact:1530,look:{job:"swordsman",gender:"f",artifact:5022,equip:{headTop:5022}}});
  assert.ok(profile);
  assert.equal(profile.artifact,undefined);
  assert.equal(profile.look.artifact,undefined);
  assert.equal(profile.look.equip.headTop,undefined);
});

test("battle helm hides top and middle only, and recall fences a late texture",async()=>{
  const low={},normal=[low,{},{}],helm={};
  const sprite={sheets:{gender:"f",headLow:low,headgear:normal},refresh(){}};
  const load=async gender=>{assert.equal(gender,"f");return helm;};
  syncGuildOutfit(sprite,5022,null,load);
  await sprite.guildOutfit.loading;
  assert.deepEqual(sprite.guildOutfit.parts.headgear,[low,helm]);
  syncGuildOutfit(sprite,null);
  assert.equal(sprite.sheets.headgear,normal);
  syncGuildOutfit(sprite,5022,null,load);
  const pending=sprite.guildOutfit.loading;
  syncGuildOutfit(sprite,null);
  await pending;
  assert.equal(sprite.guildOutfit,undefined);
  assert.equal(sprite.sheets.headgear,normal);
});

function fighter(id=1){
  const job="swordsman",build=freshBuild(job), stats=warStats(job,build);
  const p={id,guild:id,build,stats,mhp:stats.mhp,hp:stats.mhp,look:{job},skills:["bash"],picks:[],fields:{},ready:true,x:5,y:6};
  prepareCombat(p,0,true);
  return p;
}
test("the shared engine rebuilds from issued stats and never heals, stacks or revives on renewal",()=>{
  const p=fighter(),base=p.mhp,pace=walkPace(p),original=structuredClone(p.stats);
  p.hp*=.27;
  for(const item of [2410,2630,2629,1530,5022,0]){
    setBattleArtifact(p,item);
    assert.equal(setBattleArtifact(p,item),false);
    assert.equal(p.mhp,item===2410?Math.round(base*1.12):item===2630?warMaxHp({...original,vit:(original.vit??0)+8}):base);
    assert.equal(walkPace(p),pace*(item===2410?1.12:1));
    assert.ok(Math.abs(p.hp/p.mhp-.27)<1e-12);
    assert.deepEqual(p.stats,original);
  }
  p.hp=0;setBattleArtifact(p,2410);setBattleArtifact(p,undefined);
  assert.equal(p.hp,0);
  assert.equal(battleArtifact(p),undefined);
});

test("server casts use the hammer multiplier, both attribute items and the capped helmet",()=>{
  function outcome(item,defense=0){
    const a=fighter(),b=fighter(2);
    b.stats.damageReduction=defense;
    prepareCombat(b,0,false);
    if(item===5022)setBattleArtifact(b,item);else setBattleArtifact(a,item);
    const players=new Map([[1,a],[2,b]]);
    let raw=0;
    const engine=createWarCombat({players,level:()=>1,targets:()=>[b],random:()=>.5,record:()=>{},strike:(_p,_target,amount)=>{raw=amount;return amount;}});
    engine.cast(a,"bash",b.id,4000);
    return {raw,loss:engine.defend(b,1000,4000,a)};
  }
  const base=outcome().raw;
  assert.ok(base>0);
  assert.ok(Math.abs(outcome(1530).raw-base*1.1)<=1);
  assert.ok(outcome(2629).raw>outcome(2630).raw && outcome(2630).raw>base);
  assert.equal(outcome(5022,.56).loss,outcome(null,.6).loss);
  assert.ok(outcome(5022).loss<outcome().loss);
});
