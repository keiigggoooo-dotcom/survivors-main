// Labyrinth Forest in a party: the battle host makes Baphomet cast every skill,
// including the "Stronger bosses" one, at the teammate. The teammate's client
// must replay each cast and take its hits on its own player: the dark trail of
// the charge at 1.5x attack, the purple Abyss Bolts as a share of max HP, and
// the three Baphomet Jr. it calls up at three times wave strength.
//
//   node tests/standalone-party-labyrinth-browser.mjs [--bundle path/to/main.js]
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
import {createPartyServer} from "../server/party-server.mjs";
import {createTownChatRelay} from "../server/town-chat-relay.mjs";
import {createChatIdentity} from "../ro-survivors-frontend-2026-12-02/standalone-town-chat-protocol.js";
import {townRealtimeFixture} from "./fixtures/town-realtime.mjs";

const root=new URL("../",import.meta.url),results=new URL("../test-results/party-labyrinth/",import.meta.url);
await mkdir(results,{recursive:true});
const bundleArg=process.argv.indexOf("--bundle");
const bundle=bundleArg>0?process.argv[bundleArg+1]:fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url));
const battle=createPartyServer(),battleURL=await battle.listen();
const server=spawn("python3",["serve_local.py","--no-browser","--port","0","--party-server",battleURL],{cwd:fileURLToPath(root)});
const url=await new Promise((resolve,reject)=>{
  let output="";const timer=setTimeout(()=>reject(Error("Local game did not start")),10000);
  server.stdout.on("data",data=>{output+=data;const match=output.match(/http:\/\/127\.0\.0\.1:\d+\//);if(match){clearTimeout(timer);resolve(match[0]);}});server.once("error",reject);
});
const main=await readFile(bundle,"utf8");
const town=JSON.parse(await readFile(new URL("../ro-survivors-frontend-2026-12-02/standalone-town-config.json",import.meta.url),"utf8"));town.room+="-labyrinth-test-"+crypto.randomUUID().slice(0,8);
const townBus=await townRealtimeFixture();
const relayIdentity=await createChatIdentity();town.chatRelay={enabled:true,publicKey:relayIdentity.publicKey};
const chatRelay=await createTownChatRelay({config:town,identity:relayIdentity,heartbeatMs:100,clientFactory:townBus.clientFactory});
// Module bindings are reassigned from inside the bundle: the leader's map picker
// returns Labyrinth Forest with Stronger bosses, fresh fixture characters pass its
// unlock checks, and every skill name a boss shouts is recorded.
const trip={stage:"labyrinth",diff:{count:1,damage:1,hp:1,speed:1,events:1,pace:1,bossUp:1}};
const hook=`
L3=()=>null;
chooseStandalonePartyTrip=(id,done)=>done(${JSON.stringify(trip)});
{const shout=qf;qf=function(game,enemy,name){window.__labTest.casts.push({boss:enemy.def?.id,name,time:game.time});return shout.apply(this,arguments);};}
window.__labTest={
 casts:[],hits:[],
 world:()=>W,
 make(name,job){const c={...OI(job),id:crypto.randomUUID(),name,slot:0,job,look:{gender:'f',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:1,jobLevel:1};io(c);window.dispatchEvent(new Event('ro-local-save-imported'));return c.id;},
 // Fixture players record every hit instead of taking it, so nobody falls and ends the run.
 guard(){W.autoPick=true;W.autoChest=true;W.hurtPlayer=(amount,source,share=false)=>{window.__labTest.hits.push({src:source?.def?.id??null,amount,share,attack:source?.damage??null,time:W.time});};},
};`;
const report={bundle,errors:[]};let browser;
async function person(name){
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:"block"});
  await context.grantPermissions(["local-network-access"]);
  const page=await context.newPage();
  page.on("pageerror",error=>{report.errors.push(error.message);console.error(name,error.stack);});
  await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"text/javascript",body:main+hook}));
  await page.route("**/standalone-town-config.json",r=>r.fulfill({json:town}));
  await page.route("**/vendor/supabase-client.js",r=>r.fulfill({contentType:"text/javascript",body:townBus.vendorSource}));
  await page.route(url,async route=>{const response=await route.fetch();const headers={...response.headers()};headers['content-security-policy']=headers['content-security-policy'].replace("connect-src 'self'",`connect-src 'self' ${townBus.address}`);await route.fulfill({response,headers});});
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.__labTest&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
  await page.locator("#sp-play").click();await page.locator("#charselect:not(.hidden)").waitFor();
  return {page,context,name};
}
async function enterTown(person){
  await person.page.evaluate(name=>window.__labTest.make(name,"knight"),person.name);
  await person.page.locator("#btn-town").click();
  await person.page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:20000});
  await person.page.locator("#loading").waitFor({state:"hidden",timeout:120000});await person.page.locator("#town-party").waitFor();
}
async function openPartyUI(person){if(!await person.page.locator(".standalone-party").isVisible())await person.page.locator("#town-party").click();await person.page.locator(".standalone-party").waitFor();}
const world=(person,fn,arg)=>person.page.evaluate(fn,arg);
try{
  const chrome=process.env.CHROME_PATH??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:["--enable-unsafe-swiftshader","--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets","--disable-background-timer-throttling","--disable-renderer-backgrounding","--disable-backgrounding-occluded-windows"]});
  const leader=await person("迷宮隊長"),member=await person("迷宮隊員");
  for(const person of [leader,member])await enterTown(person);
  await openPartyUI(leader);await leader.page.locator('[data-party-action="create"]').click();await leader.page.locator(".party-members").waitFor();
  const code=await leader.page.locator("#party-current-code").inputValue();
  await openPartyUI(member);
  if(!await member.page.locator('.party-more').evaluate(node=>node.open))await member.page.locator('.party-more summary').click();
  await member.page.locator("#party-room-code").fill(code);await member.page.locator('[data-party-action="join"]').click();await member.page.locator(".party-members").waitFor();
  await leader.page.locator('[data-party-action="trip"]').click();
  for(const person of [leader,member]){
    await person.page.waitForFunction(()=>!!document.querySelector('.standalone-party .party-trip-text'),null,{timeout:15000});
    if(!await person.page.locator('[data-party-action="ready"]').isVisible())await openPartyUI(person);
    await person.page.locator('[data-party-action="ready"]').click();
  }
  await leader.page.waitForFunction(()=>!document.querySelector('[data-party-action="start"]').disabled);
  await leader.page.locator('[data-party-action="start"]').click();
  for(const person of [leader,member]){
    await person.page.waitForFunction(()=>{const w=window.__labTest.world();return w?.coop?.started&&w.stageId==="labyrinth"&&w.map?.name==="prt_maze02";},null,{timeout:90000});
    await world(person,async()=>{const w=window.__labTest.world();await w.world3d.whenReady();window.__labTest.guard();});
  }
  const hostFirst=await world(leader,()=>window.__labTest.world().coop.isHost);
  const [host,mate]=hostFirst?[leader,member]:[member,leader];
  assert.equal(await world(mate,()=>window.__labTest.world().coop.isHost),false);
  report.host=host.name;
  report.stronger=await Promise.all([host,mate].map(person=>world(person,()=>!!window.__labTest.world().t3Boss)));
  assert.deepEqual(report.stronger,[true,true],"both clients run Stronger bosses");

  // An open lane of the maze where the charge can run its full length: Baphomet
  // starts at one end and the teammate stands 300 along it; the host stands aside.
  const lane=await world(host,()=>{
    const w=window.__labTest.world(),walk=w.walk,cell=w.map.width*64/walk.w,reach=760;
    for(let gy=4;gy<walk.h-4;gy+=3)for(let gx=4;gx<walk.w-4;gx+=3)for(let k=0;k<8;k++){
      const x=(gx+.5)*cell,y=(gy+.5)*cell,ang=k*Math.PI/4,ex=x+Math.cos(ang)*reach,ey=y+Math.sin(ang)*reach;
      if(walk.walkable(x,y)&&walk.walkable(ex,ey)&&walk.lineClear(x,y,ex,ey))return{x,y,ang};
    }
    return null;
  });
  assert.ok(lane,"an open lane for the charge");
  const along=d=>({x:lane.x+Math.cos(lane.ang)*d,y:lane.y+Math.sin(lane.ang)*d});
  const matePos=along(300);
  await world(mate,pos=>{const p=window.__labTest.world().player;p.x=pos.x;p.y=pos.y;},matePos);
  await world(host,({lane})=>{const w=window.__labTest.world(),p=w.player;p.x=lane.x-Math.sin(lane.ang)*600;p.y=lane.y+Math.cos(lane.ang)*600;},{lane});
  // Wait until the host sees the teammate where they stand.
  await host.page.waitForFunction(pos=>{const w=window.__labTest.world();return[...w.coop.mates.values()].some(m=>Math.hypot(m.avatar.x-pos.x,m.avatar.y-pos.y)<40);},matePos,{timeout:15000});

  const skills=await world(host,({lane})=>{
    const w=window.__labTest.world(),boss=w.spawnBoss("baphomet",lane.x,lane.y);
    const brain=w.bossBrains.get(boss);w.bossBrains.delete(boss);
    boss.speedMult=0;window.__labBoss={boss,brain};
    return brain.skills.map(skill=>skill.name);
  },{lane});
  report.skills=skills;
  assert.equal(skills.length,7,"six skills plus the Stronger bosses one");
  assert.ok(skills.includes("Rayos del abismo"));
  await mate.page.waitForFunction(()=>window.__labTest.world().enemies.some(e=>e.def.id==="baphomet"&&!e.dead),null,{timeout:15000});

  const positions=[];
  for(let i=0;i<skills.length;i++){
    // Put Baphomet back at the start of the lane and let the teammate see it there.
    await world(host,({lane})=>{const {boss}=window.__labBoss;boss.x=lane.x;boss.y=lane.y;boss.busyUntil=0;},{lane});
    await mate.page.waitForTimeout(700);
    await world(mate,pos=>{const p=window.__labTest.world().player;p.x=pos.x;p.y=pos.y;},matePos);
    await world(host,i=>{const w=window.__labTest.world(),{boss,brain}=window.__labBoss,mid=[...w.coop.mates.keys()][0];brain.cast(w,i,{mid,pos:w.coop.posOf(mid)});},i);
    await mate.page.waitForFunction(name=>window.__labTest.casts.some(c=>c.boss==="baphomet"&&c.name===name),skills[i],{timeout:10000});
    await mate.page.waitForTimeout(4200);
    if(skills[i]==="Teletransporte"){
      const [a,b]=await Promise.all([host,mate].map(person=>world(person,()=>{const e=window.__labTest.world().enemies.find(e=>e.def.id==="baphomet"&&!e.dead);return{x:e.x,y:e.y};})));
      positions.push({host:a,mate:b});
    }
  }

  const hostCasts=await world(host,()=>window.__labTest.casts.filter(c=>c.boss==="baphomet").map(c=>c.name));
  const mateCasts=await world(mate,()=>window.__labTest.casts.filter(c=>c.boss==="baphomet").map(c=>c.name));
  report.casts={host:hostCasts,mate:mateCasts};
  assert.deepEqual(hostCasts,skills,"the host casts each skill once");
  assert.deepEqual(mateCasts,skills,"the teammate replays every cast in order");

  const hits=await world(mate,()=>window.__labTest.hits.filter(h=>h.src==="baphomet"));
  const ratio=h=>Math.round(h.amount/h.attack*100)/100;
  report.mateHits={count:hits.length,ratios:hits.filter(h=>!h.share).map(ratio),share:hits.filter(h=>h.share).map(h=>h.amount)};
  assert.ok(hits.filter(h=>!h.share&&ratio(h)===1.5).length>=2,"the dark trail hurts the teammate at 1.5x attack: "+JSON.stringify(report.mateHits));
  assert.ok(hits.some(h=>h.share),"the Abyss Bolts hit the teammate as a share of max HP: "+JSON.stringify(report.mateHits));

  // Every stage mixes all its wave monsters from the start, so ordinary Baphomet Jr.
  // may be about too; only the three Baphomet called up are three times as strong.
  const juniors=await Promise.all([host,mate].map(person=>world(person,()=>window.__labTest.world().enemies.filter(e=>e.def.id==="baphomet_jr"&&!e.dead).map(e=>e.summonPower??1))));
  report.juniors={host:juniors[0],mate:juniors[1]};
  for(const powers of juniors)assert.equal(powers.filter(power=>power===3).length,3,"three Baphomet Jr. at three times strength on each client: "+JSON.stringify(report.juniors));

  report.teleport=positions;
  for(const {host:a,mate:b} of positions)assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<80,"both clients agree where Baphomet teleported: "+JSON.stringify(positions));

  await mate.page.screenshot({path:fileURLToPath(new URL("member.png",results))});
  assert.deepEqual(report.errors,[]);report.ok=true;
}catch(error){
  report.ok=false;report.error=error.stack;console.error(error);
  for(const [index,context]of (browser?.contexts()??[]).entries())for(const page of context.pages())await page.screenshot({path:fileURLToPath(new URL(`failure-${index}.png`,results))}).catch(()=>{});
  process.exitCode=1;
}finally{
  let timer;await Promise.race([browser?.close(),new Promise(resolve=>{timer=setTimeout(resolve,10000);})]);clearTimeout(timer);server.kill("SIGKILL");await battle.close();await chatRelay.close();await townBus.close();
  await writeFile(new URL("report.json",results),JSON.stringify(report,null,2));
}
console.log(JSON.stringify(report,null,2));process.exit(process.exitCode??0);
