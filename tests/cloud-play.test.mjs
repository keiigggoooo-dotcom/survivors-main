import test from "node:test";
import assert from "node:assert/strict";
import {createCloudPlay} from "../ro-survivors-frontend-2026-12-02/cloud-play.js";

const flushTasks = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

function element() {
  const classes = new Set();
  return {
    textContent: "", hidden: false, disabled: false,
    classList: {
      contains: name => classes.has(name),
      toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); },
    },
  };
}

// The smallest page cloud-play needs, on a clock the test controls.
async function startPlay(t, {signal, locked = false, beforeReload} = {}) {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: 1_000_000});
  const state = {reloads: 0};
  const parts = new Map(), docEvents = new EventTarget(), store = new Map();
  const dialog = Object.assign(element(), {
    open: false,
    showModal() { this.open = true; },
    close() { this.open = false; },
    querySelector(name) {
      if (!parts.has(name)) parts.set(name, element());
      return parts.get(name);
    },
  });
  const doc = {
    hidden: false,
    get visibilityState() { return this.hidden ? "hidden" : "visible"; },
    getElementById: () => dialog,
    addEventListener: (...args) => docEvents.addEventListener(...args),
  };
  const globals = {document: doc, window: new EventTarget(), navigator: {onLine: true}, location: {reload() { state.reloads++; }},
    sessionStorage: {getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value)}};
  const saved = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, {value, configurable: true, writable: true});
  }
  t.after(() => {
    for (const [key, old] of saved) {
      if (old) Object.defineProperty(globalThis, key, old);
      else delete globalThis[key];
    }
  });

  let answer = () => ({data: locked ? {locked: true} : {lease_id: "lease-1", head: null}});
  const sent = [];
  let blocked = false, claims = 0;
  // Same order as cloud-save.js: claim, then report whether play may go on.
  const sync = async () => {
    try {
      await play.claim();
      play.ready();
    } catch {}
  };
  const play = createCloudPlay({
    beforeReload,
    getClient: () => ({
      rpc: async (name, args) => {
        if (name === "ro_cloud_handoff") {
          sent.push(args.p_action);
          return {data: signal(args.p_action)};
        }
        claims++;
        return answer();
      },
      channel: () => ({on() { return this; }, subscribe() { return this; }}),
      removeChannel() {},
    }),
    flush: signal && (async () => true),
    storageKey: "test", label: key => key, retry: sync, exit() {},
    setPlayBlocked: value => { blocked = value; },
    onLeaseChange: unconfirmed => { state.leaseChange = unconfirmed; },
  });
  docEvents.addEventListener("visibilitychange", () => { if (!doc.hidden) void sync(); });
  play.reset("player");
  await sync();
  await flushTasks();
  if (!locked) assert.equal(dialog.open, false);
  Object.defineProperties(state, Object.getOwnPropertyDescriptors({
    get blocked() { return blocked; },
    get claims() { return claims; },
    sent,
    get shown() { return dialog.open && !dialog.classList.contains("quiet"); },
    get hint() { return dialog.open && dialog.classList.contains("hint"); },
    get text() { return parts.get("p")?.textContent; },
    answer(next) { answer = next; },
    async wait(ms) { t.mock.timers.tick(ms); await flushTasks(); },
    async hide() { doc.hidden = true; docEvents.dispatchEvent(new Event("visibilitychange")); await flushTasks(); },
    show() { doc.hidden = false; docEvents.dispatchEvent(new Event("visibilitychange")); },
    async sync() { await sync(); await flushTasks(); },
    // A locked phone stops timers: the clock moves but nothing runs until later.
    suspend(ms) { t.mock.timers.setTime(Date.now() + ms); },
    newerCloudSave() { play.reload(); play.ready(); },
    retryReload() { return parts.get("#cloud-device-retry").onclick(); },
  }));
  return state;
}

test("returning after a long time away confirms the device without a dialog", async t => {
  const page = await startPlay(t);
  await page.hide();
  await page.wait(10 * 60000);
  assert.equal(page.blocked, true, "an expired lease must still pause play");
  assert.equal(page.shown, false);
  page.show();
  assert.equal(page.blocked, true, "play waits for the server's answer");
  await flushTasks();
  assert.equal(page.blocked, false);
  assert.equal(page.shown, false);
});

test("a first request that fails on waking is retried out of sight", async t => {
  const page = await startPlay(t);
  await page.hide();
  await page.wait(5 * 60000);
  page.answer(() => ({error: new Error("network waking up")}));
  page.show();
  await flushTasks();
  assert.equal(page.shown, false);
  assert.equal(page.blocked, true);
  page.answer(() => ({data: {lease_id: "lease-2", head: null}}));
  await page.wait(1200);
  assert.equal(page.blocked, false);
  assert.equal(page.shown, false);
});

test("a connection that stays down shows a hint first and the dialog last", async t => {
  const page = await startPlay(t);
  await page.hide();
  await page.wait(5 * 60000);
  page.answer(() => ({error: new Error("offline")}));
  page.show();
  await flushTasks();
  assert.equal(page.hint, false);
  await page.wait(1200);
  assert.equal(page.hint, true);
  assert.equal(page.text, "syncBusy");
  for (let i = 0; i < 7; i++) await page.wait(1200);
  assert.equal(page.shown, false);
  await page.wait(400);
  assert.equal(page.shown, true);
  assert.equal(page.hint, false);
  assert.equal(page.text, "deviceOffline");
  assert.equal(page.blocked, true);
  await page.hide();
  page.show();
  await flushTasks();
  assert.equal(page.shown, false, "coming back starts over quietly");
});

test("without device switching, another device in use is reported at once", async t => {
  const page = await startPlay(t);
  await page.hide();
  await page.wait(5 * 60000);
  page.answer(() => ({data: {locked: true}}));
  page.show();
  await flushTasks();
  assert.equal(page.shown, true);
  assert.equal(page.text, "deviceLocked");
  assert.equal(page.blocked, true);
});

test("losing the connection while playing still shows the dialog", async t => {
  const page = await startPlay(t);
  page.answer(() => ({error: new Error("offline")}));
  await page.wait(58000);
  assert.equal(page.shown, true);
  assert.equal(page.blocked, true);
});

test("an overdue timer on a woken phone does not discard the server's answer", async t => {
  const page = await startPlay(t);
  let reply;
  await page.hide();
  page.suspend(5 * 60000);
  const claims = page.claims;
  page.answer(() => new Promise(resolve => { reply = resolve; }));
  page.show();
  await flushTasks();
  assert.equal(page.claims, claims + 1);
  await page.wait(1); // the timer set before the suspension is now overdue
  reply({data: {lease_id: "lease-2", head: null}});
  await flushTasks();
  assert.equal(page.blocked, false);
  assert.equal(page.shown, false);
});

test("signing in takes over from another device without asking", async t => {
  const page = await startPlay(t, {locked: true, signal: () => "waiting"});
  assert.deepEqual(page.sent, ["request"]);
  assert.equal(page.shown, false);
  assert.equal(page.blocked, true, "play waits until the other device has saved");
});

test("a missed notification is noticed by asking the server", async t => {
  const page = await startPlay(t, {locked: true, signal: action => action === "status" ? "available" : "waiting"});
  page.answer(() => ({data: {lease_id: "lease-2", head: null}}));
  await page.wait(1200);
  assert.deepEqual(page.sent, ["request", "status"]);
  assert.equal(page.blocked, false);
  assert.equal(page.shown, false);
});

test("a device that stays silent is replaced without asking", async t => {
  const page = await startPlay(t, {locked: true, signal: action => action === "force" ? "moved" : "waiting"});
  page.answer(() => ({data: {lease_id: "lease-2", head: null}}));
  await page.wait(1200);
  await page.wait(1200);
  await page.wait(1200);
  assert.ok(!page.sent.includes("force"), "give the other device time to save first");
  assert.equal(page.blocked, true);
  await page.wait(600);
  assert.equal(page.sent.at(-1), "force");
  assert.equal(page.blocked, false);
  assert.equal(page.shown, false);
});

test("a newer cloud save loads by itself after a switch, but not out of the blue", async t => {
  const page = await startPlay(t, {signal: () => "available"});
  page.newerCloudSave();
  assert.equal(page.reloads, 0);
  assert.equal(page.text, "deviceReload");
  await page.hide();
  assert.equal(page.reloads, 0, "never reload in the background");
  page.show();
  await flushTasks();
  assert.equal(page.reloads, 1);
  assert.equal(page.blocked, true, "the outdated run must not resume while the page reloads");
  assert.equal(page.shown, false);
});

test("return to the title waits for local storage, stays blocked on failure and allows retry", async t => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  let first = true;
  const page = await startPlay(t, {beforeReload: () => first ? pending : true});
  page.newerCloudSave();
  await page.hide();
  page.show();
  await flushTasks();
  assert.equal(page.reloads, 0);
  assert.equal(page.blocked, true);
  finish(false);
  await flushTasks();
  assert.equal(page.text, "notSavedHere");
  assert.equal(page.reloads, 0);
  first = false;
  await page.retryReload();
  assert.equal(page.reloads, 1);
});

test("returning to the game takes over, but a page left open does not", async t => {
  const page = await startPlay(t, {signal: () => "waiting"});
  // Left open and offline for a while: another device took over meanwhile.
  page.answer(() => ({error: new Error("offline")}));
  await page.wait(58000);
  assert.equal(page.shown, true);
  page.answer(() => ({data: {locked: true}}));
  await page.sync();
  assert.deepEqual(page.sent, []);
  assert.equal(page.text, "handoffOffer");
  page.answer(() => ({data: {lease_id: "lease-2", head: null}}));
  await page.sync();
  assert.equal(page.blocked, false);
  await page.hide();
  await page.wait(5 * 60000);
  page.answer(() => ({data: {locked: true}}));
  page.show();
  await flushTasks();
  assert.deepEqual(page.sent, ["request"]);
  assert.equal(page.shown, false);
});

test("the page can tell a missing answer from play moving to another device", async t => {
  const page = await startPlay(t);
  assert.ok(!page.leaseChange, "play was confirmed");
  page.answer(() => ({error: new Error("offline")}));
  await page.wait(58000);
  assert.equal(page.blocked, true);
  assert.equal(page.leaseChange, true, "nobody said that play moved");
  page.answer(() => ({data: {locked: true}}));
  await page.sync();
  assert.equal(page.blocked, true);
  assert.equal(page.leaseChange, false, "another device is playing");
});
