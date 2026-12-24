import {uiText} from "./standalone-ui-text.js";
import { warStanding } from "./standalone-guild-war-ranking.js";
import { emblem, guildEmblemArt } from "./standalone-guilds.js";

const count = n => Number.isSafeInteger(n) && n >= 0;

export function warNoticeText(notice) {
  const message = describeNotice(notice);
  const flag = notice?.castle === "left" ? uiText("左旗") : notice?.castle === "right" ? uiText("右旗") : "";
  if (message && flag) message.detail = flag + " · " + message.detail;
  return message;
}

function describeNotice(notice) {
  if (!count(notice?.start) || !count(notice.sequence)) return null;
  const { kind, guild, kills } = notice;
  if (kind === "cancel" && guild === null) return {title:uiText("公會戰取消"),detail:uiText("本場取消，不計分，城主維持不變。")};
  if (kind === "result" && guild === null) {
    return { title: uiText("公會戰結算"), detail: uiText("本場結束，普隆德拉仍無城主。") };
  }
  const { captures, openingOwner } = warStanding(notice);
  if (typeof guild !== "string" || !guild.trim() || guild.length > 64 || !guildEmblemArt(notice.emblem) ||
      !count(notice.captures) || !count(captures) || !count(kills)) return null;
  const name = (openingOwner ? "👑 " : "") + guild;
  const detail = uiText("攻佔 {0} 次 · 擊殺 {1} 人",captures,kills);
  if (kind === "capture" && captures > 0) return { title: uiText("{0} 攻佔華麗金屬",name), detail };
  if (kind === "result") {
    const {holdBonus,score,defender}=notice;
    let summary=detail;
    if (count(holdBonus) && score===captures+holdBonus) {
      if (holdBonus) summary+=uiText(" · 守城 +{0}",holdBonus);
      summary+=uiText(" · 結算 {0} 分",score);
      if (!holdBonus && typeof defender?.name==="string" && defender.name.length<=64 && count(defender.holdBonus)) {
        summary+=uiText(" · {0} 守城 +{1}",defender.name,defender.holdBonus);
      }
    }
    if(count(notice.winnerMerit)&&notice.winnerMerit)summary+=uiText(" · 城主戰功 +{0}",notice.winnerMerit);
    return { title: uiText("{0} 佔領普隆德拉",name), detail:summary };
  }
  return null;
}

// Only the battle server can publish here. Never send a system line back
// through public chat, where every visitor would repeat it.
export function mountWarNotices(root, system) {
  const panel = document.createElement("div");
  panel.className = "town-war-news";
  panel.setAttribute("role", "status");
  panel.hidden = true;
  root.append(panel);
  let timer, last;
  function display(kind, crest, { title, detail }, ms) {
    const body = document.createElement("div"), head = document.createElement("strong"), line = document.createElement("span");
    head.textContent = title; line.textContent = detail;
    body.append(head, line);
    panel.replaceChildren(...crest ? [crest] : [], body);
    panel.dataset.kind = kind;
    panel.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { panel.hidden = true; }, ms);
  }
  return {
    // What a MOD has to say: the same panel, so that two notices never cover each other.
    announce(title, detail) {
      system("【" + title + "】" + detail);
      display("news", null, { title, detail }, 8500);
    },
    show(notice) {
      const text = warNoticeText(notice);
      if (!text) return;
      if (last && (last.start > notice.start || (last.start === notice.start &&
          (last.kind === "result" || (notice.kind === "capture" && last.sequence >= notice.sequence))))) return;
      last = notice;
      const result = notice.kind === "result";
      const label = result ? uiText("公會戰結算") : uiText("公會戰");
      system("【" + label + "】" + (notice.guild ? text.title + "　" : "") + text.detail);
      display(notice.kind, notice.guild ? emblem(notice.emblem,notice.pixels) : null, text, result ? 8500 : 5500);
    },
    destroy() {
      clearTimeout(timer);
      panel.remove();
    },
  };
}
