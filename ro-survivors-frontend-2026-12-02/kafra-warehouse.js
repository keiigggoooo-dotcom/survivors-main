import {BAG, STORAGE_KEYS, readGear, writeLists, BAG_LIMIT, WAREHOUSE_LIMIT, LOW_SPACE, RESERVE_BATCH, bagCount, wornGear} from "./kafra-storage.js";

import {transferGear} from "./bag-changes.js";

// Select positions, not UIDs. Some legacy backups contain duplicate UIDs.
// Check the original strings before moving anything from an open panel.
export function openStorage(storage, keyFor, worn) {
  const keys = [BAG, ...STORAGE_KEYS].map(keyFor);
  const before = keys.map(key => storage.getItem(key));
  const stash = JSON.parse(before[0] ?? '{"inventory":[]}');
  const lists = [stash.inventory ?? [], ...keys.slice(1).map(key => readGear(storage, key))];
  function available(tab) {
    return tab === 0 ? WAREHOUSE_LIMIT - lists[1].length : BAG_LIMIT - bagCount(lists[0], worn);
  }
  const stale = () => keys.some((key, i) => key !== keyFor([BAG,...STORAGE_KEYS][i]) || before[i] !== storage.getItem(key));
  function move(tab, selected) {
    if (!selected.size || selected.size > available(tab) || stale() ||
        (tab === 2 && selected.size > RESERVE_BATCH)) return false;
    const target = tab === 0 ? 1 : 0;
    const moved = lists[tab].filter((_, i) => selected.has(i));
    if (moved.length !== selected.size || moved.some(item => worn.has(item.uid))) return false;
    const next = lists.slice();
    next[tab] = lists[tab].filter((_, i) => !selected.has(i));
    next[target] = lists[target].concat(moved);
    transferGear(lists[0], next[0], moved, tab === 0 ? "deposit" : "withdraw");
    const other = tab || target;
    writeLists(storage, [[keys[0], {...stash, inventory: next[0]}], [keys[other], next[other]]]);
    return true;
  }
  function sell(selected, price) {
    if (!selected.size || selected.size > RESERVE_BATCH || stale()) return false;
    const cards = {...stash.cards};
    let gain = 0;
    for (const i of selected) {
      const item = Number.isInteger(i) && lists[2][i];
      if (!item || item.safe || item.owner || worn.has(item.uid)) return false;
      const value = price(item);
      if (!Number.isSafeInteger(value) || value <= 0) return false;
      gain += value;
      for (const id of item.cards ?? []) if (id) cards[id] = (cards[id] ?? 0) + 1;
    }
    const kafra = (stash.kafra ?? 0) + gain;
    if (!Number.isSafeInteger(kafra)) return false;
    writeLists(storage, [[keys[0], {...stash, cards, kafra}], [keys[2], lists[2].filter((_,i) => !selected.has(i))]]);
    return gain;
  }
  return {lists, available, move, sell};
}

const pageSize = 24;

export function showKafra({storage, keyFor, characters, current, changed, price, defs, nameOf, iconOf, colorOf, cardName, types, qualities, tr}) {
  const dialog = document.getElementById("kafra-warehouse");
  if (dialog.open) return;
  const labels = [
    tr("Mochila","Bag","背包","Mochila","バッグ"),
    tr("Almacén","Warehouse","倉庫","Armazém","倉庫"),
    tr("Pendientes","Unclaimed","待領","Pendentes","未受取"),
  ];
  const sellLabel = tr("Vender","Sell","賣出","Vender","売却");
  const points = tr("Puntos Kafra","Kafra Points","卡普拉點數","Pontos Kafra","カプラポイント");
  const pendingHint = tr("Solo equipo antiguo. Retira o vende hasta 128.","Legacy gear only. Withdraw or sell up to 128 at once.","只保留舊存檔裝備。每次可取出或賣出 128 件，已保護或綁定的裝備不能賣。","Apenas itens antigos. Retire ou venda até 128.","旧データの装備専用。一度に128点まで引き出し・売却できます。");
  const deposit = tr("Depositar","Deposit","存入","Depositar","預ける");
  const withdraw = tr("Retirar","Withdraw","取出","Retirar","引き出す");
  const protectedLabel = tr("Protegido","Protected","已保護","Protegido","保護中");
  const full = tr("Sin espacio","No free slots","已滿，請先整理","Sem espaço","空きがありません");
  const bagFull = tr("Libera espacio en la mochila.","Make room in your bag first.","背包已滿，請先存入或賣出裝備。","Libere espaço na mochila.","バッグに空きを作ってください。");
  const stale = tr("Vuelve a abrir el almacén.","Reopen the warehouse.","資料已變更，請重新開啟倉庫。","Reabra o armazém.","倉庫を開き直してください。");
  const node = (tag, cls, text) => {
    const x = document.createElement(tag);
    x.className = cls;
    if (text !== undefined) x.textContent = text;
    return x;
  };
  const button = (text, action, cls = "ro-btn") => {
    const b = node("button", cls, text);
    b.type = "button";
    b.onclick = action;
    return b;
  };
  const selector = (label, list) => {
    const el = node("select", "kw-select");
    el.setAttribute("aria-label", label);
    el.append(new Option(label,""), ...list.map(({name}, i) => new Option(name,String(i))));
    el.onchange = reset;
    return el;
  };
  const title = node("div", "ro-title", tr("Almacén Kafra","Kafra Warehouse","卡普拉倉庫","Armazém Kafra","カプラ倉庫"));
  title.id = "kw-title";
  const body = node("div","kw-body");
  const tabs = node("div","kw-tabs");
  const tools = node("div", "kw-tools");
  const search = node("input","kw-search");
  search.placeholder = tr("Buscar equipo","Find equipment","搜尋裝備","Buscar equipamento","装備を検索");
  search.type = "search";
  search.setAttribute("aria-label",search.placeholder);
  search.oninput = reset;
  const category = selector(tr("Tipo","Type","全部部位","Tipo","全種類"), types);
  const quality = selector(tr("Calidad","Quality","全部品質","Qualidade","全品質"), qualities);
  tools.append(search,category,quality);
  const grid = node("div","kw-grid");
  const pager = node("div","kw-pager");
  const pageLabel = node("span","kw-count");
  const prev = button("◀", () => { page--; draw(); });
  const next = button("▶", () => { page++; draw(); });
  const selectAll = button(tr("Seleccionar","Select matches","全選符合條件","Selecionar","一括選択"), () => {
    selected.clear();
    for (const i of visible) {
      if (selected.size >= selectionLimit()) break;
      if (tab===2 ? sellable(i) : tab || !store.lists[0][i].safe) selected.add(i);
    }
    draw();
  });
  const clear = button(tr("Limpiar","Clear","清除","Limpar","解除"), () => { selected.clear(); draw(); });
  pager.append(selectAll,clear,prev,pageLabel,next);
  const note = node("div","kw-note");
  note.setAttribute("role","status");
  const footer = node("div","btn-row pad");
  const close = button(tr("Cerrar","Close","關閉","Fechar","閉じる"), () => dialog.close());
  const transfer = button("",()=>move(),"ro-btn primary");
  transfer.id = "kw-move";
  const summary = node("span","kw-summary");
  const sell = button("", confirmSale);
  sell.id="kw-sell";
  const confirm = node("div","kw-confirm");
  confirm.hidden=true;
  footer.append(summary, sell, transfer, close);
  body.append(tabs, tools, grid, pager, note, confirm);
  dialog.replaceChildren(title, body, footer);

  let store, worn, visible, page = 0, tab = 0;
  const selected = new Set();
  const info = new WeakMap();
  function detail(item) {
    if (!info.has(item)) {
      const def = defs[item.itemId], q = qualities[item.quality ?? 0];
      const cards = (item.cards ?? []).filter(Boolean).map(id => cardName(id));
      const description = [q?.name, item.tier && "T" + item.tier, ...cards, ...(item.jewels ?? [])].filter(Boolean).join(" · ");
      info.set(item, {name:def ? nameOf(item) : "#" + item.itemId, slot:def?.slot,
        icon:def ? iconOf(item.itemId) : "", color:q && item.quality ? colorOf(item.quality) : "", description});
    }
    return info.get(item);
  }
  function refresh() {
    worn = wornGear(characters());
    store = openStorage(storage, keyFor, worn);
  }
  function reset() {
    page = 0;
    selected.clear();
    draw();
  }
  function switchTab(i) {
    tab = i;
    search.value = category.value = quality.value = "";
    reset();
  }
  function sellable(i) {
    const item = store.lists[2][i];
    return item && !item.safe && !item.owner && price(item)>0;
  }
  function selectionLimit() { return tab===2 ? RESERVE_BATCH : store.available(tab); }
  function draw(message = "") {
    confirm.hidden=true;
    const counts = [bagCount(store.lists[0],worn),store.lists[1].length,store.lists[2].length];
    const space = store.available(tab);
    tabs.replaceChildren();
    for (let i = 0; i < labels.length; i++) {
      if (i === 2 && !counts[i] && tab !== i) continue;
      const label = labels[i] + " " + counts[i] + (i === 0 ? "/" + BAG_LIMIT : i === 1 ? "/" + WAREHOUSE_LIMIT : "");
      const b = button(label, () => switchTab(i), "inv-chip" + (i === tab ? " active" : ""));
      b.dataset.list = i;
      b.setAttribute("aria-pressed", i === tab);
      tabs.append(b);
    }
    const items = store.lists[tab];
    const query = search.value.trim().toLowerCase();
    const slots = types[category.value]?.slots;
    visible = [];
    for (let i = items.length-1; i >= 0; i--) {
      const item = items[i];
      if (worn.has(item.uid) || (quality.value && Number(quality.value) !== (item.quality ?? 0))) continue;
      if (slots && !slots.includes(detail(item).slot)) continue;
      if (query && !detail(item).name.toLowerCase().includes(query) && !String(item.itemId).includes(query)) continue;
      visible.push(i);
    }
    const pages = Math.max(1,Math.ceil(visible.length / pageSize));
    page = Math.min(page,pages-1);
    prev.disabled = page <= 0;
    next.disabled = page + 1 >= pages;
    pageLabel.textContent = (page + 1) + " / " + pages;
    grid.replaceChildren();
    if (!visible.length) grid.append(node("div","kw-empty",tr("Sin equipo","No equipment","沒有符合的裝備","Sem equipamento","装備がありません")));
    for (const i of visible.slice(page*pageSize,(page+1)*pageSize)) {
      const item = items[i];
      const {name,icon,color,description} = detail(item);
      const cell = button("", () => {
        if (selected.has(i)) selected.delete(i);
        else if (selected.size < selectionLimit()) selected.add(i);
        else { note.textContent = tab===2 ? pendingHint : labels[tab ? 0 : 1] + " · " + full; return; }
        cell.setAttribute("aria-pressed",selected.has(i));
        totals();
      }, "kw-item");
      cell.setAttribute("aria-pressed",selected.has(i));
      cell.dataset.index = i;
      cell.title = [name,description].join("\n");
      const img = node("img","kw-image");
      if (icon) img.src = icon;
      img.alt = "";
      const copy = node("span","kw-item-text");
      const headline = node("b","",name);
      headline.style.color = color;
      copy.append(headline,node("small","",[item.safe && protectedLabel,description].filter(Boolean).join(" · ")));
      cell.append(img,copy);
      grid.append(cell);
    }
    grid.scrollTop = 0;
    selectAll.disabled = selectionLimit() < 1 || !visible.some(i => tab===2 ? sellable(i) : tab || !items[i].safe);
    sell.hidden = tab!==2;
    function totals() {
      confirm.hidden=true;
      clear.disabled = !selected.size;
      sell.disabled = tab!==2 || !selected.size || ![...selected].every(sellable);
      sell.textContent = sellLabel + " (" + selected.size + ")";
      transfer.disabled = !selected.size || selected.size > space;
      transfer.textContent = (tab ? withdraw : deposit) + " (" + selected.size + ")";
      summary.textContent = (tab ? labels[0] : labels[1]) + " " +
        tr("Libres","Free","剩餘","Livres","空き") + " " + Math.max(0,space);
    }
    totals();
    const free = BAG_LIMIT+WAREHOUSE_LIMIT-counts[0]-counts[1];
    const warning = free<=LOW_SPACE ? tr("Al llenarse, se vende todo el equipo nuevo, incluso raro.","When full, all new drops including rare gear are sold.","兩邊全滿後，新掉落的裝備（包含稀有裝備）都會自動賣出。","Ao lotar, até equipamentos raros serão vendidos.","満杯時はレアを含め新しい装備は自動売却されます。") : "";
    note.textContent = message || (tab===2 ? pendingHint : warning || (space <= 0 ? (tab ? bagFull : labels[1] + " · " + full) :
      tab === 0 ? tr("No se muestra el equipo puesto. La selección omite piezas protegidas.","Equipped pieces stay worn. Select matches skips protected gear.","穿戴中不占格，全選會略過已保護的裝備。","A seleção ignora equipamentos protegidos.","装着中は対象外。一括選択は保護中の装備を除きます。") :
      tr("Más recientes primero","Most recent deposits first","最近入庫的裝備排在最前面。","Mais recentes primeiro","新しい順に表示します。")));
  }
  function confirmSale() {
    if (sell.disabled || tab!==2) return;
    const items=[...selected].map(i=>store.lists[2][i]);
    const total=items.reduce((sum,item)=>sum+price(item),0);
    const high=items.filter(item=>item.quality>=3).length;
    const gems=items.filter(item=>item.jewels?.some(Boolean)).length;
    const warning=tr("Cartas devueltas. Se pierden las gemas.","Cards return to your album. Socketed jewels will be lost.","插卡會退回卡冊，鑲嵌的寶石會消失。","Cartas voltam. Joias serão perdidas.","カードは戻り、宝石は失われます。");
    const details=[
      sellLabel+" × "+items.length+" · +"+total.toLocaleString()+" "+points,
      high && tr("Épico o superior","Epic or higher","史詩以上","Épico ou superior","エピック以上")+" × "+high,
      gems && tr("Con gemas","With jewels","已鑲寶石","Com joias","宝石付き")+" × "+gems,
      warning,
    ].filter(Boolean).join("　");
    const cancel=button(tr("Cancelar","Cancel","取消","Cancelar","キャンセル"),()=>{confirm.hidden=true; sell.focus();});
    const accept=button(tr("Confirmar venta","Confirm sale","確認賣出","Confirmar venda","売却する"),()=>move(true),"ro-btn primary");
    accept.id="kw-confirm-sale";
    confirm.replaceChildren(node("div","",details),cancel,accept);
    confirm.hidden=false;
    cancel.focus();
  }
  async function move(sale = false) {
    const count = selected.size;
    const latest = wornGear(characters());
    if (!current() || latest.size !== worn.size || [...latest].some(id => !worn.has(id))) {
      note.textContent = stale;
      return;
    }
    try {
      const result = sale ? tab===2 && !confirm.hidden && store.sell(selected,price) : store.move(tab,selected);
      if (!result) { note.textContent = stale; return; }
      changed();
      transfer.focus();
      selected.clear();
      refresh();
      draw(sale ? sellLabel+" × "+count+" · +"+result.toLocaleString()+" "+points : (tab ? withdraw : deposit) + " × " + count);
      await storage.flush?.();
    } catch {
      note.textContent = tr("Error al guardar","Save failed. Check storage.","儲存失敗，請確認本機空間。","Erro ao salvar","保存に失敗しました。");
    }
  }
  refresh();
  switchTab(store.lists[1].length ? 1 : 0);
  dialog.onkeydown = event => event.stopPropagation();
  dialog.onclose = () => dialog.replaceChildren();
  dialog.showModal();
}
