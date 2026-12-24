import assert from "node:assert/strict";

const names = {
  4064: "傑洛米卡片", 4099: "帕莎納卡片", 4104: "諾可伊卡片", 4112: "馬爾杜克卡片",
  4126: "米洛斯卡片", 4138: "安畢斯卡片", 4148: "法老王卡片",
};
const mobs = { zerom: 4064, pasana: 4099, requiem: 4104, marduk: 4112 };
const bosses = { minorous: 4126, anubis: 4138, pharaoh: 4148 };

export async function verifySphinxCards(page) {
  const drops = await page.evaluate(async ({ mobs, bosses }) => {
    const t = window.sphinx;
    t.cl();
    const game = await t.enter(false);
    function kill(ids, roll) {
      game.setDifficulty({ ...t.An, easy: 0 });
      t.cardRoll = roll;
      return ids.flatMap(id => {
        const start = game.pickups.length;
        game.forceKill(game.spawnEnemy(id, 1, false, { x: game.player.x + 90, y: game.player.y }));
        return game.pickups.slice(start).filter(p => p.kind === "card").map(p => { p.dead = true; return [id, p.ref]; });
      });
    }
    const found = [...kill(mobs, .00099), ...kill(bosses, .00999)];
    const misses = [...kill(mobs, .001), ...kill(bosses, .01)];
    t.cardRoll = 1;
    const cards = {}, texts = {}, scores = {};
    for (const [mob, id] of found) {
      const img = new Image();
      img.src = t.Ca(id);
      await img.decode();
      if (img.naturalWidth !== 300 || img.naturalHeight !== 400) throw Error("Invalid card art " + id);
      if (!t.sK().get(id)?.some(entry => entry.mob === mob)) throw Error("Missing source " + mob);
      scores[id] = t.Wl(id, "knight");
      if (!(scores[id] > 0)) throw Error("Missing card score " + id);
      cards[id] = t.jt(id);
      texts[id] = t.wn(t.Zt[id].bonuses).join(" ");
    }
    return { found: Object.fromEntries(found), misses, cards, texts, scores };
  }, { mobs: Object.keys(mobs), bosses: Object.keys(bosses) });
  assert.deepEqual(drops.found, { ...mobs, ...bosses });
  assert.deepEqual(drops.misses, []);
  assert.deepEqual(drops.cards, names);
  console.log("card scores", JSON.stringify(drops.scores), drops.texts[4148], drops.texts[4112]);
  for (const [id, text] of Object.entries({
    4064: /^DEX \+3$|\+3 DEX/, 4099: /\+1 護甲.*受到火屬性傷害 -20%/, 4104: /物理傷害 \+6%/, 4112: /VIT.*-3% 受到傷害/,
    4126: /STR.*大型魔物的物理傷害 \+15%/, 4138: /受到的物理傷害 -10%/, 4148: /\+3 DEX.*\+6 冷卻縮減/,
  })) assert.match(drops.texts[id], text);

  const result = await page.evaluate(() => {
    const t = window.sphinx, hero = t.st("tomb"), game = t.world();
    game.state = "paused";
    game.spawn = () => {};
    const gear = {}, empty = {};
    for (const [slot, id] of Object.entries({ weapon: 1105, armor: 2303, shield: 2104, headgear: 2226, accessory: 2605 })) {
      if (!t.Ae[id]) throw Error("Missing base item " + id);
      const item = gear[slot] = { ...t.Lh(id, t.ig(id, 4)), quality: 4, tier: 4, refine: 0, affixes: [] };
      empty[slot] = [...item.cards];
      hero.inventory.push(item);
      hero.equipped[{ accessory: "acc1", headgear: "head_top" }[slot] ?? slot] = item.uid;
    }
    const wear = (slot, id) => {
      for (const key in gear) gear[key].cards = [...empty[key]];
      if (id) {
        hero.cards[id] = 1;
        const error = t.vb(hero, gear[slot].uid, 0, id);
        if (error) throw Error("Cannot socket " + id + ": " + error);
      }
      game.loadout = t.yg(hero);
      game.recomputeStats();
      return [game.stats.armor, game.stats.damageReduction];
    };
    const spawn = id => {
      for (const e of game.enemies) if (!e.dead) e.x = e.y = -9999;
      const mob = game.spawnEnemy(id, 1, false, { x: game.player.x + 60, y: game.player.y });
      mob.maxHp = mob.hp = 1e9;
      mob.speedMult = 0;
      return mob;
    };
    const base = wear(), out = {};
    out.guard = [["armor", 4099], ["headgear", 4112]].map(([slot, id]) => wear(slot, id).map((value, i) => +(value - base[i]).toFixed(3)));
    const pace = id => { wear("headgear", id); return [game.stats.dex, game.stats.haste]; };
    const before = pace(0);
    out.pharaoh = pace(4148).map((value, i) => +(value - before[i]).toFixed(3));
    game.god = false;
    game.pickShieldUntil = 0;
    game.revivesUsed = 99;
    const hurt = (enemy, magic, share = false, fire) => {
      Object.assign(game.stats, { flee: 0, armor: 0, def: 0, damageReduction: 0, maxHp: 5000 });
      game.hp = 5000;
      game.hurtPlayer(200, enemy, share, magic, fire);
      return 5000 - game.hp;
    };
    const taken = (slot, id) => {
      wear(slot, id);
      return ["pasana", "requiem"].flatMap(mob => { const e = spawn(mob); return [hurt(e, false), hurt(e, true)]; });
    };
    out.anubis = taken("shield", 4138);
    out.pasana = taken("armor", 4099);
    // Earth element: only the attack itself can be Fire here.
    const earth = spawn("requiem");
    out.fire = [hurt(spawn("pasana"), true, false, true), hurt(earth, false), hurt(earth, false, false, true),
      hurt(earth, true, false, true), hurt(undefined, true, false, true)];
    // Every attack of this wind boss draws fire, and must say so.
    const { hurtPlayer } = game, { player } = game, burns = {};
    for (const skill of t.Ec.dancing_dragon) {
      const seen = burns[skill.name] = [];
      game.hurtPlayer = (amount, enemy, share, magic, fire) => { if (enemy === earth) seen.push(!!fire); };
      const spot = { x: player.x, y: player.y };
      Object.assign(earth, { x: spot.x + 40, y: spot.y, busyUntil: 1e9 });
      const seconds = skill.run(game, earth, { aim: () => spot, rnd: () => 0 });
      for (let at = 0; at < seconds + 2; at += .05) {
        // An open level-up menu would stop the clock.
        game.state = "playing";
        Object.assign(player, spot);
        game.tick(.05);
      }
    }
    game.hurtPlayer = hurtPlayer;
    game.state = "paused";
    out.burns = burns;
    game.god = true;
    const damage = (src, mob) => {
      const target = spawn(mob), before = target.hp;
      Object.assign(game.stats, { critChance: 0, doubleChance: 0 });
      // Average out the random spread of single hits.
      for (let i = 0; i < 600; i++) game.damageEnemy(target, 1000, { src });
      return before - target.hp;
    };
    out.attack = [["weapon", 4104], ["weapon", 4126]].map(([slot, id]) =>
      [["bash", "pasana"], ["bash", "marduk"], ["firebolt", "marduk"]].map(([src, mob]) => {
        wear(slot, id);
        const ext = game.stats.ext, boosted = damage(src, mob);
        game.stats.ext = { ...ext, physicalDamage: 0, physicalLargeDamage: 0 };
        const plain = damage(src, mob);
        game.stats.ext = ext;
        return Math.round(boosted / plain * 100);
      }));
    return out;
  });
  assert.deepEqual(result.guard, [[1, 0], [0, .03]]);
  assert.deepEqual(result.anubis, [180, 200, 180, 200], "only physical damage is reduced");
  assert.deepEqual(result.pharaoh, [3, .06], "DEX and shorter cooldowns");
  assert.deepEqual(result.pasana, [160, 160, 200, 200], "every attack of a Fire monster, spells included");
  assert.deepEqual(result.fire, [160, 200, 160, 160, 160], "fire attacks count once, whoever makes them");
  for (const [name, hits] of Object.entries(result.burns)) assert.ok(hits.length && hits.every(Boolean), name + JSON.stringify(result.burns));
  const close = (rows, expected) => rows.flat().forEach((value, i) =>
    assert.ok(Math.abs(value - expected.flat()[i]) <= 1, JSON.stringify(rows)));
  close(result.attack, [[106, 106, 100], [100, 115, 100]]);
}
