export const RED_RELIC_SOURCE =
  "Project gear catalog (Ae), normalized to quality 5 (Relic) and tier 4. Maya's existing 2234/2235/2615 entries are retained; the remaining entries are explicitly listed as this shop's Red Relic catalog because no separate red-relic source table exists.";

export const RED_RELIC_QUALITY = 5;
export const RED_RELIC_TIER = 4;
export const RED_RELIC_PRICE = 60;

export function buildRedRelicCatalog(definitions) {
  const allowedSlots = new Set(["weapon", "armor", "shield", "head_top", "head_mid", "head_low", "garment", "shoes", "acc"]);
  return Object.entries(definitions)
    .filter(([, definition]) => definition && allowedSlots.has(definition.slot))
    .map(([id, definition]) => ({
      id: Number(id),
      name: definition.name ?? String(id),
      slot: definition.slot,
      wtype: definition.wtype ?? null,
      jobs: Array.isArray(definition.jobs) ? [...definition.jobs] : null,
      quality: RED_RELIC_QUALITY,
      tier: RED_RELIC_TIER,
      price: RED_RELIC_PRICE,
      source: RED_RELIC_SOURCE,
    }))
    .filter(entry => Number.isFinite(entry.id))
    .sort((a, b) => a.slot.localeCompare(b.slot) || a.name.localeCompare(b.name) || a.id - b.id);
}
