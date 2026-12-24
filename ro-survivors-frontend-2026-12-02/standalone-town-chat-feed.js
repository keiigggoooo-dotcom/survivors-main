import {uiText} from "./standalone-ui-text.js";
import {CHAT_INTERVAL,cleanText} from './standalone-town-protocol.js';
import {townChatTopic,validTownChatSource,publicChatKey,createChatIdentity,chatKeyId,chatVerifier,chatPost,chatFeedPacket,TOWN_CHAT_MAX_AGE} from './standalone-town-chat-protocol.js';

const histories=new Map();
let authorIdentity;
const identity=()=>authorIdentity??=createChatIdentity();
export function rememberTownChat(message){
  if(!validTownChatSource(message.source))return false;
  let history=histories.get(message.source);
  if(!history){history={messages:[],ids:new Set()};histories.set(message.source,history);if(histories.size>4)histories.delete(histories.keys().next().value);}
  if(history.ids.has(message.messageId))return false;
  history.ids.add(message.messageId);if(history.ids.size>4096)history.ids.delete(history.ids.values().next().value);
  history.messages.push({...message});if(history.messages.length>80)history.messages.shift();return true;
}
export const recentTownChat=source=>(histories.get(source)?.messages??[]).map(message=>({...message}));
export const nativeTownMessage=message=>({ch:'general',name:message.name+(message.origin==='battle'?uiText("（出團）"):''),text:message.text,
  id:message.origin==='town'?message.id:undefined,self:message.self===true,messageId:message.messageId,source:message.source});

// A separate chat-only topic. Never subscribe to the legacy motion topic,
// Presence or an inbox here; battle players remain absent from the south gate.
export async function createTownChatFeed({config,configLoader,onMessage=()=>{},onStatus=()=>{},onSource=()=>{},client,clientFactory,signal,staleMs=30000,ackMs=6000}){
  let settings=config;
  try{settings??=await(configLoader?configLoader():fetch(new URL('./standalone-town-config.json',import.meta.url),{signal}).then(response=>{if(!response.ok)throw Error();return response.json();}));}
  catch{onStatus('unavailable');return null;}
  if(signal?.aborted)return null;
  if(!settings.chatRelay?.enabled||!validTownChatSource(settings.room)||!settings.supabaseUrl?.startsWith('https://')||!publicChatKey(settings.chatRelay.publicKey)){onStatus('unavailable');return null;}
  const verify=await chatVerifier(settings.chatRelay.publicKey),relayId=await chatKeyId(settings.chatRelay.publicKey),author=await identity();
  if(signal?.aborted)return null;
  onSource(settings.room);
  if(signal?.aborted)return null;
  const ownClient=!client;
  const createClient=clientFactory??(ownClient?(await import('./vendor/supabase-client.js')).createClient:null);
  client??=createClient(settings.supabaseUrl,settings.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},realtime:{heartbeatIntervalMs:20000}});
  const feed=client.channel(townChatTopic(settings.room),{config:{broadcast:{ack:true,self:false}}});
  const pending=new Map(),seen=new Set();
  let closed=false,subscribed=false,online=false,lastGood=-Infinity,lastSent=-Infinity,queue=Promise.resolve(),queued=0,state='connecting';
  function status(next){online=next==='online';if(state!==next){state=next;onStatus(next);}}
  const finish=(id,result)=>{const entry=pending.get(id);if(!entry)return;clearTimeout(entry.timer);pending.delete(id);entry.resolve(result);};
  function disconnected(){subscribed=false;status('reconnecting');for(const id of pending.keys())finish(id,{ok:false,reason:'offline'});}
  async function receive(envelope){
    const packet=chatFeedPacket(envelope?.packet,settings.room);
    if(!packet||packet.relay!==relayId||Math.abs(Date.now()-packet.at)>TOWN_CHAT_MAX_AGE||!await verify(envelope,packet)||closed||!subscribed)return;
    lastGood=performance.now();
    if(packet.kind==='status'){status(packet.online&&globalThis.navigator?.onLine!==false?'online':'reconnecting');return;}
    status(globalThis.navigator?.onLine===false?'reconnecting':'online');
    if(packet.kind==='ack'){
      if(packet.to===author.id)finish(packet.messageId,{ok:packet.ok,reason:packet.reason});return;
    }
    const message={...packet.message,source:settings.room,self:packet.message.id===author.id};
    if(message.self)finish(message.messageId,{ok:true});
    if(seen.has(message.messageId))return;
    seen.add(message.messageId);if(seen.size>4096)seen.delete(seen.values().next().value);
    onMessage(message);
  }
  feed.on('broadcast',{event:'chat'},({payload})=>{
    if(closed||queued>=512||JSON.stringify(payload??null).length>4096)return;queued++;
    queue=queue.then(()=>receive(payload)).catch(()=>{}).finally(()=>{queued--;});
  });
  onStatus('connecting');
  feed.subscribe(value=>{
    if(closed)return;
    if(value==='SUBSCRIBED'){
      subscribed=true;lastGood=performance.now();status('connecting');
      void feed.send({type:'broadcast',event:'hello',payload:{v:1,source:settings.room}}).catch(()=>{});
    }else disconnected();
  });
  const timer=setInterval(()=>{if(subscribed&&performance.now()-lastGood>staleMs)status('reconnecting');},Math.min(1000,staleMs/2));
  const offline=()=>{status('reconnecting');for(const id of pending.keys())finish(id,{ok:false,reason:'offline'});};
  const resume=()=>{if(!closed&&subscribed)void feed.send({type:'broadcast',event:'hello',payload:{v:1,source:settings.room}}).catch(()=>{});};
  globalThis.addEventListener?.('offline',offline);globalThis.addEventListener?.('online',resume);
  let api;const aborted=()=>{void api?.close();};signal?.addEventListener('abort',aborted,{once:true});
  api={source:settings.room,get online(){return online&&!closed;},
    async send(name,value){
      const text=cleanText(value),at=performance.now();
      if(closed||!online||!text)return {ok:false,reason:'offline'};
      if(at-lastSent<CHAT_INTERVAL||pending.size>=8)return {ok:false,reason:'wait'};
      lastSent=at;
      const packet=chatPost({v:1,kind:'post',source:settings.room,id:author.id,name,text,messageId:crypto.randomUUID(),at:Date.now(),publicKey:author.publicKey},settings.room);
      if(!packet)return {ok:false,reason:'invalid'};
      const envelope=await author.sign(packet);
      if(closed||!online)return {ok:false,reason:'offline'};
      return new Promise(resolve=>{
        pending.set(packet.messageId,{resolve,timer:setTimeout(()=>finish(packet.messageId,{ok:false,reason:'timeout'}),ackMs)});
        void feed.send({type:'broadcast',event:'post',payload:envelope}).then(result=>{if(result!=='ok')finish(packet.messageId,{ok:false,reason:'offline'});}).catch(()=>finish(packet.messageId,{ok:false,reason:'offline'}));
      });
    },
    async close(){
      if(closed)return;closed=true;clearInterval(timer);globalThis.removeEventListener?.('offline',offline);globalThis.removeEventListener?.('online',resume);signal?.removeEventListener('abort',aborted);
      for(const id of pending.keys())finish(id,{ok:false,reason:'offline'});
      await client.removeChannel(feed);
      if(ownClient){await client.removeAllChannels();client.realtime.disconnect();}
    },
  };
  return api;
}
