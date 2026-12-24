// One registry shared by siege, PK and fair PvP. Only a server-side redemption
// can register a socket. Browser equipment, nicknames and saved slots are not proof.
import {isGuildArtifact} from "../ro-survivors-frontend-2026-12-02/standalone-guild-artifacts.js";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const INTERVAL = 3000, MAX_AGE = 5500;

export function battleArtifacts({redeem, rentals, now=()=>performance.now()}) {
  if (!rentals || !redeem) return null;
  const seats=new Map(), sockets=new WeakMap(), requested=new WeakSet();
  let busy=false, stopped=false;
  function apply(entry,item,remaining=0) {
    clearTimeout(entry.timer);
    if(item) entry.timer=setTimeout(()=>apply(entry,undefined),remaining).unref();
    if(entry.item===item)return;
    entry.item=item;
    entry.change(item);
  }
  function remove(entry) {
    if(seats.get(entry.seat)!==entry)return;
    seats.delete(entry.seat);
    sockets.delete(entry.socket);
    apply(entry,undefined);
  }
  async function poll() {
    if(stopped||busy||!seats.size)return;
    busy=true;
    try {
      const entries=[...seats.values()];
      for(let offset=0;offset<entries.length;offset+=1024){
        const batch=entries.slice(offset,offset+1024), start=now();
        let result;
        try { result=await rentals(batch.map(e=>e.key)); }
        catch { /* Verification failure immediately clears the benefit. */ }
        for(const e of batch){
          if(seats.get(e.seat)!==e)continue;
          if(!e.live()){remove(e);continue;}
          const row=result?.[e.key];
          const ms=Number.isSafeInteger(row?.ms)?Math.min(row.ms,MAX_AGE)-(now()-start):0;
          apply(e,ms>0&&isGuildArtifact(row.item)?row.item:undefined,ms);
        }
      }
    } finally { busy=false; }
  }
  function bind(socket,user,live,change) {
    if(stopped||!user?.seat||!uuid.test(user.battle_key)||!live())return;
    const prior=sockets.get(socket);
    if(prior?.seat===user.seat&&prior.key===user.battle_key)return;
    if(prior)remove(prior);
    const other=seats.get(user.seat);
    if(other)remove(other);
    const entry={seat:user.seat,key:user.battle_key,socket,live,change};
    sockets.set(socket,entry);
    seats.set(user.seat,entry);
    socket.once("close",()=>remove(entry));
  }
  // PK and fair rooms can also contain guests. One optional ticket per
  // connection, consumed by the same account RPC as a guild war admission.
  async function claim(socket,token,live,change) {
    if(!live()||requested.has(socket)||typeof token!=="string"||!uuid.test(token))return;
    requested.add(socket);
    let user;
    try {user=await redeem(token);}catch{return;}
    bind(socket,user,live,change);
  }
  // Use a fixed cadence. A burst of joins must not cause one database call
  // per player or crowd out the other account-service requests.
  const tick=setInterval(poll,INTERVAL).unref();
  return {bind,claim,poll,close(){
    stopped=true;clearInterval(tick);
    for(const entry of seats.values())remove(entry);
  }};
}
