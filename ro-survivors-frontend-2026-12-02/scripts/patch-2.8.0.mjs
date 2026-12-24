import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const bundlePath = resolve(root, "build/main-B5fPZH1M.js");

const EXP_MULTIPLIER = 5000000;
const EXP_CAP = 1e12;
const SAVE_EXP_CAP = 1e15;
const WORLD_PICKUP_SQUARED = 1e18;

const replacements = [
  {
    name: "Iw.kill finite/upper-bound guard",
    oldText: "}kill(e,t){const s=t*this.baseMult*eb(this.level,e);",
    newText: "}kill(e,t){const raw=Number.isFinite(t)&&Number.isFinite(this.baseMult)?Math.max(0,t)*this.baseMult*eb(this.level,e):0;const s=Number.isFinite(raw)?Math.min(1e12,raw):0;",
  },
  {
    name: "kill EXP 5000000x",
    oldText: "e.def.exp*(e.elite?5:1)*(e.def.boss?1:this.script?.mobExp??1)*5000000*this.monsterCardExp(e)",
    newText: "(()=>{const x=e.def.exp*(e.elite?5:1)*(e.def.boss?1:this.script?.mobExp??1)*5000000*this.monsterCardExp(e);return Number.isFinite(x)?Math.min(1e12,Math.max(0,x)):0})()",
    count: 2,
  },
  {
    name: "gainExp 5000000x and finite/save guards",
    oldText: "gainExp(e){this.exp+=e*(this.coop?this.coop.expMult(this.stats.expMult):this.stats.expMult);let t=0;for(;this.exp>=this.expNext;)this.exp-=this.expNext,this.level++,this.expNext=ay(this.level),this.pendingLevelUps++,t++;t&&this.leveledUp(t)}",
    newText: `gainExp(e){const raw=Number.isFinite(e)?Math.max(0,e):0;const mult=this.coop?this.coop.expMult(this.stats.expMult):this.stats.expMult;const boosted=Number.isFinite(mult)?raw*${EXP_MULTIPLIER}*mult:0;if(!Number.isFinite(boosted))return;const gain=Math.min(${EXP_CAP},boosted);const current=Number.isFinite(this.exp)?Math.max(0,this.exp):0;const combined=current+gain;this.exp=Number.isFinite(combined)?Math.min(${SAVE_EXP_CAP},combined):0;let t=0,steps=0;for(;Number.isFinite(this.expNext)&&this.expNext>0&&this.exp>=this.expNext&&steps<10000;)this.exp-=this.expNext,this.level++,this.expNext=ay(this.level),this.pendingLevelUps++,t++,steps++;steps>=10000&&this.exp>=this.expNext&&(this.exp=this.expNext>0?this.expNext-1:0);t&&this.leveledUp(t)}`
  },
  {
    name: "updatePickups world pickup squared radius",
    oldText: "const t=this.player,s=Ci(this.stats.pickupRadius+this.buffValue(\"pickup\"),2);",
    newText: `const t=this.player,s=${WORLD_PICKUP_SQUARED};`,
  },
  {
    name: "updateDrop world magnet range",
    oldText: "n<o*kM*kM",
    newText: `n<${WORLD_PICKUP_SQUARED}`,
  },
  {
    name: "mystery/beam pickup world magnet",
    oldText: 'if(i.kind==="mystery"){this.fadeMystery(i,e);continue}',
    newText: 'if(i.kind==="mystery"){const r=t.x-i.x,l=t.y-20-i.y,c=r*r+l*l,u=Math.sqrt(c)||1,h=Math.min(u,420*e);i.x+=r/u*h,i.y+=l/u*h;if(u-h<18){i.dead=!0,this.mysteryGot(i)}i.update(e),i.beam&&this.world3d.setBeam(i.beam,i.x,i.y);continue}',
  },
];

function replaceExactly(text, name, oldText, newText, expectedCount = 1) {
  const oldCount = text.split(oldText).length - 1;
  const newCount = text.split(newText).length - 1;
  if (newCount >= expectedCount) return { text, status: "already applied" };
  if (oldCount === expectedCount) {
    return { text: text.split(oldText).join(newText), status: `matched (${oldCount})` };
  }
  if (oldCount === 0 && newCount >= 1) return { text, status: "already applied" };
  return { text, status: oldCount === 0 ? "missing" : `unexpected match count (${oldCount}, expected ${expectedCount})` };
}

let source = await readFile(bundlePath, "utf8");
const rawKillExp = "e.def.exp*(e.elite?5:1)*(e.def.boss?1:this.script?.mobExp??1)*5000000*this.monsterCardExp(e)";
const guardedKillExp = "(()=>{const x=" + rawKillExp + ";return Number.isFinite(x)?Math.min(1e12,Math.max(0,x)):0})()";
const nestedGuardedKillExp = "(()=>{const x=" + guardedKillExp + ";return Number.isFinite(x)?Math.min(1e12,Math.max(0,x)):0})()";
const nestedCount = source.split(nestedGuardedKillExp).length - 1;
if (nestedCount) {
  source = source.split(nestedGuardedKillExp).join(guardedKillExp);
  await writeFile(bundlePath, source, "utf8");
}
const reports = [];
let patched = source;

for (const item of replacements) {
  const result = replaceExactly(patched, item.name, item.oldText, item.newText, item.count);
  reports.push({ name: item.name, status: result.status });
  patched = result.text;
  if (!result.status.startsWith("matched") && result.status !== "already applied") {
    console.error(`[FAIL] ${item.name}: ${result.status}`);
    for (const report of reports) console.log(`${report.status.startsWith("matched") || report.status === "already applied" ? "[OK]" : "[FAIL]"} ${report.name}: ${report.status}`);
    process.exitCode = 1;
  }
}

if (process.exitCode) process.exit();

if (reports.every(report => report.status === "already applied")) {
  console.log("[INFO] Bundle is already patched.");
} else if (patched !== source) {
  await mkdir(dirname(bundlePath), { recursive: true });
  await writeFile(bundlePath, patched, "utf8");
  console.log("[INFO] Bundle written atomically.");
}

for (const report of reports) console.log(`[OK] ${report.name}: ${report.status}`);
