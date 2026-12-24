// Local WebGL smoke test. No live town, account or party service is required.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
import {mkdir,readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
import {validateLook} from "../ro-survivors-frontend-2026-12-02/standalone-town-protocol.js";

const repo = new URL("../",import.meta.url);
const results = fileURLToPath(new URL("test-results/level-aura/",repo));
await mkdir(results,{recursive:true});
const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",repo),"utf8");
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const server = spawn("python3",["serve_local.py","--no-browser","--port","0"],{cwd:repo});
let browser;
try {
  const url = await new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(Error("Server startup timeout")),10000);
    let output = "";
    server.stdout.on("data",data => {
      output += data;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once("error",reject);
  });
  browser = await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,
    args:["--enable-unsafe-swiftshader"]});
  const page = await browser.newPage({viewport:{width:1280,height:850},serviceWorkers:"block",locale:"zh-TW"});
  const errors = [], loads = [];
  page.on("pageerror",error => errors.push(error.message));
  page.on("console",message => { if (/Shader Error|VALIDATE_STATUS|GL_INVALID/.test(message.text())) errors.push(message.text()); });
  page.on("request",req => { if (/tex_(whitelight|pikapika2)\.png/.test(req.url())) loads.push(req.url()); });
  await page.route("**/*",route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.route("**/cloud-save-config.json",r => r.fulfill({json:{}}));
  await page.route("**/standalone-town-config.json",r => r.fulfill({json:{}}));
  await page.route("**/build/main-B5fPZH1M.js",r => r.fulfill({contentType:"text/javascript",body:main+`
    window.auraTest = {
      make() {
        const hero = {...OI("swordsman"),id:"aura-test",name:"星河",slot:0,job:"swordsman",
          look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:98,jobLevel:50};
        io(hero);
        window.dispatchEvent(new Event("ro-local-save-imported"));
      },
      async levelUp() {
        const hero = st("aura-test");
        hero.level = 99;
        io(hero);
        await tc(hero.id);
      },
      lobby:()=>ce, settings:Be, camera:ut,
      mesh:()=>(ce??W)?.world3d.scene.getObjectByName("base-99-aura"),
      south:()=>enterStandaloneSouthGate("aura-test",()=>{}),
      async run() {
        Gt.hide(); Ws();
        await Zi(st("aura-test"),undefined,{...An},"prontera");
        await W.world3d.whenReady();
        W.renderWorld();
        return [W.charExp.level, W.map.name];
      }
    };
  `}));
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.auraTest && !document.querySelector("#sp-play").disabled,null,{timeout:90000});
  await page.locator("#sp-play").click();
  await page.locator("#charselect:not(.hidden)").waitFor();
  await page.evaluate(()=>window.auraTest.make());
  await page.locator("#btn-play").click();
  await page.waitForFunction(()=>window.auraTest.lobby()?.renderTownAuras && document.querySelector("#loading").classList.contains("hidden"));
  assert.equal(await page.evaluate(()=>window.auraTest.lobby().look.aura99),undefined);
  assert.deepEqual(loads,[]);
  const waitCount = count => page.waitForFunction(n=>window.auraTest.mesh()?.geometry.instanceCount===n,count);
  const capture = async name => {
    const point = await page.evaluate(()=>{
      const {world3d,player}=window.auraTest.lobby();
      return world3d.project(player.x,player.y);
    });
    await page.screenshot({path:results+name+".png",clip:{x:Math.round(point.x)-192,y:Math.round(point.y)-225,width:384,height:320}});
  };
  await page.evaluate(()=>window.auraTest.levelUp());
  await waitCount(1);
  assert.equal(await page.evaluate(()=>window.auraTest.lobby().map.name),"prontera_plaza");
  await page.keyboard.down("s");
  await page.waitForFunction(()=>window.auraTest.lobby().player.moving);
  await page.keyboard.up("s");
  await page.waitForFunction(()=>!window.auraTest.lobby().player.moving);
  assert.ok(await page.evaluate(()=>{
    const h=window.auraTest, p=h.lobby().player.view, attr=h.mesh().geometry.attributes.origin;
    return Math.abs(attr.getX(0)-p.x)<.01 && Math.abs(attr.getZ(0)-p.y)<.01;
  }));
  await capture("fountain");
  await page.evaluate(()=>{window.auraTest.settings.fxQuality="off";});
  await waitCount(0);
  assert.equal(await page.evaluate(()=>window.auraTest.mesh().visible),false);
  await page.evaluate(()=>{window.auraTest.settings.fxQuality="low";});
  await waitCount(1);
  await page.evaluate(()=>{window.auraTest.settings.fxQuality="high";return window.auraTest.south();});
  await page.locator("#south-gate-town").waitFor();
  await waitCount(1);
  await page.locator("#loading").waitFor({state:"hidden"});
  const look = await page.evaluate(()=>window.auraTest.lobby().look);
  const jobs = new Set(["swordsman"]);
  const peer = validateLook(look,jobs);
  assert.equal(peer.aura99,true);
  assert.equal(validateLook({...look,aura99:"true"},jobs).aura99,undefined);
  await page.evaluate(look=>{
    const lobby=window.auraTest.lobby();
    lobby.addOther({id:"visitor",name:"月光",look,x:lobby.player.x+96,y:lobby.player.y,f:0});
  },peer);
  await waitCount(2);
  await page.evaluate(()=>{delete window.auraTest.lobby().others.get("visitor").look.aura99;});
  await waitCount(1);
  await page.evaluate(()=>{
    const lobby=window.auraTest.lobby();
    lobby.others.get("visitor").destroy();
    lobby.others.delete("visitor");
    const camera=window.auraTest.camera;
    camera.zoom=camera.targetZoom=.5;
    lobby.player.facingX=0;
    lobby.player.facingY=1;
  });
  await page.waitForFunction(()=>window.auraTest.lobby().player.sprite.dir===0);
  await capture("south-gate");
  await page.keyboard.press("Insert");
  await page.waitForFunction(()=>window.auraTest.lobby().player.sprite.actionName==="sit");
  await waitCount(1);
  await capture("south-gate-sitting");
  await page.keyboard.press("Insert");
  await page.waitForFunction(()=>!window.auraTest.lobby().player.sitting);
  // The first expedition reuses South Gate terrain. The map alone must never enable the aura.
  assert.deepEqual(await page.evaluate(()=>window.auraTest.run()),[99,"prt_fild08"]);
  assert.equal(await page.evaluate(()=>window.auraTest.mesh()),undefined);
  assert.deepEqual(errors,[]);
  console.log("Base 98/99, fountain movement, quality settings, South Gate visitors, sitting and expedition isolation passed.");
} finally {
  await browser?.close();
  server.kill();
}
