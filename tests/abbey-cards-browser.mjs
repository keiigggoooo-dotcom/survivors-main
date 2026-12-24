import assert from "node:assert/strict";

const names = { 4145: "貝雷傑卡片", 4435: "屠殺腐屍卡片", 4436: "襤褸腐屍卡片", 4437: "地獄貴賓狗卡片", 4438: "惡耗女妖卡片",
  4439: "火焰骷髏頭卡片", 4440: "行妖術者卡片", 4441: "墮落大神官卡片" };
const mobs = { zombie_slaughter: 4435, ragged_zombie: 4436, hell_poodle: 4437, banshee: 4438, flame_skull: 4439 };
const bosses = { necromancer: 4440, fallen_bishop: 4441, beelzebub: 4145 };

export async function verifyAbbeyCards(page) {
  const drops = await page.evaluate(async ({ mobs, bosses }) => {
    const t = window.abbey;
    t.cl();
    const game = await t.enter();
    const kill = (ids, roll) => {
      game.setDifficulty({ ...t.An, easy: 0 });
      t.cardRoll = roll;
      return ids.flatMap(id => {
        const start = game.pickups.length;
        game.forceKill(game.spawnEnemy(id, 1, false, { x: game.player.x + 150, y: game.player.y }));
        return game.pickups.slice(start).filter(p => p.kind === "card").map(p => { p.dead = true; return [id, p.ref]; });
      });
    };
    const found = [...kill(mobs, .00079), ...kill(bosses, .01999)], misses = [...kill(mobs, .0008), ...kill(bosses, .02)];
    t.cardRoll = 1;
    const cards = {}, texts = {}, scores = {};
    for (const [mob, id] of found) {
      const img = new Image();
      img.src = t.Ca(id);
      await img.decode();
      if (img.naturalWidth !== 300 || img.naturalHeight !== 400) throw Error("Invalid card art " + id);
      if (!t.sK().get(id)?.some(entry => entry.mob === mob)) throw Error("Missing source " + mob);
      cards[id] = t.jt(id);
      texts[id] = t.wn(t.Zt[id].bonuses).join(" ");
      scores[id] = [t.Wl(id, "wizard"), t.Wl(id, "knight")].map(Math.round);
    }
    // Compare with cards of the same level from the two expeditions before this one.
    for (const id of [4386, 4378, 4384]) scores[id] = [t.Wl(id, "wizard"), t.Wl(id, "knight")].map(Math.round);
    return { found: Object.fromEntries(found), misses, cards, texts, scores };
  }, { mobs: Object.keys(mobs), bosses: Object.keys(bosses) });
  console.log(JSON.stringify(drops.scores), JSON.stringify(drops.texts));
  assert.deepEqual(drops.found, { ...mobs, ...bosses });
  assert.deepEqual(drops.misses, []);
  assert.deepEqual(drops.cards, names);
  for (const [id, text] of Object.entries({
    4145: /\+15 (施法|詠唱)速度.*\+5 冷卻縮減.*魔法傷害 \+5%/, 4435: /對人類系魔物和玩家的傷害 \+3%.*擊殺魔物時回復 3 HP.*最大 HP \+3%/, 4436: /人類系魔物和玩家的傷害 \+5%.*3%/,
    4437: /2%.*20%/, 4438: /聖靈召喚、心靈爆破和念力連擊的傷害 \+15%/, 4439: /暈眩、沉默、緩速和石化時間 -30%/,
    4440: /\+4 INT.*魔法傷害 \+5%/, 4441: /魔法傷害 \+6%/,
  })) assert.match(drops.texts[id], text);

  const result = await page.evaluate(() => {
    const t = window.abbey, game = t.world(), { ext } = game.stats;
    game.state = "paused";
    game.spawn = () => {};
    const damage = (mob, src) => {
      const target = game.spawnEnemy(mob, 1, false, { x: game.player.x + 60, y: game.player.y });
      target.maxHp = target.hp = 1e9;
      Object.assign(game.stats, { critChance: 0, doubleChance: 0 });
      for (let i = 0; i < 500; i++) game.damageEnemy(target, 1000, { src });
      const dealt = 1e9 - target.hp;
      target.dead = target.removed = true;
      return dealt;
    };
    const ratio = (key, mob, src) => {
      ext[key] = 0;
      const plain = damage(mob, src);
      ext[key] = .5;
      const boosted = damage(mob, src);
      ext[key] = 0;
      return Math.round(boosted / plain * 20) / 20;
    };
    const out = {
      soul: ["soul_strike", "napalm", "advanced_napalm_vulcan", "firebolt"].map(src => ratio("soulDamage", "banshee", src)),
      magic: ["soul_strike", "firebolt", "bash"].map(src => ratio("magicDamage", "banshee", src)),
      human: ["orc_warrior", "banshee"].map(mob => ratio("humanDamage", mob, "bash")),
    };
    ext.killHeal = 5;
    game.hp = 100;
    game.forceKill(game.spawnEnemy("banshee", 1, false, { x: game.player.x + 60, y: game.player.y }));
    out.heal = game.hp;
    ext.controlResist = .2;
    game.god = false;
    game.pickShieldUntil = 0;
    game.buffs.clear();
    game.addBuff("slow", .4, 5);
    out.slow = +(game.buffs.get("slow").until - game.time).toFixed(2);
    game.applyDarkLordSilence(5);
    out.silence = +(game.buffs.get("silence").until - game.time).toFixed(2);
    // Phreeoni's stare turns the hero to stone for 6 s, and the notice tells the real time.
    const { onAnnounce } = game.events;
    game.buffs.clear();
    game.events.onAnnounce = notice => { out.notice = notice; };
    out.petrified = t.phreeoniNative.petrify(game, 6) && +(game.timeStopUntil - game.time).toFixed(2);
    game.events.onAnnounce = onAnnounce;
    game.timeStopUntil = 0;
    game.player.sprite.timeStopped = false;
    return out;
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(result.soul, [1.5, 1.5, 1.5, 1]);
  assert.deepEqual(result.magic, [1.5, 1.5, 1]);
  assert.deepEqual(result.human, [1.5, 1]);
  assert.equal(result.heal, 105);
  assert.deepEqual([result.slow, result.silence, result.petrified], [4, 4, 4.8]);
  assert.equal(result.notice, "石化（4.8 秒）");
}
