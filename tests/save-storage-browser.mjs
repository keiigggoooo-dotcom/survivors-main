import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium, webkit} from "playwright";
import {accountSlot} from "../ro-survivors-frontend-2026-12-02/save-slots.js";

// Isolate real browser databases from the user's profile and all game servers.
const engine = process.argv.includes("--webkit") ? webkit : chromium;
const browser = await engine.launch();
const origin = "http://127.0.0.1:8910/";
const scripts = new Map();
for (const file of ["save-storage.js", "save-slots.js", "save-history.js", "save-status.js", "bag-changes.js"]) {
  scripts.set(origin + file, await readFile(new URL("../ro-survivors-frontend-2026-12-02/" + file, import.meta.url), "utf8"));
}

async function profile() {
  const context = await browser.newContext({locale: "zh-TW"});
  await context.route("**/*", route => {
    const url = route.request().url();
    if (url === origin) return route.fulfill({contentType: "text/html", body: "<body></body>"});
    if (scripts.has(url)) return route.fulfill({contentType: "text/javascript", body: scripts.get(url)});
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto(origin);
  return page;
}

async function load(page) {
  await page.evaluate(async () => {
    window.progress = (await import("./save-storage.js")).progressStorage;
  });
}

const auth = "ro-survivors.cloud-auth.v1:https://example.test:/game/";
const alice = accountSlot(auth, "alice"), bob = accountSlot(auth, "bob");
const guest = "ro-survivors.slot.v1:guest:";
const bag = "ro-survivors.account.v1", roster = "ro-survivors.characters.v1";
const run = "ro-survivors.run.v1.hero-1";
const progress = {
  [bag]: '{"kafra":9}', [roster]: '[{"name":"舊角色"}]',
  [guest + bag]: '{"kafra":12}', [alice + bag]: '{"kafra":42}', [bob + bag]: '{"kafra":27}',
  [alice + run]: '{"v":1}', [alice + "ro-survivors.stages-seen.v1.hero-1"]: '["prontera"]',
  [bob + "ro-survivors.cosmetics.v1"]: '{"owned":[1]}', "ro-survivors.achievements.v1": '{"wins":2}',
  "ro-survivors.pets.v1": "{damaged",
};
const other = {
  [auth]: "keep auth", [alice + "progress"]: "keep revision", [bob + "progress:import"]: "pending",
  "ro-survivors:settings": '{"lang":"zh-TW"}', ["unrelated:" + bag]: "another game",
  [alice + "ro-survivors.profile.v1"]: '{"portrait":"default"}',
};
const snapshot = (page, keys) => page.evaluate(keys => Object.fromEntries(keys.map(key =>
  [key, window.progress.getItem(key)])), keys);
const protectedExit = page => page.evaluate(() =>
  !window.dispatchEvent(new Event("beforeunload", {cancelable: true})));
try {
  const page = await profile();
  await page.evaluate(entries => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, {...progress, ...other});
  await load(page);
  assert.deepEqual(await snapshot(page, Object.keys(progress)), progress);
  const left = await page.evaluate(() => ({...localStorage}));
  for (const key of Object.keys(progress)) assert.ok(!(key in left));
  for (const [key, value] of Object.entries(other)) assert.equal(left[key], value);

  // Make the old quota insufficient for the active save. Ensure a deletion
  // stays deleted across a reload even if an older tab rewrites stale keys.
  await page.evaluate(async ({alice, bag, run}) => {
    window.progress.setItem(alice + bag, JSON.stringify({text: "x".repeat(6 * 1024 * 1024)}));
    window.progress.removeItem(alice + run);
    await window.progress.flush();
    localStorage.setItem(alice + run, '{"v":0}');
    localStorage.setItem(alice + bag, '{"kafra":1}');
  }, {alice, bag, run});
  await page.reload();
  await load(page);
  assert.equal(await page.evaluate(key => JSON.parse(window.progress.getItem(key)).text.length, alice + bag), 6 * 1024 * 1024);
  assert.deepEqual(await snapshot(page, [alice + run, bob + bag]), {[alice + run]: null, [bob + bag]: progress[bob + bag]});
  await page.context().close();

  // Hold a real write lock so that even fast devices exercise a reload
  // between editing a 300-item bag and the first successful transaction.
  const delayed = await profile();
  await load(delayed);
  await delayed.mouse.click(20, 20);
  assert.equal(await protectedExit(delayed), false);
  const latest = JSON.stringify({inventory: Array.from({length: 300}, (_, uid) => ({uid, itemId: 1105}))});
  await delayed.evaluate(async ({bag, latest, roster}) => {
    const {installSaveStatus} = await import("./save-status.js");
    window.reportSync = installSaveStatus(window.progress, (...labels) => labels[2]);
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open("ro-survivors.progress.v1");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction("progress", "readwrite");
    const store = tx.objectStore("progress");
    tx.oncomplete = () => db.close();
    const deadline = performance.now() + 15000;
    window.hold = true;
    function keepBusy() {
      if (window.hold && performance.now() < deadline) store.get("unused").onsuccess = keepBusy;
    }
    keepBusy();
    window.bagWrites = [];
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (key === bag) window.bagWrites.push(value);
      return put.call(this, value, key);
    };
    window.progress.setItem(bag, "{}");
    await Promise.resolve(); // First version check queued, not yet complete.
    window.progress.setItem(bag, latest);
    window.progress.setItem(roster, "[]");
    window.reportSync(true); // Earlier cloud reply cannot confirm these changes.
  }, {bag, latest, roster});
  assert.equal(await protectedExit(delayed), true);
  await delayed.locator('#save-indicator[data-state="saving"]:visible').waitFor({timeout: 4000});
  if (engine === chromium) {
    const prompted = delayed.waitForEvent("dialog", {timeout: 5000});
    await delayed.evaluate(() => { setTimeout(() => location.reload(), 0); });
    const dialog = await prompted;
    assert.equal(dialog.type(), "beforeunload");
    await dialog.dismiss();
  }
  await delayed.evaluate(() => { window.hold = false; return window.progress.flush(); });
  assert.equal(await protectedExit(delayed), false);
  assert.deepEqual(await delayed.evaluate(() => window.bagWrites), [latest]);
  const badge = delayed.locator("#save-indicator");
  assert.equal(await badge.innerText(), "本機已保存");
  await delayed.evaluate(() => window.reportSync(true));
  assert.equal(await badge.innerText(), "雲端已同步");
  await delayed.reload();
  await load(delayed);
  assert.deepEqual(await snapshot(delayed, [bag, roster]), {[bag]: latest, [roster]: "[]"});
  await delayed.context().close();

  const full = await profile();
  await full.evaluate(key => {
    localStorage.setItem(key, JSON.stringify({kafra: 321, padding: "a".repeat(120000)}));
    // Consume the available quota in successively smaller chunks, including
    // the bytes normally used for the legacy slot marker.
    for (let n = 1024 * 1024; n >= 1; n >>= 1) {
      for (let i = 0; i < 16; i++) {
        try { localStorage.setItem("padding-" + n + "-" + i, "x".repeat(n)); }
        catch (error) {
          if (error.name !== "QuotaExceededError") throw error;
          break;
        }
      }
    }
    try { localStorage.setItem("full-check", "x".repeat(200)); }
    catch (error) { if (error.name === "QuotaExceededError") return; throw error; }
    throw Error("Test did not reach localStorage quota");
  }, bag);
  await load(full);
  assert.equal(await full.evaluate(key => localStorage.getItem(key), bag), null);
  assert.equal(await full.evaluate(key => JSON.parse(window.progress.getItem(key)).kafra, bag), 321);

  // A temporary failure after migration must not activate an empty fallback.
  await full.reload();
  await full.evaluate(() => {
    indexedDB.open = () => { throw new DOMException("Unavailable", "SecurityError"); };
    import("./save-storage.js").then(() => window.started = true);
  });
  await full.getByRole("alert").waitFor({timeout: 8000});
  assert.equal(await full.evaluate(() => !!window.started), false);
  await full.reload();
  await load(full);
  assert.equal(await full.evaluate(key => JSON.parse(window.progress.getItem(key)).kafra, bag), 321);
  await full.context().close();

  const unsupported = await profile();
  await unsupported.evaluate(key => {
    localStorage.setItem(key, "legacy");
    Object.defineProperty(window, "indexedDB", {value: undefined});
  }, bag);
  await load(unsupported);
  assert.equal(await unsupported.evaluate(key => window.progress.getItem(key), bag), "legacy");
  await unsupported.context().close();

  // Abort a migration after requests have been enqueued. Startup must not
  // expose an empty save, delete the originals, or prevent a clean retry.
  const failed = await profile();
  await failed.evaluate(entries => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function(value, key) {
      const request = add.call(this, value, key);
      if (key === "ro-survivors.characters.v1") this.transaction.abort();
      return request;
    };
    import("./save-storage.js").then(() => window.started = true);
  }, progress);
  await failed.getByRole("alert").waitFor({timeout: 8000});
  assert.equal(await failed.evaluate(() => !!window.started), false);
  const originals = await failed.evaluate(() => ({...localStorage}));
  for (const [key, value] of Object.entries(progress)) assert.equal(originals[key], value);
  await failed.reload();
  await load(failed);
  assert.deepEqual(await snapshot(failed, Object.keys(progress)), progress);

  // Real asynchronous transaction abort, including both edits and deletes.
  await failed.evaluate(async ({bag, roster}) => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      const request = put.call(this, value, key);
      if (key === bag) request.onsuccess = () => this.transaction.abort();
      return request;
    };
    let saved = false;
    try {
      await window.progress.replace(new Map([[roster, null], [bag, "{}"]]), () => true);
      saved = true;
    } catch { /* expected */ }
    if (saved) throw Error("Aborted replacement reported success");
  }, {bag, roster});
  assert.deepEqual(await snapshot(failed, Object.keys(progress)), progress);
  await failed.reload();
  await load(failed);
  assert.deepEqual(await snapshot(failed, Object.keys(progress)), progress);
  // A failed gameplay transaction must keep the last durable state intact
  // while still allowing the player to export or retry the live changes.
  await failed.evaluate(async ({bag, roster}) => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(value, key) {
      if (key === bag) throw new DOMException("Storage full", "QuotaExceededError");
      return put.call(this, value, key);
    };
    window.progress.setItem(roster, "[]");
    window.progress.setItem(bag, '{"kafra":555}');
    await window.progress.flush().then(() => { throw Error("Expected write failure"); }, () => {});
    IDBObjectStore.prototype.put = put;
  }, {bag, roster});
  await failed.getByRole("alert").waitFor();
  assert.equal(await protectedExit(failed), true, "a failed transaction keeps exit protection");
  assert.equal(await failed.evaluate(key => window.progress.getItem(key), bag), '{"kafra":555}');
  const reader = await failed.context().newPage();
  await reader.goto(origin);
  await load(reader);
  assert.deepEqual(await snapshot(reader, Object.keys(progress)), progress);
  assert.equal(await reader.evaluate(key => window.progress.bagChanges(key), bag), undefined,
    "aborted writes must also roll back the journal");
  await failed.evaluate(() => window.progress.flush());
  assert.equal(await protectedExit(failed), false, "successful retry removes exit protection");
  assert.equal(await failed.getByRole("alert").count(), 0);
  await failed.reload();
  await load(failed);
  assert.deepEqual(await snapshot(failed, [bag, roster]), {[bag]: '{"kafra":555}', [roster]: "[]"});
  await failed.context().close();

  // Mobile browsers drop the connection of a background tab. The next write
  // reopens it. While that is impossible, an update must not reload the page.
  const dropped = await profile();
  await load(dropped);
  const saved = limit => dropped.evaluate(async limit =>
    (await import("./save-storage.js")).progressSaved(window.progress, limit), limit);
  await dropped.evaluate(async bag => {
    window.progress.setItem(bag, '{"kafra":1}');
    await window.progress.flush();
    const transaction = window.transaction = IDBDatabase.prototype.transaction;
    let first;
    IDBDatabase.prototype.transaction = function(...args) {
      first ??= this;
      if (this === first) throw new DOMException("Connection to Indexed Database server lost", "UnknownError");
      return transaction.apply(this, args);
    };
    window.progress.setItem(bag, '{"kafra":2}');
  }, bag);
  assert.equal(await saved(), true);
  assert.equal(await dropped.getByRole("alert").count(), 0, "a reopened connection needs no warning");
  await dropped.evaluate(bag => {
    IDBDatabase.prototype.transaction = () => { throw new DOMException("Unavailable", "UnknownError"); };
    window.progress.setItem(bag, '{"kafra":3}');
  }, bag);
  assert.equal(await saved(), false);
  await dropped.evaluate(() => { IDBDatabase.prototype.transaction = window.transaction; });
  assert.equal(await saved(), true);
  await dropped.evaluate(bag => {
    IDBFactory.prototype.open = () => ({});
    IDBDatabase.prototype.transaction = () => ({objectStore: () => ({get: () => ({})})});
    window.progress.setItem(bag, '{"kafra":4}');
  }, bag);
  assert.equal(await saved(200), false, "a stalled database is a failure, not an endless wait");
  assert.equal(await protectedExit(dropped), true);
  await dropped.reload();
  await load(dropped);
  assert.equal(await dropped.evaluate(key => window.progress.getItem(key), bag), '{"kafra":3}');
  await dropped.context().close();

  // Use the real IndexedDB, without a server or any successful upload.
  const offline = await profile();
  await load(offline);
  const bagKey = alice + bag;
  await offline.evaluate(async key => {
    const {addGear, writeBag} = await import("./bag-changes.js");
    const inventory = [];
    addGear(inventory, {uid:"blade", itemId:1105, cards:[]});
    addGear(inventory, {uid:"hat", itemId:1106, cards:[]});
    writeBag(window.progress, key, JSON.stringify({inventory}), inventory);
    await window.progress.flush();
  }, bagKey);
  await offline.reload();
  await load(offline);
  const pending = page => page.evaluate(key => window.progress.bagChanges(key), bagKey);
  assert.deepEqual(await pending(offline), [{uid:"blade",action:"add"}, {uid:"hat",action:"add"}]);
  assert.deepEqual(await offline.evaluate(() => [...window.progress.keys()]), [bagKey]);
  assert.equal(await offline.evaluate(key => window.progress.bagChanges(key), bob + bag), undefined);
  await offline.evaluate(async key => {
    const {editGear, addGear, writeBag} = await import("./bag-changes.js");
    const {inventory} = JSON.parse(window.progress.getItem(key));
    function save() { writeBag(window.progress, key, JSON.stringify({inventory}), inventory); }
    editGear(inventory,inventory[0],"refine").refine = 1;
    save();
    const sent = window.progress.bagChanges(key);
    // A second refinement and a drop race the first request's response.
    editGear(inventory,inventory[0],"refine").refine = 2;
    addGear(inventory, {uid:"drop", itemId:1107, cards:[]});
    save();
    window.progress.acknowledgeBag(key, sent);
    await window.progress.flush();
  }, bagKey);
  await offline.reload();
  await load(offline);
  assert.deepEqual(await pending(offline), [{uid:"blade",action:"refine"}, {uid:"drop",action:"add"}]);
  assert.equal(JSON.parse((await snapshot(offline,[bagKey]))[bagKey]).inventory[0].refine, 2);
  await offline.evaluate(async key => {
    const sent = window.progress.bagChanges(key);
    window.progress.acknowledgeBag(key, sent);
    await window.progress.flush();
  }, bagKey);
  await offline.reload();
  await load(offline);
  assert.equal(await pending(offline), undefined);
  await offline.evaluate(async key => {
    window.progress.setItem(key, '{"inventory":[]}');
    await window.progress.flush();
  }, bagKey);
  assert.equal((await pending(offline))[0].action, "untracked");
  await offline.evaluate(key => window.progress.replace(new Map([[key,'{"inventory":[],"kafra":1}']]),()=>true), bagKey);
  assert.equal(await pending(offline), undefined, "restores invalidate the old journal");
  await offline.context().close();

  // A tab changing its active account cannot redirect another tab's writes.
  const first = await profile();
  const second = await first.context().newPage();
  await second.goto(origin);
  await Promise.all([load(first), load(second)]);
  await first.evaluate(async key => {
    window.progress.setItem(key, "42");
    await window.progress.flush();
  }, alice + bag);
  await second.waitForFunction(key => window.progress.getItem(key) === "42", alice + bag, {timeout: 5000});
  await second.evaluate(async key => {
    window.progress.setItem(key, "27");
    await window.progress.flush();
  }, bob + bag);
  await first.reload();
  await load(first);
  assert.deepEqual(await snapshot(first, [alice + bag, bob + bag]), {[alice + bag]: "42", [bob + bag]: "27"});
  await first.context().close();
  {
  const reservePage=await profile();
  await load(reservePage);
  const key=alice+"ro-survivors.reserve.v1";
  const gear=Array.from({length:300},(_,i)=>({uid:"reserve-"+i,itemId:1105,cards:[]}));
  await reservePage.evaluate(async ({key,gear})=>{
    window.progress.setItem(key,JSON.stringify(gear));
    await window.progress.flush();
  },{key,gear});
  const second=await reservePage.context().newPage();
  await second.goto(origin);
  await load(second);
  assert.deepEqual(await snapshot(second,[key]),{[key]:JSON.stringify(gear)});
  const remove=async(page,index)=>page.evaluate(async({key,index})=>{
    const changes=[];
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value,k){
      if(k.startsWith(key)) changes.push(k);
      return put.call(this,value,k);
    };
    const list=JSON.parse(window.progress.getItem(key));
    list.splice(index,1);
    window.progress.setItem(key,JSON.stringify(list));
    await window.progress.flush();
    IDBObjectStore.prototype.put=put;
    return changes;
  },{key,index});
  assert.deepEqual(await remove(reservePage,1),[key,key+":0"]);
  gear.splice(1,1);
  await second.waitForFunction(key=>JSON.parse(window.progress.getItem(key)).length===299,key);
  assert.deepEqual(await remove(second,128),[key,key+":1"]);
  gear.splice(128,1);
  await second.reload();
  await load(second);
  assert.deepEqual(await snapshot(second,[key]),{[key]:JSON.stringify(gear)});
  assert.deepEqual(await second.evaluate(()=>[...window.progress.keys()]),[key]);
  await second.evaluate(async key=>{
    window.progress.removeItem(key);
    await window.progress.flush();
  },key);
  await second.reload();
  await load(second);
  assert.equal((await snapshot(second,[key]))[key],null);
  await reservePage.context().close();
  }
  console.log(engine.name(), "IndexedDB migration, isolation, 6 MiB save, rollback and reload passed.");
} finally {
  await browser.close();
}
