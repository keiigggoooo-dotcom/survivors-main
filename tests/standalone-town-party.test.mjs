import test from "node:test";
import assert from "node:assert/strict";
import {mountTownPartyInvites} from "../ro-survivors-frontend-2026-12-02/standalone-town-party.js";

class Node {
  children=[];dataset={};hidden=false;
  append(...children){this.children.push(...children);}
  setAttribute(){} focus(){} remove(){}
  querySelector(){return this.children.find(child=>child.type==='button');}
}

test("direct invitations require consent, expire, keep existing parties and join at most once",async t=>{
  const roots=new Map([['lobby-ui',new Node()],['lobby-labels',new Node()]]),timers=[];
  t.mock.method(globalThis,'setInterval',callback=>{timers.push(callback);return 0;});
  t.mock.method(globalThis,'clearInterval',()=>{});
  const previous=globalThis.document;
  globalThis.document={createElement:()=>new Node(),getElementById:id=>roots.get(id),querySelector:()=>null};
  t.after(()=>{globalThis.document=previous;});
  let now=100000,partyRoom=null,available=true,joining,joinCount=0;
  t.mock.method(Date,'now',()=>now);
  const peer={id:crypto.randomUUID(),name:'同名玩家',partyInvites:true},sent=[],notes=[];
  const network={online:true,peer:id=>available&&id===peer.id?peer:null,async sendParty(id,data){sent.push({id,data});return {ok:true};}};
  const party={get room(){return partyRoom;},busy:false,async joinInvitation(code){joinCount++;assert.equal(code,'ABC234');await new Promise(resolve=>{joining=resolve;});return true;},async ensureRoom(){return partyRoom;}};
  const controller=mountTownPartyInvites({lobby:{},getNetwork:()=>network,getParty:()=>party,system:text=>notes.push(text)});
  const panel=roots.get('lobby-ui').children[0],buttons=panel.children[1].children[2].children,[accept,decline]=buttons;
  const invite=()=>({id:peer.id,name:peer.name,data:{type:'invite',inviteId:crypto.randomUUID(),code:'ABC234',expiresAt:now+60000}});
  const first=invite();controller.receive(first);assert.equal(panel.hidden,false);assert.equal(joinCount,0);
  decline.onclick();assert.equal(panel.hidden,true);assert.equal(sent.at(-1).data.status,'declined');assert.equal(sent.at(-1).id,peer.id);
  controller.receive(first);assert.equal(panel.hidden,true,'a replay cannot open another prompt');
  now+=11000;controller.receive(invite());now+=61000;timers[0]();await accept.onclick();assert.equal(joinCount,0);assert.equal(panel.hidden,true);
  partyRoom={code:'XYZ234'};controller.receive(invite());assert.equal(panel.hidden,true);assert.equal(sent.at(-1).data.status,'busy');assert.equal(partyRoom.code,'XYZ234');
  partyRoom=null;controller.receive(invite());available=false;await accept.onclick();assert.equal(joinCount,0);assert.equal(panel.hidden,true);
  available=true;now+=11000;controller.receive(invite());
  const accepted=accept.onclick();await accept.onclick();assert.equal(joinCount,1,'double acceptance cannot mint a second room membership');assert.equal(accept.disabled,true);
  joining();await accepted;assert.equal(panel.hidden,true);assert.equal(sent.at(-1).data.status,'accepted');
  controller.destroy();
});
