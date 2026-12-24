import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {createWorldBoss} from "../server/world-boss.mjs";
import {createPartyServer} from "../server/party-server.mjs";
import {bossWindow,initialBossRules,validBossRules} from "../server/world-boss-settings.mjs";
import {defaultLoot} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js";
import {createWorldBossRun,worldBossTickerText,worldBossNoticeText,worldBossPanelHtml,worldBossPrizesHtml,worldBossRewardName,nameBossGear} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss.js";

const noon=Date.parse("2026-12-18T12:00:00+08:00"), minute=60000;
const user={key:"anon:player-1234567890123456",name:"夏月",job:"knight",run:"test-hero-100"};
const read=boss=>boss.manage("operator",{mode:"read"});
function set(boss,patch,mode="now",due=null){
  const s=read(boss);
  const answer=boss.manage("operator",{mode,due,rules:{...s.rules,...patch},version:s.version,confirmCancel:s.event?.id});
  assert.equal(answer.error,undefined);
  return answer;
}
function fileFor(t){
  const folder=mkdtempSync(join(tmpdir(),"boss-live-"));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  return join(folder,"world-boss.json");
}
test("fixed HP scales the live pool but preserves identity, contribution, report timing and receipts",()=>{
  let now=noon+302000;
  const boss=createWorldBoss({now:()=>now,firstPool:100000});
  const eventId=boss.view().event.id;
  const hit={...user,seq:1,eventId,points:1000};
  assert.equal(boss.report(hit).accepted,600);
  set(boss,{auto:false,hp:200000});
  const current=boss.view(user.key);
  assert.equal(current.event.id,eventId);
  assert.deepEqual([current.event.left,current.event.max,current.me.points,current.me.pooled],[198800,200000,600,600]);
  assert.equal(boss.report(hit).reason,"duplicate");
  assert.equal(boss.report({...hit,seq:2}).accepted,0);
  assert.ok(!("history" in current||"rules" in current||"queue" in current));
  now+=60*minute;
  assert.equal(boss.view().event.max,200000);
  set(boss,{auto:true});
  assert.equal(boss.view().event.max,200000);
  boss.report({...user,seq:1,points:1000});
  now+=60*minute;
  assert.ok(boss.view().event.max<200000);
});

test("cancel ends a hunt without a ranking, victory, escape settlement or reward even after restart",t=>{
  let now=noon+minute;
  const file=fileFor(t);
  let boss=createWorldBoss({file,now:()=>now,firstPool:90000});
  const notices=[];
  boss.subscribe((type,data)=>notices.push({type,...data}));
  boss.report({...user,seq:1,points:500});
  const s=read(boss);
  const close={mode:"now",rules:{...s.rules,enabled:false},version:s.version};
  assert.equal(boss.manage("operator",close).error,"confirm_cancel");
  assert.equal(boss.view().active,true);
  set(boss,{enabled:false});
  assert.equal(read(boss).event.result,"cancelled");
  assert.equal(boss.pool,90000);
  assert.equal(boss.report({...user,seq:1,points:500,eventId:s.event.id}).reason,"closed");
  assert.equal(boss.claimRankReward({...user,eventId:s.event.id,claimId:randomUUID()}).status,"ineligible");
  assert.deepEqual(notices.map(n=>n.type),["open","cancelled"]);
  const text=(es,en,zh)=>zh;
  assert.match(worldBossNoticeText(notices.at(-1),text),/不列入戰績/);
  assert.match(worldBossTickerText(boss.view(),now,text),/已取消/);
  assert.match(worldBossPanelHtml(boss.view(),{text,escape:x=>x,now}),/已取消/);
  assert.deepEqual(boss.view().event.top,[]);
  assert.equal(boss.view().event.lastHit,null);
  assert.equal(JSON.parse(readFileSync(file)).event.players.length,0);
  boss.history?.close();
  now+=24*60*minute;
  boss=createWorldBoss({now:()=>now,file});
  assert.equal(boss.view().active,false);
  assert.equal(boss.view().next,null);
  assert.equal(boss.view().event.cancelled,true);
  if(boss.history)assert.equal(boss.history.list(20,0).total,0);
  set(boss,{enabled:true,schedule:"manual",duration:20});
  assert.equal(boss.view().active,true);
  const fresh=boss.view().event.id;
  assert.notEqual(fresh,s.event.id);
  assert.equal(boss.report({...user,seq:2,eventId:s.event.id,points:200}).reason,"closed");
  now+=20*minute;
  assert.equal(boss.view().active,false);
  assert.equal(boss.view().event.result,"escaped");
  assert.equal(boss.view().next,null);
  if(boss.history)assert.equal(boss.history.list(20,0).total,1);
  boss.history?.close();
});

test("a completed hunt and previously earned rewards survive disabling",()=>{
  const boss=createWorldBoss({now:()=>noon+2000,firstPool:400,random:()=>.25});
  const hit={...user,seq:1,points:500,eventId:boss.view().event.id};
  const won=boss.report(hit);
  assert.ok(won.lastHitReward);
  set(boss,{enabled:false});
  assert.equal(boss.view().event.result,"defeated");
  assert.equal(boss.report(hit).lastHitReward,won.lastHitReward);
  assert.equal(boss.claimRankReward({...hit,claimId:randomUUID()}).status,"granted");
});

test("next and timed changes persist, reject stale controls and respect the old result at cutoff",t=>{
  const file=fileFor(t);
  let now=noon+200;
  let boss=createWorldBoss({file,now:()=>now});
  const original=read(boss);
  const queued=set(boss,{auto:false,hp:500000},"next");
  assert.equal(queued.queue[0].effectiveAt,noon+30*minute);
  assert.equal(boss.view().event.max,90000);
  assert.equal(boss.manage("operator",{mode:"cancel",target:queued.queue[0].id,version:original.version}).error,"changed");
  set(boss,{enabled:false},"at",noon+65*minute);
  boss.history?.close();
  boss=createWorldBoss({file,now:()=>now});
  assert.equal(read(boss).queue.length,2);
  now=noon+30*minute;
  assert.equal(boss.view().event.result,"escaped");
  assert.equal(boss.view().event.max,90000);
  now=noon+60*minute;
  assert.equal(boss.view().event.max,500000);
  now+=5*minute;
  assert.equal(boss.view().event.cancelled,true);
  assert.equal(read(boss).queue.length,0);
  assert.equal(read(boss).history.length,2);
  assert.equal(boss.view().next,null);
  const next=set(boss,{enabled:true},"at",now+30*minute);
  assert.equal(boss.manage("operator",{mode:"cancel",target:next.queue[0].id,version:next.version}).queue.length,0);
  now+=60*minute;
  assert.equal(boss.view().active,false);
  boss.history?.close();
});

test("Taiwan multi-slot schedules validate weekends, midnight and overlapping windows",()=>{
  const r={...initialBossRules(["12:00","23:30"],60,200000),days:65};
  assert.ok(validBossRules(r));
  for(const invalid of [{days:0},{duration:0},{times:["24:10"]},{times:[]},{times:["12:00","12:01"]},
    {times:["23:30","00:15"]},{hp:0},{hp:1.5},{auto:1},{schedule:"repeat",interval:15},{other:1}]){
    assert.ok(!validBossRules({...r,...invalid}));
  }
  assert.equal(bossWindow(noon,r).next.startsAt,noon+24*60*minute);
  assert.equal(bossWindow(noon+36*60*minute,r).current.startsAt,noon+(36*60-30)*minute);
  assert.equal(bossWindow(noon+36*60*minute,r).next.startsAt,noon+48*60*minute);
});

test("admin HTTP endpoint consumes one-use passes without restarting or changing guild wars",async t=>{
  const boss=createWorldBoss({now:()=>noon});
  const keys=new Set(),origin="https://admin.example.test";
  const ticket=()=>{const id=randomUUID();keys.add(id);return id;};
  const {createGuildWar}=await import("../server/guild-war.mjs");
  const arena=createGuildWar({now:()=>noon});
  const app=createPartyServer({worldBoss:boss,guildWar:{arena,adminOrigin:origin,redeemAdmin:id=>keys.delete(id)?"operator":null}});
  t.after(()=>app.close());
  const url=await app.listen();
  const post=(data,source=origin)=>fetch(url+"/world-boss/control",{method:"POST",headers:{origin:source,"content-type":"application/json"},body:JSON.stringify(data)});
  const pass=ticket();
  assert.equal((await post({pass,mode:"read"},"https://elsewhere.invalid")).status,403);
  const state=await (await post({mode:"read",pass})).json();
  assert.equal((await post({mode:"read",pass})).status,403);
  const changed=await post({mode:"now",version:state.version,rules:{...state.rules,hp:750000,auto:false},pass:ticket()});
  assert.equal(changed.status,200);
  const current=await (await fetch(url+"/world-boss")).json();
  assert.equal(current.event.max,750000);
  assert.equal(current.active,true);
  assert.equal(arena.manage("operator",{mode:"read"}).history.length,0);
  assert.ok(!JSON.stringify(current).includes("operator"));
  assert.equal((await post({mode:"now",version:state.version,rules:state.rules,pass:ticket()})).status,409);
});

test("scheduled reopening waits for a whole slot and never backdates a fight",()=>{
  let now=noon+35*minute;
  const boss=createWorldBoss({now:()=>now});
  set(boss,{enabled:false});
  const opening=set(boss,{enabled:true},"at",noon+65*minute);
  assert.equal(opening.nextStart,noon+120*minute);
  now=noon+65*minute;
  assert.equal(boss.view().active,false);
  assert.equal(boss.view().next,noon+120*minute);
  now=noon+120*minute;
  assert.equal(boss.view().active,true);
  const oldId=boss.view().event.id;
  set(boss,{enabled:false});
  assert.equal(set(boss,{enabled:true}).open,false);
  assert.equal(boss.view().event.id,oldId);
  assert.equal(boss.view().event.cancelled,true);
});

test("a failed settings write keeps the live hunt and its contributions intact",t=>{
  const file=join(fileFor(t),"missing","world-boss.json");
  const boss=createWorldBoss({now:()=>noon+2*minute,file});
  boss.report({...user,seq:1,points:500});
  const before=read(boss);
  const close={mode:"now",version:before.version,rules:{...before.rules,enabled:false},confirmCancel:before.event.id};
  assert.equal(boss.manage("operator",close).error,"unavailable");
  assert.deepEqual(read(boss),before);
  assert.equal(boss.view(user.key).me.points,500);
  boss.history?.close();
});

const zh=(es,en,tw)=>tw;
const panel=state=>worldBossPanelHtml(state,{text:zh,escape:value=>String(value).replaceAll("<","&lt;")});

test("players see the effective weekly schedule, never pending HP, staff or cancelled commands",t=>{
  let now=noon+40*minute;
  const file=fileFor(t);
  const launch=()=>createWorldBoss({now:()=>now,file});
  let boss=launch();
  const hpOnly=set(boss,{auto:false,hp:987654},"at",now+minute);
  assert.deepEqual(boss.view().scheduleChanges,[]);
  const late=set(boss,{schedule:"weekly",days:127,times:["23:00","19:30"],duration:40},"next");
  const change={mode:"next",effectiveAt:noon+60*minute,enabled:true,schedule:"weekly",days:127,times:["19:30","23:00"],duration:40};
  const state=boss.view();
  assert.deepEqual(state.scheduleChanges,[change]);
  assert.equal(state.next,noon+450*minute);
  assert.doesNotMatch(JSON.stringify(state),/987654|operator|prior|queue|adaptive|cursor|history/);
  assert.match(panel(state),/等待開戰.*下次出現.*19:30.*排程預告.*13:00.*19:30、23:00/);
  boss.history?.close();
  boss=launch();
  assert.deepEqual(boss.view().scheduleChanges,[change]);
  boss.manage("operator",{mode:"cancel",version:read(boss).version,target:late.queue.at(-1).id});
  assert.equal(read(boss).queue.length,hpOnly.queue.length);
  assert.equal(boss.view().next,noon+60*minute);
  assert.doesNotMatch(panel(boss.view()),/排程預告|19:30|23:00/);
  boss.history?.close();
});

test("closed views suppress old times and HP, a timed manual reopening replaces the cancelled window",()=>{
  let now=noon+minute;
  const boss=createWorldBoss({now:()=>now});
  assert.match(panel(boss.view()),/戰鬥中.*本場至.*12:30.*每小時整點/);
  set(boss,{enabled:false},"at",noon+5*minute);
  set(boss,{enabled:true,schedule:"manual",duration:20},"at",noon+10*minute);
  assert.equal(boss.view().next,noon+10*minute);
  assert.match(worldBossTickerText(boss.view(),now,zh),/副本王：皮里恩出現中.*即將關閉.*12:05/);
  now=noon+5*minute;
  const closed=boss.view();
  assert.equal(closed.disabled,true);
  assert.ok(!closed.timetable);
  assert.deepEqual(closed.scheduleChanges,[{mode:"at",effectiveAt:noon+10*minute,reopens:true,enabled:true,schedule:"manual",duration:20}]);
  assert.match(panel(closed),/已關閉.*討伐已取消.*排程預告.*12:10.*恢復開放.*手動一場/);
  assert.doesNotMatch(panel(closed),/wb-bar|每小時整點|12:30|現行時段|下次出現/);
  assert.match(worldBossTickerText(closed,now,zh),/已取消.*恢復開放.*12:10/);
  assert.equal(worldBossTickerText({disabled:true,next:now+minute},now,zh),null);
  now=noon+10*minute;
  assert.equal(boss.view().active,true);
  assert.deepEqual(boss.view().scheduleChanges,[]);
  assert.doesNotMatch(panel(boss.view()),/排程預告|已取消/);
});

test("a live duration edit shifts the preview of a next-round closure without changing the hunt",()=>{
  let now=noon+minute;
  const boss=createWorldBoss({now:()=>now});
  set(boss,{enabled:false},"next");
  set(boss,{duration:45},"at",noon+10*minute);
  const plan=boss.view();
  assert.deepEqual(plan.scheduleChanges.map(c=>c.effectiveAt),[noon+10*minute,noon+45*minute]);
  assert.deepEqual(plan.scheduleChanges[0],{mode:"at",effectiveAt:noon+10*minute,enabled:true,schedule:"repeat",startMinute:0,interval:60,duration:45});
  assert.deepEqual(plan.scheduleChanges[1],{mode:"next",effectiveAt:noon+45*minute,enabled:false});
  assert.equal(plan.next,null);
  assert.equal(plan.event.endsAt,noon+30*minute);
  now=noon+10*minute;
  assert.equal(boss.view().event.endsAt,noon+45*minute);
  now=noon+45*minute;
  assert.equal(boss.view().disabled,true);
  assert.equal(boss.view().event.result,"escaped");
  assert.doesNotMatch(panel(boss.view()),/排程預告|現行時段|wb-bar/);
});

test("public list, player status and south gate stream agree on a pending reopening",async t=>{
  const now=noon+40*minute;
  const boss=createWorldBoss({now:()=>now});
  set(boss,{enabled:false});
  set(boss,{enabled:true,schedule:"manual",auto:false,hp:888777},"at",now+10*minute);
  const app=createPartyServer({worldBoss:boss});
  t.after(()=>app.close());
  const url=(await app.listen())+"/world-boss";
  const publicView=await (await fetch(url)).json();
  const personal=await (await fetch(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({kind:"anon",id:"player-1234567890123456"})})).json();
  assert.deepEqual(personal.scheduleChanges,publicView.scheduleChanges);
  const stream=await fetch(url+"/stream",{signal:AbortSignal.timeout(5000)});
  const reader=stream.body.getReader(),decoder=new TextDecoder();
  let body="";
  try{
    while(!body.includes("event: state\ndata: "))body+=decoder.decode((await reader.read()).value);
    const state=JSON.parse(body.split("event: state\ndata: ")[1].split("\n")[0]);
    assert.equal(state.disabled,true);
    assert.deepEqual(state.change,publicView.scheduleChanges[0]);
    assert.doesNotMatch(body,/operator|queue|prior|888777|history|cursor/);
    assert.match(worldBossTickerText(state,now,zh),/恢復開放.*12:50/);
  }finally{await reader.cancel();}
});

test("strength starts at each event's own values and only valid changes are taken",()=>{
  const now=()=>noon+31*minute;
  const world=createWorldBoss({mode:"world",now}),dungeon=createWorldBoss({now});
  assert.deepEqual(world.strength,{attack:3,size:1.5,casting:1,spread:15,spreadMax:6,bar:1,rate:300});
  assert.deepEqual(dungeon.strength,{attack:1,size:1,casting:1,spread:15,spreadMax:6,bar:1,rate:300});
  assert.deepEqual(world.view().event.strength,{attack:3,size:1.5});
  set(world,{attack:650,size:200,casting:150,spread:5,spreadMax:10,bar:400});
  assert.deepEqual(world.strength,{attack:6.5,size:2,casting:1.5,spread:5,spreadMax:10,bar:4,rate:300});
  assert.deepEqual(world.view().event.strength,{attack:6.5,size:2});
  for(const bad of [{attack:9},{attack:5001},{attack:100.5},{size:251},{casting:0},{spread:0},{spreadMax:21},{bar:"400"},{crowd:1},{goal:0},{goal:121},{goal:4.5},{grow:301},{grow:-1},{shrink:91},{rateFirst:9},{rateMax:5001},{rateRamp:0},{rateFirst:301},{extra:1}]){
    const s=read(world);
    assert.equal(world.manage("operator",{mode:"now",rules:{...s.rules,...bad},version:s.version}).error,"invalid",JSON.stringify(bad));
  }
});

test("each boss follows its own target time and HP steps",()=>{
  let now=noon+minute;
  const make=options=>{const boss=createWorldBoss({now:()=>now,firstPool:50000,...options});return boss;};
  const dungeon=make({}),plain=make({});
  assert.deepEqual([read(plain).rules.goal,read(plain).rules.grow,read(plain).rules.shrink],[5,25,20]);
  set(dungeon,{goal:20,grow:60,shrink:10});
  const hunter=n=>({key:"anon:player-000000000000"+n,name:"獵人"+n,job:"knight",run:"test-hero-"+n});
  let seq=0;
  while([dungeon,plain].some(boss=>boss.view().event.result===null)){
    now+=3000;seq++;
    for(const boss of [dungeon,plain])if(boss.view().event.result===null)for(let n=1;n<=3;n++)boss.report({...hunter(n),seq,points:600});
  }
  const minutes=(dungeon.view().event.endedAt-dungeon.view().event.startsAt)/minute;
  assert.ok(minutes<4.5,"both fell early: "+minutes);
  assert.deepEqual([read(dungeon).adaptive,read(plain).adaptive],[80000,62500]);
});

test("each boss limits a hunter's damage by its own rate, from the next report on",()=>{
  let now=noon,seq=0;
  const boss=createWorldBoss({now:()=>now,firstPool:900000});
  const hit=()=>{now+=2000;const before=boss.view().event.left;
    boss.report({key:"anon:player-0000000000001",name:"獵人",job:"knight",run:"test-hero-1",seq:++seq,points:90000});
    return before-boss.view().event.left;};
  hit();
  assert.ok(Math.abs(hit()-441.6)<1.1,"220 a second at first");
  set(boss,{rateFirst:1000,rateMax:1000});
  assert.equal(boss.strength.rate,1000);
  assert.ok(Math.abs(hit()-2000)<1.1);
  set(boss,{rateFirst:50,rateMax:50});
  assert.ok(Math.abs(hit()-100)<1.1);
});

// The live service before the HP rules knew the strength but not these three.
test("rules without the HP steps keep the ones in force",()=>{
  const boss=createWorldBoss({mode:"world",now:()=>noon+31*minute});
  set(boss,{goal:8,grow:40,shrink:5});
  const s=read(boss),{goal,grow,shrink,...rules}=s.rules;
  const next=boss.manage("operator",{mode:"now",rules:{...rules,attack:450},version:s.version}).rules;
  assert.deepEqual([next.goal,next.grow,next.shrink,next.attack],[8,40,5,450]);
});

test("rules from an older dashboard or snapshot keep the strength in force",t=>{
  let now=noon+minute;
  const file=fileFor(t),strong=["attack","size","casting","spread","spreadMax","bar","crowd","goal","grow","shrink","rateFirst","rateMax","rateRamp"];
  const old=rules=>Object.fromEntries(Object.entries(rules).filter(([k])=>!strong.includes(k)));
  let boss=createWorldBoss({file,now:()=>now});
  set(boss,{attack:200});
  let s=read(boss);
  assert.equal(boss.manage("operator",{mode:"now",rules:{...old(s.rules),duration:20},version:s.version}).rules.attack,200);
  set(boss,{duration:25},"next");
  const saved=JSON.parse(readFileSync(file,"utf8")),c=saved.bossControl;
  delete c.adaptivePart;
  c.rules=old(c.rules);
  for(const job of [...c.queue,...c.history])for(const k of ["rules","prior"])if(job[k])job[k]=old(job[k]);
  writeFileSync(file,JSON.stringify(saved));
  boss=createWorldBoss({file,now:()=>now});
  s=read(boss);
  assert.deepEqual([s.rules.attack,s.rules.duration,s.adaptivePart],[100,20,50000]);
  now+=30*minute;
  assert.deepEqual([read(boss).rules.duration,boss.strength.attack],[25,1]);
});

test("a pool that grows with the hunters keeps its share, and calibrates one hunter's part",()=>{
  let now=noon+minute;
  const boss=createWorldBoss({now:()=>now,firstPool:90000});
  set(boss,{crowd:true});
  assert.equal(boss.view().event.max,90000,"the open hunt keeps its own pool");
  now=noon+60*minute;
  assert.equal(boss.view().event.max,50000);
  const run=i=>({key:"anon:player-000000000000"+i,name:"獵人"+i,job:"knight",run:"test-hero-"+i});
  let seq=0;
  const hit=(i,times=1)=>{for(let n=0;n<times;n++){now+=3000;boss.report({...run(i),seq:++seq,points:600});}};
  hit(1,3);
  assert.equal(boss.view().event.max,50000,"the first hunter is already in it");
  hit(2,2);
  assert.equal(boss.view().event.max,50000,"not yet a hunter");
  const before=boss.view().event;
  hit(2);
  const after=boss.view().event;
  assert.equal(after.max,100000);
  assert.ok(Math.abs(after.share-before.share)<.007&&after.share<before.share);
  hit(2,3);
  assert.equal(boss.view().event.max,100000,"counted once");
  // A new fixed part applies to everyone who is in.
  set(boss,{auto:false,hp:20000});
  const fixed=boss.view().event;
  assert.equal(fixed.max,40000);
  assert.ok(Math.abs(fixed.share-after.share)<.02);
  set(boss,{auto:true});
  while(boss.view().event.result===null)hit(1);
  assert.equal(boss.view().event.result,"defeated");
  const s=read(boss);
  assert.deepEqual([s.adaptivePart,s.pool,s.adaptive],[25000,25000,90000]);
  now=noon+120*minute;
  assert.equal(boss.view().event.max,25000);
});

test("a hunt with its prizes turned off gives no last hit item and no contribution reward",t=>{
  let now=noon+minute;
  const file=fileFor(t),make=()=>createWorldBoss({file,now:()=>now,firstPool:500,random:()=>.05});
  let boss=make();
  assert.equal(read(boss).rules.prizes,true);
  assert.ok(!("prizes" in boss.view().event),"nothing new on the wire while they are on");
  set(boss,{prizes:false,auto:false,hp:300});
  boss=make();
  assert.equal(boss.view().event.prizes,false,"kept over a restart");
  now+=3000;
  const eventId=boss.view().event.id,answer=boss.report({...user,seq:1,eventId,points:600});
  assert.equal(answer.lastHitReward,null);
  const {event}=boss.view();
  assert.deepEqual([event.result,event.lastHit.name,event.lastHit.reward,event.prizes],["defeated",user.name,null,false]);
  const claim=()=>boss.claimRankReward({key:user.key,run:user.run,eventId,claimId:"claim-1"}).status;
  assert.equal(claim(),"ineligible");
  // Turning them on again counts from the next hunt: this one stays without.
  set(boss,{prizes:true});
  assert.equal(boss.view().event.prizes,false);
  assert.equal(claim(),"ineligible");
  assert.deepEqual([boss.history.list(10,0).lastHitStats.draws,boss.history.list(10,0).lastHitStats.unknown],[0,0],"not a draw");
  now+=60*minute;
  assert.ok(!("prizes" in boss.view().event));
  now+=3000;
  assert.equal(boss.report({...user,seq:2,points:600}).lastHitReward,4121);
});

test("only a yes or no is taken for the prizes, and older dashboards leave them as they are",()=>{
  const boss=createWorldBoss({now:()=>noon+minute});
  set(boss,{prizes:false});
  const s=read(boss),{prizes,...older}=s.rules;
  assert.equal(boss.manage("operator",{mode:"now",rules:{...s.rules,prizes:1},version:s.version}).error,"invalid");
  assert.equal(boss.manage("operator",{mode:"now",rules:older,version:s.version}).rules.prizes,false);
});

test("the dungeon page says so when a hunt gives no prizes",()=>{
  const boss=createWorldBoss({now:()=>noon+minute}),zh=(es,en,tw)=>tw,html=()=>worldBossPanelHtml(boss.view(),{text:zh,escape:String,now:noon+minute});
  assert.doesNotMatch(html(),/不發放獎品/);
  set(boss,{prizes:false});
  assert.match(html(),/暫不發放獎品/);
});

test("a service can start with prizes off until the dashboard turns them on, and that survives a restart",()=>{
  const folder=mkdtempSync(join(tmpdir(),"boss-prizes-")),file=join(folder,"boss.json");
  let now=noon+minute;
  const start=(options={prizes:false})=>createWorldBoss({now:()=>now,file,...options});
  try{
    // A service from before the switch saved its rules without it.
    const old=start({});
    set(old,{duration:20});old.save();
    const saved=JSON.parse(readFileSync(file,"utf8"));
    delete saved.bossControl.rules.prizes;
    writeFileSync(file,JSON.stringify(saved));
    let boss=start();
    assert.deepEqual([read(boss).rules.duration,read(boss).rules.prizes],[20,false]);
    assert.deepEqual([boss.view().prizes,boss.view().event.prizes],[false,false]);
    // The page also knows between hunts.
    now=noon+40*minute;
    assert.deepEqual([boss.view().active,boss.view().prizes],[false,false]);
    set(boss,{prizes:true});boss.save();
    boss=start();
    assert.equal(read(boss).rules.prizes,true,"the dashboard's choice wins over the starting value");
    assert.ok(!("prizes" in boss.view()));
  }finally{rmSync(folder,{recursive:true,force:true});}
  assert.equal(createWorldBoss({now:()=>now,prizes:false}).view().prizes,false,"without saved rules");
});

// 1207 is a dagger no boss gives by default.
const table={card:0,burrow:25.5,gear:[[1207,1,3],[2604,0,1],[2288,3,0]]};
test("the dashboard replaces the items and chances of a hunt, which keeps those it ended with",t=>{
  let now=noon+minute,roll=.7;
  const file=fileFor(t),make=()=>createWorldBoss({file,now:()=>now,firstPool:500,random:()=>roll});
  let boss=make();
  const first=read(boss);
  assert.equal(first.rules.loot,null);
  assert.deepEqual(first.defaultLoot,{card:10,burrow:10,gear:[[2288,4,1],[2248,3,1],[2615,3,1],[2604,3,1],[1219,2,1]]});
  assert.ok(!("loot" in boss.view())&&!("loot" in boss.view().event)&&!("catalog" in first),"nothing new on the wire by default");
  const {catalog}=boss.manage("operator",{mode:"read",catalog:true});
  assert.deepEqual(catalog.find(([id])=>id===2604),[2604,"防禦手套","acc"]);
  assert.ok(catalog.length>290&&catalog.every(([id,name,slot])=>id&&name&&slot));
  set(boss,{loot:table,auto:false,hp:300});
  boss=make();
  assert.deepEqual(boss.view().event.loot,table,"kept over a restart");
  now+=3000;
  const eventId=boss.view().event.id;
  assert.equal(boss.registerRun(user.key,user.run,eventId),true);
  // The card is out and 2288 is not among the last hit's: 3 in 4 is the dagger.
  const answer=boss.report({...user,seq:1,eventId,points:600});
  assert.equal(answer.lastHitReward,1207);
  assert.equal(boss.view().event.lastHit.reward,1207);
  set(boss,{loot:null});
  assert.deepEqual(boss.view().event.loot,table,"the finished hunt keeps its table");
  roll=.24;
  const claim=id=>boss.claimRankReward({key:user.key,run:user.run,eventId,claimId:id});
  assert.equal(claim("claim-1").receipt.id,1207,"1 in 4 of the contribution draws");
  const loot={burrows:2,drops:[[2288,4]],picked:[[2288,4]],participation:[2288,3],rank:[1207,5],lastHit:1207};
  assert.equal(boss.history.receive(eventId,user.key,user.run,{...loot,drops:[[4121,5]]}),false,"a card is not gear");
  assert.equal(boss.history.receive(eventId,user.key,user.run,loot),true);
  assert.deepEqual([boss.history.list(9,0).lastHitStats.counts[1207],boss.history.list(9,0).lastHitStats.unknown],[1,0]);
  now+=60*minute;
  assert.ok(!("loot" in boss.view().event),"the next hunt is back to the usual ones");
});

test("a loot table needs known gear, sane chances and something left to draw",()=>{
  const rules=loot=>({...initialBossRules("always",30,1000),loot});
  const base=defaultLoot("dungeon"),row=[2604,1,1];
  assert.ok(validBossRules(rules(null))&&validBossRules(rules(base))&&validBossRules(rules(table)));
  assert.ok(validBossRules(rules({...base,card:100,gear:[[2604,1,0]]})),"always the card");
  for(const [why,loot] of Object.entries({
    missing:undefined,text:"x",array:[],extra:{...base,egg:1},negative:{...base,card:-1},over:{...base,card:100.1},fine:{...base,burrow:.05},
    word:{...base,burrow:"10"},empty:{...base,gear:[]},"no such item":{...base,gear:[[99999,1,1]]},card:{...base,gear:[[4121,1,1]]},
    starter:{...base,gear:[[1201,1,1]]},prototype:{...base,gear:[["constructor",1,1]]},twice:{...base,gear:[row,row]},
    "too many":{...base,gear:Array.from({length:13},(_,i)=>[2601+i,1,1])},half:{...base,gear:[[2604,.5,1]]},heavy:{...base,gear:[[2604,1001,1]]},
    never:{...base,gear:[row,[2288,0,0]]},"no last hit":{...base,gear:[[2604,1,0]]},"no participation":{...base,gear:[[2604,0,1]]},
  }))assert.equal(validBossRules(rules(loot)),false,why);
  const boss=createWorldBoss({now:()=>noon+minute}),s=read(boss);
  assert.equal(boss.manage("operator",{mode:"now",version:s.version,rules:{...s.rules,loot:{...base,gear:[]}}}).error,"invalid");
  // A dashboard from before the table leaves it as it is.
  set(boss,{loot:table});
  const {loot,...older}=read(boss).rules;
  boss.manage("operator",{mode:"now",version:read(boss).version,rules:{...older,attack:120}});
  assert.deepEqual([read(boss).rules.attack,read(boss).rules.loot],[120,loot]);
});

test("the game shows, draws and accepts the hunt's own table, and an older or broken one falls back",async()=>{
  const zh=(es,en,text)=>text;
  nameBossGear(id=>id===1207?"短劍":"");
  const plain=worldBossPrizesHtml(zh);
  assert.match(plain,/皮里恩卡片 10%，整人面具、牛仔帽、防禦戒指、防禦手套、長柄短劍各 18%/);
  const html=worldBossPrizesHtml(zh,undefined,"dungeon",table);
  assert.match(html,/25\.5%/);
  assert.match(html,/短劍 75%，防禦手套 25%。/);
  assert.ok(!html.includes("皮里恩卡片")&&!html.includes("牛仔帽")&&html.includes("整人面具"));
  assert.ok(!worldBossPrizesHtml(zh,undefined,"dungeon",{...table,burrow:0}).includes("鑽地掉落"));
  assert.equal(worldBossPrizesHtml(zh,undefined,"dungeon",{...table,gear:[]}),plain);
  assert.equal(worldBossRewardName(1202,zh),"");
  let now=noon+minute;
  const boss=createWorldBoss({now:()=>now,firstPool:500,random:()=>.1});
  set(boss,{loot:table,auto:false,hp:300});
  now+=3000;
  const key="anon:"+user.key.slice(5);
  const fetchImpl=async(url,{body}={})=>{
    const value=body?JSON.parse(body):{};
    const report=value.run?boss.report({...value,key,name:user.name,job:user.job}):null;
    return {ok:true,json:async()=>({...boss.view(key),...report?{report}:{}})};
  };
  const run=createWorldBossRun({endpoint:"local",pid:user.key.slice(5),name:user.name,job:user.job,view:boss.view(key),fetchImpl});
  assert.deepEqual(run.loot,table);
  run.add(600);
  await run.flush();
  assert.equal(run.lastHitReward,1207);
});

test("the same boss has independent, persistent skill settings in each mode",t=>{
  let now=noon+minute;
  const file=fileFor(t), make=()=>createWorldBoss({now:()=>now,mode:"world",startMinute:0,file});
  const world=make(), dungeon=createWorldBoss({now:()=>now});
  assert.equal(read(world).boss,"phreeoni");
  assert.equal(read(dungeon).event.boss,"phreeoni");
  const defaults=read(world).skillFields;
  for(const {key,value} of defaults)assert.equal(read(world).rules[key],value);
  const before=dungeon.view().event.skills;
  assert.deepEqual(before.moves[4],{cd:16,secs:4,pull:.6,damage:8});
  const patch={phreeoniPhase2:100,phreeoniPhase3:50,swallowCd:9.5,swallowDamage:2.4,
    swallowSecs:3,swallowPull:90,casting:150,whirlSecs:9,whirlCd:15,stoneSecs:2.5};
  set(world,patch);
  assert.equal(world.view().event.phase,2);
  const {skills}=world.view().event;
  assert.equal(skills.casting,1.5);
  assert.deepEqual(skills.moves[4],{cd:9.5,secs:3,pull:.9,damage:2.4});
  assert.equal(skills.moves[5].cd,27);
  assert.equal(skills.moves[3].secs,2.5);
  assert.deepEqual(dungeon.view().event.skills,before);
  set(dungeon,{swallowSecs:7,casting:70});
  assert.equal(dungeon.view().event.skills.casting,.7);
  assert.equal(world.view().event.skills.moves[4].secs,3);
  set(world,{phreeoniPhase2:55});
  assert.equal(world.view().event.phase,2,"lowering the threshold cannot repeat a transformation");
  const old=read(world);
  old.rules={...old.rules};
  for(const {key} of defaults)delete old.rules[key];
  assert.equal(world.manage("old",{version:old.version,mode:"now",rules:old.rules}).rules.swallowCd,9.5);
  set(world,{swallowCd:40},"at",now+2*minute);
  world.save();
  const restarted=make();
  assert.deepEqual(restarted.view().event.skills,skills);
  assert.equal(restarted.view().event.phase,2);
  now+=3*minute;
  assert.equal(restarted.view().event.skills.moves[4].cd,40);
  assert.equal(dungeon.view().event.skills.moves[4].cd,16);
});

test("reject invalid skill ranges, precision and reversed phase thresholds",()=>{
  const boss=createWorldBoss({now:()=>noon+minute}), {rules,version}=read(boss);
  for (const bad of [{phreeoniPhase3:66},{phreeoniPhase2:32},{phreeoniPhase3:1.5},{swallowPull:-1},
    {tongueCd:0},{burrowLastDamage:1.51},{whirlSecs:30},{stoneSecs:"3"},{swallowDamage:Infinity}]){
    assert.equal(boss.manage("operator",{mode:"now",version,rules:{...rules,...bad}}).error,"invalid");
  }
});

test("world and dungeon use separate real-time victory bands when calculating the next pool",()=>{
  let now=noon+minute;
  const make=mode=>createWorldBoss({mode,startMinute:0,firstPool:100000,now:()=>now});
  const world=make("world"),dungeon=make("dungeon");
  set(world,{growBefore:7.5,goal:10,grow:40,shrink:10,rateFirst:5000,rateMax:5000});
  set(dungeon,{growBefore:2,goal:5.5,grow:15,shrink:30,rateFirst:5000,rateMax:5000});
  assert.equal(world.view().event.max,100000);
  now=noon+6*minute;
  for(const boss of [world,dungeon]){
    for(let i=0;i<100&&!boss.view().event.result;i++){
      boss.report({...user,key:user.key+i,seq:1,points:10000});
    }
    assert.equal(boss.view().event.result,"defeated");
  }
  assert.deepEqual([read(world).pool,read(dungeon).pool],[140000,70000]);
});

test("a legacy snapshot derives the lower cutoff from each saved goal, including queued changes",t=>{
  let now=noon+minute;
  const file=fileFor(t),make=()=>createWorldBoss({file,now:()=>now});
  const original=make();
  set(original,{goal:8});
  set(original,{goal:11},"at",now+minute);
  original.save();
  const saved=JSON.parse(readFileSync(file)),c=saved.bossControl;
  for(const action of [c,...c.queue,...c.history]){
    for(const rules of [action.rules,action.prior])if(rules)delete rules.growBefore;
  }
  writeFileSync(file,JSON.stringify(saved));
  const boss=make(),s=read(boss);
  assert.equal(s.rules.growBefore,7.2);
  assert.equal(s.history[0].prior.growBefore,7.2);
  assert.equal(s.queue[0].rules.growBefore,9.9);
  now+=2*minute;
  assert.equal(read(boss).rules.growBefore,9.9);
  set(boss,{growBefore:4.1,goal:8});
  const {rules,version}=read(boss),{growBefore,...old}=rules;
  assert.equal(boss.manage("operator",{mode:"now",version,rules:{...old,attack:250}}).rules.growBefore,4.1);
  assert.equal(read(make()).rules.growBefore,4.1);
});

test("the dashboard rejects ambiguous or invalid automatic HP adjustments",()=>{
  const boss=createWorldBoss({now:()=>noon+minute}),{rules,version}=read(boss);
  for(const change of [{growBefore:0},{growBefore:5},{growBefore:5.1},{growBefore:2.25},
    {growBefore:"2"},{growBefore:null},{goal:11.22},{grow:300.5},{shrink:-1}]){
    assert.equal(boss.manage("operator",{mode:"now",version,rules:{...rules,...change}}).error,"invalid");
  }
});
