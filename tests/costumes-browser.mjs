// Wear, save and remove a costume at the costume designer, fight with it on, and play without the MOD.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = new URL("../", import.meta.url);
const results = fileURLToPath(new URL("test-results/costumes/", repo));
await mkdir(results, { recursive: true });
const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", repo), "utf8");
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: repo });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Server startup timeout")), 10000);
    let output = "";
    server.stdout.on("data", data => {
      const match = (output += data).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true, args: ["--enable-unsafe-swiftshader"] });
  const hook = `
    window.costumeTest = {
      make(id, slot, job, gender) {
        io({...OI(job), id, name:"測試"+slot, slot, job, look:{gender,hair:1,hairColor:0,cloth:0},
          record:II(), createdAt:Date.now(), level:1, jobLevel:1});
        window.dispatchEvent(new Event("ro-local-save-imported"));
      },
      look:id=>st(id).look, character:id=>st(id), save:c=>io(c), plaza:()=>ce, world:()=>W, sent:id=>Yf(st(id)),
      stylist:()=>ce.npcs.find(n=>n.id==="stylist").onTalk(),
      // Her window without the walk; costumes-online-browser.mjs finds her at the south gate.
      designer:id=>b9(id,()=>void tc(id),"costume-designer","時裝設計師"),
      town:id=>os(id),
      async fight(id) { Gt.hide(); Ws(); await Zi(st(id),undefined,{...An},"prontera"); await W.world3d.whenReady(); W.god=true; },
      roles(sprite) { return [...sprite.sprites].filter(([,s])=>s.visible).map(([role])=>role); },
    };`;
  async function open(options) {
    const context = await browser.newContext({ serviceWorkers: "block", locale: "zh-TW", ...options });
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(20000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (/\[costumes?\]|costumes composeLook|\[frame\]|custom shot/.test(message.text())) errors.push(message.text()); });
    const costumeFiles = [];
    page.on("request", request => { if (request.url().includes("/extensions/costumes/art/")) costumeFiles.push(new URL(request.url()).pathname.split("/").pop()); });
    await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
    await page.route("**/cloud-save-config.json", route => route.fulfill({ json: {} }));
    await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
    const title = async (query = "") => {
      await page.goto(url + query, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.costumeTest && !document.querySelector("#sp-play").disabled, null, { timeout: 90000 });
      await page.locator("#sp-play").click();
      await page.locator("#charselect:not(.hidden)").waitFor();
    };
    const town = async () => {
      await page.waitForFunction(() => window.costumeTest.plaza()?.player && document.querySelector("#loading").classList.contains("hidden"), null, { timeout: 60000 });
      if (await page.locator("#npc-dialog").isVisible()) await page.keyboard.press("Escape");
    };
    return { page, errors, costumeFiles, title, town, shot: name => page.screenshot({ path: `${results}${name}.png` }) };
  }

  async function desktop() {
    const { page, errors, costumeFiles, title, town, shot } = await open({ viewport: { width: 1280, height: 850 } });
    await title();
    await page.evaluate(() => costumeTest.make("mint-f", 0, "archer", "f"));
    await page.locator("#btn-play").click();
    await town();
    assert.deepEqual(costumeFiles, [], "nothing is downloaded before a costume is shown");

    // The stylist gives no hint of the costumes.
    await page.evaluate(() => costumeTest.stylist());
    await page.waitForTimeout(400);
    assert.ok(await page.locator("#st-hair").isVisible());
    assert.ok(!/時裝/.test(await page.locator("#stylist").innerText()));
    assert.equal(await page.locator("#stylist .ro-title").innerText(), "造型師");
    await shot("stylist");
    await page.locator("#st-close").click();
    assert.ok(!await page.evaluate(() => costumeTest.plaza().npcs.some(npc => npc.id === "costume-designer")), "she is only at the south gate");
    await page.evaluate(() => costumeTest.designer("mint-f"));
    await page.locator(".costume-list").waitFor();
    assert.equal(await page.locator("#stylist .ro-title").innerText(), "時裝設計師");
    assert.ok(!await page.locator("#st-hair").isVisible());
    assert.ok(await page.locator("#st-ok").isDisabled());
    await page.locator('.costume-option[data-costume="mint"]').click();
    assert.ok(await page.locator("#st-ok").isEnabled());
    assert.equal(await page.evaluate(() => costumeTest.look("mint-f").costume), undefined, "a preview is not saved");
    await page.waitForTimeout(700);
    await shot("costume-tab");
    // Undo, then wear it for real.
    await page.locator("#st-reset").click();
    assert.equal(await page.locator(".costume-option.active").getAttribute("data-costume"), "");
    await page.locator('.costume-option[data-costume="mint"]').click();
    await page.locator("#st-ok").click();
    assert.ok(await page.locator("#st-ok").isDisabled());
    assert.deepEqual(await page.evaluate(() => costumeTest.look("mint-f")), { gender: "f", hair: 1, hairColor: 0, cloth: 0, costume: "mint" });
    await page.locator("#st-close").click();
    await page.evaluate(() => costumeTest.stylist());
    await page.waitForFunction(() => /目前穿著時裝/.test(document.querySelector("#st-note").innerText));
    assert.ok(await page.locator("#st-hair").isVisible());
    assert.equal(await page.locator("#stylist .ro-title").innerText(), "造型師");
    await page.locator("#st-close").click();
    await page.waitForFunction(() => costumeTest.plaza().player.sprite.sheets.custom?.id === "mint");
    assert.equal((await page.evaluate(() => costumeTest.sent("mint-f"))).costume, "mint", "other players are told about the costume");
    await page.waitForTimeout(500);
    await shot("plaza");

    // The save survives a reload and the character list shows it.
    await title();
    await page.waitForTimeout(1500);
    await shot("character-list");
    assert.ok(costumeFiles.includes("body.webp"));

    await page.locator("#btn-play").click();
    await town();
    await page.evaluate(() => costumeTest.fight("mint-f"));
    const player = "costumeTest.world().player.sprite";
    assert.equal(await page.evaluate(`${player}.sheets.custom.id`), "mint");
    await page.waitForFunction(`costumeTest.roles(${player}).includes("customTop")`);
    const roles = await page.evaluate(`costumeTest.roles(${player})`);
    assert.ok(["customBack", "body", "customFront"].every(role => roles.includes(role)));
    assert.ok(roles.every(role => role === "body" || role.startsWith("custom")), roles.join());
    await shot("battle-attack");
    await page.keyboard.down("d");
    await page.waitForFunction(`${player}.actionName === "walk"`);
    assert.equal(await page.evaluate(`${player}.speed`), 1);
    await page.waitForTimeout(400);
    await shot("battle-walk");
    await page.keyboard.up("d");
    await page.evaluate(`costumeTest.world().player.die()`);
    assert.ok(!(await page.evaluate(`costumeTest.roles(${player})`)).includes("customBack"));

    // Without effects, then back to the normal look with the same hair and colors.
    await title();
    await page.locator("#btn-play").click();
    await town();
    await page.evaluate(() => costumeTest.designer("mint-f"));
    await page.locator(".costume-effects input").uncheck();
    await page.locator("#st-ok").click();
    await page.locator("#st-close").click();
    await page.waitForFunction(() => costumeTest.plaza().player.sprite.sheets.custom?.pose("idle", 0, 0, 0).layers.length === 2);
    await page.evaluate(() => costumeTest.designer("mint-f"));
    await page.locator('.costume-option[data-costume=""]').click();
    await page.locator("#st-ok").click();
    await page.locator("#st-close").click();
    await page.waitForFunction(() => !costumeTest.plaza().player.sprite.sheets.custom);
    assert.deepEqual(await page.evaluate(() => costumeTest.look("mint-f")), { gender: "f", hair: 1, hairColor: 0, cloth: 0 });

    // Without the MOD the choice stays in the save, the designer is gone and the normal look is drawn.
    await page.evaluate(() => { const c = costumeTest.character("mint-f"); c.look.costume = "mint"; costumeTest.save(c); });
    await page.waitForTimeout(1500); // Saves are written in the background.
    await title("?nomod=costumes");
    await page.locator("#btn-play").click();
    await town();
    assert.ok(await page.evaluate(() => { const s = costumeTest.plaza().player.sprite.sheets; return !s.custom && !!s.head; }));
    await page.evaluate(() => costumeTest.stylist());
    await page.locator("#st-hair").waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.locator(".costume-list").count(), 0);
    await page.locator("#st-hair-next").click();
    await page.locator("#st-ok").click();
    assert.equal(await page.evaluate(() => costumeTest.look("mint-f").costume), "mint", "a new haircut keeps the costume");
    assert.deepEqual(errors, []);
  }

  // A phone, a male character, and art that cannot be downloaded.
  async function phone() {
    const { page, errors, title, town, shot } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    await title();
    await page.evaluate(() => costumeTest.make("phone", 0, "swordsman", "m"));
    await page.locator("#btn-play").click();
    await town();
    await page.evaluate(() => costumeTest.designer("phone"));
    assert.ok(await page.locator('.costume-option[data-costume="mint"]').isDisabled());
    await page.locator("#st-close").click();
    await title();
    await page.evaluate(() => costumeTest.make("phone", 0, "acolyte", "f"));
    await page.locator("#btn-play").click();
    await town();
    await page.evaluate(() => costumeTest.designer("phone"));
    await page.locator('.costume-option[data-costume="mint"]').click();
    await page.waitForTimeout(700);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 0, "no sideways scrolling");
    await shot("phone-costume-tab");
    await page.locator("#st-ok").click();
    assert.deepEqual(errors, []);
    await page.waitForTimeout(1500); // Saves are written in the background.
    await page.route("**/extensions/costumes/art/**", route => route.abort());
    await title();
    await page.locator("#btn-play").click();
    await town();
    assert.ok(await page.evaluate(() => { const s = costumeTest.plaza().player.sprite.sheets; return !s.custom && !!s.head; }), "falls back to the normal look");
    assert.equal(await page.evaluate(() => costumeTest.look("phone").costume), "mint", "a failed download keeps the choice");
    assert.ok(errors.length && errors.every(text => text.includes("composeLook")));
  }
  // A costume with its own arrows: every bow skill, the hits, and a fight with the effects off.
  async function arrows() {
    const { page, errors, title, town, shot } = await open({ viewport: { width: 1280, height: 850 } });
    await title();
    await page.evaluate(() => { costumeTest.make("gothic-f", 0, "archer", "f"); const c = costumeTest.character("gothic-f"); c.look.costume = "gothic"; costumeTest.save(c); });
    await page.locator("#btn-play").click();
    await town();
    await page.waitForTimeout(500);
    await shot("gothic-plaza");
    await page.evaluate(() => costumeTest.fight("gothic-f"));
    await page.evaluate(() => {
      const world = costumeTest.world(), { battle } = world.player.sprite.sheets.custom, seen = window.arrowSeen = { shot: {}, projectile: 0, release: 0, hit: 0, sources: {} };
      for (const name of ["projectile", "release", "hit"]) {
        const run = battle[name];
        battle[name] = (...args) => { seen[name]++; if (name === "hit") seen.sources[args[3].src] = (seen.sources[args[3].src] ?? 0) + 1; return run(...args); };
      }
      const run = battle.shot;
      battle.shot = (game, fx, shot) => {
        run(game, fx, shot);
        const kind = fx.constructor.name, row = seen.shot[kind] ??= { count: 0, drawn: 0 };
        row.count++;
        if (shot.parts.every(part => !part.visible) && fx.view.children.length === shot.arrows.length) row.drawn++;
      };
      const view = battle.arrowView;
      battle.arrowView = (...args) => {
        const own = view(...args), row = seen.shot.view ??= { count: 0, drawn: 0 };
        row.count++;
        if (own) row.drawn++;
        return own;
      };
    });
    // Nobody dies, or a level up would open the cards and pause the fight. Retreat needs an enemy within 260.
    await page.evaluate(() => { window.arrowTarget = () => {
      const world = costumeTest.world(), { x, y } = world.player, enemies = world.nearestEnemies(99, 5000);
      for (const enemy of enemies) enemy.hp = 1e9;
      if (enemies[0] && Math.hypot(enemies[0].x - x, enemies[0].y - y) > 200) Object.assign(enemies[0], { x: x + 150, y });
    }; });
    await page.waitForFunction(() => { arrowTarget(); return arrowSeen.projectile > 1 && arrowSeen.hit > 1; }, null, { timeout: 40000 });
    await shot("gothic-bow");
    // One skill at a time, so its shots cannot be mistaken for another's.
    const skills = { double_strafe: "view", fire_arrow: "R1", arcane_shot: "R1", arrow_shower: "view", retreat: "pT", arrow_rain: "L1" };
    for (const [skill, kind] of Object.entries(skills)) {
      await page.evaluate(id => {
        const world = costumeTest.world();
        world.weapons = world.weapons.filter(weapon => weapon.id === world.basicAttack);
        world.addWeapon(id);
        arrowSeen.shot = {};
      }, skill);
      await page.waitForFunction(name => { arrowTarget(); return arrowSeen.shot[name]?.drawn; }, kind).catch(() => { throw Error(`${skill} was never drawn`); });
      const { count, drawn } = await page.evaluate(name => arrowSeen.shot[name], kind);
      assert.equal(drawn, count, skill);
      await page.waitForTimeout(90);
      await shot(`gothic-${skill}`);
      // An error in a shot used to stop the whole fight.
      // The clock ran on while everybody stood still, so count the player's own updates.
      await page.evaluate(() => {
        const { player } = costumeTest.world(), update = player.update;
        window.playerUpdates = 0;
        player.update = function (...args) { window.playerUpdates++; return update.apply(this, args); };
      });
      await page.waitForFunction(() => window.playerUpdates > 20, null, { timeout: 5000 }).catch(() => { throw Error(`the fight stopped after ${skill}`); });
      await page.evaluate(() => { delete costumeTest.world().player.update; });
    }
    assert.ok(await page.evaluate(() => arrowSeen.release > 0));

    // Without effects the engine draws its own arrows again.
    await page.evaluate(() => { const c = costumeTest.character("gothic-f"); c.look.costumeFx = false; costumeTest.save(c); });
    await page.waitForTimeout(1500);
    await title();
    await page.locator("#btn-play").click();
    await town();
    await page.evaluate(() => costumeTest.fight("gothic-f"));
    assert.deepEqual(await page.evaluate(() => { const { custom } = costumeTest.world().player.sprite.sheets; return [custom.id, custom.battle]; }), ["gothic", null]);
    await page.waitForFunction(() => costumeTest.world().projectiles.some(shot => shot.model));
    assert.deepEqual(errors, []);
  }
  const outcomes = await Promise.allSettled([desktop(), phone(), arrows()]);
  for (const { reason } of outcomes) if (reason) console.error(reason);
  assert.ok(outcomes.every(({ status }) => status === "fulfilled"));
  console.log("Costumes: designer, stylist, save, plaza, battle, arrows, phone and fallback passed.");
} finally {
  await browser?.close();
  server.kill();
}
