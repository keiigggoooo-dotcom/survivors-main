import assert from "node:assert/strict";
import test from "node:test";
import { skillDamageFactor, poisonDamageFactor } from "../ro-survivors-frontend-2026-12-02/standalone-skill-damage.js";
import { skillHealing } from "../ro-survivors-frontend-2026-12-02/standalone-party-healing.js";

const target = { x: 10, y: 10 };
const crowd = Array.from({ length: 8 }, (_, i) => ({ x: i, y: 12 }));
const world = (...others) => ({ time: 1, enemies: [target, ...others] });
const factor = (game, src, flags) => skillDamageFactor(game, target, { src, ...flags });

test("first-job skills keep their original hit and poison damage in solo and crowded fights", () => {
  const firstJobs = [
    "bash", "magnum", "sword_dance", "shield_bash", "provoke", "demoralizing_shout", "endure", "hp_recovery",
    "firebolt", "coldbolt", "lightning", "soul_strike", "napalm", "fire_wall", "frost_diver", "sight", "thunderstorm",
    "double_strafe", "arrow_shower", "arrow_rain", "arrow_repel", "retreat", "arcane_shot", "fire_arrow", "concentration",
    "heal", "holy_light", "ruwach", "decrease_agi", "signum_crucis", "aqua_benedicta", "blessing", "holy_smite",
    "envenom", "sand_attack", "hiding", "throw_stone", "poison_bomb", "shadowstep", "fan_of_knives", "caltrops",
    "mammonite", "cart_revolution", "zeny_rain", "cart_rush", "vending", "crazy_uproar", "enlarge_weight",
    "tornado_kick", "heel_drop", "roundhouse", "counter_kick", "sprint",
    "shuriken", "kunai", "huuma", "flaming_petals", "lightning_strike", "mirror_image",
    "triple_action", "rapid_shower", "spread_attack", "desperado", "ground_drift", "tracking",
  ];
  for (const game of [world(), world(...crowd)]) {
    for (const src of firstJobs) {
      assert.equal(factor(game, src), 1, src);
      assert.equal(poisonDamageFactor(game, target, { src }), 1, src);
    }
  }
});

test("PvE, PvP, duels and guild war use the same modifiers without reapplying them to final damage", () => {
  for (const src of [undefined, "bash", "spear_boomerang", "advanced_martyr", "toString"]) {
    assert.equal(factor(world(), src), 1);
  }
  for (const game of [world(), world(...crowd)]) {
    for (const mode of [{pvp:{}}, {pvp:{duel:true}}, {guildWar:{}}]) {
      const battle = {...game, ...mode};
      for (const src of ["bash", "brandish_spear", "bowling_bash", "advanced_spiral", "advanced_sharpshot"]) {
        assert.equal(factor(battle, src), factor(game, src));
        assert.equal(factor(battle, src, {final:true}), 1);
      }
      assert.equal(poisonDamageFactor(battle, target, {src:"venom_dust"}), factor(game, "venom_dust"));
      assert.equal(poisonDamageFactor(battle, target, {src:"venom_dust", final:true}), 1);
    }
  }
});

test("only local living enemies move the multiplier between the two limits", () => {
  const ignored = [{x:191,y:10}, {x:0,y:0,hiddenUntil:2}, {x:8,y:9,dead:true}, {x:10,y:10,removed:true}, {x:8,y:9,hp:0}];
  for (const src of ["chain_combo", "combo_finish"]) {
    const a = factor(world(), src), b = factor(world(...crowd), src);
    assert.ok(a > 1 && b > 1);
    assert.equal(factor(world(...ignored), src), a);
    assert.equal(factor(world(...crowd.slice(0, 4)), src), b);
    assert.ok(Math.abs(factor(world(...crowd.slice(0, 2)), src) - (a+b)/2) < 1e-10);
    assert.equal(factor({...world(), isSkillTest:true, config:{count:40}}, src), a);
    assert.equal(factor({...world(...crowd), standaloneParty:{}}, src), b);
  }
  assert.ok(factor(world(), "chain_combo") > factor(world(...crowd), "chain_combo"));
  assert.ok(factor(world(), "combo_finish") < factor(world(...crowd), "combo_finish"));
});

test("Bowling Bash boosts the secondary collision only, even when the initial target is surrounded", () => {
  const src = "bowling_bash";
  const collision = { part: "Bolos" };
  for (const [game, base] of [
    [world(), 2.4967],
    [world(crowd[0], crowd[1]), (2.4967 + 2.036) / 2],
    [world(...crowd), 2.036],
  ]) {
    assert.equal(factor(game, src), base);
    assert.equal(factor(game, src, collision), base * 1.75);
    assert.equal(factor(game, src, { ...collision, final: true }), 1);
    for (const mode of [{ pvp: {} }, { guildWar: {} }]) {
      assert.equal(factor({ ...game, ...mode }, src, collision), base * 1.75);
    }
    assert.equal(factor(game, "bash", collision), 1);
  }
});

test("Spiral Pierce gets 10% extra damage only while its target is isolated", () => {
  const spiral = game => factor(game, "advanced_spiral");
  const base = 1.9501;
  const isolated = spiral(world());
  assert.ok(Math.abs(isolated / base - 1.1) < 1e-10);
  // Check the same target again after its neighbour exits between strikes.
  const neighbour = { x: 190, y: 10 };
  const game = world(neighbour);
  assert.equal(spiral(game), base);
  neighbour.x++;
  assert.equal(spiral(game), isolated);
  assert.equal(spiral(world(...crowd)), base);
  assert.equal(spiral(world({ x: 191, y: 10 }, { ...target, dead: true },
    { ...target, removed: true }, { ...target, hiddenUntil: 2 })), isolated);
});

test("Sharp Shooting rewards piercing and Chain Crush only buffs the finisher", () => {
  for (const game of [world(), world(...crowd)]) {
    assert.ok(factor(game, "advanced_sharpshot", { pierced: true }) > factor(game, "advanced_sharpshot"));
    assert.equal(factor(game, "advanced_chain_crush", { finisher: false }), 1);
    assert.ok(factor(game, "advanced_chain_crush", { finisher: true }) > 1);
  }
});

test("poison dosing is opt-in and the two advanced poison fields retain their status damage", () => {
  const game = world(...crowd);
  assert.ok(poisonDamageFactor(game,target,{src:"venom_dust"}) > 1);
  assert.equal(poisonDamageFactor(game,target,{src:"venom_dust",final:true}), 1);
  for (const src of ["envenom", "advanced_cultivation", "advanced_create_poison"]) {
    assert.equal(poisonDamageFactor(game,target,{src}), 1);
  }
});

test("healing and support skills retain their values", () => {
  const game = { ...world(...crowd), stats: {skillHealMult:1.25} };
  for (const src of ["heal", "sanctuary", "deluge", "advanced_soul_drain", "potion_pitcher", "advanced_slim_pitcher"]) {
    assert.equal(factor(game,src), 1);
  }
  assert.equal(factor(game,"aqua_benedicta"), 1);
  assert.equal(skillHealing(game,100),125);
});
