import { CLOCK, PUNK, TIMEHOLDER } from "./standalone-clock-tower-cards.js";
import { MARIONETTE_MIRROR } from "./standalone-mirror-image.js";
import { ANTONIO_GIFT, GARM_HOWL, PUMPKIN, STORM_GUST, XMAS_CARDS } from "./standalone-xmas-cards.js";
import { NEW_YEAR_CARDS, SAMURAI_CURSE, SHINOBI_CLOAK, UMBRELLA } from "./extensions/new-year/cards.js";

let styles;
export function loadStyles() {
  return styles ??= new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = new URL("./standalone-card-cooldowns.css", import.meta.url).href;
    link.onload = resolve;
    link.onerror = () => {
      link.remove();
      styles = null;
      reject(new Error("Failed to load card cooldown styles"));
    };
    document.head.append(link);
  });
}

const OSIRIS_CARD = 4144;

// Each trigger has one clock, even when several sockets contribute to it.
// The dodge and guard hooks also run in PvP. Guild war uses server-side timers.
const effects = [
  { id: OSIRIS_CARD },
  { id: XMAS_CARDS.knight_of_windstorm, bonus: "xmasStormGust", until: "xmasStormReadyAt", seconds: STORM_GUST.cooldown },
  { id: XMAS_CARDS.garm, bonus: "xmasHowl", until: "xmasHowlReadyAt", seconds: GARM_HOWL.cooldown },
  { id: 4625, bonus: "timeholderMatk", until: "timeholderReadyAt", seconds: TIMEHOLDER.cooldown },
  { id: 4113, bonus: "marionette", until: "marionetteReadyAt", seconds: MARIONETTE_MIRROR.cooldown, pvp: true },
  { id: 4313, bonus: "punkSpeed", until: "punkReadyAt", seconds: PUNK.cooldown, pvp: true },
  { id: 4299, bonus: "clockGuard", until: "clockReadyAt", seconds: CLOCK.cooldown, pvp: true },
  { id: XMAS_CARDS.xmas_jakk, bonus: "xmasPumpkin", until: "xmasPumpkinReadyAt", seconds: PUMPKIN.cooldown },
  { id: XMAS_CARDS.antonio, bonus: "xmasGiftHeal", until: "xmasGiftAt", seconds: ANTONIO_GIFT.every, periodic: true },
  { id: NEW_YEAR_CARDS.karakasa, bonus: "newYearUmbrella", until: "newYearUmbrellaAt", seconds: UMBRELLA.every },
  { id: NEW_YEAR_CARDS.shinobi, bonus: "newYearCloakChance", until: "newYearCloakAt", seconds: SHINOBI_CLOAK.cooldown },
  { id: NEW_YEAR_CARDS.incantation_samurai, bonus: "newYearCurse", until: "newYearCurseAt", seconds: SAMURAI_CURSE.every, periodic: true },
];

function statusText(text, revives, value) {
  if (revives && value === 0) return text("Sin resurrecciones", "Auto-revives used up",
    "自動復活已用完", "Sem ressurreições", "自動復活を使い切りました");
  if (revives && value === 1) return text("Resurrección disponible", "Auto-revive ready",
    "可自動復活", "Ressurreição disponível", "自動復活可能");
  if (revives) return text(`Resurrecciones restantes: ${value}`, `Auto-revives left: ${value}`,
    `剩餘自動復活 ${value} 次`, `Ressurreições restantes: ${value}`, `自動復活 残り${value}回`);
  return value ? text(`Faltan ${value} s`, `${value}s remaining`, `剩餘 ${value} 秒`, `Faltam ${value} s`, `残り${value}秒`)
    : text("Recarga completa", "Cooldown complete", "冷卻完成", "Recarga concluída", "再使用可能");
}

// The same button stays in place when the icons fold away. The rest of the
// buff bar remains interactive, and combat keeps its own timers running.
function setupToggle(root, text, tip) {
  const toggle = document.getElementById("card-cooldowns-toggle");
  const key = "ro-survivors:card-cooldowns-open";
  function setOpen(open) {
    root.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.title = open
      ? text("Ocultar recargas de cartas", "Hide card cooldowns", "收合卡片冷卻", "Ocultar recargas das cartas", "カードのクールタイムを隠す")
      : text("Mostrar recargas de cartas", "Show card cooldowns", "展開卡片冷卻", "Mostrar recargas das cartas", "カードのクールタイムを表示");
    toggle.setAttribute("aria-label", toggle.title);
    if (!open && tip.querySelector("[data-card-status]")) tip.classList.add("hidden");
  }
  let open = true;
  try { open = localStorage.getItem(key) !== "0"; } catch { /* Storage unavailable. */ }
  setOpen(open);
  toggle.hidden = true;
  toggle.onclick = event => {
    event.stopPropagation();
    setOpen(root.hidden);
    try { localStorage.setItem(key, root.hidden ? "0" : "1"); } catch { /* Current battle only. */ }
  };
  toggle.onpointerdown = toggle.onpointerup = toggle.ondblclick = event => event.stopPropagation();
  toggle.onkeydown = event => {
    if (event.key === " " || event.key === "Enter") event.stopPropagation();
  };
  return toggle;
}

export function createCardCooldownHud(game, root, { name, image, text, tip }) {
  root.replaceChildren();
  const toggle = setupToggle(root, text, tip);
  const slots = new Map();

  return function update() {
    for (const effect of effects) {
      const { id, bonus, until, seconds, periodic } = effect;
      const revives = id === OSIRIS_CARD;
      const active = !game.guildWar && (!game.pvp || effect.pvp) &&
        (revives ? game.stats.revives > 0 && game.loadout?.hasCard?.(id) : game.stats.ext[bonus]);
      let slot = slots.get(id);
      if (!active) {
        if (slot) {
          slot.el.remove();
          slots.delete(id);
          if (!slots.size) toggle.hidden = true;
          if (tip.querySelector(`[data-card-status="${id}"]`)) tip.classList.add("hidden");
        }
        continue;
      }
      if (!slot) {
        const el = document.createElement("div");
        el.dataset.cardCooldown = id;
        el.setAttribute("role", "img");
        el.innerHTML = `<img src="${image(id)}" alt=""><span></span>`;
        root.append(el);
        toggle.hidden = false;
        slot = { el, label: el.lastElementChild, name: name(id) };
        slots.set(id, slot);
      }

      // Use simulation time so pausing, fast-forward and resumed runs agree with combat.
      // Antonio starts his first interval on the first living tick.
      const left = revives ? Math.max(0, game.stats.revives - game.revivesUsed)
        : periodic && game[until] == null ? seconds
        : Math.min(seconds, Math.max(0, (game[until] ?? 0) - game.time));
      const value = Math.ceil(left);
      const shade = revives ? 0 : Math.ceil(100 * left / seconds);
      if (shade !== slot.shade) {
        slot.shade = shade;
        slot.el.style.setProperty("--remaining", shade + "%");
      }
      if (slot.value === value) continue;
      slot.value = value;
      slot.el.dataset.state = revives ? (value ? "ready" : "spent") : (value ? "cooling" : "ready");
      if (revives) slot.label.textContent = value > 1 ? `×${value}` : "";
      else slot.label.textContent = value ? `${value}s` : "";
      const status = statusText(text, revives, value);
      slot.el.dataset.status = status;
      slot.el.setAttribute("aria-label", `${slot.name} · ${status}`);
      const detail = tip.querySelector(`[data-card-status="${id}"]`);
      if (detail) detail.textContent = status;
    }
  };
}

export function cardCooldownTip(el, card, name) {
  const id = el.dataset.cardCooldown;
  const description = card.bonuses.map(bonus => `<li>${bonus.text(1)}</li>`).join("");
  return `<div class="st-head"><img class="card-art" src="${el.firstElementChild.src}" alt=""><div><b>${name}</b>
    <small data-card-status="${id}">${el.dataset.status}</small></div></div>
    <ul class="st-hist st-item">${description}</ul>`;
}
