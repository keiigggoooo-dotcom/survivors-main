import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import vm from "node:vm";
import {createLedger} from "./fixtures/guild-war-ledger.mjs";
import {warLoadout} from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-loadout.js";
import {WAR_ATTRIBUTES,freshBuild,warBaseStats,warBudget,warBuild,warSpent,warStatCost,warStats,expeditionMaxHp}
  from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";

const job="swordsman",profile={name:"騎士",look:{job,gender:"m"}};
const member={guild:"test",name:"攻方",seat:"guest",emblem:3};
const novice={id:"first",level:1,stats:{...warBaseStats(),str:9,agi:9,vit:9}};
const veteran={id:"other",level:90,stats:{str:80,agi:54,vit:46,int:12,dex:38,luk:20}};

test("war matches native character point costs and budgets at every level",()=>{
  const game=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js",import.meta.url),"utf8");
  const native=vm.createContext({HP:WAR_ATTRIBUTES.map(id=>({id})),nU:1,iU:48});
  for(const fn of ["NP","lU","dU","cU"]){
    vm.runInContext(game.match(new RegExp("function "+fn+"\\([^]*?\\}(?=function)"))[0],native);
  }
  for(let n=1;n<=99;n++){
    assert.equal(warBudget(n),native.dU(n));
    assert.equal(warStatCost(n),native.NP(n));
    const stats=warBaseStats(n);
    assert.equal(warBudget(n)-warSpent(stats),native.cU(n,stats));
  }
  assert.deepEqual([1,50,99].map(warBudget),[48,420,1273]);
});

test("copy only allocated stats, keep unused points, and reject over-budget or malformed packets",()=>{
  const hero={...novice,jobLevel:50,stats:{...novice.stats,hp:9999}};
  const kit=freshBuild(job,hero);
  assert.equal(kit.level,1);
  assert.deepEqual(kit.stats,novice.stats);
  assert.equal(warSpent(kit.stats),48);
  const arena=createLedger({now:()=>100});
  const forged={...kit,stats:{...kit.stats,vit:10}};
  assert.equal(arena.join(member,profile,forged,0).error,"build");
  assert.ok(warBuild(job,{...forged,level:2}));
  for(const level of [null,undefined,0,100,2.5,"99"])assert.equal(warBuild(job,{...kit,level}),null);
  for(const stats of [null,undefined,{},[],{...kit.stats,hp:0},...[-1,0,100,2.5,"3"].map(str=>({...kit.stats,str}))])
    assert.equal(warBuild(job,{...kit,stats}),null);
  kit.stats.str=1;
  assert.equal(hero.stats.str,9);
  assert.equal(warBudget(kit.level)-warSpent(kit.stats),16);
});

test("draft and named builds copy independently, follow character level, and keep unaffordable records",()=>{
  const data=new Map(),storage=()=>({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)});
  const open=hero=>warLoadout("test",job,storage,"m",hero);
  const kit=freshBuild(job,veteran),memory=open(veteran);
  memory.save(kit);
  const updated={...veteran,level:91,stats:{...veteran.stats,str:81}};
  assert.deepEqual(open(updated).read().build.stats,updated.stats);
  kit.stats.str=85;
  memory.saveRecord(2,"攻城",kit);
  memory.save(kit,123);
  kit.stats.str=1;
  assert.equal(open(updated).read().build.level,91);
  assert.equal(open(updated).read().build.stats.str,85);
  assert.equal(open(updated).readRecord(2).build.level,91);
  assert.equal(open(novice).read().start,null);
  assert.deepEqual(open(novice).read().build.stats,novice.stats);
  assert.equal(open(novice).readRecord(2).overBudget,true);
  assert.throws(()=>open(novice).saveRecord(2,"bad",kit));
  assert.equal(open(veteran).readRecord(2).build.stats.str,85);
  const {stats,level,...legacy}=kit;
  const old=warLoadout("old",job,()=>({getItem:()=>JSON.stringify({build:legacy,name:"舊版",at:123})}),"m",novice);
  assert.deepEqual(old.read().build.stats,novice.stats);
  assert.deepEqual(old.readRecord(1).build.stats,novice.stats);
  assert.equal(warBuild(job,legacy),null);
});

test("guild war HP follows the job and its advancement",()=>{
  const hp=(job,advancedJob)=>warStats(job,{...freshBuild(job,{level:99,stats:{...warBaseStats(1),vit:99}}),advancedJob}).mhp;
  // Job HP, issued gear HP, then 2% per VIT. Advancing adds 25% to the job's part.
  assert.deepEqual([hp("crusader"),hp("wizard"),hp("rogue")],[(380+260)*2.98,(205+120)*2.98,205*2.98].map(Math.round));
  assert.deepEqual([hp("crusader","paladin"),hp("rogue","stalker")],[1415+260*2.98,763].map(Math.round));
  // A percent bonus gives the same share before and after advancing, whatever the VIT.
  for(const vit of [0,69])for(const advancedHp of [false,true]){
    const kit={jobHp:360,advancedHp,vit,maxHp:200};
    assert.ok(Math.abs(expeditionMaxHp({...kit,maxHpPct:.2})/expeditionMaxHp(kit)-1.2)<1e-9);
  }
});

test("server applies attributes once and locks the allocation during reconnect and restart",t=>{
  const dir=mkdtempSync(join(tmpdir(),"war-stats-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const opts={now:()=>1000,file:join(dir,"war.json")};
  const raw=freshBuild(job,novice),kit=freshBuild(job,veteran);
  const a=warStats(job,raw),b=warStats(job,kit);
  // Swordsman 130 HP plus 260 from the issued gear, 2% per VIT as on an expedition.
  assert.deepEqual([a.mhp,b.mhp],[9,46].map(vit=>Math.round((130+260)*(1+.02*vit))));
  assert.equal(b.attack-a.attack,2*(80-9+38-1));
  const arena=createLedger(opts),{id,spawn}=arena.join(member,profile,kit,0);
  assert.equal(spawn[3],b.mhp);
  assert.equal(arena.join(member,profile,raw,0).error,"locked");
  const reordered=Object.fromEntries(Object.entries(kit.stats).reverse());
  assert.equal(arena.join(member,profile,{...kit,stats:reordered},0,true).id,id);
  arena.save();
  const restored=createLedger(opts);
  assert.equal(restored.join(member,profile,raw,0,true).error,"locked");
  assert.equal(restored.join(member,profile,kit,0,true).id,id);
  assert.deepEqual(restored.player(id).build.stats,veteran.stats);
  const snapshot=JSON.parse(readFileSync(opts.file,"utf8")),seat=snapshot.seats[0][1];
  delete seat.build.level;
  delete seat.build.stats;
  seat.hp=seat.mhp/2;
  writeFileSync(opts.file,JSON.stringify(snapshot));
  const legacy=createLedger(opts);
  assert.equal(legacy.join(member,profile,raw,0).id,id);
  assert.equal(legacy.player(id).hp,a.mhp/2);
});
