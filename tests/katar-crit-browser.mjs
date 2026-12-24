import assert from "node:assert/strict";

export async function verifyKatarCrit(page) {
  const result = await page.evaluate(async () => {
    const t = window.__roTest;
    t.close();
    const c = t.make("assassin");
    c.talents = {};
    c.stats.luk = 1;
    c.equipped = {};
    const add = (id, card) => {
      const item = { ...t.Lh(id, t.ig(id, 2)), quality: 2, tier: 1, affixes: [] };
      if (card) item.cards[0] = card;
      c.inventory.push(item);
      return item.uid;
    };
    const percent = chance => Math.round(chance * 1000) / 10;
    const gear = Object.fromEntries([1252, 1254, 1256, 1258, 1262, 1265, 1207].map(id => [id, add(id)]));
    const rates = Object.keys(gear).map(id => {
      c.equipped.weapon = gear[id];
      return [Number(id), percent(t.equippedStats(c).critChance)];
    });
    c.equipped.weapon = gear[1252];
    t.io(c);
    t.LG(c.id, { onBack() {} });
    document.querySelector('#charpanel [data-tab="stats"]').click();
    const findCrit = root => [...root.querySelectorAll("span")].find(el => el.textContent.startsWith(t.translate("Crítico")));
    const label = findCrit(document.querySelector("#cp-derived"));
    const panel = [label.textContent, label.nextElementSibling.textContent,
      findCrit(document.querySelector("#cp-stats")).nextElementSibling.textContent];
    document.querySelector("#cp-back").click();

    // Keep the same equipment, then add LUK, Left Hand and a Lunatic Card.
    c.stats.luk = 31;
    c.equipped.garment = add(2503, 4006);
    c.advancedJob = t.glastAdvancement(c).id;
    c.spec = 0;
    c.jobLevel = 70;
    c.talents = { "assassin.0.p0": 5, "assassin.0.p1": 5, "advanced_katar_mastery.mastery": 1 };
    try {
      await t.start(c, undefined, { ...t.An, bank: 1 }, "prontera");
      const g = t.getWorld();
      await g.world3d.whenReady();
      g.state = "playing";
      g.recomputeStats();
      const base = [t.equippedStats(c), g.startStats(), g.stats].map(s => percent(s.critChance));
      const target = g.spawnEnemy("poring", 1, false, { x: g.player.x + 40, y: g.player.y });
      target.hp = target.maxHp = 1e9;
      g.rebuildGrid();
      const hit = (roll, critBonus = 0) => {
        window.__roCritRoll = roll;
        const combo = {};
        g.damageEnemy(target, 100, { src: critBonus ? "sonic_blow" : g.basicAttack, critBonus, combo });
        return combo.crit;
      };
      const before = [hit(.4859), hit(.4861)];
      if (!t.we.advanced_katar_mastery.create().release(g)) throw Error("Katar Mastery did not cast");
      const buffed = [hit(.6459), hit(.6461), hit(.7059, .03), hit(.7061, .03)];
      const stats = t.runStats();
      stats.toggle();
      const row = findCrit(document.querySelector("#run-stats"));
      const cells = [...row.parentElement.children], index = cells.indexOf(row);
      const run = cells.slice(index, index + 4).map(el => el.textContent);
      stats.close();
      const tip = document.createElement("div");
      tip.innerHTML = t.skillTooltip(g, g.basicAttack);
      const tooltip = findCrit(tip).nextElementSibling.textContent;
      g.time += 9;
      const expired = hit(.5);
      g.addBuff("crit", .3, 2, "cloaking");
      const capped = [percent(stats.withBuffs().critChance), hit(.9999)];
      g.buffs.clear();
      c.equipped.weapon = gear[1207];
      g.loadout = t.yg(c);
      g.recomputeStats();
      return { rates, panel, base, before, buffed, run, tooltip, expired, capped,
        dagger: percent(g.stats.critChance), critDamage: g.stats.critMult };
    } finally {
      delete window.__roCritRoll;
      t.close();
    }
  });
  assert.deepEqual(result.rates, [[1207, 3.3], [1252, 14.6], [1254, 6.6], [1256, 6.6], [1258, 6.6], [1262, 18.6], [1265, 16.6]]);
  assert.deepEqual(result.panel, ["爆擊 (拳刃 ×2)", "14.6%", "14.6%"]);
  assert.deepEqual(result.base, [48.6, 48.6, 48.6]);
  assert.deepEqual(result.before, [true, false]);
  assert.deepEqual(result.buffed, [true, false, true, false]);
  assert.deepEqual(result.run, ["爆擊 (拳刃 ×2)", "48.6%", "+16%", "64.6%"]);
  assert.equal(result.tooltip, "64.6%");
  assert.equal(result.expired, false);
  assert.deepEqual(result.capped, [100, true]);
  assert.equal(result.dagger, 20.3);
  assert.equal(result.critDamage, 1.6);
  return result;
}
