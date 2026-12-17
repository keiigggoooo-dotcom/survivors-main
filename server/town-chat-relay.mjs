import {readFile,writeFile,stat,rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {CHAT_INTERVAL,validPeerId} from '../ro-survivors-frontend-2026-12-02/standalone-town-protocol.js';
import {townChatTopic,validTownChatSource,publicChatKey,createChatIdentity,chatKeyId,chatVerifier,chatPost,relayPeer,legacyTownChat,TOWN_CHAT_MAX_AGE} from '../ro-survivors-frontend-2026-12-02/standalone-town-chat-protocol.js';

// One outbound Supabase connection, two topics. This process never tracks
// Presence and never publishes to the legacy topic: no relay avatar, no loops.
export async function createTownChatRelay({config,identity,clientFactory,onHealth=()=>{},onError=()=>{},heartbeatMs=10000,now=Date.now}){
  if(!validTownChatSource(config?.room)||!config.supabaseUrl?.startsWith('https://'))throw Error('Invalid relay configuration');
  const createClient=clientFactory??(await import('@supabase/supabase-js')).createClient;
  const client=createClient(config.supabaseUrl,config.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},realtime:{heartbeatIntervalMs:20000}});
  const source=client.channel(config.room,{config:{broadcast:{ack:true,self:false}}});
  const feed=client.channel(townChatTopic(config.room),{config:{broadcast:{ack:true,self:false}}});
  const peers=new Map(),pending=new Map(),times=new Map(),postTimes=new Map(),seen=new Set(),authors=new Map();
  const session=crypto.randomUUID();let sourceReady=false,feedReady=false,closed=false,queue=Promise.resolve(),queued=0,seq=0;
  let forwarded=0,rejected=0,lastPublished=0,lastHello=-Infinity;
  const health=()=>onHealth({ready:!closed&&sourceReady&&feedReady,forwarded,rejected,queued,lastPublished});
  const remember=id=>{seen.add(id);if(seen.size>4096)seen.delete(seen.values().next().value);};
  const enqueue=action=>{
    if(closed||queued>=512){rejected++;return;}
    queued++;queue=queue.then(async()=>{if(!closed)await action();}).catch(()=>onError('relay_operation_failed')).finally(()=>{queued--;});
  };
  async function publish(kind,extra){
    if(closed||!feedReady)return false;
    const envelope=await identity.sign({v:1,kind,source:config.room,relay:identity.id,session,seq:++seq,at:now(),...extra});
    if(closed||!feedReady)return false;
    const result=await feed.send({type:'broadcast',event:'chat',payload:envelope});
    if(result==='ok'){lastPublished=now();return true;}return false;
  }
  async function heartbeat(){await publish('status',{online:sourceReady});health();}
  async function forward(message){
    if(seen.has(message.messageId)||!sourceReady||!feedReady)return;
    const at=performance.now();if(at-(times.get(message.id)??-Infinity)<CHAT_INTERVAL*0.8){rejected++;return;}
    times.set(message.id,at);if(times.size>1024)times.delete(times.keys().next().value);
    if(await publish('chat',{message})){remember(message.messageId);forwarded++;}
  }
  function receiveLegacy(value){
    if(closed||!sourceReady||!legacyTownChat(value,{id:value?.id,name:'pending'}))return;
    const peer=peers.get(value.id);
    if(!peer){
      if(validPeerId(value.id)&&pending.size<500){const list=pending.get(value.id)??[];list.push({value,at:performance.now()});pending.set(value.id,list.slice(-3));}
      return;
    }
    const message=legacyTownChat(value,peer);if(message)enqueue(()=>forward(message));else rejected++;
  }
  function syncPeers(){
    const active=new Map();
    for(const [id,entries]of Object.entries(source.presenceState())){
      if(active.size>=500||!Array.isArray(entries))continue;
      const peer=entries.slice(-3).map(value=>relayPeer(value,id)).find(Boolean);if(peer)active.set(id,peer);
    }
    peers.clear();for(const [id,peer]of active){peers.set(id,peer);const buffered=pending.get(id);pending.delete(id);for(const entry of buffered??[])if(performance.now()-entry.at<5000)receiveLegacy(entry.value);}
    for(const id of times.keys())if(!peers.has(id))times.delete(id);
  }
  async function receivePost(envelope){
    const packet=chatPost(envelope?.packet,config.room);
    if(!packet||Math.abs(now()-packet.at)>TOWN_CHAT_MAX_AGE||!sourceReady||!feedReady){rejected++;return;}
    let author=authors.get(packet.id);
    if(!author){
      if(await chatKeyId(packet.publicKey)!==packet.id){rejected++;return;}
      author={verify:await chatVerifier(packet.publicKey)};authors.set(packet.id,author);if(authors.size>512)authors.delete(authors.keys().next().value);
    }
    if(!await author.verify(envelope,packet)){rejected++;return;}
    const reply=(ok,reason='')=>publish('ack',{to:packet.id,messageId:packet.messageId,ok,reason});
    if(seen.has(packet.messageId)){await reply(true);return;}
    const at=performance.now();
    if(at-(postTimes.get(packet.id)??-Infinity)<CHAT_INTERVAL){await reply(false,'wait');return;}
    postTimes.set(packet.id,at);if(postTimes.size>1024)postTimes.delete(postTimes.keys().next().value);
    const message={id:packet.id,name:packet.name,text:packet.text,messageId:packet.messageId,origin:'battle'};
    const ok=await publish('chat',{message});if(ok){remember(packet.messageId);forwarded++;}
    await reply(ok,ok?'':'offline');
  }
  function status(kind,value){
    if(closed)return;
    const ready=value==='SUBSCRIBED';if(kind==='source'){sourceReady=ready;if(!ready){peers.clear();pending.clear();}}else feedReady=ready;
    if(feedReady)enqueue(heartbeat);health();
  }
  source.on('presence',{event:'sync'},syncPeers).on('broadcast',{event:'town'},({payload})=>receiveLegacy(payload));
  feed.on('broadcast',{event:'post'},({payload})=>{if(JSON.stringify(payload??null).length<=4096)enqueue(()=>receivePost(payload));else rejected++;});
  feed.on('broadcast',{event:'hello'},({payload})=>{
    const at=performance.now();
    if(payload?.v===1&&payload.source===config.room&&at-lastHello>=100){lastHello=at;enqueue(heartbeat);}
  });
  source.subscribe(value=>status('source',value));feed.subscribe(value=>status('feed',value));
  const timer=setInterval(()=>enqueue(heartbeat),heartbeatMs);timer.unref?.();
  return {get state(){return {sourceReady,feedReady,forwarded,rejected,queued,lastPublished};},async idle(){await queue;},
    async close(){if(closed)return;closed=true;clearInterval(timer);health();await client.removeAllChannels();client.realtime.disconnect();await queue;},
  };
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv[2]==='--generate-key'){
    const path=process.argv[3];if(!path)throw Error('Key path is required');
    const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const secret=await crypto.subtle.exportKey('jwk',pair.privateKey);await writeFile(path,JSON.stringify(secret),{mode:0o600,flag:'wx'});
    const {d,key_ops,...publicKey}=secret;console.log(JSON.stringify({kty:publicKey.kty,crv:publicKey.crv,x:publicKey.x,y:publicKey.y}));
  }else{
    const keyPath=process.env.CHAT_RELAY_KEY_FILE;if(!keyPath)throw Error('CHAT_RELAY_KEY_FILE is required');
    const info=await stat(keyPath);if(info.mode&0o077)throw Error('Relay private key must be readable only by its owner');
    const identity=await createChatIdentity(JSON.parse(await readFile(keyPath,'utf8')));
    const base=JSON.parse(await readFile(new URL('../ro-survivors-frontend-2026-12-02/standalone-town-config.json',import.meta.url),'utf8'));
    if(base.chatRelay?.publicKey&&JSON.stringify(publicChatKey(base.chatRelay.publicKey))!==JSON.stringify(identity.publicKey))throw Error('Relay key does not match frontend public key');
    const config={...base,room:process.env.CHAT_RELAY_SOURCE_ROOM??base.room};
    const healthPath=process.env.CHAT_RELAY_HEALTH_FILE??'/tmp/town-chat-relay-health.json';
    let healthWrites=Promise.resolve();
    const heartbeatMs=Number(process.env.CHAT_RELAY_HEARTBEAT_MS??10000);if(!Number.isFinite(heartbeatMs)||heartbeatMs<100||heartbeatMs>60000)throw Error('Invalid heartbeat interval');
    const relay=await createTownChatRelay({config,identity,heartbeatMs,onHealth:state=>{const body=JSON.stringify({...state,at:Date.now()});healthWrites=healthWrites.then(()=>writeFile(healthPath+'.tmp',body)).then(()=>rename(healthPath+'.tmp',healthPath)).catch(()=>{});},onError:event=>console.error(JSON.stringify({event}))});
    console.log(JSON.stringify({event:'relay_started',source:config.room,topic:townChatTopic(config.room)}));
    for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>relay.close().then(()=>healthWrites).then(()=>process.exit(0)));
  }
}
