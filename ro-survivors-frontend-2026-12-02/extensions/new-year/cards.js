// New Year Festival cards (docs/new-year-cards.md). Regular monsters drop their cards in battle; the
// minibosses, the firebird and the Samurai Specter leave theirs in the shrine maiden's capsules.
// Amatsu Kaphas share the Kapha card of the Louyang festival. Pounded Mochi has no card in the
// client, so 95103 is our own.

export const NEW_YEAR_CARDS = Object.freeze({
  karakasa: 4286, increase_soil: 4231, poison_toad: 4175, blazzer: 4215, antique_firelock: 4160,
  miyabi_ningyo: 4208, shinobi: 4230, tengu: 4282, event_ricecake: 95103, kasa: 4431, incantation_samurai: 4263,
});
// Monsters that drop another monster's card.
export const NEW_YEAR_SHARED_CARDS = Object.freeze({ amatsu_kapha: 4287 });

// Ball index -> cards and the chance that one opening gives a card, as in the other festivals.
export const NEW_YEAR_BALL_CARDS = Object.freeze({
  6: Object.freeze([4208, 4230, 4282, 95103]), 7: Object.freeze([4431]), 8: Object.freeze([4263]),
});
export const NEW_YEAR_BALL_CARD_RATES = Object.freeze({ 6: .01, 7: .02, 8: .02 });
export const NEW_YEAR_UNIQUE_CARDS = Object.freeze([4431, 4263]);

// English (the manifest's name), Traditional Chinese (the Taiwan client's), Portuguese, Japanese.
export const NEW_YEAR_CARD_NAMES = Object.freeze([
  ["Karakasa Card", "傘妖卡片", "Carta Karakasa", "カラカサカード"],
  ["Increase Soil Card", "米糕卡片", "Carta Increase Soil", "息壌カード"],
  ["Poison Toad Card", "牛蛙卡片", "Carta Sapo Venenoso", "毒ヒキガエルカード"],
  ["Blazer Card", "火焰妖卡片", "Carta Blazer", "ブレイザーカード"],
  ["Firelock Soldier Card", "武士火槍兵卡片", "Carta Soldado Firelock", "古式銃兵カード"],
  ["Miyabi Doll Card", "米雅畢卡片", "Carta Boneca Miyabi", "雅人形カード"],
  ["Shinobi Card", "火忍西怒畢卡片", "Carta Shinobi", "忍者カード"],
  ["Tengu Card", "天狗卡片", "Carta Tengu", "天狗カード"],
  ["Pounded Mochi Card", "麻糬卡片", "Carta Mochi", "モチリンカード"],
  ["Kasa Card", "火鳥卡片", "Carta Kasa", "カーサカード"],
  ["Samurai Specter Card", "元靈武士卡片", "Carta Espectro Samurai", "怨霊武士カード"],
]);

export const UMBRELLA = Object.freeze({ every: 10 });
export const SOIL_GUARD = .05;
export const TOAD_MELEE = .08;
export const BLAZER_BURN = Object.freeze({ chance: .05, seconds: 3, power: .5 });
export const FIRELOCK = Object.freeze({ damage: .08, refine: 9, refined: .02 });
export const MIYABI_ICE = .06;
export const MIYABI_SKILLS = Object.freeze(["coldbolt", "frost_diver", "frost_nova", "storm_gust"]);
export const SHINOBI_CLOAK = Object.freeze({ chance: .05, seconds: 2, cooldown: 15 });
export const TENGU_FEAST = Object.freeze({ heal: .15, speed: .10, seconds: 5 });
export const KASA_BOLT = Object.freeze({ chance: .08, skill: "firebolt", level: 5 });
export const SAMURAI_CURSE = Object.freeze({ damage: .20, every: 10, drain: .03 });

const percent = value => `${Math.round(value * 1000) / 10}%`;

export function registerNewYearCards(define, { agi, int, luk, armor, flee, damage, maxHp, meat, extra, text }) {
  define(4286, "karakasa", "armor", [
    armor(1), extra("newYearUmbrella", () => text(
      `Cada ${UMBRELLA.every} s abre una sombrilla que detiene el siguiente proyectil que te alcance. No detiene habilidades de jefes.`,
      `Every ${UMBRELLA.every}s an umbrella opens and blocks the next projectile that reaches you. It does not block boss skills.`,
      `每 ${UMBRELLA.every} 秒撐開紙傘，擋下下一發射向你的投射物。頭目招式不算。`,
      `A cada ${UMBRELLA.every} s abre uma sombrinha que bloqueia o próximo projétil que atingir você. Não bloqueia habilidades de chefes.`,
      `${UMBRELLA.every}秒ごとに傘を開き、次に当たる飛び道具を1発防ぐ。ボスのスキルは防げない。`
    ))(1),
  ]);
  define(4231, "increase_soil", "shield", [
    extra("newYearBossGuard", amount => text(
      `Daño recibido de minijefes y MVP -${percent(amount)}.`,
      `Damage taken from minibosses and MVPs -${percent(amount)}.`,
      `受到小頭目與 MVP 的傷害 -${percent(amount)}。`,
      `Dano recebido de minichefes e MVPs -${percent(amount)}.`,
      `中ボスとMVPからの被ダメージ-${percent(amount)}。`
    ))(SOIL_GUARD),
  ]);
  define(4175, "poison_toad", "accessory", [
    extra("newYearMeleeDamage", amount => text(
      `Daño físico cuerpo a cuerpo +${percent(amount)}.`,
      `Melee physical damage +${percent(amount)}.`,
      `近戰物理傷害 +${percent(amount)}。`,
      `Dano físico corpo a corpo +${percent(amount)}.`,
      `近接物理ダメージ+${percent(amount)}。`
    ))(TOAD_MELEE),
  ]);
  define(4215, "blazzer", "accessory", [
    extra("newYearBurnChance", chance => text(
      `${percent(chance)} de probabilidad al golpear de quemar al objetivo ${BLAZER_BURN.seconds} s: cada segundo recibe ${BLAZER_BURN.power}× tu mayor valor entre ATK y MATK. No afecta a objetivos que ya arden.`,
      `${percent(chance)} chance on hit to burn the target for ${BLAZER_BURN.seconds}s, dealing ${BLAZER_BURN.power}× the higher of ATK and MATK each second. Targets already burning are not affected.`,
      `攻擊命中時有 ${percent(chance)} 機率點燃目標 ${BLAZER_BURN.seconds} 秒，每秒造成 ATK 或 MATK 較高者 ×${BLAZER_BURN.power} 的傷害。已在燃燒的目標不會重複點燃。`,
      `${percent(chance)} de chance ao acertar de queimar o alvo por ${BLAZER_BURN.seconds} s, causando ${BLAZER_BURN.power}× o maior entre ATK e MATK por segundo. Não afeta alvos que já estão queimando.`,
      `攻撃命中時、${percent(chance)}の確率で対象を${BLAZER_BURN.seconds}秒間燃やし、毎秒ATKとMATKの高い方の${BLAZER_BURN.power}倍のダメージ。燃焼中の対象には発動しない。`
    ))(BLAZER_BURN.chance),
  ]);
  define(4160, "antique_firelock", "shoes", [firelock(extra, text)]);
  define(4208, "miyabi_ningyo", "shoes", [
    int(3), extra("newYearIceDamage", amount => text(
      `Daño de Saeta de hielo, Ola de escarcha, Nova de escarcha y Ráfaga de tormenta +${percent(amount)}.`,
      `Cold Bolt, Frost Diver, Frost Nova and Storm Gust damage +${percent(amount)}.`,
      `冰箭術、冰凍術、霜凍之術與暴風雪的傷害 +${percent(amount)}。`,
      `Dano de Lanças de Gelo, Rajada Congelante, Congelar e Nevasca +${percent(amount)}.`,
      `コールドボルト、フロストダイバー、フロストノヴァ、ストームガストのダメージ+${percent(amount)}。`
    ))(MIYABI_ICE),
  ]);
  define(4230, "shinobi", "accessory", [
    agi(3), extra("newYearCloakChance", chance => text(
      `${percent(chance)} de probabilidad al recibir daño físico de ocultarte ${SHINOBI_CLOAK.seconds} s: los enemigos te pierden de vista.\nRecarga de ${SHINOBI_CLOAK.cooldown} s.`,
      `${percent(chance)} chance when taking physical damage to vanish for ${SHINOBI_CLOAK.seconds}s: enemies lose sight of you.\n${SHINOBI_CLOAK.cooldown}-second cooldown.`,
      `受到物理傷害時有 ${percent(chance)} 機率隱身 ${SHINOBI_CLOAK.seconds} 秒，敵人會失去目標。\n冷卻 ${SHINOBI_CLOAK.cooldown} 秒。`,
      `${percent(chance)} de chance ao sofrer dano físico de ficar oculto por ${SHINOBI_CLOAK.seconds} s: os inimigos perdem você de vista.\nRecarga de ${SHINOBI_CLOAK.cooldown} s.`,
      `物理ダメージを受けた時、${percent(chance)}の確率で${SHINOBI_CLOAK.seconds}秒間隠れ、敵が見失う。\n再使用まで${SHINOBI_CLOAK.cooldown}秒。`
    ))(SHINOBI_CLOAK.chance),
  ]);
  define(4282, "tengu", "accessory", [
    meat(TENGU_FEAST.heal), extra("newYearMeatSpeed", amount => text(
      `Al recoger carne, velocidad de movimiento +${percent(amount)} durante ${TENGU_FEAST.seconds} s.`,
      `Picking up meat gives movement speed +${percent(amount)} for ${TENGU_FEAST.seconds}s.`,
      `拾取肉後移動速度 +${percent(amount)}，持續 ${TENGU_FEAST.seconds} 秒。`,
      `Ao pegar carne, velocidade de movimento +${percent(amount)} por ${TENGU_FEAST.seconds} s.`,
      `肉を拾うと${TENGU_FEAST.seconds}秒間、移動速度+${percent(amount)}。`
    ))(TENGU_FEAST.speed),
  ]);
  define(95103, "event_ricecake", "headgear", [luk(3), maxHp(30)]);
  define(4431, "kasa", "garment", [
    flee(.03), extra("newYearBoltChance", chance => text(
      `<strong>Al golpear con daño físico</strong>, ${percent(chance)} de probabilidad de lanzar Saeta de fuego nivel ${KASA_BOLT.level} al objetivo. Su daño depende solo de MATK.`,
      `<strong>On a physical hit</strong>, ${percent(chance)} chance to cast Lv ${KASA_BOLT.level} Fire Bolt on the target. Its damage depends on MATK only.`,
      `<strong>物理命中時</strong>有 ${percent(chance)} 機率對目標施放 ${KASA_BOLT.level} 級火箭術，傷害只依 MATK 計算。`,
      `<strong>Ao acertar com dano físico</strong>, ${percent(chance)} de chance de lançar Lanças de Fogo nível ${KASA_BOLT.level} no alvo. O dano depende apenas de MATK.`,
      `<strong>物理攻撃命中時</strong>、${percent(chance)}の確率で対象にLv${KASA_BOLT.level}ファイアーボルトを発動。ダメージはMATKのみに依存。`
    ))(KASA_BOLT.chance),
  ]);
  define(4263, "incantation_samurai", "weapon", [
    damage(SAMURAI_CURSE.damage), extra("newYearCurse", share => text(
      `Los efectos que recuperan HP por segundo no funcionan. Cada ${SAMURAI_CURSE.every} s pierdes el ${percent(share)} de tu HP máximo.`,
      `Effects that restore HP every second do not work. Every ${SAMURAI_CURSE.every}s you lose ${percent(share)} of max HP.`,
      `每秒回復 HP 的效果無效。每 ${SAMURAI_CURSE.every} 秒失去最大 HP 的 ${percent(share)}。`,
      `Efeitos que recuperam HP por segundo não funcionam. A cada ${SAMURAI_CURSE.every} s você perde ${percent(share)} do HP máximo.`,
      `毎秒HPを回復する効果が無効になる。${SAMURAI_CURSE.every}秒ごとに最大HPの${percent(share)}を失う。`
    ))(SAMURAI_CURSE.drain),
  ]);
}

// Same stat as the Toy Soldier card, so the two add up. The engine passes the item the card sits in.
function firelock(extra, text) {
  const { damage, refine, refined } = FIRELOCK;
  const bonus = extra("xmasRangedPhysicalDamage", amount => text(
    `Daño físico a distancia +${percent(amount)}. Con el calzado a +${refine} o más, +${percent(amount * refined / damage)} adicional.`,
    `Ranged physical damage +${percent(amount)}. On shoes refined to +${refine} or higher, another +${percent(amount * refined / damage)}.`,
    `遠程物理傷害 +${percent(amount)}。鞋子精煉 +${refine} 以上時再 +${percent(amount * refined / damage)}。`,
    `Dano físico à distância +${percent(amount)}. Em calçados com refino +${refine} ou mais, +${percent(amount * refined / damage)} adicional.`,
    `遠距離物理ダメージ+${percent(amount)}。靴の精錬値が+${refine}以上の時、さらに+${percent(amount * refined / damage)}。`
  ))(damage);
  return { ...bonus, apply(stats, times, item) { bonus.apply(stats, item?.refine >= refine ? times * (damage + refined) / damage : times); } };
}

const alive = (game, enemy) => enemy && !enemy.dead && !enemy.removed && enemy.hp > 0 && !(enemy.hiddenUntil > game.time) && !enemy.trap;
// The battle service runs the guild war. In the other PvP modes only plain stats count.
const cardsOff = game => !!game.guildWar || !!game.pvp;

// The four ice spells deal more damage everywhere, like the Wizard card's fire spells.
export const iceSpellFactor = (stats, skill) =>
  stats.newYearIceDamage && MIYABI_SKILLS.includes(skill) ? 1 + stats.newYearIceDamage : 1;

export function newYearCardDamage(game, hit, isMeleePhysicalSkill) {
  const ext = game.stats.ext;
  const ice = hit?.final ? 1 : iceSpellFactor(ext, hit?.src);
  return ext.newYearMeleeDamage && !cardsOff(game) && isMeleePhysicalSkill(hit?.src) ? ice * (1 + ext.newYearMeleeDamage) : ice;
}

export function newYearBossGuard(game, attacker) {
  return attacker?.def?.boss && !cardsOff(game) ? game.stats.ext.newYearBossGuard ?? 0 : 0;
}

export function newYearCardOnHit(game, enemy, damage, hit, { tags, bolt, random = Math.random }) {
  const { newYearBurnChance = 0, newYearBoltChance = 0 } = game.stats.ext;
  if (damage <= 0 || cardsOff(game) || !alive(game, enemy)) return;
  if (newYearBurnChance && !(enemy.burnUntil > game.time) && random() < newYearBurnChance) {
    const { seconds, power } = BLAZER_BURN;
    game.ignite(enemy, Math.max(game.stats.atk, game.stats.matk) * power * seconds, undefined, true, seconds);
  }
  // Fire Bolt is magic, so it never triggers itself.
  if (!newYearBoltChance || !tags?.includes("physical") || hit?.part || hit?.final || random() >= newYearBoltChance) return;
  // After the current hit, so a kill here never races the hit that triggered it.
  game.schedule(.05, () => {
    if (!alive(game, enemy) || game.player.dead) return;
    game.newYearBolt ??= bolt();
    game.newYearBolt.fire(game, { kind: "enemy", e: enemy, all: [enemy], only: true });
  });
}

// Ordinary monsters' arrows, bullets and fireballs. Boss skills take their own path.
export function newYearUmbrella(game, fx) {
  if (!game.stats.ext.newYearUmbrella || cardsOff(game) || game.newYearUmbrellaAt > game.time) return false;
  game.newYearUmbrellaAt = game.time + UMBRELLA.every;
  fx?.block(game);
  return true;
}

// Called with the physical damage that really reached the player.
export function newYearCloak(game, fx, random = Math.random) {
  const chance = game.stats.ext.newYearCloakChance;
  if (!chance || cardsOff(game) || game.hp <= 0 || game.player.dead || game.newYearCloakAt > game.time || random() >= chance) return false;
  game.newYearCloakAt = game.time + SHINOBI_CLOAK.cooldown;
  game.hidePlayer(SHINOBI_CLOAK.seconds);
  fx?.vanish(game);
  return true;
}

export function newYearMeat(game) {
  if (game.stats.ext.newYearMeatSpeed && !cardsOff(game)) game.newYearMeatUntil = game.time + TENGU_FEAST.seconds;
}
export const newYearSpeed = game => game.newYearMeatUntil > game.time ? 1 + (game.stats.ext.newYearMeatSpeed ?? 0) : 1;

// The samurai's price also counts against players. A duel's HP belongs to the party service and the
// guild war's to the battle service: they take it there.
export const newYearCursed = game => (game.stats.ext.newYearCurse ?? 0) > 0;
export function newYearCurseTick(game) {
  if (!newYearCursed(game)) { game.newYearCurseAt = null; return; }
  if (game.guildWar || game.pvp?.duel || game.player.dead || game.hp <= 0) return;
  game.newYearCurseAt ??= game.time + SAMURAI_CURSE.every;
  if (game.time < game.newYearCurseAt) return;
  game.newYearCurseAt = game.time + SAMURAI_CURSE.every;
  game.losePlayerHp(Math.max(1, Math.round(game.stats.maxHp * game.stats.ext.newYearCurse)));
}

export function installNewYearCardHooks(hooks, { isMeleePhysicalSkill, tags, bolt }) {
  hooks.damageMult.push((game, enemy, hit) => newYearCardDamage(game, hit, isMeleePhysicalSkill));
  hooks.hit.push((game, enemy, damage, hit) => newYearCardOnHit(game, enemy, damage, hit, { tags: tags(hit?.src), bolt }));
  hooks.tick.push(newYearCurseTick);
}

// Saved runs keep the time left, so leaving and coming back resets nothing.
const timers = { newYearUmbrellaAt: UMBRELLA.every, newYearCloakAt: SHINOBI_CLOAK.cooldown,
  newYearMeatUntil: TENGU_FEAST.seconds, newYearCurseAt: SAMURAI_CURSE.every };

export function captureNewYearCardState(game) {
  const left = {};
  for (const key of Object.keys(timers)) if (game[key] > game.time) left[key] = game[key] - game.time;
  return Object.keys(left).length ? { newYearCardState: left } : {};
}

export function restoreNewYearCardState(game, saved) {
  if (!saved) return;
  for (const [key, max] of Object.entries(timers)) {
    if (Number.isFinite(saved[key]) && saved[key] > 0) game[key] = game.time + Math.min(saved[key], max);
  }
}
