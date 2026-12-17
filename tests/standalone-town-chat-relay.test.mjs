import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {townRealtimeFixture} from './fixtures/town-realtime.mjs';
import {createTownChatRelay} from '../server/town-chat-relay.mjs';
import {createChatIdentity,townChatTopic,chatPost,chatFeedPacket,chatVerifier} from '../ro-survivors-frontend-2026-12-02/standalone-town-chat-protocol.js';
import {createTownChatFeed,rememberTownChat,recentTownChat} from '../ro-survivors-frontend-2026-12-02/standalone-town-chat-feed.js';
const until=async check=>{for(let i=0;i<300;i++){if(check())return;await delay(10);}throw Error('Relay condition did not settle');};

test('signed chat is bound to its relay key, source and content',async()=>{
  const signer=await createChatIdentity(),other=await createChatIdentity();
  const packet={v:1,kind:'chat',source:'chat-test',relay:signer.id,session:crypto.randomUUID(),seq:1,at:Date.now(),
    message:{id:crypto.randomUUID(),name:'測試者',text:'文字',messageId:crypto.randomUUID(),origin:'town'}};
  const envelope=await signer.sign(packet),verify=await chatVerifier(signer.publicKey);
  assert.equal(await verify(envelope,chatFeedPacket(packet,'chat-test')),true);
  assert.equal(await (await chatVerifier(other.publicKey))(envelope,packet),false);
  assert.equal(await verify(envelope,{...packet,message:{...packet.message,text:'冒名'}}),false);
  assert.equal(chatFeedPacket(packet,'other-room'),null);
});

test('legacy text reaches new chat; movement and whispers do not; battle posts never go to legacy',async t=>{
  const bus=await townRealtimeFixture(),identity=await createChatIdentity(),author=await createChatIdentity();
  const config={supabaseUrl:'https://fixture.invalid',publishableKey:'sb_publishable_test',room:'relay-unit-'+crypto.randomUUID().slice(0,8),chatRelay:{enabled:true,publicKey:identity.publicKey}};
  const messages=[],statuses=[];
  let relay=await createTownChatRelay({config,identity,clientFactory:bus.clientFactory,heartbeatMs:40});
  const listener=await createTownChatFeed({config,clientFactory:bus.clientFactory,onMessage:message=>messages.push(message),onStatus:value=>statuses.push(value),staleMs:140,ackMs:500});
  const legacy=bus.clientFactory(),old=legacy.channel(config.room),oldChats=[];
  old.on('broadcast',{event:'town'},({payload})=>{if(payload.kind==='chat')oldChats.push(payload);});
  old.subscribe(()=>{});const legacyId=crypto.randomUUID();
  t.after(async()=>{await listener.close();await legacy.removeAllChannels();await relay.close();await bus.close();});
  await old.track({v:1,map:'prt_fild08',id:legacyId,name:'舊版角色'});
  await until(()=>listener.online&&relay.state.sourceReady);
  const original={v:1,map:'prt_fild08',id:legacyId,kind:'chat',payload:{text:'舊版發話',channel:'general',messageId:crypto.randomUUID()}};
  await old.send({event:'town',payload:original});await until(()=>messages.length===1);
  await old.send({event:'town',payload:original});
  await old.send({event:'town',payload:{...original,kind:'motion',payload:{x:1,y:2}}});
  await old.send({event:'town',payload:{...original,payload:{...original.payload,channel:'whisper',messageId:crypto.randomUUID()}}});
  await delay(80);assert.equal(messages.length,1);assert.equal(messages[0].name,'舊版角色');
  assert.equal(bus.presence(config.room).length,1,'relay and battle reader must not appear as south-gate players');
  const result=await listener.send('出團角色','公開發話');assert.deepEqual(result,{ok:true});
  await until(()=>messages.length===2);assert.equal(messages[1].origin,'battle');assert.equal(messages[1].self,true);
  assert.equal(oldChats.length,0,'no speaker bot or battle speech is injected into old clients');
  assert.equal(bus.packets.filter(value=>value.name===townChatTopic(config.room)&&value.event==='chat').some(value=>value.payload.packet.kind==='motion'),false);
  const feedClient=bus.clientFactory(),feed=feedClient.channel(townChatTopic(config.room));feed.subscribe(()=>{});
  await feed.send({event:'chat',payload:{packet:{v:1,kind:'chat',source:config.room,message:{text:'偽造'}},signature:'x'.repeat(86)}});
  const post=chatPost({v:1,kind:'post',source:config.room,id:author.id,name:'另一角色',text:'僅一次',messageId:crypto.randomUUID(),at:Date.now(),publicKey:author.publicKey},config.room);
  const envelope=await author.sign(post);await feed.send({event:'post',payload:envelope});await until(()=>messages.length===3);
  await feed.send({event:'post',payload:envelope});await delay(60);assert.equal(messages.length,3);
  await feedClient.removeAllChannels();
  await relay.close();await until(()=>!listener.online);
  assert.ok(statuses.includes('reconnecting'));
  relay=await createTownChatRelay({config,identity,clientFactory:bus.clientFactory,heartbeatMs:40});
  await until(()=>listener.online);assert.equal(bus.presence(config.room).length,1);
  await delay(950);assert.deepEqual(await listener.send('出團角色','重連後發話'),{ok:true});
  await until(()=>messages.length===4);
});

test('shared public history is bounded, deduplicated and separated by room',()=>{
  const source='history-'+crypto.randomUUID().slice(0,8),other=source+'-other';
  for(let index=0;index<100;index++){
    const message={source,id:crypto.randomUUID(),name:'角色',text:String(index),messageId:crypto.randomUUID(),origin:'town'};
    assert.equal(rememberTownChat(message),true);assert.equal(rememberTownChat(message),false);
  }
  assert.equal(recentTownChat(source).length,80);assert.equal(recentTownChat(source)[0].text,'20');assert.deepEqual(recentTownChat(other),[]);
});

test('leaving during configuration loading cannot create a late chat connection',async()=>{
  const identity=await createChatIdentity(),controller=new AbortController();let load,connections=0,sources=0;
  const task=createTownChatFeed({signal:controller.signal,configLoader:()=>new Promise(resolve=>{load=resolve;}),
    clientFactory:()=>{connections++;throw Error('Must not connect');},onSource:()=>sources++});
  controller.abort();load({supabaseUrl:'https://fixture.invalid',room:'abort-test',chatRelay:{enabled:true,publicKey:identity.publicKey}});
  assert.equal(await task,null);assert.equal(connections,0);assert.equal(sources,0);
});
