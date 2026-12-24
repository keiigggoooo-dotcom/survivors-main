import {ITEMS} from "./pk-arena-data.mjs";
import {BOSS_MODES,PHREEONI,WORLD_BOSS_PHASES,WORLD_BOSS_RATE,WORLD_BOSS_TUNING,validLoot} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js";
import {ARENA_PLAYERS_PER_TREMOR,ARENA_MAX_TREMORS} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss-arena-protocol.js";

// How hard a boss is, next to its timetable and HP in the same set of rules.
// Percentages are whole numbers. Only the shared map (world-boss-arena.mjs)
// reads the last three: the dungeon boss casts in each player's own browser.
const strengthLimits={
  attack:[10,5000],        // her own damage, % of the original queen's
  size:[50,250],           // her body; at 250 she still stops within reach of her jaws
  casting:[50,200],        // how often she casts, %; past 200 her moves leave no gap
  spread:[1,100],          // one more tremor target for every this many fighters
  spreadMax:[1,20],        // tremor targets at most
  bar:[50,2000],           // thickness of the bar that makes her burrow, %
};
// How automatic HP follows from a hunt (nextWorldBossPool).
const tuningLimits={
  growBefore:[.1,120,.1],  // below this time, grow the next pool
  goal:[1,120,.1],         // above this time, shrink it (the original goal)
  grow:[0,300],            // HP added when she falls too soon, %
  shrink:[0,90],           // HP removed at most when it takes too long, %
};
// What one hunter can take off her in a second (worldBossPointLimit).
const rateLimits={
  rateFirst:[10,5000],     // points a second when the event opens
  rateMax:[10,5000],       // points a second from rateRamp on; never below rateFirst
  rateRamp:[1,120],        // minutes from one to the other
};
// Each hunt has its own rules. Keep separate keys for each monster so rotating
// the hunt never applies one monster's overrides to another. Order matches the
// skill indices on the shared map and the party leader's local brain.
const field=(key,group,label,value,min,max,step=1)=>({key,group,label,value,min,max,step});
const phases=(prefix,second,third)=>[
  field(prefix+"Phase2","階段",second+"（剩餘血量 %）",WORLD_BOSS_PHASES.eggs*100,2,100),
  field(prefix+"Phase3","階段",third+"（剩餘血量 %）",WORLD_BOSS_PHASES.enraged*100,1,99),
];
const cooldown=(id,name,secs)=>field(id+"Cd",name,"冷卻（秒）",secs,1,180,.1);
const damage=(id,name,value,label="傷害倍率")=>field(id+"Damage",name,label,value,.1,30,.1);
const duration=(id,name,label,value,max)=>field(id+"Secs",name,label+"（秒）",value,.5,max,.1);
const {tongue,quake,burrow,stone,swallow,whirl}=PHREEONI;
const skillSets={
  phreeoni:[
    ...phases("phreeoni","飢餓 · 大口吞食","暴食 · 巨舌旋風"),
    cooldown("tongue","巨舌鞭打",tongue.cooldown),
    damage("tongue","巨舌鞭打",tongue.damage),
    duration("tongue","巨舌鞭打","緩速",tongue.slowSecs,5),
    cooldown("quake","崩裂術",quake.cooldown),
    damage("quake","崩裂術",quake.damage),
    cooldown("burrow","鑽沙突襲",burrow.cooldown),
    damage("burrow","鑽沙突襲",burrow.bursts[0].damage,"前兩擊各自倍率"),
    damage("burrowLast","鑽沙突襲",burrow.bursts[2].damage,"最後一擊倍率"),
    cooldown("stone","石化",stone.cooldown),
    duration("stone","石化","持續",stone.secs,15),
    cooldown("swallow","大口吞食",swallow.cooldown),
    duration("swallow","大口吞食","吸人時間",swallow.secs,15),
    field("swallowPull","大口吞食","吸力（玩家移速 %）",swallow.pull*100,0,300),
    damage("swallow","大口吞食",swallow.damage,"咬擊倍率"),
    cooldown("whirl","巨舌旋風",whirl.cooldown),
    duration("whirl","巨舌旋風","持續",whirl.secs,20),
    damage("whirl","巨舌旋風",whirl.damage,"每段傷害倍率"),
  ],
  maya:[
    ...phases("maya","產卵","狂暴 · 女王衝鋒"),
    cooldown("jaws","女王之顎",6),cooldown("tremor","天地震動",11),
    cooldown("underground","地底突襲",14),cooldown("soldiers","召喚兵蟻",18),
    cooldown("eggs","產卵",20),cooldown("charge","女王衝鋒",9),
  ],
};
export const skillFields=boss=>skillSets[boss]??[];
const fields=Object.values(skillSets).flat();
const skillDefaults=Object.fromEntries(fields.map(f=>[f.key,f.value]));
function validSkills(r){
  return Object.keys(skillSets).every(id=>r[id+"Phase2"]>r[id+"Phase3"]) &&
    fields.every(({key,min,max,step})=>Number.isFinite(r[key])&&r[key]>=min&&r[key]<=max&&
      (step===1?Number.isInteger(r[key]):Number(r[key].toFixed(1))===r[key]));
}
export function skillsOf(r,boss){
  const moves=boss==="phreeoni"?[
    {cd:r.tongueCd,damage:r.tongueDamage,slowSecs:r.tongueSecs},
    {cd:r.quakeCd,damage:r.quakeDamage},
    {cd:r.burrowCd,damage:r.burrowDamage,last:r.burrowLastDamage},
    {cd:r.stoneCd,secs:r.stoneSecs},
    {cd:r.swallowCd,secs:r.swallowSecs,pull:r.swallowPull/100,damage:r.swallowDamage},
    {cd:r.whirlCd+whirl.warning+r.whirlSecs+whirl.dizzy,secs:r.whirlSecs,damage:r.whirlDamage},
  ]:boss==="maya"?[r.jawsCd,r.tremorCd,r.undergroundCd,r.soldiersCd,r.eggsCd,r.chargeCd].map(cd=>({cd})):[];
  return {casting:r.casting/100,moves};
}
export function phaseOf(r,boss,share){
  return share<=(r[boss+"Phase3"]/100||WORLD_BOSS_PHASES.enraged)?3:
    share<=(r[boss+"Phase2"]/100||WORLD_BOSS_PHASES.eggs)?2:1;
}
const limits={...strengthLimits,...tuningLimits,...rateLimits};
// crowd: the pool grows with the hunters, and hp is each hunter's part of it.
// prizes: off for a test hunt, which gives no items at all.
const switches=["crowd","prizes"];
// loot: the items and chances set in the dashboard, or null for the boss's own
// (defaultLoot in the protocol), which then also follow a new game version.
const extraKeys=[...Object.keys(limits),...Object.keys(skillDefaults),...switches,"loot"];
// Any gear of the game except what a new character starts with.
export const isHuntGear=id=>Object.hasOwn(ITEMS,id)&&!ITEMS[id].starter;
function initialExtras(mode){
  const {attack,size}=BOSS_MODES[mode],{goal,grow,shrink}=WORLD_BOSS_TUNING;
  return {...skillDefaults,attack:attack*100,size:size*100,casting:100,spread:ARENA_PLAYERS_PER_TREMOR,spreadMax:ARENA_MAX_TREMORS,bar:100,
    growBefore:goal*9/10,goal,grow:grow*100,shrink:shrink*100,
    rateFirst:WORLD_BOSS_RATE.first,rateMax:WORLD_BOSS_RATE.max,rateRamp:WORLD_BOSS_RATE.ramp/60,crowd:false,prizes:true,loot:null};
}
// Rules saved before these fields existed, or sent by an older dashboard,
// keep the values of base (by default the event's own).
export function completeBossRules(rules,mode,base=initialExtras(mode)){
  if(!rules || typeof rules!=="object")return rules;
  const completed={...Object.fromEntries(extraKeys.map(k=>[k,base[k]])),...rules};
  // Migrate each saved schedule and history record using its own original
  // goal. An older client editing unrelated settings keeps the live cutoffs.
  if(!Object.hasOwn(rules,"growBefore") && Number.isSafeInteger(rules.goal) &&
     (mode || rules.goal!==base.goal))completed.growBefore=rules.goal*9/10;
  return completed;
}
// The same as multipliers, for the battle.
export function strengthOf(r){
  return {attack:r.attack/100,size:r.size/100,casting:r.casting/100,spread:r.spread,spreadMax:r.spreadMax,bar:r.bar/100,rate:r.rateMax};
}
export function rateOf(r){
  return {first:r.rateFirst,max:r.rateMax,ramp:r.rateRamp*60};
}
export function tuningOf(r){
  return {growBefore:r.growBefore,goal:r.goal,grow:r.grow/100,shrink:r.shrink/100};
}

// The hunt clock and event IDs must also work with existing Maya clients.
const minute=60000,day=86400000,taipei=8*3600000;
const stamp=at=>new Date(at).toISOString().slice(0,16).replace(/[-:T]/g,"");

export function initialBossRules(times,duration,pool,startMinute=0,mode="dungeon",prizes=true){
  const interval=Math.max(60,duration);
  return {
    enabled:true,schedule:times==="always"?"repeat":"weekly",
    interval,startMinute:(480+startMinute)%interval,days:127,
    times:times==="always"?["12:00","20:00"]:[...new Set(times)].sort(),
    duration,auto:true,hp:pool,...initialExtras(mode),prizes,
  };
}
const number=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
function minutes(slot){return Number(slot.slice(0,2))*60+Number(slot.slice(3));}
export function validBossRules(r) {
  if(!r || Object.keys(r).length!==9+extraKeys.length || [r.enabled,r.auto,...switches.map(k=>r[k])].some(v=>typeof v!=="boolean") ||
    Object.entries(limits).some(([k,[min,max,step]])=>step===.1
      ? !Number.isFinite(r[k]) || !number(r[k]*10,min*10,max*10)
      : !number(r[k],min,max)) ||
    r.growBefore>=r.goal || r.rateFirst>r.rateMax || !validSkills(r) ||
    (r.loot!==null && !validLoot(r.loot,isHuntGear)) ||
    !["repeat","weekly","manual"].includes(r.schedule) ||
    !number(r.duration,1,1440) || !number(r.interval,1,1440) || !number(r.startMinute,0,1439) ||
    !number(r.days,1,127) || !number(r.hp,1,1000000000) || !Array.isArray(r.times) ||
    r.times.length>24 || !r.times.every(v=>typeof v==="string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)))return false;
  if(r.schedule==="repeat")return r.duration<=r.interval && 1440%r.interval===0;
  if(r.schedule==="manual")return true;
  if(!r.times.length)return false;
  const slots=[];
  for(let weekday=0;weekday<7;weekday++)if(r.days&(1<<weekday)){
    for(const value of r.times)slots.push(weekday*1440+minutes(value));
  }
  slots.sort((a,b)=>a-b);
  return slots.every((start,i)=>(slots[i+1]??slots[0]+7*1440)-start>=r.duration);
}

export function bossWindow(at,r) {
  if(!r.enabled || r.schedule==="manual")return {current:null,next:null};
  const weekly=r.schedule==="weekly";
  function slot(start){
    return {id:weekly?stamp(start+taipei):"T"+stamp(start),startsAt:start,endsAt:start+r.duration*minute};
  }
  if(!weekly){
    const offset=r.startMinute*minute-taipei,step=r.interval*minute;
    const start=offset+Math.floor((at-offset)/step)*step;
    return {current:at<start+r.duration*minute?slot(start):null,next:slot(start+step)};
  }
  const today=Math.floor((at+taipei)/day);
  let current=null,next=null;
  for(let i=today-1;i<=today+7;i++){
    if(!(r.days&(1<<new Date(i*day).getUTCDay())))continue;
    for(const value of r.times){
      const start=i*day-taipei+minutes(value)*minute;
      if(start<=at && at<start+r.duration*minute)current=slot(start);
      if(start>at && (!next || start<next.startsAt))next=slot(start);
    }
  }
  return {current,next};
}

export function manualBoss(at,r) {
  return {id:"T"+stamp(at),startsAt:at,endsAt:at+r.duration*minute};
}
