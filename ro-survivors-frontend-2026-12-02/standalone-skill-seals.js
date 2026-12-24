export function toggleSkillSeal({ selected, available, capacity }, id) {
  if (selected.includes(id)) return selected.filter(skill => skill !== id);
  if (selected.length >= capacity || !available.includes(id)) return null;
  return [...selected, id];
}

export function openSkillSeals(root, { tr, escape, costs, help, skill, read, unlock, save }) {
  const points = n => tr(`${n} pts`, `${n} pts`, `${n} 點`, `${n} pts`, `${n} pt`);
  const remove = tr("Quitar sello", "Unseal", "解除封印", "Remover selo", "封印解除");
  const empty = tr("Libre", "Empty", "空欄", "Livre", "空き");
  const sealed = tr("Selladas", "Sealed", "已封印", "Seladas", "封印中");
  const talentStart = tr("Por talento", "Talent start", "天賦自帶", "Por talento", "才能で習得");
  const icon = info => `<img src="${escape(info.icon)}" alt="">`;
  const failed = tr("No se pudo guardar.", "Could not save.", "無法儲存變更。", "Falha ao salvar.", "保存できませんでした。");

  function render(message = "") {
    const state = read();
    const { name, selected, available, capacity, balance } = state;
    const price = costs[capacity];
    const full = selected.length >= capacity;
    const slots = costs.map((cost, index) => {
      const id = selected[index];
      if (id) {
        const info = skill(id), label = escape(info.name);
        const inactive = !available.includes(id);
        const note = inactive ? tr("Fuera del mazo", "Outside pool", "目前不在卡池", "Fora do baralho", "現在は対象外") : "";
        return `<button class="seal-slot filled" data-release="${id}" aria-label="${remove} · ${label}" title="${remove} · ${label}">
          ${icon(info)}<span>${label}${note ? `<small>${note}</small>` : ""}</span><b aria-hidden="true">×</b></button>`;
      }
      return index < capacity
        ? `<span class="seal-slot empty">${empty}</span>`
        : `<span class="seal-slot locked"><i aria-hidden="true"></i>${points(cost)}</span>`;
    });
    const tiles = available.map(id => {
      const on = selected.includes(id), info = skill(id);
      return `<button class="tk-tile${on ? " on" : ""}" data-seal="${id}" aria-pressed="${on}"
          title="${escape(info.description)}"${!on && full ? " disabled" : ""}>
        <span class="tk-tile-ico">${icon(info)}</span>
        <b>${escape(info.name)}${info.talentStart ? `<small>${talentStart}</small>` : ""}</b>
        ${on ? '<i aria-hidden="true">✓</i>' : ""}
      </button>`;
    });
    const buy = tr("Desbloquear", "Unlock slot", "解鎖封印欄", "Desbloquear", "枠を解放");
    const short = tr("Faltan", "Need", "還差", "Faltam", "あと");
    const scroll = root.querySelector(".seal-grid")?.scrollTop ?? 0;
    root.innerHTML = `
      <div class="seal-head">
        <b>${escape(name)} · ${sealed} ${selected.length}/${costs.length}</b>
        ${price ? `<button class="ro-btn small primary" data-unlock-seal${balance < price ? " disabled" : ""}>
          ${balance < price ? `${short} ${points(price - balance)}` : `${buy} · ${points(price)}`}</button>` : ""}
      </div>
      <div class="seal-slots">${slots.join("")}</div>
      <div class="seal-note" role="status">${message || help}</div>
      <div class="seal-grid chr-scroll">${tiles.join("")}</div>`;
    root.querySelector(".seal-grid").scrollTop = scroll;

    root.querySelector("[data-unlock-seal]")?.addEventListener("click", event => {
      event.currentTarget.disabled = true;
      const note = root.querySelector(".seal-note"), cost = points(price);
      const question = tr(`¿Desbloquear un espacio permanente por ${cost}?`, `Permanently unlock a slot for ${cost}?`,
        `花費 ${cost}，永久解鎖第 ${capacity + 1} 格？`, `Desbloquear um espaço permanente por ${cost}?`, `${cost}で枠を永久に解放しますか？`);
      note.innerHTML = `<div class="seal-confirm"><b>${question}</b>
        <button class="ro-btn small" data-cancel>${tr("Cancelar", "Cancel", "取消", "Cancelar", "キャンセル")}</button>
        <button class="ro-btn small primary" data-confirm>${tr("Confirmar", "Confirm", "確認解鎖", "Confirmar", "解放する")}</button></div>`;
      note.querySelector("[data-cancel]").onclick = () => render();
      note.querySelector("[data-confirm]").onclick = () => render(unlock(capacity) ? "" : failed);
    });
    for (const button of root.querySelectorAll("[data-seal], [data-release]")) {
      button.onclick = () => {
        const id = button.dataset.seal ?? button.dataset.release;
        const next = toggleSkillSeal(state, id);
        render(next && save(next) ? "" : failed);
        root.querySelector(`[data-seal="${id}"]`)?.focus({ preventScroll: true });
      };
    }
  }

  root.replaceChildren();
  render();
}
