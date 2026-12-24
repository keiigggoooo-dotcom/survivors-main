// A party larger than an ordinary one climbs down a large expedition through a local
// battle service: Abyss Lake, or the abbey with `abbey_03` as the argument.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createPartyServer } from "../server/party-server.mjs";
import { townRealtimeFixture } from "./fixtures/town-realtime.mjs";

const stageId = process.argv[2] ?? "abyss_03";
const raid = {
  abyss_03: { title: "大型遠征・深淵湖地下洞穴", bosses: ["acidus", "hydrolancer", "detale"], arrival: [385.5, 265.5], final: { skill: "Terror del dragón", factor: 2, pushes: true } },
  abbey_03: { title: "大型遠征・無名島修道院", bosses: ["necromancer", "fallen_bishop", "beelzebub"], arrival: [580.5, 204.5], final: { skill: "Golpe de pulsos", factor: 8 } },
}[stageId];
const root = new URL("../", import.meta.url), site = new URL("ro-survivors-frontend-2026-12-02/", root);
const output = fileURLToPath(new URL(stageId === "abyss_03" ? "test-results/abyss/" : "test-results/abbey/", root));
await mkdir(output, { recursive: true });
const main = await readFile(new URL("build/main-B5fPZH1M.js", site), "utf8");
const town = JSON.parse(await readFile(new URL("standalone-town-config.json", site), "utf8"));
town.chatRelay = { enabled: false };
const bus = await townRealtimeFixture(), battle = createPartyServer();
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0", "--party-server", await battle.listen()], { cwd: fileURLToPath(root) });
const errors = [], pages = [];
let browser;

const hook = `
Be.fpsCap = true; Be.fpsLimit = 24;
window.raidTest = {
  world: () => W,
  dungeons: () => ce.npcs.find(npc => npc.id === "event").onTalk(),
  stored: () => st(window.fixtureId),
  make(name, job) {
    window.fixtureId = crypto.randomUUID();
    io({ ...OI(job), id: window.fixtureId, name, slot: 0, job, look: { gender: "m", hair: 1, hairColor: 0, cloth: 0 },
      record: II(), createdAt: Date.now(), level: 76, jobLevel: 50, mvpsDefeated: [] });
    window.dispatchEvent(new Event("ro-local-save-imported"));
  },
};`;
const act = (page, id) => page.locator(`[data-party-action="${id}"]`);
const all = (fn, value) => Promise.all(pages.map(page => page.waitForFunction(fn, value, { timeout: 20000 })));
const each = (fn, value) => Promise.all(pages.map(page => page.evaluate(fn, value)));

async function player(url, name, job, phone) {
  const page = await browser.newPage({ locale: "zh-TW", viewport: phone ?? { width: 1000, height: 760 },
    ...(phone ? { hasTouch: true, isMobile: true, screen: phone } : {}), serviceWorkers: "block" });
  pages.push(page);
  await page.context().grantPermissions(["local-network-access"]);
  page.on("pageerror", error => { errors.push(error.message); console.error(name, error); });
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  await page.route("**/standalone-town-config.json", route => route.fulfill({ json: town }));
  await page.route("**/vendor/supabase-client.js", route => route.fulfill({ contentType: "text/javascript", body: bus.vendorSource }));
  await page.route(url, async route => {
    const response = await route.fetch(), headers = { ...response.headers() };
    headers["content-security-policy"] = headers["content-security-policy"].replace("connect-src 'self'", `connect-src 'self' ${bus.address}`);
    await route.fulfill({ response, headers });
  });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator("#sp-play").click({ timeout: 90000 });
  await page.locator("#charselect:not(.hidden)").waitFor();
  await page.evaluate(args => window.raidTest.make(...args), [name, job]);
  await page.locator("#btn-town").click();
  await page.locator('#south-gate-town[data-connection="online"]').waitFor({ timeout: 60000 });
  await page.locator("#loading").waitFor({ state: "hidden", timeout: 60000 });
  return page;
}
async function open(page) {
  if (!await page.locator(".standalone-party").isVisible()) await page.locator("#town-party").click();
  await page.locator(".standalone-party").waitFor();
}

try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Game did not start")), 10000);
    server.stdout.on("data", data => {
      const match = String(data).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.once("error", reject);
  });
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), args: ["--enable-unsafe-swiftshader",
    "--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets", "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
  await player(url, "深淵隊長", "swordsman");
  await Promise.all([["深淵補師", "acolyte"], ["深淵法師", "mage", { width: 390, height: 844 }],
    ["深淵弓手", "archer", { width: 844, height: 390 }]].map(args => player(url, ...args)));
  const [leader, healer, mage] = pages;
  await open(leader);
  await act(leader, "create").click();
  await leader.locator(".party-members").waitFor();
  const code = await leader.locator("#party-current-code").inputValue();
  // Four gather while the party still points at an ordinary expedition.
  for (const page of pages.slice(1)) {
    await open(page);
    if (!await page.locator(".party-more").evaluate(el => el.open)) await page.locator(".party-more summary").click();
    // Opening the fold draws the window again, which can swallow a code typed in the same instant.
    while (await page.locator("#party-room-code").inputValue() !== code) {
      await page.locator("#party-room-code").fill(code);
      await page.waitForTimeout(150);
    }
    await act(page, "join").click();
    await page.locator(".party-members").waitFor();
  }
  const [leaderNote] = await Promise.all([leader, mage].map(async page => {
    await open(page);
    const note = page.locator(".standalone-party [role=status]").filter({ hasText: "超過三人只能前往大型遠征" });
    await note.waitFor();
    assert.equal(await page.locator(".party-members li").count(), 4, "no empty rows");
    assert.equal(await act(page, "ready").isDisabled(), true);
    assert.equal(await page.locator("#town-party").textContent(), "組隊 4/5");
    await page.screenshot({ path: output + (page === mage ? "party-of-four-phone.png" : "party-of-four.png") });
    return note.textContent();
  }));
  assert.match(leaderNote, /請由隊長改選大型遠征/);
  assert.equal(await act(leader, "start").isDisabled(), true);
  await act(leader, "trip").filter({ hasText: "選擇大型遠征" }).click();
  // The window opens on the large expedition; the other party hunts are closed.
  await leader.locator('#sd-list .sel[data-stage="abyss_03"]').waitFor();
  await leader.locator('#sd-list [data-stage="shared_boss"]').click();
  await leader.locator('#sd-list [data-stage="shared_boss"] .stg-state').filter({ hasText: "最多 3 人" }).waitFor();
  assert.equal(await leader.locator("#sd-go").isDisabled(), true);
  await leader.screenshot({ path: output + "party-of-four-dungeons.png" });
  await leader.locator(`#sd-list [data-stage="${stageId}"]`).click();
  await leader.locator("#sd-detail").filter({ hasText: "五人強度" }).waitFor();
  assert.equal(await leader.locator("#sd-detail [data-raid-tank]").count(), 0);
  await leader.locator('#sd-detail [data-raid-raid="3"]').click();
  assert.match(await leader.locator('#sd-detail [data-out="raid"]').textContent(), /經驗增加/);
  await leader.locator('#sd-detail [data-raid-pace="2"]').click();
  await leader.locator('#sd-detail [data-bank="0"][aria-pressed="true"]').waitFor();
  assert.match(await leader.locator('#sd-detail [data-out="bank"]').textContent(), /不會暫停/);
  await leader.locator("#sd-go").click();
  await leader.locator(".party-trip-text").filter({ hasText: "立即" }).waitFor();
  await open(healer);
  await healer.locator(".party-trip-text").filter({ hasText: "立即" }).waitFor();
  await act(healer, "ready").click();
  await act(healer, "ready").filter({ hasText: "取消準備" }).waitFor();
  await act(leader, "trip").click();
  await leader.locator('#sd-detail [data-bank="1"]').click();
  assert.match(await leader.locator('#sd-detail [data-out="bank"]').textContent(), /隊長.*全隊/);
  await leader.locator("#sd-go").click();
  for (const page of pages) {
    await open(page);
    await page.locator(".party-trip-text").filter({ hasText: raid.title }).filter({ hasText: "噩夢" }).filter({ hasText: "2 倍速" }).filter({ hasText: "累積" }).waitFor();
    assert.doesNotMatch(await act(page, "ready").textContent(), /取消準備/, "changing just the pick mode resets readiness");
    if (page === leader) await page.locator(".standalone-party [data-raid-tank]").check();
    await act(page, "ready").click();
  }
  await act(leader, "start").click({ timeout: 15000 });
  await all(() => window.raidTest.world()?.raid && window.raidTest.world().coop?.started);
  console.log("Four players entered together");

  await each(() => {
    const g = window.raidTest.world();
    g.god = true;
    g.stats.lifesteal = 0;
  });
  const hosts = await each(() => window.raidTest.world().coop.isHost);
  const host = pages[hosts.indexOf(true)], guest = pages.find(page => page !== host);
  const setup = await each(() => {
    const g = window.raidTest.world();
    return [g.stageId, g.raid.scale.boss, g.raid.state.floor, g.raid.tank, g.difficulty.hp, g.raid.compactRoster,
      g.difficulty.pace, g.raid.loot, Math.round(g.mobDmg / .7 * 100) / 100];
  });
  assert.deepEqual(setup, pages.map(page => [stageId, 26.7, 0, page === leader, 1, true, 2, 5, 4.2]));

  // Nightmare triples Base EXP on every client. Job EXP keeps the normal stage rate.
  const rewards = await each(() => {
    const { charExp } = window.raidTest.world();
    const sample = Object.assign(Object.create(Object.getPrototypeOf(charExp)), charExp);
    sample.kill(sample.level, 100);
    return [sample.base - charExp.base, Math.round(sample.job - charExp.job)];
  });
  assert.deepEqual(rewards, pages.map(() => [300, 510]));

  // The leader's shared XP and chest must wait until the leader opens the bank.
  assert.deepEqual(await each(() => window.raidTest.world().banking), pages.map(() => true));
  await host.evaluate(() => {
    const g = window.raidTest.world();
    g.gainExp((g.expNext - g.exp + .1) / g.coop.expMult(g.stats.expMult));
    g.zeny = g.chestCost();
    g.tryOpenChest({});
  });
  await all(() => document.querySelector("#bank-n").textContent === "2");
  assert.deepEqual(await each(() => document.querySelector("#bank-btn").disabled), hosts.map(isHost => !isHost));
  const overlaps = await each(() => {
    const button = document.querySelector("#bank-btn").getBoundingClientRect();
    return ["#dark-lord-raid", "#run-party"].filter(id => {
      const box = document.querySelector(id).getBoundingClientRect();
      return button.left < box.right && button.right > box.left && button.top < box.bottom && button.bottom > box.top;
    });
  });
  assert.deepEqual(overlaps, pages.map(() => []), "upgrade button clears the boss and party on desktop and both phone layouts");
  await guest.keyboard.press("b");
  assert.deepEqual(await each(() => window.raidTest.world().state), pages.map(() => "playing"));
  await host.locator("#bank-btn").click();
  await all(() => window.raidTest.world().hand?.chest && window.raidTest.world().bankOpen);
  const choose = async () => {
    await host.waitForTimeout(1100); // Allow all four pickers to finish their entrance animation.
    await Promise.all(pages.map(page => page.keyboard.press("1")));
  };
  await choose();
  await all(() => window.raidTest.world().hand?.level);
  await choose();
  await all(() => {
    const g = window.raidTest.world();
    return g.state === "playing" && !g.bankOpen && !g.bankCount;
  });
  await each(() => { window.raidTest.world().autoPick = true; });
  console.log("Shared chest and level-up picked in order on all four screens");

  const positions = () => each(() => {
    const g = window.raidTest.world(), cell = g.raid.effects.cell;
    return [g.player.x / cell, g.player.y / cell];
  });
  const boss = async floor => {
    await host.evaluate(() => { const s = window.raidTest.world().raid.state; s.time = s.floorAt + 179.5; });
    await all(() => { const g = window.raidTest.world(); return g.raid.boss && document.querySelector("#dark-lord-raid progress:not([hidden])"); });
    const seen = await each(() => { const b = window.raidTest.world().raid.boss; return [b.def.id, b.maxHp, b.def.scale]; });
    assert.equal(new Set(seen.map(String)).size, 1, "everyone faces the same boss");
    assert.equal(seen[0][0], raid.bosses[floor]);
    return seen[0];
  };
  // Direct hits, so random attacks from the bots do not matter.
  const hit = (page, amount) => page.evaluate(amount => {
    const g = window.raidTest.world();
    g.damageEnemy(g.raid.boss, amount, { src: "bash", final: true, bossTaken: true });
  }, amount);
  const finish = async () => {
    await host.evaluate(() => Object.assign(window.raidTest.world().raid.state, { barrier: Infinity, shield: 0 }));
    await all(() => !window.raidTest.world().raid.state.shield);
    for (let i = 0; i < 12 && await host.evaluate(() => !!window.raidTest.world().raid.boss); i++) {
      await hit(host, 1e9);
      await host.waitForTimeout(400);
    }
    assert.equal(await host.evaluate(() => !!window.raidTest.world().raid.boss), false);
  };

  // Between the floors of the abbey one player takes the portal for the whole party.
  const leave = async () => {
    if (stageId === "abbey_03") {
      await all(() => { const { raid } = window.raidTest.world(); return raid.state.gateAt > 0 && raid.portal && !raid.state.moveAt; });
      await host.waitForTimeout(800);
      assert.deepEqual(await each(() => window.raidTest.world().raid.state.moveAt), pages.map(() => 0), "it waits for somebody");
      await healer.screenshot({ path: output + "party-portal.png" });
      await guest.evaluate(() => { const g = window.raidTest.world(), { x, y } = g.raid.gate; Object.assign(g.player, { x, y }); g.walk.updateFlow(x, y); });
    }
    await all(() => window.raidTest.world().raid.state.moveAt > 0);
  };

  const first = await boss(0);
  // The shield belongs to everyone, whoever hosts.
  await host.evaluate(() => { const s = window.raidTest.world().raid.state; s.barrier = s.time; s.stun = 0; });
  await all(() => window.raidTest.world().raid.state.shield > 0);
  const shield = await host.evaluate(() => window.raidTest.world().raid.state.shield);
  assert.ok(shield <= Math.round(first[1] * .04));
  const hp = await host.evaluate(() => window.raidTest.world().raid.boss.hp);
  await hit(guest, shield / 4);
  await all(left => { const s = window.raidTest.world().raid.state; return s.shield > 0 && s.shield < left; }, shield * .85);
  assert.equal(await host.evaluate(() => window.raidTest.world().raid.boss.hp), hp, "the shield takes the hit first");
  await Promise.all([hit(guest, shield), hit(host, shield)]);
  await all(() => { const s = window.raidTest.world().raid.state; return s.stun > s.time && !s.shield; });
  // Threat: the tank stance and a taunt win the boss over.
  const tank = await leader.evaluate(() => window.raidTest.world().coop.me);
  await leader.evaluate(() => window.raidTest.world().raid.provoke());
  await all(id => window.raidTest.world().raid.state.target === id, tank);
  // A ring around each name shows the threat: all four on every screen, red on the tank.
  await all(() => document.querySelectorAll(".raid-threat").length === 4 && document.querySelector('.raid-threat[data-threat="target"]'));
  for (const [i, page] of pages.entries()) {
    // The mage nearly catches up with the tank.
    await host.evaluate(([from, to]) => { const { threat } = window.raidTest.world().raid; threat.set(to, threat.get(from) * .9); },
      [tank, await mage.evaluate(() => window.raidTest.world().coop.me)]);
    await page.locator('.raid-threat[data-threat="near"]').waitFor();
    await page.waitForTimeout(300);
    const seen = await page.evaluate(() => [...document.querySelectorAll(".raid-threat")].map(ring => {
      const own = !!ring.closest("#basic-info"), box = ring.getBoundingClientRect();
      return [own ? "" : ring.closest(".rp-row").querySelector("b").textContent, ring.dataset.threat, box.width > 20 && box.height > 15];
    }));
    const name = member => member === page ? "" : ["深淵隊長", "深淵補師", "深淵法師", "深淵弓手"][pages.indexOf(member)];
    const ring = member => seen.find(row => row[0] === name(member));
    assert.deepEqual([seen.length, ring(leader)[1], ring(mage)[1]], [4, "target", "near"], JSON.stringify(seen));
    assert.ok(seen.every(row => row[2]));
    await page.screenshot({ path: output + `party-threat-${i}.png` });
  }
  await finish();
  await all(() => !document.querySelector(".raid-threat"));
  await leave();
  await all(() => window.raidTest.world().raid.floor === 1);
  const second = await positions();
  assert.equal(new Set(second.map(String)).size, 4, "nobody arrives on top of a teammate");
  for (const [x, y] of second) assert.ok(Math.hypot(x - raid.arrival[0], y - raid.arrival[1]) < 8, "arrived at " + [x, y]);
  // Each screen also shows the other three around the arrival point.
  await all(() => {
    const g = window.raidTest.world();
    return [...g.coop.mates.values()].every(({ avatar }) => Math.hypot(avatar.x - g.player.x, avatar.y - g.player.y) < 600);
  });
  await all(() => window.raidTest.world().enemies.filter(e => !e.dead && !e.removed).length > 8);
  await healer.screenshot({ path: output + "party-floor-2.png" });
  console.log("Shared shield, taunt and the walk to floor 2 agree on every screen");

  await boss(1);
  await finish();
  await leave();
  await all(() => window.raidTest.world().raid.floor === 2);
  await boss(2);
  // The nightmare teleport: one landing spot and one circle for the whole party.
  await host.evaluate(() => {
    const g = window.raidTest.world(), { boss } = g.raid, brain = g.bossBrains.get(boss);
    Object.assign(g.raid.state, { barrier: Infinity, shield: 0, stun: 0 });
    brain.gcd = 1e9;
    boss.busyUntil = 0;
    brain.cast(g, brain.skills.length - 1, g.bossTarget(boss));
  });
  const circles = await Promise.all((await all(() => {
    const g = window.raidTest.world(), zone = g.world3d.groundSprites.find(z => z.w === 440 && z.progress > .1 && z.progress < 1);
    return zone && [zone.x, zone.y, Math.hypot(g.raid.boss.x - zone.x, g.raid.boss.y - zone.y)];
  })).map(handle => handle.jsonValue()));
  console.log("Teleport circles", circles);
  for (const [x, y, gap] of circles) {
    assert.ok(Math.hypot(x - circles[0][0], y - circles[0][1]) < 60, "the same circle on every screen");
    assert.ok(gap < 120, "the boss stands in its circle");
  }
  await host.waitForTimeout(1500);
  // The last boss hits, and Dragon Fear throws, every player on their own screen, wherever the host runs.
  const guestId = await guest.evaluate(() => window.raidTest.world().coop.me);
  await host.evaluate(() => Object.assign(window.raidTest.world().raid.state, { barrier: Infinity, shield: 0, stun: 0 }));
  await guest.evaluate(() => {
    const g = window.raidTest.world(), hurt = g.hurtPlayer.bind(g);
    g.hits = [];
    g.hurtPlayer = (amount, enemy, ...rest) => { if (enemy?.def.boss === "mvp") g.hits.push(amount / enemy.damage); hurt(amount, enemy, ...rest); };
  });
  const from = await guest.evaluate(() => { const { x, y } = window.raidTest.world().player; return { x, y }; });
  await host.evaluate(({ x, y }) => {
    const g = window.raidTest.world(), b = g.raid.boss;
    b.speedMult = 0;
    g.bossBrains.get(b).gcd = 1e9;
    Object.assign(b, { x: x - 90, y });
  }, from);
  await guest.waitForFunction(({ x, y }) => {
    const b = window.raidTest.world().raid.boss;
    return Math.hypot(b.x - x + 90, b.y - y) < 12;
  }, from);
  await host.evaluate(([id, name]) => {
    const g = window.raidTest.world(), brain = g.bossBrains.get(g.raid.boss);
    brain.cast(g, brain.skills.findIndex(skill => skill.name === name), { mid: id, pos: g.coop.posOf(id) });
  }, [guestId, raid.final.skill]);
  if (raid.final.pushes) await guest.waitForFunction(({ x, y }) => {
    const { player } = window.raidTest.world();
    return Math.hypot(player.x - x, player.y - y) > 120;
  }, from);
  await guest.waitForFunction(factor => window.raidTest.world().hits.some(hit => Math.abs(hit - factor) < .02), raid.final.factor);
  await finish();
  await Promise.all(pages.map(page => page.locator("#gameover:not(.hidden)").waitFor({ timeout: 45000 })));
  const results = await each(([stage, mvp]) => {
    const saved = window.raidTest.stored();
    return { cleared: saved.stagesCleared?.includes(stage), mvp: saved.mvpsDefeated.includes(mvp),
      items: saved.inventory.length, hud: document.querySelectorAll("#dark-lord-raid").length };
  }, [stageId, raid.bosses[2]]);
  console.log(results);
  assert.ok(results.every(r => r.cleared && r.mvp && r.hud === 0), "everyone is credited");
  assert.ok(results.reduce((sum, r) => sum + r.items, 0) > 0, "the party shares the loot");
  assert.ok(await mage.locator("#go-title").textContent());
  assert.deepEqual(errors, []);
  console.log(raid.title + " party checks passed");
} catch (error) {
  for (const page of pages) if (!page.isClosed()) console.error(await page.evaluate(() => {
    const g = window.raidTest?.world();
    return [document.body.innerText.slice(-300), g?.state, g?.time, g?.raid?.frame()];
  }).catch(String));
  throw error;
} finally {
  server.kill();
  await browser?.close();
  await battle.close();
  await bus.close();
}
