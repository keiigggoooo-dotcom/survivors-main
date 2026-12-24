import { enterBattle, leaveBattle, battleMessage } from "./standalone-battle-entry.js";
import {uiText} from "./standalone-ui-text.js";
import { warRanking } from "./standalone-guild-war-ranking.js";
import { mountWarHistory } from "./standalone-guild-war-history.js";
import {partyServerURL} from "./standalone-party-client.js";
import {WAR_ATTRIBUTES,warBudget,warSpent,warBaseStats,characterAllocation,WAR_JOBS,WAR_CARDS,STANDARD,WAR_STAGE,WAR_GUARDIANS,WAR_MONSTERS,WAR_WEAPONS,WAR_PROTOCOL,WAR_RESTART_MS,DEFENDER_PRIORITY_MS,METAL_REGEN,METAL_PROTECTION_MS,freshBuild,warBuild,warStats,
  SLOTS,warAppearance,gearOptions,warSlots,warCards,cardType,cardList,cardCapacity,warSkillSelection,equipWeapon,equipOffhand,validWarTalents,guaranteedChests,chestLimit} from "./standalone-guild-war-rules.js";
import {mountNativeWar,metalWaitText} from "./standalone-guild-war-view.js";
import {warLoadout,WAR_RECORD_SLOTS} from "./standalone-guild-war-loadout.js";

// Frozen at the last v11 deployment without card discovery. Never infer that
// an older battle node supports a new card just because the website lists it.
const legacyCards=new Set([
  4001,4002,4003,4004,4006,4007,4008,4009,4010,4012,4014,4015,4016,4017,4019,4020,4021,4022,4023,4024,
  4025,4026,4027,4028,4029,4030,4033,4034,4035,4037,4038,4040,4041,4044,4047,4048,4049,4052,4054,4055,
  4060,4061,4066,4069,4073,4074,4075,4077,4079,4080,4084,4085,4086,4089,4090,4091,4093,4094,4095,4098,
  4100,4102,4103,4109,4110,4111,4113,4114,4115,4117,4118,4120,4122,4123,4125,4127,4128,4129,4131,4136,
  4137,4140,4142,4143,4144,4146,4147,4155,4156,4157,4159,4166,4168,4172,4174,4178,4179,4183,4185,4190,
  4195,4196,4197,4199,4204,4206,4210,4211,4212,4217,4221,4224,4225,4227,4229,4235,4239,4243,4244,4251,
  4255,4256,4259,4266,4283,4287,4290,4291,4292,4293,4296,4297,4299,4301,4306,4313,4314,4318,4322,4323,
  4324,4328,4330,4372,4375,4415,4417,4524,4525,4625,4626,95061,95062,95063,95064,95065,95092,95093,95101,95102,
  300297,
]);

// Cosmetic inventory icons for the issued variants, in STANDARD order.
const gearIcons={headgear:[2299,2211,2275,2234],shield:[2103,2101],armor:[2316,2314,2305,2321],
  garment:[2505,2503],shoes:[2411,2403,2405,2402],accessory:[2605,2610]};
const statusText={
  closed:"公會戰目前未開放。",
  cancelled:"管理員已取消本場，不計分，城主維持不變。",
  upgrade:"前端與戰鬥服務版本不同，請重新整理或等候伺服器更新。",
  membership:"會籍已變更，請重新確認。",unavailable:"戰鬥服務暫時無法驗證會籍。",
  build:"請確認素質、職業天賦、技能、裝備與插槽。", ended:"上一場已結束，請重新開啟公會戰。",
  switched:"本場已代表另一公會參戰。",replaced:"已在其他視窗出戰。",
  locked:"請先離開原戰場，再以新配置進場。",
  restarting:"華麗金屬已被擊破，請等倒數結束再進場。",
  defender_priority:"守方優先進場，請等進場倒數結束。",
  restarted:"華麗金屬已被擊破，戰場已重開，請重新進場。",
  party:"隊伍或連線已變更，請全員確認隊伍後重新進場。",
  party_guild:"組隊進場須全員加入同一個公會，隊伍尚未進場。",
  party_cancelled:"隊友取消或未通過檢查，請全員重新按「組隊進場」。",
  party_timeout:"等候逾時，請確認全員同公會並一起按「組隊進場」。",
  respawning:"請等復活倒數結束後再進場。",
  expired:"連線已過期，請重新進場。",rate:"操作太頻繁，請稍後重試。",
};
// Looked up when shown, so a language change applies to the next message.
const labels=new Proxy(statusText,{get:(table,key)=>Object.hasOwn(table,key)?uiText(table[key]):undefined});
// The rules module is shared with the battle service and keeps the source names.
const effectText=effects=>effects.split(" · ").map(part=>{
  const [,label,amount]=part.match(/^(\S+) ([+-].+)$/)??[];
  return label?uiText(label)+" "+amount:uiText(part);
}).join(" · ");
const text=(tag,copy,cls)=>{
  const e=document.createElement(tag);
  if(copy!=null)e.textContent=copy;
  if(cls)e.className=cls;
  return e;
};
function button(copy,click,primary=false){
  const b=text("button",copy,"ro-btn small"+(primary?" primary":""));
  b.type="button";b.onclick=click;return b;
}
function picture(source) {
  const img=document.createElement("img");img.alt="";img.loading="lazy";
  if(source)img.src=source;
  return img;
}
function timeOf(ms) {
  return new Date(ms).toLocaleTimeString("zh-TW",{timeZone:"Asia/Taipei",hour12:false,hour:"2-digit",minute:"2-digit"});
}
const warDate=new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const hhmm=n=>String(Math.floor(n/60)%24).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const slotText=(start,duration)=>hhmm(start)+"–"+(start+duration>=1440?uiText("隔日 "):"")+hhmm(start+duration);
function changeText(change){
  const when=change.effectiveAt!=null?warDate.format(change.effectiveAt):uiText("下一場");
  const prefix=uiText("{0} 起　{1}",when,change.reopens?uiText("恢復開放，"):"");
  if(!change.enabled)return uiText("{0}關閉公會戰",prefix);
  const {schedule,duration,startMinute,interval,days,rightMinute,rightDuration}=change;
  if(schedule==="manual")return uiText("{0}手動開戰，每場 {1} 分鐘",prefix,duration);
  if(schedule==="repeat")return uiText("{0}以 {1} 為基準，每 {2} 分鐘開戰，每場 {3} 分鐘",prefix,hhmm(startMinute),interval,duration);
  const week=days===127?uiText("每天"):uiText("每週{0}",uiText("日,一,二,三,四,五,六").split(",").filter((_,i)=>days&(1<<i)).join("、"));
  return prefix+week+" "+(schedule==="dual"?uiText("左旗 {0}、右旗 {1}",slotText(startMinute,duration),slotText(rightMinute,rightDuration)):slotText(startMinute,duration));
}

// Retain the display when leaving for town. Only the server can admit a seat.
const respawnWaits=new Map();

// A player can hold just one 15-second pass. Only prepare the opaque token,
// never a permission decision: redemption checks the current role and lease.
// The second pass doubles as the usual 20-second membership renewal.
// A server that sends renewAfter keeps a fighter through failed renewals, so
// just try again. Older ones let go 35 seconds after the last good one.
export function warPasses({ticket,send,failed,pending,renewAfter},skills){
  const often=20000,retryAfter=15000,maxAge=11000; // keep 4s for transit and redemption
  const lenient=renewAfter>often;
  let reserve,refresh,renew,closed=false,phase="idle",skill;
  function prepare(){
    if(reserve?.loading)return;
    const pass=reserve={at:Date.now(),loading:true};
    pass.value=ticket().catch(()=>null).finally(()=>{pass.loading=false;});
  }
  function schedule(retry=false){
    if(skills?.recall){
      prepare();
      refresh=setTimeout(prepare,often/2);
    }
    renew=setTimeout(dispatch,retry?retryAfter:lenient&&!skills?.recall?renewAfter:often);
  }
  async function dispatch(){
    clearTimeout(renew);clearTimeout(refresh);
    phase="issuing";
    const pass=reserve;
    reserve=null;
    try{
      let token=await pass?.value;
      if(closed)return;
      // Measure from request start. A throttled tab may have missed both timers.
      const age=pass && Date.now()-pass.at;
      if(!token||age<0||age>maxAge)token=await ticket();
      if(closed)return;
      if(!token)return failed("membership");
      // A click while the renewal is still fetching can use that same pass.
      phase=skill?"skill":"renew";
      send({t:phase,token,skill});
    }catch{
      if(closed)return;
      if(!lenient)return failed("unavailable");
      phase="idle";
      if(skill){pending(null);skill=undefined;failed("skill");}
      schedule(true);
    }
  }
  schedule();
  return {
    cast(id){
      if(closed||skill)return;
      skill=id;
      pending(skill);
      if(phase==="idle")void dispatch();
    },
    receive(packet){
      skills=packet.skills;
      if(!skills?.recall)clearTimeout(refresh);
      // An ally's cast also updates our buttons, but doesn't acknowledge our pass.
      if(!packet.ack||closed||phase==="idle"||phase==="issuing")return;
      // Issuing before a renewal is redeemed would invalidate its one-use token.
      if(phase==="renew"&&skill&&skills?.[skill])return void dispatch();
      phase="idle";
      if(skill)pending(null);
      skill=undefined;
      schedule(packet.retry);
    },
    close(){
      closed=true;
      clearTimeout(renew);clearTimeout(refresh);
      reserve=null;
      if(skill)pending(null);
    },
  };
}

export function openGuildWar({profile,guild,member,native,current,emblem,ticket,onClose,suspend,resume,getParty=()=>undefined,takeParty,getMerit}){
  const {gender}=profile.look, job=profile.look.promotion??profile.look.job, def=WAR_JOBS[job];
  if(!def)throw Error("job");
  const root=text("dialog",null,"ro-window");
  root.id="guild-war";root.setAttribute("aria-label",uiText("公會戰"));
  root.innerHTML=`<div class="ro-title"><strong>${uiText("公會戰 · 普隆德拉")}</strong><button type="button" class="ro-btn small">${uiText("返回公會")}</button></div><div class="war-sheet"><div class="war-round"></div><div class="war-availability" aria-label="${uiText("開戰狀態")}"><div class="war-current" aria-live="polite" aria-atomic="true"><b></b><span></span></div><div class="war-upcoming" hidden></div></div><div class="war-phase" role="timer" hidden></div><nav></nav><section></section><div class="war-bottom"><span role="status"></span></div></div>`;
  const get=key=>root.querySelector(key), content=get("section"), status=get('[role="status"]');
  const tools=get(".war-bottom"),head=get(".war-round"),nav=get("nav");
  const availability=get(".war-availability"),upcoming=get(".war-upcoming");
  let settled=false,unavailable=false,upcomingKey;
  const close=()=>scene?void leave("close"):root.close();
  get(".ro-title button").onclick=close;
  document.body.append(root);
  const source=characterAllocation(current);
  const memory=warLoadout(member,job,undefined,gender,current),saved=memory.read();
  const advancedJob=def.advancements?.[gender]===current?.advancedJob?current?.advancedJob:undefined;
  let admission=null,entryConfig;
  let build=saved?.build??freshBuild(job,current),page="stats",endpoint,round,arena,socket,retry,timeout,entryEpoch,disposed=false;
  // Keep the last visit's kit editable for the rest of this round. A new
  // round or a change of advancement starts from the character's own tree.
  let enteredStart=build.advancedJob===advancedJob?saved?.start:null;
  build.advancedJob=advancedJob;
  // The arena sends a frame every 100 ms, so silence means the connection is
  // gone, long before the browser reports it as closed.
  const staleMs=5000,rejoinMs=60000;
  let watch,heardAt=0,lostAt=0;
  let connecting=false,retries=0,pendingStatus,validUntil=0,scene,returning=false;
  let treeJob=job,branch=build.spec??0,closeTalents,cards,refreshCardOptions,serverCards=legacyCards;
  const supported=id=>serverCards.has(id);
  const selection=()=>warSkillSelection(job,build,gender);
  const readyPage=()=>enteredStart!=null||!selection().needsConfirmation?"summary":"stats";
  const remember=()=>memory.save(build,enteredStart);
  const preview=()=>native.preview(profile,{...build,weaponId:WAR_WEAPONS[build.gear.weapon].id});
  const characterTree=readCharacterTalents();
  function readCharacterTalents(){
    const spec=def.base&&[0,1,2].includes(current?.spec)?current.spec:null;
    const secondarySpec=advancedJob&&spec!==null&&[0,1,2].includes(current.secondarySpec)&&
      current.secondarySpec!==spec?current.secondarySpec:undefined;
    const original=current?.talents??{};
    const talents=native.importTalents(preview(),original,spec,secondarySpec);
    const valid=validWarTalents(job,talents,spec,gender,{advancedJob,secondarySpec});
    const skipped=!valid||Object.keys(original).some(id=>original[id]>0&&original[id]!==talents[id]);
    return {talents:valid?talents:{},spec:valid?spec:null,secondarySpec:valid?secondarySpec:undefined,skipped};
  }
  function applyCharacterTalents(){
    build={...build,talents:{...characterTree.talents},spec:characterTree.spec,secondarySpec:characterTree.secondarySpec};
    build.skills=selection().chosen;
    treeJob=job;branch=build.spec??0;
  }
  function matchesCharacterTree(){
    return characterTree.spec===build.spec && characterTree.secondarySpec===build.secondarySpec &&
      Object.keys(characterTree.talents).length===Object.keys(build.talents).length &&
      Object.entries(characterTree.talents).every(([id,n])=>build.talents[id]===n);
  }
  const slotCards=key=>cardList(build,key).filter(id=>WAR_CARDS[id].slot===cardType(key));
  const gearName=key=>key==="offhand"?uiText("副手{0}",uiText(WAR_WEAPONS[build.gear.offhand].name))
    :key==="weapon"&&build.gear.offhand!==undefined?uiText("主手{0}",uiText(WAR_WEAPONS[build.gear.weapon].name)):uiText(STANDARD[key][build.gear[key]][0]);
  function weaponName({gear}){
    if(gear.offhand===undefined)return STANDARD.weapon[gear.weapon][0];
    const main=uiText(WAR_WEAPONS[gear.weapon].name),side=uiText(WAR_WEAPONS[gear.offhand].name);
    return main===side?uiText("雙持{0}",main):main+"＋"+side;
  }
  function notify(copy){status.textContent=copy;}
  function showMerit(result){
    const balance=getMerit?.();
    const rules=round?.meritRules;
    if(!balance||!rules)return;
    const row=(result??round).rows.find(r=>r.id===balance.guild);
    if(result&&row?.merit==null)return;
    const summary=text("div",null,"war-merit-summary");
    const current=uiText("本場 +{0}",(row?.merit??0).toLocaleString("zh-TW"));
    const bonus=row?.winnerMerit?uiText("（含城主獎勵 +{0}）",row.winnerMerit):"";
    const label=result?uiText("公會戰功　{0}{1}",current,bonus):uiText("可用戰功 {0}{1}",balance.available.toLocaleString("zh-TW"),round.open?"　"+current:"");
    const winnerRule=rules.winner?uiText("，結算城主 +{0}",rules.winner):"";
    summary.append(text("strong",label,"war-merit"),text("span",result
      ?uiText("戰功由全體會員共用，入帳後可在公會情報查看。")
      :uiText("擊破華麗金屬 +{0}，擊殺敵方玩家 +{1}{2}。戰功跨場累積，全會共用。",rules.capture,rules.kill,winnerRule)));
    content.prepend(summary);
  }
  let records;
  function historyButton(back){
    return button(uiText("歷史戰績"),()=>{
      if(!endpoint)return notify(uiText("公會戰服務尚未連線。"));
      const host=text("div");
      const link=text("a",uiText("開啟獨立戰績頁 ↗"),"war-public-link");
      link.href=endpoint.href+"/records";
      link.target="_blank";
      link.rel="noopener noreferrer";
      head.replaceChildren(text("b",uiText("公會戰歷史戰績")));
      nav.replaceChildren();
      content.replaceChildren(host);
      content.scrollTop=0;
      tools.replaceChildren(link,button(uiText("返回"),()=>{
        records.destroy();
        records=null;
        back();
      },true));
      records=mountWarHistory(host,endpoint.href+"/history",uiText);
    });
  }
  const phase=get(".war-phase");
  const occupied=name=>uiText("{0}已佔領",name.endsWith("公會")?name:uiText("{0}公會",name));
  let phaseTimer,receivedAt=0,victory;
  const guildId=getMerit?.()?.guild;
  const defending=()=>guildId?round.holder===guildId:round.rows.some(row=>row.id===round.holder&&row.name===guild);
  const remaining=until=>until-round.now-(performance.now()-receivedAt);
  const priorityLeft=()=>round?.attackersEnterAt&&!round.restartAt?Math.max(0,remaining(round.attackersEnterAt)):0;
  let wait=respawnWaits.get(member),waitTimer;
  function rememberWait(ms,epoch,grouped=false){
    wait=ms>0?{until:performance.now()+ms,start:round.start,epoch,grouped}:null;
    // A teammate's longer wait only applies to this group attempt.
    if(!wait)respawnWaits.delete(member);
    else if(!grouped)respawnWaits.set(member,wait);
  }
  function updateWait(){
    clearTimeout(waitTimer);
    const enter=get("#war-enter");
    if(scene||disposed||!enter)return;
    const revive=wait?wait.until-performance.now():0;
    if(wait&&revive<=0)rememberWait(0);
    const priority=priorityLeft();
    const left=Math.max(revive,priority&&!defending()?priority:0);
    const seconds=Math.ceil(left/1000);
    enter.disabled=unavailable||round?.paused||round?.open===false||seconds>0||!!round?.restartAt;
    const countdown=left>revive?uiText("進場倒數 "):wait?.grouped?uiText("隊員復活 "):uiText("復活倒數 ");
    enter.textContent=unavailable||round?.paused?uiText("暫停進場"):round?.rules?.enabled===false?uiText("已關閉"):round?.open===false?uiText("尚未開放"):seconds>0?uiText("{0} 秒",countdown+seconds):enter.dataset.label;
    if(seconds>0){
      waitTimer=setTimeout(updateWait,left-(seconds-1)*1000+5);
      // A capture can release an offline player before the original deadline.
      if(wait&&!connecting&&round&&performance.now()-receivedAt>=2000)void loadStatus(true);
    }
  }
  function setRound(next){
    round=next;
    unavailable=false;
    renderAvailability();
    receivedAt=performance.now();
    if(wait&&(wait.start!==next.start||wait.epoch!==next.epoch))rememberWait(0);
    updatePhase();
  }
  // Use server time, including time spent loading the town between sieges.
  function updatePhase(){
    clearTimeout(phaseTimer);
    const owner=round.rows.find(row=>row.id===round.holder);
    const priority=priorityLeft();
    const left=priority||remaining(round.restartAt||round.metalProtectedUntil);
    const seconds=Math.ceil(left/1000);
    phase.hidden=!(seconds>0);
    updateWait();
    if(seconds>0){
      if(round.restartAt)phase.textContent=uiText("{0}，{1} 秒後重新開始。",occupied(owner.name),seconds);
      else if(priority)phase.textContent=uiText("{0}優先進場，{1} 秒後開放攻方進場。",defending()?uiText("我方"):uiText("守方"),seconds);
      else phase.textContent=metalWaitText(seconds,defending());
      phaseTimer=setTimeout(updatePhase,left-(seconds-1)*1000+5);
    }else if(round.restartAt&&!scene&&!disposed){
      validUntil=0;
      void loadStatus(true);
    }else if(round.open===false&&round.nextStart>round.now&&round.nextStart-round.now<=10000){
      // Don't lose the entire priority window waiting for the next status poll.
      phaseTimer=setTimeout(refreshStatus,remaining(round.nextStart)+5);
    }
  }
  function showCapture({guild:name,emblem:crest,pixels,seconds}){
    if(!victory){
      rememberWait(0);
      victory=text("div");
      victory.id="guild-war-capture";
      victory.innerHTML=`<strong></strong><span role="timer"><b></b> ${uiText("秒後返回戰前準備")}</span><i aria-hidden="true"></i>`;
      victory.querySelector("strong").textContent=occupied(name);
      victory.prepend(emblem(crest,pixels));
      arena?.captured(victory);
    }
    victory.querySelector("b").textContent=seconds;
    victory.style.setProperty("--remaining",seconds*1000/WAR_RESTART_MS);
  }
  const hours=state=>state?.end>0 && state.end%3600000===0;
  const flagLabel=side=>side==="left"?uiText("左旗　"):side==="right"?uiText("右旗　"):"";
  function renderAvailability(){
    let kind="loading",label=uiText("讀取中"),info=uiText("正在確認戰場狀態");
    if(unavailable || round?.paused){
      kind="paused";label=uiText("暫停進場");info=unavailable?uiText("暫時無法取得戰況，正在重新連線"):uiText("戰場暫停中");
    }else if(round?.rules?.enabled===false){
      kind="closed";label=uiText("已關閉");info=uiText("目前停止開放，城主維持不變");
    }else if(round?.open===false){
      kind="waiting";label=uiText("等待開戰");
      info=round.nextStart?uiText("下場　{0}{1}（台灣時間）",flagLabel(round.nextCastle),warDate.format(round.nextStart)):uiText("尚未安排下一場");
    }else if(round){
      kind="live";label=uiText("戰鬥中");
      info=uiText("{0}–{1}{2}（台灣時間）",flagLabel(round.castle)+timeOf(round.start),round.end-round.start>=86400000||timeOf(round.end)<timeOf(round.start)?uiText("隔日 "):"",timeOf(round.end));
    }
    availability.dataset.state=kind;
    const badge=get(".war-current b"),detail=get(".war-current span");
    if(badge.textContent!==label)badge.textContent=label;
    if(detail.textContent!==info)detail.textContent=info;
    const lines=unavailable?[]:(round?.scheduleChanges??[]).map(changeText);
    if(lines.length && !(kind==="live" || kind==="waiting"&&round.nextStart))lines[0]+=uiText("（台灣時間）");
    const key=lines.join("\n");
    if(upcomingKey===key)return;
    upcomingKey=key;
    upcoming.hidden=!lines.length;
    upcoming.replaceChildren();
    if(!lines.length)return;
    const first=text("div");
    first.append(text("b",uiText("排程預告")),text("span",lines[0]));
    upcoming.append(first);
    if(lines.length>1){
      const more=text("details");
      more.append(text("summary",uiText("另有 {0} 筆變更",lines.length-1)));
      for(const line of lines.slice(1))more.append(text("div",line));
      upcoming.append(more);
    }
  }
  function closedText(state){
    if(state.rules?.enabled===false||!state.nextStart)return labels.closed;
    return uiText("尚未開放　下次開戰 {0}{1}（台灣時間）",flagLabel(state.nextCastle),warDate.format(state.nextStart));
  }
  function header(){
    renderAvailability();
    head.replaceChildren(
      text("b",guild+"　·　"+profile.name+"（"+native.jobName(job,gender)+"）"),
      text("span",round && round.open!==false && !unavailable?uiText("戰場 Lv.{0}　原城主　{1}",round.level,round.owner?.name??uiText("無")):""));
  }
  function step(next){
    if(connecting)return;
    refreshCardOptions=null;
    closeTalents?.();closeTalents=null;
    page=next;
    root.classList.toggle("panel-window",page==="talents");
    content.className=page==="talents"?"ro-body panel-body":"";
    content.replaceChildren();content.scrollTop=0;
    nav.replaceChildren();tools.replaceChildren(status);
    notify("");
    const pages={stats:uiText("① 素質配點"),talents:uiText("② 職業天賦"),skills:uiText("③ 出戰技能"),gear:uiText("④ 制式裝備"),cards:uiText("⑤ 選擇卡片"),records:uiText("紀錄"),score:uiText("戰況")};
    const short={stats:uiText("素質"),talents:uiText("天賦"),skills:uiText("技能"),gear:uiText("裝備"),cards:uiText("卡片")};
    for(const [key,title] of Object.entries(pages)){
      const b=button(title,()=>step(key),page===key);
      if(short[key]){
        b.setAttribute("aria-label",title);
        b.replaceChildren(text("span",title,"war-step-full"),text("span",short[key],"war-step-short"));
      }
      b.dataset.warTab=key;
      b.setAttribute("aria-pressed",String(key===page));
      nav.append(b);
    }
    if(page==="stats"){
      renderStats();
      tools.append(button(uiText("職業天賦"),()=>step("talents"),true));
    }else if(page==="talents"){
      renderTalents();
      tools.append(button(uiText("選擇技能"),()=>step("skills"),true));
    }else if(page==="skills"){
      const plan=selection();
      const list=text("div",null,"tk-detail war-skills");
      content.append(list);
      native.renderTowerSkills(list,plan,skills=>{
        const top=list.querySelector(".tk-grow").scrollTop;
        build.skills=skills;
        remember();
        step("skills");
        content.querySelector(".tk-grow").scrollTop=top;
      },{title:uiText("出戰技能"),hint:uiText("紫色鎖定格由開局天賦提供，會占用名額。進場後只能強化已帶入的招式，離場後可重新選招。")});
      tools.append(button(uiText("選擇裝備"),()=>step("gear"),true));
      notify(uiText("已選 {0} / {1} 招",plan.equipped.length,plan.max));
    }else if(page==="gear"){
      const slots=warSlots(build.gear);
      content.append(text("p",uiText("{0}的城戰配給 · 數字為卡槽數。個人裝備、精煉、寶石和寵物不會帶入。",native.jobName(job,gender))));
      for(const row of Object.keys(STANDARD)){
        const line=text("div",null,"war-gear");
        const side=row==="shield",slot=side&&slots.offhand?slots.offhand:slots[row];
        if(!slot){
          line.append(text("b",job==="assassin"?uiText("副手"):uiText("盾牌")),text("small",job==="assassin"?uiText("拳刃占用雙手。選擇短劍或單手劍可雙持或搭配盾牌。"):uiText("雙手武器無法搭配盾牌或盾牌卡。")));
          content.append(line);
          continue;
        }
        line.append(text("b",slot[0]+" ×"+slot[1]));
        const options=text("div",null,"war-options");
        for(const k of side?["shield","offhand"]:[row])for(const i of gearOptions(job,k,gender,build.gear.weapon)){
          const [source,effects]=STANDARD[k==="offhand"?"weapon":k][i],name=uiText(source),desc=effectText(effects);
          const b=button("",()=>{
            const count=warCards(build).length;
            const removed=slots.offhand?gearName("offhand"):uiText("盾牌");
            if(k==="weapon")equipWeapon(build,i);
            else if(side)equipOffhand(build,k,i);
            else build.gear[k]=i;
            if(k==="weapon"||side)build.skills=selection().chosen;
            remember();
            const top=content.scrollTop;step("gear");content.scrollTop=top;
            if(count>warCards(build).length)notify(uiText("已卸下{0}及其卡片。",removed));
          });
          b.className="war-choice";b.dataset.slot=k;b.dataset.variant=i;
          b.setAttribute("aria-pressed",String(build.gear[k]===i));
          const copy=text("span");
          const details=k==="offhand"?uiText("武器卡 ×{0} · 攻擊 +{1}",SLOTS.weapon[1],WAR_WEAPONS[i].atk)
            :side&&job==="assassin"?uiText("盾牌卡 ×{0} · {1}",SLOTS.shield[1],desc):desc;
          copy.append(text("b",k==="offhand"?uiText("副手{0}",uiText(WAR_WEAPONS[i].name)):name),text("small",details));
          b.append(copy);
          options.append(b);
        }
        line.append(options);
        content.append(line);
      }
      const stats=warStats(job,build);
      const main=WAR_WEAPONS[build.gear.weapon],side=WAR_WEAPONS[build.gear.offhand];
      notify(uiText("{0} · 攻擊 +{1}{2} · 防禦 +{3} · 生命 {4}",weaponName(build),main.atk+(side?.atk??0),main.matk?uiText(" · 魔攻 +{0}",main.matk):"",stats.def,stats.mhp));
      tools.append(button(uiText("選擇卡片"),()=>step("cards"),true));
    }else if(page==="cards"){
      renderCards();
    }else if(page==="summary"){
      renderSummary();
    }else if(page==="records"){
      renderRecords();
    }else{
      const rule=round?.rules;
      showMerit();
      const regen=rule?.regenPercent??METAL_REGEN.percent;
      const opening=rule?.opening??1;
      const endLabel=hours(round)?uiText("整點"):uiText("結算");
      content.append(text("p",uiText("華麗金屬被擊破後，最後一擊的公會改為防守。{0} 秒內可繼續戰鬥或主動離場，倒數結束後場內玩家回到戰前準備。金屬重生時回滿血，全場共用 {1} 秒無敵時間。",WAR_RESTART_MS/1000,rule?.protection??METAL_PROTECTION_MS/1000)),
        text("p",regen?uiText("華麗金屬連續 {0} 秒未受傷後，每 {1} 秒恢復最大生命值的 {2}%。再次受傷會中斷恢復並重新計時。",rule?.regenDelay??METAL_REGEN.delayMs/1000,rule?.regenInterval??METAL_REGEN.intervalMs/1000,regen):uiText("華麗金屬不會自動回血。")),
        text("p",round?.holdPoints
          ? uiText("👑 本場排名　原城主開場已有 {0} 次攻佔。每次攻佔得 1 分，{1}時的守方另得 {2} 分。最高分獲勝，同分依序看原城主、擊殺數、先達成者。",opening,endLabel,round.holdPoints)
          : uiText("👑 原城主開場已有 {0} 次攻佔。攻佔最多者獲勝，並列時原城主優先，其餘先比擊殺數，再比達成順序。",opening)));
      content.append(text("p",uiText("開戰或戰場重開時，守方公會可先進場，其他公會等 {0} 秒。無城主時全員可立即進場。進場與復活同時倒數，兩者都結束就能進場。",DEFENDER_PRIORITY_MS/1000)));
      if(rule)content.append(text("p",uiText("復活等待 {0} 秒，每次陣亡再增加 {1} 秒，最多 {2} 秒。華麗金屬被擊破時，所有人的陣亡次數歸零，當下的復活倒數也會取消。",rule.respawn,rule.respawnStep,rule.respawnMax)));
      if(round?.castles){
        if(rule.enabled && rule.schedule==="dual" && round.scheduleChanges?.length)
          content.append(text("h3",uiText("現行時段與城主")));
        for(const side of ["left","right"]){
          const start=side==="left"?rule.startMinute:rule.rightMinute;
          const duration=side==="left"?rule.duration:rule.rightDuration;
          const slot=rule.enabled && rule.schedule==="dual"?slotText(start,duration)+"　":"";
          content.append(text("p",uiText("{0}城主　{1}",flagLabel(side)+slot,round.castles[side]?.name??uiText("無"))));
        }
      }
      if(round?.open===false){
        if(!round.castles)content.append(text("p",uiText("城主　{0}",round.owner?.name??uiText("無"))));
      }else if(round){
        content.append(text("h3",uiText("戰場 Lv.{0}　保底 {1} 箱，最多 {2} 箱",round.level,guaranteedChests(round.level),chestLimit(round.level))),
          text("p",uiText("全場共享經驗，個人打怪最多領先 5 級。每 5 級補足一次免費開箱，另可花 Zeny 提前開 2 箱。每次攻佔後，戰場從 Lv.1 開始，寶箱和場內成長重算。")));
        const defense=text("h3",null,"war-defense");
        defense.append(text("span",uiText("本場防守　{0}",round.rows.find(r=>r.id===round.holder)?.name??uiText("尚無"))),
          text("span",uiText("華麗金屬最大血量 {0}",round.maxMetal.toLocaleString("zh-TW"))));
        content.append(defense);
        if(round.rows.length)content.append(warRanking(round.rows,emblem,uiText));
        if(round.previous){
          content.append(text("h3",uiText("上一場{0}城主　{1}",flagLabel(round.previous.castle),round.previous.winner?.name??uiText("無人攻佔"))),warRanking(round.previous.rows,emblem,uiText));
        }
      }
      tools.append(historyButton(()=>{header();step("score");void loadStatus(true);}),
        button(uiText("更新戰況"),()=>loadStatus(true)),button(uiText("返回準備"),()=>step(readyPage()),true));
    }
  }
  function confirm(title,message,action,accept,cancel=uiText("取消"),decline){
    closeTalents?.();
    const dialog=text("dialog",null,"ro-window npc-window");
    const body=text("div",null,"ro-body"),buttons=text("div",null,"btn-row pad");
    body.append(text("div",message,"npc-text"));
    buttons.append(text("span",null,"spacer"),button(cancel,()=>{dialog.close();decline?.();}),
      button(action,()=>{dialog.close();accept();},true));
    dialog.append(text("div",title,"ro-title"),body,buttons);
    dialog.setAttribute("aria-label",title);
    dialog.onclose=()=>dialog.remove();
    content.append(dialog);
    dialog.showModal();
    buttons.lastElementChild.focus();
  }
  function renderStats(){
    // Use the translated character tab, but never its live nodes or save handlers.
    const tab=document.querySelector("#cp-tab-stats").cloneNode(true);
    tab.className="war-stats";
    for(const node of [tab,...tab.querySelectorAll("[id]")])node.id=node.id.replace(/^cp-/,"war-");
    const hero=preview(),reset=tab.querySelector("#war-stat-reset");
    const restore=button(uiText("帶入角色素質"),()=>replace(source.stats));
    reset.before(restore);
    content.append(tab);
    const panel=native.createStatPanel({
      tab,read:()=>hero,calculate:()=>native.statPreview(hero,battleKit()),
      onChange:update,
    });
    function render(direction){
      panel.render(direction);
      const used=warSpent(build.stats),total=warBudget(build.level);
      reset.disabled=used===0;
      restore.disabled=WAR_ATTRIBUTES.every(k=>build.stats[k]===source.stats[k]);
      notify([uiText("角色 Lv.{0}",build.level),uiText("剩餘 {0} 點",total-used),uiText("已用 {0} / {1}",used,total)].join(" · "));
    }
    function update(direction){
      build.stats={...hero.stats};
      remember();
      render(direction);
    }
    function replace(stats){
      hero.stats={...stats};
      update();
    }
    reset.onclick=()=>confirm(reset.textContent,native.statResetPrompt,uiText("重置"),()=>replace(warBaseStats()));
    render();
  }
  function renderTalents(){
    // The character tab supplies the translated instructions, reset controls
    // and responsive tree layout. Only this copy can change the war draft.
    const hero=preview();
    const board=text("div",null,"talent-trees");
    const row=document.querySelector("#cp-tab-talents .cp-reset-row").cloneNode(true);
    const reset=row.querySelector("#cp-reset"),specReset=row.querySelector("#cp-spec-reset");
    reset.removeAttribute("id");specReset.removeAttribute("id");
    reset.dataset.warReset="";specReset.dataset.warSpecReset="";
    const tip=text("div",null,"tooltip hidden");
    content.append(board,row,tip);

    function render(effect){
      panel.render(treeJob,branch,effect);
      const active=WAR_JOBS[treeJob]?treeJob:job;
      const applied=matchesCharacterTree();
      load.classList.toggle("hidden",applied);
      const prefix=applied?(characterTree.skipped?uiText("已略過不符規則的配點 · "):uiText("已套用角色天賦 · ")):"";
      notify(uiText("{0}剩餘 {1} 點",prefix+native.jobName(active,gender),native.trees.skillLeft(hero,active)));
    }
    function update(effect){
      build.talents=hero.talents;
      build.spec=hero.spec??null;
      build.secondarySpec=hero.secondarySpec;
      build.skills=selection().chosen;
      remember();
      render(effect);
    }
    const panel=native.createTalentPanel({
      read:()=>hero,board,tooltip:tip,reset,specReset,siege:true,
      onChange:update,
      onJob(id){treeJob=id;branch=id===job?(build.spec??0):0;render();},
      onBranch(index){branch=index;render();},
      onSpec(index){
        const name=board.querySelector(".tree-col.t"+index+" .tree-head b").textContent;
        const second=hero.spec!=null;
        const tip=advancedJob?uiText("兩條專精共用 {0} 點，可免費重置。",def.advancedPoints):uiText("可免費重置。");
        confirm(second?uiText("第二專精"):uiText("專精"),uiText("選擇「{0}」為公會戰{1}專精？{2}",name,second?uiText("第二"):"",tip),uiText("選擇"),()=>{
          if(second)hero.secondarySpec=index;
          else hero.spec=index;
          branch=index;
          update({pick:index});
        });
      },
    });
    closeTalents=panel.close;
    const load=button(uiText("重新帶入角色天賦"),()=>{
      applyCharacterTalents();
      remember();
      step("talents");
    });
    load.dataset.warImport="";
    row.insertBefore(load,specReset);
    reset.onclick=()=>{
      const next=native.trees.resetTalents(hero,treeJob);
      if(Object.keys(next).length===Object.keys(hero.talents).length)return;
      confirm(reset.textContent,uiText("重置公會戰的{0}天賦並取回點數？角色本身的配點不會改變。",native.jobName(treeJob,gender)),uiText("重置"),()=>{
        hero.talents=next;
        update();
      });
    };
    specReset.onclick=()=>confirm(specReset.textContent,uiText("重置公會戰專精並取回二轉天賦點數？角色本身的專精不會改變。"),uiText("重置"),()=>{
      const old=[hero.spec,hero.secondarySpec].filter(index=>index!=null);
      delete hero.spec;
      delete hero.secondarySpec;
      hero.talents=native.trees.resetTalents(hero,job);
      update({reset:old});
    });
    render();
  }
  function enterButton(){
    const party=getParty();
    const grouped=party?.mids.length>1;
    const proceed=()=>connect(false,party);
    const enter=button(grouped?uiText("組隊進場"):uiText("進入戰場"),()=>{
      const missing=warCards(build).filter(id=>!supported(id));
      if(round&&missing.length)return reviewCards(missing);
      const plan=selection();
      if(!plan.needsConfirmation)return proceed();
      confirm(uiText("尚未選滿技能"),uiText("已選 {0} / {1} 招。要補選或替換技能，需先離開戰場。",plan.equipped.length,plan.max),
        uiText("選擇技能"),()=>step("skills"),grouped?uiText("組隊進場"):uiText("直接進場"),proceed);
    },true);
    if(grouped)notify(uiText("全隊 {0} 人須同公會。各自確認後一起出現在同一角。",party.mids.length));
    enter.id="war-enter";
    enter.dataset.label=enter.textContent;
    tools.append(enter);
    updateWait();
  }
  function renderRecords(){
    const list=text("div",null,"war-records");
    const describe=kit=>{
      const points=Object.values(kit.talents).reduce((sum,n)=>sum+n,0);
      return [weaponName(kit),uiText("天賦 {0} 點",points),
        uiText("技能 {0}/{1}",warSkillSelection(job,kit,gender).equipped.length,def.limit),uiText("卡片 {0}/{1}",warCards(kit).length,cardCapacity(warSlots(kit.gear)))].join(" · ");
    };
    const statLine=kit=>WAR_ATTRIBUTES.map(k=>k.toUpperCase()+" "+kit.stats[k]).join(" · ");
    const currentKit=text("div",null,"war-current-kit");
    currentKit.append(text("b",uiText("目前配置")),text("span",describe(build)),text("span",statLine(build),"war-record-stats"));
    content.append(currentKit,list);
    tools.append(button(uiText("返回準備"),()=>step(readyPage()),true));
    const hint=uiText("紀錄只存於此瀏覽器，每個職業各有 {0} 格。",WAR_RECORD_SLOTS);
    let closeEditor;
    function draw(message=hint){
      closeEditor=null;
      list.replaceChildren();
      try{
        for(let n=1;n<=WAR_RECORD_SLOTS;n++)list.append(recordRow(n,memory.readRecord(n)));
        notify(message);
      }catch(error){list.replaceChildren();notify(error.message);}
    }
    function recordRow(n,entry){
      const row=text("div",null,"war-record");
      row.dataset.warRecord=n;
      row.setAttribute("role","group");
      row.setAttribute("aria-label",uiText("紀錄 {0}",n));
      const number=text("b",String(n),"war-record-number");
      const info=text("div",null,"war-record-info"),actions=text("div",null,"war-record-actions");
      if(entry?.build){
        const stamp=new Date(entry.at).toLocaleString("zh-TW",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
        info.append(text("b",entry.name),text("time",stamp),text("small",describe(entry.build)),text("small",statLine(entry.build),"war-record-stats"));
        const load=button(uiText("載入"),()=>edit("load"),true);
        if(entry.build.advancedJob&&entry.build.advancedJob!==advancedJob){
          load.disabled=true;
          info.append(text("span",uiText("需對應的進階二轉或覺醒職業")));
        }
        if(entry.overBudget){
          load.disabled=true;
          info.append(text("span",uiText("素質點數不足，還差 {0} 點。",warSpent(entry.build.stats)-warBudget(build.level)),"war-shortfall"));
        }
        actions.append(load);
      }else{
        info.append(text("span",entry?uiText("配置已失效，請重新儲存。"):uiText("尚未儲存")));
      }
      actions.append(button(entry?uiText("覆寫"):uiText("儲存目前配置"),()=>edit("save")));
      if(entry)actions.append(button(uiText("刪除"),()=>edit("delete")));
      row.append(number,info,actions);
      function edit(mode){
        const save=mode==="save",load=mode==="load";
        closeEditor?.();
        const trigger=document.activeElement;
        closeEditor=()=>{
          row.replaceChildren(number,info,actions);
          closeEditor=null;
          notify(hint);
        };
        function cancelEdit(){closeEditor();trigger?.focus();}
        const form=text("form",null,"war-record-form");
        const input=text("input");
        if(save){
          input.maxLength=16;
          input.value=entry?.name??"";
          input.placeholder=uiText("配置 {0}",n);
          input.setAttribute("aria-label",uiText("配置名稱"));
          input.id="war-record-name";
          const label=text("label",entry?uiText("覆寫第 {0} 格",n):uiText("儲存到第 {0} 格",n));
          label.htmlFor=input.id;
          form.append(label,input);
        }else{
          const name=entry.name??uiText("第 {0} 格",n);
          form.append(text("b",load?uiText("用「{0}」取代目前配置？",name):uiText("刪除「{0}」？",name)));
        }
        const cancel=button(uiText("取消"),cancelEdit);
        const accept=text("button",save?(entry?uiText("確認覆寫"):uiText("確認儲存")):load?uiText("確認載入"):uiText("確認刪除"),"ro-btn small primary");
        accept.type="submit";
        const controls=text("div",null,"war-record-actions");
        controls.append(cancel,accept);form.append(controls);
        form.onkeydown=e=>{
          if(e.key==="Escape"&&!e.isComposing){e.preventDefault();cancelEdit();}
        };
        form.onsubmit=e=>{
          e.preventDefault();
          try{
            if(JSON.stringify(memory.readRecord(n))!==JSON.stringify(entry)){
              return draw(uiText("第 {0} 格已在其他分頁更新，請重新確認。",n));
            }
            if(save){
              memory.saveRecord(n,input.value,build);
              draw(uiText("已儲存到第 {0} 格。",n));
            }else if(load){
              build={...structuredClone(entry.build),advancedJob};
              treeJob=job;branch=build.spec??0;
              remember();
              step(readyPage());
              notify(uiText("已載入「{0}」。{1}",entry.name,selection().needsConfirmation?uiText("仍有空格，可繼續選招。"):""));
            }else{
              memory.deleteRecord(n);
              draw(uiText("已刪除第 {0} 格，目前配置不變。",n));
            }
          }catch(error){notify(error.message);}
        };
        row.replaceChildren(number,form);
        if(save){input.focus();input.select();}else cancel.focus();
      }
      return row;
    }
    draw();
  }
  // The server stores card IDs. Derive their equipment from the same slot
  // rules for editing and quick entry, including two-handed loadouts.
  function renderSockets(slots,actions){
    const rack=text("div",null,"war-rack");
    const heading=text("div",null,"war-rack-title");
    heading.append(text("b",uiText("裝備與插卡")),text("span",uiText("卡片　{0} / {1}",warCards(build).length,cardCapacity(slots))));
    if(actions){
      const browse=button(uiText("全部卡片"),()=>actions.choose(""));
      browse.className="war-browse-all";
      heading.append(browse);
    }
    rack.append(heading);
    for(const [key,[slotLabel,capacity]] of Object.entries(slots)){
      const slotName=uiText(slotLabel);
      const index=build.gear[key],name=gearName(key);
      const equipped=slotCards(key);
      const row=text("div",null,"war-socket-row");
      row.dataset.equipment=key;
      row.setAttribute("role","group");
      row.setAttribute("aria-label",slotName+" · "+name);
      const gear=actions?button("",()=>actions.choose(key)):text("div");
      gear.className="war-socket-gear";
      if(actions)gear.setAttribute("aria-label",uiText("篩選{0}卡片 · {1}",slotName,name));
      const label=text("span");
      label.append(text("small",slotName+"　"+equipped.length+"/"+capacity),text("b",name));
      const icon=key==="weapon"||key==="offhand"?WAR_WEAPONS[index].id:gearIcons[cardType(key)][index];
      gear.append(picture(new URL("./assets/items/"+icon+".png",import.meta.url).href),label);
      const sockets=text("div",null,"war-sockets");
      for(let n=0;n<capacity;n++){
        const id=equipped[n];
        if(id==null){
          const empty=actions?button(uiText("選擇卡片"),()=>actions.choose(key)):text("span",uiText("空卡槽"));
          empty.className="war-socket-empty";
          empty.setAttribute("aria-label",uiText("{0} 第 {1} 槽，{2}",name,n+1,empty.textContent));
          sockets.append(empty);
          continue;
        }
        const card=native.card(id);
        const filled=text("div",null,"war-socket-card");
        filled.dataset.equippedCard=id;
        filled.title=[card.name,card.effects,card.set].filter(Boolean).join(" · ");
        filled.append(picture(card.icon),text("span",card.name));
        if(actions){
          const remove=button("",()=>actions.remove(id));
          remove.className="war-eject";
          remove.setAttribute("aria-label",uiText("從{0}卸下{1}",name,card.name));
          remove.title=uiText("卸下{0}",card.name);
          filled.append(remove);
        }
        sockets.append(filled);
      }
      row.append(gear,sockets);
      rack.append(row);
    }
    return rack;
  }
  function renderSummary(){
    const summary=text("div",null,"war-summary");
    function group(label,items){
      const row=text("div",null,"war-items");
      for(const {icon,name} of items){
        const item=text("span");
        if(icon)item.append(picture(icon));
        item.append(name);
        row.append(item);
      }
      summary.append(text("h3",label),row);
    }
    const slots=warSlots(build.gear);
    group(uiText("素質配點 · Lv.{0} · 剩餘 {1} 點",build.level,warBudget(build.level)-warSpent(build.stats)),
      WAR_ATTRIBUTES.map(k=>({name:k.toUpperCase()+" "+build.stats[k]})));
    group(uiText("職業天賦"),native.trees.lineage(job).map(id=>({
      name:uiText("{0} {1} 點",native.jobName(id,gender),native.trees.spent(build.talents,id)),
    })));
    const {equipped,fixed}=selection();
    group(uiText("技能　{0} / {1}",equipped.length,def.limit),equipped.map(id=>{
      const skill=native.skill(id);
      return fixed.includes(id)?{...skill,name:"🔒 "+skill.name}:skill;
    }));
    summary.append(renderSockets(slots));
    content.append(summary);
    notify(enteredStart!=null?uiText("已保留上次配置，可調整後再進場。"):uiText("出戰配置已就緒。"));
    enterButton();
  }
  function reviewCards(ids){
    stop();
    step("cards");
    const names=ids.map(id=>native.card(id).name).join("、");
    confirm(uiText("確認公會戰卡片"),uiText("戰鬥伺服器尚未開放{0}。要從目前配置卸下嗎？已存的紀錄會保留。",names),uiText("卸下卡片"),()=>{
      for(const key of ["cards","accessory2Cards","offhandCards"]){
        if(build[key])build[key]=build[key].filter(id=>!ids.includes(id));
      }
      remember();
      step("cards");
      notify(uiText("已卸下{0}，可重新選卡或進場。",names));
    });
  }
  function renderCards(){
    // Compute descriptions and build the full catalog only on the editor tab.
    cards??=Object.entries(WAR_CARDS).map(([key,spec])=>{
      const id=Number(key);
      return {id,...spec,...native.card(id)};
    });
    const slots=warSlots(build.gear);
    const available=cards.filter(card=>slots[card.slot]);
    const targetName=key=>cardType(key)==="accessory"&&build.gear.accessory===build.gear.accessory2
      ?uiText(slots[key][0]):gearName(key);
    const selectedCount=key=>slotCards(key).length;
    const query=text("input");query.type="search";query.placeholder=uiText("搜尋卡名或效果");query.setAttribute("aria-label",query.placeholder);
    const slot=text("select");slot.setAttribute("aria-label",uiText("卡片部位"));slot.add(new Option(uiText("全部部位"),""));
    for(const [k,[name]] of Object.entries(slots))slot.add(new Option(name,k));
    const mvp=button(uiText("只看 MVP 卡片"),()=>{mvp.setAttribute("aria-pressed",String(mvp.getAttribute("aria-pressed")!=="true"));filter();});
    mvp.setAttribute("aria-pressed","false");
    const editor=text("div",null,"war-card-editor"),book=text("div",null,"war-book");
    const bar=text("div",null,"war-filters"),list=text("div",null,"war-cards");
    const title=text("b"),count=text("span"),top=text("div",null,"war-book-title");
    const back=button(uiText("返回裝備"),()=>{showRack(slot.value);hint();});
    back.className="war-back-to-gear";
    const noResults=text("p",uiText("沒有符合條件的卡片。"),"war-no-cards");
    top.append(title,count,back);
    bar.append(top,query,slot,mvp);
    book.append(bar,list,noResults);
    let rack=renderSockets(slots,{choose,remove});
    editor.append(rack,book);
    content.append(editor);
    enterButton();
    const options=available.map(card=>{
      const b=button("",()=>toggle(card));
      b.className="war-choice";b.dataset.card=card.id;
      const desc=text("span"),name=text("b",card.name);
      if(card.mvp)name.prepend(text("span","MVP","war-mvp"));
      desc.append(name,text("small",card.effects));
      if(card.set)desc.append(text("small",card.set,"card-set"));
      const state=text("strong");
      b.append(picture(card.icon),desc,state);
      list.append(b);
      return {card,b,state,search:[card.name,card.effects,card.set,String(card.id)].join(" ").toLowerCase()};
    });
    function showRack(key){
      editor.classList.remove("war-browsing");
      const target=key?rack.querySelector('[data-equipment="'+key+'"] .war-socket-gear'):rack.querySelector("button");
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:"nearest"});
    }
    function hint(){
      const key=slot.value;
      if(!key)return notify(uiText("每種卡限一張，離場後可重新配卡。"));
      const gear=targetName(key);
      notify(selectedCount(key)===slots[key][1]
        ?uiText("{0}已插滿，換卡前請先卸下一張。",gear)
        :uiText("選擇要插入{0}的卡片。",gear));
    }
    function filter(resetScroll=true){
      const word=query.value.trim().toLowerCase(),key=slot.value;
      const bossOnly=mvp.getAttribute("aria-pressed")==="true";
      let shown=0;
      const type=cardType(key);
      for(const {card,b,search} of options){
        b.hidden=!!((type&&card.slot!==type)||(bossOnly&&!card.mvp)||!search.includes(word));
        if(!b.hidden)shown++;
      }
      for(const row of rack.querySelectorAll("[data-equipment]")){
        row.querySelector(".war-socket-gear").setAttribute("aria-pressed",String(row.dataset.equipment===key));
      }
      title.textContent=key?uiText("{0}可用卡片",targetName(key)):bossOnly?uiText("MVP 卡片"):uiText("卡片清單");
      count.textContent=uiText("{0} 種",shown);
      noResults.hidden=shown!==0;
      if(resetScroll)list.scrollTop=0;
      hint();
    }
    function filterSlot(){
      // Show existing cards first when inspecting a slot. Keep the order
      // stable during a click so the next card doesn't move under the finger.
      const selected=slot.value?slotCards(slot.value):[];
      const installed=selected.map(id=>options.find(({card})=>card.id===id).b);
      const rest=options.filter(({card})=>!selected.includes(card.id));
      list.replaceChildren(...installed,...rest.map(({b})=>b));
      refresh();
      list.scrollTop=0;
    }
    function choose(key){
      slot.value=key;query.value="";mvp.setAttribute("aria-pressed","false");
      editor.classList.add("war-browsing");
      filterSlot();
      if(back.getClientRects().length)back.focus({preventScroll:true});
    }
    function remove(id){
      const card=cards.find(c=>c.id===id);
      const key=cardSlot(card);
      toggle(card);
      rack.querySelector('[data-equipment="'+key+'"] .war-socket-gear')?.focus({preventScroll:true});
    }
    function cardSlot(card){
      const first=card.slot,second=first==="weapon"?"offhand":first==="accessory"?"accessory2":null;
      if(!second||!slots[second])return first;
      if(cardList(build,second).includes(card.id))return second;
      if(build.cards.includes(card.id))return first;
      if(slot.value===first||slot.value===second)return slot.value;
      return selectedCount(first)<slots[first][1]?first:second;
    }
    function toggle(card){
      const key=cardSlot(card),gear=targetName(key);
      const target=cardList(build,key);
      const index=target.indexOf(card.id),used=index!==-1;
      if(used)target.splice(index,1);
      else if(selectedCount(key)>=slots[key][1]){
        notify(uiText("{0}插槽已滿，請先從{1}卸下卡片。",uiText(slots[key][0]),gear));
        editor.classList.remove("war-browsing");
        const row=rack.querySelector('[data-equipment="'+key+'"]');
        row.scrollIntoView({block:"nearest"});
        row.querySelector(".war-eject")?.focus({preventScroll:true});
        return;
      }else target.push(card.id);
      remember();
      const rackTop=rack.scrollTop,updated=renderSockets(slots,{choose,remove});
      rack.replaceWith(updated);rack=updated;
      rack.scrollTop=rackTop;
      refresh();
      if(!used&&slot.value===key&&selectedCount(key)===slots[key][1]&&back.getClientRects().length)showRack(key);
      notify(used?uiText("已從{0}卸下{1}。",gear,card.name):uiText("{0}已插入{1}。",card.name,gear));
    }
    refreshCardOptions=()=>{
      const equipped=new Set(warCards(build));
      for(const {card,b,state} of options){
        const chosen=equipped.has(card.id),key=cardSlot(card);
        b.setAttribute("aria-pressed",String(chosen));
        b.disabled=chosen?!!slot.value&&slot.value!==key:!supported(card.id);
        const gear=targetName(key);
        state.textContent=!supported(card.id)?uiText("尚未開放"):chosen?uiText("已插入"):uiText(slots[key][0]);
        if(chosen)state.append(text("small",gear));
        state.title=gear;
      }
    };
    function refresh(){
      refreshCardOptions();
      filter(false);
    }
    slot.onchange=filterSlot;
    query.oninput=()=>filter();
    refresh();
  }
  // Opening the dialog and immediately pressing Enter share a single lookup.
  // Only reuse a short-lived result within the same server hour. Joining
  // always needs a fresh pass and a server-confirmed round and loadout.
  function loadStatus(force=false){
    if(!force&&round&&!round.paused&&performance.now()<validUntil)return Promise.resolve(round);
    if(!pendingStatus)pendingStatus=fetchStatus().finally(()=>{pendingStatus=null;});
    return pendingStatus;
  }
  async function fetchStatus(){
    validUntil=0;
    try{
      if(!endpoint){
        const cfg=await (await fetch(new URL("./standalone-party-config.json",import.meta.url),{signal:AbortSignal.timeout(6000)})).json();
        if(disposed)return null;
        if(!cfg.enabled)throw Error();
        endpoint=new URL("guild-war",partyServerURL(cfg.serverUrl));
      }
      const began=performance.now();
      const response=await fetch(endpoint,{cache:"no-store",signal:AbortSignal.timeout(6000)});
      if(!response.ok)throw Error();
      const next=await response.json();
      if(disposed)return null;
      if(next.protocol!==WAR_PROTOCOL){
        notify(labels.upgrade);
        return null;
      }
      if(!Number.isFinite(next.start)||!Array.isArray(next.rows))throw Error();
      const newRound=enteredStart!=null&&enteredStart!==next.start;
      if(newRound){
        enteredStart=null;
        applyCharacterTalents();
      }
      const available=Array.isArray(next.cardIds)?new Set(next.cardIds):legacyCards;
      if(available.size!==serverCards.size||[...available].some(id=>!serverCards.has(id))){
        serverCards=available;
        refreshCardOptions?.();
      }
      entryConfig=next.battleEntry;
      setRound(next);
      validUntil=began+Math.min(5000,next.end-next.now-1000);
      if(records||settled)return next;
      header();
      if(!connecting){
        if(page==="score"||newRound){
          const scroll=content.scrollTop;
          step(page==="summary"?readyPage():page);
          if(page==="score")content.scrollTop=scroll;
        }
      }
      return next;
    }catch{
      if(!disposed){
        unavailable=true;
        renderAvailability();updateWait();
      }
      return null;
    }
  }
  // A late prefetch must finish before rejoining issues a replacement pass.
  let issuing=Promise.resolve();
  function requestPass(){
    const next=issuing.then(ticket);
    issuing=next.then(()=>{},()=>{});
    return next;
  }
  function stop(disconnected=false){
    clearTimeout(timeout);clearTimeout(retry);clearInterval(watch);socket?.passes?.close();
    // A clean close gives up the seat, which a lost player is about to reuse.
    const old=socket;socket=null;old?.close(disconnected?4000:1000);
    if(!disconnected){leaveBattle(endpoint,admission?.entry);admission=null;}
    connecting=false;tools.inert=nav.inert=content.inert=false;
  }
  // Keep the scene and try again until the server gives the seat away.
  function lost(keepSeat=true){
    stop(keepSeat);
    if(victory){arena?.suspend();return recoverCapture();}
    lostAt||=performance.now();
    if(!arena||performance.now()-lostAt>rejoinMs)return fail(uiText("戰場連線中斷，請重新加入。"));
    arena.suspend();
    report(uiText("連線中斷，正在重新加入…"));
    if(wait){lostAt=0;return resumeAfterDeath();}
    retry=setTimeout(()=>connect(true),Math.min(5000,1200*++retries));
  }
  function watchConnection(ws){
    let checked=heardAt=performance.now();
    watch=setInterval(()=>{
      const at=performance.now(),late=at-checked>2500;
      checked=at;
      // After sleep or a long stall, let the packets already received in first.
      if(ws===socket&&!late&&at-heardAt>=staleMs)lost();
    },1000);
  }
  function report(message){
    if(arena)arena.notify(message);
    else notify(message);
  }
  function dispose(){
    records?.destroy();
    if(disposed)return;
    clearInterval(settingsPoll);clearTimeout(phaseTimer);clearTimeout(waitTimer);victory?.remove();
    document.removeEventListener("visibilitychange",refreshStatus);
    disposed=true;closeTalents?.();stop();root.remove();onClose();
  }
  async function leave(mode,detail){
    if(returning||disposed)return;
    returning=true;
    victory?.remove();victory=null;
    stop();
    const previous=scene;
    arena?.destroy();arena=null;
    if(previous){
      await previous.loading?.catch(()=>{});
      await previous.exit?.();
      scene=null;
      if(!resume()){dispose();return;}
    }
    returning=false;
    if(mode==="close"){dispose();return;}
    if(!root.open)root.showModal();
    if(mode==="finish")finish(detail);
    else{header();step(readyPage());if(detail)notify(detail);}
  }
  function fail(reason){void leave("error",reason);}
  function battleKit(){
    const stats=warStats(job,build);
    // Only issued pieces are applied here. Monster cards are applied
    // once using the game's own card definitions in the native loadout.
    // Keep the same pre-skill ATK as the server. Both sides add the native
    // melee/ranged attribute bonuses after applying this initial attack.
    const issued=warStats(job,{...build,cards:[],offhandCards:[],accessory2Cards:[]});
    const {equipped,fixed}=selection();
    return {...build,equippedCards:warCards(build),equipped,fixed,stage:WAR_STAGE,pool:[...Object.keys(WAR_MONSTERS),...Object.keys(WAR_GUARDIANS)],
      mhp:stats.mhp,weaponId:WAR_WEAPONS[build.gear.weapon].id,
      applyEquipment(s){
        s.atk+=issued.attack;s.matk+=100+(issued.matk??0);s.def+=issued.def;
        s.damageMult+=issued.damageMult??0;
        s.armor+=issued.armor??0;s.damageReduction+=issued.damageReduction??0;
        s.speedMult+=issued.speedMult??0;
        // The character already supplies AGI haste, as in the combat service.
        s.haste+=issued.haste-1-.01*issued.agi;
        s.critChance+=issued.critChance??0;s.areaMult+=issued.areaMult??0;
        s.flee+=issued.flee??0;s.regen+=issued.regen??0;
      }};
  }
  function launch(packet) {
    if(scene){
      arena?.reconnect(packet);
      return;
    }
    const kit=battleKit();
    const quit=()=>void leave("close");
    const send=msg=>{if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify(msg));};
    let roster,frame;
    // Both dialogs must be out of the browser's top layer before the native
    // canvas takes focus. Keep the same authenticated transport while loading.
    scene={};
    clearTimeout(phaseTimer);
    root.close();suspend();
    const runtime=native.launch({session:packet,build:kit,quit,takeParty,active:()=>!returning&&!disposed,
      create(game,adapters){
        arena=mountNativeWar({game,session:packet,build:kit,native:adapters,emblem,send,cast:skill=>socket?.passes?.cast(skill),quit,onRespawn:rememberWait});
        return arena;
      }});
    scene=runtime;scene.start=packet.start;
    runtime.buffer=event=>{if(event.t==="roster")roster=event;if(event.t==="frame")frame=event;};
    runtime.loading.then(()=>{
      if(scene!==runtime||returning||disposed)return;
      runtime.buffer=null;
      if(victory)arena.captured(victory);
      if(roster)arena.receive(roster);
      if(frame)arena.receive(frame);
    }).catch(error=>{
      console.warn("[guild war] Could not enter castle",error);
      if(!returning)fail(uiText("無法載入普隆德拉王座廳，請重新進場。"));
    });
  }
  function restarted(packet){
    setRound(packet);validUntil=0;entryEpoch=undefined;
    const holder=packet.rows.find(row=>row.id===packet.holder)?.name;
    return leave("restart",uiText("{0}戰場已重開，等級和寶箱已重算。",holder?uiText("{0} 攻佔城池。",holder):""));
  }
  // A connection lost during the countdown can no longer resume its old seat.
  async function recoverCapture(){
    const next=await loadStatus(true);
    if(disposed||returning||!scene)return;
    if(!next){
      lostAt||=performance.now();
      if(performance.now()-lostAt>rejoinMs)return fail(labels.unavailable);
      retry=setTimeout(recoverCapture,1000);
      return;
    }
    lostAt=0;
    if(next.cancelledStart===scene.start)return fail(labels.cancelled);
    if(next.start!==scene.start)return leave("finish",next.previous);
    if(!next.restartAt)return restarted(next);
    const owner=next.rows.find(row=>row.id===next.holder);
    showCapture({guild:owner.name,emblem:owner.emblem,pixels:owner.pixels,seconds:Math.ceil((next.restartAt-next.now)/1000)});
    retry=setTimeout(recoverCapture,Math.min(1000,next.restartAt-next.now));
  }
  // A disconnected player stays suspended, keeping the native scene and its
  // progress. Poll only the public match status until a new ticket can be used.
  function resumeAfterDeath(){
    if(disposed||returning||!arena)return;
    const left=wait?wait.until-performance.now():0;
    arena.respawn(left);
    if(left<=0)return connect(true);
    retry=setTimeout(resumeAfterDeath,Math.min(left,1000));
    if(performance.now()-receivedAt>=2000)void loadStatus(true);
  }
  async function connect(rejoin=false,party){
    if(disposed||returning||connecting)return;
    if(!warBuild(job,build,gender))return report(labels.build);
    if(!rejoin&&(party===null||JSON.stringify(party)!==JSON.stringify(getParty())))return fail(labels.party);
    const grouped=party?.mids.length>1;
    connecting=true;
    tools.inert=nav.inert=content.inert=true;
    report(rejoin?uiText("連線中斷，正在重新加入…"):uiText("正在確認公會資格…"));
    const start=rejoin?scene.start:round?.start,previousStart=enteredStart;
    try{
      // A pass is single-use. Only request it on entry, in parallel with
      // status if that lookup is still running or needs refreshing.
      const state=await loadStatus(rejoin);
      if(disposed||returning)return;
      if(!rejoin&&JSON.stringify(party)!==JSON.stringify(getParty()))return fail(labels.party);
      if(rejoin&&state?.cancelledStart===start)return fail(labels.cancelled);
      if(state?.open===false)return fail(closedText(state));
      if(!state&&rejoin&&status.textContent!==labels.upgrade)return lost();
      if(!state || state.paused)return fail(status.textContent===labels.upgrade?labels.upgrade:uiText("公會戰服務尚未開放或暫停中。"));
      if(start!==undefined&&state.start!==start)return leave("finish",state.previous);
      if(state.restartAt)return rejoin?recoverCapture():fail(labels.restarting);
      if(rejoin&&state.epoch!==entryEpoch)return restarted(state);
      if(priorityLeft()&&!defending())return fail(labels.defender_priority);
      if(previousStart!=null&&enteredStart==null)return fail(uiText("新場次已套用角色天賦，請重新確認出戰配置。"));
      if(!rejoin){
        const missing=warCards(build).filter(id=>!supported(id));
        if(missing.length)return reviewCards(missing);
      }
      if(!admission){
        const access=await enterBattle(endpoint,"guild",entryConfig);
        if(disposed||returning||!connecting){leaveBattle(endpoint,access?.entry);return;}
        admission=access;
      }
      const pass=grouped?null:await requestPass();
      if(disposed||returning||!connecting)return;
      if(!grouped&&!pass)return fail(labels.membership);
      const url=new URL(endpoint);
      url.protocol=url.protocol==="https:"?"wss:":"ws:";
      url.pathname+="/socket";
      const ws=socket=new WebSocket(url);
      const guildArt=new Map();
      timeout=setTimeout(()=>{if(ws===socket)lost();},9000);
      const display={name:profile.name,look:warAppearance(job,profile.look,build.gear)};
      const join=token=>ws.send(JSON.stringify({t:"join",v:WAR_PROTOCOL,start:round.start,entry:admission?.entry,token,profile:display,build,
        reconnect:rejoin,...rejoin?{epoch:entryEpoch}:{}}));
      ws.onopen=()=>grouped?ws.send(JSON.stringify({t:"party",v:WAR_PROTOCOL,start:round.start,entry:admission?.entry,party})):join(pass);
      ws.onmessage=async event=>{
        if(disposed||socket!==ws)return;
        heardAt=performance.now();
        const packet=JSON.parse(event.data);
        // While the map loads only the last roster is kept. Resolve compact
        // rosters here so a preceding crest update or removal isn't lost.
        if(packet.t==="roster"){
          if(packet.reuseEmblems){
            for(const row of packet.rows)row.pixels=guildArt.get(row.id);
          }else{
            guildArt.clear();
            for(const row of packet.rows)if(row.pixels)guildArt.set(row.id,row.pixels);
          }
        }
        if(grouped&&connecting&&packet.t==="waiting"){
          clearTimeout(timeout);
          timeout=setTimeout(()=>{if(ws===socket)fail(labels.party_timeout);},125000);
          notify(uiText("已準備 {0}/{1}，等候同公會隊友按「組隊進場」。",packet.count,packet.total));
          tools.inert=false;
          tools.replaceChildren(status,button(uiText("取消等候"),()=>fail(uiText("已取消組隊進場。"))));
          return;
        }
        if(grouped&&connecting&&packet.t==="authorize"){
          clearTimeout(timeout);
          timeout=setTimeout(()=>{if(ws===socket)fail(labels.party_timeout);},16000);
          tools.inert=true;
          notify(uiText("全員已準備，正在確認會籍…"));
          try{
            const token=await requestPass();
            if(ws!==socket)return;
            if(!token)return fail(labels.party_guild);
            join(token);
          }catch{if(ws===socket)fail(labels.unavailable);}
          return;
        }
        if(packet.t==="error"){
          // The seat or the membership check ran out while the network was down.
          if(arena&&(["expired","unavailable"].includes(packet.error)||rejoin&&packet.error==="battle_expired"))return lost(false);
          if(packet.error?.startsWith("battle_"))return fail(battleMessage(packet.error));
          if(packet.error==="respawning"&&packet.retryAfterMs>0){
            rememberWait(packet.retryAfterMs,packet.epoch,grouped);
            if(rejoin&&arena){stop();return resumeAfterDeath();}
            return leave("error");
          }
          if(packet.error==="defender_priority")void loadStatus(true);
          if(packet.error==="restarting"){
            if(scene){stop();return recoverCapture();}
            void loadStatus(true);
          }
          return fail(labels[packet.error]??uiText("無法加入公會戰。"));
        }
        if(packet.t==="cancelled"){
          enteredStart=null;rememberWait(0);validUntil=0;
          await leave("error",labels.cancelled);
          if(!disposed)void loadStatus(true);
          return;
        }
        if(packet.t==="result")return leave("finish",packet);
        if(packet.t==="captured")return showCapture(packet);
        if(packet.t==="restart")return restarted(packet);
        if(packet.t==="welcome"){
          clearTimeout(timeout);
          rememberWait(0);
          connecting=false;retries=lostAt=0;enteredStart=packet.start;entryEpoch=packet.epoch;
          remember();
          // Older v2 battle nodes omit the cosmetic layers in their welcome.
          if(!packet.profile.look.equip)packet.profile.look=display.look;
          try{launch(packet);}catch(error){
            console.warn("[guild war] Scene unavailable",error);
            return fail(uiText("無法切換戰場，請返回選角畫面再試。"));
          }
          ws.passes=warPasses({
            ticket:requestPass,
            send:message=>ws.send(JSON.stringify(message)),
            failed:reason=>reason==="membership"?fail(labels.membership):
              reason==="skill"?report(uiText("目前無法施放公會技能。")):ws.close(),
            renewAfter:packet.renewAfter,
            pending:skill=>arena?.pendingSkill(skill),
          },packet.skills);
          watchConnection(ws);
        }else if(packet.t==="skills"){
          arena?.receive(packet);
          ws.passes?.receive(packet);
        }else if(scene?.buffer)scene.buffer(packet);else arena?.receive(packet);
      };
      ws.onclose=event=>{
        if(disposed||socket!==ws)return;
        lost(event.code!==1000&&event.code!==1008);
      };
    }catch(error){
      if(disposed||returning)return;
      const busy=["battle_device","battle_account","battle_failed"].includes(error.message);
      if(rejoin&&(busy||!error.message?.startsWith("battle_")))return lost();
      fail(error.message?.startsWith("battle_")?battleMessage(error.message):uiText("無法驗證會籍，請重新開啟公會戰。"));
    }
  }
  function finish(result){
    settled=true;
    void loadStatus(true);
    nav.replaceChildren();
    head.replaceChildren(text("b",flagLabel(result?.castle)+(hours(result)?uiText("整點結算"):uiText("本場結算"))+"　·　"+(result?.winner ? uiText("{0} 取得城池",result.winner.name) : uiText("本場無人取得城池"))));
    content.replaceChildren(warRanking(result?.rows??[],emblem,uiText));
    if(result)showMerit(result);
    const winner=result?.rows?.find(row=>row.winnerMerit);
    if(winner)content.append(text("p",uiText("{0} 成為城主，額外獲得 {1} 點公會戰功。",winner.name,winner.winnerMerit)));
    const defender=result?.rows?.find(row=>row.holdBonus);
    if(defender)content.append(text("p",uiText("{0} 守到最後，本場排名加 {1} 分。",defender.name,defender.holdBonus)));
    if(content.querySelector(".war-crown"))content.append(text("p",uiText("👑 攻佔次數已含開場加分，原城主同分時優先。")));
    content.scrollTop=0;
    tools.replaceChildren(historyButton(()=>finish(result)),button(uiText("下一場"),()=>{
      clearTimeout(phaseTimer);phase.hidden=true;
      settled=false;enteredStart=null;round=null;
      applyCharacterTalents();
      header();step(readyPage());void loadStatus();
    },true));
  }
  root.addEventListener("close",()=>{
    if(!scene&&!root.open)dispose();
  });
  root.addEventListener("keydown",e=>e.stopPropagation());
  function refreshStatus(){
    if(!disposed && !scene && !connecting && root.open && !document.hidden)void loadStatus(true);
  }
  const settingsPoll=setInterval(refreshStatus,5000);
  document.addEventListener("visibilitychange",refreshStatus);
  root.showModal();
  if(enteredStart==null)applyCharacterTalents();
  void loadStatus();header();step(readyPage());
  return {close,get inBattle(){return !!scene;}};
}
