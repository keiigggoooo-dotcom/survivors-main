import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  FALCON_TALENT, FALCON_LIFT, autoBlitzChance, hasFalcon, falconRole, falconAway, markFalconAway,
  falconFlightPose, createFalconFlight, perchFrame, animatePerchedFalcon, withoutFalcon,
} from "../ro-survivors-frontend-2026-12-02/standalone-falcon.js";
import { validateLook } from "../ro-survivors-frontend-2026-12-02/standalone-town-protocol.js";

const root = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);
const assets = new URL("assets/", root);
const read = path => readFileSync(new URL(path, assets));
const json = path => JSON.parse(read(path));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const manifest = json("manifest.json");
const linker = readFileSync(new URL("build/soul_linker-JI7_ZzFw.js", root), "utf8");
const main = readFileSync(new URL("build/main-B5fPZH1M.js", root), "utf8");

test("the falcon part is the client's own sprite, covered by the import provenance", () => {
  assert.equal(manifest.characters.falcon, "parts/falcon/falcon.json");
  const provenance = json("parts/falcon/import-provenance.json");
  assert.equal(provenance.installer, "RAGNAROK_261002.exe");
  assert.deepEqual(provenance.sources.map(source => source.file).sort(),
    ["grf-content/data0/data/sprite/이팩트/매.act", "grf-content/data0/data/sprite/이팩트/매.spr"]);
  const shipped = readdirSync(new URL("parts/falcon/", assets)).filter(name => name !== "import-provenance.json")
    .map(name => "parts/falcon/" + name).sort();
  assert.deepEqual(provenance.outputs.map(output => output.file).sort(), shipped);
  for (const output of provenance.outputs) {
    const bytes = read(output.file);
    assert.equal(bytes.length, output.bytes, output.file);
    assert.equal(sha(bytes), output.sha256, output.file);
  }
});

test("the falcon part has the perched loop, the landing dives and the glide in eight directions", () => {
  const part = json(manifest.characters.falcon);
  assert.equal(part.palettes, 1);
  assert.deepEqual(Object.keys(part.actions).sort(), ["glide", "idle", "land", "perch"]);
  const { idle, perch, land, glide } = part.actions;
  for (const action of [idle, perch, land, glide]) assert.equal(action.dirs.length, 8);
  // One idle frame per direction, so the composer places it whatever the body is doing.
  assert.ok(idle.dirs.every(seq => seq.length === 1));
  assert.ok(land.dirs.every(seq => seq.length === 8));
  assert.ok(glide.dirs.every(seq => seq.length === 1));
  for (const action of [idle, perch, land, glide]) {
    for (const [frame] of action.dirs.flat()) assert.ok(part.frames[frame], `frame ${frame}`);
  }
  for (let dir = 0; dir < 8; dir++) {
    // The perched bird plays the client's idle loop, turned a step toward the Hunter,
    // and every frame of it sits at the idle frame's anchor.
    assert.deepEqual(perch.dirs[dir].map(([frame]) => frame), land.dirs[(dir + 1) % 8].map(([frame]) => frame));
    assert.deepEqual(perch.dirs[dir][0], idle.dirs[dir][0]);
    for (const [, x, y] of perch.dirs[dir]) assert.deepEqual([x, y], idle.dirs[dir][0].slice(1));
  }
  // Placement measured on the client: the bird is beside the head, clear of the body.
  assert.deepEqual(json("parts/falcon/import-provenance.json").falcon.shoulder[0], [33, -82]);
});

test("Free Falcon adds one percentage point per full three LUK to its 15% base chance", () => {
  assert.equal(autoBlitzChance(), .15);
  for (const [luk, chance] of [[0, .15], [2, .15], [3, .16], [5, .16], [6, .17],
    [30, .25], [60, .35], [90, .45], [98, .47], [99, .48], [102, .49], [300, 1]]) {
    assert.equal(autoBlitzChance(luk), chance, `LUK ${luk}`);
  }
});

test("only Hunters who learned the Falcon tree's first talent carry a falcon", () => {
  assert.equal(FALCON_TALENT, "hunter.0.blitz");
  assert.equal(hasFalcon({ job: "hunter", talents: {} }), false);
  assert.equal(hasFalcon({ job: "hunter", talents: { [FALCON_TALENT]: 1 } }), true);
  assert.equal(hasFalcon({ job: "knight", talents: { [FALCON_TALENT]: 1 } }), false);
  assert.equal(hasFalcon(undefined), false);
});

test("the perched falcon is drawn behind the body when the left shoulder faces away", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(falconRole),
    ["falconFront", "falconFront", "falconFront", "falconFront", "falconFront", "falconBack", "falconBack", "falconBack"]);
  assert.equal(falconRole(13), "falconBack");
});

test("South Gate looks keep the falcon only for Hunters", () => {
  const jobs = new Set(["hunter", "knight"]);
  assert.deepEqual(validateLook({ job: "hunter", gender: "m", equip: { falcon: true } }, jobs, {}).equip, { falcon: true });
  assert.deepEqual(validateLook({ job: "knight", gender: "m", equip: { falcon: true } }, jobs, {}).equip, {});
  assert.deepEqual(validateLook({ job: "hunter", gender: "m", equip: { falcon: "../../x" } }, jobs, {}).equip, {});
});

test("a falcon flight goes out, dives on the target and lands back on the shoulder", () => {
  const plan = { from: { x: 0, y: 0 }, target: { x: 300, y: 0 }, home: { x: 40, y: 0 }, out: 150, stay: 420, back: 380, dives: 3 };
  assert.equal(falconFlightPose(0, plan).phase, "out");
  const arrive = falconFlightPose(150, plan);
  assert.equal(arrive.phase, "dive");
  assert.deepEqual([arrive.x, arrive.y], [300, 0]);
  // Each scheduled Blitz Beat hit (every 140 ms) meets the bottom of a dive.
  for (const hit of [150, 290, 430]) assert.ok(falconFlightPose(hit, plan).lift < 20, `hit at ${hit}`);
  assert.ok(falconFlightPose(220, plan).lift > 40);
  const landing = falconFlightPose(949, plan);
  assert.equal(landing.phase, "back");
  assert.ok(Math.abs(landing.x - 40) < 1 && Math.abs(landing.lift - FALCON_LIFT) < 1);
  assert.equal(falconFlightPose(950, plan), null);
});

test("the perched layer hides while a flight is out and returns when it lands", () => {
  class Sprite { constructor() { this.position = { set: (x, y) => { this.x = x; this.y = y; } }; this.scale = { set: s => { this.s = s; } };
    this.anchor = { copyFrom: a => { this.a = a; } }; } destroy() { this.destroyed = true; } }
  class Container {}
  const children = [];
  const part = json(manifest.characters.falcon);
  const sheet = { actions: part.actions, textures: part.frames.map((_, i) => ({ id: i, defaultAnchor: { x: .5, y: .5 } })) };
  const view = {};
  const game = { player: { x: 0, y: 0, sprite: view }, fxLayer: { addChild: child => children.push(child) },
    screenPos: (x, y, lift) => ({ x, y: y - lift }), pixelScale: () => 1 };
  const target = { x: 200, y: 50 };
  const fx = createFalconFlight(game, sheet, target, { Sprite, Container, dirOf: () => 6 }, { out: 100, stay: 100, back: 100 });
  assert.equal(children.length, 1);
  assert.equal(fx.update(16), false);
  assert.equal(falconAway(view), true);
  let steps = 0;
  while (!fx.update(16)) steps++;
  assert.ok(steps > 10 && steps < 30);
  assert.equal(children[0].destroyed, true);
  assert.equal(falconAway(view), false);
  // A flight dropped without finishing only hides the bird briefly.
  view.falconFlights = 1;
  markFalconAway(view, 1000);
  assert.equal(falconAway(view, 1100), true);
  assert.equal(falconAway(view, 1300), false);
  assert.equal(createFalconFlight(game, null, target, { Sprite, Container, dirOf: () => 0 }), null);
});

test("the perched falcon keeps flapping with the character's own clock", () => {
  const part = json(manifest.characters.falcon);
  const sheet = { actions: part.actions, textures: part.frames.map((_, i) => ({ id: i, defaultAnchor: { x: i, y: i } })) };
  const seq = part.actions.perch.dirs[0].map(([frame]) => frame);
  const delay = part.actions.perch.delay;
  assert.equal(perchFrame(sheet, 0, 0), seq[0]);
  assert.equal(perchFrame(sheet, 0, delay * 3 + 1), seq[3]);
  assert.equal(perchFrame(sheet, 8, delay * seq.length), seq[0]);
  assert.equal(perchFrame({ actions: {} }, 0, 0), null);
  const sprite = () => ({ visible: true, texture: null, anchor: { copyFrom(a) { this.a = a; } } });
  const sprites = new Map([["falconFront", sprite()], ["falconBack", { ...sprite(), visible: false }]]);
  const view = { sheets: { falcon: sheet }, dir: 0, falconTime: delay * 2, sprites };
  animatePerchedFalcon(view);
  assert.equal(sprites.get("falconFront").texture.id, seq[2]);
  assert.equal(sprites.get("falconBack").texture, null);
  animatePerchedFalcon({ sheets: {}, sprites });
});

test("still pictures of the character leave the falcon out", () => {
  const sheets = { body: 1, falcon: 2 };
  assert.deepEqual(withoutFalcon(sheets), { body: 1, falcon: undefined });
  assert.deepEqual(sheets, { body: 1, falcon: 2 });
  const plain = { body: 1 };
  assert.equal(withoutFalcon(plain), plain);
});

test("the game draws the falcon and flies it for every falcon skill", () => {
  assert.match(main, /import \{ hasFalcon as hasFalcon\$, autoBlitzChance \} from "\.\.\/standalone-falcon\.js";/);
  assert.match(main, /cart:\$E\.has\(a\.job\)\?EE\(a\.level\):void 0,falcon:hasFalcon\$\(a\)\|\|void 0\}/);
  assert.match(linker, /from "\.\.\/standalone-falcon\.js";/);
  assert.match(linker, /loadOptional\(falcon === true \? characters\.falcon : undefined\)/);
  assert.match(linker, /falcon:\s*falconSheet\b/);
  assert.match(linker, /const hV=\["falconBack",[^\]]*"falconFront"\];/);
  assert.equal(linker.split('f("falconBack",t.falcon,!0)').length - 1, 1);
  assert.equal(linker.split('f("falconFront",t.falcon,!0)').length - 1, 1);
  assert.match(linker, /this\.falconTime=\(this\.falconTime\?\?0\)\+a\*this\.speed,this\.refresh\(\)\}refresh\(\)\{const a=Pd\(/);
  assert.match(linker, /r\.visible=!0\)\}falconPerch\$\(this\),falconAway\$\(this\)&&/);
  assert.match(linker, /function iJ\(t,e,a,o,s,n,r,i=1\)\{const l=Pd\(withoutFalcon\$\(e\),a,o,s,0\);/);
  assert.match(linker, /function rJ\(t,e,a\)\{t=withoutFalcon\$\(t\);/);
  // Blitz Beat, Free Falcon, Deadly Dive and Detecting.
  assert.equal(linker.split("falconFly$(").length - 1, 5);
});
