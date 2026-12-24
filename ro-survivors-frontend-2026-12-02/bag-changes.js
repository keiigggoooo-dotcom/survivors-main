// A draft may be discarded (cancel, practice mode, stale character). Keep its
// edits with the actual array until the game writes that array to a save slot.
export const BAG = "ro-survivors.account.v1";
// Includes up to 20 heroes × 10 equipped pieces in addition to 1,000 unequipped items.
export const maxBagDeltaItems = 1200;
const drafts = new WeakMap();

export function editGear(inventory, item, action) {
  let edits = drafts.get(inventory);
  if (!edits) drafts.set(inventory, edits = new Map());
  edits.set(item.uid, action);
  return item;
}

export function addGear(inventory, item) {
  return inventory.push(editGear(inventory, item, "add"));
}

export function filterGear(inventory, keep, action) {
  const next = inventory.filter((item, index) => {
    if (keep(item, index)) return true;
    editGear(inventory, item, action);
    return false;
  });
  if (drafts.has(inventory)) drafts.set(next, drafts.get(inventory));
  return next;
}

// A transfer writes a copy before modifying the visible bag. Do not mutate
// the original draft if the transfer fails or the selected items are stale.
export function transferGear(inventory, next, moved, action) {
  const edits = new Map(drafts.get(inventory));
  for (const item of moved) edits.set(item.uid, action);
  drafts.set(next, edits);
}

export function clearGearDraft(inventory) {
  drafts.delete(inventory);
}

export function writeBag(storage, key, json, inventory) {
  const edits = drafts.get(inventory);
  storage.setItem(key, json, edits ?? new Map());
  clearGearDraft(inventory);
}

// A journal is optional. A damaged journal must not prevent the next save.
export function readBagChanges(value) {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.length > maxBagDeltaItems ||
      !value.every(entry => entry && typeof entry.action === "string" &&
        (entry.uid === null || typeof entry.uid === "string"))) {
    return [{uid:null, action:"untracked"}];
  }
  return value;
}

// No item data is duplicated here. One immutable entry per UID suffices.
// An unknown write (legacy writer, direct storage access) or an overflowing
// journal requires a full comparison until that snapshot is acknowledged.
export function mergeBagChanges(previous, edits) {
  const unknown = () => [{uid:null, action:"untracked"}];
  if (!edits || previous?.some(entry => entry.uid === null)) return unknown();
  if (!edits.size) return previous;
  const pending = new Map(previous?.map(entry => [entry.uid, entry]));
  for (const [uid, action] of edits) {
    if (typeof uid !== "string" || !uid || uid.length > 96) return unknown();
    pending.set(uid, {uid, action});
    if (pending.size > maxBagDeltaItems) return unknown();
  }
  return [...pending.values()];
}

// Snapshot entries are replaced, never mutated. A later edit of the very
// same item has a new identity, even if the action is identical. A broadcast
// from a different tab also gets new identities and cannot be cleared here.
export function remainingBagChanges(current, sent) {
  const confirmed = new Set(sent);
  const remaining = current.filter(entry => !confirmed.has(entry));
  return remaining.length === current.length ? current : remaining.length ? remaining : null;
}
