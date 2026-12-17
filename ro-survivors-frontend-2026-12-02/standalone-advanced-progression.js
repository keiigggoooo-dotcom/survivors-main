export const ADVANCED_JOB_HP_MULTIPLIER = 1.25;
export const ADVANCED_JOB_ATTRIBUTE_ATTACK_MULTIPLIER = 1.15;

export function applyMaxHpMultiplier(stats, multiplier) {
  if (stats.ext?.advancedJob) stats.maxHpMultiplier *= multiplier;
  else stats.maxHp *= multiplier;
}

export function applyAdvancedJobHp(stats, vitMultiplier) {
  const flatHp = stats.maxHp - stats.baseMaxHp;
  const baseHp = Math.floor(stats.baseMaxHp * vitMultiplier * ADVANCED_JOB_HP_MULTIPLIER);
  stats.maxHp = (baseHp + flatHp) * (1 + stats.maxHpPct) * stats.maxHpMultiplier;
}
