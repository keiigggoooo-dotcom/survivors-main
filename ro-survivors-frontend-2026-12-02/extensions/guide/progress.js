// What a question may tell the guide server about the character. The browser
// and the server share this list: no names, ids, chat, settings or free text.
const count = value => Number.isFinite(value) ? Math.max(0, Math.min(1e9, Math.round(value))) : 0;
const label = value => typeof value === "string" ? value.replace(/[<>\x00-\x1f]/g, "").slice(0, 100) : "";
const rows = (value, limit, read) => (Array.isArray(value) ? value : []).slice(0, limit).map(item => read(item ?? {}));
const records = ["runs", "wins", "totalKills", "bestLevel", "bestTime"];

export function sanitizeProgress(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return {
    job: label(value.job), level: count(value.level), jobLevel: count(value.jobLevel), gearScore: count(value.gearScore),
    stats: Object.fromEntries(["str", "agi", "vit", "int", "dex", "luk"]
      .filter(key => Number.isFinite(value.stats?.[key])).map(key => [key, count(value.stats[key])])),
    record: Object.fromEntries(records.filter(key => Number.isFinite(value.record?.[key])).map(key => [key, count(value.record[key])])),
    kafra: count(value.kafra), dust: count(value.dust), inventoryCount: count(value.inventoryCount),
    equipment: rows(value.equipment, 16, item => ({ slot: label(item.slot), name: label(item.name), refine: count(item.refine),
      cards: rows(item.cards, 8, label) })),
    resources: rows(value.resources, 260, item => ({ kind: item.kind === "card" ? "card" : "material", name: label(item.name), count: count(item.count) })),
    talents: rows(value.talents, 120, item => ({ name: label(item.name), rank: count(item.rank) })),
    pets: rows(value.pets, 40, item => ({ name: label(item.name), intimacy: count(item.intimacy), accessory: item.accessory === true, active: item.active === true })),
    stages: rows(value.stages, 50, stage => ({ name: label(stage.name), gsMin: count(stage.gsMin), jobLvMin: count(stage.jobLvMin),
      unlocked: stage.unlocked === true, cleared: stage.cleared === true,
      needMvp: label(stage.needMvp), mvpOk: stage.mvpOk === true, storyOk: stage.storyOk === true })),
  };
}
