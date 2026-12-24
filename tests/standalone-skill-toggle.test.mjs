import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  MOVEMENT_SKILLS, mountSkillToggles, readDisabledSkills, skillToggleNote, toggleSkills,
} from "../ro-survivors-frontend-2026-12-02/standalone-skill-toggle.js";

const read = path => readFile(new URL(`../ro-survivors-frontend-2026-12-02/${path}`, import.meta.url), "utf8");
const memory = (value = null) => ({ value, getItem() { return this.value; }, setItem(_, next) { this.value = next; } });

function slot(id) {
  const classes = new Set();
  const element = {
    dataset: { skill: id }, classes,
    classList: {
      add: name => classes.add(name),
      toggle: (name, on) => on ? classes.add(name) : classes.delete(name),
    },
    closest: () => element,
  };
  return element;
}

function fixture(ids, options = {}) {
  const slots = ids.map(slot), toasts = [], timers = new Map(), overlays = [];
  let nextTimer = 0, visible = true;
  const bar = {
    querySelectorAll: () => slots,
    contains: element => slots.includes(element),
    getClientRects: () => visible ? [{}] : [],
  };
  const root = Object.assign(new EventTarget(), {
    getElementById: id => id === "skillbar" ? bar : null,
    querySelector: () => overlays[0] ?? null,
  });
  const view = Object.assign(new EventTarget(), {
    AbortController,
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: fn => { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout: id => timers.delete(id),
  });
  const game = { skillDef: id => ({ name: id }) };
  const storage = options.storage ?? memory();
  const dispose = mountSkillToggles(game, { toast: message => toasts.push(message) }, { root, view, storage, ...options });
  const send = (target, type, properties) => {
    const event = new Event(type, { cancelable: true });
    for (const [key, value] of Object.entries(properties)) Object.defineProperty(event, key, { value });
    target.dispatchEvent(event);
    return event;
  };
  return {
    game, slots, toasts, storage, dispose, overlays,
    hide: () => { visible = false; },
    pointer: (type, target, properties = {}) =>
      send(root, type, { target, pointerType: "touch", pointerId: 1, clientX: 0, clientY: 0, ...properties }),
    click: target => send(root, "click", { target }),
    key: properties => send(view, "keydown", { code: "KeyF", target: null, ...properties }),
    wait: () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } },
  };
}

test("only known movement skills are restored from storage", () => {
  assert.deepEqual([...readDisabledSkills(memory('["back_stab","bash"]'))], ["back_stab"]);
  assert.equal(readDisabledSkills(memory("{broken")).size, 0);
  assert.equal(readDisabledSkills(undefined).size, 0);
});

test("several skills switch off together while any is on", () => {
  const disabled = new Set(["back_stab"]);
  assert.equal(toggleSkills(disabled, ["back_stab", "retreat", "bash"]), true);
  assert.deepEqual([...disabled].sort(), ["back_stab", "retreat"]);
  assert.equal(toggleSkills(disabled, ["back_stab", "retreat"]), false);
  assert.equal(disabled.size, 0);
});

test("the tooltip note appears only for movement skills in a battle with toggles", () => {
  const game = { disabledSkills: new Set(["retreat"]) };
  assert.match(skillToggleNote(game, "retreat"), /st-toggle off/);
  assert.equal(skillToggleNote(game, "bash"), "");
  assert.equal(skillToggleNote({}, "retreat"), "");
});

test("a mouse click switches one skill and remembers it", () => {
  const ui = fixture(["back_stab", "bash"]);
  ui.pointer("pointerdown", ui.slots[0], { pointerType: "mouse" });
  ui.click(ui.slots[0]);
  assert.deepEqual([...ui.game.disabledSkills], ["back_stab"]);
  assert.ok(ui.slots[0].classes.has("toggle-off"));
  assert.ok(!ui.slots[1].classes.has("can-toggle"));
  assert.equal(ui.storage.value, '["back_stab"]');
  assert.ok(fixture(["back_stab"], { storage: ui.storage }).slots[0].classes.has("toggle-off"));
});

test("a tap keeps its click and a long press switches without one", () => {
  const ui = fixture(["retreat"]), [retreat] = ui.slots;
  ui.pointer("pointerdown", retreat);
  ui.pointer("pointerup", retreat);
  ui.wait();
  assert.equal(ui.click(retreat).defaultPrevented, false);
  assert.equal(ui.game.disabledSkills.size, 0);
  ui.pointer("pointerdown", retreat);
  ui.wait();
  assert.equal(ui.click(retreat).defaultPrevented, true);
  assert.ok(ui.game.disabledSkills.has("retreat"));
});

test("sliding a finger away cancels the long press, another finger does not", () => {
  const ui = fixture(["retreat"]), [retreat] = ui.slots;
  ui.pointer("pointerdown", retreat);
  ui.pointer("pointermove", retreat, { clientX: 40 });
  ui.wait();
  assert.equal(ui.game.disabledSkills.size, 0);
  ui.pointer("pointerdown", retreat);
  ui.pointer("pointermove", null, { pointerId: 2, clientX: 40 });
  ui.pointer("pointerup", null, { pointerId: 2 });
  ui.wait();
  assert.ok(ui.game.disabledSkills.has("retreat"));
});

test("F switches every movement skill on the bar, but not while typing or in a window", () => {
  const ui = fixture(["back_stab", "retreat", "bash"]);
  ui.key({ target: { tagName: "INPUT" } });
  ui.key({ ctrlKey: true });
  ui.overlays.push({});
  ui.key({});
  assert.equal(ui.game.disabledSkills.size, 0);
  ui.overlays.length = 0;
  ui.key({});
  assert.deepEqual([...ui.game.disabledSkills].sort(), ["back_stab", "retreat"]);
  ui.hide();
  ui.key({});
  assert.equal(ui.game.disabledSkills.size, 2);
});

test("leaving the battle removes the controls, and demos never get them", () => {
  const ui = fixture(["retreat"]);
  ui.dispose();
  ui.key({});
  assert.equal(ui.game.disabledSkills.size, 0);
  assert.equal(fixture(["retreat"], { enabled: false }).game.disabledSkills, undefined);
});

test("every listed skill exists and the engine skips a disabled one", async () => {
  const engine = await read("build/soul_linker-JI7_ZzFw.js");
  for (const id of MOVEMENT_SKILLS) assert.ok(new RegExp(`(Ae|Ye)\\("${id}",`).test(engine), id);
  assert.ok(engine.includes("if(this.casting)return this.tickCast(e,a);if(a.disabledSkills?.has(this.id))return this.idle();"));
  assert.match(await read("standalone-advanced-skills.js"), /!game\.disabledSkills\?\.has\(weapon\.id\)/);
});
