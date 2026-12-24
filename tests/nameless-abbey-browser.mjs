import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { verifyAbbeyCards } from "./abbey-cards-browser.mjs";

// ABBEY_PREVIEW=1 also rewrites assets/stages/abbey_03.jpg from the native map.
const root = new URL("../", import.meta.url);
const output = fileURLToPath(new URL("test-results/abbey/", root));
const preview = fileURLToPath(new URL("ro-survivors-frontend-2026-12-02/assets/stages/abbey_03.jpg", root));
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
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error); });
  page.on("response", r => { if (r.status() >= 400 && r.url().includes("/assets/")) errors.push(r.url()); });
  const source = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", root), "utf8");
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({
    contentType: "text/javascript", body: source.replace("o&&ge()<u&&", "o&&(window.abbey.cardRoll??ge())<u&&") + `
      window.abbey = {
        phreeoniNative,
        jt, sK, Ca, An, Zt, wn, Wl, vb, Lh, ig, yg, itemName: kt, extraSkills: S1, close: ve,
        openSpecialDungeons, K1, We, EG, st, io, II, OI, YG, PARTY_STAGES, qi, Ae, d, cl, Ec, hide: () => Gt.hide(), world: () => W,
        ready() {
          W.god = true;
          W.difficulty.bank = 1;
          W.events.onDrop = () => { W.state = "playing"; };
          W.walk.updateFlow(W.player.x, W.player.y);
          return W;
        },
        async enter() {
          await Zi(st("abbey"), undefined, { ...An, raidTank: false }, ABBEY_ID);
          await W.world3d.whenReady();
          return this.ready();
        },
        // Departs like the panel's button, with the level and speed picked there.
        async depart() {
          await new Promise((resolve, reject) => K1(st("abbey"), ABBEY_ID, (...args) => Zi(...args).then(resolve, reject)));
          await W.world3d.whenReady();
          return this.ready();
        },
      };
    `,
  }));
  await page.goto(url);
  await page.waitForFunction(() => window.abbey && !document.querySelector("#sp-play")?.disabled, null, { timeout: 90000 });
  const menu = await page.evaluate(() => {
    const t = window.abbey;
    t.hide();
    t.io({ ...t.OI("knight"), id: "abbey", name: "修道院測試", slot: 0, job: "knight", level: 80, jobLevel: 80,
      promotion: "knight", advancedJob: "lord_knight", glastRescued: true, look: { gender: "m", hair: 1, hairColor: 0, cloth: 0 },
      record: t.II(), createdAt: Date.now(), stagesCleared: ["biolab_story"], mvpsDefeated: [] });
    const stage = t.We.find(s => s.id === "abbey_03");
    for (const id of [...stage.monsters, ...stage.minis.map(m => m.id), stage.mvp.id])
      if (!t.qi[id]?.length || t.qi[id].some(drop => !t.Ae[drop.id])) throw Error("Missing gear for " + id);
    t.EG(t.st("abbey"), () => {});
    const listed = [...document.querySelectorAll("#stg-list [data-i]")].map(card => t.We[card.dataset.i].id);
    document.querySelector("#stg-close").click();
    t.launched = [];
    t.openSpecialDungeons("abbey", (id, stage) => t.launched.push(stage));
    const raids = [...document.querySelectorAll("#sd-list .stg-card")].map(card => card.dataset.stage).filter(id => /_03$/.test(id));
    document.querySelector('#sd-list [data-stage="abbey_03"]').click();
    return { raids, listed: listed.filter(id => /_03$/.test(id)), name: stage.name, party: t.PARTY_STAGES.includes(stage.id),
      detail: document.querySelector("#sd-detail").textContent };
  });
  assert.deepEqual([menu.raids, menu.listed, menu.party, menu.name], [["abyss_03", "abbey_03"], [], false, "無名島修道院"]);
  for (const text of ["T4 · Lv 95–99", "大型遠征・無名島修道院", "行妖術者1 樓", "墮落大神官2 樓", "貝雷傑3 樓 · MVP", "五人強度", "會掉寶", "坦克姿態", "每位頭目限時 5 分鐘"])
    assert.ok(menu.detail.includes(text), text + " in " + menu.detail);
  await page.waitForFunction(() => document.querySelectorAll("#sd-detail .stg-boss-face img").length === 3);
  await page.locator('#sd-list [data-stage="abbey_03"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: output + "picker.png", animations: "disabled" });
  await page.locator('#sd-detail [data-mob="beelzebub"]').hover();
  const levelHp = (await page.locator(".st-boss-hp span").allTextContents()).slice(1).map(text => Number(text.replace(/\D/g, "")));
  assert.equal(levelHp.length, 4);
  // The other raid is one click away and keeps its own bosses.
  await page.locator('#sd-list [data-stage="abyss_03"]').click();
  await page.locator("#sd-detail").filter({ hasText: "迪塔勒泰晤勒斯" }).filter({ hasText: "大型遠征・深淵湖地下洞穴" }).filter({ hasText: "每位頭目限時 5 分鐘" }).waitFor();
  await page.locator('#sd-list [data-stage="abbey_03"]').click();
  await page.locator('#sd-detail [data-raid-raid="2"]').click();
  await page.locator('#sd-detail [data-raid-pace="2"]').click();
  await page.locator("#sd-go").click();
  assert.deepEqual(await page.evaluate(() => window.abbey.launched), ["abbey_03"]);

  const hard = await page.evaluate(async () => {
    const w = await window.abbey.depart(), boss = w.spawnBoss("beelzebub", w.player.x + 200, w.player.y);
    return [w.difficulty.pace, w.raid.scale.name, w.raid.loot, boss.maxHp];
  });
  assert.deepEqual(hard.slice(0, 3), [2, "困難", 3]);
  assert.ok(Math.abs(hard[3] / levelHp[2] - 1) < 1e-4, `${hard[3]} HP, listed as ${levelHp[2]}`);

  const start = await page.evaluate(async () => {
    window.abbey.cl();
    const w = await window.abbey.enter();
    return [w.map.name, w.itemTier(), w.itemLevel(), w.spawnable(w.player.x, w.player.y), w.raid.scale.name];
  });
  assert.deepEqual(start, ["nameless_abbey", 4, 99, true, "標準"]);
  await page.waitForFunction(() => window.abbey.world().time > .4);
  assert.equal(await page.locator("#minimap-name").textContent(), "無名島修道院 1樓");
  await page.screenshot({ path: output + "abbey.png" });
  if (process.env.ABBEY_PREVIEW) {
    await page.evaluate(() => {
      const w = window.abbey.world();
      w.state = "paused";
      for (const mob of w.enemies) w.forceKill?.(mob);
      w.player.view.visible = false;
      document.body.classList.add("abbey-preview");
      const style = document.createElement("style");
      style.textContent = "body.abbey-preview * { visibility: hidden !important; }" +
        "body.abbey-preview #stage, body.abbey-preview #stage canvas { visibility: visible !important; }";
      document.head.append(style);
      // The pillared hall of the second floor.
      [w.player.x, w.player.y] = [580.5 * w.raid.effects.cell, 285 * w.raid.effects.cell];
      w.world3d.update?.(w);
      w.renderWorld();
    });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: preview, type: "jpeg", quality: 88, clip: { x: 0, y: 160, width: 1280, height: 500 } });
    await page.evaluate(() => {
      const w = window.abbey.world();
      const [x, y] = w.script.start;
      [w.player.x, w.player.y] = [(x + .5) * w.raid.effects.cell, (y + .5) * w.raid.effects.cell];
      w.player.view.visible = true;
      document.body.classList.remove("abbey-preview");
      w.state = "playing";
    });
  }

  // The hero walks where the player clicks. Ground below the empty canvas around a
  // floor once sent every click near the south side of B2 to its last row.
  const clicks = await page.evaluate(() => {
    const w = window.abbey.world(), { cell } = w.raid.effects, { x, y } = w.player, rows = [];
    let seed = 7;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    w.state = "paused";
    for (const area of w.script.areas) {
      const open = [], stuck = [], south = [];
      for (let y = area.y0; y < area.y1; y++) for (let x = area.x0; x < area.x1; x++)
        if (w.walk.walkable((x + .5) * cell, (y + .5) * cell)) open.push([x, y]);
      const last = Math.max(...open.map(([, y]) => y));
      for (const [x, y] of [...open.filter(([, y]) => y > last - 3), ...Array.from({ length: 300 }, () => open[Math.floor(random() * open.length)])]) {
        const at = { x: (x + .5) * cell, y: (y + .5) * cell };
        Object.assign(w.player, at);
        w.updateCamera();
        const ground = w.world3d.project(at.x, at.y, 0);
        const far = [[0, -150], [150, 0], [-150, 0], [0, 150], [110, -110], [-110, -110]].filter(([dx, dy]) => {
          const point = w.world3d.pickGround(ground.x + dx, ground.y + dy);
          const [px, py] = point ? w.walk.nearestWalkable(point.x, point.y) : [at.x, at.y];
          return Math.hypot(px - at.x, py - at.y) > 1.5 * cell && w.walk.pathTo(at.x, at.y, px, py)?.length;
        });
        if (far.length < 2) stuck.push([x, y]);
        const here = w.world3d.pickGround(ground.x, ground.y);
        if (!here || Math.hypot(here.x - at.x, here.y - at.y) > 8 * cell) south.push([x, y]);
      }
      rows.push({ name: area.name, checked: open.length, stuck, south });
    }
    Object.assign(w.player, { x, y });
    w.state = "playing";
    return rows;
  });
  for (const { name, stuck, south } of clicks) assert.deepEqual([stuck, south], [[], []], "clicks lead nowhere on " + name);

  const floors = [], titles = ["無名島修道院 1樓", "無名島修道院 地下1樓", "無名島修道院 地下2樓"];
  for (let floor = 0; floor < 3; floor++) {
    await page.evaluate(() => { window.abbey.world().state = "playing"; });
    await page.locator("#minimap-name").filter({ hasText: titles[floor] }).waitFor();
    floors.push(await page.evaluate(floor => {
      const w = window.abbey.world(), raid = w.raid, seen = new Set(), area = w.script.areas[floor], { cell } = raid.effects;
      const inside = ({ x, y }) => x / cell >= area.x0 && x / cell < area.x1 && y / cell >= area.y0 && y / cell < area.y1;
      function advance(until) {
        for (let i = 0; raid.state.time < until; i++) {
          if (w.state !== "playing") throw Error("Battle stopped at " + w.time + " " + w.state);
          w.tick(.05);
          if (i % 50 === 0) for (const mob of w.enemies) {
            if (mob.dead || mob.removed) continue;
            if (!w.spawnable(mob.x, mob.y) || !inside(mob)) throw Error(mob.def.id + " left the floor");
            if (!mob.def.boss) seen.add(mob.def.id);
          }
        }
      }
      // Everyone arrives at the floor's own spot, whatever a dash from above still does.
      const start = raid.floors[floor].start, off = Math.hypot(w.player.x / cell - start[0] - .5, w.player.y / cell - start[1] - .5);
      if (floor && off > .1) throw Error("Arrived " + off + " cells away on floor " + floor);
      if (raid.state.floor !== floor || !inside(w.player) || !w.spawnable(w.player.x, w.player.y)) throw Error("Not on floor " + floor);
      const at = raid.state.floorAt;
      advance(at + 179.8);
      const alive = w.enemies.filter(mob => !mob.dead).length;
      if (w.bosses.length) throw Error("Early boss");
      advance(at + 180.3);
      const boss = w.bosses[0];
      if (!boss || !w.spawnable(boss.x, boss.y)) throw Error("Unreachable boss on floor " + floor);
      w.renderWorld();
      return { boss: boss.def.id, name: window.abbey.d(boss.def.name), hp: boss.maxHp, damage: boss.damage, scale: boss.def.scale, alive, monsters: [...seen].sort() };
    }, floor));
    await page.waitForTimeout(300);
    await page.screenshot({ path: output + "crowd-" + (floor + 1) + ".png" });
    await page.evaluate(() => {
      // Clear the crowd and bring the boss next to the hero for a portrait.
      const w = window.abbey.world(), boss = w.bosses[0];
      for (const mob of [...w.enemies]) if (mob !== boss) w.forceKill(mob);
      const [x, y] = w.walk.nearestReachable(w.player.x + 130, w.player.y) ?? [w.player.x, w.player.y];
      Object.assign(boss, { x, y });
      w.tick(.05);
      w.state = "paused";
      w.renderWorld();
    });
    await page.waitForTimeout(700);
    await page.screenshot({ path: output + "boss-" + (floor + 1) + ".png" });
    await page.evaluate(() => { window.abbey.world().state = "playing"; });
    if (floor === 2) {
      // A real click above the hero, from the last row of the floor.
      const row = () => page.evaluate(() => window.abbey.world().player.y / window.abbey.world().raid.effects.cell);
      const before = await page.evaluate(() => {
        const w = window.abbey.world(), { cell } = w.raid.effects, { x, y } = w.player;
        Object.assign(w.player, { x: 770.5 * cell, y: 149.3 * cell });
        w.movePath = null;
        w.walk.updateFlow(w.player.x, w.player.y);
        return { x, y };
      });
      await page.waitForTimeout(300);
      await page.mouse.click(640, 330);
      await page.waitForTimeout(700);
      assert.ok(await row() < 147, "the hero leaves the last row on a click: " + await row());
      await page.evaluate(at => {
        const w = window.abbey.world();
        w.mouse?.release();
        Object.assign(w.player, at);
        w.movePath = null;
        w.walk.updateFlow(at.x, at.y);
      }, before);
      break;
    }
    await page.evaluate(() => {
      const w = window.abbey.world(), boss = w.bosses[0], hit = amount => w.damageEnemy(boss, amount, { src: "bash", final: true, bossTaken: true });
      Object.assign(w.raid.state, { barrier: Infinity, shield: 0 });
      hit(boss.maxHp * 2);
      if (!boss.tierFury) throw Error("Missing T4 fury");
      for (let i = 0; i < 20; i++) w.tick(.05);
      hit(boss.maxHp * 2);
      // The corner that is the longest walk away from the portal.
      const [x, y] = [[212, 283], [641, 198]][w.raid.state.floor], { cell } = w.raid.effects;
      Object.assign(w.player, { x: (x + .5) * cell, y: (y + .5) * cell });
      w.walk.updateFlow(w.player.x, w.player.y);
      for (let i = 0; i < 20; i++) w.tick(.05);
      w.state = "paused";
      w.renderWorld();
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: output + "portal-far-" + (floor + 1) + ".png" });
    const walk = await page.evaluate(() => {
      const w = window.abbey.world(), { raid } = w, { gate } = raid, floor = raid.state.floor, opened = raid.state.time;
      w.state = "playing";
      const hud = document.querySelector("#dark-lord-raid strong").textContent;
      // Walk along the blue trail, without looking at the map.
      const next = () => raid.trail.marks.find(mark => mark.visible);
      if (!raid.portal || !next()) throw Error("No portal or trail on floor " + floor);
      while (!raid.state.moveAt) {
        const { x, y } = next() ?? gate;
        w.movePath = [{ x, y }];
        w.tick(.05);
        if (w.state !== "playing") throw Error("Never reached the portal of floor " + floor);
      }
      w.tick(.05);
      w.renderWorld();
      w.state = "paused";
      return { hud, seconds: raid.state.time - opened, speed: w.classDef.speed * w.stats.speedMult, allowed: w.script.raidGate.secs, mobs: w.enemies.filter(mob => !mob.dead && !mob.removed).length };
    });
    console.log("Walk to the portal from the far corner of floor " + (floor + 1), walk);
    assert.match(walk.hud, /^前往傳送點 8\d\.\d 秒$/);
    assert.ok(walk.seconds < walk.allowed * .8, "too far: " + walk.seconds);
    assert.equal(walk.mobs, 0, "nothing spawns on the way");
    await page.waitForTimeout(400);
    await page.screenshot({ path: output + "portal-" + (floor + 1) + ".png" });
    await page.evaluate(() => {
      const w = window.abbey.world();
      w.state = "playing";
      const from = { x: w.player.x, y: w.player.y }, floor = w.raid.state.floor;
      while (w.raid.state.floor === floor) {
        w.schedule(.18, () => { w.player.x = from.x + 40; w.player.y = from.y; });
        w.tick(.05);
      }
      for (let i = 0; i < 8; i++) w.tick(.05);
      w.state = "paused";
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: output + "floor-" + (floor + 2) + ".png" });
  }
  console.log(floors);
  assert.deepEqual(floors.map(f => f.name), ["行妖術者", "墮落大神官", "貝雷傑"]);
  assert.ok(Math.abs(floors[2].hp / levelHp[1] - 1) < 1e-4);
  assert.ok(floors.every(f => f.alive >= 40), "crowds of " + floors.map(f => f.alive));
  assert.deepEqual([...new Set(floors.flatMap(f => f.monsters))].sort(), ["banshee", "flame_skull", "hell_poodle", "ragged_zombie", "zombie_slaughter"]);

  // Cast every skill by hand, with the hero pinned to one spot or walking.
  const skills = await page.evaluate(() => {
    const t = window.abbey, w = t.world(), boss = w.bosses[0], { player } = w;
    const names = w.bossBrains.get(boss).skills.map(skill => t.d(skill.name));
    const table = ["necromancer", "fallen_bishop", "beelzebub"].flatMap(id => [...t.Ec[id], ...t.extraSkills[id] ?? []]);
    // Pools from the fight would add their own hits to every skill.
    Object.assign(w.raid.state, { barrier: Infinity, shield: 0, stun: 0, nextMark: Infinity, marked: 0 });
    w.raid.pools = [];
    w.bossBrains.delete(boss);
    boss.speedMult = 0;
    w.spawnEnemy = () => null;
    w.spawn = () => {};
    for (const mob of [...w.enemies]) if (mob !== boss) w.forceKill(mob);
    for (const weapon of w.weapons) weapon.timer = 99999;
    // Any floor will do. The north hall of the first one is the longest clear stretch.
    const { cell } = w.raid.effects, post = { x: 222.5 * cell, y: 293.5 * cell };
    const hits = [], hurt = w.hurtPlayer;
    w.hurtPlayer = (amount, enemy, share, magic) => hits.push([+(amount / boss.damage).toFixed(2), !!magic]);
    const at = (distance, angle) => ({ x: post.x + Math.cos(angle) * distance, y: post.y + Math.sin(angle) * distance });
    function cast(name, { distance = 200, angle = 0, aim = distance, roll = () => 0, stop, path }) {
      hits.length = 0;
      Object.assign(boss, post);
      const target = at(aim, 0), skill = table.find(skill => t.d(skill.name) === name);
      const seconds = skill.run(w, boss, { aim: () => target, rnd: roll });
      for (let now = 0; now < (stop ?? seconds + .8); now += .05) {
        Object.assign(player, path ? path(now, at) : at(distance, angle));
        w.tick(.05);
      }
      w.renderWorld();
      return hits.map(hit => [...hit]);
    }
    t.cast = cast;
    const near = (dx, dy) => () => ({ x: post.x + 260 + dx, y: post.y + dy });
    const out = {
      names,
      // On the target the first beat hits, on the square beside it the second one.
      thunder: [near(0, 0), near(170, 0), near(170, 170), near(85, 85)].map(path => cast("雷鳴術", { aim: 260, path })),
      thunderDodge: cast("雷鳴術", { aim: 260, path: now => near(now < 1.6 ? 170 : 0, 0)() }),
      graves: [0, .42, .21].map(angle => cast("墓地連爆", { distance: 420, angle })),
      mire: cast("泥沼地", { aim: 260, distance: 260 }), slow: w.buffValue("slow"),
      cross: [near(0, 0), near(200, 0), near(141, 141), near(185, 77)].map(path => cast("黑暗十字審判", { aim: 260, path })),
      judgement: [60, 140, 250, 600, 700].map(distance => cast("死亡天譴", { distance })),
      pierce: cast("螺旋擊刺", { distance: 240 }),
      pulse: [100, 300, 460, 620].map(distance => cast("脈震衝撞", { distance })),
      // Wait in the second ring until the first has burst, then step inside.
      pulseDodge: cast("脈震衝撞", { path: (now, at) => at(now < 1.75 ? 290 : 90, 0) }),
      step: cast("蟲群瞬移", { distance: 200 }),
    };
    t.restore = () => { w.hurtPlayer = hurt; };
    return out;
  });
  const swarm = await page.evaluate(() => {
    const w = window.abbey.world(), { raid, player } = w, hits = [], hurt = w.hurtPlayer;
    w.state = "playing";
    w.hurtPlayer = (amount, enemy, direct) => hits.push([amount, !!direct]);
    // Three marks, the hero moving on between them.
    for (let i = 0; i < 3; i++) {
      Object.assign(player, { x: 240.5 * raid.effects.cell + i * 200, y: 296.5 * raid.effects.cell });
      raid.state.nextMark = raid.state.time;
      for (let step = 0; step < 85; step++) w.tick(.05);
    }
    hits.length = 0;
    for (let step = 0; step < 40; step++) w.tick(.05);
    const result = { pools: raid.pools.length, decals: raid.decals.size, hits: [...hits], max: w.stats.maxHp };
    raid.state.nextMark = raid.state.time;
    for (let step = 0; step < 40; step++) w.tick(.05);
    w.renderWorld();
    w.state = "paused";
    w.hurtPlayer = hurt;
    return result;
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: output + "swarm.png" });
  await page.evaluate(() => { window.abbey.world().state = "playing"; });
  assert.deepEqual([swarm.pools, swarm.decals], [3, 3]);
  assert.ok(swarm.hits.length >= 3 && swarm.hits.every(([amount, direct]) => direct && amount === Math.round(swarm.max * .05)));
  console.log(JSON.stringify(skills));
  assert.deepEqual(skills.names, ["螺旋擊刺", "脈震衝撞", "蟲群瞬移"]);
  assert.deepEqual(skills.thunder, [[[2.4, true]], [[2.4, true]], [[2.4, true]], []]);
  assert.deepEqual(skills.thunderDodge, []);
  assert.deepEqual(skills.graves, [[[2.2, true]], [[2.2, true]], []]);
  assert.deepEqual(skills.mire, [[.8, true]]);
  assert.equal(skills.slow, .4);
  assert.equal(skills.cross[0].length, 2, "both crosses meet on the target");
  assert.deepEqual(skills.cross.slice(1), [[[2.6, true]], [[2.6, true]], []]);
  assert.deepEqual(skills.judgement.map(hits => hits.length), [0, 0, 1, 0, 0]);
  assert.deepEqual(skills.judgement[2], [[3.5, true]]);
  assert.equal(skills.pierce.length, 3);
  assert.deepEqual(skills.pierce[0], [5, false]);
  assert.deepEqual(skills.pulse, [[[8, false]], [[8, false]], [[8, false]], []]);
  assert.deepEqual(skills.pulseDodge, []);
  assert.deepEqual(skills.step.map(([damage]) => damage), [6]);
  for (const [file, name, options] of [
    ["thunder", "雷鳴術", { stop: 1.4 }], ["graves", "墓地連爆", { stop: 1.3 }], ["mire", "泥沼地", { stop: 1.4 }],
    ["cross-warning", "黑暗十字審判", { stop: 1 }], ["cross", "黑暗十字審判", { stop: 1.35 }],
    ["judgement-warning", "死亡天譴", { stop: 1.4 }], ["judgement", "死亡天譴", { stop: 2.2 }],
    ["pierce", "螺旋擊刺", { stop: 1.15 }], ["pulse", "脈震衝撞", { stop: 1.5 }],
  ]) {
    await page.evaluate(([name, options]) => {
      const t = window.abbey;
      t.world().state = "playing";
      t.cast(name, { distance: 260, ...options });
      t.world().state = "paused";
    }, [name, options]);
    await page.waitForTimeout(150);
    await page.screenshot({ path: output + "skill-" + file + ".png" });
    await page.evaluate(() => {
      const w = window.abbey.world();
      w.state = "playing";
      for (let i = 0; i < 70; i++) w.tick(.05);
    });
  }
  await page.evaluate(() => window.abbey.restore());

  const victory = await page.evaluate(() => {
    const t = window.abbey, w = t.world(), boss = w.bosses[0];
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    for (let i = 0; i < 14; i++) w.tick(.05);
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    w.tick(.05);
    const result = w.snapshot();
    w.time = result.closeAt;
    w.tick(.05);
    const saved = t.st("abbey");
    return { mvps: result.mvpsKilled, cleared: saved.stagesCleared.includes("abbey_03"), record: t.We[t.YG(saved) - 1]?.id };
  });
  assert.deepEqual(victory, { mvps: ["beelzebub"], cleared: true, record: "abbey_03" });
  await verifyAbbeyCards(page);
  // Nobody takes the portal: the run is lost, and the result says why and keeps the loot.
  const closing = page.getByRole("button", { name: "接受", exact: true });
  if (await closing.isVisible()) await closing.click();
  await page.evaluate(async () => {
    window.abbey.close("gameover");
    window.abbey.cl();
    const w = await window.abbey.enter(), { raid } = w;
    raid.state.time = raid.state.floorAt + 179.9;
    while (!w.bosses.length) w.tick(.05);
    const boss = w.bosses[0], hit = () => w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true, bossTaken: true });
    Object.assign(raid.state, { barrier: Infinity, shield: 0 });
    hit();
    for (let i = 0; i < 20; i++) w.tick(.05);
    hit();
    while (!raid.state.gateAt) w.tick(.05);
    raid.state.time = raid.state.gateAt - 10;
    for (let i = 0; i < 4; i++) w.tick(.05);
    w.state = "paused";
    w.renderWorld();
  });
  assert.equal(await page.locator("#dark-lord-raid").getAttribute("data-phase"), "danger");
  await page.waitForTimeout(300);
  await page.screenshot({ path: output + "portal-warning.png" });
  await page.evaluate(() => {
    const w = window.abbey.world();
    w.state = "playing";
    for (let i = 0; i < 260 && w.state === "playing"; i++) w.tick(.05);
  });
  await page.locator("#gameover:not(.hidden)").waitFor();
  assert.equal(await page.locator("#go-title").textContent(), "沒有人抵達傳送點");
  await page.screenshot({ path: output + "portal-missed.png" });
  assert.deepEqual(errors, []);
  console.log("Nameless Abbey browser checks passed");
} finally {
  await browser?.close();
  server.kill();
}
