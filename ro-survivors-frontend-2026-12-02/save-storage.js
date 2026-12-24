import {BAG, mergeBagChanges, readBagChanges, remainingBagChanges} from "./bag-changes.js";
import {bindLegacySlot, slotPrefix} from "./save-slots.js";

// Only portable progress moves. Auth, sync markers, preferences and session
// data belong to other subsystems, even if they share an account prefix.
export const mailKey = "ro-survivors.mail.v1";
export const validLetterId = id => typeof id === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/.test(id) && id !== "constructor" && id !== "prototype";
export const validMailState = state => state !== null && typeof state === "object" && !Array.isArray(state)
  && Object.entries(state).every(([id, status]) => validLetterId(id) && (status === "read" || status === "deleted"));
export const isProgressKey = key => key === mailKey ||
  /^ro-survivors\.(?:(?:characters|account|warehouse|reserve|pets|achievements|cosmetics)\.v1|(?:run|stages-seen)\.v1\.[\w-]{1,40})$/.test(key);

function prefixOf(key) {
  const prefix = key.slice(0, key.lastIndexOf(":") + 1);
  if (prefix && (!prefix.startsWith(slotPrefix) ||
      !/^(?:guest|[^:]+:[^:]+):$/.test(prefix.slice(slotPrefix.length)))) return null;
  return isProgressKey(key.slice(prefix.length)) ? prefix : null;
}

// Internal metadata shares the slot transaction and revision. Keep it out
// of keys(), portable saves, cloud digests and legacy localStorage migration.
const journalSuffix = ":bag-changes.v1";
function writePrefix(key) {
  return prefixOf(key.endsWith(journalSuffix) ? key.slice(0, -journalSuffix.length) : key);
}

const database = "ro-survivors.progress.v1";
const storeName = "progress";
const migrated = slotPrefix + "indexeddb";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    let canceled = false;
    const fail = () => {
      canceled = true;
      clearTimeout(timer);
      reject(new Error("Cannot open local progress"));
    };
    const timer = setTimeout(fail, 10000);
    request.onblocked = request.onerror = fail;
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => {
      clearTimeout(timer);
      if (canceled) return request.result.close();
      resolve(request.result);
    };
  });
}

// A synchronous exception from put() must also roll back earlier requests.
function transaction(db, mode, run) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode, {durability: "strict"});
    const store = tx.objectStore(storeName);
    let failure;
    const guard = callback => () => {
      try { callback(); }
      catch (error) {
        failure = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(failure ?? tx.error ?? new Error("Local save aborted"));
    guard(() => run(store, guard))();
  });
}

// Keep the portable string in memory. IndexedDB stores a small manifest
// plus fixed IDs, so deleting one piece doesn't shift every following key.
const reserveKey = "ro-survivors.reserve.v1";
function reserveWrites(records, key, value, changes) {
  const index = key+":blocks";
  const prior = records.get(index) ?? [];
  const pieces = value===null ? [] : JSON.parse(value).map(item=>JSON.stringify(item));
  const blocks = [];
  let next=0;
  for (const id of prior) {
    const kept=[];
    for (const item of JSON.parse(records.get(key+":"+id))) {
      if (JSON.stringify(item)===pieces[next]) kept.push(pieces[next++]);
    }
    if (kept.length) blocks.push([id,"["+kept.join(",")+"]"]);
  }
  // An import or restore can replace the entire list.
  if (next<pieces.length) {
    blocks.length=0;
    for (let i=0;i<pieces.length;i+=128) blocks.push([blocks.length,"["+pieces.slice(i,i+128).join(",")+"]"]);
  }
  const ids = blocks.map(([id])=>id);
  const retained=new Set(ids);
  for (const id of prior) if (!retained.has(id)) changes.set(key+":"+id,null);
  for (const [id,json] of blocks) if (records.get(key+":"+id)!==json) changes.set(key+":"+id,json);
  changes.set(index,value===null ? null : ids);
  return {blocks:ids,count:pieces.length};
}

async function loadProgress(db, storage) {
  const old = new Map();
  for (const key of Object.keys(storage)) {
    if (prefixOf(key) === null) continue;
    const value = storage.getItem(key);
    if (value !== null) old.set(key, value);
  }
  // A prefix has a revision even when its last key was deleted. Never merge
  // old localStorage entries into an existing slot on retry or in another tab.
  const copied = new Set();
  if (old.size) await transaction(db, "readwrite", (store, guard) => {
    for (const prefix of new Set([...old.keys()].map(prefixOf))) {
      const current = store.get(prefix);
      current.onsuccess = guard(() => {
        if (current.result !== undefined) return;
        for (const [key, value] of old) if (prefixOf(key) === prefix) store.add(value, key);
        store.add(1, prefix);
        copied.add(prefix);
      });
    }
  });

  // Verify raw strings after commit, including malformed JSON. Do not remove
  // anything an older tab changed while the migration was in flight.
  let keys, values;
  await transaction(db, "readonly", store => {
    keys = store.getAllKeys();
    values = store.getAll();
  });
  const records = new Map(keys.result.map((key, i) => {
    const value = values.result[i];
    return [key, key.endsWith(journalSuffix) ? readBagChanges(value) : value];
  }));
  for (const [key, value] of records) {
    if (!key.endsWith(reserveKey) || typeof value==="string") continue;
    const items=value.blocks.flatMap(id=>JSON.parse(records.get(key+":"+id)));
    if (items.length!==value.count) throw Error("Incomplete reserve");
    records.set(key+":blocks",value.blocks);
    records.set(key,JSON.stringify(items));
  }
  for (const [key, value] of old) {
    if (copied.has(prefixOf(key)) && records.get(key) !== value) {
      throw new Error("Could not verify migrated progress");
    }
  }
  for (const [key, value] of old) {
    if (records.get(key) === value && storage.getItem(key) === value) storage.removeItem(key);
  }
  // A full old store can prevent pinning the legacy owner before migration.
  bindLegacySlot(storage);
  try {
    if (!storage.getItem(migrated)) storage.setItem(migrated, "1");
  } catch { /* Unrelated site data can still fill the old quota. */ }
  return records;
}

function warning(blocked) {
  const text = (es, en, zh, pt, ja) => ({ es, zh, pt, ja })[navigator.language.split("-")[0]] ?? en;
  const notice = document.createElement("div");
  notice.setAttribute("role", "alert");
  notice.style.cssText = "position:fixed;inset:0 0 auto;z-index:2147483647;padding:18px;background:#802419;color:white;text-align:center;font:16px/1.5 sans-serif";
  if (blocked) {
    notice.textContent = text("No se puede leer la partida local. Revisa los permisos de almacenamiento y el espacio libre antes de reintentar. ",
      "Cannot read local progress. Check site storage permissions and free space before retrying. ",
      "無法讀取本機存檔，已暫停載入。請確認網站儲存權限與剩餘空間後再試。 ",
      "Não foi possível ler o progresso local. Confira a permissão de armazenamento e o espaço livre antes de tentar de novo. ",
      "端末のセーブを読み込めません。サイトの保存の許可と空き容量を確かめてから、もう一度お試しください。 ");
    const retry = document.createElement("button");
    retry.textContent = text("Reintentar", "Retry", "重試", "Tentar de novo", "再試行");
    retry.onclick = () => location.reload();
    notice.append(retry);
  } else {
    notice.textContent = text("No se pudo guardar en este dispositivo. Exporta un respaldo antes de salir y revisa el espacio libre y otras pestañas.",
      "Local save failed. Export a backup before leaving. Check free space and other tabs.",
      "本機存檔寫入失敗。請先匯出備份，並檢查剩餘空間或其他分頁。",
      "Não foi possível salvar neste dispositivo. Exporte um backup antes de sair e confira o espaço livre e outras abas.",
      "端末に保存できませんでした。離れる前にバックアップを書き出し、空き容量とほかのタブを確かめてください。");
  }
  document.body.append(notice);
  return notice;
}

// Another tab saved first, or a restore was cancelled. Never retry these.
class ProgressConflict extends Error {}

// The battle loop reads its own writes synchronously. Group changes made in
// the same turn so a character and the corresponding inventory commit together.
class ProgressStorage extends EventTarget {
  #db;
  #records;
  #pending = new Map();
  #writing;
  #notice;
  #channel;
  #state = "idle";
  #replacing = false;
  #slow;

  constructor(db, records) {
    super();
    this.#connect(db);
    this.#records = records;
    if (typeof BroadcastChannel === "function") {
      this.#channel = new BroadcastChannel(database);
      this.#channel.onmessage = ({data: {prefix, revision, changes}}) => {
        if (revision !== (records.get(prefix) ?? 0) + 1) return;
        for (const key of this.#pending.keys()) if (writePrefix(key) === prefix) return;
        this.#apply(changes);
        records.set(prefix, revision);
        this.dispatchEvent(new CustomEvent("externalchange", {detail: prefix}));
      };
    }
  }

  #connect(db) {
    this.#db = db;
    db.onversionchange = () => { db.close(); this.#notice ??= warning(false); };
  }

  // Mobile browsers can drop the connection while the tab is in the
  // background. Every later write on it fails, so open a new one and retry.
  async #write(run) {
    try {
      await transaction(this.#db, "readwrite", run);
    } catch (error) {
      // A new connection has no more space than the old one.
      if (error instanceof ProgressConflict || error?.name === "QuotaExceededError") throw error;
      console.warn("Reopen local progress", error);
      const db = await openDatabase();
      try { this.#db.close(); } catch { /* Already closed. */ }
      this.#connect(db);
      await transaction(db, "readwrite", run);
    }
  }

  // Changes the game already shows but the disk does not have yet.
  get unsaved() { return this.#pending.size > 0 || this.#replacing; }
  get state() { return this.#state; }

  // This must be installed synchronously, before the first IDB callback.
  // Browsers choose the wording and may suppress the prompt on mobile.
  #warnOnExit = event => {
    if (!this.unsaved) return;
    event.preventDefault();
    event.returnValue = true;
  };

  #stateChanged(state) {
    if (this.#state === state) return;
    this.#state = state;
    clearTimeout(this.#slow);
    if (this.unsaved) window.addEventListener("beforeunload", this.#warnOnExit);
    else window.removeEventListener("beforeunload", this.#warnOnExit);
    if (state === "saving") {
      this.#slow = setTimeout(() => {
        if (this.unsaved) this.#stateChanged("slow");
      }, 10000);
    }
    this.dispatchEvent(new Event("change"));
  }

  *keys() {
    for (const key of this.#records.keys()) if (prefixOf(key) !== null) yield key;
  }
  getItem(key) { return this.#records.get(key) ?? null; }
  setItem(key, value, edits) { this.#change(key, String(value), edits); }
  removeItem(key) { this.#change(key, null); }

  bagChanges(key) { return this.#records.get(key + journalSuffix); }

  acknowledgeBag(key, sent) {
    const current = this.bagChanges(key);
    if (!current || !sent || key !== prefixOf(key) + BAG) return;
    const remaining = remainingBagChanges(current, sent);
    if (remaining !== current) this.#queue(key + journalSuffix, remaining);
  }

  #apply(changes) {
    for (const [key, value] of changes) {
      if (value === null) this.#records.delete(key);
      else this.#records.set(key, value);
    }
  }

  #change(key, value, edits) {
    const prefix = prefixOf(key);
    if (prefix === null) throw new Error("Invalid progress key");
    if (this.getItem(key) === value) return;
    if (key === prefix + BAG) {
      const previous = this.bagChanges(key);
      const changes = value === null ? null : mergeBagChanges(previous, edits);
      if (changes !== previous) this.#queue(key + journalSuffix, changes);
    }
    this.#queue(key, value);
  }

  #queue(key, value) {
    this.#apply([[key, value]]);
    this.#pending.set(key, value);
    if (!this.#writing) this.flush().catch(() => {});
  }

  async #commit(changes, check) {
    const fragments = new Map();
    const versions = new Map();
    for (const key of changes.keys()) {
      const prefix = writePrefix(key);
      if (prefix === null) throw new Error("Invalid progress key");
      versions.set(prefix, this.#records.get(prefix) ?? 0);
    }
    await this.#write((store, guard) => {
      let remaining = versions.size;
      for (const [prefix, expected] of versions) {
        const version = store.get(prefix);
        version.onsuccess = guard(() => {
          if ((version.result ?? 0) !== expected || (check && !check())) {
            throw new ProgressConflict("Local progress changed during save");
          }
          if (--remaining) return;
          // The transaction may have waited behind another writer. Include
          // the latest completed actions for the checked slots before issuing
          // any put. Never merge gameplay into an import or cloud restore.
          if (!check) {
            for (const [key, value] of this.#pending) {
              if (versions.has(writePrefix(key))) changes.set(key, value);
            }
          }
          fragments.clear();
          for (const [key, value] of changes) {
            const data = key.endsWith(reserveKey) ? reserveWrites(this.#records,key,value,fragments) : value;
            if (value === null) store.delete(key);
            else store.put(data, key);
          }
          for (const [key,value] of fragments) {
            if (key.endsWith(":blocks")) continue;
            if (value===null) store.delete(key);
            else store.put(value,key);
          }
          for (const [slot, revision] of versions) store.put(revision + 1, slot);
        });
      }
    });
    this.#apply(fragments);
    for (const [prefix, expected] of versions) {
      const revision = expected + 1;
      this.#records.set(prefix, revision);
      // A closing tab can lose its channel after a successful disk commit.
      try {
        this.#channel?.postMessage({prefix, revision,
          changes: [...changes].filter(([key]) => writePrefix(key) === prefix)
            .concat([...fragments].filter(([key]) => key.startsWith(prefix+reserveKey+":")))});
      } catch (error) { console.warn("Notify other save tabs", error); }
    }
  }

  flush() {
    if (this.#writing) return this.#writing;
    if (!this.#pending.size) return Promise.resolve();
    this.#writing = Promise.resolve().then(async () => {
      try {
        while (this.#pending.size) {
          const changes = new Map(this.#pending);
          await this.#commit(changes);
          for (const [key, value] of changes) {
            if (this.#pending.get(key) === value) this.#pending.delete(key);
          }
        }
        this.#notice?.remove();
        this.#notice = null;
      } catch (error) {
        this.#notice ??= warning(false);
        console.error("Persist local progress", error);
        throw error;
      } finally {
        this.#writing = null;
        this.#stateChanged(this.unsaved ? "failed" : "saved");
      }
    });
    this.#stateChanged("saving");
    return this.#writing;
  }

  // Imports and cloud restores must not become visible until durable. Return
  // any transaction error to the existing backup and confirmation flow.
  async replace(changes, check) {
    await this.flush();
    if (!check()) throw new Error("Local progress changed before restore");
    if (!changes.size) return;
    if (this.#writing) throw new Error("Local progress is busy");
    // A replacement starts a new baseline. Old operations must never cross
    // an import or restore, even when switching back to the same account.
    changes = new Map(changes);
    for (const key of [...changes.keys()]) {
      const prefix = prefixOf(key);
      if (prefix === null) throw new Error("Invalid progress key");
      if (key === prefix + BAG) changes.set(key + journalSuffix, null);
    }
    this.#replacing = true;
    this.#writing = this.#commit(changes, check);
    this.#stateChanged("saving");
    let applied = false;
    try {
      await this.#writing;
      this.#apply(changes);
      // Gameplay can enqueue another edit in the time between the last
      // transaction callback and oncomplete. Keep it visible and persist next.
      this.#apply(this.#pending);
      applied = true;
    } finally {
      this.#writing = null;
      this.#replacing = false;
      if (this.#pending.size) this.flush().catch(() => {});
      else this.#stateChanged(applied ? "saved" : "idle");
    }
  }
}

async function initialize() {
  // Every module has arrived. From here this file reports its own delays.
  globalThis.roBoot?.loaded();
  let db, notice, timer;
  try {
    const storage = localStorage;
    if (!globalThis.indexedDB && !storage.getItem(migrated)) return storage;
    db = await openDatabase();
    // An interrupted browser session can leave a transaction stalled.
    timer = setTimeout(() => { notice = warning(true); }, 15000);
    const progress = new ProgressStorage(db, await loadProgress(db, storage));
    notice?.remove();
    const flush = () => progress.flush().catch(() => {});
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return progress;
  } catch (error) {
    // Never let a failed database read look like an empty save to cloud sync.
    console.error("Load local progress", error);
    db?.close();
    if (!notice) warning(true);
    return new Promise(() => {});
  } finally {
    clearTimeout(timer);
  }
}

// Remove one identity's progress. The guest and other accounts keep theirs.
export async function eraseProgress(prefix, storage = progressStorage) {
  const keys = typeof storage.keys === "function" ? [...storage.keys()] : Object.keys(storage);
  for (const key of keys) if (prefixOf(key) === prefix) storage.removeItem(key);
  await storage.flush?.();
}

// Reloading drops whatever only this page still holds. A stalled database may
// never answer, so report that as a failure too instead of waiting forever.
export async function progressSaved(storage = progressStorage, limit = 10000) {
  if (!storage?.flush) return true;
  let timer;
  try {
    return await Promise.race([
      storage.flush().then(() => !storage.unsaved),
      new Promise(resolve => { timer = setTimeout(resolve, limit, false); }),
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// Hydrate before the first character read or authentication callback.
export const progressStorage = globalThis.window === globalThis ? await initialize() : undefined;
