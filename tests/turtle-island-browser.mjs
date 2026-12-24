import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// TURTLE_PREVIEW=1 also rewrites assets/stages/tur_dun01.jpg from the native map.
const root = new URL("../", import.meta.url);
const output = fileURLToPath(new URL("test-results/turtle-island/", root));
const preview = fileURLToPath(new URL("ro-survivors-frontend-2026-12-02/assets/stages/tur_dun01.jpg", root));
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
  const music = new Set();
  page.on("request", r => { if (r.url().includes("/assets/bgm/")) music.add(r.url().split("/").at(-1).split("?")[0]); });
  page.on("response", r => { if (r.status() >= 400 && r.url().includes("/assets/")) errors.push(r.url()); });
  const source = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", root), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({
    contentType: "text/javascript", body: source
      .replace("o&&ge()<u&&", "o&&(window.turtle.cardRoll??ge())<u&&")
 + `
      window.turtle = {
        SHELL_SPIN, shellSpinPath, jt, sK, Ca, An, Zt, wn, Wl, vb, Lh, ig, yg, jr, we, S1, close: ve,
        We, Ff, EG, st, io, II, OI, YG, PARTY_STAGES, qi, Ae, d, cl, Ec, hide: () => Gt.hide(), world: () => W,
        async enter(save) {
          await Zi(st("tomb"), save, { ...An, bank: 1, bossUp: 1 }, TURTLE_ID);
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
  await page.waitForFunction(() => window.turtle && !document.querySelector("#sp-play")?.disabled, null, { timeout: 90000 });
  const menu = await page.evaluate(() => {
    const t = window.turtle;
    t.hide();
    const hero = { ...t.OI("knight"), id: "tomb", name: "烏龜島測試", slot: 0, job: "knight", level: 80, jobLevel: 80,
      promotion: "knight", advancedJob: "lord_knight", glastRescued: true, look: { gender: "m", hair: 1, hairColor: 0, cloth: 0 },
      record: t.II(), createdAt: Date.now(), stagesCleared: ["biolab_story"], mvpsDefeated: ["dark_illusion", "zealotus"] };
    t.io(hero);
    const index = t.We.findIndex(s => s.id === "tur_dun01"), stage = t.We[index];
    const gates = [["zealotus", 999], ["pharaoh", 689], ["pharaoh", 690], ["anubis", 690]]
      .map(([boss, gs]) => t.Ff({ ...hero, mvpsDefeated: [boss] }, gs).includes(index));
    for (const id of [...stage.monsters, ...stage.minis.map(m => m.id), stage.mvp.id]) {
      if (!t.qi[id]?.length || t.qi[id].some(drop => !t.Ae[drop.id])) throw Error("Missing gear for " + id);
    }
    hero.mvpsDefeated.push("pharaoh");
    t.io(hero);
    t.EG(t.st("tomb"), () => {});
    document.querySelector("#stg-pages button:last-child").click();
    const card = document.querySelector('#stg-list [data-i="' + index + '"]');
    card.click();
    return { gates, previous: t.We[card.previousElementSibling.dataset.i].id, name: stage.name,
      party: t.PARTY_STAGES.includes(stage.id), detail: document.querySelector("#stg-detail").textContent };
  });
  // Only the Pharaoh opens the island; its miniboss does not.
  assert.deepEqual(menu.gates, [false, false, true, false]);
  assert.equal(menu.previous, "in_sphinx5");
  assert.equal(menu.name, "烏龜島");
  assert.equal(menu.party, true);
  for (const text of ["T4 · Lv 84–90", "從碼頭到洞窟入口", "法老王", "690", "烏龜將軍", "水靈龜", "風靈龜", "三角形"]) {
    assert.ok(menu.detail.includes(text), text + " in " + menu.detail);
  }
  await page.waitForFunction(() => document.querySelectorAll("#stg-detail .stg-boss-face img").length === 3);
  await page.locator("#stg-list .sel").scrollIntoViewIfNeeded();
  await page.screenshot({ path: output + "picker.png", animations: "disabled" });
  await page.locator("#stg-close").click();

  const start = await page.evaluate(async () => {
    const w = await window.turtle.enter();
    return [w.map.name, w.itemTier(), w.itemLevel(), w.charExp.jobCap, w.spawnable(w.player.x, w.player.y)];
  });
  assert.deepEqual(start, ["tur_dun01", 4, 90, 100, true]);
  await page.waitForFunction(() => window.turtle.world().time > .4);
  assert.ok(music.has("tur_dun01.mp3"), "the island plays its own theme: " + [...music]);
  assert.equal(await page.locator("#minimap-name").textContent(), menu.name);
  await page.screenshot({ path: output + "start.png" });

  if (process.env.TURTLE_PREVIEW) {
    // The lighthouse on the west fin, without the HUD, the hero, monsters or effects.
    await page.evaluate(() => {
      const w = window.turtle.world();
      w.state = "paused";
      for (const mob of w.enemies) mob.view.visible = false;
      w.player.view.visible = false;
      document.body.classList.add("turtle-preview");
      const style = document.createElement("style");
      style.textContent = "body.turtle-preview * { visibility: hidden !important; }" +
        "body.turtle-preview #stage, body.turtle-preview #stage canvas { visibility: visible !important; }";
      document.head.append(style);
      [w.player.x, w.player.y] = [97 * 32 + 16, 115 * 32 + 16];
      w.player.view.position.set(w.player.x, w.player.y);
      w.renderWorld();
    });
    await page.waitForTimeout(800);
    await page.screenshot({ path: preview, type: "jpeg", quality: 88, clip: { x: 0, y: 110, width: 1280, height: 500 } });
    await page.evaluate(() => {
      window.turtle.world().player.view.visible = true;
      document.body.classList.remove("turtle-preview");
    });
  }

  // The hero stays in sight on the beaches, in the woods and on the roots that cross the lakes.
  await page.evaluate(() => {
    const w = window.turtle.world();
    w.state = "paused";
    w.spawn = () => {};
  });
  for (const [name, cell] of [["pier", [160, 262]], ["cave", [150, 58]], ["lighthouse", [92, 112]], ["north-lake", [176, 124]],
    ["west-lake", [122, 184]], ["centre", [150, 146]], ["east-woods", [176, 184]], ["south-east", [212, 230]]]) {
    await page.evaluate(([x, y]) => {
      const w = window.turtle.world();
      for (const mob of [...w.enemies]) w.forceKill(mob);
      [w.player.x, w.player.y] = [x * 32 + 16, y * 32 + 16];
      if (!w.spawnable(w.player.x, w.player.y)) throw Error("Wall at " + [x, y]);
      const mob = w.spawnEnemy("turtle_general", 1, false, { x: w.player.x + 64, y: w.player.y });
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
    const t = window.turtle;
    t.cl();
    const w = await t.enter(), seen = new Set(), bosses = [];
    function advance(until) {
      while (w.time < until) {
        if (w.state !== "playing") throw Error("Battle stopped at " + w.time + " " + w.state);
        w.tick(.05);
        if (Math.floor(w.time * 20) % 50 === 0) for (const mob of w.enemies) {
          if (mob.dead || mob.removed) continue;
          if (!w.spawnable(mob.x, mob.y)) throw Error(mob.def.id + " left the island");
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
      // Every boss appears near the hero and reaches the beach.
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
  assert.deepEqual(run.monsters, ["heater", "island_dragon_tail", "island_rabbit", "permeter", "pest", "solider"]);
  assert.deepEqual(run.bosses, ["freezer", "assulter", "turtle_general"]);
  assert.ok(Math.abs(run.deadline - 720) < .1);

  const skills = await page.evaluate(() => {
    const t = window.turtle, w = t.world(), boss = w.bosses[0], player = w.player;
    const names = w.bossBrains.get(boss).skills.map(skill => t.d(skill.name));
    const table = [...w.bossBrains.get(boss).skills, ...t.Ec.freezer, ...t.Ec.assulter, ...t.S1.freezer, ...t.S1.assulter];
    // Leave only the Turtle General and the hero, and cast by hand.
    w.bossBrains.delete(boss);
    boss.speedMult = 0;
    const summoned = [], spawnEnemy = w.spawnEnemy;
    w.spawnEnemy = id => { summoned.push(id); return null; };
    w.spawn = () => {};
    for (const mob of [...w.enemies]) if (mob !== boss) w.forceKill(mob);
    for (const weapon of w.weapons) weapon.timer = 99999;
    const hits = [], hurt = w.hurtPlayer, post = { x: 212 * 32 + 16, y: 230 * 32 + 16 };
    // Casting every skill takes longer than the MVP deadline allows.
    w.mvpUntil += 1e4;
    w.hurtPlayer = (amount, enemy, share, magic) => { if (enemy === boss) hits.push([+(amount / boss.damage).toFixed(2), !!share, !!magic]); };
    // `spot` places the hero; the skill always aims at `target`.
    function cast(name, { target = [0, -150], spot = target, from = post, roll = Math.random, stop } = {}) {
      for (let i = 0; i < 60; i++) w.tick(.05);
      hits.length = summoned.length = 0;
      boss.x = from.x; boss.y = from.y;
      const at = ([x, y]) => ({ x: from.x + x, y: from.y + y }), aimed = at(target), hero = at(spot), track = [];
      const skill = table.find(skill => t.d(skill.name) === name);
      const seconds = skill.run(w, boss, { aim: () => aimed, rnd: roll });
      for (let time = 0; time < (stop ?? seconds + .8); time += .05) {
        [player.x, player.y] = [hero.x, hero.y];
        w.tick(.05);
        track.push(w.spawnable(boss.x, boss.y));
      }
      w.renderWorld();
      cast.inside = track.every(Boolean);
      cast.moved = Math.round(Math.hypot(boss.x - from.x, boss.y - from.y));
      return hits.map(hit => [...hit]);
    }
    t.cast = cast;
    // The triangle for a hero to the north, turning right: its centre is safe.
    const path = t.shellSpinPath({ x: 0, y: 0 }, -Math.PI / 2, 1, (_x, _y, _a, reach) => reach);
    const mean = key => path.reduce((sum, part) => sum + part[key], 0) / path.length;
    const middle = part => [part.x + Math.cos(part.ang) * part.len / 2, part.y + Math.sin(part.ang) * part.len / 2];
    const right = () => .9, spin = "龜甲迴旋", result = { names };
    result.legs = path.map(part => cast(spin, { spot: middle(part), roll: right }));
    result.closed = [cast.inside, cast.moved];
    result.centre = cast(spin, { spot: [mean("x"), mean("y")], roll: right });
    // On the pier, by the cave and on the roots over the lakes there is little room: the shell must never leave the floor.
    result.walls = [[160, 262], [150, 58], [176, 124], [122, 184], [92, 112]].map(([x, y]) => {
      const from = { x: x * 32 + 16, y: y * 32 + 16 };
      return [[0, -150], [150, 0], [-150, 0], [0, 150]].every(target => { cast(spin, { from, target, roll: right }); return cast.inside; });
    });
    // Statuses are read right after each cast, then cleared.
    const act = (name, options = {}) => {
      w.buffs.clear();
      const list = cast(name, options);
      return [list.map(([power, , magic]) => [power, magic]), act.slow, act.weak];
    };
    const addBuff = w.addBuff;
    w.addBuff = function (key, value, seconds, ...rest) {
      if (key === "slow") act.slow = [value, seconds];
      if (key === "weaponBreak") act.weak = [value, seconds];
      return addBuff.call(this, key, value, seconds, ...rest);
    };
    const probe = (name, options) => { act.slow = act.weak = 0; const [list, , ] = act(name, options); return [list, act.slow, act.weak]; };
    const far = { spot: [0, 330] }, side = { spot: [150, 0] };
    Object.assign(result, {
      coldBolt: probe("冰箭術"), coldBoltAway: probe("冰箭術", { spot: [140, -150] }),
      diver: probe("冰凍術"), diverSide: probe("冰凍術", side),
      triple: probe("三重冰凍術"), tripleFan: probe("三重冰凍術", { spot: [Math.sin(.5) * 200, -Math.cos(.5) * 200] }),
      water: probe("水屬性攻擊"), waterBehind: probe("水屬性攻擊", { spot: [0, 150] }),
      sonic: probe("音速投擲"), sonicSide: probe("音速投擲", side), wind: probe("風屬性攻擊"),
      ball: probe("水球術"), ballSide: probe("水球術", side),
      stomp: probe("大地暈眩擊"), stompFar: probe("大地暈眩擊", far),
      weapon: probe("破壞武器"), weaponSide: probe("破壞武器", side),
    });
    result.snap = probe("弓身彈影", { target: [0, -420], roll: () => .5 });
    result.snapAt = [cast.inside, Math.round(Math.hypot(boss.x - player.x, boss.y - player.y))];
    w.buffs.clear();
    const power = w.damageMultiplier();
    addBuff.call(w, "weaponBreak", .3, 6);
    result.weakened = +(w.damageMultiplier() / power).toFixed(3);
    w.buffs.clear();
    w.addBuff = addBuff;
    cast("龜甲衛隊");
    result.guards = [...summoned];
    // From open ground it leaps back; with the cave wall behind it, it slants off but still stays inside.
    result.slides = [[212, 230], [152, 60], [92, 112]].map(([x, y]) => {
      cast("後退迴避", { from: { x: x * 32 + 16, y: y * 32 + 16 }, target: [0, 100] });
      return [cast.inside, cast.moved >= 100, summoned.join()];
    });
    t.restore = () => { w.hurtPlayer = hurt; w.spawnEnemy = spawnEnemy; };
    return result;
  });
  assert.deepEqual(skills.names, ["龜甲迴旋", "水球術", "音速投擲", "大地暈眩擊", "龜甲衛隊", "破壞武器"]);
  for (const leg of skills.legs) assert.deepEqual(leg, [[7, false, false]], "each charge hits once, physically");
  assert.equal(skills.closed[0], true);
  assert.ok(skills.closed[1] < 40, "the triangle ends where it began: " + skills.closed[1]);
  assert.deepEqual(skills.centre, [], "the inside of the triangle is safe");
  assert.deepEqual(skills.walls, Array(5).fill(true), "the shell stays on the floor");
  const hold = [.85, 1.2];
  for (const [name, expected] of Object.entries({
    coldBolt: [Array(3).fill([1.4, true]), 0, 0], coldBoltAway: [[], 0, 0],
    diver: [[[1.5, true]], hold, 0], diverSide: [[], 0, 0],
    triple: [[[1.6, true]], hold, 0], tripleFan: [[[1.6, true]], hold, 0],
    water: [[[1.8, false]], 0, 0], waterBehind: [[], 0, 0],
    // The Assulter's and the General's Sonic Blow share a name: `find` returns the General's.
    sonic: [[[10, false]], 0, 0], sonicSide: [[], 0, 0], wind: [[[1.7, false]], 0, 0],
    ball: [Array(5).fill([5, true]), 0, 0], ballSide: [[], 0, 0],
    stomp: [[[2, false]], [.85, 1], 0], stompFar: [[], 0, 0],
    weapon: [[[1.9, false]], 0, [.3, 6]], weaponSide: [[], 0, 0],
    snap: [[[10, false]], 0, 0],
  })) assert.deepEqual(skills[name], expected, name);
  assert.equal(skills.snapAt[0], true);
  assert.ok(skills.snapAt[1] < 130, "Snap lands beside the hero: " + skills.snapAt[1]);
  assert.equal(skills.weakened, .7, "Weapon Break cuts the damage dealt by 30%");
  assert.deepEqual(skills.guards, ["solider", "solider", "permeter", "permeter", "heater"]);
  for (const slide of skills.slides) assert.deepEqual(slide, [true, true, "permeter,permeter,permeter"]);
  // Water Ball: every sphere rises beside the General, reaches the hero as the damage lands, and leaves nothing behind.
  const water = await page.evaluate(() => {
    const t = window.turtle, w = t.world(), boss = w.bosses[0], names = new Set(), addFx = w.addFx, near = [];
    const isBall = fx => fx.view?.children?.[0]?.sheet?.id === "fx_waterball";
    const before = w.hurtPlayer, spheres = [];
    w.addFx = function (fx, ...rest) {
      for (const child of fx.view?.children ?? []) if (child.sheet) names.add(child.sheet.id);
      // A new effect is drawn before its first update: never at the sheet's full size.
      if (isBall(fx) && !(fx.view.children[0].scale.x < 1)) throw Error("Full-size flash: " + fx.view.children[0].scale.x);
      if (isBall(fx) && fx.lift === 0) spheres.push(fx);
      return addFx.call(this, fx, ...rest);
    };
    w.hurtPlayer = function (...args) {
      if (args[1] === boss) near.push(Math.min(...spheres.map(({ anchor }) => Math.hypot(anchor.x - w.player.x, anchor.y - w.player.y))));
      return before.apply(this, args);
    };
    w.state = "playing";
    // At the real frame rate: a sphere crosses 85 px in one of the coarse steps used above.
    const { x, y } = w.player, skill = t.Ec.turtle_general.find(skill => t.d(skill.name) === "水球術");
    skill.run(w, boss, { aim: () => ({ x, y }), rnd: Math.random });
    for (let i = 0; i < 240; i++) { [w.player.x, w.player.y] = [x, y]; w.tick(1 / 60); }
    w.addFx = addFx;
    w.hurtPlayer = before;
    return { spheres: spheres.length, near, left: w.fx.filter(isBall).length, hydra: names.has("fx_hydra_atk") };
  });
  assert.equal(water.spheres, 5);
  assert.equal(water.near.length, 5);
  assert.ok(water.near.every(distance => distance < 30), "the sphere meets the hero as it hits: " + water.near);
  assert.deepEqual([water.left, water.hydra], [0, false]);
  for (const [file, name, stop] of [["spin-warning", "龜甲迴旋", 1.2], ["spin", "龜甲迴旋", 1.95], ["bolt", "冰箭術", 1.4], ["diver", "冰凍術", 1.3], ["ball", "水球術", 1.6], ["sonic", "音速投擲", 1.1], ["weapon", "破壞武器", 1.25]]) {
    await page.evaluate(([name, stop]) => {
      const t = window.turtle;
      t.world().state = "playing";
      t.cast(name, { stop, roll: () => .9 });
      t.world().state = "paused";
    }, [name, stop]);
    await page.screenshot({ path: output + file + ".png" });
    await page.evaluate(() => {
      const w = window.turtle.world();
      w.state = "playing";
      for (let i = 0; i < 80; i++) w.tick(.05);
    });
  }

  const victory = await page.evaluate(() => {
    const t = window.turtle, w = t.world(), boss = w.bosses[0];
    t.restore();
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    if (!boss.tierFury) throw Error("Missing the Turtle General's fury");
    for (let i = 0; i < 14; i++) w.tick(.05);
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    w.tick(.05);
    const result = w.snapshot();
    if (!(result.closeAt > w.time)) throw Error("Missing pickup countdown");
    w.time = result.closeAt;
    w.tick(.05);
    return { mvps: result.mvpsKilled, cleared: t.st("tomb").stagesCleared.includes("tur_dun01") };
  });
  assert.deepEqual(victory, { mvps: ["turtle_general"], cleared: true });

  // Cards: drop rates, art, names, sources, and the stats they change once socketed.
  const mobs = { island_rabbit: 4227, island_dragon_tail: 4178, pest: 4315, permeter: 4311, solider: 4220, heater: 4331 };
  const bosses = { freezer: 4319, assulter: 4246, turtle_general: 4305 };
  const cards = await page.evaluate(async ({ mobs, bosses }) => {
    const t = window.turtle;
    t.cl();
    const game = await t.enter();
    function kill(ids, roll) {
      game.setDifficulty({ ...t.An, easy: 0 });
      t.cardRoll = roll;
      return ids.flatMap(id => {
        const start = game.pickups.length;
        game.forceKill(game.spawnEnemy(id, 1, false, { x: game.player.x + 90, y: game.player.y }));
        return game.pickups.slice(start).filter(p => p.kind === "card").map(p => { p.dead = true; return [id, p.ref]; });
      });
    }
    const found = [...kill(Object.keys(mobs), .00099), ...kill(Object.keys(bosses), .00999)];
    const misses = [...kill(Object.keys(mobs), .001), ...kill(Object.keys(bosses), .01)];
    t.cardRoll = 1;
    const names = {}, scores = {}, texts = {};
    for (const [mob, id] of found) {
      const img = new Image();
      img.src = t.Ca(id);
      await img.decode();
      if (img.naturalWidth !== 300 || img.naturalHeight !== 400) throw Error("Invalid card art " + id);
      if (!t.sK().get(id)?.some(entry => entry.mob === mob)) throw Error("Missing source " + mob);
      if (!((scores[id] = t.Wl(id, "knight")) > 0)) throw Error("Missing card score " + id);
      names[id] = t.jt(id);
      texts[id] = t.wn(t.Zt[id].bonuses).join(" ");
    }
    const hero = t.st("tomb"), changes = {};
    game.state = "paused";
    // The kills above may have levelled the hero, and each run level scales max HP.
    game.level = 1;
    for (const [id, slot, base] of [[4305, "weapon", 1105], [4246, "weapon", 1105], [4220, "armor", 2303], [4315, "armor", 2303],
      [4319, "shoes", 2405], [4331, "accessory", 2605], [4311, "headgear", 2226], [4178, "garment", 2503]]) {
      if (!t.Ae[base]) throw Error("Missing base item " + base);
      const item = { ...t.Lh(base, t.ig(base, 4)), quality: 4, tier: 4, refine: 0, affixes: [] };
      hero.inventory.push(item);
      hero.equipped = { [{ accessory: "acc1", headgear: "head_top" }[slot] ?? slot]: item.uid };
      const stats = () => { game.loadout = t.yg(hero); game.recomputeStats(); return { ...game.stats, ext: { ...game.stats.ext } }; };
      const before = stats();
      hero.cards[id] = 1;
      const error = t.vb(hero, item.uid, 0, id);
      if (error) throw Error("Cannot socket " + id + ": " + error);
      const after = stats();
      changes[id] = Object.fromEntries(["damageMult", "areaMult", "critChance", "armor", "maxHp", "str", "vit", "int", "agi", "speedMult", "dodge", "cooldownMult"]
        .filter(key => Math.abs((after[key] ?? 0) - (before[key] ?? 0)) > 1e-6).map(key => [key, +(after[key] - before[key]).toFixed(3)]));
      const neutral = (after.ext.neutralResist ?? 0) - (before.ext.neutralResist ?? 0);
      if (neutral) changes[id].neutralResist = +neutral.toFixed(3);
      const physical = (after.ext.physicalDamage ?? 0) - (before.ext.physicalDamage ?? 0);
      if (physical) changes[id].physicalDamage = +physical.toFixed(3);
    }
    return { found: Object.fromEntries(found), misses, names, scores, texts, changes };
  }, { mobs, bosses });
  console.log("cards", JSON.stringify([cards.scores, cards.texts, cards.changes]));
  assert.deepEqual(cards.found, { ...mobs, ...bosses });
  assert.deepEqual(cards.misses, []);
  assert.deepEqual(cards.names, { 4227: "彈簧兔卡片", 4178: "刺尾蜻蜓卡片", 4315: "單眼蟲卡片", 4311: "果樹龜卡片", 4220: "岩石龜卡片", 4331: "火焰龜卡片",
    4319: "水靈龜卡片", 4246: "風靈龜卡片", 4305: "烏龜將軍卡片" });
  for (const [id, keys] of Object.entries({ 4305: ["physicalDamage"], 4246: ["critChance", "str"], 4220: ["armor", "vit"],
    4315: ["maxHp", "int"], 4319: ["maxHp"], 4331: ["critChance"], 4311: ["armor"], 4178: ["agi", "speedMult"] })) {
    for (const key of keys) assert.ok(cards.changes[id][key] > 0, id + " " + key);
  }
  assert.equal(cards.changes[4178].agi, 2);
  assert.deepEqual(cards.changes[4305], { physicalDamage: .12 });
  assert.deepEqual(cards.changes[4319], { maxHp: 100 });
  assert.deepEqual(cards.changes[4331], { critChance: .04 });
  assert.deepEqual(cards.changes[4246], { critChance: .06, str: 2 });
  assert.deepEqual(cards.changes[4311], { armor: 2 });
  assert.deepEqual([cards.changes[4220].armor, cards.changes[4220].vit], [3, 1]);
  assert.deepEqual(errors, []);
  console.log("Turtle Island browser checks passed");
} finally {
  await browser?.close();
  server.kill();
}
