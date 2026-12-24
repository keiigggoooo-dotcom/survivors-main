// The rental panel and the expedition use the same bonus values.
const hammerDamagePct = 10;
const beltPoints = 15;
const bootsSpeedPct = 12;
const bootsHpPct = 12;
const necklacePoints = 8;
const helmReductionPct = 10;

export const guildArtifacts = [
  [1530, "雷神之錘", `造成的傷害 +${hammerDamagePct}% · 劍士、服事、商人系手持雷錘，其他職業保留原武器外觀`],
  [2629, "雷神腰帶", `STR、INT、DEX 各 +${beltPoints} · 金色腰扣與暖光`],
  [2410, "史雷普尼爾之靴", `移動速度 +${bootsSpeedPct}%、最大生命 +${bootsHpPct}% · 銀白羽翼靴`],
  [2630, "女神頸鍊", `六圍各 +${necklacePoints}（STR、AGI、VIT、INT、DEX、LUK）· 六角紅寶石與玫瑰光暈`],
  [5022, "太陽神頭盔", `減傷 ${helmReductionPct}% · 取代頭上及頭中外觀，保留原裝備能力`],
];

const artifactIds = new Set(guildArtifacts.map(([item]) => item));
export const isGuildArtifact = item => artifactIds.has(item);

// Only the authenticated snapshot can supply an active rental. Never store a
// loan on a character or in a save. A peer’s cosmetic ID grants no stats.
export function createGuildRental(onChange, refresh) {
  let active, expiry, verification, otherExpiry;
  function setActive(item) {
    const previous = active;
    active = item;
    if (previous !== item) onChange(item, previous);
  }
  return {
    current: () => active,
    sync(guild, serverTime, elapsed = 0) {
      clearTimeout(expiry);
      clearTimeout(verification);
      clearTimeout(otherExpiry);
      // Use server time and account for the request trip. Never extend the
      // lease using the local wall clock or an older cached snapshot.
      const now = Date.parse(serverTime) + elapsed;
      if (!guild?.member_id || !Number.isFinite(now) || elapsed < 0) return setActive(undefined);
      let mine, remaining, next = Infinity;
      for (const [id, inventory] of Object.entries(guild.artifact_chest?.artifacts ?? {})) {
        for (const loan of inventory.loans) {
          const ms = Date.parse(loan.expires_at) - now;
          if (!(ms > 0)) continue;
          if (loan.borrower !== guild.member_id) {
            next = Math.min(next,ms);
            continue;
          }
          if (mine !== undefined || !isGuildArtifact(Number(id))) return setActive(undefined);
          mine = Number(id);
          remaining = ms;
        }
      }
      if (next < Infinity) otherExpiry = setTimeout(refresh,next);
      if (mine === undefined) return setActive(undefined);
      expiry = setTimeout(() => {
        clearTimeout(verification);
        setActive(undefined);
        refresh();
      },remaining);
      // The ordinary poll runs every 15s. If confirmation is lost for a
      // minute, suspend the bonus until a fresh snapshot confirms the loan.
      function suspend() {
        verification = setTimeout(suspend,15000);
        setActive(undefined);
        refresh();
      }
      if (elapsed >= 60000) return suspend();
      verification = setTimeout(suspend,60000 - elapsed);
      setActive(mine);
    },
  };
}

export function applyGuildAttributes(stats, item) {
  // Add points once, before the skill's own scaling and diminishing returns.
  if (item === 2629) {
    for (const key of ["str","int","dex"]) stats[key] += beltPoints;
  }
  if (item === 2630) {
    for (const key of ["str","agi","vit","int","dex","luk"]) stats[key] += necklacePoints;
  }
  // Multiplying damage here avoids scaling ATK/MATK through the power curve.
  if (item === 1530) stats.damageMult *= 1 + hammerDamagePct / 100;
  // Use the same defense caps as regular equipment.
  if (item === 5022) stats.damageReduction += helmReductionPct / 100;
}

export function applyGuildBoots(stats, item) {
  if (item === 2410) {
    stats.maxHp *= 1 + bootsHpPct / 100;
    stats.speedMult *= 1 + bootsSpeedPct / 100;
  }
}

export function guildTownEquip(equip, item) {
  return item === 5022 ? {...equip, headTop:5022, headMid:undefined} : equip;
}

export function setGuildArtifact(game, rental) {
  const item = game.guildExpedition && isGuildArtifact(rental) ? rental : undefined;
  if (game.guildArtifact === item) return false;
  game.guildArtifact = item;
  return true;
}

export function refreshGuildArtifact(game, item) {
  if (!game?.guildExpedition || !setGuildArtifact(game,item)) return;
  const hp = game.hp, previous = game.stats.maxHp;
  game.recomputeStats();
  // Recomputing normally heals any increase in max HP. A repeated loan
  // must not become a free heal or revive a fallen hero.
  game.hp = Math.min(game.stats.maxHp, hp * game.stats.maxHp / previous);
}
