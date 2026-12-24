export const ADVANCED_JOB_HP_MULTIPLIER = 1.25;
export const ADVANCED_JOB_ATTRIBUTE_ATTACK_MULTIPLIER = 1.15;

export function applyMaxHpMultiplier(stats, multiplier) {
  if (stats.ext?.advancedJob) stats.maxHpMultiplier *= multiplier;
  else stats.maxHp *= multiplier;
}

// VIT scales flat HP from gear, cards and talents as it does for every other
// job, so advancing never lowers max HP. Only the job's base HP gains the 25%.
export function applyAdvancedJobHp(stats, vitMultiplier) {
  const flatHp = stats.maxHp - stats.baseMaxHp;
  const baseHp = Math.floor(stats.baseMaxHp * vitMultiplier * ADVANCED_JOB_HP_MULTIPLIER);
  stats.maxHp = (baseHp + flatHp * vitMultiplier) * (1 + stats.maxHpPct) * stats.maxHpMultiplier;
}
