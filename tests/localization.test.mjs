import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, matchesGlob, normalize } from "node:path";
import test from "node:test";
import { ORIGINAL_ADVANCED_SKILL_NAMES } from "../ro-survivors-frontend-2026-12-02/standalone-advanced-skills.js";
import { shellLabels, uiText, uiLabel, loadUiText } from "../ro-survivors-frontend-2026-12-02/standalone-ui-text.js";

const repo = new URL("../", import.meta.url);
const root = new URL("ro-survivors-frontend-2026-12-02/", repo);
const read = path => readFileSync(new URL(path, root), "utf8");
const mod = id => readdirSync(new URL(`extensions/${id}/`, root)).filter(name => name.endsWith(".js")).map(name => `extensions/${id}/${name}`);
const mods = [...mod("p2p"), ...mod("pk-arena")];
const files = { en: "en", es: "es", ja: "ja", "pt-BR": "pt-br" };
const tables = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([language, name]) =>
  [language, { ...shellLabels[language], ...(await import(new URL(`standalone-ui-${name}.js`, root))).default }])));
const han = /\p{Script=Han}/u;
const placeholders = text => (text.match(/\{\d+\}/g) ?? []).sort().join();
const literal = /"((?:[^"\\\n]|\\.)*)"/g;
const sources = code => [...code.matchAll(literal)].map(match => match[1])
  .filter(text => han.test(text)).map(text => text.replace(/\\n/g, "\n").replace(/\\"/g, '"'));

// The first argument of every uiText() call, including `ready ? "a" : "b"`.
function uiKeys(code) {
  const keys = [];
  for (const { index } of code.matchAll(/\buiText\(/g)) {
    let depth = 0, end = index + 7, quote = false;
    for (; end < code.length; end++) {
      const char = code[end];
      if (quote) { if (char === "\\") end++; else if (char === '"') quote = false; continue; }
      if (char === '"') quote = true;
      else if ("([{".includes(char)) depth++;
      else if (")]}".includes(char) && depth-- === 0) break;
      else if (char === "," && depth === 0) break;
    }
    keys.push(...sources(code.slice(index + 7, end)));
  }
  return keys;
}

test("every interface string is translated in all languages with the same values", () => {
  const used = new Set();
  for (const file of [...readdirSync(root).filter(name => name.endsWith(".js")), ...mods, "build/main-B5fPZH1M.js"]) {
    for (const key of uiKeys(read(file))) used.add(key);
  }
  assert.ok(used.size > 1000, `found only ${used.size} strings`);
  for (const [language, table] of Object.entries(tables)) {
    assert.deepEqual([...used].filter(key => !Object.hasOwn(table, key)), [], `missing in ${language}`);
    for (const [key, text] of Object.entries(table)) {
      assert.equal(placeholders(text), placeholders(key), `${language}: ${key}`);
      if (language !== "ja") assert.doesNotMatch(text.replace("R大", ""), /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, `${language}: ${key}`);
    }
  }
  // Spanish and Japanese also hold texts whose English and Portuguese are written in the code.
  const keys = Object.keys(tables.es);
  assert.deepEqual(keys.filter(key => !Object.hasOwn(tables.ja, key)), []);
  for (const language of ["en", "pt-BR"]) { // Japanese alone also names the skills.
    assert.deepEqual(Object.keys(tables[language]).filter(key => han.test(key) && !Object.hasOwn(tables.es, key)), [], `${language} has more than es`);
  }
});

test("guild war, PvP, raid, PK arena and P2P screens have no Chinese text outside the tables", () => {
  const modules = readdirSync(root).filter(name =>
    /^standalone-(guild-war|guild-emblem|pvp|town-pvp|town-banners|town-war-news|duel|dark-lord-raid|abyss-raid|raid-menu|raid-threat)[\w-]*\.js$/.test(name)).concat(mods, "standalone-party-client.js", "standalone-party-invite.js");
  assert.ok(modules.length > 20);
  const missing = [];
  for (const file of modules) {
    const code = read(file).replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const text of sources(code)) for (const [language, table] of Object.entries(tables)) {
      // Built-in emblems are translated as a color and a shape together, and
      // issued weapons together with their prefix.
      const known = [text, `蔚藍${text}`, `${text}北星`, `${text}長劍`].some(key => Object.hasOwn(table, key));
      if (!known) missing.push(`${file}: ${text} (${language})`);
    }
    for (const [template] of code.matchAll(/`[^`]*`/g)) {
      const rest = template.replace(/uiText\("[^"]*"/g, "").replace(literal, "");
      if (han.test(rest)) missing.push(`${file}: ${rest.slice(0, 120)}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("monster packs name their monsters in Japanese and translate Spanish text", async () => {
  const { builtins } = await import(new URL("extensions/builtins.js", root));
  for (const pack of builtins.filter(pack => pack.translations["zh-TW"])) {
    const japanese = { ...pack.translations.ja, ...shellLabels.ja };
    for (const key of Object.keys(pack.translations["zh-TW"])) {
      // English and Portuguese keep monster names that are the same in the source.
      assert.ok(japanese[key], `${pack.id}: ${key}`);
      if (pack.id === "geffen-dungeon" && / (de|oscuro|espectral|sin|infernal|sureste)\b/.test(key)) {
        assert.ok(pack.translations.en[key] && shellLabels["pt-BR"][key], key);
      }
    }
  }
});

// An object literal of plain strings in the client bundle, such as `RE={Novice:"..."}`.
function bundleTable(code, name) {
  const start = code.search(new RegExp(`(?<![\\w$])${name}=\\{`)) + name.length + 1;
  let end = start + 1;
  for (let quote = ""; quote || code[end] !== "}"; end++) {
    if (quote) { if (code[end] === "\\") end++; else if (code[end] === quote) quote = ""; }
    else if ("\"'`".includes(code[end])) quote = code[end];
  }
  return Function(`return ${code.slice(start, end + 1)}`)();
}

test("the client's own texts, monsters and items are complete in every language", () => {
  const code = read("build/soul_linker-JI7_ZzFw.js");
  const [zh, ja, pt] = ["oN", "aN", "tN"].map(name => bundleTable(code, name));
  assert.ok(Object.keys(zh).length > 5000);
  // The same word in Portuguese or Japanese has no entry of its own.
  const sentence = key => /[a-záéíóúñ]{3} [a-záéíóúñ]{2}/.test(key);
  for (const table of [ja, pt]) assert.deepEqual(Object.keys(zh).filter(key => sentence(key) && !Object.hasOwn(table, key)), []);
  const names = bundleTable(code, "LE"), japanese = { ...ja, ...bundleTable(code, "RE") };
  assert.deepEqual(Object.keys(names).filter(name => !japanese[name]), [], "names without Japanese");
  const items = bundleTable(code, "JL"), itemsJa = bundleTable(code, "XL");
  assert.deepEqual(Object.keys(items).filter(name => !itemsJa[name]), [], "items without Japanese");
});

test("Japanese covers every advanced class and skill", () => {
  const story = read("standalone-glast-heim-story.js");
  const classes = [...story.matchAll(/en: "([^"]+)", zh: "([^"]+)", pt: /g)];
  assert.equal(classes.length, 15);
  for (const [, name, zh] of classes) {
    assert.ok(Object.hasOwn(tables.ja, zh), name);
    // Spanish keeps the English class names, but not a word such as "Awakened".
    if (name.startsWith("Awakened")) assert.ok(Object.hasOwn(tables.es, zh), name);
  }
  // Descriptions are rows of [English, Chinese]; Portuguese has its own list in the module.
  for (const [, zh] of read("standalone-advanced-skills.js").matchAll(/description: \["(?:[^"\\]|\\.)*", "((?:[^"\\]|\\.)*)"/g)) {
    for (const language of ["es", "ja"]) assert.ok(Object.hasOwn(tables[language], zh), `${language}: ${zh}`);
  }
  for (const name of Object.values(ORIGINAL_ADVANCED_SKILL_NAMES)) assert.ok(Object.hasOwn(tables.ja, name), name);
});

test("a language is used once it has loaded, and an unknown string keeps its source", async t => {
  const document = globalThis.document;
  t.after(() => { globalThis.document = document; });
  globalThis.document = { documentElement: { lang: "ja" } };
  assert.equal(uiText("公會"), shellLabels.ja["公會"], "title screen labels are available at once");
  assert.equal(uiLabel("回到隊友身邊"), undefined);
  await loadUiText("ja");
  assert.equal(uiText("回到隊友身邊"), "仲間のもとへ戻る");
  assert.equal(uiText("unknown {0}", "$&"), "unknown $&");
  globalThis.document = { documentElement: { lang: "zh-TW" } };
  await loadUiText("zh-TW");
  assert.equal(uiText("回到隊友身邊"), "回到隊友身邊");
});

// Arguments of a call whose "(" is just before `start`.
function callArguments(code, start) {
  const parts = [];
  let depth = 0, from = start, at = start;
  const string = quote => {
    for (at++; code[at] !== quote; at++) {
      if (code[at] === "\\") at++;
      else if (quote === "`" && code[at] === "$" && code[at + 1] === "{") { at += 2; block("}"); }
    }
  };
  const block = close => { for (; code[at] !== close; at++) if ("\"'`".includes(code[at])) string(code[at]); else if (code[at] === "{") { at++; block("}"); } };
  for (; at < code.length; at++) {
    const char = code[at];
    if ("\"'`".includes(char)) string(char);
    else if ("([{".includes(char)) depth++;
    else if (")]}".includes(char)) { if (depth-- === 0) break; }
    else if (char === "," && depth === 0) { parts.push(code.slice(from, at)); from = at + 1; }
  }
  parts.push(code.slice(from, at));
  return parts.map(part => part.trim()).filter(Boolean);
}

test("texts written beside each other include every language", () => {
  // [file, call, position of the Chinese text, whether missing languages come from the tables]
  const calls = [
    ["standalone-wiki-library.js", "t", 0, false],
    ["standalone-tower-defense.js", "T", 1, true], ["standalone-tower-defense.js", "text", 1, true],
    ["standalone-glast-heim-story.js", "text", 1, true], ["standalone-biolab-story.js", "text", 1, true],
    ["standalone-advanced-skills.js", "text", 1, true], ["build/main-B5fPZH1M.js", "glastText", 1, true],
  ];
  const missing = [];
  let checked = 0;
  for (const [file, name, chinese, lookup] of calls) {
    const code = read(file).replace(/^\s*\/\/.*$/gm, line => " ".repeat(line.length));
    for (const match of code.matchAll(new RegExp(`(?<![\\w$])(?<!function )${name}\\(`, "g"))) {
      const values = callArguments(code, match.index + match[0].length), source = values[chinese];
      if (!source || !/^["'`]/.test(source) || !han.test(source) || values.length < 2) continue;
      checked++;
      const text = source.startsWith('"') ? JSON.parse(source) : null;
      const absent = ["pt-BR", "es", "ja"].slice(values.length - 2).filter(language => !lookup || !text || !Object.hasOwn(tables[language], text));
      if (absent.length) missing.push(`${file}: ${source.slice(0, 80)} (${absent})`);
    }
  }
  assert.ok(checked > 300, `checked only ${checked}`);
  assert.deepEqual(missing, []);
});

test("every release is translated in all languages", () => {
  const release = JSON.parse(read("release.json")), translations = JSON.parse(read("release-translations.json"));
  for (const entry of release.history) for (const language of Object.keys(files)) {
    assert.equal(translations[entry.version]?.[language]?.filter(Boolean).length, entry.changes.length, `${entry.version} ${language}`);
  }
});

test("the chat relay image contains every module it imports", () => {
  const docker = readFileSync(new URL("server/Dockerfile.chat-relay", repo), "utf8");
  const copied = [...docker.matchAll(/[\w./-]+\.m?js\b/g)].map(match => match[0]);
  // .dockerignore hides everything it does not re-include.
  const sent = readFileSync(new URL(".dockerignore", repo), "utf8").split("\n").filter(line => line.startsWith("!")).map(line => line.slice(1));
  const entry = copied.find(path => path.endsWith("chat-relay.mjs"));
  const pending = [entry.startsWith("server/") ? entry : `server/${entry}`], seen = new Set();
  while (pending.length) {
    const file = pending.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    assert.ok(copied.some(path => path.endsWith(file.split("/").at(-1))), `${file} is not copied`);
    assert.ok(sent.some(rule => rule === file || matchesGlob(file, rule)), `${file} is hidden by .dockerignore`);
    const code = readFileSync(new URL(file, repo), "utf8");
    for (const [, path] of code.matchAll(/^(?:import|export)[^;]*?from\s*["'](\.[^"']+)["']/gm)) {
      pending.push(normalize(join(dirname(file), path)));
    }
  }
  assert.ok(seen.size > 2);
});
