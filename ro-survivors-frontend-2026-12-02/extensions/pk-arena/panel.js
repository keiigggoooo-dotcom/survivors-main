// The registration window of the PK arena manager NPC, and the way in for a party.
import { enterBattle, leaveBattle, battleMessage } from "../../standalone-battle-entry.js";
import { uiText } from "../../standalone-ui-text.js";
import { PARTY_PK_ARENA_STAGE, validatePartyTrip } from "../../standalone-party-protocol.js";
import { PK_CAP, PK_LEVEL_NAMES, PK_MAP, PK_TEAM_CAP, pkLevel, pkTag } from "./protocol.js";
import { savedChoice, savedRoom, saveRoom } from "./picks.js";
import { mountArena } from "./arena.js";
import { closingText, hoursText, nextOpening } from "./hours.js";
import { arenaServer, arenaStatus, closedText } from "./service.js";

const CHOICE_SECONDS = 20, REFRESH_MS = 15000;
let dialog = null, visits = 0;

const launchScene = (context, options) => context.launchScene({
  ...PK_MAP, target: "orc_warrior", title: uiText("PK 場"), loading: uiText("正在前往 PK 場…"), startSkills: false,
  mount: (game, native) => mountArena({ game, native, heroId: context.character().id, ...options }),
});

async function launch(context, options) {
  const {server} = options;
  let access;
  try {
    const state=await arenaStatus(server);
    access=await enterBattle(server,"pk",state.battleEntry);
    if (!await launchScene(context,{...options,entry:access?.entry})) leaveBattle(server,access?.entry);
  } catch (error) {
    leaveBattle(server,access?.entry);
    context.showDialog(uiText("PK 場"),battleMessage(error.message),[{label:uiText("確定"),primary:true}]);
  }
}

let styled = false;
function openable(id, markup) {
  if (!styled) {
    styled = true;
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = new URL("./pk-arena.css", import.meta.url).href;
    document.head.append(css);
  }
  const node = document.createElement("dialog");
  node.id = id; node.className = "ro-window pka-window"; node.lang = uiText("zh-Hant");
  node.setAttribute("aria-labelledby", id + "-title");
  // Fixed, local markup. Names, codes and errors never become HTML.
  node.innerHTML = markup;
  document.body.append(node);
  // Typing a room code must not move the character behind the window.
  for (const type of ["keydown", "keyup"]) node.addEventListener(type, event => event.stopPropagation());
  node.querySelector("form").onsubmit = event => event.preventDefault();
  return node;
}

function build() {
  const node = openable("pka-entry", `
    <header class="ro-title"><strong id="pka-entry-title">${uiText("PK 場")}</strong><button type="button" id="pka-entry-close" aria-label="${uiText("關閉")}">×</button></header>
    <form method="dialog">
      <p id="pka-entry-status" role="status"></p>
      <div id="pka-entry-crowds" role="group" aria-label="${uiText("公開場各級人數")}">${PK_LEVEL_NAMES.map(name => `<div><span>${uiText(name)}</span><b>–</b></div>`).join("")}</div>
      <p id="pka-entry-level"></p>
      <ul>
        <li id="pka-entry-hours"></li>
        <li>${uiText("最多 {0} 人同場，隨時進出；裝備、卡片、天賦和寵物都照角色現況生效。", PK_CAP)}</li>
        <li>${uiText("戰鬥規則和公會戰相同，傷害、補血和冷卻都由伺服器計算。")}</li>
        <li>${uiText("點一下其他玩家就會鎖定，技能優先攻擊鎖定的人；點別人即可換目標。")}</li>
        <li><span id="pka-entry-respawn"></span> ${uiText("這裡不會獲得或損失任何經驗、物品。")}</li>
      </ul>
      <label>${uiText("房號")}<input id="pka-entry-code" maxlength="12" autocomplete="off" placeholder="${uiText("不填＝公開場")}"></label>
      <p class="pka-help">${uiText("填同一個房號就會進到同一場，不分戰力。")}</p>
      <p class="pka-team" id="pka-entry-team"></p>
      <p id="pka-entry-note" role="alert"></p>
      <div class="pka-actions">
        <button type="button" class="ro-btn" id="pka-entry-pick">${uiText("選技能進場")}</button>
        <button type="button" class="ro-btn primary" id="pka-entry-last">${uiText("沿用上次技能")}</button>
        <button type="button" class="ro-btn primary" id="pka-entry-party">${uiText("設為隊伍目標")}</button>
      </div>
    </form>`);
  node.querySelector("#pka-entry-close").onclick = () => node.close();
  return node;
}

// The administrators can change these seconds, so the service says what they are now.
const respawnText = ([first, step, most] = [7, 3, 30]) => step && most > first ? uiText("倒下後 {0} 秒復活，之後每次多 {1} 秒，最多 {2} 秒。", first, step, most) : uiText("倒下後 {0} 秒復活。", first);

// What the window says about teams, and whether this player can sign the party up.
function teamText(party) {
  if (!party) return uiText("目前單獨參戰。想和隊友一起，請先組隊（最多 {0} 人），再由隊長來這裡報名。", PK_TEAM_CAP);
  if (party.members > PK_TEAM_CAP) return uiText("PK 場一隊最多 {0} 人，你的隊伍有 {1} 人，請先減少人數。", PK_TEAM_CAP, party.members);
  if (!party.leader) return uiText("你在隊伍中，由隊長來這裡報名後，整隊會一起進場。想單獨參戰請先離開隊伍。");
  return uiText(party.members < 2 ? "整隊會一起進場，自動成為隊友：不會互相攻擊，還能互相補血。設定後全員準備，由隊長出發；至少要 2 人。" : "整隊會一起進場，自動成為隊友：不會互相攻擊，還能互相補血。設定後全員準備，由隊長出發。");
}

export function openPanel(context) {
  // The language can change between visits.
  if (dialog && !dialog.open && dialog.lang !== uiText("zh-Hant")) { dialog.remove(); dialog = null; }
  dialog ??= build();
  if (dialog.open) return;
  const get = id => dialog.querySelector("#pka-entry-" + id), hero = context.character(), last = hero && savedChoice(hero.id);
  const status = get("status"), note = get("note"), start = [get("pick"), get("last"), get("party")];
  const party = context.party(), signs = !party || party.leader && party.members <= PK_TEAM_CAP;
  get("code").value = party?.trip?.stage === PARTY_PK_ARENA_STAGE ? party.trip.code ?? "" : savedRoom(); get("code").disabled = !signs;
  get("team").textContent = teamText(party);
  const level = pkLevel(hero?.gearScore ?? 0);
  get("level").textContent = party ? uiText("你的戰力（裝備分數）{0}，隊伍進公開場時，依戰力最高的隊員分級。", hero?.gearScore ?? 0)
    : uiText("你的戰力（裝備分數）{0}，公開場會進「{1}」，不會遇到其他級別的人。", hero?.gearScore ?? 0, uiText(PK_LEVEL_NAMES[level]));
  get("pick").hidden = !!party; get("last").hidden = !!party || !last; get("party").hidden = !party;
  get("pick").classList.toggle("primary", !last);
  note.textContent = ""; get("respawn").textContent = respawnText(); get("hours").textContent = hoursText();
  // The party's own level is only known when everybody is ready.
  const crowds = [...get("crowds").children];
  crowds.forEach((crowd, i) => { crowd.classList.toggle("own", !party && i === level); crowd.lastElementChild.textContent = "–"; });
  const visit = ++visits;
  let server = null, open = null, timer = null;
  // Closed: only a room code leads in now. A party may already choose where it goes later.
  const ready = () => {
    const shut = open === null || !signs, wait = !open && !get("code").value.trim();
    get("pick").disabled = get("last").disabled = shut || wait; get("party").disabled = shut;
  };
  async function check() {
    try {
      server ??= await arenaServer();
      const { players, levels, respawn, hours } = await arenaStatus(server), coded = players - levels.reduce((sum, n) => sum + n, 0);
      if (visit !== visits) return;
      get("respawn").textContent = respawnText(respawn); get("hours").textContent = hoursText(hours);
      crowds.forEach((crowd, i) => { crowd.lastElementChild.textContent = uiText("{0} 人", levels[i]); });
      open = hours?.open !== false;
      status.textContent = (open ? uiText("公開場開放中") + closingText(hours) : uiText("公開場{0} 開放", nextOpening(hours)))
        + (coded > 0 ? uiText(" · 填房號的場有 {0} 人", coded) : open && !players ? uiText(" · 目前沒有人，邀朋友一起來吧") : "")
        + (open ? "" : party ? uiText("。可以先設為隊伍目標，開放後再出發") : uiText("。填房號現在就能進場"));
    } catch (error) {
      if (visit !== visits) return;
      open = null; status.textContent = closedText(error) ?? uiText("連不上 PK 場，請檢查網路，稍後會自動重試。");
      for (const crowd of crowds) crowd.lastElementChild.textContent = "–";
    }
    ready();
    // The counts change, and somebody may be waiting for the doors to open.
    if (dialog.open) timer = setTimeout(check, REFRESH_MS);
  }
  get("code").oninput = ready;
  dialog.onclose = () => clearTimeout(timer);
  function roomCode() {
    const code = pkTag(get("code").value);
    if (code === undefined) { note.textContent = uiText("房號只能用文字、數字、空格、- 和 _，最多 12 個字。"); get("code").focus(); return undefined; }
    saveRoom(get("code").value.trim());
    return code;
  }
  function enter(choice) {
    const code = roomCode();
    if (code === undefined) return;
    dialog.close();
    context.solo(uiText("PK 場管理員"), () => void launch(context, { server, code, last: choice }));
  }
  get("pick").onclick = () => enter(null);
  get("last").onclick = () => enter(last);
  get("party").onclick = () => {
    const code = roomCode();
    if (code === undefined) return;
    // The party may have changed while the window was open.
    const trip = validatePartyTrip({ stage: PARTY_PK_ARENA_STAGE, ...code === null ? {} : { code } });
    if (!context.party()?.setTrip(trip)) { note.textContent = uiText("目前無法設定隊伍目標，請確認你是隊長、隊伍連線正常，再試一次。"); return; }
    dialog.close();
  };
  status.textContent = uiText("正在查詢 PK 場…"); ready();
  dialog.showModal();
  void check();
}

// The party leaves for everyone at once, so each member decides here about the
// skills. Nobody holds the team up: no answer means the same as last time.
function keepLast() {
  const node = openable("pka-party", `
    <header class="ro-title"><strong id="pka-party-title">${uiText("PK 場")}</strong></header>
    <form method="dialog">
      <p><b>${uiText("隊伍出發了！")}</b> ${uiText("這次要用哪些技能？")}</p>
      <div class="pka-actions">
        <button type="button" class="ro-btn" id="pka-party-pick">${uiText("重新選技能")}</button>
        <button type="button" class="ro-btn primary" id="pka-party-last"></button>
      </div>
    </form>`);
  const last = node.querySelector("#pka-party-last");
  return new Promise(resolve => {
    let left = CHOICE_SECONDS;
    const tick = () => { last.textContent = uiText("沿用上次技能（{0}）", left); if (left-- <= 0) done(true); };
    const timer = setInterval(tick, 1000);
    function done(keep) { clearInterval(timer); node.remove(); resolve(keep); }
    node.addEventListener("cancel", event => { event.preventDefault(); done(true); });
    last.onclick = () => done(true); node.querySelector("#pka-party-pick").onclick = () => done(false);
    node.showModal(); last.focus(); tick();
  });
}
export async function enterWithParty(context) {
  const last = savedChoice(context.character().id);
  const [server, keep] = await Promise.all([arenaServer(), last ? keepLast() : false]);
  await launch(context, { server, ticket: context.ticket, last: keep ? last : null });
}
