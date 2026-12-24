import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// Keep the optional battle preview separate from the illustrated stage banner.
const root = new URL("../", import.meta.url);
const output = fileURLToPath(new URL("test-results/ice-dungeon/", root));
const preview = output + "map-preview.jpg";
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
      .replace("o&&ge()<u&&", "o&&(window.ice.cardRoll??ge())<u&&")
 + `
      window.ice = {
        SNOWFLAKE, TWIN_FISTS, QUAKE_SLAM, jt, sK, Ca, An, Zt, wn, Wl, vb, Lh, ig, yg, jr, we, S1, close: ve,
        We, Ff, EG, st, io, II, OI, YG, PARTY_STAGES, qi, Ae, d, cl, Ec, hide: () => Gt.hide(), world: () => W,
        async enter(save) {
          await Zi(st("tomb"), save, { ...An, bank: 1, bossUp: 1 }, ICE_ID);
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
  await page.waitForFunction(() => window.ice && !document.querySelector("#sp-play")?.disabled, null, { timeout: 90000 });
  const menu = await page.evaluate(() => {
    const t = window.ice;
    t.hide();
    const hero = { ...t.OI("knight"), id: "tomb", name: "冰洞測試", slot: 0, job: "knight", level: 90, jobLevel: 80,
      promotion: "knight", advancedJob: "lord_knight", glastRescued: true, look: { gender: "m", hair: 1, hairColor: 0, cloth: 0 },
      record: t.II(), createdAt: Date.now(), stagesCleared: ["biolab_story"], mvpsDefeated: ["dark_illusion", "zealotus"] };
    t.io(hero);
    const index = t.We.findIndex(s => s.id === "ice_dun03"), stage = t.We[index];
    const gates = [["pharaoh", 999], ["turtle_general", 729], ["turtle_general", 730], ["assulter", 730]]
      .map(([boss, gs]) => t.Ff({ ...hero, mvpsDefeated: [boss] }, gs).includes(index));
    for (const id of [...stage.monsters, ...stage.minis.map(m => m.id), stage.mvp.id]) {
      if (!t.qi[id]?.length || t.qi[id].some(drop => !t.Ae[drop.id])) throw Error("Missing gear for " + id);
    }
    hero.mvpsDefeated.push("pharaoh", "turtle_general");
    t.io(hero);
    t.EG(t.st("tomb"), () => {});
    document.querySelector("#stg-pages button:last-child").click();
    const card = document.querySelector('#stg-list [data-i="' + index + '"]');
    card.click();
    return { gates, previous: t.We[card.previousElementSibling.dataset.i].id, name: stage.name,
      party: t.PARTY_STAGES.includes(stage.id), detail: document.querySelector("#stg-detail").textContent };
  });
  // Only the Turtle General opens the cave; its miniboss does not.
  assert.deepEqual(menu.gates, [false, false, true, false]);
  assert.equal(menu.previous, "tur_dun01");
  assert.equal(menu.name, "冰之洞窟");
  assert.equal(menu.party, true);
  for (const text of ["T4 · Lv 90–95", "冰封大廳", "烏龜將軍", "730", "水晶龍", "冰巨人", "蓋俄斯提", "雪花"]) {
    assert.ok(menu.detail.includes(text), text + " in " + menu.detail);
  }
  await page.waitForFunction(() => document.querySelectorAll("#stg-detail .stg-boss-face img").length === 3);
  await page.locator("#stg-list .sel").scrollIntoViewIfNeeded();
  await page.screenshot({ path: output + "picker.png", animations: "disabled" });
  await page.locator("#stg-close").click();

  const start = await page.evaluate(async () => {
    const w = await window.ice.enter();
    return [w.map.name, w.itemTier(), w.itemLevel(), w.charExp.jobCap, w.spawnable(w.player.x, w.player.y)];
  });
  assert.deepEqual(start, ["ice_dun03", 4, 95, 100, true]);
  await page.waitForFunction(() => window.ice.world().time > .4);
  assert.ok(music.has("ice_dun03.mp3"), "the cave plays its own theme: " + [...music]);
  assert.equal(await page.locator("#minimap-name").textContent(), menu.name);
  await page.screenshot({ path: output + "start.png" });

  if (process.env.ICE_PREVIEW) {
    // A crystal shrine and the ice pillars in the north-west, without the HUD, the hero, monsters or effects.
    await page.evaluate(() => {
      const w = window.ice.world();
      w.state = "paused";
      for (const mob of w.enemies) mob.view.visible = false;
      w.player.view.visible = false;
      document.body.classList.add("ice-preview");
      const style = document.createElement("style");
      style.textContent = "body.ice-preview * { visibility: hidden !important; }" +
        "body.ice-preview #stage, body.ice-preview #stage canvas { visibility: visible !important; }";
      document.head.append(style);
      [w.player.x, w.player.y] = [40 * 32 + 16, 42 * 32 + 16];
      w.player.view.position.set(w.player.x, w.player.y);
      w.renderWorld();
    });
    await page.waitForTimeout(800);
    await page.screenshot({ path: preview, type: "jpeg", quality: 88, clip: { x: 0, y: 110, width: 1280, height: 500 } });
    await page.evaluate(() => {
      window.ice.world().player.view.visible = true;
      document.body.classList.remove("ice-preview");
    });
  }

  // The hero stays in sight in the middle, at the crystals and along the whole cliff.
  await page.evaluate(() => {
    const w = window.ice.world();
    w.state = "paused";
    w.spawn = () => {};
  });
  for (const [name, cell] of [["centre", [66, 66]], ["shrine", [43, 46]], ["north", [66, 22]], ["south", [66, 108]],
    ["west", [22, 70]], ["east", [109, 70]], ["south-east", [97, 97]], ["north-west", [36, 34]]]) {
    await page.evaluate(([x, y]) => {
      const w = window.ice.world();
      for (const mob of [...w.enemies]) w.forceKill(mob);
      [w.player.x, w.player.y] = [x * 32 + 16, y * 32 + 16];
      if (!w.spawnable(w.player.x, w.player.y)) throw Error("Wall at " + [x, y]);
      for (const [id, dx] of [["ktullanux", 120], ["siroma", -70], ["cave_snowier", -130], ["cave_gazeti", -190]]) {
        w.spawnEnemy(id, 1, false, { x: w.player.x + dx, y: w.player.y - 40 }).speedMult = 0;
      }
      w.state = "playing";
      for (let i = 0; i < 30; i++) w.tick(.02);
      w.renderWorld();
      w.state = "paused";
    }, cell);
    await page.waitForTimeout(400);
    await page.screenshot({ path: output + name + ".png" });
  }
  const run = await page.evaluate(async () => {
    const t = window.ice;
    t.cl();
    const w = await t.enter(), seen = new Set(), bosses = [];
    function advance(until) {
      while (w.time < until) {
        if (w.state !== "playing") throw Error("Battle stopped at " + w.time + " " + w.state);
        w.tick(.05);
        if (Math.floor(w.time * 20) % 50 === 0) for (const mob of w.enemies) {
          if (mob.dead || mob.removed) continue;
          if (!w.spawnable(mob.x, mob.y)) throw Error(mob.def.id + " left the field");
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
      // Every boss appears near the hero and reaches the hero.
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
  assert.deepEqual(run.monsters, ["cave_gazeti", "cave_snowier", "sasquatch", "siroma"]);
  assert.deepEqual(run.bosses, ["cave_titan", "gazeti", "ktullanux"]);
  assert.ok(Math.abs(run.deadline - 720) < .1);

  const skills = await page.evaluate(() => {
    const t = window.ice, w = t.world(), boss = w.bosses[0], player = w.player;
    const names = w.bossBrains.get(boss).skills.map(skill => t.d(skill.name));
    const tables = { ktullanux: w.bossBrains.get(boss).skills, gazeti: [...t.Ec.gazeti, ...t.S1.gazeti], cave_titan: [...t.Ec.cave_titan, ...t.S1.cave_titan] };
    // Leave only Ktullanux and the hero, and cast by hand.
    w.bossBrains.delete(boss);
    boss.speedMult = 0;
    const summoned = [], spawnEnemy = w.spawnEnemy, hurt = w.hurtPlayer, hits = [], middle = { x: 66 * 32 + 16, y: 66 * 32 + 16 };
    w.spawnEnemy = id => { summoned.push(id); return null; };
    w.spawn = () => {};
    for (const mob of [...w.enemies]) if (mob !== boss) w.forceKill(mob);
    for (const weapon of w.weapons) weapon.timer = 99999;
    // Casting every skill takes longer than the MVP deadline allows.
    w.mvpUntil += 1e4;
    w.hurtPlayer = (amount, enemy, share, magic) => { if (enemy === boss) hits.push([+(amount / boss.damage).toFixed(2), !!share, !!magic]); };
    // `spot` places the hero, or says where it stands at each moment; the skill always aims at `target`.
    function cast(name, { who = "ktullanux", target = [0, -150], spot = target, from = middle, roll = () => .5, stop } = {}) {
      for (let i = 0; i < 80; i++) w.tick(.05);
      hits.length = 0;
      w.buffs.clear();
      [boss.x, boss.y] = [from.x, from.y];
      const at = ([x, y]) => ({ x: from.x + x, y: from.y + y });
      const skill = tables[who].find(skill => t.d(skill.name) === name);
      if (!skill) throw Error("Missing skill " + name);
      const seconds = skill.run(w, boss, { aim: () => at(typeof target === "function" ? target() : target), rnd: roll });
      cast.inside = true;
      cast.slow = 0;
      for (let time = 0; time < (stop ?? seconds + 1.2); time += .05) {
        const hero = at(typeof spot === "function" ? spot(time) : spot);
        [player.x, player.y] = [hero.x, hero.y];
        w.tick(.05);
        cast.inside &&= w.spawnable(boss.x, boss.y);
        cast.slow = Math.max(cast.slow, w.buffValue("slow"));
      }
      w.renderWorld();
      return hits.map(([power, , magic]) => [power, magic]);
    }
    t.cast = cast;
    // The flake aims north. Gaps lie 30 degrees off its arms; the second flake swaps arms and gaps.
    const at = (degrees, r = 200) => [r * Math.sin(degrees * Math.PI / 180), -r * Math.cos(degrees * Math.PI / 180)];
    const flake = "冰晶雪花", { warning } = t.SNOWFLAKE;
    const result = { names, rate: boss.tierFury ? 2 : 1 };
    result.arm = cast(flake, { spot: at(0) });
    result.slow = cast.slow;
    result.gap = cast(flake, { spot: at(30) });
    // Moving over right after the first burst dodges both. The fury halves every wait.
    const first = warning / 1000 / result.rate;
    result.step = cast(flake, { spot: time => at(time < first + .12 ? 30 : 0) });
    result.centre = cast(flake, { spot: [0, -20] });
    result.edge = [[66, 22], [22, 66], [109, 66], [66, 108]].map(([x, y]) => {
      cast(flake, { from: { x: x * 32 + 16, y: y * 32 + 16 } });
      return cast.inside;
    });
    const probe = (name, options) => { const list = cast(name, options); return [list, cast.slow > 0]; };
    const far = { spot: [0, 420] }, side = { spot: [170, 0] };
    Object.assign(result, {
      gust: probe("暴風雪"), gustFar: probe("暴風雪", far),
      sweep: probe("冰霜橫掃"), sweepBehind: probe("冰霜橫掃", { spot: [0, 150] }),
      diver: probe("冰凍術"), diverSide: probe("冰凍術", side),
      // The warning outlasts the casting pose. With this roll the first safe circle lies 120 to the left of its aim.
      zero: probe("絕對零度", { spot: [0, 400], stop: 3.4 }), zeroOut: probe("絕對零度", { spot: [0, 620], stop: 3.4 }),
      zeroSafe: probe("絕對零度", { spot: [-120, -150], stop: 3.4 }),
      arrows: probe("冰凍箭", { who: "gazeti" }), arrowsFan: probe("冰凍箭", { who: "gazeti", spot: [Math.sin(.42) * 300, -Math.cos(.42) * 300] }),
      arrowsSide: probe("冰凍箭", { who: "gazeti", ...side }),
      bolt: probe("冰箭術", { who: "gazeti" }), boltAway: probe("冰箭術", { who: "gazeti", ...side }),
      icicles: probe("冰柱雨", { who: "gazeti" }), iciclesFar: probe("冰柱雨", { who: "gazeti", ...far }),
      // With this roll the titan, facing north, strikes the east first and then the west.
      claw: probe("左右重拳", { who: "cave_titan", spot: [90, 0] }), clawWest: probe("左右重拳", { who: "cave_titan", spot: [-90, 0] }),
      clawStep: probe("左右重拳", { who: "cave_titan", spot: time => [time < t.TWIN_FISTS.warning / 1000 / result.rate + .12 ? -60 : 60, 0] }),
      clawFar: probe("左右重拳", { who: "cave_titan", spot: [0, 290] }),
      // The landing hits its target, the wave everyone around it, and stepping back in avoids both.
      leap: probe("震地砸擊", { who: "cave_titan" }), wave: probe("震地砸擊", { who: "cave_titan", spot: [180, -150] }),
      leapStep: probe("震地砸擊", { who: "cave_titan", spot: time => [time < t.QUAKE_SLAM.warning / 1000 / result.rate + .12 ? 150 : 80, -150] }),
      leapFar: probe("震地砸擊", { who: "cave_titan", spot: [0, 160] }),
      rifts: probe("冰刺地裂", { who: "cave_titan" }), riftsSide: probe("冰刺地裂", { who: "cave_titan", ...side }),
      roar: probe("巨人怒吼", { who: "cave_titan" }), roarFar: probe("巨人怒吼", { who: "cave_titan", ...far }),
    });
    // Standing still under one Storm Gust freezes the hero at the third hit; two hits do not.
    result.gustTwice = cast("暴風雪", { roll: () => 0, spot: time => time < 1.4 ? [0, -150] : [0, 420] }).length;
    result.free = !(w.timeStopUntil > w.time);
    result.gustStill = cast("暴風雪", { roll: () => 0, stop: 2.8 }).length;
    const from = [player.x, player.y], left = w.timeStopUntil - w.time;
    w.keys.add("d");
    w.tick(.05);
    result.frozen = { left, still: player.x === from[0] && player.y === from[1], armed: w.weapons.some(weapon => w.canUseRunWeapon(weapon)),
      tint: player.sprite.tint, gray: !!player.sprite.timeStopped, saved: (t.frozenSave = JSON.parse(JSON.stringify(w.snapshot()))).timeStop.left };
    for (let i = 0; i < 60; i++) w.tick(.05);
    result.thawed = { moved: player.x !== from[0], armed: w.weapons.every(weapon => w.canUseRunWeapon(weapon)), tint: player.sprite.tint };
    w.keys.delete("d");
    // Every rift aims anew: only the first one runs north.
    const aims = [[0, -150], [150, 0], [-150, 0]];
    result.riftsAim = cast("冰刺地裂", { who: "cave_titan", spot: [0, -150], target: () => aims.shift() });
    result.summoned = summoned;
    t.restore = () => { w.hurtPlayer = hurt; w.spawnEnemy = spawnEnemy; };
    return result;
  });
  console.log("skills", JSON.stringify(skills));
  assert.deepEqual(skills.names, ["冰晶雪花", "暴風雪", "冰霜橫掃", "冰凍術", "絕對零度"]);
  // Each flake hits once: the first on its arms, the second in the gaps.
  assert.deepEqual(skills.arm, [[7, true]]);
  assert.equal(skills.slow, .85);
  assert.deepEqual(skills.gap, [[7, true]]);
  assert.deepEqual(skills.step, [], "changing gaps dodges both flakes");
  assert.deepEqual(skills.centre, [[7, true], [7, true]], "the arms meet at the boss, and still hit once per flake");
  assert.deepEqual(skills.edge, Array(4).fill(true));
  for (const name of ["gust", "sweep", "diver", "zero", "arrows", "arrowsFan", "bolt", "icicles", "claw", "clawWest", "leap", "wave", "rifts", "roar"]) {
    assert.ok(skills[name][0].length > 0, name + " hits");
  }
  for (const name of ["gustFar", "sweepBehind", "diverSide", "zeroOut", "zeroSafe", "arrowsSide", "boltAway", "iciclesFar", "clawStep", "clawFar", "leapStep", "leapFar", "riftsSide", "roarFar"]) {
    assert.deepEqual(skills[name], [[], false], name + " can be avoided");
  }
  for (const name of ["claw", "clawWest"]) assert.deepEqual(skills[name][0], [[4, false]], "each side is clawed once");
  assert.deepEqual([skills.leap[0], skills.wave[0]], [[[4.5, false]], [[3, false]]]);
  assert.equal(skills.arrows[0].length, 1, "three arrows hit once");
  for (const name of ["gust", "diver", "arrows"]) assert.equal(skills[name][1], true, name + " slows");
  assert.deepEqual(skills.rifts[0], Array(3).fill([3.5, true]));
  // As hard as the skills of the Turtle General, which deal 5 to 10 times its attack.
  assert.deepEqual([skills.gust[0][0], skills.sweep[0][0], skills.diver[0][0], skills.zero[0][0]], [[4, true], [8, false], [6, true], [10, false]]);
  assert.deepEqual([skills.roar[0][0], skills.arrows[0][0], skills.bolt[0][0], skills.icicles[0][0]], [[5, false], [4, true], [3, true], [3, true]]);
  assert.equal(skills.gustTwice, 2);
  assert.equal(skills.free, true, "two hits only slow");
  assert.equal(skills.gustStill, 8);
  assert.ok(skills.frozen.left > 1.6 && skills.frozen.left < 1.9, "the third hit freezes for three seconds, and later ones do not extend it: " + skills.frozen.left);
  assert.deepEqual([skills.frozen.still, skills.frozen.armed, skills.frozen.tint, skills.frozen.gray], [true, false, 0x8fd4ff, false]);
  assert.ok(Math.abs(skills.frozen.saved - (skills.frozen.left - .05)) < 1e-6, "a saved run keeps the remaining time");
  assert.deepEqual(skills.thawed, { moved: true, armed: true, tint: 0xffffff });
  assert.deepEqual(skills.riftsAim, [[3.5, true]], "each rift aims anew");
  assert.deepEqual(skills.summoned, [], "no boss calls for help");
  for (const [file, name, who, stop] of [["flake-warning", "冰晶雪花", "ktullanux", 1], ["flake", "冰晶雪花", "ktullanux", 1.3], ["flake-second", "冰晶雪花", "ktullanux", 2.1],
    ["zero", "絕對零度", "ktullanux", 2], ["gust", "暴風雪", "ktullanux", 1.5], ["arrows", "冰凍箭", "gazeti", 1],
    ["claw", "左右重拳", "cave_titan", 1.6], ["wave", "震地砸擊", "cave_titan", 1.6], ["rifts", "冰刺地裂", "cave_titan", 1.7], ["frozen", "暴風雪", "ktullanux", 2.9]]) {
    await page.evaluate(([name, who, stop]) => {
      const t = window.ice;
      t.world().state = "playing";
      t.cast(name, { who, stop, target: [170, 100], roll: name === "暴風雪" && stop > 2 ? () => 0 : Math.random });
      t.world().state = "paused";
    }, [name, who, stop]);
    await page.screenshot({ path: output + file + ".png" });
    await page.evaluate(() => {
      const w = window.ice.world();
      w.state = "playing";
      for (let i = 0; i < 80; i++) w.tick(.05);
    });
  }

  const victory = await page.evaluate(() => {
    const t = window.ice, w = t.world(), boss = w.bosses[0];
    t.restore();
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    if (!boss.tierFury) throw Error("Missing Ktullanux's fury");
    for (let i = 0; i < 14; i++) w.tick(.05);
    w.damageEnemy(boss, boss.maxHp * 2, { src: "bash", final: true });
    w.tick(.05);
    const result = w.snapshot();
    if (!(result.closeAt > w.time)) throw Error("Missing pickup countdown");
    w.time = result.closeAt;
    w.tick(.05);
    return { mvps: result.mvpsKilled, cleared: t.st("tomb").stagesCleared.includes("ice_dun03") };
  });
  assert.deepEqual(victory, { mvps: ["ktullanux"], cleared: true });

  // Cards: drop rates, art, names, sources, and the stats they change once socketed.
  const mobs = { siroma: 4416, cave_snowier: 4415, cave_gazeti: 4418, sasquatch: 4216 };
  const bosses = { cave_titan: 4417, gazeti: 4418, ktullanux: 4419 };
  const cards = await page.evaluate(async ({ mobs, bosses }) => {
    const t = window.ice;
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
    for (const [id, slot, base] of [[4419, "armor", 2303], [4216, "armor", 2303], [4418, "accessory", 2605], [4416, "accessory", 2605]]) {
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
      changes[id] = Object.fromEntries(["damageMult", "areaMult", "critChance", "armor", "maxHp", "str", "vit", "int", "dex", "agi", "speedMult", "dodge", "cooldownMult"]
        .filter(key => Math.abs((after[key] ?? 0) - (before[key] ?? 0)) > 1e-6).map(key => [key, +(after[key] - before[key]).toFixed(3)]));
    }
    return { found: Object.fromEntries(found), misses, names, scores, texts, changes };
  }, { mobs, bosses });
  console.log("cards", JSON.stringify([cards.scores, cards.texts, cards.changes]));
  assert.deepEqual(cards.found, { ...mobs, ...bosses });
  assert.deepEqual(cards.misses, []);
  assert.deepEqual(cards.names, { 4416: "小雪獸卡片", 4415: "雪獸卡片", 4418: "蓋俄斯提卡片", 4417: "冰巨人卡片", 4216: "雪熊卡片", 4419: "水晶龍卡片" });
  assert.equal(cards.changes[4419].int, 4);
  assert.match(cards.texts[4419], /\+6 冷卻縮減/);
  assert.match(cards.texts[4418], /\+3 冷卻縮減/);
  assert.equal(cards.changes[4418].dex, 2);
  assert.equal(cards.changes[4416].int, 3);
  assert.equal(cards.changes[4216].vit, 2);
  assert.ok(cards.changes[4216].maxHp >= 60);
  // Reloading the page does not thaw the hero.
  const resumed = await page.evaluate(async () => {
    const t = window.ice;
    t.cl();
    const w = await t.enter(t.frozenSave), p = w.player, x = p.x, left = w.timeStopUntil - w.time;
    w.state = "playing";
    w.keys.add("d");
    for (let i = 0; i < 20; i++) w.tick(.05);
    const still = p.x === x && p.sprite.tint === 0x8fd4ff;
    for (let i = 0; i < 40; i++) w.tick(.05);
    w.keys.delete("d");
    return { left, still, moved: p.x !== x };
  });
  assert.ok(Math.abs(resumed.left - skills.frozen.saved) < .06, JSON.stringify(resumed));
  assert.deepEqual([resumed.still, resumed.moved], [true, true]);
  assert.deepEqual(errors, []);
  console.log("Ice Dungeon browser checks passed");
} finally {
  await browser?.close();
  server.kill();
}
