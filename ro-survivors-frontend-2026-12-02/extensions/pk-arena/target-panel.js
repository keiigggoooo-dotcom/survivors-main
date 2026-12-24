// The panel of the locked player: name, job, HP and a button to unlock. The PK arena and
// the guild war both use it. Names are players' text: never HTML.
import { uiText } from "../../standalone-ui-text.js";

const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };

function loadStyles() {
  const href = new URL("./target-panel.css", import.meta.url).href;
  if ([...document.styleSheets].some(sheet => sheet.href === href) || document.querySelector(`link[href="${href}"]`)) return;
  const css = el("link"); css.rel = "stylesheet"; css.href = href; document.head.append(css);
}

export function createTargetPanel(id, onUnlock) {
  loadStyles();
  const node = el("section", "ro-window target-panel"), who = el("b"), job = el("small"), bar = el("i"), fill = el("span"), amount = el("em"), release = el("button", "ro-btn", uiText("解除鎖定"));
  node.id = id; node.hidden = true; node.setAttribute("aria-label", uiText("鎖定中的玩家"));
  bar.append(fill, amount); release.type = "button"; release.onclick = onUnlock;
  const line = el("div"); line.append(who, job); node.append(line, bar, release);
  // Clicks on the panel must not reach the ground behind it.
  for (const type of ["pointerdown", "pointerup", "dblclick"]) node.addEventListener(type, event => event.stopPropagation());
  const write = (part, text) => { if (part.textContent !== text) part.textContent = text; };
  return {
    node,
    // peer: { name, job, down, hp, mhp }, or null when nobody is locked.
    show(peer) {
      node.hidden = !peer;
      if (!peer) return;
      write(who, peer.name); write(job, peer.down ? uiText("已倒下") : peer.job);
      fill.style.width = Math.round(Math.max(0, Math.min(1, peer.hp / peer.mhp)) * 100) + "%";
      write(amount, `${peer.hp} / ${peer.mhp}`);
    },
  };
}
