import {uiText} from "./standalone-ui-text.js";
import {PARTY_LIMIT} from "./standalone-party-protocol.js";

// What the menus and the party window need. The battle itself, in
// standalone-dark-lord-raid.js, loads when a run starts.
// This script is built per run and never registered in the expedition catalogue.
export const RAID_NAME = "大型遠征・黑暗之王";
// Hidden for now: set to true to list it in the special dungeons again.
export const RAID_OPEN = false;
export const RAID_CARDS = 10;
// Fixed five-player tuning. Only the spawn formation depends on the roster.
// Keep the three-player damage budget per slot and raise incoming hits by 25%.
export const MAX_HP = 2_000_000;
export const BASE_DAMAGE = 200;
export const swordJobs = new Set(["swordsman","knight","crusader"]);
// The five walkable cells are within party healing range. Everyone derives
// the same formation from the ready roster, even if a slot was vacated.
function raidStart(members, mid) {
  if (!members || members.length <= PARTY_LIMIT) return [149,249];
  const front = members.filter(m => m.raidTank);
  const order = [...front, ...members.filter(m => !m.raidTank)];
  const spots = [[149,248],[147,249],[151,249],[145,251],[153,251]];
  return spots[order.findIndex(m => m.mid === mid)] ?? [149,249];
}

export function darkLordStage(members, mid) {
  return {
    raid: true, map: "gl_chyard", bgm: "glast_heim", start: raidStart(members,mid), mvpAt: [150,242],
    runLength: 300, mvpTime: 300, jobCap: 50,
    waves: [{from:0, to:300, pool:["skeleton"], perSecond:0, maxAlive:0}],
    bosses: [{t:0, id:"dark_lord"}],
    bossStats: {dark_lord:{level:56, hp:MAX_HP, damage:BASE_DAMAGE, exp:0}},
  };
}

export function raidTankOption(checked = false, locked = false) {
  return `<label class="raid-tank-option"><input type="checkbox" data-raid-tank${checked ? " checked" : ""}${locked ? " disabled" : ""}>
    <b>${uiText("坦克姿態")}</b><small>${uiText("傷害 −20% · 承傷 −15% · 仇恨 ×5")}</small></label>`;
}

export function raidJobHint(character) {
  const job = character?.promotion ?? character?.job;
  if (job === "crusader") return uiText("挑釁鎖定 5 秒。持盾時，自動防禦格擋成功可增加仇恨。");
  if (swordJobs.has(job)) return uiText("挑釁鎖定 5 秒，霸體期間仇恨 ×3。");
  if (job === "blacksmith") return uiText("大聲吶喊鎖定 5 秒，仇恨 ×3。負重量上升減傷時 ×5。");
  if (job === "monk") return uiText("連環全身掌和猛龍誇強命中時仇恨 ×3。");
  if (job === "acolyte" || job === "priest") return uiText("開場帶治癒術，靠近隊友可一起補血。");
  if (job === "alchemist") return uiText("開場帶藥水投擲，留意隊友血量。");
  return uiText("全職業皆可開啟坦克姿態，讓王更容易鎖定你。");
}
