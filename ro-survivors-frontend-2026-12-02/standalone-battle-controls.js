const SPEEDS = [1, 2, 3];
const COMPACT_KEY = "ro-survivors:battle-compact-drops";
const DROP_MODES = ["skip", "compact", "off"];
const AUTO_OPEN_KEY = "ro-survivors:battle-auto-open";
const AUTO_SELL_KEY = "ro-survivors:battle-auto-sell";
const icon = paths => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  compact: icon('<path d="m12 3 6 7-6 7-6-7Z"/><path d="M5 21h14M3 14l2 3m16-3-2 3"/>'),
  autoPick: icon('<rect x="8" y="3" width="12" height="17" rx="2"/><path d="M4 7v13a2 2 0 0 0 2 2m5-10 2 2 4-4"/>'),
  autoChest: icon('<path d="M3 11h18v9H3Zm0 0V8a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v3M8 3v8m8-8v8"/><rect x="10" y="10" width="4" height="5" rx="1"/>'),
  autoDeity: icon('<ellipse cx="12" cy="5" rx="6" ry="2"/><path d="m12 9 2.2 4.5 4.8.7-3.5 3.4.8 4.8-4.3-2.3-4.3 2.3.8-4.8-3.5-3.4 4.8-.7Z"/>'),
  speed: icon('<path d="m3 5 9 7-9 7Zm9 0 9 7-9 7"/>'),
  autoSell: icon('<circle cx="12" cy="12" r="8.5"/><path d="M14.8 9.2c-.5-.9-1.6-1.4-2.8-1.4-1.6 0-2.8.8-2.8 2.1 0 2.9 5.8 1.4 5.8 4.3 0 1.3-1.3 2.1-3 2.1-1.3 0-2.4-.5-2.9-1.4M12 6v1.8m0 8.4V18"/>'),
};

export function nextBattleSpeed(speed) {
  return SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
}

// Auto deity goes to the most-upgraded skill; among equals a marked skill
// wins, then a random one, like the auto card pick.
export function pickSkillDeity(game, skills, random = Math.random) {
  if (!skills?.length) return null;
  const rank = id => game.weapons?.find(weapon => weapon.id === id)?.rank ?? 0;
  const best = Math.max(...skills.map(rank));
  const top = skills.filter(id => rank(id) === best);
  return top.find(id => game.focused?.has(id)) ?? top[Math.floor(random() * top.length)];
}

// Auto deity is its own switch, like auto cards and auto chests.
export function wantsAutoDeity(game) {
  return !!game.autoDeity;
}

// Settle a missing deity: the open deity picker, or the slot's "!".
function resolveAutoDeity(game, adapters) {
  if (!wantsAutoDeity(game) || game.hand?.level?.length || game.hand?.chest?.length
      || !game.needsSkillDeity?.()) return false;
  if (game.state !== "levelup" && game.state !== "playing") return false;
  const choice = pickSkillDeity(game, game.skillDeitySkills());
  if (!choice) return false;
  if (game.state === "levelup") adapters.closePicker();
  game.chooseSkillDeity(choice);
  return true;
}

// Reuse the current offer, including rerolls, and leave incompatible chest
// replacements in the player's hands.
export function resolveBattleAutoChoice(game, kind, adapters) {
  if (game.standaloneParty?.room?.pvpRules === "duel") return false;
  if (kind === "autoDeity") return resolveAutoDeity(game, adapters);
  if (game.state !== "levelup") return false;
  if (kind === "autoPick" && game.autoPick && game.pendingLevelUps > 0 && game.hand?.level?.length) {
    const choice = adapters.pickLevel(game, game.hand.level);
    adapters.closePicker();
    game.choose(choice);
    return true;
  }
  if (kind === "autoChest" && game.autoChest && game.hand?.chest?.length) {
    const choices = game.hand.chest.filter(choice => {
      const current = game.runItems.slots.get(choice.slot);
      return !current || current.item === choice.item;
    });
    if (!choices.length) return false;
    const choice = adapters.pickChest(game, choices);
    adapters.closePicker();
    game.chooseChest(choice);
    return true;
  }
  return false;
}

// 賣出: gear of the chosen quality or lower is marked when picked up and sold to the
// Ore Merchant when the run is saved. Off is null; cards and eggs are never sold.
export function wantsAutoSell(game, quality) {
  const limit = game?.autoSell;
  return Number.isInteger(limit) && limit >= 0 && Number.isInteger(quality) && quality >= 0 && quality <= limit;
}

export function readAutoSell(storage, qualities) {
  try {
    const saved = storage?.getItem(AUTO_SELL_KEY);
    const quality = saved == null || saved === "" ? NaN : Number(saved);
    return Number.isInteger(quality) && quality >= 0 && quality < qualities ? quality : null;
  } catch { return null; /* Session-only setting. */ }
}

export function canSimplifyBattleDrop(drop) {
  return ["gear", "card", "egg"].includes(drop.kind) && !drop.roll && !drop.result;
}

export function readDropMode(storage) {
  let saved;
  try { saved = storage?.getItem(COMPACT_KEY); } catch { return "off"; }
  // The former skip switch stored "1". Only that legacy value upgrades to cards.
  if (saved === "1") {
    try { storage.setItem(COMPACT_KEY, "compact"); } catch { /* Read-only storage. */ }
    return "compact";
  }
  return DROP_MODES.includes(saved) ? saved : "off";
}

export function battleControlKeys(game) {
  // Party runs and world boss runs keep a fixed speed: no speed button.
  if (game.standaloneParty?.room?.pvpRules === "duel") return [];
  return game.standaloneParty || game.script?.worldRun || game.script?.raid || game.script?.guildWar ? ["autoPick", "autoChest", "autoDeity", "autoSell"] : ["speed", "compact", "autoPick", "autoChest", "autoDeity", "autoSell"];
}

// The tower has a minimap even though it doesn't use the battle shortcuts.
export function mountMinimapToggle(root, endless, text) {
  const key = endless ? "ro-survivors:tower-minimap-open" : "ro-survivors:battle-minimap-open";
  const button = root.querySelector("#minimap-toggle");
  const body = root.querySelector("#minimap-body");
  const events = new AbortController();
  const options = { signal: events.signal };

  function setOpen(open) {
    body.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    button.title = open
      ? text("Ocultar minimapa", "Close minimap", "關閉小地圖", "Ocultar minimapa", "ミニマップを閉じる")
      : text("Mostrar minimapa", "Open minimap", "開啟小地圖", "Mostrar minimapa", "ミニマップを開く");
    button.setAttribute("aria-label", button.title);
  }
  let open = true;
  try { open = localStorage.getItem(key) !== "0"; } catch { /* Storage unavailable. */ }
  setOpen(open);
  window.addEventListener("ro-lang", () => setOpen(!body.hidden), options);
  button.addEventListener("click", event => {
    event.stopPropagation();
    setOpen(body.hidden);
    try { localStorage.setItem(key, body.hidden ? "0" : "1"); } catch { /* Current battle only. */ }
  }, options);
  for (const type of ["pointerdown", "pointerup", "dblclick"]) {
    button.addEventListener(type, event => event.stopPropagation(), options);
  }
  button.addEventListener("keydown", event => {
    if (event.key === " " || event.key === "Enter") event.stopPropagation();
  }, options);
  return { get collapsed() { return body.hidden; }, destroy() { events.abort(); } };
}

export function mountBattleControls({ game, enabled, text, getSpeed, setSpeed,
  pickLevel, pickChest, closePicker, checkpoint, dropName, toast, showCompactDrop, clearCompactDrops, qualities = [],
  root = document.getElementById("battle-controls"), storage }) {
  if (!root || !enabled || game.standaloneParty?.room?.pvpRules === "duel" || game.script?.modScene || game.endless || game.isStory || game.coop && !game.standaloneParty) return null;
  // The auto group starts open on desktop and collapsed on phones (touch or narrow screens),
  // where it would cover the battle; the player's last choice is remembered either way.
  let settingsStorage, dropLine;
  let autoOpen = !globalThis.matchMedia?.("(pointer: coarse), (max-width: 720px)").matches;
  try {
    settingsStorage = storage ?? globalThis.localStorage;
    const saved = settingsStorage?.getItem(AUTO_OPEN_KEY);
    if (saved === "1" || saved === "0") autoOpen = saved === "1";
  } catch { /* Session-only setting. */ }
  let dropMode = game.standaloneParty ? "off" : readDropMode(settingsStorage);
  const dropLabels = {
    skip: () => text("Omitir", "Skip", "略過展示", "Pular", "表示省略"),
    compact: () => text("Breve", "Mini", "精簡展示", "Breve", "簡易表示"),
    off: () => text("Desactivar", "Off", "關閉", "Desligar", "オフ"),
  };
  // The sell threshold is a device setting like the other shortcuts, so it carries into the next run.
  game.autoSell = qualities.length ? readAutoSell(settingsStorage, qualities.length) : null;
  const labels = {
    compact: () => text("Presentación del botín", "Drop display", "掉落展示", "Exibição de drops", "ドロップ表示"),
    autoPick: () => text("Auto habilidades", "Auto skills", "自動選取卡片", "Habilidades auto", "スキル自動"),
    autoChest: () => text("Auto cofres", "Auto chests", "自動選取寶箱", "Baús auto", "宝箱自動"),
    autoDeity: () => text("Auto Deity", "Auto deity", "自動選取神祇", "Deity auto", "神格自動"),
    autoSell: () => text("Venta auto", "Auto sell", "自動賣出", "Venda auto", "自動売却"),
    speed: () => text("Velocidad", "Battle speed", "戰鬥加速", "Velocidade", "戦闘速度"),
  };
  const shortLabels = {
    compact: () => dropMode === "off" ? text("Botín", "Drops", "掉落展示", "Drops", "ドロップ") : dropLabels[dropMode](),
    autoPick: () => text("Cartas", "Cards", "選取卡片", "Cartas", "スキル"),
    autoChest: () => text("Cofre", "Chest", "選取寶箱", "Baú", "宝箱"),
    autoDeity: () => text("Deity", "Deity", "選取神祇", "Deity", "神格"),
    autoSell: () => text("Vender", "Sell", "賣出", "Vender", "売却"),
    speed: () => `${getSpeed()}×`,
  };
  const hints = {
    compact: text("Omitir muestra una línea. Breve destaca las cartas MVP y los huevos de mascota. Desactivar restaura la presentación completa.", "Skip shows one line. Mini shows a small card and highlights MVP cards and pet eggs. Off restores the full display.", "略過展示只顯示一行文字。精簡展示用小卡提示，王卡和寵物蛋會置頂並延長顯示時間。關閉後恢復完整展示。", "Pular mostra uma linha. Breve destaca cartas MVP e ovos de pet. Desligar restaura a exibição completa.", "表示省略は1行、簡易表示は小さなカードで表示します。MVPカードとペットの卵は長く表示します。オフで通常表示に戻ります。"),
    autoPick: text("Prioriza las habilidades enfocadas; las demás se eligen al azar.", "Prefer focused skills; otherwise choose at random.", "優先選擇已標記的技能，其餘依原規則隨機選擇。", "Prioriza habilidades marcadas; senão escolhe ao acaso.", "指定したスキルを優先し、それ以外はランダムに選びます。"),
    autoChest: text("Elige premios compatibles; los reemplazos se eligen a mano.", "Choose compatible rewards; select replacements by hand.", "自動選擇相容獎勵；需要替換現有物品時仍手動選擇。", "Escolhe prêmios compatíveis; trocas são manuais.", "適合する報酬を自動選択し、装備交換は手動で選びます。"),
    autoDeity: text("En Nv 20 la Deity va a la skill con más mejoras; en empate, a la enfocada.", "At Lv 20 the deity goes to your most-upgraded skill; a focused one wins a tie.", "Lv 20 時神祇自動放到升級次數最多的技能；同分時優先已標記的技能。", "No Nv 20 a Deity vai para a skill mais melhorada; no empate, a marcada.", "Lv 20 で神格を最も強化したスキルに付けます。同数なら指定したスキルを優先します。"),
    autoSell: text("Vende al Mercader de minerales el equipo de la calidad elegida o inferior al guardar la partida; las cartas no se venden. Pulsa otra vez para desactivarla.", "Sells gear of the chosen quality or lower to the Ore Merchant when the run is saved; cards are kept. Click again to turn it off.", "選擇品質後，該品質及以下的裝備會在結算時自動賣給礦石商人換卡普拉點數；卡片不會賣出。開啟時再點一次即關閉。", "Vende ao Mercador de minérios o equipamento da qualidade escolhida ou inferior ao salvar a partida; cartas não são vendidas. Toque de novo para desligar.", "選んだ品質以下の装備を、終了時に鉱石商人へ自動で売却します。カードは売却しません。もう一度押すとオフになります。"),
    speed: text("Cambiar 1× → 2× → 3× → 1×", "Cycle 1× → 2× → 3× → 1×", "點擊切換 1× → 2× → 3× → 1×", "Alternar 1× → 2× → 3× → 1×", "1× → 2× → 3× → 1× の順に切り替え"),
  };
  const buttons = new Map();
  const hud = root.closest("#hud");
  hud?.classList.add("has-battle-controls");
  root.replaceChildren();
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", text("Opciones de combate", "Battle controls", "戰鬥快捷設定", "Opções de combate", "戦闘設定"));
  const autoGroup = document.createElement("div");
  autoGroup.className = "battle-auto-controls";
  autoGroup.setAttribute("role", "group");
  autoGroup.setAttribute("aria-labelledby", "battle-auto-title");
  const autoTitle = document.createElement("button");
  autoTitle.type = "button";
  autoTitle.id = "battle-auto-title";
  autoTitle.className = "battle-controls-title";
  autoTitle.setAttribute("aria-controls", "battle-auto-list");
  autoTitle.innerHTML = `<span class="battle-auto-title-label"></span><span class="battle-auto-chevron">${icon('<path d="m6 9 6 6 6-6"/>')}</span>`;
  const autoList = document.createElement("div");
  autoList.id = "battle-auto-list";
  autoList.className = "battle-auto-list";
  autoGroup.append(autoTitle, autoList);
  autoTitle.addEventListener("click", event => {
    event.stopPropagation();
    autoOpen = !autoOpen;
    try { settingsStorage?.setItem(AUTO_OPEN_KEY, autoOpen ? "1" : "0"); } catch { /* Session-only setting. */ }
    update();
  });
  for (const event of ["pointerdown", "pointerup", "dblclick"]) {
    autoTitle.addEventListener(event, e => e.stopPropagation());
  }
  autoTitle.addEventListener("keydown", event => {
    if ([" ", "Enter"].includes(event.key)) event.stopPropagation();
  });
  for (const key of battleControlKeys(game)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "battle-control";
    button.dataset.battleControl = key;
    button.title = hints[key];
    button.innerHTML = `<span class="battle-control-icon">${ICONS[key]}</span><span class="battle-control-label"></span><span class="battle-control-check" aria-hidden="true">${icon('<path d="m5 12 4 4L19 6"/>')}</span>`;
    button.addEventListener("click", event => {
      event.stopPropagation();
      if (game.state === "over" || game.player.dead) return;
      if (key === "compact") return toggleMenu(key);
      // 賣出 is its own switch: on, a press turns it off; off, a press opens the quality menu.
      if (key === "autoSell") {
        if (!wantsAutoSell(game, game.autoSell)) return toggleMenu(key);
        closeMenu();
        setAutoSell(null);
        return update();
      }
      if (key === "speed") setSpeed(nextBattleSpeed(getSpeed()));
      else {
        game[key] = !game[key];
        resolveBattleAutoChoice(game, key, { pickLevel, pickChest, closePicker });
      }
      checkpoint();
      update();
    });
    // Battle movement also listens on the page: keep control gestures local.
    for (const event of ["pointerdown", "pointerup", "dblclick"]) {
      button.addEventListener(event, e => e.stopPropagation());
    }
    button.addEventListener("keydown", event => {
      if ([" ", "Enter"].includes(event.key)) event.stopPropagation();
    });
    (key === "speed" ? root : autoList).append(button);
    buttons.set(key, button);
  }
  root.append(autoGroup);

  // Both menus live outside the scrollable strip so short screens won't clip them.
  const menus = new Map();
  let openKey = null;
  function createMenu(key, id) {
    const button = buttons.get(key);
    if (!button) return;
    const menu = document.createElement("div");
    menu.id = id;
    menu.className = "battle-menu";
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    button.setAttribute("aria-haspopup", "true");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", id);
    (hud ?? root.parentElement ?? document.body).append(menu);
    menus.set(key, menu);
    for (const type of ["pointerdown", "pointerup", "dblclick"]) {
      menu.addEventListener(type, event => event.stopPropagation());
    }
    menu.addEventListener("keydown", event => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); closeMenu(true); }
      else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const items = [...menu.querySelectorAll("button")];
        const index = items.indexOf(document.activeElement);
        items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    });
    return menu;
  }
  const sellMenu = createMenu("autoSell", "battle-sell-menu");
  const dropMenu = createMenu("compact", "battle-drop-menu");
  function menuOption(name, role, select) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "battle-menu-option";
    option.setAttribute("role", role);
    option.innerHTML = `<span></span><span class="battle-menu-check" aria-hidden="true">${icon('<path d="m5 12 4 4L19 6"/>')}</span>`;
    option.firstElementChild.textContent = name;
    option.addEventListener("click", event => {
      event.stopPropagation();
      if (game.state === "over" || game.player.dead) return closeMenu(true);
      select();
    });
    return option;
  }
  function renderDropMenu() {
    dropMenu.replaceChildren(...DROP_MODES.map(mode => {
      const option = menuOption(dropLabels[mode](), "menuitemradio", () => {
        if (mode !== dropMode) {
          dropLine?.remove();
          if (dropMode === "compact") clearCompactDrops();
          dropMode = mode;
          try { settingsStorage?.setItem(COMPACT_KEY, mode); } catch { /* Session-only setting. */ }
          checkpoint();
        }
        closeMenu(true);
      });
      option.dataset.dropMode = mode;
      option.setAttribute("aria-checked", String(mode === dropMode));
      return option;
    }));
  }

  const qualityName = quality => String(qualities[quality]?.name ?? "");
  function setAutoSell(quality) {
    game.autoSell = quality;
    try {
      if (quality == null) settingsStorage?.removeItem(AUTO_SELL_KEY);
      else settingsStorage?.setItem(AUTO_SELL_KEY, String(quality));
    } catch { /* Session-only setting. */ }
    checkpoint();
  }
  // Selling covers the chosen quality and every lower one, so the menu checks that whole range,
  // and pointing at a quality previews the range it would cover.
  function markSellOptions(limit, attribute) {
    for (const option of sellMenu.querySelectorAll(".battle-sell-option")) {
      const covered = limit != null && Number(option.dataset.quality) <= limit;
      if (attribute === "aria-checked") option.setAttribute("aria-checked", String(covered));
      else option.classList.toggle("preview", covered);
    }
  }
  function renderSellMenu() {
    const options = qualities.map((_, quality) => {
      const option = menuOption(qualityName(quality), "menuitemcheckbox", () => {
        // The menu stays open to show what is now sold; pressing elsewhere closes it.
        setAutoSell(quality);
        markSellOptions(quality, "aria-checked");
        update();
      });
      option.classList.add("battle-sell-option", `q${quality}`);
      option.dataset.quality = String(quality);
      option.addEventListener("pointerenter", () => markSellOptions(quality, "preview"));
      option.addEventListener("focus", () => { if (option.matches(":focus-visible")) markSellOptions(quality, "preview"); });
      return option;
    });
    sellMenu.replaceChildren(...options);
    markSellOptions(wantsAutoSell(game, game.autoSell) ? game.autoSell : null, "aria-checked");
  }

  function placeMenu() {
    const menu = menus.get(openKey), button = buttons.get(openKey);
    if (!menu) return;
    const host = menu.offsetParent ?? document.body;
    const area = host.getBoundingClientRect(), at = button.getBoundingClientRect(), strip = root.getBoundingClientRect();
    // HUD children carry the UI scale as CSS zoom, which also scales their own left/top.
    const zoom = Number.parseFloat(getComputedStyle(menu).zoom) || 1;
    const { width } = menu.getBoundingClientRect(), gap = 6;
    // Open toward the middle of the screen: left of the strip on the right side, and the reverse.
    const toLeft = at.left + at.width / 2 > (globalThis.innerWidth ?? area.width) / 2;
    let left = toLeft ? strip.left - width - gap : strip.right + gap;
    left = Math.max(area.left + 4, Math.min(left, area.right - width - 4));
    // Keep below the phone pause button, which is drawn above the HUD.
    let ceiling = area.top + 4;
    const pause = document.querySelector("#touch-ui .tc-pause")?.getBoundingClientRect();
    if (pause?.width && pause.left < left + width && pause.right > left) ceiling = Math.max(ceiling, pause.bottom + 4);
    // Short landscape phones scroll the list rather than run past the screen.
    menu.style.maxHeight = `${Math.max(80, Math.floor((area.bottom - 4 - ceiling) / zoom))}px`;
    const { height } = menu.getBoundingClientRect();
    // Line up with the button; a button low on the screen (phones) grows the menu upward instead.
    const below = at.top + height <= area.bottom - 4;
    const top = Math.max(ceiling, Math.min(below ? at.top : at.bottom - height, area.bottom - height - 4));
    menu.style.left = `${Math.round((left - area.left) / zoom)}px`;
    menu.style.top = `${Math.round((top - area.top) / zoom)}px`;
    menu.dataset.side = toLeft ? "left" : "right";
  }

  function closeMenu(refocus = false) {
    if (!openKey) return;
    const button = buttons.get(openKey);
    menus.get(openKey).hidden = true;
    openKey = null;
    button.setAttribute("aria-expanded", "false");
    if (refocus) button.focus({ preventScroll: true });
    update();
  }
  function toggleMenu(key) {
    if (openKey === key) return closeMenu();
    closeMenu();
    openKey = key;
    const menu = menus.get(key);
    if (key === "compact") renderDropMenu();
    else renderSellMenu();
    menu.setAttribute("aria-label", labels[key]());
    menu.hidden = false;
    buttons.get(key).setAttribute("aria-expanded", "true");
    update();
    (menu.querySelector('[aria-checked="true"]') ?? menu.querySelector("button"))?.focus({ preventScroll: true });
  }
  const menuEvents = new AbortController();
  sellMenu?.addEventListener("pointerleave", () => markSellOptions(null, "preview"));
  document.addEventListener("pointerdown", event => {
    if (openKey && !menus.get(openKey).contains(event.target) && !buttons.get(openKey).contains(event.target)) closeMenu();
  }, { capture: true, signal: menuEvents.signal });
  window.addEventListener("resize", placeMenu, { signal: menuEvents.signal });
  root.addEventListener("scroll", placeMenu, { capture: true, signal: menuEvents.signal });

  let signature = "";
  function update() {
    root.hidden = game.state === "over";
    if (openKey && (root.hidden || !autoOpen || game.player.dead)) return closeMenu();
    const state = [dropMode, autoOpen, game.autoPick, game.autoChest, game.autoDeity, game.autoSell, openKey, getSpeed(), game.player.dead, labels.speed(), qualityName(game.autoSell ?? 0)];
    const next = JSON.stringify(state);
    if (signature === next) return;
    signature = next;
    autoTitle.querySelector(".battle-auto-title-label").textContent = text("Auto", "Auto", "自動", "Auto", "自動");
    autoTitle.setAttribute("aria-expanded", String(autoOpen));
    autoTitle.title = autoOpen ? text("Ocultar opciones auto", "Hide auto options", "收合自動設定", "Ocultar opções auto", "自動設定を閉じる")
      : text("Mostrar opciones auto", "Show auto options", "展開自動設定", "Mostrar opções auto", "自動設定を開く");
    autoList.hidden = !autoOpen;
    const on = text("Sí", "On", "開", "Ligado", "オン");
    const off = text("No", "Off", "關", "Desligado", "オフ");
    for (const [key, button] of buttons) {
      const selling = key === "autoSell" && wantsAutoSell(game, game.autoSell);
      const active = key === "compact" ? dropMode !== "off" : key === "speed" ? getSpeed() > 1 : key === "autoSell" ? selling : !!game[key];
      const value = key === "compact" ? dropLabels[dropMode]() : selling ? qualityName(game.autoSell) : active ? on : off;
      const suffix = key === "speed" ? ` ${getSpeed()}×` : `${text(": ", ": ", "：", ": ", "：")}${value}`;
      const fullLabel = labels[key]() + suffix;
      const label = button.querySelector(".battle-control-label");
      label.textContent = shortLabels[key]();
      if (selling) {
        // "賣出" plus the chosen quality, written in that quality's colour.
        const quality = document.createElement("span");
        quality.className = `battle-sell-quality q${game.autoSell}`;
        quality.textContent = qualityName(game.autoSell);
        label.append(quality);
      }
      // The speed button shows only "2×"; its accessible name still says what it is.
      button.setAttribute("aria-label", key === "speed" || key === "compact" ? fullLabel : shortLabels[key]() + suffix);
      button.title = `${fullLabel}\n${hints[key]}`;
      button.classList.toggle("active", active);
      button.classList.toggle("open", key === openKey);
      button.disabled = game.player.dead;
      if (key === "autoSell") {
        if (selling) button.removeAttribute("aria-haspopup");
        else button.setAttribute("aria-haspopup", "true");
        if (selling) button.setAttribute("aria-pressed", "true");
        else button.removeAttribute("aria-pressed");
      } else if (key !== "speed") button.setAttribute("aria-pressed", String(active));
    }
    if (openKey) placeMenu();
  }
  update();
  // In narrow portrait windows the controls sit under the clock. Its height
  // also includes the optional finish and level-up buttons.
  const timer = hud?.querySelector("#timer-box");
  let timerWatch;
  if (timer && typeof ResizeObserver === "function") {
    const measureTimer = () => root.style.setProperty("--battle-timer-height", timer.offsetHeight + "px");
    timerWatch = new ResizeObserver(measureTimer);
    timerWatch.observe(timer);
    measureTimer();
  }
  return {
    update,
    reveal(drop, done) {
      if (!canSimplifyBattleDrop(drop) || (dropMode === "off" && !drop.autoSold)) return false;
      const sold = drop.autoSold ? text("Vendido", "Sold", "已賣出", "Vendido", "売却") : "";
      if (dropMode === "compact") {
        showCompactDrop(drop, sold);
      } else {
        const prefix = sold ? sold + text(": ", ": ", "：", ": ", "：") : "";
        if (dropMode === "skip") dropLine?.remove();
        const notice = toast(prefix + dropName(drop), drop.quality);
        if (dropMode === "skip") {
          dropLine = notice;
          dropLine.classList.add("battle-drop-line");
        }
      }
      drop.closed?.();
      done();
      return true;
    },
    destroy() {
      menuEvents.abort();
      for (const menu of menus.values()) menu.remove();
      dropLine?.remove();
      timerWatch?.disconnect();
      root.style.removeProperty("--battle-timer-height");
      root.hidden = true;
      root.replaceChildren();
      hud?.classList.remove("has-battle-controls");
    },
  };
}
