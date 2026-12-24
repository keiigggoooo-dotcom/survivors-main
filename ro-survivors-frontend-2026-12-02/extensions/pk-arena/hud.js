// What the PK arena adds to the battle HUD: the locked target, the standings, the
// defeat feed and the revival countdown. Names are players' text: never HTML.
import { uiText } from "../../standalone-ui-text.js";
import { PK_LEVEL_NAMES, PK_PICKS } from "./protocol.js";
import { createTargetPanel } from "./target-panel.js";

const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
const FEED = 4, FEED_MS = 6000, ROWS = 8;

export function createHud({ onLock, onUnlock }) {
  const root = el("div"); root.id = "pka-hud"; root.lang = uiText("zh-Hant");

  const target = createTargetPanel("pka-target", onUnlock);

  const board = el("section", "ro-window"), head = el("button"), title = el("span", "", uiText("PK 場")), present = el("small"), rows = el("ol");
  board.id = "pka-board"; board.setAttribute("aria-label", uiText("PK 場戰績"));
  head.type = "button"; head.className = "ro-title"; head.setAttribute("aria-expanded", "true"); head.append(title, present);
  head.onclick = () => { rows.hidden = !rows.hidden; head.setAttribute("aria-expanded", String(!rows.hidden)); };
  rows.hidden = matchMedia("(max-width: 720px), (max-height: 500px)").matches; head.setAttribute("aria-expanded", String(!rows.hidden));
  board.append(head, rows);

  const feed = el("ul"); feed.id = "pka-feed"; feed.setAttribute("aria-live", "polite");
  const down = el("section"); down.id = "pka-down"; down.hidden = true;
  const downText = el("b"), wait = el("p"), avenge = el("button", "ro-btn primary"); avenge.type = "button"; down.append(downText, wait, avenge);
  const notice = el("div"); notice.id = "pka-notice"; notice.hidden = true; notice.setAttribute("role", "status");
  root.append(target.node, board, feed, down, notice);
  document.getElementById("hud").append(root);
  for (const type of ["pointerdown", "pointerup", "dblclick"]) for (const node of [board, avenge]) node.addEventListener(type, event => event.stopPropagation());

  const timers = new Set();
  let cap = 0, picking = null;
  const show = (node, text) => { if (node.hidden !== (text === null)) node.hidden = text === null; if (text !== null && node.textContent !== text) node.textContent = text; };
  // The card picker is the game's own; only its title is ours.
  const count = () => { if (picking !== null) show(document.getElementById("pk-title"), uiText("技能強化 {0} / {1}", picking, PK_PICKS)); };

  return {
    room(room, limit) { cap = limit; title.textContent = room.code ? uiText("房號 {0}", room.code) : uiText("戰力 {0}", uiText(PK_LEVEL_NAMES[room.level])); },
    target: target.show,
    score(list, me, locked) {
      present.textContent = uiText("{0}人", list.length + (cap ? "/" + cap : ""));
      const at = list.findIndex(p => p.id === me), shown = list.slice(0, ROWS);
      if (at >= ROWS) shown[ROWS - 1] = list[at];
      rows.replaceChildren(...shown.map(p => {
        const item = el("li"), foe = p.id !== me && !p.mate, row = el(foe ? "button" : "div"), name = el("span", "", p.name);
        if (foe) { row.type = "button"; row.onclick = () => onLock(p.id); row.setAttribute("aria-pressed", String(p.id === locked)); row.title = p.id === locked ? uiText("解除鎖定") : uiText("鎖定這位玩家"); }
        row.className = p.id === me ? "me" : p.mate ? "ally" : p.id === locked ? "locked" : "";
        if (p.team) name.prepend(el("small", "", `[${uiText("{0} 隊", p.team)}] `));
        row.append(el("i", "", String(list.indexOf(p) + 1)), name, el("b", "", String(p.kills)), el("em", "", String(p.deaths)));
        row.setAttribute("aria-label", uiText("第 {0} 名 {1}，擊倒 {2}，倒下 {3}", list.indexOf(p) + 1, p.name, p.kills, p.deaths));
        item.append(row); return item;
      }));
    },
    feed(text, kind = "") {
      const item = el("li", kind, text); feed.append(item);
      while (feed.children.length > FEED) feed.firstChild.remove();
      const timer = setTimeout(() => { timers.delete(timer); item.remove(); }, FEED_MS); timers.add(timer);
    },
    down(info) {
      down.hidden = !info;
      if (!info) return;
      downText.textContent = info.by === null ? uiText("你倒下了") : uiText("你被 {0} 擊倒", info.by);
      avenge.hidden = info.by === null || info.locked; avenge.textContent = uiText("鎖定 {0}", info.by);
      avenge.onclick = () => { info.avenge?.(); avenge.hidden = true; };
    },
    // The first step: which skills to bring. render draws the game's own skill tiles.
    skills({ render, count, max, done, leave }) {
      const node = el("dialog", "ro-window pka-window"), tiles = el("div", "pka-tiles"), actions = el("div", "pka-actions"), title = el("header", "ro-title"), name = el("strong", "", uiText("選擇技能")), close = el("button", "", "×");
      const auto = el("button", "ro-btn", uiText("強化全部自動選")), start = el("button", "ro-btn primary");
      node.id = "pka-skills"; node.lang = uiText("zh-Hant"); name.id = "pka-skills-title"; node.setAttribute("aria-labelledby", name.id);
      close.type = auto.type = start.type = "button"; close.id = "pka-skills-close"; close.setAttribute("aria-label", uiText("離開 PK 場")); auto.id = "pka-skills-auto"; start.id = "pka-skills-start";
      title.append(name, close); actions.append(auto, start); node.append(title, tiles, actions);
      const draw = () => {
        render(tiles, draw);
        const left = max - count();
        auto.disabled = start.disabled = left > 0;
        start.textContent = left > 0 ? uiText("還要選 {0} 個技能", left) : uiText("下一步：{0} 次強化", PK_PICKS);
      };
      close.onclick = leave; start.onclick = () => done(false); auto.onclick = () => done(true);
      node.addEventListener("cancel", event => { event.preventDefault(); leave(); });
      // Keys and taps must not move the character behind the window.
      for (const type of ["keydown", "keyup", "pointerdown", "pointerup"]) node.addEventListener(type, event => event.stopPropagation());
      document.body.append(node); draw(); node.showModal();
      return node;
    },
    picks(n) { picking = n; root.classList.toggle("picking", n !== null); count(); },
    frame({ online, joining, reviveIn, safeIn, held }) {
      if (reviveIn !== null) { const text = online ? uiText("{0} 秒後復活", Math.ceil(reviveIn / 1000)) : uiText("等待重新連線…"); if (wait.textContent !== text) wait.textContent = text; }
      show(notice, joining && !online ? uiText("正在連線到 PK 場…") : !online ? uiText("重新連線中…") : held ? uiText("受控制中，暫時無法移動、普攻或施放技能") : safeIn > 0 ? uiText("保護中 {0} 秒 · 鎖定玩家可提前開戰", Math.ceil(safeIn / 1000)) : null);
      notice.classList.toggle("bad", !online || held);
      count(); // A reroll writes the picker's title again.
    },
    destroy() { for (const timer of timers) clearTimeout(timer); root.remove(); },
  };
}
