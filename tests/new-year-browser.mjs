// Plays the New Year Festival (Amatsu Field) in isolated browser pages: the native map, the sky that
// follows the battle clock, the countdown and its blessing, every boss in order with all its skills,
// the amulet that brings the rare samurai, the shrine maiden's gacha, the cards, the four companions,
// and a resumed battle.
// `node tests/new-year-browser.mjs schedule skills` runs only those parts.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { NEW_YEAR_CARDS } from "../ro-survivors-frontend-2026-12-02/extensions/new-year/cards.js";
import { NEW_YEAR, NEW_YEAR_SCRIPT } from "../ro-survivors-frontend-2026-12-02/extensions/new-year/index.js";

const repo = fileURLToPath(new URL("../", import.meta.url));
const results = new URL("../test-results/", import.meta.url);
await mkdir(results, { recursive: true });
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: repo });
const url = await new Promise((resolve, reject) => {
  let output = "";
  const timeout = setTimeout(() => reject(new Error("Local test server did not start")), 10000);
  server.stdout.on("data", data => {
    output += data;
    const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (match) { clearTimeout(timeout); resolve(match[0]); }
  });
  server.once("error", reject);
  server.once("exit", code => { if (code) reject(new Error(`Server exited: ${code}`)); });
});

// Test-only handles, added to the response in these isolated contexts only.
const hook = `
window.__roTest={OI,II,io,st,Pt,Yo,We,Ym,phases:aA,controls:festivalPanels.get("newyear"),owned:Jv,cosmeticsOf:dx,pets:Ln,petName:Aa,petTexts:vu,petHint:id=>$n[id].hint(S),itemName:kt,petFace:id=>Tt(Wo(id),1.5),charPanel:A3,save:io,openPanel:x9,translate:d,app:Es,getWorld:()=>W,close:cl,start:Zi,An,settle:Pc,
 Zt,cardName:jt,cardTip:rd,cardImage:Ca,socketCard:vb,cardScore:Wl,fit:Lh,affixes:ig,statsOf:K5,score:hl,hooks:ns,hud:()=>yt.update(),sources:sK,rollStage:We,
 hideGameover:()=>ve('gameover'),hideSplash:()=>Gt.hide(),
 // A solo run rolls for the rare boss when it starts: .3 is over the base 20%.
 async solo(...args){const random=Math.random;Math.random=()=>.3;try{return await Zi(...args);}finally{Math.random=random;}},
 make(job,id='new-year-test'){
  const c={...OI(job),id,name:'跨年測試',slot:0,job,look:{gender:'f',hair:1,hairColor:0,cloth:0},
   record:II(),createdAt:Date.now(),level:99,jobLevel:50};
  io(c);return st(id);
 }};`;
const source = await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
// Lets the cards' part choose the card roll, and the companions' part the egg roll.
const cardRoll = "o&&ge()<u&&";
assert.equal(source.split(cardRoll).length, 2);
const eggRoll = "ge()<un(!!e.def.boss)*c";
assert.equal(source.split(eggRoll).length, 2);
const main = source.replace(eggRoll, "(window.__roTest.eggRoll??ge())<un(!!e.def.boss)*c")
  .replace(cardRoll, "o&&(window.__roTest.cardRoll??ge())<u&&");
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const order = NEW_YEAR_SCRIPT.bosses.map(boss => boss.id);
const rare = NEW_YEAR_SCRIPT.rare.id;
const natives = [...new Set(NEW_YEAR_SCRIPT.waves.flatMap(wave => wave.pool))];
const shot = (page, name) => page.screenshot({ path: fileURLToPath(new URL(`new-year-${name}.png`, results)) });

const parts = {
  async schedule(page) {
    const report = await page.evaluate(async ({ natives, order }) => {
      const t = window.__roTest, index = t.We.findIndex(stage => stage.id === "newyear");
      if (index !== t.We.length - 1 || !t.We[index].season) throw Error("The festival must be a seasonal stage after the saved indices");
      const c = t.make("swordsman");
      if (!t.Ym(c, index).unlocked) throw Error("The festival should be open to every character");
      await t.solo(c, undefined, { ...t.An, bank: 1 }, "newyear");
      const w = t.getWorld(); await w.world3d.whenReady(); w.god = true;
      if (w.rareId || w.map.name !== "ama_fild01" || !w.walk || w.script.bgm !== "new_year") throw Error("Amatsu Field did not load");
      const [sx, sy] = w.script.start.map(cell => (cell + .5) * 32);
      if (Math.hypot(w.player.x - sx, w.player.y - sy) > 64) throw Error("The run did not start on the meadow");
      const announced = [], announce = w.events.onAnnounce;
      w.events.onAnnounce = text => { announced.push([Math.round(w.time), text]); return announce(text); };
      window.__run = seconds => { for (let tick = 0; tick < seconds * 20; tick++) { w.state = "playing"; w.tick(.05); } };
      const labels = { start: w.atmosphere.label() };
      if (w.atmosphere.lights.length !== 8) throw Error("The stone lanterns should light up at night");
      window.__run(140);
      const mobs = w.enemies.filter(e => !e.dead && !e.def.boss);
      const strays = [...new Set(mobs.map(e => e.def.id))].filter(id => !natives.includes(id));
      if (!mobs.length || strays.length) throw Error("Wrong regulars: " + strays);
      const strength = mobs.slice(0, 3).map(e => ({ id: e.def.id, hp: e.maxHp, damage: e.damage }));
      const seen = [];
      for (const id of order.slice(0, -1)) {
        for (let guard = 0; guard < 400 && !w.bosses.some(b => b.def.id === id); guard++) window.__run(1);
        const boss = w.bosses.find(b => b.def.id === id);
        if (!boss) throw Error("Boss never appeared: " + id);
        seen.push({ id, at: Math.round(w.time), hp: boss.maxHp });
        boss.hp = 0; w.killEnemy(boss);
      }
      while (w.time < 838) window.__run(.5);
      w.hp = Math.round(w.stats.maxHp * .3);
      Object.assign(window, { __w: w, __announced: announced, __seen: seen, __labels: labels, __strength: strength, __character: c });
      labels.eve = w.atmosphere.label();
      return { hp: w.hp / w.stats.maxHp };
    }, { natives, order });
    assert.ok(report.hp < .31);
    const midnight = await page.evaluate(() => {
      const w = window.__w;
      while (w.time < 840.1) window.__run(.05);
      const healed = w.hp / w.stats.maxHp, speed = w.buffValue("speed");
      window.__run(3);
      return { healed, speed, label: w.atmosphere.label(), mvp: w.bosses.map(b => b.def.id) };
    });
    assert.ok(midnight.healed > .55, JSON.stringify(midnight));
    assert.equal(midnight.speed, .12);
    assert.match(midnight.label, /^00:.*晴朗$/);
    assert.deepEqual(midnight.mvp, ["kasa"]);
    await page.evaluate(() => { const w = window.__w; for (let i = 0; i < 40; i++) { w.state = "playing"; w.tick(.05); w.renderWorld?.(); } });
    await page.evaluate(() => window.__roTest.app.render());
    await shot(page, "midnight");
    const end = await page.evaluate(mvpId => {
      const t = window.__roTest, w = window.__w;
      while (w.time < 962) window.__run(.5);
      const label = w.atmosphere.label();
      const mvp = w.bosses.find(b => b.def.id === mvpId);
      window.__seen.push({ id: mvpId, at: 840, hp: mvp.maxHp });
      // Fifteen seconds after the MVP falls the run is won and pays its balls out by itself.
      const before = { ...t.Pt().materials };
      mvp.hp = 0; w.killEnemy(mvp);
      window.__run(20);
      const balls = [...w.runBalls];
      const after = t.Pt().materials, gained = id => (after[id] ?? 0) - (before[id] ?? 0);
      const mvps = t.st(window.__character.id).mvpsDefeated ?? [];
      return { label, balls, gained: [gained(14712), gained(14408)], mvps, seen: window.__seen, labels: window.__labels, strength: window.__strength, announced: window.__announced };
    }, order.at(-1));
    assert.deepEqual(end.seen.map(boss => boss.id), order);
    assert.deepEqual(end.balls, [6, 6, 6, 6, 7]);
    assert.deepEqual(end.gained, [4, 1]);
    assert.ok(end.mvps.includes(order.at(-1)));
    assert.match(end.labels.start, /^18:00/); assert.match(end.labels.eve, /^23:5/); assert.match(end.label, /^06:5/);
    const count = end.announced.filter(([, text]) => /^\d+！$/.test(text)).map(([, text]) => parseInt(text));
    assert.deepEqual(count, [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    assert.ok(end.announced.some(([at, text]) => at === 840 && text.startsWith("新年快樂")));
    assert.ok(end.announced.some(([at, text]) => at === 960 && text.includes("曙光")));
    return { midnight, ...end };
  },

  // A battle saved after midnight keeps its hour and does not count down again.
  async resume(page) {
    const report = await page.evaluate(async () => {
      const t = window.__roTest, c = t.make("swordsman", "new-year-resume");
      await t.solo(c, undefined, { ...t.An, bank: 1 }, "newyear");
      let w = t.getWorld(); await w.world3d.whenReady(); w.god = true;
      const run = seconds => { for (let tick = 0; tick < seconds * 20; tick++) { w.state = "playing"; w.tick(.05); } };
      run(1);
      w.time = 700; w.waveTime = 700; w.nextBoss = 4;
      run(1);
      const saved = structuredClone(w.snapshot());
      saved.time = 850;
      t.close(); t.hideGameover();
      await t.solo(t.st(c.id), saved, saved.difficulty, "newyear");
      w = t.getWorld(); await w.world3d.whenReady(); w.god = true;
      const announced = [], announce = w.events.onAnnounce;
      w.events.onAnnounce = text => { announced.push(text); return announce(text); };
      run(2);
      return { label: w.atmosphere.label(), time: w.time, announced };
    });
    assert.match(report.label, /^00:/);
    assert.ok(!report.announced.some(text => text.startsWith("新年快樂")), JSON.stringify(report.announced));
    return report;
  },

  async skills(page) {
    return page.evaluate(async order => {
      const t = window.__roTest, c = t.make("swordsman", "new-year-skills");
      await t.solo(c, undefined, { ...t.An, bank: 1 }, "newyear");
      const w = t.getWorld(); await w.world3d.whenReady(); w.god = true;
      const tick = () => { w.state = "playing"; w.tick(.05); for (const e of w.enemies) if (!e.dead && !e.def.boss) { e.hp = 0; w.killEnemy(e); } };
      const result = {};
      w.rareBossDown = () => {}; // no arrival while the bosses are swapped
      for (const id of order) {
        for (const b of w.bosses) if (!b.dead) { b.hp = 0; w.killEnemy(b); }
        for (let i = 0; i < 20; i++) tick();
        const [x, y] = w.walk.nearestWalkable(w.player.x + 120, w.player.y), boss = w.spawnBoss(id, x, y);
        for (let i = 0; i < 2; i++) tick();
        const brain = w.bossBrains.get(boss), names = brain.skills.map(skill => skill.name), phases = t.phases(w, id), casts = new Set(), cast = brain.cast;
        brain.cast = function (game, index, target) { casts.add(index >= 0 ? names[index] : phases[-1 - index].name); return cast.call(this, game, index, target); };
        const hold = () => { w.player.x = x - 120; w.player.y = y; tick(); };
        for (let i = 0; i < 20 * 240 && names.some(name => !casts.has(name)); i++) { boss.hp = boss.maxHp; hold(); }
        for (const phase of phases) {
          // Tier 4 bosses hold at half HP until their fury burst ends, as damage would leave them.
          if (phase.at < .5 && !boss.tierFury) {
            boss.hp = Math.floor(boss.maxHp / 2);
            for (let i = 0; i < 40; i++) hold();
            if (!boss.tierFury) throw Error(id + " never entered its tier 4 fury");
          }
          boss.hp = boss.maxHp * phase.at * .98;
          for (let i = 0; i < 20 * 20 && !casts.has(phase.name); i++) hold();
        }
        const missing = [...names, ...phases.map(phase => phase.name)].filter(name => !casts.has(name));
        if (missing.length) throw Error(`${id} never cast: ${missing}`);
        const untranslated = [...casts].filter(name => t.translate(name) === name);
        if (untranslated.length) throw Error("No translation: " + untranslated);
        result[id] = { name: t.translate(boss.def.name), skills: names.length, phases: phases.length };
      }
      return result;
    }, [...order, rare]);
  },

  // The amulet brings the samurai after the firebird, with its ritual, its firelocks and its capsule.
  async rare(page) {
    const report = await page.evaluate(async () => {
      const t = window.__roTest, c = t.make("swordsman", "new-year-rare");
      t.Yo({ ...t.Pt(), materials: { ...t.Pt().materials, 12311: 20, 6499: 0, 22891: 0 } });
      t.controls.craft(6, 1);
      if (t.Pt().materials[6499] !== 1 || t.Pt().materials[12311] !== 0) throw Error("Crafting an amulet went wrong");
      let refused = false; try { t.controls.craft(6, 1); } catch { refused = true; }
      if (!refused) throw Error("An amulet was crafted without fragments");
      t.controls.light(true);
      await t.solo(c, undefined, { ...t.An, bank: 1 }, "newyear");
      const w = t.getWorld(); await w.world3d.whenReady(); w.god = true;
      if (w.rareId !== "incantation_samurai" || t.Pt().materials[6499]) throw Error("The amulet did not bring the samurai");
      const announced = [], announce = w.events.onAnnounce;
      w.events.onAnnounce = text => { announced.push(text); return announce(text); };
      const run = secs => { for (let i = 0; i < secs * 20; i++) { w.state = "playing"; w.tick(.05); } };
      w.time = 838; w.waveTime = 838; w.nextBoss = 4; run(4);
      const kasa = w.bosses.find(b => b.def.id === "kasa");
      if (!kasa) throw Error("The firebird never came");
      kasa.hp = 0; w.killEnemy(kasa);
      let samurai = null, omen = 0;
      for (let guard = 0; guard < 600 && !samurai; guard++) {
        run(.05); omen = Math.max(omen, w.atmosphere.omen);
        if (guard === 60) { w.renderWorld?.(); t.app.render(); window.__omen = document.querySelector("canvas")?.width; }
        samurai = w.bosses.find(b => !b.dead && b.def.id === "incantation_samurai");
      }
      if (!samurai || omen < .5) throw Error("The samurai never came: " + omen);
      const saved = structuredClone(w.snapshot()).festivalRare;
      let firelocks = 0;
      for (let i = 0; i < 20 * 90 && !firelocks; i++) { samurai.hp = samurai.maxHp; run(.05); firelocks = w.enemies.filter(e => !e.dead && e.def.id === "antique_firelock").length; }
      Object.assign(window, { __w: w, __samurai: samurai, __run: run });
      return { omen, firelocks, hp: samurai.maxHp, saved: Number.isFinite(saved?.at) && !!saved.position, announced };
    });
    assert.ok(report.firelocks > 0 && report.saved);
    for (const text of ["怨靈之刃緩緩出鞘……", "元靈武士登場了！"]) assert.ok(report.announced.includes(text), JSON.stringify(report.announced));
    await page.evaluate(() => { window.__w.renderWorld?.(); window.__roTest.app.render(); });
    await shot(page, "samurai");
    Object.assign(report, await page.evaluate(() => {
      const t = window.__roTest, w = window.__w;
      window.__samurai.hp = 0; w.killEnemy(window.__samurai);
      const balls = [...w.runBalls];
      window.__run(20); // the run is won and pays out by itself
      return { balls, capsules: t.Pt().materials[22891] };
    }));
    assert.deepEqual(report.balls, [7, 8]); assert.equal(report.capsules, 1);
    return report;
  },

  async gacha(page) {
    const report = await page.evaluate(async ({ balls, cards }) => {
      const t = window.__roTest;
      t.Yo({ ...t.Pt(), materials: { ...t.Pt().materials, 14712: 36, 14408: 27, 22891: 18, 12311: 0, 12018: 0, 7023: 0 } });
      const out = {};
      for (const { index, item, fragment } of balls) {
        const got = [], total = t.Pt().materials[item];
        for (let i = 0; i < total / 9; i++) got.push(...t.controls.roll(index, 9).got);
        const pool = new Set(t.cosmeticsOf(index)), m = t.Pt().materials;
        if (got.some(g => g.kind === "card" ? !cards[index].includes(g.id) : g.kind !== "cosmetic" || !pool.has(g.id))) throw Error("Outside the collection: " + JSON.stringify(got));
        if (m[item] || m[fragment] !== got.filter(g => g.dup).length) throw Error("Balls or fragments do not add up");
        out[index] = { looks: pool.size, owned: [...pool].filter(id => t.owned().has(id)).length };
      }
      return out;
    }, { balls: NEW_YEAR.balls, cards: NEW_YEAR.ballCards });
    assert.deepEqual(Object.values(report).map(ball => ball.looks), [9, 6, 3]);
    for (const ball of Object.values(report)) assert.ok(ball.owned >= Math.floor(ball.looks * .5), JSON.stringify(report));
    // The panel lists only these three balls and the amulet, under its own title.
    report.panel = await page.evaluate(panel => {
      const t = window.__roTest, q = selector => document.querySelector(selector);
      t.Yo({ ...t.Pt(), materials: { ...t.Pt().materials, 14712: 9, 14408: 2, 22891: 1, 12311: 45 } });
      t.openPanel(t.controls, () => {}, "gacha", panel);
      return { balls: document.querySelectorAll("#fe-gacha .gc-ball").length, head: q("#festival .fe-head").textContent,
        charm: q('#festival .tab-btn[data-fe="inc"]').classList.contains("hidden") ? null : q('#festival .tab-btn[data-fe="inc"]').textContent, theme: q("#festival .festival-window").dataset.festival,
        xmas: q("#festival .festival-window").classList.contains("xmas") };
    }, NEW_YEAR.panel);
    assert.deepEqual(report.panel, { balls: 3, head: "天津跨年祭跨年季 · 天津町", charm: "御守", theme: "new-year", xmas: false });
    await page.waitForTimeout(600);
    await shot(page, "panel");
    await page.locator('#fe-gacha [data-open="6"][data-n="9"]').click();
    await page.waitForTimeout(4500);
    await shot(page, "roll");
    await page.evaluate(() => { document.querySelector("#fe-reveal").click(); document.querySelector('#festival .tab-btn[data-fe="col"]').click(); });
    await page.waitForTimeout(1500);
    await shot(page, "collection");
    await page.evaluate(() => document.querySelector('#festival .tab-btn[data-fe="inc"]').click());
    await page.waitForTimeout(400);
    await shot(page, "amulet");
    return report;
  },

  // Every egg through a real kill, the settlement that hatches it, and a run with each companion.
  async pets(page) {
    const report = await page.evaluate(async pets => {
      const t = window.__roTest, c = t.make("swordsman", "new-year-pets"), out = {};
      const enter = async pet => {
        t.save({ ...t.st(c.id), pet });
        await t.solo(t.st(c.id), undefined, { ...t.An, bank: 1 }, "newyear");
        const w = t.getWorld(); await w.world3d.whenReady(); w.god = true;
        return w;
      };
      const run = (w, seconds) => { for (let tick = 0; tick < seconds * 20; tick++) { w.state = "playing"; w.tick(.05); } };
      const kill = (w, id) => { const boss = w.spawnBoss(id, w.player.x + 150, w.player.y); boss.hp = 0; w.killEnemy(boss); };
      const eggs = w => w.pickups.filter(p => p.kind === "egg" && !p.dead).map(p => p.ref);
      let w = await enter(null);
      const plain = { ...w.stats };
      run(w, 1);
      // An unlucky roll drops nothing, and Tengu has no companion.
      t.eggRoll = 1; for (const { id } of pets) kill(w, id);
      t.eggRoll = 0; kill(w, "tengu");
      if (eggs(w).length) throw Error("Eggs that should not drop: " + eggs(w));
      t.eggRoll = .0099999;
      for (const { id, egg } of pets) {
        kill(w, id); kill(w, id);
        if (String(eggs(w)) !== String(egg)) throw Error(`${id} dropped ${eggs(w)}`);
        const pickup = w.pickups.find(p => p.kind === "egg" && !p.dead);
        w.collect(pickup); pickup.dead = true;
      }
      if (Object.keys(t.pets().pets).length) throw Error("Hatched before the settlement");
      out.eggs = [...w.runEggs];
      t.settle(true); t.close(); t.hideGameover();
      for (const { id, egg } of pets) {
        const intimacy = t.pets().pets[id]?.intimacy;
        w = await enter(id);
        const start = w.pet.x;
        w.spawn = () => {}; w.player.x += 130; run(w, 2);
        const kept = w.stats, gained = Object.keys(kept).filter(key => typeof kept[key] === "number" && Math.abs(kept[key] - plain[key]) > 1e-9);
        out[id] = { intimacy, name: t.petName(id), egg: t.itemName(egg), hint: t.petHint(id), texts: t.petTexts(id, 1), gained,
          face: !!t.petFace(id), height: Math.round(w.pet.sprite.texture.height * w.pet.sprite.scale.y),
          follows: w.pet.x > start + 60 && Math.hypot(w.player.x - w.pet.x, w.player.y - w.pet.y) < 90, owned: w.noEgg.has(id) };
        w.renderWorld?.(); t.app.render();
        if (id !== pets.at(-1).id) { t.close(); t.hideGameover(); }
      }
      return out;
    }, NEW_YEAR.pets.map(({ id, egg }) => ({ id, egg })));
    await shot(page, "pet-samurai");
    const names = { miyabi_ningyo: "米雅畢", shinobi: "火忍西怒畢", event_ricecake: "麻糬", incantation_samurai: "元靈武士" };
    assert.deepEqual(report.eggs, NEW_YEAR.pets.map(pet => pet.egg));
    for (const { id, bonuses } of NEW_YEAR.pets) {
      const pet = report[id];
      assert.equal(pet.intimacy, 250, id); assert.equal(pet.name, names[id]); assert.equal(pet.egg, names[id] + "寵物蛋");
      assert.equal(pet.hint, `在天津跨年祭擊敗${names[id]}，有 1% 基礎機率掉落寵物蛋。`);
      assert.equal(pet.texts.length, bonuses.length); assert.ok(pet.gained.length >= bonuses.length, JSON.stringify(pet));
      assert.ok(pet.follows && pet.owned && pet.face, JSON.stringify(pet));
      assert.ok(pet.height > 50 && pet.height < 130, `${id}: ${pet.height}`);
    }
    // The companions' panel, on the samurai.
    await page.evaluate(() => { const t = window.__roTest; t.close(); t.hideGameover(); t.charPanel("new-year-pets"); });
    await page.locator('#charpanel [data-tab="pets"]').click();
    await page.locator('#cp-pets [data-pet="incantation_samurai"]').click();
    await page.locator("#cp-pet-detail .pet-portrait img").evaluate(img => img.decode());
    await shot(page, "pets-panel");
    return report;
  },

  // The cards in the real game (docs/new-year-cards.md): names, drops, capsules, sockets and each effect.
  async cards(page) {
    const report = await page.evaluate(async ({ cards, natives, order, lists }) => {
      const t = window.__roTest, random = Math.random, out = {};
      out.names = {};
      for (const id of [...Object.values(cards), 4287]) {
        const art = new Image(); art.src = t.cardImage(id); await art.decode();
        out.names[id] = [t.cardName(id), t.Zt[id].tier, art.naturalWidth, art.naturalHeight, !!t.Zt[id].uniquePerCharacter];
      }
      // One opening with a sure card roll, then one without.
      t.Yo({ ...t.Pt(), materials: { ...t.Pt().materials, 14712: 5, 14408: 2, 22891: 2 } });
      out.balls = {};
      for (const [index, list] of Object.entries(lists)) {
        const drawn = [];
        for (let i = 0; i < list.length; i++) {
          let first = true;
          Math.random = () => first ? (first = false, 0) : (i + .5) / list.length;
          try { drawn.push(...t.controls.roll(Number(index), 1).got); } finally { Math.random = random; }
        }
        out.balls[index] = drawn.map(({ kind, id }) => kind === "card" ? id : kind);
        Math.random = () => .021;
        try { out.balls[index].push(t.controls.roll(Number(index), 1).got[0].kind); } finally { Math.random = random; }
      }
      const stage = t.We.findIndex(s => s.id === "newyear");
      out.wiki = Object.fromEntries([...Object.values(cards), 4287].map(id => [id, t.sources().get(id)?.filter(row => row.stage === stage).map(row => row.ball ?? row.mob)]));

      // Sockets: two copies stack, except Kasa and the samurai. +9 shoes help the Firelock card.
      const items = { weapon: 1105, armor: 2303, shield: 2103, garment: 2503, shoes: 2404, headgear: 2255, accessory: 2607 };
      const wear = { headgear: "head_top", accessory: "acc1" };
      const sheet = (id, copies = 1, refine = 0) => {
        const { compound } = t.Zt[id], slot = wear[compound] ?? compound, item = items[compound];
        const gear = { ...t.fit(item, t.affixes(item, 4)), quality: 4, tier: 4, refine, affixes: [] };
        const hero = { ...t.OI("knight"), job: "knight", inventory: [gear], equipped: { [slot]: gear.uid }, cards: { [id]: copies } };
        const base = t.statsOf(hero), points = t.score(hero);
        for (let i = 0; i < copies; i++) { const error = t.socketCard(hero, gear.uid, i, id); if (error) throw Error(error); }
        const s = t.statsOf(hero), n = v => Math.round(v * 1e4) / 1e4;
        return { gs: t.score(hero) - points, one: t.cardScore(id, "knight"), ext: Object.fromEntries(Object.entries(s.ext).map(([k, v]) => [k, n(v)])),
          plain: Object.fromEntries(["agi", "int", "luk", "armor", "flee", "potionMult"].map(k => [k, n(s[k] - base[k])]).filter(([, v]) => v)), hp: n(s.maxHp - base.maxHp), damage: n(s.damageMult / base.damageMult) };
      };
      out.sheets = Object.fromEntries(Object.values(cards).map(id => [id, [sheet(id), sheet(id, 2)]]));
      out.refined = [8, 9].map(refine => sheet(4160, 2, refine).ext.xmasRangedPhysicalDamage);

      const c = t.make("knight", "new-year-cards");
      await t.solo(c, undefined, { ...t.An, bank: 1 }, "newyear");
      const g = t.getWorld();
      await g.world3d.whenReady();
      g.god = true; g.spawnHold = true;
      // Keep the stats set below: battles work the sheet out again now and then.
      g.recomputeStats = () => {};
      const p = g.player, ext = g.stats.ext, n = v => Math.round(v * 1e3) / 1e3;
      const spawn = (id, x, y = 0) => { const e = g.spawnEnemy(id, 1, false, { x: p.x + x, y: p.y + y }); e.hp = e.maxHp = 1e7; e.hiddenUntil = 0; return e; };
      const clear = () => { for (const e of g.enemies) e.dead = e.removed = true; g.enemies.length = 0; g.rebuildGrid(); };
      const run = () => { for (const job of g.scheduled.splice(0)) job.fn(); };
      const roll = ids => ids.flatMap(id => { const before = g.pickups.length; g.forceKill(g.spawnEnemy(id, 1, false, { x: p.x + 90, y: p.y }));
        return g.pickups.slice(before).filter(item => item.kind === "card").map(item => (item.dead = true, [id, item.ref])); });
      window.__roTest.cardRoll = .00099;
      out.drops = Object.fromEntries(roll(natives));
      window.__roTest.cardRoll = 0; out.bossDrops = roll(order.filter(id => id !== "kasa"));
      window.__roTest.cardRoll = .99; out.misses = roll(natives);
      delete window.__roTest.cardRoll;

      // Damage dealt.
      clear(); g.hitElementMult = () => 1;
      const dummy = spawn("karakasa", 60); g.rebuildGrid();
      const hit = src => { const hp = dummy.hp; g.damageEnemy(dummy, 1000, { src, final: false, bossTaken: true, noCrit: true }); return hp - dummy.hp; };
      // The product of the game's own damage hooks: a real hit also rolls a random spread.
      const ratio = (key, value, src) => {
        const mult = () => t.hooks.damageMult.reduce((product, hook) => product * hook(g, dummy, { src }), 1);
        const before = mult(); ext[key] = value; const after = mult(); delete ext[key];
        return Math.round(after / before * 100) / 100;
      };
      out.melee = Object.fromEntries(["bash", "atk_sword", "tornado_kick", "atk_bow", "coldbolt", "arcane_shot"].map(src => [src, ratio("newYearMeleeDamage", .08, src)]));
      out.ice = Object.fromEntries(["coldbolt", "frost_diver", "frost_nova", "storm_gust", "firebolt", "bash"].map(src => [src, ratio("newYearIceDamage", .06, src)]));
      // Blazer: three seconds of fire. Kasa: Lv 5 Fire Bolt that follows MATK and not ATK.
      dummy.burnUntil = 0; ext.newYearBurnChance = 1; Object.assign(g.stats, { atk: 100, matk: 300, dotDmg: 0 }); hit("bash"); delete ext.newYearBurnChance;
      out.burn = [n(dummy.burnUntil - g.time), n(dummy.burnDps)];
      dummy.burnUntil = 0;
      // Skills read the power the sheet worked out from ATK and MATK.
      const bolt = (atk, magic) => { Object.assign(g.stats, { atk, powerMelee: atk, powerRanged: atk, powerMagic: magic }); g.scheduled.length = 0; ext.newYearBoltChance = 1; hit("bash"); delete ext.newYearBoltChance;
        const start = dummy.hp; for (let i = 0; i < 6; i++) run(); return start - dummy.hp; };
      Math.random = () => .5; const crit = g.stats.critChance; g.stats.critChance = -10;
      try { out.bolt = [bolt(1, 1), bolt(9, 1), bolt(1, 5)]; } finally { Math.random = random; g.stats.critChance = crit; }

      // Damage taken.
      clear(); g.god = false; g.pickShieldUntil = 0;
      Object.assign(g.stats, { maxHp: 1000, flee: 0, armor: 0, damageReduction: 0, def: 0, revives: 0, regen: 0, regenStill: 0, regenMoving: 0, regen5: 0 });
      const receive = (from, magic) => { g.hp = 900; g.hurtPlayer(100, from, false, magic); return 900 - g.hp; };
      const mob = spawn("increase_soil", 300), mini = spawn("tengu", 300);
      const taken = () => [receive(mob), receive(mini), receive(mini, true)];
      out.guard = [taken()]; ext.newYearBossGuard = .05; out.guard.push(taken()); delete ext.newYearBossGuard;
      // The Firelock's shot lands, except on the open umbrella.
      const shooter = spawn("antique_firelock", 120); shooter.damage = 100;
      const shoot = () => { g.hp = 900; const before = g.fx.length; g.enemyArrow(shooter, p.x, p.y, 900, 400, shooter.def.ranged.fx); const [shot] = g.fx.slice(before);
        for (let i = 0; i < 60 && !shot.update(16); i++); return 900 - g.hp; };
      out.umbrella = [shoot()]; ext.newYearUmbrella = 1; g.newYearUmbrellaAt = 0;
      out.umbrella.push(shoot(), n(g.newYearUmbrellaAt - g.time), shoot()); delete ext.newYearUmbrella;
      // Shinobi: physical hits only.
      ext.newYearCloakChance = 1; g.hiddenUntil = 0; receive(mob, true); out.cloak = [g.hiddenUntil > g.time]; receive(mob);
      out.cloak.push(n(g.hiddenUntil - g.time), n(g.newYearCloakAt - g.time)); delete ext.newYearCloakChance; g.hiddenUntil = 0;
      // Tengu: meat makes you run.
      clear(); ext.newYearMeatSpeed = .1;
      const pace = () => { const x = p.x; g.keys.clear(); g.keys.add("d"); for (let i = 0; i < 6; i++) g.tick(1 / 60); g.keys.clear(); return p.x - x; };
      const [x, y] = [p.x, p.y], slow = pace(); [p.x, p.y] = [x, y];
      g.dropMeat(p.x, p.y, .2); const meat = g.pickups.at(-1); g.collect(meat);
      out.tengu = [n(g.newYearMeatUntil - g.time), Math.round(pace() / slow * 100) / 100]; delete ext.newYearMeatSpeed; [p.x, p.y] = [x, y];

      // The samurai: recovery stops, meat still heals, 3% goes every ten seconds, and it can be the last of you.
      const live = seconds => { for (let i = 0; i < seconds * 60; i++) { g.spawnHold = true; clear(); g.tick(1 / 60); } };
      Object.assign(g.stats, { maxHp: 1000, regen: 10 }); g.pickups.length = 0; g.hp = 500; live(2); out.regen = [g.hp > 510];
      ext.newYearCurse = .03; g.newYearCurseAt = null; g.hp = 500; live(9.9); out.regen.push(Math.round(g.hp)); live(.2); out.regen.push(Math.round(g.hp));
      g.healPlayer(100); out.regen.push(Math.round(g.hp));
      t.hud(); out.icons = [...document.querySelectorAll("#card-cooldowns [data-card-cooldown]")].map(el => [el.dataset.cardCooldown, el.textContent]);
      out.saved = JSON.parse(JSON.stringify(g.snapshot())).newYearCardState;
      g.stats.revives = 1; g.revivesUsed = 0; g.hp = 20; live(10.1); out.revived = [p.dead, Math.round(g.hp)];
      g.hp = 20; live(10.1); out.fell = [p.dead, g.hp];
      return out;
    }, { cards: NEW_YEAR_CARDS, natives, order, lists: NEW_YEAR.ballCards });
    const names = { 4286: "傘妖", 4231: "米糕", 4175: "牛蛙", 4215: "火焰妖", 4160: "武士火槍兵", 4208: "米雅畢", 4230: "火忍西怒畢", 4282: "天狗", 95103: "麻糬", 4431: "火鳥", 4263: "元靈武士" };
    for (const [id, name] of Object.entries(names)) assert.deepEqual(report.names[id], [name + "卡片", 4, 300, 400, id === "4431" || id === "4263"], id);
    assert.deepEqual(report.balls, { 6: [4208, 4230, 4282, 95103, "cosmetic"], 7: [4431, "cosmetic"], 8: [4263, "cosmetic"] });
    for (const [monster, id] of Object.entries(NEW_YEAR_CARDS)) assert.ok(report.wiki[id]?.includes(NEW_YEAR.ballBosses[monster] ?? monster), `${id}: ${JSON.stringify(report.wiki[id])}`);
    assert.ok(report.wiki[4287]?.includes("amatsu_kapha"));
    assert.deepEqual(report.drops, { karakasa: 4286, increase_soil: 4231, poison_toad: 4175, blazzer: 4215, antique_firelock: 4160, amatsu_kapha: 4287 });
    assert.deepEqual([report.bossDrops, report.misses], [[], []]);
    for (const [id, [one, two]] of Object.entries(report.sheets)) {
      const unique = id === "4431" || id === "4263";
      assert.ok(one.one > 0, id); assert.equal(one.gs, one.one, id); assert.equal(two.gs, one.one * (unique ? 1 : 2), id);
      for (const [key, value] of Object.entries(one.ext)) assert.ok(Math.abs(two.ext[key] - value * (unique ? 1 : 2)) < 1e-6, `${id} ${key}`);
    }
    assert.deepEqual(report.refined, [.16, .2]);
    assert.deepEqual(report.melee, { bash: 1.08, atk_sword: 1.08, tornado_kick: 1.08, atk_bow: 1, coldbolt: 1, arcane_shot: 1 });
    assert.deepEqual(report.ice, { coldbolt: 1.06, frost_diver: 1.06, frost_nova: 1.06, storm_gust: 1.06, firebolt: 1, bash: 1 });
    assert.deepEqual(report.burn, [3, 150]);
    const [bolt, strong, wise] = report.bolt;
    assert.ok(bolt > 0 && Math.abs(strong / bolt - 1) < .25 && wise / bolt > 4, JSON.stringify(report.bolt));
    assert.deepEqual(report.guard, [[100, 100, 100], [100, 95, 95]]);
    assert.deepEqual(report.umbrella, [100, 0, 10, 100]);
    assert.deepEqual(report.cloak, [false, 2, 15]);
    assert.deepEqual(report.tengu, [5, 1.1]);
    assert.deepEqual(report.regen, [true, 500, 470, 570]);
    assert.ok(report.icons.some(([id, text]) => id === "4263" && /s$/.test(text)), JSON.stringify(report.icons));
    assert.ok(report.saved.newYearCurseAt > 0 && report.saved.newYearCurseAt <= 10);
    assert.deepEqual(report.revived, [false, 1000]);
    assert.deepEqual(report.fell, [true, 0]);
    // Every card's tooltip on one sheet.
    await page.evaluate(async ids => {
      const sheet = document.createElement("div");
      sheet.style.cssText = "position:fixed;inset:0;z-index:99999;background:#dfe6f2;color:#223;display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:14px;font-size:13px;overflow:auto";
      sheet.innerHTML = ids.map(id => `<div>${window.__roTest.cardTip(id)}</div>`).join("");
      document.body.append(sheet);
      await Promise.all([...sheet.querySelectorAll("img")].map(img => img.decode()));
    }, [...Object.values(NEW_YEAR_CARDS), 4287]);
    await shot(page, "cards");
    return report;
  },
};

const chosen = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(parts);
let browser;
try {
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true, args: ["--enable-unsafe-swiftshader"] });
  const report = {};
  // Each part has its own storage, so they can run side by side.
  const outcomes = await Promise.allSettled(chosen.map(async name => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", locale: "zh-TW" });
    const page = await context.newPage(), errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__roTest && !document.querySelector("#sp-play").disabled, undefined, { timeout: 120000 });
    await page.evaluate(() => { window.__roTest.app.ticker.stop(); window.__roTest.hideSplash(); });
    try { report[name] = await parts[name](page); }
    catch (error) { error.message = `[${name}] ${error.message}; page errors: ${JSON.stringify(errors.slice(0, 3))}`; throw error; }
    assert.deepEqual(errors, [], name);
    console.log(`${name}:`, JSON.stringify(report[name]).slice(0, 1500));
    await context.close();
  }));
  await writeFile(new URL("new-year-browser.json", results), JSON.stringify(report, null, 2));
  const failed = outcomes.filter(outcome => outcome.status === "rejected");
  for (const { reason } of failed) console.error(reason);
  assert.equal(failed.length, 0, `${failed.length} of ${chosen.length} parts failed`);
  console.log("New Year Festival: OK");
} finally {
  await browser?.close(); server.kill("SIGTERM");
}
