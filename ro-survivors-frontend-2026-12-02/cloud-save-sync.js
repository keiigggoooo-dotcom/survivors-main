import {maxBagDeltaItems} from "./bag-changes.js";
import {STORAGE_KEYS} from "./kafra-storage.js";

export {sameProgress, createCheckpointBudget} from "./cloud-checkpoint.js";
export {gearDeltaLimit} from "./save-limits.js";

// PostgreSQL JSONB may reorder object properties. Array order is progress.
function canonicalJSON(data) {
  return JSON.stringify(data, (_, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
}

async function fingerprint(data) {
  const encoded = new TextEncoder().encode(canonicalJSON(data));
  const hash = await crypto.subtle.digest("SHA-256", encoded);
  const digest = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  return {digest, bytes: encoded.byteLength};
}

// This is a wire limit, not the bag capacity. The inventory also contains
// pieces worn by all characters. Legacy oversized bags use the full-save path.
export {maxBagDeltaItems};

// Each range [start, length] refers to the original acknowledged array. A
// changed or new item is sent literally. This works for sales, swaps and
// duplicate legacy UIDs without persisting a second bag or a queue of edits.
function fullBagPatch(previous, current, revision) {
  if (!revision || !Array.isArray(previous) || !Array.isArray(current) ||
      !previous.length || !current.length ||
      previous.length > maxBagDeltaItems || current.length > maxBagDeltaItems) return null;
  const before = previous.map(canonicalJSON);
  const after = current.map(canonicalJSON);
  const patch = {base:revision, count:current.length};
  if (before.length !== after.length || after.some((piece,i) => piece !== before[i])) {
    const positions = new Map();
    for (let i = before.length - 1; i >= 0; i--) {
      if (!positions.has(before[i])) positions.set(before[i], []);
      positions.get(before[i]).push(i);
    }
    const parts = [];
    for (let i = 0; i < after.length; i++) {
      const index = positions.get(after[i])?.pop();
      const last = parts.at(-1);
      if (index === undefined) parts.push(current[i]);
      else if (Array.isArray(last) && last[0] + last[1] === index) last[1]++;
      else parts.push([index,1]);
    }
    patch.parts = parts;
  }
  return patch;
}

function compactBagPatch(current, patch) {
  if (!patch) return null;
  const encoder = new TextEncoder();
  const saved = encoder.encode(JSON.stringify(current)).byteLength - encoder.encode(JSON.stringify(patch)).byteLength;
  return saved > 0 ? {patch, saved} : null;
}

export function bagDelta(previous, current, revision) {
  return compactBagPatch(current, fullBagPatch(previous, current, revision));
}

// Derive the candidate from operation records, independently of the full
// content comparison. Only touched items need their nested values compared.
// A UID is an index hint, never an identity for ambiguous legacy equipment.
const bagPositions = new WeakMap();
function trackedBagPatch(previous, current, revision, edits) {
  const patch = {base:revision, count:current.length};
  if (!edits?.length) return patch;
  let positions = bagPositions.get(previous);
  if (!positions) {
    positions = new Map(previous.map((item, index) => [item.uid, index]));
    bagPositions.set(previous, positions);
  }
  if (positions.size !== previous.length) return null;
  const dirty = new Set(edits.map(entry => entry.uid));
  const seen = new Set();
  const parts = [];
  for (const item of current) {
    if (seen.has(item.uid)) return null;
    seen.add(item.uid);
    const index = positions.get(item.uid);
    if (index === undefined && !dirty.has(item.uid)) return null;
    if (index === undefined || (dirty.has(item.uid) && canonicalJSON(previous[index]) !== canonicalJSON(item))) {
      parts.push(item);
    } else {
      const last = parts.at(-1);
      if (Array.isArray(last) && last[0]+last[1] === index) last[1]++;
      else parts.push([index,1]);
    }
  }
  for (const uid of positions.keys()) if (!seen.has(uid) && !dirty.has(uid)) return null;
  if (parts.length !== 1 || !Array.isArray(parts[0]) || parts[0][0] !== 0 || parts[0][1] !== previous.length) {
    patch.parts = parts;
  }
  return patch;
}

// Report categories without logging an account, UID, or item payload.
function missedFields(previous, current, edits) {
  const known = new Set(edits?.map(entry => entry.uid));
  const old = new Map(previous.map(item => [item.uid, item]));
  const fields = new Set();
  for (const item of current) {
    const prior = old.get(item.uid);
    old.delete(item.uid);
    if (known.has(item.uid)) continue;
    if (!prior) fields.add("add");
    else for (const field of ["refine","cards","jewels","affixes","safe","isNew","tier"]) {
      if (canonicalJSON(prior[field]) !== canonicalJSON(item[field])) fields.add(field);
    }
  }
  for (const uid of old.keys()) if (!known.has(uid)) fields.add("remove");
  return [...fields];
}

// Shadow verification stays on for every eligible automatic upload. Compare
// before size filtering, so even a missed edit in a tiny bag is observable.
// The original algorithm also handles untrusted/ambiguous journals and UIDs.
export function verifiedBagDelta(previous, current, revision, edits, report = console.warn) {
  const full = fullBagPatch(previous, current, revision);
  if (!full || edits?.some(entry => entry.uid === null)) return compactBagPatch(current, full);
  const candidate = trackedBagPatch(previous, current, revision, edits);
  if (candidate && JSON.stringify(candidate) === JSON.stringify(full)) {
    return compactBagPatch(current, candidate);
  }
  report("Bag change tracking mismatch; using full comparison", {
    before:previous.length, after:current.length, tracked:edits?.length ?? 0,
    actions:[...new Set(edits?.map(entry => entry.action))],
    missed:missedFields(previous, current, edits),
  });
  return compactBagPatch(current, full);
}

// Snapshot arrays are read-only and reused while their stored JSON is identical.
// Compute the digest once per changed list. Receipts bind the whole save,
// including each storage version, even when the request only sends references.
const fingerprints = new WeakMap();
function listFingerprint(items) {
  if (!fingerprints.has(items)) fingerprints.set(items, fingerprint(items));
  return fingerprints.get(items);
}

// Keep the list only as long as its in-memory receipt is live. A serialized
// receipt never stores the equipment a second time or authorizes a guessed diff.
const receiptItems = new WeakMap();
const prefixes = new WeakMap();
const deltas = new WeakMap();
function withdrawalChange(before, items, base) {
  // Visit original (zero-based) positions once. A UID by itself is ambiguous
  // in legacy saves. The retained pieces must still be identical and in order.
  const remove = [];
  let next = 0;
  for (let i = 0; i < before.length; i++) {
    const piece = before[i], kept = items[next];
    if (kept && piece.uid === kept.uid && canonicalJSON(piece) === canonicalJSON(kept)) {
      next++;
      continue;
    }
    remove.push(i);
    if (remove.length > maxBagDeltaItems) return;
  }
  if (!remove.length) return;
  const change = {base, remove};
  // A checkpoint can coalesce withdrawals and new drops. Don't encode an
  // in-place edit or a reordering of existing gear as newly acquired items.
  if (next < items.length) {
    const ids = new Set(before.map(item => item.uid));
    const append = items.slice(next);
    if (append.some(item => ids.has(item.uid))) return;
    change.append = append;
  }
  return {change, bytes:new TextEncoder().encode(JSON.stringify(change)).byteLength - 1};
}

async function storageChange(items, known, allowRemoval, limit = maxBagDeltaItems) {
  const {digest, bytes} = await listFingerprint(items);
  const ref = {digest, count:items.length};
  if (known?.digest === digest && known.count === items.length) return {ref, bytes:0};
  const count = known?.count;
  if (Number.isSafeInteger(count) && count > 0 && count < items.length) {
    if (prefixes.get(items)?.count !== count) {
      prefixes.set(items, {count, result: fingerprint(items.slice(0,count))});
    }
    const before = await prefixes.get(items).result;
    if (before.digest === known.digest) {
      // Add the base/delta field names, quotes, brackets and 64 ASCII digest bytes.
      return {ref, bytes:bytes - before.bytes + 85, change:{base:known.digest, append:items.slice(count)}};
    }
  }
  const previous = allowRemoval && receiptItems.get(known);
  if (previous && count > 0 && previous.length === count && (await listFingerprint(previous)).digest === known.digest) {
    if (deltas.get(items)?.base !== known.digest) {
      deltas.set(items, {base:known.digest, diff:withdrawalChange(previous, items, known.digest)});
    }
    const diff = deltas.get(items).diff;
    if (diff && diff.change.remove.length <= limit) return {ref, ...diff};
  }
  return {ref, bytes:bytes + 9, change:{items}};
}

export async function measureProgress(data, known = {}, allowRemoval = false, limit = maxBagDeltaItems) {
  const versions = {};
  let projected = data, additional = 0;
  for (const key of STORAGE_KEYS) {
    if (!Array.isArray(data?.[key])) continue;
    const {ref, bytes} = await storageChange(data[key],known[key],allowRemoval,limit);
    receiptItems.set(ref, data[key]);
    versions[key] = ref;
    additional += bytes;
    if (projected === data) projected = {...data};
    projected[key] = ref;
  }
  const {digest, bytes} = await fingerprint(projected);
  return {digest, bytes: bytes + additional, versions};
}

export async function warehouseUpload(save, known = {}, allowRemoval = false, limit = maxBagDeltaItems) {
  const data = {...save.data};
  for (const key of STORAGE_KEYS) {
    if (!Array.isArray(data[key])) continue;
    const {ref, change} = await storageChange(data[key],known[key],allowRemoval,limit);
    data[key] = {...ref, ...change};
  }
  return {...save, data};
}

export async function expandWarehouse(save, read) {
  if (!save?.data) return save;
  const data = {...save.data};
  for (const key of STORAGE_KEYS) {
    const ref = data[key];
    if (ref === undefined || Array.isArray(ref)) continue;
    if (!/^[a-f0-9]{64}$/.test(ref?.digest)) throw new Error("Invalid warehouse reference");
    // Both transports carry the same ordered list in one response. Only
    // flatten the segment boundary, never an item's cards or affixes.
    const result = await read(ref.digest);
    let items = result;
    if (!Array.isArray(result) && Array.isArray(result?.parts) && result.parts.every(Array.isArray)) {
      items = result.parts.length === 1 ? result.parts[0] : result.parts.flat();
    }
    if (!Array.isArray(items) || items.length !== ref.count || (await listFingerprint(items)).digest !== ref.digest) {
      throw new Error("Missing warehouse version");
    }
    data[key] = items;
  }
  return {...save, data};
}

export async function progressDigest(data) {
  return (await measureProgress(data)).digest;
}

// Only an acknowledged snapshot from this lease can supply the omitted
// account block. lastLocal also tracks attempted writes, so it is not a base.
export function runCheckpoint(confirmed, {owner, lease, revision, entries, save, retainStorage = false}) {
  if (!owner || !lease || !revision || confirmed?.owner !== owner || confirmed.lease !== lease ||
      confirmed.revision !== revision) return null;
  const account = "ro-survivors.account.v1";
  if (!entries.has(account) || !save.data[account] || !Array.isArray(save.data["ro-survivors.characters.v1"]) ||
      save.data["ro-survivors.characters.v1"].some(hero =>
        ["inventory", "kafra", "dust", "cards", "materials", "jewels", "unlocks"].some(key => Object.hasOwn(hero, key)))) {
    return null;
  }
  // A removed run can be a settlement. Keep that whole transaction intact.
  for (const key of confirmed.entries.keys()) if (!entries.has(key)) return null;
  let changedRun = false;
  for (const [key, value] of entries) {
    if (value === confirmed.entries.get(key)) continue;
    if (!key.startsWith("ro-survivors.run.v1.")) return null;
    changedRun = true;
  }
  if (!changedRun) return null;
  const data = {...save.data};
  delete data[account];
  // Only a server advertising this extension keeps warehouse references.
  // The comparison above also covers removal, insertion and reordering.
  if (retainStorage) for (const key of STORAGE_KEYS) delete data[key];
  // Never send a truncated v1 save, even to an older server after rollback.
  return {format: "ro-survivors-run-v1", body: {...save, data}};
}

// Not bound to the play lease: a phone that was away past its expiry gets a
// new one, and must still recognise the save it uploaded just before.
export function uploadReceipt({owner, revision, uploadId, digest}) {
  return progressDigest([owner, revision ?? null, uploadId, digest]);
}

// Only a fresh read of an exact attempted write can establish a new base. An
// unanswered upload can still arrive after the next one was sent, so every
// attempt since the last confirmed version counts.
// A history restore replays a complete save, upload ID included, under a new
// revision. copies() lists the history revisions that hold the upload ID.
export async function recoverUpload({owner, base, receipts, cloud, copies}) {
  if (!receipts.length || !cloud?.uploadId || !cloud.revision || !cloud.digest ||
      cloud.revision === base?.revision || (base && base.owner !== owner)) return null;
  const {revision, uploadId, digest} = cloud;
  if (!receipts.includes(await uploadReceipt({owner, revision: base?.revision, uploadId, digest}))) return null;
  // A device handoff also files the current revision in history. Any other
  // revision holding this upload means the cloud was rolled back to it.
  const replayed = (await copies(uploadId)).some(copy => copy.revision !== revision);
  return replayed ? null : {owner, revision, digest};
}

export function reconcileProgress({owner, base, local, cloud, hasLocal, legacy = false}) {
  if (!cloud) {
    if (!hasLocal) return "idle";
    // An existing account whose last cloud save disappeared is not a first upload.
    return base ? "missing" : "upload";
  }
  if (local === cloud.digest) return "adopt";
  // Only an unchanged, verified cloud version can accept local changes.
  // The old shared slot could also have been edited by a guest.
  if (hasLocal && !legacy && base?.owner === owner &&
      base.revision === cloud.revision && base.digest === cloud.digest) return "upload";
  return "restore";
}
