import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = new URL("../", import.meta.url);
const results = new URL("test-results/advanced-outfits/", repo);
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(repo) });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Game server did not start")), 10000);
    server.stdout.on("data", bytes => {
      const match = String(bytes).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  browser = await chromium.launch({ headless: true, args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ locale: "zh-TW", serviceWorkers: "block",
    viewport: { width: 1160, height: 1220 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("https://**", route => route.abort());
  const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", repo), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({
    contentType: "text/javascript", body: main + `
    window.verifyAdvancedStylist = async () => {
      const hero = { ...OI("priest"), id:"stylist-test", name:"Stylist", slot:0,
        job:"priest", promotion:"priest", advancedJob:"high_priest", record:II(),
        look:{gender:"f",hair:1,hairColor:0,cloth:2}, createdAt:Date.now() };
      io(hero);
      const choose = row => {
        const index = g9("high_priest",hero.look).indexOf(row);
        document.querySelectorAll("#st-clothcolors button")[index].click();
      };
      b9(hero.id,()=>{});
      choose(22);
      if (!document.querySelector("#st-ok").disabled) throw Error("Shadow must be preview-only");
      t3();
      MI("Shadow");
      b9(hero.id,()=>{});
      choose(22);
      const expected = await Ta("high_priest",{...hero.look,cloth:22});
      const swatch = document.querySelector("#st-clothcolors .active canvas");
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 30;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      const body = expected.body, frame = body.frames[body.action("idle").dirs[0][0][0]];
      const {x,y,w,h} = frame, scale = Math.min(28/w,28/h,1.5);
      ctx.drawImage(body.canvas,x,y,w,h,15-w*scale/2,15-h*scale/2,w*scale,h*scale);
      if (swatch.toDataURL() !== canvas.toDataURL()) throw Error("Stylist showed the wrong body or dye");
      document.querySelector("#st-ok").click();
      t3();
      const saved = st(hero.id);
      const applied = await Ta(Cn(saved),characterSpriteLook(saved));
      if (saved.look.cloth !== 22 || applied.body !== expected.body) throw Error("Applied dye mismatch");
    };
    window.verifyNativeJobLooks = async () => {
      const jobs = ["knight","crusader","wizard","sage","hunter","bard","priest","monk",
        "assassin","rogue","blacksmith","alchemist","knight_peco","crusader_peco"];
      const canvas = document.createElement("canvas");
      canvas.id = "native-jobs";
      canvas.width = 1120; canvas.height = 1190;
      canvas.style.cssText = "position:fixed;inset:0;z-index:99999";
      const context = canvas.getContext("2d");
      context.imageSmoothingEnabled = false;
      context.font = "14px system-ui";
      context.fillStyle = "#252b3d";
      context.fillRect(0,0,canvas.width,canvas.height);
      const counts = { bodies: 0, poses: 0 };
      for (const [index, job] of jobs.entries()) {
        const x = index % 4 * 280, y = Math.floor(index / 4) * 290;
        context.fillStyle = index % 2 ? "#2d3347" : "#252b3d";
        context.fillRect(x,y,280,290);
        for (const [row,gender] of ["m","f"].entries()) {
          const hero = { job: job.replace("_peco",""), look: {gender,hair:1,hairColor:0,cloth:0} };
          const next = glastAdvancement(hero);
          hero.advancedJob = next.id;
          const nativeJob = next.id + (job.endsWith("_peco") ? "_peco" : "");
          const look = characterSpriteLook(hero);
          const stockLook = {...hero.look};
          const equipment = { weapon: hero.job === "hunter" ? 1718 : 1202, shield:2101, headTop:2220 };
          if (hero.job === "hunter") equipment.falcon = true;
          const upgraded = await Ta(job,look,equipment);
          const native = await Ta(nativeJob,stockLook,equipment);
          const ordinary = await Ta(job,stockLook,equipment);
          if (upgraded.body !== native.body || upgraded.body === ordinary.body) throw Error("Wrong body " + nativeJob + " " + gender);
          if (upgraded.head !== ordinary.head || upgraded.weapon !== native.weapon || upgraded.shield !== native.shield) {
            throw Error("Equipment mismatch " + nativeJob);
          }
          if (hero.job === "hunter" && upgraded.falcon !== ordinary.falcon) throw Error("Missing falcon");
          const scratch = document.createElement("canvas");
          scratch.width = scratch.height = 320;
          const ctx = scratch.getContext("2d");
          for (const [action,{dirs}] of Object.entries(upgraded.body.actions)) {
            for (let direction=0;direction<8;direction++) {
              for (let frame=0;frame<dirs[direction].length;frame++) {
                Ui(ctx,upgraded,action,direction,frame,160,200);
                counts.poses++;
              }
            }
          }
          context.fillStyle = "#e7eaf2";
          context.fillText(next.zh + (job.endsWith("_peco") ? " · 佩可" : "") + " " + gender,x+10,y+18+row*140);
          for (const [column,direction] of [0,2,4].entries()) {
            Ui(context,upgraded,"ready",direction,0,x+48+column*88,y+140+row*140,1.2);
          }
          const dye = await Ta(job,{...look,cloth:2},equipment);
          if (dye.body === upgraded.body) throw Error("Palette cache collision " + nativeJob);
          counts.bodies++;
        }
      }
      document.body.append(canvas);
      return counts;
    };
    `,
  }));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.verifyNativeJobLooks && !document.querySelector("#sp-play").disabled,
    null, { timeout: 90000 });
  await page.evaluate(() => window.verifyAdvancedStylist());
  const counts = await page.evaluate(() => window.verifyNativeJobLooks());
  assert.equal(counts.bodies, 28);
  assert.ok(counts.poses > 10000);
  assert.deepEqual(errors, []);
  await mkdir(results, { recursive: true });
  await page.locator("#native-jobs").screenshot({ path: fileURLToPath(new URL("native-jobs.png", results)) });
  console.log(`Original job bodies: ${counts.bodies} variants and ${counts.poses} poses passed.`);
} finally {
  await browser?.close();
  server.kill();
}
