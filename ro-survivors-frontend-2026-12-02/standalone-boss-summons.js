// Boss summons that are stronger than the same monster in the waves.
// Baphomet's "¡Hijos míos!" calls up Baphomet Jr. with three times the HP and
// damage of a wave Baphomet Jr.; EXP and drops stay those of a normal one.
const SUMMON_POWER = Object.freeze({ baphomet: Object.freeze({ baphomet_jr: 3 }) });
export const MAX_SUMMON_POWER = 10;

export function bossSummonPower(boss, id) {
  const table = boss?.def && Object.hasOwn(SUMMON_POWER, boss.def.id) ? SUMMON_POWER[boss.def.id] : null;
  const power = table && Object.hasOwn(table, id) ? table[id] : 1;
  return Number.isFinite(power) && power > 1 ? power : 1;
}

// Host or solo: scale a summon right after it spawns. Returns the enemy (or
// the spawn's null) so the caller's spawn check keeps working.
export function empowerSummon(enemy, power) {
  if (!enemy || !(power > 1)) return enemy;
  enemy.maxHp = enemy.hp = Math.max(1, Math.round(enemy.maxHp * power));
  enemy.damage = Math.max(1, Math.round(enemy.damage * power));
  enemy.summonPower = power;
  return enemy;
}

// Party: the host sends the power as an optional eighth field of a spawn row.
export function summonPowerRow(enemy) {
  return enemy.summonPower > 1 ? [enemy.summonPower] : [];
}

// Party members already receive the host's max HP; they only scale the damage
// their own copy deals. Anything outside the known range counts as a normal mob.
export function applyReceivedSummonPower(enemy, value) {
  if (!Number.isFinite(value) || value <= 1 || value > MAX_SUMMON_POWER) return enemy;
  enemy.damage = Math.max(1, Math.round(enemy.damage * value));
  enemy.summonPower = value;
  return enemy;
}
