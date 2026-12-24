// Shared by the browser battle and the authoritative PK and guild war server.
export const BOWLING_COLLISION = { length: 220, halfWidth: 40, ratio: .6 };
export const CHAIN_CRUSH_FINISHER = 1.8;

// Adjustments on top of weapon, talent and card scaling. A number is a
// flat factor. Pairs are [isolated, surrounded], except for Sharp Shooting
// [first hit, pierced hits]. Chain Crush applies its pair to the finisher only.
const damage = {
  // First jobs retain the original damage from the weapon registry.
  // Second jobs
  brandish_spear: 3.6456,
  charge_attack: 1.9924,
  pierce: [2.6793, 1.891],
  bowling_bash: [2.4967, 2.036],
  shield_charge: 1.8733,
  holy_cross: [3.1393, 2.1767],
  grand_cross: 3.3921,
  shield_boomerang: 1.1874,
  meteor_storm: 2.2851,
  fire_pillar: 1.6368,
  storm_gust: 2.0323,
  jupitel_thunder: [2.255, 1.2635],
  volcano: 1.9544,
  earth_spike: [1.8813, 1.2732],
  heavens_drive: [3.4271, 3.6589],
  blitz_beat: [1.5932, 1.4085],
  claymore_trap: 1.9885,
  beast_strafing: [2.3817, 1.8143],
  arrow_vulcan: [4.088, 2.2124],
  dissonance: [3.7171, 5.1573],
  magnus_exorcismus: [11.983, 8.582],
  finger_offensive: [2.2808, 1.7469],
  chain_combo: [4.3731, 2.4015],
  combo_finish: [3.5129, 9.3635],
  sonic_blow: [3.4528, 2.2785],
  grimtooth: [1.9049, 2.0107],
  venom_dust: [1.6695, 2.4061],
  back_stab: 1.746,
  graffiti: [2.4116, 3.756],
  axe_tornado: 2.097,
  axe_boomerang: [1.9935, 1.1588],
  rush_quake: 1.9352,
  ore_discovery: 2.1928,
  acid_terror: [1.8844, 1.8188],
  demonstration: 1.6773,
  call_homunculus: 1.6723,
  summon_flora: 1.6999,
  // Advanced jobs
  advanced_spiral: [2.14511, 1.9501],
  advanced_pressure: 2.3158,
  advanced_shield_chain: 1.9631,
  advanced_gravity: 1.9218,
  advanced_napalm_vulcan: [6.0846, 2.995],
  advanced_fog: 1.5978,
  advanced_spider_web: 1.5214,
  advanced_soul_burn: [6.3316, 2.0077],
  advanced_falcon_assault: 1.943,
  advanced_ankle_snare: 1.4741,
  advanced_freezing_trap: 1.5565,
  advanced_sharpshot: [1.505, 5.6474],
  advanced_frost_joke: 1.6012,
  advanced_marionette: 1.2532,
  advanced_moonlit: 1.4291,
  advanced_tarot: [3.2311, 1.9702],
  advanced_basilica: [6.9249, 4.9884],
  advanced_investigate: 1.7401,
  advanced_glacier_fist: [1.6748, 1.4616],
  advanced_chain_crush: [5.9208, 4.5239],
  advanced_palm_strike: [1.6561, 3.5812],
  advanced_create_poison: 1.9159,
  advanced_meteor_assault: [4.1791, 2.3021],
  advanced_close_confine: 1.519,
  advanced_strip_armor: [5.5743, 3.217],
  advanced_cart_termination: [2.7928, 1.887],
  advanced_shatter: 1.3314,
  advanced_hammer_fall: 1.4545,
  advanced_cultivation: [5.7437, 2.46],
};

// Local to the victim, so a distant pack does not affect a duel with a boss.
// Stop after four neighbours. Multiple hits in a combo see the current crowd.
function crowdWeight(game, target) {
  let nearby = 0;
  for (const other of game.enemies) {
    if (other === target || other.dead || other.hp <= 0 || other.removed || other.hiddenUntil > game.time) continue;
    const dx = other.x - target.x, dy = other.y - target.y;
    if (dx * dx + dy * dy <= 180 * 180 && ++nearby === 4) return 1;
  }
  return nearby / 4;
}

export function skillDamageFactor(game, target, hit) {
  // Final damage (e.g. critical splash) already includes the originating hit.
  if (!hit.src || hit.final || !Object.hasOwn(damage, hit.src)) return 1;
  const factor = damage[hit.src];
  if (typeof factor === "number") return factor;
  // Spiral Pierce gains 10% only in isolation. Even one neighbour keeps the original damage.
  if (hit.src === "advanced_spiral") return factor[crowdWeight(game, target) === 0 ? 0 : 1];
  if (hit.src === "advanced_sharpshot") return factor[hit.pierced ? 1 : 0];
  if (hit.src === "advanced_chain_crush" && !hit.finisher) return 1;
  const scale = factor[0] + (factor[1] - factor[0]) * crowdWeight(game, target);
  // Bolos marks only the collision behind the initial two strikes.
  return hit.src === "bowling_bash" && hit.part === "Bolos" ? scale * 1.75 : scale;
}

// Venom Dust applies poison without a direct hit. Scale each new dose once,
// never again on a tick or when the poison spreads.
export function poisonDamageFactor(game, target, hit) {
  return hit.src === "venom_dust" ? skillDamageFactor(game, target, hit) : 1;
}
