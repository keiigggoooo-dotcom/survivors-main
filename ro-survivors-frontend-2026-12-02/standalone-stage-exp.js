export const STAGE_EXP_DEFAULT = 5000000;

export const STAGE_EXP_MULTIPLIERS = Object.freeze({
  prontera: STAGE_EXP_DEFAULT,
  sewer: STAGE_EXP_DEFAULT,
  sunken: STAGE_EXP_DEFAULT,
  byalan: STAGE_EXP_DEFAULT,
  payon: STAGE_EXP_DEFAULT,
  payon_cave: STAGE_EXP_DEFAULT,
  prt_castle: STAGE_EXP_DEFAULT,
  geffen: STAGE_EXP_DEFAULT,
  goblin_camp: STAGE_EXP_DEFAULT,
  goblin_throne: STAGE_EXP_DEFAULT,
  louyang: STAGE_EXP_DEFAULT,
  pyramid: STAGE_EXP_DEFAULT,
  orc_village: STAGE_EXP_DEFAULT,
  labyrinth: STAGE_EXP_DEFAULT,
  glast_heim: STAGE_EXP_DEFAULT,
  geffen_dungeon: STAGE_EXP_DEFAULT,
  clock_tower: STAGE_EXP_DEFAULT,
  ant_nest: STAGE_EXP_DEFAULT,
  biolab: STAGE_EXP_DEFAULT,
  p2p: STAGE_EXP_DEFAULT,
  p2p_private_plaza: STAGE_EXP_DEFAULT,
  private_plaza: STAGE_EXP_DEFAULT,
});

export function stageExpMultiplier(stage) {
  const value = STAGE_EXP_MULTIPLIERS[stage];
  return Number.isFinite(value) ? value : STAGE_EXP_DEFAULT;
}
