import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { verifySphinxCards } from "./sphinx-cards-browser.mjs";

// SPHINX_PREVIEW=1 also rewrites assets/stages/in_sphinx5.jpg from the native map.
const root = new URL("../", import.meta.url);
const output = fileURLToPath(new URL("test-results/sphinx/", root));
const preview = fileURLToPath(new URL("ro-survivors-frontend-2026-12-02/assets/stages/in_sphinx5.jpg", root));
await mkdir(output, { recursive: true });
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(root) });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Game server startup timeout")), 15000);
    server.stdout.on("data", bytes => {
      const match = String(bytes).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({
    ...(existsSync(chrome) ? { executablePath: chrome } : {}), args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ locale: "zh-TW", viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error); });
  page.on("response", r => { if (r.status() >= 400 && r.url().includes("/assets/")) errors.push(r.url()); });
  const source = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", root), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({
    contentType: "text/javascript", body: source
      .replace("o&&ge()<u&&", "o&&(window.sphinx.cardRoll??ge())<u&&")
 + `
      window.sphinx = {
        jt, sK, Ca, An, Zt, wn, Wl, vb, Lh, ig, yg, jr, we, close: ve,
        We, Ff, EG, st, io, II, OI, YG, PARTY_STAGES, qi, Ae, d, cl, Ec, hide: () => Gt.hide(), world: () => W,
        async enter(save) {
          await Zi(st("tomb"), save, { ...An, bank: 1, bossUp: 1 }, SPHINX_ID);
          await W.world3d.whenReady();
          W.god = true;
          W.events.onDrop = () => { W.state = "playing"; };
          W.walk.updateFlow(W.player.x, W.player.y);
          return W;
        },
      };
    `,
  }));
  await page.goto(url);
  await page.waitForFunction(() => window.sphinx && !document.querySelector("#sp-play")?.disabled, null, { timeout: 90000 });
  const menu = await page.evaluate(() => {
    const t = window.sphinx;
    t.hide();
    const hero = { ...t.OI("knight"), id: "tomb", name: "獅身像測試", slot: 0, job: "knight", level: 80, jobLevel: 80,
      promotion: "knight", advancedJob: "lord_knight", glastRescued: true, look: { gender: "m", hair: 1, hairColor: 0, cloth: 0 },
      record: t.II(), createdAt: Date.now(), stagesCleared: ["biolab_story"], mvpsDefeated: ["dark_illusion"] };
    t.io(hero);
    const index = t.We.findIndex(s => s.id === "in_sphinx5"), stage = t.We[index];
    const gates = [["dark_illusion", 999], ["zealotus", 649], ["zealotus", 650], ["injustice_boss", 650]]
      .map(([boss, gs]) => t.Ff({ ...hero, mvpsDefeated: [boss] }, gs).includes(index));
    for (const id of [...stage.monsters, ...stage.minis.map(m => m.id), stage.mvp.id]) {
      if (!t.qi[id]?.length || t.qi[id].some(drop => !t.Ae[drop.id])) throw Error("Missing gear for " + id);
    }
    hero.mvpsDefeated.push("zealotus");
    t.io(hero);
    t.EG(t.st("tomb"), () => {});
    document.querySelector("#stg-pages button:last-child").click();
    const card = document.querySelector('#stg-list [data-i="' + index + '"]');
    card.click();
    return { gates, previous: t.We[card.previousElementSibling.dataset.i].id, name: stage.name,
      party: t.PARTY_STAGES.includes(stage.id), detail: document.querySelector("#stg-detail").textContent };
  });
  // Only the Underprison MVP opens the chamber; its miniboss does not.
  assert.deepEqual(menu.gates, [false, false, true, false]);
  assert.equal(menu.previous, "gl_prison1");
  assert.equal(menu.name, "人面獅身像 地下 5 樓");
  assert.equal(menu.party, true);
  for (const text of ["T4 · Lv 76–84", "法老王寢宮", "艾斯恩魔女", "650", "法老王", "米洛斯", "安畢斯", "第二波"]) {
    assert.ok(menu.detail.includes(text), text + " in " + menu.detail);
  }
  await page.waitForFunction(() => document.querySelectorAll("#stg-detail .stg-boss-face img").length === 3);
  await page.locator("#stg-list .sel").scrollIntoViewIfNeeded();
  await page.screenshot({ path: output + "picker.png", animations: "disabled" });
  await page.locator("#stg-close").click();

  const start = await page.evaluate(async () => {
    const w = await window.sphinx.enter();
    return [w.map.name, w.itemTier(), w.itemLevel(), w.charExp.jobCap, w.spawnable(w.player.x, w.player.y)];
  });
  assert.deepEqual(start, ["in_sphinx5", 4, 84, 100, true]);
  await page.waitForFunction(() => window.sphinx.world().time > .4);
  assert.equal(await page.locator("#minimap-name").textContent(), menu.name);
  await page.screenshot({ path: output + "start.png" });

  if (process.env.SPHINX_PREVIEW) {
    // The throne and its guards, without the HUD, the hero, monsters or effects.
    await page.evaluate(() => {
      const w = window.sphinx.world();
      w.state = "paused";
      for (const mob of w.enemies) mob.view.visible = false;
      w.player.view.visible = false;
      document.body.classList.add("sphinx-preview");
      const style = document.createElement("style");
      style.textContent = "body.sphinx-preview * { visibility: hidden !important; }" +
        "body.sphinx-preview #stage, body.sphinx-preview #stage canvas { visibility: visible !important; }";
      document.head.append(style);
      [w.player.x, w.player.y] = [54 * 32 + 16, 48 * 32 + 16];
      w.renderWorld();
    });
    await page.waitForTimeout(800);
    await page.screenshot({ path: preview, type: "jpeg", quality: 88, clip: { x: 0, y: 110, width: 1280, height: 500 } });
    await page.evaluate(() => {
      window.sphinx.world().player.view.visible = true;
      document.body.classList.remove("sphinx-preview");
    });
  }

  // The hero stays in sight at the throne, in the gallery and in the inner hall.
  await page.evaluate(() => {
    const w = window.sphinx.world();
    window.sphinx.home = [w.player.x, w.player.y];
    w.state = "paused";
    w.spawn = () => {};
  });
  for (const [name, cell] of [["throne", [54, 50]], ["throne-front", [54, 44]], ["west", [22, 54]], ["south", [54, 86]], ["hall", [36, 54]], ["hall-south", [54, 74]]]) {
    await page.evaluate(([x, y]) => {
      const w = window.sphinx.world();
      for (const mob of [...w.enemies]) w.forceKill(mob);
      [w.player.x, w.player.y] = [x * 32 + 16, y * 32 + 16];
      if (!w.spawnable(w.player.x, w.player.y)) throw Error("Wall at " + [x, y]);
      const mob = w.spawnEnemy("pharaoh", 1, false, { x: w.player.x + 64, y: w.player.y });
      mob.speedMult = 0;
      w.state = "playing";
      for (let i = 0; i < 30; i++) w.tick(.02);
      w.renderWorld();
      w.state = "paused";
    }, cell);
    await page.waitForTimeout(400);
    await page.screenshot({ path: output + name + ".png" });
  }
  const run = await page.evaluate(async () => {
    const t = window.sphinx;
    t.cl();
    const w = await t.enter(), seen = new Set(), bosses = [];
    function advance(until) {
      while (w.time < until) {
        if (w.state !== "playing") throw Error("Battle stopped at " + w.time + " " + w.state);
        w.tick(.05);
        if (Math.floor(w.time * 20) % 50 === 0) for (const mob of w.enemies) {
          if (mob.dead || mob.removed) continue;
          if (!w.spawnable(mob.x, mob.y)) throw Error(mob.def.id + " left the chamber");
          if (!mob.def.boss) seen.add(mob.def.id);
        }
      }
    }
    for (const time of [180, 360, 540]) {
      advance(time - .15);
      if (w.bosses.length) throw Error("Early boss");
      advance(time + .2);
      const boss = w.bosses[0];
      if (!boss || !w.spawnable(boss.x, boss.y)) throw Error("Unreachable boss at " + time);
      bosses.push(boss.def.id);
      // Every boss walks around the walls and reaches the hero at the north door.
      let near = Infinity;
      for (const end = time + 45; w.time < end && near > 170;) {
        w.tick(.05);
        near = Math.min(near, Math.hypot(boss.x - w.player.x, boss.y - w.player.y));
      }
      if (near > 170) throw Error(boss.def.id + " stopped at " + near);
      if (time === 540) break;
      w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
      if (!boss.tierFury || boss.hp !== Math.floor(boss.maxHp / 2)) throw Error("Missing T4 fury");
      advance(w.time + 12);
      w.forceKill(boss);
    }
    return { monsters: [...seen].sort(), bosses, deadline: w.mvpUntil };
  });
  assert.deepEqual(run.monsters, ["marduk", "pasana", "requiem", "zerom"]);
  assert.deepEqual(run.bosses, ["minorous", "anubis", "pharaoh"]);
  assert.ok(Math.abs(run.deadline - 720) < .1);

  const skills = await page.evaluate(() => {
    const t = window.sphinx, w = t.world(), boss = w.bosses[0], player = w.player;
    const names = w.bossBrains.get(boss).skills.map(skill => t.d(skill.name));
    const table = [...w.bossBrains.get(boss).skills, ...t.Ec.minorous, ...t.Ec.anubis];
    // Leave only the Pharaoh and the hero, and cast by hand.
    w.bossBrains.delete(boss);
    boss.speedMult = 0;
    const summoned = [], spawnEnemy = w.spawnEnemy;
    w.spawnEnemy = id => { summoned.push(id); return null; };
    w.spawn = () => {};
    for (const mob of [...w.enemies]) if (mob !== boss) w.forceKill(mob);
    for (const weapon of w.weapons) weapon.timer = 99999;
    // On the ramp in front of the throne, with the hero to the north.
    const post = { x: 54 * 32 + 16, y: 48 * 32 + 16 };
    const hits = [], hurt = w.hurtPlayer;
    w.hurtPlayer = (amount, enemy, share, magic) => hits.push([+(amount / boss.damage).toFixed(2), !!share, !!magic]);
    function cast(name, { distance = 150, roll = Math.random, stop, dodge = 0 } = {}) {
      // Let the last circles of the previous skill land first.
      for (let i = 0; i < 60; i++) w.tick(.05);
      hits.length = summoned.length = 0;
      boss.x = post.x; boss.y = post.y;
      const at = (r, turn) => ({ x: post.x + Math.cos(turn - Math.PI / 2) * r, y: post.y + Math.sin(turn - Math.PI / 2) * r });
      const target = at(distance, 0), hero = at(distance, dodge);
      const skill = table.find(skill => t.d(skill.name) === name);
      const seconds = skill.run(w, boss, { aim: () => target, rnd: roll });
      for (let time = 0; time < (stop ?? seconds + .8); time += .05) {
        [player.x, player.y] = [hero.x, hero.y];
        w.tick(.05);
      }
      w.renderWorld();
      return hits.map(hit => [...hit]);
    }
    t.cast = cast;
    const result = { names,
      ray: cast("太陽神光"), second: cast("太陽神光", { dodge: Math.PI / 6 }), between: cast("太陽神光", { dodge: Math.PI / 12, distance: 300 }),
      close: cast("太陽神光", { distance: 10 }), curse: cast("法老王的詛咒", { roll: () => 0 }),
      charge: cast("蠻牛衝撞"), slam: cast("震地重錘"), outside: cast("震地重錘", { distance: 300 }),
      slash: cast("胡狼橫斬"), side: cast("胡狼橫斬", { dodge: 1.5 }), souls: cast("靈魂審判", { roll: () => 0 }),
    };
    cast("獅身像禁衛");
    result.guards = [...summoned];
    t.restore = () => { w.hurtPlayer = hurt; w.spawnEnemy = spawnEnemy; };
    return result;
  });
  assert.deepEqual(skills.names, ["太陽神光", "法老王的詛咒", "獅身像禁衛", "沙漠日蝕"]);
  assert.deepEqual(skills.ray, [[2.3, false, true]], "a hero in the first ray is hit once by magic");
  assert.deepEqual(skills.second, [[2.3, false, true]], "the second volley covers the gap");
  assert.deepEqual(skills.between, [], "between both volleys is safe");
  assert.equal(skills.close.length, 2, "each volley hits once where its rays meet");
  assert.ok(skills.curse.length && skills.souls.length);
  assert.deepEqual([skills.charge, skills.slam, skills.slash], [[[1.9, false, false]], [[2.1, false, false]], [[1.9, false, false]]]);
  assert.deepEqual([skills.outside, skills.side], [[], []]);
  assert.deepEqual(skills.guards, Array(4).fill("pasana"));
  for (const [file, name, stop] of [["rays-warning", "太陽神光", 1.1], ["rays", "太陽神光", 1.5], ["rays-second", "太陽神光", 2.2],
    ["curse", "法老王的詛咒", 1.5], ["eclipse-warning", "沙漠日蝕", 1.2], ["eclipse", "沙漠日蝕", 1.55]]) {
    await page.evaluate(([name, stop]) => {
      const t = window.sphinx;
      t.world().state = "playing";
      t.cast(name, { stop });
      t.world().state = "paused";
    }, [name, stop]);
    await page.screenshot({ path: output + file + ".png" });
    await page.evaluate(() => {
      const w = window.sphinx.world();
      w.state = "playing";
      for (let i = 0; i < 80; i++) w.tick(.05);
    });
  }

  const victory = await page.evaluate(() => {
    const t = window.sphinx, w = t.world(), boss = w.bosses[0];
    t.restore();
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    if (!boss.tierFury) throw Error("Missing the Pharaoh's fury");
    for (let i = 0; i < 14; i++) w.tick(.05);
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    w.tick(.05);
    const result = w.snapshot();
    if (!(result.closeAt > w.time)) throw Error("Missing pickup countdown");
    w.time = result.closeAt;
    w.tick(.05);
    return { mvps: result.mvpsKilled, cleared: t.st("tomb").stagesCleared.includes("in_sphinx5") };
  });
  assert.deepEqual(victory, { mvps: ["pharaoh"], cleared: true });
  await verifySphinxCards(page, output);
  assert.deepEqual(errors, []);
  console.log("Sphinx Dungeon B5 browser checks passed");
} finally {
  await browser?.close();
  server.kill();
}
