import {createGuildWar} from "../server/guild-war.mjs";
import {createLedger} from "./fixtures/guild-war-ledger.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {createPartyServer} from "../server/party-server.mjs";
import {defaults,nextSlot,currentSlot,validRules} from "../server/guild-war-settings.mjs";
import {HOUR,WAR_PROTOCOL,freshBuild,warBaseStats} from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {WebSocket} from "ws";
import {on,once} from "node:events";

const owner={id:"home",name:"城主",emblem:1};
const hero={name:"訪客",look:{job:"swordsman",gender:"m"}};
const visitor={name:"攻方",guild:"away",seat:"guest",emblem:3};
const build={...freshBuild("swordsman",{level:60,stats:warBaseStats(30)}),skills:["bash","magnum","sword_dance","shield_bash"]};
const read=arena=>arena.manage("operator",{mode:"read"});
function change(arena,patch,mode="now",due){
  const state=read(arena);
  const result=arena.manage("operator",{mode,due,version:state.version,confirmCancel:state.start,rules:{...state.rules,...patch}});
  assert.ok(!result.error,result.error);
  return result;
}
function journal(t,getArena){
  const folder=mkdtempSync(join(tmpdir(),"war-control-"));
  t.after(()=>{try{getArena().close();}finally{rmSync(folder,{recursive:true,force:true});}});
  return join(folder,"war.json");
}
test("Taipei schedule supports daily, weekend, midnight crossings and anchored repetition",()=>{
  const weekend={...defaults,schedule:"weekly",days:65,startMinute:23*60+30,duration:120};
  const friday=Date.parse("2026-12-18T23:31:00+08:00");
  const sat=Date.parse("2026-12-19T23:30:00+08:00");
  assert.equal(nextSlot(weekend,friday),sat);
  assert.equal(currentSlot(weekend,sat+HOUR),sat);
  assert.equal(currentSlot(weekend,sat+2*HOUR),null);
  assert.equal(nextSlot(weekend,sat+2*HOUR),sat+24*HOUR);
  assert.equal(nextSlot({...defaults,interval:120,startMinute:30},sat),sat+HOUR);
  assert.equal(nextSlot({...defaults,enabled:false},sat),null);
  for(const patch of [{hp:0},{hp:1.5},{days:0},{regenInterval:0},{pvp:101},{pvp:100.001},{pvp:-.5},{pvp:1.2345},{pvp:Infinity},{pvp:"1.5"},{pvp:null},{pvp:NaN},{pvpBurst:0},{pvpRefill:1.5},{pvpBurst:undefined},{duration:61},{opening:-1},{respawnMax:3},{extra:true}])
    assert.ok(!validRules({...defaults,...patch}));
});
test("live edits keep health ratio, build, seat and capture sequence and update future healing",t=>{
  let now=HOUR+5000;
  const arena=createLedger({owner,now:()=>now});t.after(()=>arena.close());
  const seat=arena.join(visitor,hero,build,HOUR);
  arena.resolve(seat.id,{t:"native",seq:1,life:1,hits:[[0,2500,0]]});
  const before=arena.status();
  assert.equal(before.metal,defaults.hp-2500);
  change(arena,{hp:defaults.hp*2,opening:4,regenDelay:1,regenInterval:1,regenPercent:1,pvp:0});
  const state=arena.status();
  assert.equal(state.start,HOUR);
  assert.equal(state.metal,before.metal*2);
  assert.equal(state.epoch,0);
  assert.equal(state.rows[0].captures,4);
  assert.equal(arena.tick().entities.filter(e=>e[0]>0).length,1);
  now+=2000;assert.equal(arena.status().metal,state.metal+state.maxMetal*.01);
  assert.equal(arena.join(visitor,hero,build,HOUR,true).id,seat.id);
  assert.equal(arena.tick().maxMetal,state.maxMetal);
});
test("the PvP ratio, player cap and refill change during a live battle without touching the metal",t=>{
  let now=HOUR+5000;
  const arena=createLedger({owner,now:()=>now,random:()=>.5});t.after(()=>arena.close());
  const a=arena.join(visitor,hero,build,HOUR);
  // Enough HP to survive every blow below.
  const tank={...build,level:99,stats:{...warBaseStats(1),vit:99}};
  const b=arena.join({name:"第三方",guild:"third",seat:"third",emblem:4},hero,tank,HOUR);
  for(const p of [a,b])arena.control(p.id,{t:"native",life:1,seq:1});
  now+=2300;
  const hit=(target,amount)=>{
    arena.blow(a.id,[[target,amount,target?1:0]]);
    return arena.tick().events.filter(e=>["hurt","impact"].includes(e.kind)).reduce((n,e)=>n+e.amount,0);
  };
  assert.deepEqual([defaults.pvp,defaults.pvpBurst,defaults.pvpRefill],[3,400,200]);
  assert.equal(hit(b.id,5000),150);
  assert.equal(hit(b.id,50000),250,"only the rest of the 400 allowance");
  change(arena,{pvpBurst:100,pvpRefill:50});
  now+=1000;assert.equal(hit(b.id,50000),50);
  now+=9000;assert.equal(hit(b.id,50000),100);
  change(arena,{pvp:10,pvpBurst:1000,pvpRefill:500});
  now+=1000;assert.equal(hit(b.id,2000),200);
  assert.equal(hit(b.id,50000),300);
  assert.equal(hit(0,50000),3000);
  now+=1000;assert.equal(hit(0,50000),1500);
  assert.equal(arena.status().start,HOUR);
});
test("the PvP ratio takes up to three decimals, applies them live and keeps them after a restart",t=>{
  for(let n=0;n<=100000;n++){
    // The same number the admin page reads from its input.
    const pvp=Number((n/1000).toFixed(3));
    if(!validRules({...defaults,pvp}))assert.fail(String(pvp));
  }
  let now=HOUR+5000;
  const file=journal(t,()=>arena),opts={owner,file,now:()=>now,random:()=>.5};
  let arena=createLedger(opts);
  const a=arena.join(visitor,hero,build,HOUR);
  const b=arena.join({name:"第三方",guild:"third",seat:"third",emblem:4},hero,build,HOUR);
  for(const p of [a,b])arena.control(p.id,{t:"native",life:1,seq:1});
  now+=2300;
  const hit=amount=>{
    arena.blow(a.id,[[b.id,amount,1]]);
    return arena.tick().events.filter(e=>e.kind==="hurt").reduce((n,e)=>n+e.amount,0);
  };
  assert.equal(read(arena).pvpStep,.001);
  change(arena,{pvp:1.5});
  assert.equal(hit(4000),60);
  change(arena,{pvp:.125});
  assert.equal(hit(16000),20);
  arena.close();
  arena=createLedger(opts);
  assert.equal(read(arena).rules.pvp,.125);
});
test("a slowly refilling player cap is not forgotten after a pause",t=>{
  let now=HOUR+5000;
  const arena=createLedger({owner,now:()=>now,random:()=>.5,initial:{...defaults,pvpBurst:200,pvpRefill:10}});
  t.after(()=>arena.close());
  const a=arena.join(visitor,hero,build,HOUR);
  const b=arena.join({name:"第三方",guild:"third",seat:"third",emblem:4},hero,build,HOUR);
  for(const p of [a,b])arena.control(p.id,{t:"native",life:1,seq:1});
  now+=2300;
  const hit=()=>{
    arena.blow(a.id,[[b.id,50000,1]]);
    return arena.tick().events.filter(e=>e.kind==="hurt").reduce((n,e)=>n+e.amount,0);
  };
  assert.equal(hit(),200);
  for(let i=0;i<8;i++){now+=1000;arena.tick();}
  assert.equal(hit(),80);
});
test("snapshots, queued edits and logged commands from before the player cap keep custom ratios",t=>{
  const file=journal(t,()=>arena);
  const opts={owner,file,now:()=>HOUR+5000};
  const old=(r,pvp)=>{delete r.pvpBurst;delete r.pvpRefill;r.pvp=pvp;};
  let arena=createGuildWar(opts);
  change(arena,{hold:9},"next");
  change(arena,{hold:7},"at",HOUR*3);
  arena.close();
  const saved=JSON.parse(readFileSync(file,"utf8"));
  old(saved.control.rules,10);old(saved.control.queue[0].rules,10);old(saved.control.queue[1].rules,25);
  writeFileSync(file,JSON.stringify(saved));
  arena=createGuildWar(opts);
  const caps=r=>[r.pvp,r.pvpBurst,r.pvpRefill];
  let state=read(arena);
  assert.deepEqual([state.rules,...state.queue.map(q=>q.rules)].map(caps),[[3,400,200],[3,400,200],[25,400,200]]);
  // Setting 10% again is a choice, not the old default.
  change(arena,{pvp:10,pvpBurst:500});
  arena.close();arena=createGuildWar(opts);
  assert.deepEqual(caps(read(arena).rules),[10,500,200]);
  // An admin page from before the update does not know the two fields.
  state=read(arena);
  const {pvpBurst,pvpRefill,...known}=state.rules;
  const result=arena.manage("operator",{mode:"now",version:state.version,rules:{...known,hold:6}});
  assert.ok(!result.error,result.error);
  assert.deepEqual([result.rules.hold,...caps(result.rules)],[6,10,500,200]);
});
test("old default HP upgrades once, preserving crystal bonuses, remaining health and scheduled overrides",t=>{
  const file=journal(t,()=>arena);
  const opts={owner,file,now:()=>HOUR+5000};
  let arena=createGuildWar(opts);
  change(arena,{hp:142000});
  arena.reinforce(owner.id,{crystal_hp:1});
  change(arena,{hold:9},"next");
  change(arena,{hp:212000},"at",HOUR*3);
  arena.close();
  const saved=JSON.parse(readFileSync(file,"utf8"));
  delete saved.control.defaultHp;
  saved.round.hp=saved.maxMetal/2;
  writeFileSync(file,JSON.stringify(saved));

  arena=createGuildWar(opts);
  const state=read(arena);
  assert.equal(state.rules.hp,182000);
  assert.equal(arena.status().maxMetal,200200);
  assert.equal(arena.status().metal,100100);
  assert.deepEqual(state.queue.map(q=>[q.rules.hp,q.rules.hold]),[[182000,9],[212000,5]]);
  assert.equal(state.history[1].rules.hp,142000);
  change(arena,{hp:142000});
  arena.close();
  arena=createGuildWar(opts);
  assert.equal(read(arena).rules.hp,142000);
  assert.equal(arena.status().metal,78100);
});
test("legacy replay upgrades scheduled default HP without overwriting a custom live maximum",t=>{
  const file=journal(t,()=>arena);
  const opts={file,now:()=>HOUR+5000};
  let arena=createGuildWar(opts);
  change(arena,{hp:212000});
  const saved=JSON.parse(readFileSync(file,"utf8"));
  delete saved.control.defaultHp;
  change(arena,{hp:142000},"next");
  arena.close();
  // The pending command reached SQLite just before the old process stopped.
  writeFileSync(file,JSON.stringify(saved));
  arena=createGuildWar(opts);
  assert.equal(arena.status().maxMetal,212000);
  assert.equal(read(arena).queue[0].rules.hp,182000);
});
test("castle merit is independent of configurable opening and defense ranking points",async t=>{
  let now=HOUR+100;
  const reports=[];
  const arena=createGuildWar({owner,now:()=>now,reportProgress:report=>reports.push(report)});
  t.after(()=>arena.close());
  for(const [opening,hold] of [[4,19],[1,0]]){
    const {start,end}=change(arena,{opening,hold});
    assert.equal(arena.rank()[0].merit,0);
    now=end;
    const done=arena.status().previous;
    assert.equal(done.rows[0].score,opening+hold);
    assert.equal(done.rows[0].merit,100);
    assert.equal(done.rows[0].winnerMerit,100);
    assert.equal(arena.rank()[0].merit,0);
    await arena.flushProgress();
    assert.deepEqual(reports.pop(),{guild:owner.id,start,captures:0,kills:0,settled:true,winner:true});
  }
});
test("a manually scheduled battle pays XP only for real breaks regardless of live opening credits",async t=>{
  let now=HOUR+12345;
  const reports=[];
  const arena=createLedger({owner,now:()=>now,reportProgress:r=>reports.push(r)});
  t.after(()=>arena.close());
  change(arena,{enabled:false});
  const start=++now;
  change(arena,{enabled:true,schedule:"manual",hp:100,opening:4,protection:0});
  assert.deepEqual(arena.join(visitor,hero,build,start),{error:"defender_priority",retryAfterMs:5000});
  now+=5000;
  const away=arena.join(visitor,hero,build,start);
  arena.resolve(away.id,{t:"native",seq:1,life:1,hits:[[0,100,0]]});
  await arena.flushProgress();
  assert.deepEqual(reports,[{guild:"away",start,captures:1,kills:0}]);
  now+=5000;
  change(arena,{opening:9});
  assert.equal(arena.status().attackersEnterAt,now+5000);
  now+=5000;
  const home=arena.join({...owner,seat:"member",guild:owner.id},hero,build,start);
  arena.resolve(home.id,{t:"native",seq:1,life:1,hits:[[0,100,1]]});
  await arena.flushProgress();
  assert.equal(arena.rank().find(r=>r.id===owner.id).captures,10);
  assert.equal(arena.rank().find(r=>r.id===owner.id).merit,5);
  assert.deepEqual(reports[1],{guild:"home",start,captures:1,kills:0});
  change(arena,{enabled:false});
  await arena.flushProgress();
  assert.equal(reports.length,2,"cancelled battles do not settle merit");
});
test("cancel a live siege without awarding the holder, dropping the previous result or archiving the void round",t=>{
  const file=journal(t,()=>arena);
  let now=HOUR+200;
  let arena=createLedger({owner,now:()=>now,file});
  now=HOUR*2+5000;
  const previous=arena.status().previous;
  const events=[];arena.subscribe(e=>events.push(e));
  change(arena,{hp:100});
  const seat=arena.join(visitor,hero,build,HOUR*2);
  arena.resolve(seat.id,{t:"native",seq:1,life:1,hits:[[0,100,0]]});
  const status=arena.status();
  assert.equal(status.holder,"away");
  assert.equal(arena.manage("operator",{mode:"now",version:read(arena).version,rules:{...defaults,enabled:false}}).error,"confirm_cancel");
  const closed=change(arena,{enabled:false});
  assert.equal(closed.open,false);
  assert.equal(arena.status().owner.id,"home");
  assert.equal(arena.status().cancelledStart,HOUR*2);
  assert.equal(arena.history.list().total,1);
  assert.deepEqual(arena.status().previous,previous);
  assert.deepEqual(events.map(e=>e.kind),["capture","cancel"]);
  assert.equal(arena.roster().length,0);
  assert.equal(arena.join(visitor,hero,build,HOUR*2,true).error,"closed");
  now+=4*HOUR;
  assert.equal(arena.status().open,false);
  arena.close();
  arena=createLedger({file,now:()=>now});
  assert.equal(arena.status().open,false);
  assert.equal(arena.history.list().total,1);
  assert.equal(change(arena,{enabled:true,schedule:"manual",duration:12}).end,now+720000);
  const start=now;now+=720000;
  assert.equal(arena.status().open,false);
  assert.equal(arena.history.detail(start).end,now);
  assert.equal(arena.history.detail(HOUR*2),null);
});
test("next round settles with original rules, scheduled changes survive restart and never change archived winners",t=>{
  let now=HOUR+123;
  const file=journal(t,()=>arena);
  let arena=createGuildWar({owner,file,now:()=>now});
  const state=change(arena,{hold:9,opening:3,hp:75000,duration:30},"next");
  assert.equal(state.queue[0].effectiveAt,HOUR*2);
  assert.equal(state.rules.hold,5);
  change(arena,{hold:10,hp:123000,duration:30},"at",HOUR*2+60000);
  arena.close();
  arena=createGuildWar({file,now:()=>now});
  now=HOUR*2;
  assert.equal(arena.status().previous.rows[0].score,6);
  assert.equal(arena.status().rows[0].captures,3);
  assert.equal(arena.status().maxMetal,75000);
  now+=60000;
  assert.equal(arena.status().maxMetal,123000);
  assert.equal(arena.status().rows[0].captures,1);
  now=HOUR*2.5;
  assert.equal(arena.status().open,false);
  assert.equal(arena.status().nextStart,HOUR*3);
  assert.equal(arena.history.detail(HOUR*2).rows[0].score,11);
  now=HOUR*3;assert.equal(arena.status().open,true);
  change(arena,{enabled:false},"next");
  now+=HOUR/2;
  assert.equal(arena.status().open,false);
  assert.equal(arena.history.list().total,3);
  assert.equal(arena.history.detail(HOUR).winner.name,owner.name);
});
test("scheduled closure, cancellation, restoration and command replay preserve the ledger",t=>{
  let now=2*HOUR;
  const file=journal(t,()=>arena);
  let arena=createGuildWar({file,owner,now:()=>now});
  arena.save();
  const before=readFileSync(file);
  const pending=change(arena,{enabled:false},"at",now+60000);
  assert.equal(arena.manage("operator",{mode:"cancel",version:"old",target:pending.queue[0].id}).error,"changed");
  const cancelled=arena.manage("operator",{mode:"cancel",version:pending.version,target:pending.queue[0].id});
  assert.equal(cancelled.queue.length,0);
  now+=60000;assert.equal(arena.status().open,true);
  change(arena,{enabled:false},"at",now+120000);
  arena.close();
  writeFileSync(file,before);
  arena=createGuildWar({file,owner,now:()=>now});
  assert.equal(read(arena).queue.length,1);
  now+=120000;assert.equal(arena.status().open,false);
  assert.equal(arena.history.list().total,0);
  change(arena,read(arena).history[0].prior);
  assert.equal(arena.status().open,true);
  assert.equal(read(arena).history.length,4);
});
test("one-time control tickets fence off ordinary game origins; live edits keep a socket and closure cancels it",{timeout:12000},async t=>{
  let now=HOUR+5000;
  const arena=createGuildWar({owner,now:()=>now});
  const tickets=new Set(),origin="https://ops.example.test";
  const app=createPartyServer({guildWar:{arena,redeem:()=>visitor,adminOrigin:origin,redeemAdmin:token=>tickets.delete(token)?"real-admin":null}});
  const base=await app.listen();t.after(()=>app.close());
  const post=(payload,source=origin)=>fetch(base+"/guild-war/control",{method:"POST",headers:{"content-type":"application/json",origin:source},body:JSON.stringify(payload)});
  const ticket=()=>{const id=randomUUID();tickets.add(id);return id;};
  assert.equal((await post({pass:ticket(),mode:"read"},"https://game.invalid")).status,403);
  const pass=ticket();
  const state=await (await post({mode:"read",pass})).json();
  assert.ok(state.open);
  assert.equal((await post({mode:"read",pass})).status,403);
  const socket=new WebSocket(base.replace("http:","ws:")+"/guild-war/socket",{origin:"http://localhost:8214"});
  const events=on(socket,"message",{signal:t.signal});
  const packet=async type=>{for(;;){const p=JSON.parse((await events.next()).value[0]);if(p.t===type)return p;}};
  await once(socket,"open");
  socket.send(JSON.stringify({t:"join",v:WAR_PROTOCOL,start:state.start,profile:hero,build,token:randomUUID()}));
  await packet("welcome");
  const edited=await (await post({pass:ticket(),mode:"now",rules:{...state.rules,hp:71000},version:state.version})).json();
  assert.equal(edited.history[0].actor,"real-admin");
  while((await packet("frame")).maxMetal!==71000){}
  assert.equal(socket.readyState,WebSocket.OPEN);
  const closed=await post({pass:ticket(),mode:"now",version:edited.version,rules:{...edited.rules,enabled:false},confirmCancel:edited.start});
  assert.equal(closed.status,200);
  assert.equal((await packet("cancelled")).t,"cancelled");
  assert.equal(arena.history.list().total,0);
});
