// Prontera Castle in a party: each client plays the castle ending on its own and
// picks its 2nd job and badge there. A member still in that ending must not be
// settled when the leader's ending finishes first, and a castle settled without
// a promotion must stay replayable.
//
//   node tests/standalone-party-castle-story-browser.mjs [--bundle path/to/main.js] [--party-only]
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

const root=new URL("../",import.meta.url),results=new URL("../test-results/party-castle/",import.meta.url);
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
const town=JSON.parse(await readFile(new URL("../ro-survivors-frontend-2026-12-02/standalone-town-config.json",import.meta.url),"utf8"));town.room+="-castle-test-"+crypto.randomUUID().slice(0,8);
const townBus=await townRealtimeFixture();
const relayIdentity=await createChatIdentity();town.chatRelay={enabled:true,publicKey:relayIdentity.publicKey};
const chatRelay=await createTownChatRelay({config:town,identity:relayIdentity,heartbeatMs:100,clientFactory:townBus.clientFactory});
// Module bindings are reassigned from inside the bundle: the leader's map picker
// returns Prontera Castle, and fresh fixture characters pass its unlock checks.
const trip={stage:"prt_castle",diff:{count:1,damage:1,hp:1,speed:1,events:1,pace:1}};
const hook=`
L3=()=>null;
chooseStandalonePartyTrip=(id,done)=>done(${JSON.stringify(trip)});
window.__castleTest={
 world:()=>W,character:()=>st(window.__castleCharacter),
 make(name,job,extra={}){const c={...OI(job),id:crypto.randomUUID(),name,slot:0,job,look:{gender:'f',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:1,jobLevel:1,...extra};io(c);window.__castleCharacter=c.id;window.dispatchEvent(new Event('ro-local-save-imported'));return c.id;},
 settle(id,win){const c=st(id);Rw(c,{time:0,level:1,kills:0,mvps:['high_orc'],stage:'prt_castle',win,loot:[],cards:[],eggs:[],baseExp:0,jobExp:0,killsBy:{}});return{cleared:c.stagesCleared??[],mvps:c.mvpsDefeated??[]};},
 cleared:id=>st(id).stagesCleared??[],
 picker:()=>!document.getElementById('picker').classList.contains('hidden'),
 jobPicker:()=>window.__castleTest.picker()&&document.getElementById('pk-title').textContent===d("¡Ascenso de job!"),
 // Click through the story: advance dialogue and take the first card of any picker.
 // The fixture players cannot fall (a wiped party ends the run) and auto-pick level-ups.
 drive(on,stopAtJob=false){clearInterval(window.__castleDrive);if(!on)return;W.hurtPlayer=()=>{};W.autoPick=true;W.autoChest=true;window.__castleDrive=setInterval(()=>{const s=W?.story;if(!s)return;if(stopAtJob&&window.__castleTest.jobPicker())return clearInterval(window.__castleDrive);if(window.__castleTest.picker())window.dispatchEvent(new KeyboardEvent('keydown',{key:'1'}));else s.advance();},60);},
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
  await page.waitForFunction(()=>window.__castleTest&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
  await page.locator("#sp-play").click();await page.locator("#charselect:not(.hidden)").waitFor();
  return {page,context,name};
}
async function enterTown(person){
  await person.page.evaluate(name=>window.__castleTest.make(name,"mage"),person.name);
  await person.page.locator("#btn-town").click();
  await person.page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:20000});
  await person.page.locator("#loading").waitFor({state:"hidden",timeout:120000});await person.page.locator("#town-party").waitFor();
}
async function openPartyUI(person){if(!await person.page.locator(".standalone-party").isVisible())await person.page.locator("#town-party").click();await person.page.locator(".standalone-party").waitFor();}
const world=(person,fn,arg)=>person.page.evaluate(fn,arg);
try{
  const chrome=process.env.CHROME_PATH??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:["--enable-unsafe-swiftshader","--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets","--disable-background-timer-throttling","--disable-renderer-backgrounding","--disable-backgrounding-occluded-windows"]});

  // Saves: a castle settled without the promotion stays open; one stuck that way reopens on load.
  if(!process.argv.includes("--party-only")){
    // A page of its own: these fixture characters must not be the ones that enter the party.
    const saves=await person("存檔檢查");
    const quit=await world(saves,()=>{const id=window.__castleTest.make("中途離開","mage");return window.__castleTest.settle(id,false);});
    assert.ok(!quit.cleared.includes("prt_castle"),"quitting the ending does not clear the castle");
    assert.ok(quit.mvps.includes("high_orc"),"the High Orc kill still counts");
    const stuck=await world(saves,()=>{const id=window.__castleTest.make("卡住存檔","mage",{stagesCleared:["prontera","prt_castle"],mvpsDefeated:["high_orc"]});return window.__castleTest.cleared(id);});
    assert.deepEqual(stuck,["prontera"],"a stuck character gets the castle story back");
    const promoted=await world(saves,()=>{const id=window.__castleTest.make("已轉職","wizard",{promotion:"wizard",stagesCleared:["prt_castle"]});return window.__castleTest.cleared(id);});
    assert.deepEqual(promoted,["prt_castle"],"a promoted character keeps its castle clear");
    report.saveRules=true;
    await saves.context.close();
  }

  const leader=await person("城堡隊長"),member=await person("城堡隊員");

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
  for(const person of [leader,member])await person.page.waitForFunction(()=>{const w=window.__castleTest.world();return w?.coop?.started&&w.stageId==="prt_castle"&&w.story;},null,{timeout:60000});
  report.partyInCastle=true;
  // The battle host is whoever the room service picked; the other client is the replica.
  const hostFirst=await world(leader,()=>window.__castleTest.world().coop.isHost);
  const [host,mate]=hostFirst?[leader,member]:[member,leader];
  assert.equal(await world(mate,()=>window.__castleTest.world().coop.isHost),false);
  report.host=host.name;

  // Play the intro until the defence starts, then jump both clients to the castle
  // ending (the defence is a timed fight). Starting the ending while the intro still
  // runs would interleave the two scripts.
  for(const person of [host,mate])await world(person,()=>window.__castleTest.drive(true));
  for(const person of [host,mate])await person.page.waitForFunction(()=>window.__castleTest.world().story.phase==="defend",null,{timeout:120000});
  for(const person of [host,mate])await world(person,()=>{window.__castleTest.drive(false);window.__castleTest.world().story.ending();});
  // The replica stops at the 2nd-job picker; the host clicks through and finishes.
  await world(mate,()=>window.__castleTest.drive(true,true));
  await mate.page.waitForFunction(()=>window.__castleTest.jobPicker()&&window.__castleTest.world().story.phase==="end",null,{timeout:60000});
  await mate.page.screenshot({path:fileURLToPath(new URL("member-choosing.png",results))});
  await world(host,()=>window.__castleTest.drive(true));
  await host.page.locator("#gameover:not(.hidden)").waitFor({timeout:60000});
  const hostSave=await world(host,()=>{const c=window.__castleTest.character();return{promotion:c.promotion,cleared:c.stagesCleared??[]};});
  assert.ok(hostSave.promotion,"host is promoted");assert.ok(hostSave.cleared.includes("prt_castle"));
  report.hostFinished=hostSave;

  await mate.page.waitForTimeout(2000);
  const waiting=await world(mate,()=>{const w=window.__castleTest.world();return{state:w.state,picker:window.__castleTest.jobPicker(),over:w.coop.over,gameover:!document.getElementById('gameover').classList.contains('hidden'),promotion:window.__castleTest.character().promotion??null,cleared:window.__castleTest.character().stagesCleared??[]};});
  report.memberAfterLeader=waiting;
  assert.notEqual(waiting.state,"over","the member's run is not settled while they are still choosing");
  assert.equal(waiting.gameover,false);assert.equal(waiting.picker,true,"the 2nd-job picker stays open");

  await world(mate,()=>window.__castleTest.drive(true));
  await mate.page.locator("#gameover:not(.hidden)").waitFor({timeout:60000});
  await world(mate,()=>window.__castleTest.drive(false));
  const memberSave=await world(mate,()=>{const w=window.__castleTest.world(),c=window.__castleTest.character(),badge=w.storyLoot[0];return{promotion:c.promotion,job:c.job,cleared:c.stagesCleared??[],badge:badge?.id??null,hasBadge:!!badge&&c.inventory.some(item=>item.itemId===badge.id)};});
  report.memberFinished=memberSave;
  assert.ok(memberSave.promotion,"member gets the 2nd job");
  assert.ok(memberSave.badge&&memberSave.hasBadge,"member gets the badge");
  assert.ok(memberSave.cleared.includes("prt_castle"));
  await mate.page.screenshot({path:fileURLToPath(new URL("member-settled.png",results))});
  assert.deepEqual(report.errors,[]);report.ok=true;
}catch(error){
  report.ok=false;report.error=error.stack;console.error(error);
  report.debug=[];
  for(const context of browser?.contexts()??[])for(const page of context.pages())report.debug.push(await page.evaluate(()=>{const w=window.__castleTest?.world();return w?{state:w.state,phase:w.story?.phase,host:w.coop?.isHost,over:w.coop?.over,promotion:w.promotion??null,loot:w.storyLoot?.length??0,picker:window.__castleTest.picker(),pickTitle:document.getElementById('pk-title')?.textContent,storyHidden:document.getElementById('story')?.classList.contains('hidden'),text:document.getElementById('story-text')?.textContent}:null;}).catch(error=>String(error)));
  for(const [index,context]of (browser?.contexts()??[]).entries())for(const page of context.pages())await page.screenshot({path:fileURLToPath(new URL(`failure-${index}.png`,results))}).catch(()=>{});
  process.exitCode=1;
}finally{
  let timer;await Promise.race([browser?.close(),new Promise(resolve=>{timer=setTimeout(resolve,10000);})]);clearTimeout(timer);server.kill("SIGKILL");await battle.close();await chatRelay.close();await townBus.close();
  await writeFile(new URL("report.json",results),JSON.stringify(report,null,2));
}
console.log(JSON.stringify(report,null,2));process.exit(process.exitCode??0);
