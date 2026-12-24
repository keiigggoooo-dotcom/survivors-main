import {uiText} from "./standalone-ui-text.js";
import {validRoomCode} from "./standalone-party-protocol.js";

export function readPartyInvitation(address) {
  try {
    const value=new URLSearchParams(new URL(address).hash.slice(1)).get("party")?.trim().toUpperCase();
    return validRoomCode(value)?value:null;
  }catch{return null;}
}

export function partyInvitationURL(address,code) {
  if(!validRoomCode(code))throw Error("Invalid party invitation");
  const url=new URL(address);
  if(url.username||url.password||!(url.protocol==="https:"||url.protocol==="http:"&&["127.0.0.1","localhost"].includes(url.hostname)))throw Error("Invalid game URL");
  url.search="";url.hash=new URLSearchParams({party:code}).toString();return url.href;
}

export function consumePartyInvitation(location=globalThis.location,history=globalThis.history) {
  const code=readPartyInvitation(location.href);if(!code)return null;
  const url=new URL(location.href),params=new URLSearchParams(url.hash.slice(1));params.delete("party");url.hash=params.toString();
  history.replaceState(history.state,"",url.href);
  globalThis.dispatchEvent?.(new Event("ro-party-invitation-consumed"));return code;
}

export function installPartyInvitationHint(root=document.getElementById("charselect")) {
  if(!root||root.querySelector(".party-invite-hint"))return;
  const hint=document.createElement("p");hint.className="party-invite-hint";hint.setAttribute("role","status");
  const label=()=>{hint.textContent=uiText("收到隊伍邀請。選好自己的角色，再按南門，即可確認加入隊伍。");};
  label();window.addEventListener("ro-lang",label);
  (root.querySelector(".select-window > .ro-body")??root).prepend(hint);
  const update=()=>{hint.hidden=!readPartyInvitation(location.href);};
  window.addEventListener("hashchange",update);window.addEventListener("ro-party-invitation-consumed",update);update();
}
