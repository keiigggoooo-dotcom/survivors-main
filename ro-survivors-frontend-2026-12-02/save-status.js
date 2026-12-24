import {savePrefix} from "./save-slots.js";

// Local durability and cloud acknowledgement are separate. This notice never
// initiates a write. In particular, a periodic lease renewal isn't a new save.
const messages = {
  saving: ["Guardando…", "Saving…", "儲存中…", "Salvando…", "保存中…"],
  saved: ["Guardado local", "Saved on device", "本機已保存", "Salvo no dispositivo", "端末に保存済み"],
  synced: ["Nube sincronizada", "Cloud synced", "雲端已同步", "Nuvem sincronizada", "クラウド同期済み"],
  slow: ["Guardando, no recargues", "Still saving. Don’t reload.", "仍在儲存，請勿重整", "Salvando, não recarregue", "保存中です。再読み込みしないでください"],
  failed: ["Error al guardar", "Local save failed", "本機儲存失敗", "Erro ao salvar", "端末への保存に失敗"],
};

export function installSaveStatus(storage, translate) {
  const badge = document.createElement("div");
  badge.id = "save-indicator";
  badge.hidden = true;
  badge.setAttribute("role", "status");
  badge.setAttribute("aria-atomic", "true");
  document.body.append(badge);
  let timer, slot, awaitingCloud = false, lastShown = -Infinity;

  function reset() {
    clearTimeout(timer);
    awaitingCloud = false;
    badge.hidden = true;
  }

  function show(state) {
    badge.dataset.state = state;
    badge.textContent = translate(...messages[state]);
    badge.hidden = false;
    if (state === "saved" || state === "synced") {
      lastShown = performance.now();
      timer = setTimeout(() => { badge.hidden = true; }, 2000);
    }
  }
  function changed() {
    clearTimeout(timer);
    awaitingCloud = false;
    const state = storage.state;
    if (state === "saving") {
      // Avoid a spinner flash on a fast transaction, but never leave an
      // earlier success visible after a newer change.
      slot = savePrefix();
      badge.hidden = true;
      timer = setTimeout(() => show("saving"), 160);
    } else if (state === "saved") {
      if (slot !== savePrefix()) return reset();
      // Keep frequent battle snapshots from covering the HUD continuously.
      const fighting = document.querySelector("#hud:not(.hidden)");
      if (fighting && badge.hidden && performance.now() - lastShown < 8000) return;
      awaitingCloud = true;
      show(state);
    } else if (state === "failed" || state === "slow") {
      show(state);
    } else badge.hidden = true;
  }
  storage.addEventListener?.("change", changed);
  storage.addEventListener?.("externalchange", event => {
    if (event.detail === slot && !storage.unsaved) reset();
  });
  window.addEventListener("ro-lang", () => {
    if (!badge.hidden) badge.textContent = translate(...messages[badge.dataset.state]);
  });
  if (storage.unsaved) changed();

  return synced => {
    if (slot !== savePrefix() && !storage.unsaved) return reset();
    if (synced && awaitingCloud && !storage.unsaved) {
      clearTimeout(timer);
      awaitingCloud = false;
      show("synced");
    }
  };
}
