import assert from "node:assert/strict";
import { test } from "node:test";

const previous = { version: "1.1.0", date: "2026 年 12 月 6 日", changes: ["[新增] 南門多人聊天室"] };
const current = { version: "1.2.0", date: "2026 年 12 月 7 日", changes: ["[新增] 夢羅克金字塔"], history: [previous] };
let nextModule = 0;

async function load(metadata, { ok = true, offline = false } = {}) {
  const originalFetch = globalThis.fetch;
  const module = await import(`../ro-survivors-frontend-2026-12-02/standalone-news.js?test=${++nextModule}`);
  globalThis.fetch = async url => {
    assert.ok(url.pathname.endsWith("/release.json"), "release data stays relative to the shipped module");
    if (offline) throw new Error("offline fixture");
    return { ok, json: async () => metadata };
  };
  try {
    const result = await module.loadStandaloneReleaseNotes();
    return { module, result, stored: module.standaloneReleaseNotes(), latest: module.standaloneLatestRelease(), today: module.standaloneTodayReleases() };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("a new release preserves the previous version as a separate, older news entry", async () => {
  const { result, stored, latest } = await load(current);
  assert.equal(stored, result);
  assert.ok(result.startsWith("## 1.2.0 — 2026 年 12 月 7 日\n"));
  assert.ok(result.includes("## 1.1.0 — 2026 年 12 月 6 日\n"));
  assert.ok(result.indexOf("夢羅克金字塔") < result.indexOf("南門多人聊天室"));
  assert.equal((result.match(/^## /gm) ?? []).length, 2);
  assert.deepEqual(latest, { version: current.version, date: current.date, changes: current.changes });
});

test("existing release files without an archive still render their player notes", async () => {
  const { result } = await load(previous);
  assert.ok(result.startsWith("## 1.1.0 — 2026 年 12 月 6 日\n"));
  assert.ok(result.includes("[新增] 南門多人聊天室"));
  assert.equal((result.match(/^## /gm) ?? []).length, 1);
});

test("invalid and duplicate archive entries cannot hide or duplicate a valid release", async () => {
  const { result } = await load({ ...current, history: [
    null, {}, { ...previous, changes: [] }, previous, previous,
    { ...current, changes: ["duplicate current entry"] },
  ] });
  assert.equal((result.match(/^## 1\.2\.0 /gm) ?? []).length, 1);
  assert.equal((result.match(/^## 1\.1\.0 /gm) ?? []).length, 1);
  assert.ok(!result.includes("duplicate current entry"));
});

test("missing, offline or invalid current notes leave the native original history available", async () => {
  for (const [metadata, options] of [
    [current, { ok: false }], [current, { offline: true }],
    [null, {}], [{ ...current, changes: [] }, {}],
  ]) {
    const { result, stored, latest } = await load(metadata, options);
    assert.equal(result, "");
    assert.equal(stored, "");
    assert.equal(latest, null);
  }
});

// A tiny stand-in for the title screen's 今日更新 window.
function splashRoot() {
  const node = tag => ({
    tag, hidden: true, textContent: "", children: [],
    append(...items) { this.children.push(...items); },
    replaceChildren() { this.children = []; },
  });
  const parts = { status: node("p"), list: node("ul"), meta: node("span") };
  const document = {
    createElement: node,
    createTextNode: text => ({ tag: "#text", textContent: text }),
  };
  const root = {
    ownerDocument: document, attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    querySelector: selector => ({
      "[data-sp-today-status]": parts.status, "[data-sp-today-list]": parts.list, "[data-sp-today-meta]": parts.meta,
    })[selector],
  };
  const text = item => item.children.length ? item.children.map(child => child.textContent).join("") : item.textContent;
  return { root, parts, items: () => parts.list.children.map(text) };
}

test("the title screen lists every release from the latest day, newest first", async () => {
  const earlier = { version: "1.4.0", date: "2026 年 12 月 9 日", changes: ["[新增] 快速組隊：自動配對"] };
  const morning = { version: "1.4.1", date: "2026 年 12 月 10 日", changes: ["[新增] 組隊金字塔：開放組隊", "[改善] 戰鬥工具列：可以收合"] };
  const evening = { version: "1.5.0", date: "2026 年 12 月 10 日", changes: ["[新增] 獸人村：正式開放"], history: [morning, earlier] };
  const { module, result, latest, today } = await load(evening);
  assert.deepEqual(latest, { version: "1.5.0", date: evening.date, changes: evening.changes });
  assert.deepEqual(today.map(release => release.version), ["1.5.0", "1.4.1"]);
  assert.equal((result.match(/^## /gm) ?? []).length, 3, "the news window keeps one tab per release");

  const splash = splashRoot();
  module.renderSplashRelease(module.standaloneLatestRelease(), splash.root);
  assert.equal(splash.parts.meta.textContent, "1.5.0、1.4.1 — 2026 年 12 月 10 日");
  assert.equal(splash.parts.meta.hidden, false);
  assert.equal(splash.parts.status.hidden, true);
  assert.deepEqual(splash.items(), ["獸人村：正式開放", "組隊金字塔：開放組隊", "戰鬥工具列：可以收合"]);
});

test("the title screen keeps a single release when the previous one is from another day", async () => {
  const { module, today } = await load(current);
  assert.deepEqual(today.map(release => release.version), ["1.2.0"]);
  const splash = splashRoot();
  module.renderSplashRelease(module.standaloneLatestRelease(), splash.root);
  assert.equal(splash.parts.meta.textContent, "1.2.0 — 2026 年 12 月 7 日");
  assert.deepEqual(splash.items(), ["夢羅克金字塔"]);
});

test("an older release from another day ends the same-day run even if a later archive matches again", async () => {
  const sameDay = { version: "1.0.0", date: current.date, changes: ["[新增] 不應出現在今日更新"] };
  const { today } = await load({ ...current, history: [previous, sameDay] });
  assert.deepEqual(today.map(release => release.version), ["1.2.0"]);
});

test("the title screen reports unavailable notes when there is no release", async () => {
  const { module } = await load(null);
  const splash = splashRoot();
  module.renderSplashRelease(null, splash.root);
  assert.equal(splash.parts.list.hidden, true);
  assert.equal(splash.parts.meta.hidden, true);
  assert.match(splash.parts.status.textContent, /重新整理/);
});
