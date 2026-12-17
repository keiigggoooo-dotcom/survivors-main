import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createTownRoomService} from '../services/town-rooms/server.mjs';

const repo=fileURLToPath(new URL('../',import.meta.url)),results=new URL('../test-results/player-rooms/',import.meta.url);
await mkdir(results,{recursive:true});
const service=await createTownRoomService({passwordIterations:1000,messageInterval:0});
const address=await service.listen();
const http=spawn('python3',['serve_local.py','--no-browser','--port','0','--rooms-url',`ws://127.0.0.1:${address.port}/town-rooms/v1`],{cwd:repo});
const url=await new Promise((resolve,reject)=>{
  let output='';const timer=setTimeout(()=>reject(Error('Room browser HTTP server did not start')),10000);
  http.stdout.on('data',chunk=>{output+=chunk;const m=output.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(timer);resolve(m[0]);}});http.once('error',reject);
});
const config=JSON.parse(await readFile(new URL('../ro-survivors-frontend-2026-12-02/standalone-town-config.json',import.meta.url),'utf8'));
config.room+='-rooms-test-'+Date.now().toString(36);config.roomsUrl=process.env.ROOMS_TEST_URL??`ws://127.0.0.1:${address.port}/town-rooms/v1`;
const main=await readFile(new URL('../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js',import.meta.url),'utf8');
const hook=`window.__roomsTest={lobby:()=>ce,make(name,gender){const c={...OI('swordsman',true),id:crypto.randomUUID(),name,slot:0,job:'swordsman',look:{gender,hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now()};io(c);dispatchEvent(new Event('ro-local-save-imported'));}};`;
const report={errors:[]},participants=[];let browser;
async function participant(name,mobile=false){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await context.addInitScript(()=>{
    window.__roomFrames=[];const Native=WebSocket;
    window.WebSocket=class extends Native{constructor(url,...args){super(url,...args);if(String(url).includes('/town-rooms/v1'))this.addEventListener('message',event=>{try{window.__roomFrames.push(JSON.parse(event.data));}catch{}});}};
  });
  const page=await context.newPage();page.on('pageerror',error=>report.errors.push(error.message));
  const person={context,page,name};participants.push(person);
  await page.route('**/build/main-B5fPZH1M.js',route=>route.fulfill({contentType:'text/javascript',body:main+hook}));
  await page.route('**/standalone-town-config.json',route=>route.fulfill({json:config}));
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__roomsTest&&!document.querySelector('#sp-play').disabled,null,{timeout:120000});
  await page.locator('#sp-play').click();await page.locator('#charselect:not(.hidden)').waitFor();
  await page.evaluate(({name,mobile})=>window.__roomsTest.make(name,mobile?'f':'m'),{name,mobile});
  await page.locator('#btn-town').click();
  await page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:120000});
  await page.locator('#loading').waitFor({state:'hidden',timeout:120000});
  await page.getByRole('button',{name:/^開?聊天室$/}).waitFor({timeout:15000});
  return person;
}
const shot=async(page,name)=>page.screenshot({path:fileURLToPath(new URL(name+'.png',results)),animations:'disabled'});
const form=page=>page.locator('.town-room-form-overlay');
const panel=page=>page.locator('.town-room-panel');
async function resize(page,width,height){await page.setViewportSize({width,height});await page.waitForTimeout(300);}
try{
  const chrome=process.env.CHROME_PATH??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser=await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,args:['--enable-unsafe-swiftshader']});
  const a=await participant('聊天房主'),b=await participant('測試訪客'),e=await participant('房外玩家',true);
  for(const p of participants)await p.page.locator('#south-gate-town[data-players="3"]').waitFor({timeout:30000});
  const original=await a.page.evaluate(()=>{const l=window.__roomsTest.lobby();return{id:l.myId,x:l.player.x,y:l.player.y};});
  await a.page.getByRole('button',{name:/^開?聊天室$/}).press('Enter');
  await form(a.page).getByLabel('聊天室名稱',{exact:true}).fill('南門同樂會');
  await form(a.page).getByLabel('人數上限（包含房主）',{exact:true}).selectOption('2');
  for(const [label,w,h]of[['desktop',1280,900],['compact',800,540],['mobile',390,844],['narrow',320,700]]){
    await resize(a.page,w,h);await shot(a.page,'create-'+label);
    const box=await a.page.locator('.town-room-form-window').boundingBox();
    assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=w+1&&box.y+box.height<=h+1,'creation form fits the viewport');
  }
  await resize(a.page,1280,900);
  await form(a.page).getByRole('button',{name:'開啟聊天室',exact:true}).click();
  await panel(a.page).waitFor({state:'visible'});assert.equal(await a.page.locator('#town-room-count').textContent(),'1/2');
  const roomId=await a.page.locator('.town-room-sign').getAttribute('data-room-id');
  const sign=page=>page.locator(`.town-room-sign[data-room-id="${roomId}"]`);
  await sign(b.page).waitFor({state:'visible'});await shot(b.page,'sign-desktop');
  await sign(b.page).click();await panel(b.page).waitFor({state:'visible'});
  await a.page.waitForFunction(()=>document.querySelector('#town-room-count').textContent==='2/2');
  assert.equal(await b.page.locator('#town-room-settings').isVisible(),false);
  const pause=await a.page.evaluate(()=>{const l=window.__roomsTest.lobby(),before={x:l.player.x,y:l.player.y};l.keys.add('d');l.tick(0.05);l.keys.clear();return{before,after:{x:l.player.x,y:l.player.y},id:l.myId};});
  assert.deepEqual(pause.before,pause.after);assert.equal(pause.id,original.id);
  await sign(e.page).click();await form(e.page).getByRole('alert').filter({hasText:'已滿'}).waitFor();
  assert.equal(await panel(e.page).isVisible(),false);await form(e.page).getByRole('button',{name:'關閉',exact:true}).click();
  await a.page.locator('#town-room-message').fill('房內限定，先不要傳出去');
  await a.page.locator('#town-room-message').dispatchEvent('compositionstart');
  await a.page.locator('#town-room-chat').dispatchEvent('submit');
  assert.equal(await b.page.locator('#town-room-log').getByText('房內限定，先不要傳出去',{exact:false}).count(),0);
  await a.page.locator('#town-room-message').dispatchEvent('compositionend');
  await a.page.locator('#town-room-message').press('Enter');
  await b.page.locator('#town-room-log').getByText('房內限定，先不要傳出去',{exact:false}).waitFor();
  for(const p of participants)assert.equal(await p.page.locator('#chat-log').getByText('房內限定，先不要傳出去',{exact:false}).count(),0);
  assert.equal(await e.page.evaluate(()=>JSON.stringify(window.__roomFrames).includes('房內限定，先不要傳出去')),false);
  await shot(a.page,'public-desktop');
  report.publicRoom={headSign:true,clickToJoin:true,serverCapacity:true,privateDelivery:true,compositionPreserved:true,movementStopped:true};

  await b.page.locator('#town-room-leave').click();await panel(b.page).waitFor({state:'hidden'});
  await a.page.waitForFunction(()=>document.querySelector('#town-room-count').textContent==='1/2');
  await a.page.locator('#town-room-settings').click();
  await form(a.page).getByLabel('聊天室名稱',{exact:true}).fill('朋友密碼房');
  await form(a.page).getByLabel('人數上限（包含房主）',{exact:true}).selectOption('20');
  await form(a.page).getByLabel('密碼房',{exact:true}).check();
  await form(a.page).locator('input[name="password"]').fill('南門朋友123');
  for(const [label,w,h]of[['desktop',1280,900],['compact',800,540],['mobile',390,844],['narrow',320,700]]){
    await resize(a.page,w,h);await shot(a.page,'settings-private-'+label);
    const box=await a.page.locator('.town-room-form-window').boundingBox();assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=w+1&&box.y+box.height<=h+1,'private settings fit the viewport');
  }
  await resize(a.page,1280,900);
  await form(a.page).getByRole('button',{name:'儲存設定',exact:true}).click();await form(a.page).waitFor({state:'hidden'});
  await e.page.waitForFunction(id=>document.querySelector(`.town-room-sign[data-room-id="${id}"]`)?.getAttribute('aria-label').includes('密碼'),roomId);
  await sign(e.page).click();await form(e.page).getByLabel('聊天室密碼',{exact:true}).fill('錯誤密碼1');
  await form(e.page).getByRole('button',{name:'加入聊天室',exact:true}).click();
  await form(e.page).getByRole('alert').filter({hasText:'密碼不正確'}).waitFor();await shot(e.page,'password-error-mobile');
  assert.equal(await panel(e.page).isVisible(),false);
  await form(e.page).getByLabel('聊天室密碼',{exact:true}).fill('南門朋友123');
  await form(e.page).getByRole('button',{name:'加入聊天室',exact:true}).click();await panel(e.page).waitFor({state:'visible'});
  assert.equal(await e.page.locator('#town-room-log').getByText('房內限定，先不要傳出去',{exact:false}).count(),0,'new members do not receive chat from before they joined');
  await a.page.locator('#town-room-message').fill('密碼房裡才看得到這句');await a.page.locator('#town-room-message').press('Enter');
  await e.page.locator('#town-room-log').getByText('密碼房裡才看得到這句',{exact:false}).waitFor();
  assert.equal(await b.page.evaluate(()=>JSON.stringify(window.__roomFrames).includes('密碼房裡才看得到這句')),false);
  assert.equal(await b.page.locator('#chat-log').getByText('密碼房裡才看得到這句',{exact:false}).count(),0);
  await shot(e.page,'member-touch');
  for(const [label,w,h]of[['desktop',1280,900],['compact',800,540],['mobile',390,844],['narrow',320,700]]){
    await resize(a.page,w,h);await shot(a.page,'room-'+label);
    const box=await panel(a.page).boundingBox();assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=w+1&&box.y+box.height<=h+1,'room fits the viewport');
    assert.ok(await a.page.locator('#town-room-message').isVisible());assert.ok(await a.page.locator('#town-room-leave').isVisible());
    if(w<=600){const field=await a.page.locator('#town-room-message').boundingBox(),column=await a.page.locator('.town-room-compose').boundingBox();assert.ok(field.width>=column.width-2,'mobile room input uses the full conversation column');}
  }
  await resize(a.page,1280,900);
  await a.page.getByRole('button',{name:'移出 房外玩家',exact:true}).click();await panel(e.page).waitFor({state:'hidden'});
  await sign(e.page).click();await form(e.page).getByLabel('聊天室密碼',{exact:true}).fill('南門朋友123');
  await form(e.page).getByRole('button',{name:'加入聊天室',exact:true}).click();await form(e.page).getByRole('alert').filter({hasText:'移出'}).waitFor();
  await form(e.page).getByRole('button',{name:'取消',exact:true}).click();
  await a.page.locator('#town-room-leave').click();await panel(a.page).waitFor({state:'hidden'});
  for(const p of participants)await p.page.locator('.town-room-sign').waitFor({state:'hidden'});
  report.passwordRoom={wrongPasswordRejected:true,memberOnlyMessages:true,noOldHistory:true,hostSettings:true,kickEnforced:true,closeRemovesSign:true,touch:true};

  await a.page.locator('#town-room-open').focus();await a.page.keyboard.press('Alt+c');
  await form(a.page).getByLabel('聊天室名稱',{exact:true}).fill('快捷鍵房間');await form(a.page).getByRole('button',{name:'開啟聊天室',exact:true}).click();
  await panel(a.page).waitFor({state:'visible'});
  await a.page.locator('#town-room-message').fill('/q');await a.page.locator('#town-room-message').press('Enter');await panel(a.page).waitFor({state:'hidden'});
  await a.page.locator('#chat-input').fill('/chat');await a.page.locator('#chat-input').press('Enter');await form(a.page).waitFor();
  await form(a.page).getByRole('button',{name:'取消',exact:true}).click();
  report.commandsAndShortcut=true;
  assert.equal(await a.page.evaluate(()=>window.__roomsTest.lobby().myId),original.id,'room actions retain the existing town connection');
  assert.deepEqual(report.errors,[]);report.ok=true;
}catch(error){
  report.ok=false;report.failure=error.stack;process.exitCode=1;console.error(error);
  for(const [index,p]of participants.entries()){
    report.debug??=[];report.debug.push(await p.page.evaluate(()=>({button:document.querySelector('#town-room-open')?.textContent,frames:window.__roomFrames?.slice(-5)})).catch(()=>({})));
    await shot(p.page,'failure-'+index).catch(()=>{});
  }
}finally{
  let timer;await Promise.race([browser?.close(),new Promise(r=>{timer=setTimeout(r,10000);})]);clearTimeout(timer);
  await service.close();http.kill('SIGKILL');await writeFile(new URL('report.json',results),JSON.stringify(report,null,2));
}
process.stdout.write(JSON.stringify(report,null,2)+'\n',()=>process.exit(process.exitCode??0));
