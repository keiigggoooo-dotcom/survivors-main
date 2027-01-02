import { arenaPrizes, isPermanentCard as eligible, cardSortControls, bindCardSort, compareCards, cardGachaName } from "./standalone-card-catalog.js";

const CARDS_PER_DRAW = 5;
const KAFRA_PER_DRAW = 500000;
const formatPoints = value => value.toLocaleString("en-US");

const positive = n => Number.isSafeInteger(n) && n > 0;
const balance = stash => positive(stash.kafra) ? stash.kafra : 0;

export function cardGachaPool(definitions) {
  // One slot per card ID, regardless of the number or type of drop sources.
  return Object.keys(definitions).map(Number).filter(id => eligible(id, definitions));
}

export function looseCards(cards, definitions) {
  return Object.entries(cards ?? {})
    .filter(([key, count]) => String(Number(key)) === key && eligible(Number(key), definitions) && positive(count))
    .map(([key, count]) => [Number(key), count])
    .sort((a, b) => b[1] - a[1]);
}

// Called once on confirmation. Only loose cards are stored in stash.cards.
// Prepare both sides of the exchange before making a single save.
export function drawCard(selection, { definitions, pool, readStash, saveStash, isMvp, random = Math.random }) {
  const stash = readStash();
  if (!stash?.cards || !pool.length || !(selection instanceof Map)) return null;
  const cards = { ...stash.cards };
  let total = 0;
  for (const [id, count] of selection) {
    if (!eligible(id, definitions) || !positive(count) ||
        !positive(cards[id]) || count > cards[id]) return null;
    total += count;
    cards[id] -= count;
    if (cards[id] === 0) delete cards[id];
  }
  const kafra = balance(stash);
  if (total !== CARDS_PER_DRAW || kafra < KAFRA_PER_DRAW) return null;

  const MVP_RATE = 0.95;
  const mvpPool = typeof isMvp === "function" ? pool.filter(id => isMvp(id)) : [];
  const drawPool = mvpPool.length && random() < MVP_RATE ? mvpPool : pool;
  const reward = drawPool[Math.floor(random() * drawPool.length)];
  if (!eligible(reward, definitions)) return null;
  const count = (cards[reward] ?? 0) + 1;
  if (!positive(count)) return null;
  cards[reward] = count;
  return saveStash({ ...stash, cards, kafra: kafra - KAFRA_PER_DRAW }) ? reward : null;
}

export { cardGachaName };
export const cardGachaRules = tr => tr(
  "40 cartas y 500.000 puntos Kafra por 1 carta al azar. Todas las cartas tienen la misma probabilidad, incluso las MVP. Sin garantía.",
  "Spend 40 cards and 500,000 Kafra Points for 1 random card. Equal odds for all cards, including MVPs. No pity system.",
  "每次投入 40 張卡片和 50 萬卡普拉點數，隨機抽 1 張。含 MVP 卡，每張等機率，不設保底。",
  "Troque 40 cartas e 500.000 pontos Kafra por 1 carta aleatória. Todas têm a mesma chance, inclusive as MVP. Sem garantia.",
  "カード40枚と50万カプラポイントで1枚抽選。MVPを含む全カードが同確率。天井なし。"
);

let styles;
export function cardGachaService(tr, getOptions) {
  if (!styles) {
    styles = document.createElement("link");
    styles.rel = "stylesheet";
    styles.href = new URL("./standalone-card-gacha.css", import.meta.url).href;
    document.head.append(styles);
  }
  const id = "card-gacha", sheet = "npc_vending";
  const name = cardGachaName(tr);
  const action = tr("Usar la máquina de cartas", "Use Card Gacha", "使用卡片轉蛋機", "Usar máquina de cartas", "カードガチャを使う");
  function open() {
    const options = getOptions();
    showCardGacha({ ...options, tr, pool: cardGachaPool(options.definitions) });
  }
  // The south gate mounts services itself. Only the fountain plaza needs this label.
  function mount(lobby) {
    lobby.addNpc(id, sheet, name, action, -322, 550, 0, open);
    const npc = lobby.npcs.find(n => n.id === id);
    if (!npc) return;
    npc.label.classList.add("card-gacha-label");
    npc.label.setAttribute("role", "button");
    npc.label.setAttribute("aria-label", action);
    npc.label.tabIndex = 0;
    npc.label.onclick = () => lobby.moveTo(npc.x, npc.y);
    npc.label.onkeydown = event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      npc.label.click();
    };
  }
  return { id, sheet, name, action, open, mount };
}

// The exchange is already saved. Only the live dialog may reveal its result.
function revealCard(reward, options, showResult) {
  const { tr, showDialog, escape, machineImage, cardImage, cardName, isMvp, playSound } = options;
  playSound("ef_coin");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return showResult();

  const mvp = isMvp(reward);
  const skip = tr("Toca para omitir", "Tap to skip", "點擊跳過", "Toque para pular", "タップでスキップ");
  const sparks = Array.from({ length: 16 }, (_, i) =>
    `<i style="--angle:${i * 22.5}deg"></i>`).join("");
  showDialog(cardGachaName(tr), `<button type="button" class="card-gacha cg-stage${mvp ? " cg-mvp" : ""}" aria-label="${skip}">
    <span class="cg-sky"></span>
    <span class="cg-floor"></span>
    <span class="cg-machine"><img src="${escape(machineImage)}" alt=""></span>
    <span class="cg-capsule">
      <span class="cg-lid"></span><span class="cg-base"></span><span class="cg-lock">✦</span>
    </span>
    <span class="cg-flash"></span>
    <span class="cg-rays"></span>
    <span class="cg-sparks">${sparks}</span>
    <span class="cg-prize">
      <span class="cg-back">✧</span>
      <img src="${escape(cardImage(reward))}" alt="">
    </span>
    ${mvp ? '<span class="cg-emblem">MVP</span>' : ""}
    <span class="cg-caption">${escape(cardName(reward))}</span>
    <span class="cg-skip">${skip} »</span>
  </button>`, []);

  const stage = document.querySelector("#npc-text .cg-stage");
  const active = () => stage.isConnected && stage.closest("#npc-dialog:not(.hidden)");
  const finish = () => { if (active()) showResult(); };
  stage.onclick = finish;
  stage.onanimationstart = event => {
    if (!active()) return;
    if (event.animationName === "cg-lid") playSound("peco_egg_crash");
    if (event.animationName === "cg-caption" && mvp) playSound("ef_blessing");
  };
  stage.focus({ preventScroll: true });
  // No timer can reopen a dismissed panel. Missing CSS also falls through to the result.
  const timeline = stage.getAnimations?.().find(a => a.animationName === "cg-sequence");
  if (timeline) timeline.finished.then(finish, finish);
  else finish();
}

function showCardGacha(options, filters = { sort: "quantity", direction: -1, excludeMvp: false }) {
  const { tr, showDialog, cardName, cardImage, cardDetails, bindAlbumCardTips, cardScore, escape, definitions, pool, readStash, isMvp } = options;
  const title = cardGachaName(tr);
  const close = { label: tr("Cerrar", "Close", "關閉", "Fechar", "閉じる") };
  const selection = new Map();
  const count = () => [...selection.values()].reduce((a, b) => a + b, 0);
  let query = "";
  const detailsLabel = tr("Ver efectos", "View effects", "查看卡片效果", "Ver efeitos", "効果を見る");
  const info = (id, gs = cardScore(id)) => `<button type="button" class="cg-inspect" data-preview="${id}" aria-expanded="false" aria-description="${detailsLabel}">
    <img src="${escape(cardImage(id))}" alt=""><span class="cg-info">
      <b>${escape(cardName(id))}</b><small>T${definitions[id].tier} · GS ${gs}${isMvp(id) ? ' <strong>MVP</strong>' : ""}</small>
    </span></button>`;

  // Use the equipment screen's description, including set bonuses and stacking rules.
  function bindDetails(panel, cards) {
    const hideTip = bindAlbumCardTips(panel, "preview", id => cards[id]);
    if (hideTip) {
      panel.addEventListener("mouseleave", event => {
        if (event.target.matches("[data-preview]")) hideTip();
      }, true);
      panel.addEventListener("click", hideTip, true);
      panel.addEventListener("input", hideTip, true);
      // Escape hides the dialog and switching steps replaces its contents.
      // Neither guarantees a mouseleave from the last card.
      const dialog = panel.closest("#npc-dialog");
      const observer = new MutationObserver(() => {
        if (!panel.isConnected || dialog.classList.contains("hidden")) {
          hideTip();
          observer.disconnect();
        }
      });
      observer.observe(dialog, { attributes: true, attributeFilter: ["class"] });
      observer.observe(panel.parentElement, { childList: true });
    }

    function inspect(row, toggle = false) {
      const previous = panel.querySelector(".cg-details");
      const same = previous?.parentElement === row;
      if (same && !toggle) { row.scrollIntoView({ block: "nearest" }); return; }
      if (previous) {
        previous.parentElement.querySelector(".cg-inspect").setAttribute("aria-expanded", "false");
        previous.remove();
      }
      const button = row.querySelector(".cg-inspect");
      if (!same) {
        button.setAttribute("aria-expanded", "true");
        row.insertAdjacentHTML("beforeend", `<div class="cg-details">${cardDetails(Number(row.dataset.card))}</div>`);
      }
      row.scrollIntoView({ block: "nearest" });
    }
    panel.addEventListener("click", event => {
      const button = event.target.closest(".cg-inspect");
      if (button) inspect(button.closest(".cg-row"), true);
    });
    return inspect;
  }

  const fail = () => showDialog(title, tr(
    "No se pudo completar el sorteo. Revisa tus cartas y puntos Kafra.",
    "Draw failed. Check your cards and Kafra Points.",
    "抽卡失敗，請確認持有的卡片和卡普拉點數。",
    "Falha no sorteio. Confira suas cartas e pontos Kafra.",
    "抽選できませんでした。所持カードとカプラポイントを確認してください。"
  ), [close]);

  function choose() {
    const stash = readStash();
    if (!stash || !pool.length) return fail();
    const rows = looseCards(stash.cards, definitions);
    const owned = new Map(rows);
    const choices = rows.map(([id, quantity]) => ({ id, quantity, gs: cardScore(id), tier: definitions[id].tier }));
    for (const [id, n] of selection) if ((owned.get(id) ?? 0) < n) selection.delete(id);

    const search = tr("Buscar carta", "Search cards", "搜尋卡片", "Buscar carta", "カード検索");
    const fill = tr("Llenar", "Fill", "補滿", "Encher", "補充");
    const fillDraw = tr("Completar una tirada", "Fill one draw", "用這張卡補滿一抽", "Completar um sorteio", "1回分補充");
    const points = balance(stash);
    const short = points < KAFRA_PER_DRAW;
    const pointsLabel = tr("Puntos Kafra", "Kafra Points", "卡普拉點數", "Pontos Kafra", "カプラポイント");
    const feeLabel = tr("Coste", "Cost", "需支付", "Custo", "必要");
    const insufficient = tr("Faltan puntos", "Not enough points", "點數不足", "Faltam pontos", "ポイント不足");
    const needed = n => tr(`Faltan ${n}`, `Need ${n} more`, `還差 ${n} 張`, `Faltam ${n}`, `あと${n}枚`);
    const available = tr("Disponibles", "Available", "可投入", "Disponíveis", "投入可能");
    const exclude = tr("Excluir MVP", "Exclude MVPs", "排除王卡", "Excluir MVP", "MVPを除外");
    const note = tr(
      `${pool.length} cartas, incluidas las de eventos y jefes mundiales.`,
      `${pool.length} cards, including festival and world boss cards.`,
      `卡池共 ${pool.length} 種，包含節慶卡和世界王卡。`,
      `${pool.length} cartas, incluindo as de eventos e chefes mundiais.`,
      `イベント・ワールドボスのカードを含む全${pool.length}種。`
    );
    const prizeNote = arenaPrizes.some(id => stash.cards?.[id] > 0) ? tr(
      "No se puede usar la carta de Baphomet de premio.",
      "Baphomet prize cards cannot be spent.",
      "巴風特獎品卡無法投入。",
      "Cartas de Bafomé de prêmio não podem ser usadas.",
      "賞品のバフォメットカードは投入できません。"
    ) : "";
    showDialog(title, `<section class="card-gacha cg-pick">
      <div class="cg-payment">
        <div>${cardGachaRules(tr)}</div>
        <div class="cg-hint">${note} ${prizeNote}</div>
        <div class="cg-funds${short ? " short" : ""}">
          <span>${pointsLabel} <b>${formatPoints(points)}</b></span>
          <span>${feeLabel} <b class="cg-fee">${formatPoints(KAFRA_PER_DRAW)}</b></span>
        </div>
        <div class="cg-selection">
          <div class="cg-slots"></div>
          <div class="cg-progress" aria-live="polite"><b></b><span></span>
            <button class="ro-btn cg-clear">${tr("Limpiar","Clear","清空","Limpar","クリア")}</button>
          </div>
        </div>
      </div>
      <div class="cg-tools"><input type="search" aria-label="${search}" placeholder="${search}">
        <span>${available} <b class="cg-total"></b></span></div>
      <div class="cg-filters">
        ${cardSortControls(tr)}
        <label class="cg-exclude"><input type="checkbox">${exclude}</label>
      </div>
      <div class="cg-low" hidden></div>
      <div class="cg-list"><div class="cg-items"></div>
        <div class="cg-empty" hidden>${tr("Sin cartas","No matching cards","沒有符合的卡片","Nenhuma carta","該当するカードがありません")}</div>
      </div>
    </section>`, [close, { label: tr("Revisar", "Review", "確認投入", "Revisar", "確認する"), primary: true, run: () => review(stash.cards) }]);

    const panel = document.querySelector("#npc-text .cg-pick");
    const submit = document.querySelector("#npc-options .primary");
    const clear = panel.querySelector(".cg-clear");
    const progress = panel.querySelector(".cg-progress");
    const list = panel.querySelector(".cg-list");
    const input = panel.querySelector("input[type=search]");
    const excludeMvp = panel.querySelector(".cg-exclude input");
    const items = panel.querySelector(".cg-items");
    const inspect = bindDetails(panel, stash.cards);
    input.value = query;
    excludeMvp.checked = filters.excludeMvp;
    let elements;
    const update = () => {
      const used = count();
      clear.disabled = !used;
      submit.disabled = used !== CARDS_PER_DRAW || short;
      progress.querySelector("b").textContent = `${used} / ${CARDS_PER_DRAW}`;
      progress.querySelector("span").textContent = short ? insufficient : used < CARDS_PER_DRAW
        ? needed(CARDS_PER_DRAW - used)
        : tr("Listo", "Ready", "可抽 1 張", "Pronto", "抽選可能");
      progress.classList.toggle("ready", !submit.disabled);
      panel.querySelector(".cg-slots").innerHTML = [...selection].map(([id, n]) =>
        `<button type="button" data-preview="${id}"><img src="${escape(cardImage(id))}" alt="${escape(cardName(id))}"></button>`.repeat(n)
      ).join("") + "<i></i>".repeat(CARDS_PER_DRAW - used);
      for (const row of elements) {
        const id = Number(row.dataset.card), n = selection.get(id) ?? 0;
        row.classList.toggle("selected", n > 0);
        row.querySelector(".cg-qty").textContent = n;
        row.querySelector("[data-op=minus]").disabled = !n;
        row.querySelector("[data-op=plus]").disabled = row.querySelector("[data-op=max]").disabled =
          used === CARDS_PER_DRAW || n >= owned.get(id);
      }
    };
    const applySearch = () => {
      query = input.value;
      const term = query.trim().toLowerCase();
      for (const row of elements) row.hidden = !row.querySelector(".cg-info b").textContent.toLowerCase().includes(term);
      list.querySelector(".cg-empty").hidden = elements.some(row => !row.hidden);
      list.scrollTop = 0;
    };

    input.oninput = applySearch;

    function render() {
      // Filtering changes only the payment. The reward pool always stays intact.
      const visible = choices.filter(({id}) => !filters.excludeMvp || !isMvp(id));
      visible.sort((a, b) => compareCards(a, b, filters));
      const total = visible.reduce((sum, card) => sum + card.quantity, 0);
      panel.querySelector(".cg-total").textContent = total;
      const low = panel.querySelector(".cg-low"), missing = CARDS_PER_DRAW - total;
      low.hidden = missing <= 0;
      if (!low.hidden) low.textContent = needed(missing);
      items.innerHTML = visible.map(({ id, quantity, gs }) => `<div class="cg-row" data-card="${id}">
        ${info(id, gs)}<span class="cg-have">×${quantity}</span>
        <button class="ro-btn" data-op="minus">−</button><b class="cg-qty"></b>
        <button class="ro-btn" data-op="plus">+</button><button class="ro-btn" data-op="max" title="${fillDraw}">${fill}</button>
      </div>`).join("");
      elements = [...items.querySelectorAll(".cg-row")];
      for (const row of elements) {
        const name = cardName(Number(row.dataset.card));
        for (const btn of row.querySelectorAll("[data-op]")) btn.setAttribute("aria-label", `${name} ${btn.title || btn.textContent}`);
      }
      applySearch();
      update();
    }
    bindCardSort(panel, filters, render);
    excludeMvp.onchange = () => {
      filters.excludeMvp = excludeMvp.checked;
      if (filters.excludeMvp) {
        for (const id of selection.keys()) if (isMvp(id)) selection.delete(id);
      }
      render();
    };
    panel.querySelector(".cg-slots").onclick = event => {
      const slot = event.target.closest("[data-preview]");
      if (!slot) return;
      const row = items.querySelector(`[data-card="${slot.dataset.preview}"]`);
      if (row.hidden) { input.value = ""; applySearch(); }
      inspect(row);
    };
    list.onclick = event => {
      const button = event.target.closest("[data-op]");
      if (!button || button.disabled) return;
      const id = Number(button.closest(".cg-row").dataset.card);
      const n = selection.get(id) ?? 0;
      const op = button.dataset.op;
      const add = op === "max" ? CARDS_PER_DRAW - count() : 1;
      const next = op === "minus" ? n - 1 : Math.min(owned.get(id), n + add);
      if (next) selection.set(id, next);
      else selection.delete(id);
      update();
      if (op !== "minus") inspect(button.closest(".cg-row"));
    };
    clear.onclick = () => { selection.clear(); update(); };
    render();
  }

  function review(cards) {
    if (count() !== CARDS_PER_DRAW) return choose();
    const fee = formatPoints(KAFRA_PER_DRAW);
    const payment = new Map(selection);
    showDialog(title, `<section class="card-gacha cg-review">
      <b>${tr(
        `Se consumirán ${CARDS_PER_DRAW} cartas y ${fee} puntos Kafra por 1 carta al azar.`,
        `Spend ${CARDS_PER_DRAW} cards and ${fee} Kafra Points for 1 random card.`,
        `確認後將消耗 ${CARDS_PER_DRAW} 張卡片和 ${fee} 卡普拉點數，隨機抽 1 張。`,
        `Serão consumidas ${CARDS_PER_DRAW} cartas e ${fee} pontos Kafra por 1 carta aleatória.`,
        `カード${CARDS_PER_DRAW}枚と${fee}カプラポイントを消費して1枚抽選します。`
      )}</b>
      ${[...payment].map(([id, n]) => `<div class="cg-row" data-card="${id}">${info(id)}<b>×${n}</b></div>`).join("")}
    </section>`, [
      // Focus Back, keeping a repeated Enter or double tap off the spend action.
      { label: tr("Sortear", "Draw", "確認抽卡", "Sortear", "抽選する"), primary: true },
      { label: tr("Volver", "Back", "返回選卡", "Voltar", "戻る"), run: choose },
    ]);
    bindDetails(document.querySelector("#npc-text .cg-review"), cards);
    const confirm = document.querySelector("#npc-options .primary");
    // Keep this action on the live dialog. A stale button must neither spend
    // cards nor dismiss a newer result if invoked twice.
    confirm.onclick = () => {
      if (confirm.disabled || !confirm.closest("#npc-dialog:not(.hidden)")?.isConnected) return;
      confirm.disabled = true;
      const reward = drawCard(payment, options);
      if (!reward) return fail();
      revealCard(reward, options, () => {
        showDialog(title, `<section class="card-gacha cg-result${isMvp(reward) ? " cg-mvp" : ""}" data-reward="${reward}">
          <div>${tr("¡Carta obtenida!", "Card received!", "獲得卡片！", "Carta recebida!", "カード獲得！")}
          ${isMvp(reward) ? "<strong>MVP</strong>" : ""}</div>${cardDetails(reward)}</section>`,
          [close, { label: tr("Elegir cartas", "Choose again", "繼續選卡", "Escolher cartas", "もう一度選ぶ"), primary: true, run: () => showCardGacha(options, filters) }]);
      });
    };
  }
  choose();
}
