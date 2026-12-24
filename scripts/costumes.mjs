// Make costumes for the costume MOD (ro-survivors-frontend-2026-12-02/extensions/costumes).
//
//   npm run costumes -- new <id>                 write an editable design in costume-designs/<id>/
//   npm run costumes -- build [<id>]             pack one design, or all of them, and update the MOD
//   npm run costumes -- import <mod.js> <id>     convert a "cosmetics-mod.js" art bundle
//   npm run costumes -- remove <id>              take a costume out of the MOD
//
// See docs/costumes.md. Needs `npm ci` and cwebp (brew install webp).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const DESIGNS = join(ROOT, "costume-designs");
export const MOD = join(ROOT, "ro-survivors-frontend-2026-12-02/extensions/costumes");
const SHEET_WIDTH = 2048, SHEET_LIMIT = 4096, GAP = 2, FACE = 96;
const LANGUAGES = ["zh-TW", "en", "es", "pt-BR", "ja"];
export const ACTIONS = ["idle", "walk", "ready", "attack", "attack2", "attack3", "cast", "sit", "hurt", "pickup", "freeze", "dead"];
const DELAYS = { idle: 175, walk: 75, ready: 100, attack: 100, attack2: 100, attack3: 100, cast: 100 };
// Where a missing drawing is borrowed from. Everything ends at idle, the only one required.
const BORROW = { walk: "idle", ready: "idle", attack: "ready", attack2: "attack", attack3: "attack", cast: "attack",
  sit: "idle", hurt: "idle", pickup: "idle", freeze: "idle", dead: "hurt" };
// Seen in battle around the player's shots and targets, with the default time per frame.
const BATTLE = { arrow: 44, "arrow-launch": 37, "arrow-hit": 45, "enemy-hit": 34 };
const EFFECTS = new Set(["aura", "front", "hit", "battle"]);
const STILL = new Set(["sit", "hurt", "pickup", "freeze", "dead"]);

function checkId(id) {
  if (!/^[a-z][a-z0-9_-]{0,31}$/.test(id ?? "")) throw Error(`Use a short lowercase id such as "red-hood" (got ${JSON.stringify(id ?? "")})`);
  return id;
}

// ---- Cells. Sizes and foot points are in drawn pixels.
const blank = (w, h, ox, oy) => ({ w, h, ox, oy, data: new Uint8Array(w * h * 4) });
function cut(png, x, y, w, h, ox, oy) {
  const cell = blank(w, h, ox, oy);
  for (let row = 0; row < h; row++) {
    const from = ((y + row) * png.width + x) * 4;
    cell.data.set(png.data.subarray(from, from + w * 4), row * w * 4);
  }
  return cell;
}
function mirror(cell) {
  const out = blank(cell.w, cell.h, cell.w - cell.ox, cell.oy);
  for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) {
    const from = (y * cell.w + x) * 4;
    out.data.set(cell.data.subarray(from, from + 4), (y * cell.w + cell.w - 1 - x) * 4);
  }
  return out;
}
function bounds({ w, h, data }) {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3]) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  return x1 > x0 ? { x0, y0, x1, y1 } : null;
}

// Flatten layers (first at the back) that always play the same frame together.
function flatten(layers) {
  const left = Math.max(...layers.map(l => l.ox)), top = Math.max(...layers.map(l => l.oy));
  const out = blank(left + Math.max(...layers.map(l => l.w - l.ox)), top + Math.max(...layers.map(l => l.h - l.oy)), left, top);
  for (const layer of layers) for (let y = 0; y < layer.h; y++) for (let x = 0; x < layer.w; x++) {
    const s = (y * layer.w + x) * 4, a = layer.data[s + 3] / 255;
    if (!a) continue;
    const d = ((y + top - layer.oy) * out.w + x + left - layer.ox) * 4, b = out.data[d + 3] / 255, sum = a + b * (1 - a);
    for (let c = 0; c < 3; c++) out.data[d + c] = Math.round((layer.data[s + c] * a + out.data[d + c] * b * (1 - a)) / sum);
    out.data[d + 3] = Math.round(sum * 255);
  }
  return out;
}

// Trim, drop duplicates and pack in rows. `scale` keeps every edge on a whole game pixel.
export function pack(list, scale) {
  const unique = new Map();
  const frames = list.map(cell => {
    let { x0, y0, x1, y1 } = bounds(cell) ?? { x0: 0, y0: 0, x1: scale, y1: scale };
    // Snap to the foot point, which is what lands on a game pixel.
    const down = (n, origin) => origin + Math.floor((n - origin) / scale) * scale, up = (n, origin) => origin + Math.ceil((n - origin) / scale) * scale;
    [x0, x1, y0, y1] = [down(x0, cell.ox), up(x1, cell.ox), down(y0, cell.oy), up(y1, cell.oy)];
    const w = x1 - x0, h = y1 - y0, data = Buffer.alloc(w * h * 4);
    for (let y = Math.max(0, y0); y < Math.min(cell.h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(cell.w, x1); x++) {
      const from = (y * cell.w + x) * 4;
      data.set(cell.data.subarray(from, from + 4), ((y - y0) * w + x - x0) * 4);
    }
    const key = `${w}x${h}:${createHash("sha256").update(data).digest("hex")}`;
    if (!unique.has(key)) unique.set(key, { w, h, data });
    return { art: unique.get(key), ox: cell.ox - x0, oy: cell.oy - y0 };
  });
  let x = 0, y = 0, row = 0, width = 0;
  for (const art of [...unique.values()].sort((a, b) => b.h - a.h || b.w - a.w)) {
    if (x + art.w > SHEET_WIDTH) { x = 0; y += row + GAP; row = 0; }
    art.x = x; art.y = y; row = Math.max(row, art.h); width = Math.max(width, x + art.w);
    x += art.w + GAP;
  }
  const height = y + row;
  if (width > SHEET_LIMIT || height > SHEET_LIMIT) throw Error(`The packed art is ${width}x${height}. Phones allow ${SHEET_LIMIT}: use fewer frames or "scale": 1.`);
  const even = n => n + (scale - n % scale) % scale; // Whole game pixels, for textures drawn at a higher density.
  const png = new PNG({ width: even(width), height: even(height) });
  for (const art of unique.values()) for (let line = 0; line < art.h; line++) {
    png.data.set(art.data.subarray(line * art.w * 4, (line + 1) * art.w * 4), ((art.y + line) * png.width + art.x) * 4);
  }
  return { png, frames: frames.map(({ art, ox, oy }) => [art.x, art.y, art.w, art.h, ox, oy].map(n => n / scale)) };
}

// The head and shoulders of the front view, for the battle HUD and the costume list.
function face(cell, scale) {
  const box = bounds(cell), side = 48 * scale, left = Math.round((box.x0 + box.x1 - side) / 2), png = new PNG({ width: FACE, height: FACE });
  for (let y = 0; y < FACE; y++) for (let x = 0; x < FACE; x++) {
    const sx = left + Math.floor(x * side / FACE), sy = box.y0 - scale * 2 + Math.floor(y * side / FACE);
    if (sx < 0 || sy < 0 || sx >= cell.w || sy >= cell.h) continue;
    const from = (sy * cell.w + sx) * 4;
    png.data.set(cell.data.subarray(from, from + 4), (y * FACE + x) * 4);
  }
  return png;
}

// ---- Output. `design` holds { name, gender, scale, actions: {name: {delay, dirs: [[cell]]}}, glow?, aura?, front?, hit?, battle?, ground?, portrait }.
function write(id, design) {
  const temp = mkdtempSync(join(tmpdir(), "ro-costume-")), out = join(MOD, "art", id);
  const info = {}, files = new Map();
  try {
    const encode = (name, png) => {
      const input = join(temp, `${name}.png`);
      writeFileSync(input, PNG.sync.write(png));
      // Near-lossless keeps crisp pixel edges and exact transparency at about half the size.
      // Soft effects may use ordinary compression instead, whichever is smaller.
      const tries = [["-near_lossless", "40"], ...(EFFECTS.has(name) ? [["-q", "75", "-alpha_q", "40"]] : [])].map((quality, i) => {
        const target = join(temp, `${name}-${i}.webp`);
        try { execFileSync("cwebp", ["-quiet", ...quality, "-m", "4", input, "-o", target]); }
        catch (error) { throw error.code === "ENOENT" ? Error("cwebp is missing. Install it with: brew install webp") : error; }
        return readFileSync(target);
      });
      files.set(`${name}.webp`, tries.reduce((best, bytes) => bytes.length < best.length ? bytes : best));
      console.log(`  ${name.padEnd(8)} ${png.width}x${png.height}  ${Math.ceil(files.get(`${name}.webp`).length / 1024)} KB`);
    };
    // Collect the cells of nested frame lists and replace each one with its index.
    const sheet = (name, scale, tree) => {
      const cells = [];
      const index = node => Array.isArray(node) ? node.map(index) : cells.push(node) - 1;
      const layout = index(tree), { png, frames } = pack(cells, scale);
      encode(name, png);
      info[name] = { image: `${name}.webp`, scale, frames };
      return layout;
    };
    const names = Object.keys(design.actions);
    const body = sheet("body", design.scale, names.map(name => design.actions[name].dirs));
    info.actions = Object.fromEntries(names.map((name, i) => [name, { delay: design.actions[name].delay, dirs: body[i] }]));
    if (design.glow) sheet("glow", design.scale, names.map(name => design.glow[name]));
    for (const name of ["aura", "front"]) if (design[name]) {
      const { delay, scale, dirs } = design[name], layout = sheet(name, scale, dirs);
      info[name] = { delay, dirs: layout, ...info[name] };
    }
    if (design.hit) {
      const { delay, delays, scale, basic, skill } = design.hit, [a, b] = sheet("hit", scale, [basic, skill]);
      Object.assign(info.hit, { delay, basic: a, skill: b }, delays && { delays });
    }
    if (design.battle) {
      const { scale, parts } = design.battle, names = Object.keys(parts), rows = sheet("battle", scale, names.map(name => parts[name].frames));
      names.forEach((name, i) => { info.battle[name] = { delay: parts[name].delay, frames: rows[i] }; });
    }
    if (design.ground) {
      encode("ground", design.ground.png);
      info.ground = { image: "ground.webp", ...design.ground.sizes };
    }
    if (Buffer.isBuffer(design.portrait)) files.set("portrait.webp", design.portrait);
    else encode("portrait", design.portrait);
    // Added to every image address, so a repacked costume never mixes with a cached one.
    const digest = createHash("sha256").update(JSON.stringify(info));
    for (const name of [...files.keys()].sort()) digest.update(name).update(files.get(name));
    const version = digest.digest("hex").slice(0, 12);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    for (const [name, bytes] of files) writeFileSync(join(out, name), bytes);
    writeFileSync(join(out, "costume.json"), JSON.stringify({ version, name: design.name, gender: design.gender, ...info }) + "\n");
    const total = [...files.values()].reduce((sum, bytes) => sum + bytes.length, 0);
    console.log(`  total ${(total / 1048576).toFixed(1)} MB${total > 4 * 1048576 ? "  (large for phones: try fewer frames or \"scale\": 1)" : ""}`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

// The MOD reads this list instead of a folder listing, which a static site cannot give.
export function catalog(folder = join(MOD, "art")) {
  const list = {};
  for (const id of existsSync(folder) ? readdirSync(folder).sort() : []) {
    if (!existsSync(join(folder, id, "costume.json"))) continue;
    const { version, name, gender } = JSON.parse(readFileSync(join(folder, id, "costume.json"), "utf8"));
    list[id] = { version, name, gender };
  }
  return "// Written by scripts/costumes.mjs from art/*/costume.json. Do not edit by hand.\n" +
    `export const COSTUMES = ${JSON.stringify(list, null, 2)};\n`;
}

// ---- A design folder: design.json and one PNG per action.
function readName(name) {
  const names = typeof name === "string" ? { "zh-TW": name } : name;
  if (!names || !Object.keys(names).length || Object.entries(names).some(([lang, text]) => !LANGUAGES.includes(lang) || typeof text !== "string" || !text.trim() || text.length > 40)) {
    throw Error(`design.json: "name" must be a text, or texts by language (${LANGUAGES.join(", ")})`);
  }
  return names;
}
function readSheet(folder, file, settings) {
  const path = join(folder, `${file}.png`);
  if (!existsSync(path)) return null;
  const { cell: [w, h], feet: [ox, oy], scale } = settings, png = PNG.sync.read(readFileSync(path));
  const rows = png.height / h, columns = png.width / w;
  if (![1, 5, 8].includes(rows) || !Number.isInteger(columns)) {
    throw Error(`${file}.png is ${png.width}x${png.height}. With ${w}x${h} cells it needs 1, 5 or 8 full rows and full columns.`);
  }
  const drawn = Array.from({ length: rows }, (_, row) => {
    const line = Array.from({ length: columns }, (_, column) => cut(png, column * w, row * h, w, h, ox, oy));
    while (line.length && !bounds(line.at(-1))) line.pop(); // Rows may be shorter than the widest one.
    if (!line.length) throw Error(`${file}.png: row ${row + 1} is empty`);
    return line;
  });
  // Five rows are the front, front-left, left, back-left and back. The right side is their mirror image.
  return { scale, dirs: rows === 5 ? [...drawn, ...[3, 2, 1].map(row => drawn[row].map(mirror))] : drawn };
}
export function readDesign(folder) {
  const design = JSON.parse(readFileSync(join(folder, "design.json"), "utf8"));
  const whole = list => Array.isArray(list) && list.length === 2 && list.every(n => Number.isInteger(n) && n > 0 && n <= 1024);
  const settings = (extra = {}) => {
    const { cell, feet, scale = 1 } = { ...design, ...extra };
    if (!whole(cell) || !whole(feet) || feet[0] > cell[0] || feet[1] > cell[1]) throw Error('design.json: "cell" and "feet" must be [x, y] in pixels, with the feet inside the cell');
    if (![1, 2].includes(scale)) throw Error('design.json: "scale" must be 1 or 2');
    return { cell, feet, scale };
  };
  const speed = (name, fallback) => {
    const delay = design.speed?.[name] ?? fallback;
    if (!Number.isInteger(delay) || delay < 30 || delay > 2000) throw Error(`design.json: speed.${name} must be 30-2000 milliseconds`);
    return delay;
  };
  const gender = design.gender ?? "any";
  if (!["f", "m", "any"].includes(gender)) throw Error('design.json: "gender" must be "f", "m" or "any"');
  const base = settings(), drawn = {}, actions = {};
  for (const name of ACTIONS) drawn[name] = readSheet(folder, name, base)?.dirs;
  if (!drawn.idle) throw Error("idle.png is required");
  for (const name of ACTIONS) {
    let from = name;
    while (!drawn[from]) from = BORROW[from];
    const dirs = Array.from({ length: 8 }, (_, d) => drawn[from][d % drawn[from].length]);
    // A borrowed still pose must not breathe: a frozen or fallen character holds one frame.
    actions[name] = { delay: speed(name, DELAYS[name] ?? 140), dirs: from !== name && STILL.has(name) && !STILL.has(from) ? dirs.map(dir => dir.slice(0, 1)) : dirs };
  }
  const result = { name: readName(design.name), gender, scale: base.scale, actions };
  const aura = readSheet(folder, "aura", settings(design.aura));
  if (aura) result.aura = { ...aura, delay: speed("aura", 90) };
  const front = readSheet(folder, "aura-front", settings(design.aura));
  if (front) result.front = { ...front, delay: speed("aura", 90) };
  const hitNames = ["hit", "hit2", "hit3", "skill"], hits = hitNames.map(name => readSheet(folder, name, settings(design.hit)));
  const basic = hits.slice(0, 3).filter(Boolean);
  if (basic.length || hits[3]) {
    const some = hits.find(Boolean);
    const delay = speed("hit", 100);
    result.hit = { scale: some.scale, delay, basic: basic.map(hit => hit.dirs), skill: (hits[3] ?? basic[0]).dirs };
    // One speed per drawing, in the order they are listed: the basic attacks, then the skill.
    const own = [...hitNames.slice(0, 3).filter((_, i) => hits[i]), hits[3] ? "skill" : hitNames[hits.findIndex(Boolean)]];
    if (own.some(name => name !== "hit" && design.speed?.[name] !== undefined)) result.hit.delays = own.map(name => speed(name, delay));
  }
  const parts = {};
  let battleScale;
  for (const [name, delay] of Object.entries(BATTLE)) {
    const own = settings(design[name]), art = readSheet(folder, name, own);
    if (!art) continue;
    if (art.dirs.length > 1) throw Error(`${name}.png must have a single row`);
    if ((battleScale ??= own.scale) !== own.scale) throw Error(`design.json: ${Object.keys(BATTLE).join(", ")} must use the same "scale"`);
    parts[name] = { delay: speed(name, delay), frames: art.dirs[0] };
  }
  if (battleScale) result.battle = { scale: battleScale, parts };
  const circle = join(folder, "ground.png");
  if (existsSync(circle)) {
    const sizes = design.ground ?? {}, size = name => {
      const value = sizes[name] ?? 0;
      if (!Number.isInteger(value) || value < 0 || value > 1000) throw Error(`design.json: ground.${name} must be a width from 0 to 1000`);
      return value;
    };
    result.ground = { png: PNG.sync.read(readFileSync(circle)), sizes: { basic: hitNames.slice(0, 3).map(size), skill: size("skill") } };
  }
  const portrait = join(folder, "portrait.png");
  result.portrait = existsSync(portrait) ? PNG.sync.read(readFileSync(portrait)) : face(actions.idle.dirs[0][0], base.scale);
  if (result.portrait.width !== FACE || result.portrait.height !== FACE) throw Error(`portrait.png must be ${FACE}x${FACE}`);
  return result;
}

// ---- Commands
// A starter that already works: the Mint Cat, one PNG per action, ready to paint over.
function starter(id) {
  const folder = join(DESIGNS, id), art = join(MOD, "art/mint");
  if (existsSync(folder)) throw Error(`${folder} already exists`);
  const info = JSON.parse(readFileSync(join(art, "costume.json"), "utf8")), temp = mkdtempSync(join(tmpdir(), "ro-costume-"));
  try {
    const file = join(temp, "body.png");
    execFileSync("dwebp", ["-quiet", join(art, "body.webp"), "-o", file]);
    const png = PNG.sync.read(readFileSync(file)), { scale, frames } = info.body, cell = [320, 360], feet = [160, 300];
    mkdirSync(folder, { recursive: true });
    for (const name of ["idle", "walk", "attack"]) {
      const { dirs } = info.actions[name], out = new PNG({ width: cell[0] * Math.max(...dirs.map(d => d.length)), height: cell[1] * 8 });
      dirs.forEach((dir, row) => dir.forEach((frame, column) => {
        const [x, y, w, h, ox, oy] = frames[frame].map(n => n * scale);
        PNG.bitblt(png, out, x, y, w, h, column * cell[0] + feet[0] - ox, row * cell[1] + feet[1] - oy);
      }));
      writeFileSync(join(folder, `${name}.png`), PNG.sync.write(out));
    }
    writeFileSync(join(folder, "design.json"), JSON.stringify({ name: { "zh-TW": id, en: id }, gender: "any", cell, feet, scale,
      speed: { idle: info.actions.idle.delay, walk: info.actions.walk.delay, attack: info.actions.attack.delay } }, null, 2) + "\n");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  console.log(`Edit the pictures in costume-designs/${id}/, then run: npm run costumes -- build ${id}`);
}

// Read the JSON value that follows `const name=` without running the script.
function table(code, name) {
  const mark = `const ${name}=`, start = code.indexOf(mark) + mark.length;
  if (start < mark.length) throw Error(`Missing ${name}`);
  let depth = 0, quoted = false;
  for (let i = start; i < code.length; i++) {
    const c = code[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; continue; }
    if (c === '"') quoted = true;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return JSON.parse(code.slice(start, i + 1));
  }
  throw Error(`Unfinished ${name}`);
}
function importMod(path, id) {
  const bytes = uri => Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
  const cells = sheet => {
    const png = PNG.sync.read(bytes(sheet.img)), scale = sheet.resolution ?? 1;
    return sheet.frames.map(frame => cut(png, ...frame.map(n => n * scale)));
  };
  const source = readFileSync(path, "utf8");
  const mod = JSON.parse(source.slice(source.indexOf("(") + 1, source.lastIndexOf(")")));
  const code = Object.values(mod.data.files).flatMap(file => file.edits).map(edit => edit[1]).find(text => text.includes("const __roOutfits="));
  if (!code) throw Error("This bundle has no costume art in the known layout");
  const fx = table(code, "__roFXData"), [main, , , mainGlow, idle, , idleGlow] = table(code, "__roOutfits");
  const poses = (sheet, still) => {
    const art = cells(sheet), rest = cells(still), pick = (list, dirs) => dirs.map(dir => dir.map(([frame]) => list[frame]));
    return Object.fromEntries(ACTIONS.map(name => [name, name === "idle" ? pick(rest, still.actions.idle.dirs) : pick(art, sheet.actions[name].dirs)]));
  };
  const body = poses(main, idle);
  const rows = (list, start, count) => Array.from({ length: 8 }, (_, d) => list.slice(start + d * count, start + (d + 1) * count));
  // The ring, the back half and the front half of the aura share one clock and are all
  // drawn behind the body, so one flattened layer looks the same as three.
  const ground = cells(fx.mintground), back = cells(fx.mintback), front = cells(fx.mintfront), hit = cells(fx.mintcombat);
  const old = join(MOD, "art", id, "costume.json"), kept = existsSync(old) ? JSON.parse(readFileSync(old, "utf8")) : {};
  write(id, {
    name: kept.name ?? { "zh-TW": id }, gender: kept.gender ?? "any", scale: main.resolution,
    actions: Object.fromEntries(ACTIONS.map(name => [name, { delay: (name === "idle" ? idle : main).actions[name].delay, dirs: body[name] }])),
    glow: poses(mainGlow, idleGlow),
    aura: { scale: 1, delay: 90, dirs: rows(back.map((cell, i) => flatten([ground[i % ground.length], cell, front[i]])), 0, 16) },
    hit: { scale: 1, delay: 100, basic: [0, 1, 2].map(variant => rows(hit, variant * 48, 6)), skill: rows(hit, 144, 6) },
    portrait: bytes(table(code, "__roWalkData")[0].portrait),
  });
}

function main([command, ...args]) {
  if (command === "new") return starter(checkId(args[0]));
  if (command === "build") {
    const ids = args.length ? args.map(checkId) : existsSync(DESIGNS) ? readdirSync(DESIGNS).filter(id => existsSync(join(DESIGNS, id, "design.json"))) : [];
    if (!ids.length) throw Error("There are no designs yet. Start with: npm run costumes -- new <id>");
    for (const id of ids) {
      console.log(checkId(id));
      write(id, readDesign(join(DESIGNS, id)));
    }
  } else if (command === "import" && args.length === 2) importMod(resolve(args[0]), checkId(args[1]));
  else if (command === "remove") rmSync(join(MOD, "art", checkId(args[0])), { recursive: true });
  else throw Error("Usage: npm run costumes -- new <id> | build [<id>] | import <mod.js> <id> | remove <id>");
  writeFileSync(join(MOD, "catalog.js"), catalog());
  console.log("Updated extensions/costumes/catalog.js");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
