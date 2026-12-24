// The arena prize and its expired form reuse Baphomet art, but neither
// replaces the regular, collectible Baphomet card (4147).
export const arenaPrizes = [94147, 94148];
export const isPermanentCard = (id, definitions) =>
  Number.isSafeInteger(id) && id > 0 && definitions[id]?.id === id && !arenaPrizes.includes(id);

export function socketCounts(...lists) {
  const counts = new Map();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!Array.isArray(item?.cards)) continue;
      for (const id of item.cards) {
        if (Number.isSafeInteger(id) && id > 0) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
  }
  return counts;
}

export const cardGachaName = tr => tr("Máquina de cartas", "Card Gacha", "卡片轉蛋機", "Máquina de cartas", "カードガチャ");

export function cardSortControls(tr) {
  const label = tr("Ordenar", "Sort by", "排序", "Ordenar", "並び順");
  const keys = [
    ["quantity", tr("Cant.", "Qty", "數量", "Qtd.", "枚数")],
    ["gs", "GS"],
    ["tier", tr("Nivel T", "Tier", "T 等級", "Nível T", "ティア")],
  ];
  return `<div role="group" aria-label="${label}" class="cg-sort">
    ${keys.map(([key, text]) => `<button type="button" data-sort="${key}">${text}<span></span></button>`).join("")}
  </div>`;
}

export function bindCardSort(panel, filters, render) {
  const buttons = panel.querySelectorAll("[data-sort]");
  function update() {
    for (const button of buttons) {
      const active = filters.sort === button.dataset.sort;
      button.setAttribute("aria-pressed", String(active));
      button.querySelector("span").textContent = active ? (filters.direction > 0 ? " ↑" : " ↓") : "";
    }
  }
  for (const button of buttons) button.onclick = () => {
    const key = button.dataset.sort;
    filters.direction = key === filters.sort ? -filters.direction : (key === "quantity" ? -1 : 1);
    filters.sort = key;
    update();
    render();
  };
  update();
}

export function compareCards(a, b, { sort, direction }) {
  return direction * (a[sort] - b[sort]) || b.quantity - a.quantity || a.id - b.id;
}
