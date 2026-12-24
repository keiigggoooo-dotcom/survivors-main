import { uiText } from "./standalone-ui-text.js";
import {pvpFormat,pvpRulesName} from "./standalone-pvp-protocol.js";
import {isRaidStage, PARTY_PK_ARENA_STAGE, partyOverTrip, partyRoomLimit} from "./standalone-party-protocol.js";

export const PARTY_WINDOW_STORAGE = "ro-survivors.party-window.v1";

function readCollapsed() {
  try { return JSON.parse(localStorage.getItem(PARTY_WINDOW_STORAGE) ?? "{}").collapsed === true; }
  catch { return false; }
}
function saveCollapsed(collapsed) {
  try { localStorage.setItem(PARTY_WINDOW_STORAGE, JSON.stringify({collapsed})); } catch {}
}

// Classic party window for the south gate: members, leader and readiness at a
// glance, collapsible to its title bar. Battle keeps its own teammate frame.
export function mountPartyWindow({root, jobName = () => "", drawPortrait, labels = {}, stageName = () => "", onOpen = () => {}, onReady = null, onTrip, onDepart, onRejoin = null, onLeave = null, guard = () => {}, chat = () => document.getElementById("lobby-chat")}) {
  const narrow = typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 600px)") : null;
  let collapsed = readCollapsed(), state = {room:null, me:null, connection:"online", canReady:false, canRejoin:false};
  const panel = document.createElement("aside");
  panel.id = "town-party-window"; panel.className = "ro-window"; panel.hidden = true;
  panel.setAttribute("aria-label", uiText("隊伍成員"));
  const title = document.createElement("div"); title.className = "ro-title";
  const heading = document.createElement("span"); heading.className = "pw-heading";
  const toggle = document.createElement("button");
  toggle.type = "button"; toggle.className = "pw-toggle"; toggle.setAttribute("aria-controls", "town-party-window-body");
  title.append(heading, toggle);
  const body = document.createElement("div"); body.id = "town-party-window-body"; body.className = "pw-body";
  const list = document.createElement("ul"); list.className = "pw-members";
  const footer = document.createElement("div"); footer.className = "pw-footer";
  const trip = document.createElement("span"); trip.className = "pw-trip";
  const reason = document.createElement("span"); reason.className = "pw-blocked"; reason.setAttribute("role","status");
  const pick = document.createElement("button");
  pick.type = "button"; pick.className = "ro-btn small pw-pick"; pick.textContent = uiText("選圖"); pick.dataset.partyWindow = "trip";
  pick.setAttribute("aria-label",uiText("選擇地圖與難度")); pick.onclick = onTrip;
  const open = document.createElement("button");
  open.type = "button"; open.className = "ro-btn small"; open.textContent = uiText("選單"); open.dataset.partyWindow = "open";
  open.setAttribute("aria-label", uiText("組隊選單"));
  const actions = document.createElement("div"); actions.className = "pw-actions";
  const leave = document.createElement("button");
  leave.type = "button"; leave.className = "ro-btn small pw-leave"; leave.dataset.partyWindow = "leave";
  // Keep the action in the same place when the roster changes or a teammate readies up.
  const primary = document.createElement("button");
  primary.type = "button"; primary.className = "ro-btn small pw-primary";
  primary.onclick = () => { if (state.expedition?.leader) onDepart?.(); else onReady?.(); };
  // Only while teammates are still at the shared world boss.
  const rejoin = document.createElement("button");
  rejoin.type = "button"; rejoin.className = "ro-btn small pw-rejoin"; rejoin.textContent = uiText("回到隊友身邊"); rejoin.dataset.partyWindow = "rejoin"; rejoin.hidden = true;
  rejoin.onclick = () => { try { onRejoin?.(); } catch {} };
  if (typeof onLeave === "function") actions.append(leave);
  actions.append(open, pick, primary);
  footer.append(trip, reason, rejoin, actions); body.append(list, footer); panel.append(title, body); root.append(panel);

  // Clicks on the window must not walk the character or reach the map.
  panel.addEventListener("pointerdown", event => { guard(); event.stopPropagation(); });
  panel.addEventListener("keydown", event => event.stopPropagation());
  toggle.onclick = () => { collapsed = !collapsed; saveCollapsed(collapsed); render(); };
  // The whole title bar is the toggle's hit area, so the phone chip opens with one tap anywhere.
  title.addEventListener("click", event => { if (!toggle.contains(event.target)) toggle.click(); });
  open.onclick = () => onOpen();
  // Leaving takes two taps: the first arms it for a few seconds.
  let armed = 0;
  function disarm() { clearTimeout(armed); armed = 0; leave.classList.remove("armed"); leave.textContent = uiText("退出"); leave.setAttribute("aria-label", uiText("退出隊伍")); }
  leave.onclick = () => {
    if (!armed) { leave.classList.add("armed"); leave.textContent = uiText("確定"); leave.setAttribute("aria-label", uiText("再按一次退出隊伍")); armed = setTimeout(disarm, 4000); return; }
    disarm();
    try { onLeave(); } catch {}
  };
  disarm();

  const text = value => { try { return String(value ?? ""); } catch { return ""; } };
  // Keep the same canvas while readiness changes. A late load can only paint its own portrait.
  const portraits = new Map();
  function memberPortrait({mid, name, look}) {
    const key = JSON.stringify([name, look]);
    const cached = portraits.get(mid);
    if (cached?.key === key) return cached.node;
    const node = document.createElement("span");
    node.className = "pw-portrait";
    node.setAttribute("aria-hidden", "true");
    node.textContent = Array.from(name)[0] ?? "";
    portraits.set(mid, {key, node});
    if (drawPortrait && look) {
      const canvas = document.createElement("canvas");
      drawPortrait(canvas, look).then(() => node.replaceChildren(canvas)).catch(() => {
        // Keep the initial if the appearance is unavailable on this client.
      });
    }
    return node;
  }
  function memberRow(member, room) {
    const row = document.createElement("li");
    row.className = "pw-member"; row.dataset.mid = String(member.mid);
    row.classList.toggle("is-me", member.mid === state.me);
    row.classList.toggle("offline", !member.online);
    const name = document.createElement("span"); name.className = "pw-name"; name.textContent = `${room.mode==="pvp"?`[${member.team===0?"A":"B"}] `:""}${member.name}`;
    name.title = name.textContent;
    if (member.mid === state.me) { const me = document.createElement("small"); me.textContent = uiText("（你）"); name.append(me); }
    const job = document.createElement("span"); job.className = "pw-job";
    try { job.textContent = text(jobName(member.look)); } catch { job.textContent = ""; }
    const captain = state.expedition && member.mid === room.leader;
    const key = !member.online ? "offline" : member.hunting ? "hunting" : captain ? "leader" : member.ready ? "ready" : "waiting";
    const status = document.createElement("span"); status.className = "pw-state";
    status.dataset.state = key;
    status.textContent = {offline:uiText("重新連線中"), leader:uiText("隊長"), hunting:member.where===PARTY_PK_ARENA_STAGE?uiText("PK 場中"):uiText("討伐中"), ready:uiText("已準備"), waiting:uiText("未準備")}[key];
    if (isRaidStage(room.trip?.stage) && member.raidTank) {
      job.textContent = uiText("坦克");
      job.classList.add("pw-tank");
    }
    if (member.mid === room.leader) {
      const star = document.createElement("span");
      star.className = "pw-leader"; star.textContent = "★"; star.setAttribute("aria-label", uiText("隊長"));
      if (key === "leader") status.prepend(star);
      else job.prepend(star);
    }
    row.append(memberPortrait(member), name, job, status);
    return row;
  }
  function render() {
    const room = state.room;
    panel.hidden = !room;
    panel.classList.toggle("raid-roster", room?.members.length>3);
    panel.classList.toggle("collapsed", collapsed);
    body.hidden = collapsed;
    toggle.textContent = collapsed ? "□" : "＿";
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.setAttribute("aria-label", collapsed ? uiText("展開組隊視窗") : uiText("縮小組隊視窗"));
    toggle.title = collapsed ? uiText("展開") : uiText("縮小");
    if (!room) { disarm(); portraits.clear(); list.replaceChildren(); return; }
    const members = room.members ?? [],limit=partyRoomLimit(room),label=room.mode==="pvp"?"PVP":uiText("組隊");
    const {expedition} = state;
    const ready = expedition?.ready ?? members.filter(member => member.online && member.ready).length;
    const total = expedition?.total ?? members.length;
    // The phone chip is only as wide as the minimap, so it shows readiness alone.
    heading.textContent = room.quickQueue ? uiText("{0} vs {1} 配對中", room.quickQueue.teamSize, room.quickQueue.teamSize) : collapsed && members.length > 1
      ? narrow?.matches === true ? uiText("{0}準備 {1}/{2}", label, ready, total)
        : expedition ? uiText("{0} {1}/{2}・隊員準備 {3}/{4}", label, members.length, limit, ready, total)
        : uiText("{0} {1}/{2}・準備 {3}/{4}", label, members.length, limit, ready, total)
      : `${label} ${members.length}/${limit}`;
    for (const mid of portraits.keys()) if (!members.some(m => m.mid === mid)) portraits.delete(mid);
    list.replaceChildren(...members.map(member => memberRow(member, room)));
    const me = members.find(member => member.mid === state.me);
    primary.hidden = !me?.online || !(expedition?.leader ? onDepart : onReady);
    if (expedition?.leader) {
      primary.dataset.partyWindow = "start";
      primary.textContent = expedition.departing ? "…" : labels.depart ?? uiText("出發");
      primary.setAttribute("aria-label", expedition.departing ? uiText("出發中…") : primary.textContent);
      primary.disabled = !expedition.canDepart;
      primary.title = expedition.blocked || expedition.status;
      primary.removeAttribute("aria-pressed");
    } else {
      primary.dataset.partyWindow = "ready";
      primary.textContent = me?.ready ? labels.cancel ?? uiText("取消準備") : labels.ready ?? uiText("準備");
      primary.setAttribute("aria-label", me?.ready ? uiText("取消準備") : uiText("準備"));
      primary.disabled = !state.canReady;
      primary.title = primary.getAttribute("aria-label");
      primary.setAttribute("aria-pressed", String(!!me?.ready));
    }
    pick.hidden = !expedition?.leader;
    pick.disabled = !expedition?.canPick;
    reason.textContent = expedition?.blocked ?? "";
    reason.hidden = !reason.textContent;
    leave.disabled = !!expedition?.departing;
    rejoin.hidden = !onRejoin || !state.canRejoin;
    let place = "";
    const target = state.proposedTrip ?? room.trip;
    try { place = text(stageName(target?.stage)); } catch {}
    const destinationLabel = state.proposedTrip ? uiText("確認中") : uiText("目的地");
    trip.textContent = partyOverTrip(room,target)?uiText("超過三人，請改選大型遠征"):room.quickQueue?uiText("快速對戰・保持原隊伍配對中"):room.mode==="pvp"?`${pvpFormat(room)} ${uiText(pvpRulesName(room))}`:state.connection !== "online" ? uiText("正在連線戰鬥服務…") : place ? `${destinationLabel}：${target.diff?.pace ?? 1}× ${place}` : "";
    if (expedition && state.connection === "online" && place) {
      const diff = target.diff;
      const custom = ["count","damage","hp","speed","events"].some(k=>diff[k]>1) || diff.bossUp || diff.revenge || diff.totem || diff.caster;
      if (diff.easy || custom) trip.textContent += diff.easy ? uiText(" · 簡單") : uiText(" · 自訂");
    }
    if(room.warWaiting){
      heading.textContent=uiText("公會戰等候中");
      trip.textContent=uiText("請至公會情報組隊進場");
    }
    panel.dataset.connection = state.connection;
    schedule();
  }

  // The open chat moves between layouts (bottom bar on phones, top strip on
  // touch landscape), so place the window beside it in the space left free by
  // the top-right controls, and cap its height so the body scrolls instead of
  // leaving the viewport. Phones dock it under the minimap instead of the
  // bottom right, keeping the bottom row free for the NPC talk prompt
  // (bottom centre) and the chat toggle.
  const GAP = 8, PROMPT_CLEARANCE = 140;
  let frame = 0, watched = null;
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => schedule()) : null;
  const classes = new MutationObserver(() => schedule());
  function schedule() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; layout(); }); }
  function watch(node) {
    if (node === watched) return;
    observer?.disconnect(); classes.disconnect(); watched = node;
    if (node) { observer?.observe(node); classes.observe(node, {attributes:true, attributeFilter:["class", "style", "hidden"]}); }
  }
  function layout() {
    if (panel.hidden) return;
    panel.style.top = panel.style.bottom = panel.style.maxHeight = "";
    const compact = narrow?.matches === true;
    panel.classList.toggle("compact", compact);
    const height = window.innerHeight, box = panel.getBoundingClientRect();
    const across = rect => rect.width > 0 && rect.height > 0 && rect.left < box.right && rect.right > box.left;
    let top = GAP;
    for (const node of root.querySelectorAll(".town-heading, .town-actions, .town-minimap, #town-quick")) {
      const rect = node.getBoundingClientRect();
      if (across(rect) && rect.top < height / 2) top = Math.max(top, rect.bottom + GAP);
    }
    let bottom = compact ? height - (height > 500 ? PROMPT_CLEARANCE : GAP) : box.bottom;
    const node = chat(); watch(node);
    const open = node && !node.classList.contains("collapsed") ? node.getBoundingClientRect() : null;
    if (open && across(open) && open.top < bottom && open.bottom > top) {
      if (bottom - open.bottom - GAP >= open.top - GAP - top) top = Math.max(top, open.bottom + GAP);
      else { bottom = open.top - GAP; if (!compact) panel.style.bottom = `${Math.max(0, height - bottom)}px`; }
    }
    if (compact) { panel.style.top = `${top}px`; panel.style.bottom = "auto"; }
    panel.style.maxHeight = `${Math.max(36, Math.floor(bottom - top))}px`;
  }
  window.addEventListener("resize", schedule);
  narrow?.addEventListener?.("change", render);
  window.visualViewport?.addEventListener("resize", schedule);
  return Object.freeze({
    update(next) { state = {...state, ...next}; render(); },
    get collapsed() { return collapsed; },
    destroy() {
      cancelAnimationFrame(frame); clearTimeout(armed); observer?.disconnect(); classes.disconnect();
      window.removeEventListener("resize", schedule); narrow?.removeEventListener?.("change", render); window.visualViewport?.removeEventListener("resize", schedule);
      panel.remove();
    },
  });
}
