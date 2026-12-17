import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const source=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
const start=source.indexOf("function towerDyeRewards("),end=source.indexOf("const u9=",start);
assert.ok(start>=0&&end>start);
function fixture({best=0,reached=best+1,owned=[],standalone=true,dev=false,mvps=[]}={}){
  const dyes=[...owned],grants=[];
  const context={isStandaloneGame:()=>standalone,Dg:[{name:"Blood Savage",towerFloor:50}],
    js:()=>[{id:"hero",dev,endless:{best,reached},mvpsDefeated:mvps}],Xn:c=>c.endless,Ht:{id:"hero",dev},
    sC:()=>dyes,MI:name=>{if(!dyes.includes(name))dyes.push(name);grants.push(name)}};
  vm.createContext(context);vm.runInContext(source.slice(start,end),context);
  return {context,dyes,grants};
}

test("standalone milestones are cleared floors 30/50/60; live rewards stay unchanged",()=>{
  assert.equal(JSON.stringify(fixture().context.towerDyeRewards()),JSON.stringify([
    {name:"Bronze Sentry",towerFloor:30},{name:"Blood Savage",towerFloor:50},{name:"Black Guard",towerFloor:60},
  ]));
  assert.equal(JSON.stringify(fixture({standalone:false}).context.towerDyeRewards()),JSON.stringify([{name:"Blood Savage",towerFloor:50}]));
});

test("reaching a floor is insufficient until that floor is cleared",()=>{
  for(const [best,bronze,blood,black] of [[29,false,false,false],[30,true,false,false],[49,true,false,false],[50,true,true,false],[59,true,true,false],[60,true,true,true]]){
    const {context}=fixture({best,reached:60});
    assert.deepEqual([context.e3("Bronze Sentry"),context.e3("Blood Savage"),context.e3("Black Guard")],[bronze,blood,black],`best floor ${best}`);
  }
});

test("legacy best-floor progress retroactively persists every qualifying dye once",()=>{
  const f=fixture({best:60,owned:["Shadow","Existing dye"]});
  f.context.syncStandaloneTowerDyes();f.context.syncStandaloneTowerDyes();
  assert.deepEqual(f.grants,["Bronze Sentry","Blood Savage","Black Guard"]);
  assert(f.dyes.includes("Shadow")&&f.dyes.includes("Existing dye"));
});

test("developer records and live sessions do not grant standalone milestones",()=>{
  for(const options of [{best:60,dev:true},{best:60,standalone:false}]){
    const f=fixture(options);f.context.syncStandaloneTowerDyes();assert.deepEqual(f.grants,[]);
  }
});

test("normal play reveals each earned milestone only once",()=>{
  const f=fixture();
  assert.equal(f.context._1(29),undefined);
  assert.equal(f.context._1(30).name,"Bronze Sentry");assert.equal(f.context._1(30),undefined);
  assert.equal(f.context._1(50).name,"Blood Savage");
  assert.equal(f.context._1(60).name,"Black Guard");assert.equal(f.context._1(60),undefined);
});

test("Shadow requires a normal-stage snake kill while previously owned dyes remain usable",()=>{
  assert.equal(fixture({best:60}).context.e3("Shadow"),false);
  assert.equal(fixture({mvps:["dark_snake_lord"]}).context.e3("Shadow"),true);
  assert.equal(fixture({best:0,owned:["Shadow","Black Guard"]}).context.e3("Shadow"),true);
  assert.equal(fixture({best:0,owned:["Black Guard"]}).context.e3("Black Guard"),true);
});

test("an existing normal-stage kill record retroactively persists Shadow exactly once",()=>{
  const f=fixture({mvps:["dark_snake_lord"]});
  f.context.syncStandaloneShadowDye();f.context.syncStandaloneShadowDye();
  assert.deepEqual(f.grants,["Shadow"]);
  assert.equal(f.context.e3("Shadow"),true);
  for(const options of [{mvps:["dark_snake_lord"],dev:true},{mvps:["dark_snake_lord"],standalone:false},{mvps:[]}]){
    const other=fixture(options);other.context.syncStandaloneShadowDye();assert.deepEqual(other.grants,[]);
  }
});

test("a real local Festival snake kill grants Shadow without requiring any pet egg",()=>{
  const f=fixture();
  const game={localStageLoot:true,stageId:"louyang",script:{season:true}},enemy={killed:true,def:{id:"dark_snake_lord"}};
  assert.equal(f.context.awardStandaloneShadowDyeForKill(game,enemy),true);
  assert.equal(f.context.awardStandaloneShadowDyeForKill(game,enemy),false);
  assert.deepEqual(f.grants,["Shadow"]);
});

test("challenge/story/online/developer and unconfirmed or unrelated kills cannot award Shadow",()=>{
  const game={localStageLoot:true,stageId:"louyang",script:{season:true}},enemy={killed:true,def:{id:"dark_snake_lord"}};
  for(const [patch,target,character] of [
    [{stageId:"mvp_arena",script:{arena:{},season:false}},enemy],
    [{isStory:true},enemy],[{serverDrops:true},enemy],[{localStageLoot:false},enemy],
    [{}, {...enemy,killed:false}],[{}, {killed:true,def:{id:"bacsojin"}}],
    [{},enemy,{id:"dev"}],[{},enemy,{id:"hero",dev:true}],
  ]){
    const f=fixture();assert.equal(f.context.awardStandaloneShadowDyeForKill({...game,...patch},target,character),false);assert.deepEqual(f.grants,[]);
  }
  const online=fixture({standalone:false});assert.equal(online.context.awardStandaloneShadowDyeForKill(game,enemy),false);
});
