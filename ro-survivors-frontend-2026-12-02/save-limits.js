import {maxBagDeltaItems} from "./bag-changes.js";

export const maxFileBytes = 16 * 1024 * 1024;

// Servers predating limit negotiation accept at most 512 original positions.
export function gearDeltaLimit(claim) {
  const limit = claim?.gearDeltaLimit;
  return Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, maxBagDeltaItems) : 512;
}
