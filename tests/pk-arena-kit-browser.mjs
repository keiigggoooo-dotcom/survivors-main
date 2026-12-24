// The service adds up gear by its own tables. Whatever the real game can make has to
// pass there untouched and come to the same power, for every class: otherwise honest
// players would be refused, weakened or sent to another level.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { pkKit } from "../server/pk-arena-kit.mjs";
import { CARDS, ITEMS, JEWELS, JOBS, PETS, RULES } from "../server/pk-arena-data.mjs";
import { WAR_CARDS } from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";

const repo = new URL("../", import.meta.url), COUNT = Number(process.env.PK_KITS ?? 1150);
const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", repo), "utf8");
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const jewels = [...["g", "o", "b"].flatMap(color => JEWELS.colors[color].map(what => `${color}.${what}`)),
  ...Object.entries(JEWELS.recipes).flatMap(([what, row]) => [...row.dmg ? [`r.${what}`] : [], ...row.utils.map(util => `y.${what}.${util}`)])];
const setup = {
  jobs: JOBS, jewels: jewels.sort(), cards: Object.keys(CARDS).map(id => [Number(id), CARDS[id].slot ?? WAR_CARDS[id].slot, !!CARDS[id].unique]),
  body: RULES.bodySlots, holes: JEWELS.sockets, pets: Object.keys(PETS).sort(),
  items: Object.entries(ITEMS).map(([id, item]) => [Number(id), item.slot, item.sockets]),
};
const hook = `
// Check the client catalog independently so a missing entry cannot silently
// disappear from both the generator and the tests.
window.pkCatalog = () => {
  const jobs = [...Wt, ...za].map(job => job.id);
  const jewels = new Set(Object.entries(fw).flatMap(([color, stats]) => stats.map(stat => color + "." + stat)));
  for (const job of jobs) for (const gender of ["m", "f"]) {
    const hero = { job, look: { gender } };
    hero.advancedJob = glastAdvancement(hero)?.id;
    for (const color of ["r", "y"]) for (const group of skillJewels.groupsFor(hero, color)) for (const row of group.entries) {
      if (row.dmg) jewels.add("r." + row.what);
      for (const util of [...row.utils, ...row.legacy ?? []]) jewels.add("y." + row.what + "." + util);
    }
  }
  return {
    jobs, jewels: [...jewels].sort(), cards: Object.values(Zt).map(c => [c.id, c.compound, !!c.uniquePerCharacter]),
    body: Object.fromEntries(ua.map(({ gear }) => [gear, LE(gear)])),
    holes: dk.map(({ tier }) => Ue.map((_, quality) => ub(tier, quality))), pets: Object.keys($n).sort(),
    items: Object.values(Ae).map(item => [item.id, item.slot, Ue.map((_, q) => ig(item.id, q))]),
  };
};
window.pkKits = ({ jobs, jewels, cards, body }, count, seed) => {
  const next = () => { seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x9e3779b9 | 0; return ((seed ^ seed >>> 13) >>> 0) / 2 ** 32; };
  const roll = n => Math.floor(next() * n), any = list => list[roll(list.length)], out = [], pets = { pets: {} }, spent = {}, items = Object.values(Ae);
  const timed = (name, run) => { const from = performance.now(), value = run(); spent[name] = (spent[name] ?? 0) + performance.now() - from; return value; };
  // Roll affixes with the same seed as the rest of this test (isolated page).
  const random = Math.random, readPets = Ln;
  Math.random = next;
  Ln = () => pets;
  for (let i = 0; i < count; i++) {
    const job = jobs[i % jobs.length], second = (_e(job).rank ?? 1) >= 2, gender = any(["m", "f"]), perfect = next() < .2;
    const hero = { ...OI(job), id: "pk-kit", name: "Kit", job, ...second ? { promotion: job } : {}, look: { gender, hair: 1, hairColor: 0, cloth: 0 }, record: II(), inventory: [], equipped: {}, talents: {}, level: perfect ? kh : 1 + roll(kh) };
    if (second) { hero.spec = roll(3); const route = glastAdvancement(hero); if (route && next() < .6) { hero.advancedJob = route.id; if (specializationLimit(hero) === 2 && next() < .7) hero.secondarySpec = (hero.spec + 1 + roll(2)) % 3; } }
    if ((job === "ninja" || job === "gunslinger") && perfect) hero.stagesCleared = ["prt_castle"];
    // Oa: the job levels of a class, its second class and the advancement.
    hero.jobLevel = Math.max(1, Math.round(awakenJobCap$(hero, hero.advancedJob ? Oa[3] : second ? Oa[2] : Oa[1]) * (perfect ? 1 : next())));
    const tree = Object.values(It).filter(talent => ao(job).includes(talent.job)); let stuck = 0, left = hero.jobLevel; const chosen = Mv(hero);
    timed("talents", () => { while (stuck < 25 && left > 0) { const talent = any(tree); if (ob(talent, job, hero.jobLevel, hero.talents, chosen)) { hero.talents[talent.id] = (hero.talents[talent.id] ?? 0) + 1; stuck = 0; if (talent.job === job) left--; } else stuck++; } });
    const stats = da.map(({ id }) => id); for (const id of stats) hero.stats[id] = 1;
    for (let left = $o(hero.level), n = 0; n < 400; n++) { const id = any(stats), price = Math.floor((hero.stats[id] - 1) / 10) + 2; if (hero.stats[id] >= ul) continue; if ((left -= price) < 0) break; hero.stats[id]++; }
    timed("gear", () => { for (const { id: slot } of ua) {
      if (slot !== "weapon" && next() < .12 || slot === "shield" && Vo(Ae[hero.inventory.find(item => item.uid === "weapon")?.itemId] ?? {})) continue;
      const fits = items.filter(def => uI(def, job).includes(slot) && Ao(hero, def)); if (!fits.length) continue;
      const def = any(fits);
      const quality = def.starter ? 0 : perfect ? Ue.length - 1 : roll(Ue.length);
      const tier = def.starter ? 1 : perfect ? dk.length : 1 + roll(dk.length);
      const refine = R5(def) ? perfect ? zs : roll(zs + 1) : 0;
      const inst = { ...Lh(def.id, ig(def.id, quality)), uid: slot, quality, tier, refine, affixes: Sh(quality, tier, def.id, job) };
      const usable = cards.filter(([, kind]) => kind === body[def.slot]); inst.cards = inst.cards.map(() => usable.length && next() < .8 ? any(usable)[0] : null);
      const cut = jewels.map(key => key + "." + (perfect ? 4 : roll(5))).filter(key => na(key) && tx(na(key).color, def.slot));
      inst.jewels = Array.from({ length: ub(inst.tier, inst.quality) }, () => next() < .8 ? any(cut) : null);
      hero.inventory.push(inst); hero.equipped[slot] = slot;
    } });
    if (next() < .7) { hero.pet = any(Object.keys($n)); pets.pets[hero.pet] = { intimacy: roll(1001), acc: !!$n[hero.pet].acc && next() < .5, at: 1 }; }
    // The combat service applies talents after the kit. Compare the six attributes
    // before talents, with the character's allocation and all equipped bonuses.
    const bare = Ia(Oc(hero)), worn = Ia(Oc(hero));
    yg({ ...hero, talents: {} }).applyStats(worn);
    const attributes = Object.fromEntries(stats.map(id => [id, 1 + worn[id] - bare[id]]));
    // The max HP this character starts an expedition with, talents included.
    const full = Ia(Oc(hero));
    yg(hero).applyStats(full); Nm(full, _e(job).rank, job);
    out.push({ look: Yf(hero), kit: characterKit(hero), attributes, mhp: Math.round(full.maxHp), power: timed("power", () => Math.round(hl(hero))), pieces: hero.inventory.map(inst => Xo(inst, job, hero)), bond: aI(hero, job), speed: _e(hero.promotion ?? job).speed * pm * K5(hero).speedMult, advancedJob: hero.advancedJob, jobLevel: hero.jobLevel });
  }
  Math.random = random; Ln = readPets;
  console.log("spent", JSON.stringify(spent)); return JSON.stringify(out);
};`;

const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: fileURLToPath(repo) });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Server startup timeout")), 10000); let output = "";
    server.stdout.on("data", data => { output += data; const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//); if (match) { clearTimeout(timeout); resolve(match[0]); } });
    server.once("error", reject);
  });
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), headless: true, args: ["--enable-unsafe-swiftshader"] });
  const page = await (await browser.newContext({ serviceWorkers: "block", locale: "zh-TW" })).newPage();
  await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
  page.on("console", message => { if (/^spent/.test(message.text())) console.log(message.text()); });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.pkKits && !document.querySelector("#sp-play").disabled, null, { timeout: 120000 });
  const catalog = await page.evaluate(() => window.pkCatalog());
  for (const key of Object.keys(setup)) assert.deepEqual(catalog[key], setup[key], key);
  const list = JSON.parse(await page.evaluate(([data, count]) => window.pkKits(data, count, 7), [catalog, COUNT]));
  if (process.env.PK_DUMP) await writeFile(process.env.PK_DUMP, JSON.stringify(list));
  const wrong = {}, seen = new Set(), size = [], powers = [];
  const note = (what, entry, more) => { const row = wrong[what] ??= { count: 0, example: null }; row.count++; row.example ??= JSON.stringify({ job: entry.look.job, ...more, kit: entry.kit }).slice(0, 1500); };
  for (const entry of list) {
    const kit = pkKit(entry.look, entry.kit); seen.add(entry.look.job); size.push(JSON.stringify(entry.kit).length); powers.push(entry.power);
    if (kit.error) note("refused: " + kit.error, entry, { jobLevel: entry.jobLevel, advanced: entry.advancedJob });
    else {
      if (kit.dropped) note("dropped", entry, { dropped: kit.dropped });
      if (kit.power !== entry.power) note("power", entry, { game: entry.power, service: kit.power });
      for (const [id, value] of Object.entries(entry.attributes)) {
        const service = 30 + (kit.stats[id] ?? 0);
        if (service !== value) note(id, entry, { game: value, service });
      }
      if (kit.stats.mhp !== entry.mhp) note("max HP", entry, { game: entry.mhp, service: kit.stats.mhp });
      if (Math.abs(kit.pace - entry.speed) > .01) note("speed", entry, { game: entry.speed, service: kit.pace });
      if (!kit.select([]).pool.length) note("no skills", entry);
    }
  }
  powers.sort((a, b) => a - b);
  console.log({ kits: list.length, jobs: seen.size, power: [powers[0], powers[powers.length >> 1], powers.at(-1)], largest: Math.max(...size) });
  if (Object.keys(wrong).length) console.log(wrong);
  assert.deepEqual(Object.fromEntries(Object.entries(wrong).map(([what, { count }]) => [what, count])), {});
  assert.equal(seen.size, JOBS.length); assert.ok(Math.max(...size) < 12000, "fits into the first message");
  console.log("Generated kits match the arena's power, attributes, max HP and walking speed");
} finally {
  server.kill();
  await Promise.race([Promise.resolve(browser?.close()), new Promise(resolve => setTimeout(resolve, 10000))]);
}
process.exit(process.exitCode ?? 0);
