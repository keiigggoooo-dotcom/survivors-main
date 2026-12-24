import { cardGachaName, socketCounts, isPermanentCard, cardSortControls, bindCardSort, compareCards } from "./standalone-card-catalog.js";

export function albumCards(definitions, stash, sockets, score) {
  const cards = [];
  for (const { id, tier, compound } of Object.values(definitions)) {
    const permanent = isPermanentCard(id, definitions);
    const count = stash.cards[id], inserted = sockets.get(id) ?? 0;
    const loose = Number.isSafeInteger(count) && count > 0 ? count : 0;
    // Sort by the number on the tile. Socketed copies have their own row
    // only when there are no spare copies of that card.
    const quantity = loose || inserted;
    if (!permanent && !quantity) continue;
    const group = loose ? "available" : inserted ? "inserted" : "missing";
    cards.push({ id, tier, slot: compound, gs: score(id), loose, inserted, quantity, permanent, group });
  }
  return cards;
}

export function albumProgress(cards) {
  const permanent = cards.filter(card => card.permanent);
  const total = permanent.length, found = permanent.filter(card => card.quantity > 0).length;
  return { found, total, percent: total ? Math.round(1000 * found / total) / 10 : 0 };
}

export function createCardAlbum(root, options) {
  const { tr, translate, escape, definitions, slots, filters, cardName, cardImage, cardSource, cardInfo, read } = options;
  const header = root.querySelector("#cp-card-summary");
  const tools = root.querySelector("#cp-card-tools");
  const parts = root.querySelector("#cp-card-filters");
  const grid = root.querySelector("#cp-cards");
  const detail = root.querySelector("#cp-card-detail");
  const title = tr("Álbum de cartas", "Card album", "收藏卡冊", "Álbum de cartas", "カードアルバム");
  const ownedLabel = tr("En posesión", "Owned", "已擁有", "Em posse", "所持中");
  const groups = {
    available: tr("Disponibles", "Available", "可用卡片", "Disponíveis", "使用可能"),
    inserted: tr("En equipo", "Socketed", "已鑲嵌", "Equipadas", "装着中"),
    missing: tr("No disponible", "Not owned", "未擁有", "Não possui", "未所持"),
  };
  const onlyOwned = tr("Solo en posesión", "Owned only", "只看擁有", "Só minhas", "所持のみ");
  const search = tr("Buscar carta", "Search cards", "搜尋卡片", "Buscar carta", "カード検索");
  const source = tr("Dónde conseguir", "Where to find", "取得方式", "Onde obter", "入手方法");
  const prize = tr("Premio · no cuenta", "Prize · not counted", "獎品卡 · 不列入進度", "Prêmio · fora da coleção", "賞品・集計対象外");
  const close = translate("Cerrar");
  let cards = [], selected = null;
  tools.innerHTML = `${cardSortControls(tr)}
    <input type="search" aria-label="${search}" placeholder="${search}">
    <label class="cg-exclude"><input type="checkbox">${onlyOwned}</label>`;
  const query = tools.querySelector("[type=search]"), owned = tools.querySelector("[type=checkbox]");
  bindCardSort(tools, filters, showCards);
  owned.onchange = query.oninput = showCards;
  parts.onclick = event => {
    const button = event.target.closest("[data-f]");
    if (!button) return;
    filters.slot = button.dataset.f;
    showCards();
  };

  function inspect(card, opened) {
    grid.querySelector(".sel")?.classList.remove("sel");
    detail.classList.toggle("album-open", opened);
    if (!card) {
      selected = null;
      detail.innerHTML = "";
      detail.hidden = true;
      return;
    }
    detail.hidden = false;
    selected = card.id;
    grid.querySelector(`[data-card="${selected}"]`).classList.add("sel");
    const missing = card.group === "missing";
    const sources = card.permanent ? cardSource(card.id) : [];
    if (card.permanent && !sources.length) sources.push(cardGachaName(tr));
    const status = !card.permanent ? prize : missing ? groups.missing : ownedLabel;
    detail.dataset.group = card.group;
    detail.innerHTML = `<div class="album-status"><b>${status}</b>
      <button type="button" aria-label="${close}">×</button></div>
      <div class="eq-item"><img class="card-art" src="${escape(cardImage(card.id))}" alt="">
        <div class="eq-info"><div class="eq-name"><b>${escape(cardName(card.id))}</b></div>
          ${cardInfo(card)}
        </div>
      </div>
      ${sources.length ? `<div class="album-source"><b>${source}</b>${sources.map(line => `<div>${escape(line)}</div>`).join("")}</div>` : ""}`;
    detail.querySelector("button").onclick = () => detail.classList.remove("album-open");
    detail.scrollTop = 0;
  }

  grid.onclick = event => {
    const cell = event.target.closest("[data-card]");
    if (!cell) return;
    inspect(cards.find(card => card.id === Number(cell.dataset.card)), true);
    if (matchMedia("(max-width: 700px)").matches) {
      grid.style.setProperty("--album-detail-height", detail.offsetHeight + "px");
      cell.scrollIntoView({ block: "nearest" });
    }
  };

  function tile(card) {
    const { id, group, quantity } = card;
    const badge = quantity ? `<span class="qty">${group === "inserted" ? "×" : ""}${quantity}</span>` : "";
    const label = `${cardName(id)} · ${groups[group]} ${quantity || ""}`;
    return `<button type="button" class="item-cell card-cell" data-card="${id}" data-group="${group}"
      aria-label="${escape(label)}" aria-controls="cp-card-detail">
      <img src="${escape(cardImage(id))}" alt="" loading="lazy">${badge}</button>`;
  }

  function showCards() {
    const term = query.value.trim().toLowerCase();
    for (const button of parts.children) {
      const active = button.dataset.f === filters.slot;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    const visible = cards.filter(card =>
      (filters.slot === "all" || filters.slot === card.slot) &&
      (!owned.checked || card.quantity > 0) &&
      (!term || cardName(card.id).toLowerCase().includes(term)));
    visible.sort((a, b) => compareCards(a, b, filters));
    let first;
    grid.innerHTML = Object.entries(groups).map(([key, label]) => {
      const rows = visible.filter(card => card.group === key);
      if (!rows.length) return "";
      first ??= rows[0];
      return `<div class="album-section">${label}<span>${rows.length}</span></div>${rows.map(tile).join("")}`;
    }).join("") || `<div class="empty-note">${tr("Sin cartas", "No matching cards", "沒有符合的卡片", "Nenhuma carta", "該当するカードがありません")}</div>`;
    inspect(visible.find(card => card.id === selected) ?? first, false);
  }

  return () => {
    const { stash, stored, score } = read();
    const sockets = socketCounts(stash.inventory, ...stored);
    cards = albumCards(definitions, stash, sockets, score);
    const { found, total, percent } = albumProgress(cards);
    header.innerHTML = `<div class="album-title">
      <b>${title}</b><span>${ownedLabel} ${found} / ${total}</span><strong>${percent}%</strong>
      </div><progress aria-label="${title}" max="${total}" value="${found}"></progress>`;
    parts.innerHTML = slots.map(({ id, name, slot }) => {
      const { found, total } = albumProgress(slot ? cards.filter(card => card.slot === slot) : cards);
      return `<button type="button" class="inv-chip" data-f="${id}">${translate(name)} <small>${found}/${total}</small></button>`;
    }).join("");
    showCards();
  };
}
