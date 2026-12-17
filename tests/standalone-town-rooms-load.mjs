// Opt-in capacity check. Creates no plaza avatars and always uses a unique scope.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createWhisperIdentity} from '../ro-survivors-frontend-2026-12-02/standalone-town-whisper.js';
import {createTownRoomClient} from '../ro-survivors-frontend-2026-12-02/standalone-town-rooms-client.js';
const count=Number(process.argv[2]??200);assert.ok(Number.isInteger(count)&&count>=20&&count<=200);
const config=JSON.parse(await readFile(new URL('../ro-survivors-frontend-2026-12-02/standalone-town-config.json',import.meta.url),'utf8'));
const url=process.env.ROOMS_TEST_URL??config.roomsUrl,scope=config.room+'-load-'+crypto.randomUUID().slice(0,8);
const clients=[],received=[],started=performance.now(),report={participants:count};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,label,ms=30000)=>{const end=Date.now()+ms;while(!fn()){if(Date.now()>end)throw Error(label+' timed out');await sleep(25);}};
try{
  for(let i=0;i<count;i++){
    const identity=await createWhisperIdentity();received[i]=[];
    clients.push(createTownRoomClient({url,scope,name:`容量測試${i+1}`,identity,requestTimeout:30000,onChat:m=>received[i].push(m)}));
    if((i+1)%50===0)console.log(JSON.stringify({connected:i+1}));await sleep(35);
  }
  await until(()=>clients.every(c=>c.online),'authentication');report.allAuthenticated=true;
  const groups=[];
  for(let i=0;i<count;i+=20){
    const group=clients.slice(i,i+20);await group[0].create({title:`容量房${groups.length+1}`,limit:20});const id=group[0].current.id;
    await Promise.all(group.slice(1).map(c=>c.join(id)));groups.push(group);
  }
  await until(()=>clients.every(c=>c.current),'public room admission');report.publicRooms=groups.length;
  for(const [i,group]of groups.entries())await group[0].send(`room-delivery-${i}`);
  await until(()=>received.every(m=>m.length===1),'room delivery');
  for(let i=0;i<count;i++)assert.equal(received[i][0].text,`room-delivery-${Math.floor(i/20)}`);
  report.roomDeliveryIsolated=true;
  await Promise.all(groups.map(g=>g[0].leave()));await until(()=>clients.every(c=>!c.current),'public room cleanup');
  for(const messages of received)messages.length=0;
  const password='test-'+crypto.randomUUID().slice(0,12),privateStart=performance.now();
  await clients[0].create({title:'私房容量檢查',limit:20,password});const id=clients[0].current.id;
  if(count>20)await assert.rejects(clients.at(-1).join(id,'incorrect-password'),{code:'wrong_password'});
  await Promise.all(clients.slice(1,20).map(c=>c.join(id,password)));
  report.privateAdmissionMs=Math.round(performance.now()-privateStart);
  await clients[0].send('private-capacity-check');await until(()=>received.slice(0,20).every(m=>m.length===1),'private delivery');
  assert.ok(received.slice(20).every(m=>m.length===0));report.privateRoomIsolated=true;
  report.seconds=Math.round((performance.now()-started)/100)/10;report.ok=true;
}catch(error){report.ok=false;report.error=error.message;process.exitCode=1;}
finally{for(const client of clients)client.close();await mkdir('test-results/player-rooms',{recursive:true});await writeFile('test-results/player-rooms/load-report.json',JSON.stringify(report,null,2));}
console.log(JSON.stringify(report,null,2));
