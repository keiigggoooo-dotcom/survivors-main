// Turn auto-cast off for skills that carry the character somewhere else.
// The engine skips a skill listed in game.disabledSkills and leaves it ready, so
// only the local battle that mounted these controls is affected.
export const MOVEMENT_SKILLS = new Set([
  "shadowstep", "back_stab", "new_moon_kick", "charge_attack", "shield_charge", "cart_rush", "retreat",
]);

const KEY = "ro-survivors:movement-skills-off";
const HOLD_MS = 500;
const HOLD_SLOP = 12;

const labels = {
  en: {
    on: "{n}: auto-cast on", off: "{n}: auto-cast off",
    stateOn: "Auto-cast on", stateOff: "Auto-cast off",
    click: "Click the icon or press F to switch", hold: "Hold the icon to switch",
  },
  zh: {
    on: "{n}：自動施放開啟", off: "{n}：自動施放關閉",
    stateOn: "自動施放：開啟", stateOff: "自動施放：關閉",
    click: "點圖示或按 F 切換", hold: "長按圖示切換",
  },
  es: {
    on: "{n}: lanzamiento automático activado", off: "{n}: lanzamiento automático desactivado",
    stateOn: "Lanzamiento automático activado", stateOff: "Lanzamiento automático desactivado",
    click: "Haz clic en el icono o pulsa F para cambiar", hold: "Mantén pulsado el icono para cambiar",
  },
  pt: {
    on: "{n}: uso automático ligado", off: "{n}: uso automático desligado",
    stateOn: "Uso automático ligado", stateOff: "Uso automático desligado",
    click: "Clique no ícone ou aperte F para alternar", hold: "Segure o ícone para alternar",
  },
  ja: {
    on: "{n}：オート発動オン", off: "{n}：オート発動オフ",
    stateOn: "オート発動：オン", stateOff: "オート発動：オフ",
    click: "アイコンをクリックかFキーで切替", hold: "アイコン長押しで切替",
  },
};
const text = () => labels[globalThis.document?.documentElement.lang.slice(0, 2)] || labels.en;
const touch = () => !!globalThis.document?.documentElement.classList.contains("touch");

export function readDisabledSkills(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter(id => MOVEMENT_SKILLS.has(id)) : []);
  } catch { return new Set(); }
}

function writeDisabledSkills(storage, disabled) {
  try { storage?.setItem(KEY, JSON.stringify([...disabled])); }
  catch { /* Session-only setting. */ }
}

// One skill flips. Several switch off together while any is still on.
export function toggleSkills(disabled, ids) {
  const targets = ids.filter(id => MOVEMENT_SKILLS.has(id));
  const off = targets.some(id => !disabled.has(id));
  for (const id of targets) off ? disabled.add(id) : disabled.delete(id);
  return off;
}

export function skillToggleNote(game, id) {
  if (!game?.disabledSkills || !MOVEMENT_SKILLS.has(id)) return "";
  const words = text(), off = game.disabledSkills.has(id);
  return `<div class="st-toggle${off ? " off" : ""}"><b>${off ? words.stateOff : words.stateOn}</b><span>${touch() ? words.hold : words.click}</span></div>`;
}

export function mountSkillToggles(game, hud, {
  enabled = true,
  root = globalThis.document,
  view = globalThis.window,
  storage = globalThis.localStorage,
  holdMs = HOLD_MS,
} = {}) {
  const bar = enabled ? root?.getElementById("skillbar") : null;
  if (!bar) return () => {};

  const disabled = readDisabledSkills(storage);
  game.disabledSkills = disabled;
  const events = new view.AbortController();
  const listen = (target, type, listener) =>
    target.addEventListener(type, listener, { capture: true, signal: events.signal });
  const hinted = new Set();
  let hold = null, swallowClick = false, pointer = "";

  const slots = () => [...bar.querySelectorAll(".skill-slot[data-skill]")]
    .filter(slot => MOVEMENT_SKILLS.has(slot.dataset.skill));
  const slotOf = target => {
    const slot = target?.closest?.(".skill-slot[data-skill]");
    return slot && bar.contains(slot) && MOVEMENT_SKILLS.has(slot.dataset.skill) ? slot : null;
  };
  const name = id => game.skillDef(id).name;

  function paint() {
    const fresh = [];
    for (const slot of slots()) {
      const id = slot.dataset.skill;
      slot.classList.add("can-toggle");
      slot.classList.toggle("toggle-off", disabled.has(id));
      if (!hinted.has(id)) { hinted.add(id); fresh.push(id); }
    }
    if (fresh.length) {
      const words = text();
      hud.toast(`${fresh.map(name).join("、")} — ${touch() ? words.hold : words.click}`);
    }
  }

  function toggle(ids) {
    const off = toggleSkills(disabled, ids);
    writeDisabledSkills(storage, disabled);
    paint();
    hud.toast(text()[off ? "off" : "on"].replace("{n}", ids.map(name).join("、")));
    // An open tooltip still shows the old state; the engine redraws it on hover.
    const tip = root.getElementById("skill-tip");
    const shown = slots().find(slot => ids.includes(slot.dataset.skill));
    if (shown && tip && !tip.classList.contains("hidden") && tip.querySelector(".st-toggle")) {
      bar.onmouseover?.({ target: shown });
    }
  }

  function cancelHold(event) {
    if (!hold || (event && event.pointerId !== hold.pointerId)) return;
    view.clearTimeout(hold.timer);
    hold = null;
  }

  listen(root, "pointerdown", event => {
    const slot = slotOf(event.target);
    swallowClick = false;
    if (!slot) return;
    pointer = event.pointerType;
    if (pointer === "mouse") return;
    cancelHold();
    const id = slot.dataset.skill;
    hold = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      timer: view.setTimeout(() => {
        hold = null;
        swallowClick = true;
        toggle([id]);
        view.navigator?.vibrate?.(30);
      }, holdMs),
    };
  });
  listen(root, "pointermove", event => {
    if (hold && event.pointerId === hold.pointerId
        && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > HOLD_SLOP) cancelHold();
  });
  listen(root, "pointerup", cancelHold);
  listen(root, "pointercancel", cancelHold);
  // A mouse click switches the skill. A finger tap keeps opening the tooltip, and
  // the click that ends a long press must not reach it.
  listen(root, "click", event => {
    const slot = slotOf(event.target);
    if (!slot) return;
    if (swallowClick) {
      swallowClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (pointer === "mouse") toggle([slot.dataset.skill]);
  });
  listen(root, "contextmenu", event => { if (slotOf(event.target)) event.preventDefault(); });
  listen(view, "keydown", event => {
    // event.code still reads KeyF while an input method is active.
    if (event.code !== "KeyF" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName)) return;
    if (!bar.getClientRects().length || root.querySelector(".overlay:not(.hidden)")) return;
    const ids = [...new Set(slots().map(slot => slot.dataset.skill))];
    if (!ids.length) return;
    event.preventDefault();
    toggle(ids);
  });

  const observer = new view.MutationObserver(paint);
  observer.observe(bar, { childList: true });
  paint();

  return () => {
    cancelHold();
    events.abort();
    observer.disconnect();
  };
}
