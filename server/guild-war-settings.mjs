// The single battle authority owns the game clock and persists a command
// before applying it. The journal cursor makes replay after a crash idempotent.
import {createRequire} from "node:module";
import {HOUR,METAL_HP,METAL_PROTECTION_MS,METAL_REGEN,PVP_RATIO,RESPAWN}
  from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";

export const defaults=Object.freeze({
  enabled:true,schedule:"repeat",days:127,startMinute:0,interval:60,duration:60,
  hp:METAL_HP,regenDelay:METAL_REGEN.delayMs/1000,regenInterval:METAL_REGEN.intervalMs/1000,
  regenPercent:METAL_REGEN.percent,protection:METAL_PROTECTION_MS/1000,
  pvp:Math.round(PVP_RATIO*100),pvpBurst:400,pvpRefill:200,respawn:RESPAWN/1000,respawnStep:3,respawnMax:30,
  opening:1,hold:5,
});
// [min, max, step]. Whole numbers, except where a smaller step is given.
export const limits=Object.freeze({
  days:[1,127],startMinute:[0,1439],interval:[5,1440],duration:[5,1440],
  hp:[100,10000000],regenDelay:[0,3600],regenInterval:[1,600],regenPercent:[0,100],
  protection:[0,600],pvp:[0,100,.001],pvpBurst:[1,10000],pvpRefill:[1,10000],respawn:[1,300],respawnStep:[0,60],
  respawnMax:[1,600],opening:[0,100],hold:[0,100],
});
// Rounding, not a remainder: 1.005*1000 is 1004.9999999999999.
const onStep=(n,step=1)=>Number.isFinite(n) && Math.round(n/step)/Math.round(1/step)===n;
const missingCap=r=>!!r && typeof r==="object" && r.pvpBurst===undefined && r.pvpRefill===undefined;
// Snapshots and logged commands from before the player cap was adjustable.
// They hold a full copy of the rules, so the old default ratio moves with it.
export function upgradeRules(r){
  if(!missingCap(r))return false;
  r.pvpBurst=defaults.pvpBurst;r.pvpRefill=defaults.pvpRefill;
  if(r.pvp===10)r.pvp=defaults.pvp;
  return true;
}
// An older admin page does not send the cap. Keep whatever is in force.
export const withCap=(r,current)=>missingCap(r)?{...r,pvpBurst:current.pvpBurst,pvpRefill:current.pvpRefill}:r;
export function validRules(r) {
  if(r?.schedule==="dual"){
    // Fixed identities: the first daily slot is always the left pennant.
    if(!Number.isInteger(r.rightMinute)||r.rightMinute>=1440||
       !Number.isInteger(r.rightDuration)||r.rightDuration<5||
       r.startMinute+r.duration>r.rightMinute||
       r.rightMinute+r.rightDuration>1440+r.startMinute)return false;
  }
  return !!r && Object.keys(r).length===Object.keys(defaults).length+(r.schedule==="dual"?2:0) &&
    typeof r.enabled==="boolean" && ["repeat","weekly","manual","dual"].includes(r.schedule) &&
    Object.entries(limits).every(([k,[min,max,step]])=>onStep(r[k],step) && r[k]>=min && r[k]<=max) &&
    [5,10,15,20,30,45,60,90,120,180,240,360,480,720,1440].includes(r.interval) &&
    r.respawn<=r.respawnMax && (r.schedule!=="repeat" || r.duration<=r.interval);
}

const day=24*HOUR, shift=8*HOUR;
export function castleAt(r,start){
  if(r.schedule!=="dual"||start==null)return null;
  return (start+shift)%day===r.rightMinute*60000?"right":"left";
}
export const durationFor=(r,castle)=>castle==="right"&&r.schedule==="dual"?r.rightDuration:r.duration;
function weeklySlot(r,at,minute){
  const offset=minute*60000-shift;
  const first=Math.ceil((at-offset)/day);
  for(let i=first;i<first+7;i++){
    if(r.days & (1<<new Date(i*day).getUTCDay()))return i*day+offset;
  }
}
// A Taiwan day starts at 16:00 UTC. Day bit 0 is Sunday. Repeated slots are
// anchored at startMinute and wrap around midnight without overlapping.
export function nextSlot(r,at) {
  if(!r.enabled||r.schedule==="manual")return null;
  const offset=r.startMinute*60000-shift;
  if(r.schedule==="repeat"){
    const interval=r.interval*60000;
    return offset+Math.ceil((at-offset)/interval)*interval;
  }
  const left=weeklySlot(r,at,r.startMinute);
  return r.schedule==="dual"?Math.min(left,weeklySlot(r,at,r.rightMinute)):left;
}
export function currentSlot(r,at) {
  if(r.schedule==="dual" && r.enabled){
    const left=weeklySlot(r,at-r.duration*60000+1,r.startMinute);
    if(left<=at)return left;
    const right=weeklySlot(r,at-r.rightDuration*60000+1,r.rightMinute);
    return right<=at?right:null;
  }
  const start=nextSlot(r,at-r.duration*60000+1);
  return start!==null && start<=at ? start : null;
}

export function openCommands(file){
  const {DatabaseSync}=createRequire(import.meta.url)("node:sqlite");
  const db=new DatabaseSync(file ? file+".settings.sqlite" : ":memory:");
  db.exec(`CREATE TABLE IF NOT EXISTS changes(
    id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, at INTEGER NOT NULL,
    mode TEXT NOT NULL, due INTEGER, target INTEGER, rules TEXT, prior TEXT NOT NULL
  )`);
  const insert=db.prepare("INSERT INTO changes(actor,at,mode,due,target,rules,prior) VALUES(?,?,?,?,?,?,?)");
  const newer=db.prepare("SELECT * FROM changes WHERE id>? ORDER BY id");
  const latest=db.prepare("SELECT * FROM changes ORDER BY id DESC LIMIT 30");
  const decode=row=>({...row,rules:JSON.parse(row.rules),prior:JSON.parse(row.prior)});
  return {
    record(actor,at,cmd,prior){
      const id=insert.run(actor,at,cmd.mode,cmd.due??null,cmd.target??null,
        cmd.rules?JSON.stringify(cmd.rules):null,JSON.stringify(prior)).lastInsertRowid;
      return {...cmd,id,at};
    },
    since:cursor=>newer.all(cursor).map(decode),
    recent:()=>latest.all().map(decode),
    close:()=>db.close(),
  };
}
