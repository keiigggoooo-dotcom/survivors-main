import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { releaseTranslations, translatedRelease } from "./fixtures/release-notes.mjs";

const previous = { version: "1.1.0", date: "2026 年 12 月 6 日", changes: ["[新增] 南門多人聊天室"] };
const current = { version: "1.2.0", date: "2026 年 12 月 7 日", changes: ["[新增] 夢羅克金字塔"], history: [previous] };
let nextModule = 0;

async function load(metadata, { ok = true, offline = false, translations } = {}) {
  const originalFetch = globalThis.fetch;
  const module = await import(`../ro-survivors-frontend-2026-12-02/standalone-news.js?test=${++nextModule}`);
  globalThis.fetch = async url => {
    if (url.pathname.endsWith("/release-translations.json")) {
      if (translations instanceof Error) throw translations;
      return { ok: translations !== undefined, json: async () => translations };
    }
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

const releaseFile = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/release.json", import.meta.url));
const shipped = translatedRelease();

test("release.json keeps only the original notes and stays small enough for the Discord bot", () => {
  const release = JSON.parse(releaseFile);
  const entries = [release, ...release.history];
  for (const entry of entries) assert.ok(!("translations" in entry), `${entry.version}: translations belong in release-translations.json`);
  assert.ok(releaseFile.length < 64 * 1024, `release.json is ${releaseFile.length} bytes`);
  const versions = new Set(entries.map(entry => entry.version));
  for (const version of Object.keys(releaseTranslations)) assert.ok(versions.has(version), `${version}: translated notes have no release`);
});
const TAGS = {
  en: { 新增: "New", 調整: "Change", 改善: "Improvement", 修正: "Fix", 預告: "Soon" },
  es: { 新增: "Nuevo", 調整: "Cambio", 改善: "Mejora", 修正: "Arreglo", 預告: "Próximamente" },
  ja: { 新增: "新規", 調整: "調整", 改善: "改善", 修正: "修正", 預告: "予告" },
};

test("English, Spanish and Japanese notes match the original items and badges", () => {
  for (const entry of [shipped, ...shipped.history]) for (const [language, tags] of Object.entries(TAGS)) {
    const changes = entry.translations?.[language];
    if (!changes) continue; // Later releases may initially ship in one language.
    assert.equal(changes.length, entry.changes.length, `${entry.version} ${language}`);
    changes.forEach((line, index) => {
      const tag = entry.changes[index].match(/^\[([^\]]+)\]/)?.[1];
      if (tag) assert.ok(line.startsWith(`[${tags[tag]}] `), line);
      if (language !== "ja") assert.doesNotMatch(line, /\p{Script=Han}/u);
    });
  }
  const translated = [shipped, ...shipped.history].find(entry => entry.version === "2.10.0").translations;
  assert.deepEqual(Object.keys(translated).sort(), ["en", "es", "ja", "pt-BR"]);
});

test("each language gets its own notes, date and heading, and falls back line by line", async () => {
  const changes = ["[新增] 烏龜島：開放", "[修正] 存檔"];
  const { module, result } = await load({ version: "1.3.0", date: "2026 年 12 月 8 日", changes, history: [previous],
    translations: { en: ["[New] Turtle Island: open", ""], es: ["[Nuevo] Isla Tortuga: abierta", "[Arreglo] Guardado"], ja: ["[新規] 島：開放", "[修正] セーブ"] } });
  const notes = language => module.standaloneReleaseNotes(language);
  assert.match(notes("en"), /^## 1\.3\.0 — 8 December 2026\n\n### What's new\n\n- \[New\] Turtle Island: open\n- \[修正\] 存檔\n/);
  assert.match(notes("es"), /^## 1\.3\.0 — 8 de diciembre de 2026\n\n### Novedades\n\n- \[Nuevo\] Isla Tortuga: abierta\n- \[Arreglo\] Guardado\n/);
  assert.match(notes("ja"), /^## 1\.3\.0 — 2026年12月8日\n\n### 更新内容\n\n- \[新規\] 島：開放\n- \[修正\] セーブ\n/);
  assert.ok(notes("en").includes("南門多人聊天室"), "older untranslated releases stay readable");
  for (const language of [undefined, "zh-TW", "constructor"]) assert.equal(notes(language), result);

  const splash = splashRoot();
  module.renderSplashRelease(module.standaloneLatestRelease(), splash.root, "es");
  assert.equal(splash.parts.meta.textContent, "1.3.0 — 8 de diciembre de 2026");
  assert.deepEqual(splash.items(), ["Isla Tortuga: abierta", "Guardado"]);
  module.renderSplashRelease(null, splash.root, "ja");
  assert.match(splash.parts.status.textContent, /再読み込み/);
});

test("translations load from their own file, matched by version", async () => {
  const { module, result, latest } = await load(current, { translations: {
    "1.2.0": { en: ["[New] Pyramid"] }, "1.1.0": { en: ["[New] Town chat"], ja: ["[新規] チャット"] }, "9.9.9": { en: ["Unreleased"] },
  } });
  const notes = language => module.standaloneReleaseNotes(language);
  assert.match(notes("en"), /## 1\.2\.0 .*\[New\] Pyramid.*## 1\.1\.0 .*\[New\] Town chat/s);
  assert.doesNotMatch(notes("en"), /Unreleased/);
  assert.match(notes("ja"), /夢羅克金字塔.*\[新規\] チャット/s);
  assert.equal(notes("zh-TW"), result);
  assert.deepEqual(latest.translations, { en: ["[New] Pyramid"] });
});

test("missing, offline or invalid translations leave the original notes in every language", async () => {
  for (const translations of [undefined, new Error("offline fixture"), null, [], "text", { "1.2.0": null }]) {
    const { module, result, latest } = await load(current, { translations });
    assert.match(result, /夢羅克金字塔/);
    assert.match(module.standaloneReleaseNotes("en"), /夢羅克金字塔.*南門多人聊天室/s);
    assert.deepEqual(latest, { version: current.version, date: current.date, changes: current.changes });
  }
});
