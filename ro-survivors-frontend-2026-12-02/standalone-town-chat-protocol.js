import {cleanText,validPeerId,TOWN_VERSION,TOWN_MAP} from "./standalone-town-protocol.js";

export const TOWN_CHAT_VERSION=1;
export const TOWN_CHAT_MAX_AGE=300000;
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const utf8=new TextEncoder();
export const townChatTopic=source=>`${source}:chat-v1`;
export const validTownChatSource=value=>typeof value==='string'&&/^[a-z0-9:-]{1,80}$/.test(value);
const encode=buffer=>btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),char=>char.charCodeAt(0));

export function publicChatKey(value){
  return record(value)&&value.kty==='EC'&&value.crv==='P-256'&&value.d===undefined
    &&[value.x,value.y].every(part=>typeof part==='string'&&/^[A-Za-z0-9_-]{43}$/.test(part))
    ?{kty:'EC',crv:'P-256',x:value.x,y:value.y}:null;
}
export async function chatKeyId(publicKey){
  const key=publicChatKey(publicKey);if(!key)throw Error('Invalid public chat key');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(`ro-town-chat-v1:${JSON.stringify(key)}`)));
  const hex=[...digest.slice(0,16)].map(value=>value.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
export async function createChatIdentity(privateJwk){
  let privateKey,publicKey;
  if(privateJwk){
    const {d,...candidate}=privateJwk;publicKey=publicChatKey(candidate);
    if(!publicKey||typeof d!=='string')throw Error('Invalid private chat key');
    privateKey=await crypto.subtle.importKey('jwk',{...publicKey,d},{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  }else{
    const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
    publicKey=publicChatKey(await crypto.subtle.exportKey('jwk',pair.publicKey));privateKey=pair.privateKey;
  }
  const id=await chatKeyId(publicKey);
  return {id,publicKey,async sign(packet){
    return {packet,signature:encode(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,utf8.encode(JSON.stringify(packet))))};
  }};
}
export async function chatVerifier(publicKey){
  const key=publicChatKey(publicKey);if(!key)throw Error('Invalid public chat key');
  const imported=await crypto.subtle.importKey('jwk',key,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  return async(envelope,packet)=>{
    if(!packet||typeof envelope?.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(envelope.signature))return false;
    try{return await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},imported,decode(envelope.signature),utf8.encode(JSON.stringify(packet)));}
    catch{return false;}
  };
}
export function relayPeer(value,id){
  const name=cleanText(value?.name,24);
  return value?.v===TOWN_VERSION&&value.map===TOWN_MAP&&value.id===id&&validPeerId(id)&&name?{id,name}:null;
}
export function legacyTownChat(value,peer){
  const payload=value?.payload,text=cleanText(payload?.text);
  return value?.v===TOWN_VERSION&&value.map===TOWN_MAP&&value.kind==='chat'&&validPeerId(value.id)&&peer?.id===value.id
    &&validPeerId(payload?.messageId)&&typeof payload.text==='string'&&payload.text.length<=640&&text
    &&['local','general'].includes(payload.channel??'local')
    ?{id:peer.id,name:peer.name,text,messageId:payload.messageId,origin:'town'}:null;
}
export function chatPost(value,source){
  const key=publicChatKey(value?.publicKey),name=cleanText(value?.name,24),text=cleanText(value?.text);
  if(!record(value)||value.v!==TOWN_CHAT_VERSION||value.kind!=='post'||value.source!==source
    ||!validTownChatSource(source)||!validPeerId(value.id)||!validPeerId(value.messageId)||!key||!name||!text
    ||typeof value.text!=='string'||value.text.length>640||!Number.isSafeInteger(value.at))return null;
  return {v:1,kind:'post',source,id:value.id,name,text,messageId:value.messageId,at:value.at,publicKey:key};
}
export function chatFeedPacket(value,source){
  if(!record(value)||value.v!==1||value.source!==source||!validTownChatSource(source)||!validPeerId(value.relay)
    ||!validPeerId(value.session)||!Number.isSafeInteger(value.seq)||value.seq<1||!Number.isSafeInteger(value.at))return null;
  const common={v:1,kind:value.kind,source,relay:value.relay,session:value.session,seq:value.seq,at:value.at};
  if(value.kind==='status'&&typeof value.online==='boolean')return {...common,online:value.online};
  if(value.kind==='ack'&&validPeerId(value.to)&&validPeerId(value.messageId)&&typeof value.ok==='boolean'
    &&['','wait','offline','invalid'].includes(value.reason))return {...common,to:value.to,messageId:value.messageId,ok:value.ok,reason:value.reason};
  const message=value.message,name=cleanText(message?.name,24),text=cleanText(message?.text);
  if(value.kind!=='chat'||!record(message)||!validPeerId(message.id)||!validPeerId(message.messageId)||!name||!text
    ||typeof message.text!=='string'||message.text.length>640||!['town','battle'].includes(message.origin))return null;
  return {...common,message:{id:message.id,name,text,messageId:message.messageId,origin:message.origin}};
}
