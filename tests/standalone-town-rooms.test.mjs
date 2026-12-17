import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createTownRoomService } from '../services/town-rooms/server.mjs';
import { createTownRoomClient } from '../ro-survivors-frontend-2026-12-02/standalone-town-rooms-client.js';
import { createWhisperIdentity } from '../ro-survivors-frontend-2026-12-02/standalone-town-whisper.js';

const until=async(predicate,timeout=4000)=>{
  const deadline=Date.now()+timeout;
  while(!predicate()){if(Date.now()>deadline)throw Error('Room test condition timed out');await new Promise(r=>setTimeout(r,10));}
};
async function setup(t){
  const service=await createTownRoomService({passwordIterations:1000,messageInterval:0});
  const address=await service.listen();t.after(()=>service.close());
  return `ws://127.0.0.1:${address.port}/town-rooms/v1`;
}
async function participant(t,url,name,scope='town-test',existingIdentity){
  const identity=existingIdentity??await createWhisperIdentity(),wire=[],messages=[],states=[],statuses=[];
  class SpySocket extends WebSocket{constructor(...args){super(...args);this.addEventListener('message',event=>wire.push(String(event.data)));}}
  const client=createTownRoomClient({url,scope,name,identity,Socket:SpySocket,
    onStatus:value=>statuses.push(value),onRoom:(room,reason)=>states.push({room,reason}),onChat:value=>messages.push(value)});
  t.after(()=>client.close());await until(()=>client.online);
  return {client,identity,wire,messages,states,statuses};
}

test('room messages reach members only and cannot forge another member as sender',async t=>{
  const url=await setup(t),a=await participant(t,url,'房主'),b=await participant(t,url,'會員'),e=await participant(t,url,'房外');
  await a.client.create({title:'南門同樂',limit:2});const roomId=a.client.current.id;
  await b.client.join(roomId);await until(()=>e.client.rooms.get(roomId)?.count===2);
  assert.equal(Object.hasOwn(e.client.rooms.get(roomId),'members'),false);
  await a.client.send('房內限定訊息');await until(()=>b.messages.length===1);
  assert.equal(e.messages.length,0);assert.ok(!e.wire.join('').includes('房內限定訊息'));
  await assert.rejects(e.client.request('chat',{roomId,id:a.identity.id,text:'偽造的房外發言'}),{code:'not_in_room'});
  await b.client.request('chat',{roomId,id:a.identity.id,name:'假房主',text:'會員自己的發言'});
  await until(()=>a.messages.length===2);
  assert.equal(a.messages[1].id,b.identity.id);assert.equal(a.messages[1].name,'會員');
});

test('password rooms check admission on the server and never publish passwords or hashes',async t=>{
  const url=await setup(t),a=await participant(t,url,'房主'),b=await participant(t,url,'訪客'),e=await participant(t,url,'房外');
  await a.client.create({title:'密碼房',limit:20,password:'只給朋友知道123'});const roomId=a.client.current.id;
  await until(()=>e.client.rooms.has(roomId));
  assert.equal(e.client.rooms.get(roomId).locked,true);
  assert.ok(!e.wire.join('').includes('只給朋友知道123'));
  assert.ok(!e.wire.join('').includes('digest'));assert.ok(!e.wire.join('').includes('salt'));
  await assert.rejects(b.client.join(roomId,'錯誤密碼'),{code:'wrong_password'});
  assert.equal(b.client.current,null);assert.equal(a.client.current.count,1);
  await b.client.join(roomId,'只給朋友知道123');assert.equal(b.client.current.members.length,2);
  await a.client.send('密碼房裡的話');await until(()=>b.messages.length===1);
  assert.equal(e.messages.length,0);assert.ok(!e.wire.join('').includes('密碼房裡的話'));
  await assert.rejects(e.client.request('chat',{roomId,text:'直接指定房號也不行'}),{code:'not_in_room'});
});

test('simultaneous password joins cannot exceed the room limit',async t=>{
  const url=await setup(t),a=await participant(t,url,'房主'),b=await participant(t,url,'乙'),c=await participant(t,url,'丙');
  await a.client.create({title:'兩人房',limit:2,password:'room-pass'});const id=a.client.current.id;
  const results=await Promise.allSettled([b.client.join(id,'room-pass'),c.client.join(id,'room-pass')]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'room_full');
  assert.equal(a.client.current.count,2);
});

test('only the host edits or kicks, and a removed player stops receiving messages',async t=>{
  const url=await setup(t),a=await participant(t,url,'房主'),b=await participant(t,url,'會員'),e=await participant(t,url,'房外');
  await a.client.create({title:'原房名',limit:4});const id=a.client.current.id;
  await b.client.join(id);
  await assert.rejects(b.client.edit({title:'竄改',limit:4,passwordMode:'clear'}),{code:'not_owner'});
  await assert.rejects(b.client.kick(a.identity.id),{code:'not_owner'});
  await assert.rejects(a.client.edit({title:'太小',limit:1,passwordMode:'keep'}),{code:'invalid_limit'});
  await a.client.edit({title:'朋友房',limit:3,passwordMode:'set',password:'friends-only'});
  await until(()=>e.client.rooms.get(id)?.title==='朋友房');assert.equal(e.client.rooms.get(id).locked,true);
  await a.client.kick(b.identity.id);await until(()=>b.client.current===null);
  await assert.rejects(b.client.join(id,'friends-only'),{code:'kicked'});
  await a.client.send('被移出後不能收到');await new Promise(r=>setTimeout(r,50));
  assert.equal(b.messages.length,0);assert.equal(e.messages.length,0);
  await a.client.edit({title:'公開房',limit:3,passwordMode:'clear'});
  await e.client.join(id);assert.equal(e.client.current.locked,false);
});

test('leaving or losing the host closes the room without sending its messages to the plaza',async t=>{
  const url=await setup(t),a=await participant(t,url,'房主'),b=await participant(t,url,'會員'),e=await participant(t,url,'房外');
  await a.client.create({title:'房主離開關閉',limit:20});const id=a.client.current.id;
  await b.client.join(id);a.client.close();
  await until(()=>b.client.current===null&&!e.client.rooms.has(id));
  assert.ok(b.states.some(s=>s.reason==='owner_left'));
  await assert.rejects(b.client.join(id),{code:'room_missing'});
  assert.equal(e.messages.length,0);
});

test('each player has one room and different plaza scopes remain separated',async t=>{
  const url=await setup(t),a=await participant(t,url,'甲'),b=await participant(t,url,'乙','other-town');
  await a.client.create({title:'一間就好',limit:20});const id=a.client.current.id;
  await assert.rejects(a.client.create({title:'第二間',limit:20}),{code:'already_in_room'});
  await assert.rejects(b.client.join(id),{code:'room_missing'});assert.equal(b.client.rooms.size,0);
  await a.client.leave();await a.client.create({title:'重新開房',limit:20});
  assert.notEqual(a.client.current.id,id);
  await assert.rejects(b.client.create({title:'超額',limit:21}),{code:'invalid_limit'});
  await assert.rejects(b.client.create({title:'弱密碼',limit:20,password:'123'}),{code:'invalid_password'});
});

test('a different key cannot claim an existing town session',async t=>{
  const url=await setup(t),a=await participant(t,url,'房主'),attacker=await createWhisperIdentity();
  await a.client.create({title:'正牌房主',limit:20});const id=a.client.current.id;
  const socket=new WebSocket(url);socket.on('error',()=>{});await once(socket,'open');
  const closed=once(socket,'close');socket.send(JSON.stringify({type:'hello',v:1,id:a.identity.id,publicKey:attacker.publicKey,scope:'town-test',name:'冒牌'}));
  const [code]=await closed;assert.equal(code,4003);
  assert.equal(a.client.current.id,id);assert.equal(a.client.current.ownerId,a.identity.id);
});

test('replacing a proven connection does not let the old close handler disband its room',async t=>{
  const url=await setup(t),a=await participant(t,url,'房主'),b=await participant(t,url,'會員');
  await a.client.create({title:'同一把連線金鑰',limit:20});const id=a.client.current.id;await b.client.join(id);
  const replacement=await participant(t,url,'房主','town-test',a.identity);
  await until(()=>replacement.client.current?.id===id&&a.statuses.includes('replaced'));
  assert.equal(b.client.current.id,id);
  await replacement.client.send('新的連線仍是同一個房主');await until(()=>b.messages.length===1);
  assert.equal(b.messages[0].id,a.identity.id);
});

test('password guesses are throttled across the room rather than accepted indefinitely',async t=>{
  const url=await setup(t),a=await participant(t,url,'房主'),b=await participant(t,url,'猜密碼');
  await a.client.create({title:'有限次嘗試',limit:20,password:'correct-password'});const id=a.client.current.id;
  for(let i=0;i<20;i++)await assert.rejects(b.client.join(id,'wrong-password'),{code:'wrong_password'});
  await assert.rejects(b.client.join(id,'correct-password'),{code:'password_wait'});
  assert.equal(b.client.current,null);assert.equal(a.client.current.count,1);
});
