// The blacksmith's skill reroll. The window, its list and the selection belong
// to the native smith, which passes them in. Loaded when the smith opens, so the
// title screen never downloads it.
import { editGear } from "./bag-changes.js";
import { uiText } from "./standalone-ui-text.js";

const COST = 100_000;
const byId = id => document.getElementById(id);

export function createSmithReroll(smith) {
  const {text, money, escape, catalogue, dialog} = smith;
  const go = byId("smith-go");
  const title = uiText("技能洗鍊");
  const fee = COST.toLocaleString(text("es-ES"));
  const action = uiText("重抽");
  const skillIcon = affix => {
    const icon = catalogue.get(affix.skill)?.icon;
    return icon ? `<img src="${escape(icon)}" alt="">` : "";
  };

  // The slot of the one skill or basic attack affix, or -1 if the piece cannot be rerolled.
  function affixIndex(item) {
    const def = smith.items[item?.itemId];
    if (!def || def.starter || item.unid || ![4, 5].includes(item.quality) || !Array.isArray(item.affixes)) return -1;
    let index = -1;
    for (const [slot, affix] of item.affixes.entries()) {
      if (affix?.stat !== "skill" && affix?.stat !== smith.basic) continue;
      if (index !== -1 || !Number.isFinite(affix.value) || (affix.stat === "skill" && !affix.skill)) return -1;
      index = slot;
    }
    return index;
  }

  function render() {
    const detail = byId("smith-detail");
    const item = smith.selected();
    const balance = smith.balance();
    const enough = Number.isSafeInteger(balance) && balance >= COST;
    const {message, failed} = smith.result();
    const wallet = `<div class="smith-wallet"><span>${text("Puntos Kafra")}</span><b>${money(balance)}</b></div>`;
    const status = message ? `<div class="ref-result ${failed ? "fail" : "ok"}" role="status">${message}</div>` : "";
    go.textContent = action + " · " + fee;
    go.disabled = byId("smith-auto").disabled = byId("smith-target").disabled = true;
    if (!item) {
      detail.innerHTML = `<div class="empty-note">${uiText("請選擇帶有技能或普通攻擊詞綴的傳說或聖物裝備。")}</div>${wallet}${status}`;
      return;
    }
    const tier = smith.tier(item), skills = smith.pool(item.itemId, tier);
    const rules = uiText("從所有可使用此裝備的職業中抽選。符合階級和裝備限制的技能與普通攻擊機率相同。");
    const all = [...skills, smith.basic];
    const pool = all.map(id => `<span>${escape(catalogue.get(id)?.name ?? smith.skillName(id))}</span>`).join("");
    const warning = !skills.length ? uiText("此階級與裝備只能抽到普通攻擊，無法洗鍊。") :
      !enough ? text("Necesitas {n} Puntos Kafra y tienes {have}.", {n:fee, have:money(balance)}) : "";
    detail.innerHTML = `<div class="eq-item"><img class="big" src="${smith.icon(item.itemId)}" alt=""><div class="eq-info">
      <div class="eq-name"><b style="color:${smith.color(item)}">${escape(smith.name(item))}</b>${smith.gems(item)}<span class="gs">GS <b>${smith.score(item)}</b></span></div>
      <span class="muted">${escape(smith.qualities[item.quality].name)} · Tier ${tier}</span></div></div>
      <div class="smith-affix"><span>${uiText("目前詞綴")}</span>
        <b>${skillIcon(item.affixes[affixIndex(item)])}${smith.bonus(item)}</b></div>
      ${status}
      <div class="smith-rule">${rules}</div>
      <details class="smith-pool"><summary>${uiText("可抽詞綴")} (${all.length})</summary>
        <div>${pool}</div></details>
      ${wallet}
      ${warning ? `<div class="ref-warn">${warning}</div>` : ""}`;
    go.disabled = !enough || !skills.length || smith.busy();
  }

  function confirm() {
    const expected = smith.selected();
    if (!smith.active() || !expected || go.disabled || smith.busy() || dialog.visible("npc-dialog")) return;
    const key = smith.saveKey();
    const price = `${fee} ${text("Puntos Kafra")}`;
    const piece = `<div class="confirm-piece"><div class="item-cell q${expected.quality}"><img src="${smith.icon(expected.itemId)}" alt=""></div>
      <b style="color:${smith.color(expected)}">${escape(smith.name(expected))}</b></div>`;
    const prompt = piece + `<b>${smith.bonus(expected)}</b><br>` +
      uiText("花費 {0} 重抽？抽完可保留原詞綴或使用新詞綴，費用相同。", price);
    const stale = uiText("裝備資料已變更，請重新選擇。");
    const saveError = uiText("無法儲存洗鍊結果。");
    const syncError = uiText("請確認雲端同步狀態。");
    const fail = message => {
      smith.say(escape(message), true);
      smith.reload();
    };

    // Check both before charging and before applying. The two decisions may
    // span a cloud checkpoint, a gear change or a switch to another save slot.
    function readTarget() {
      if (!smith.active() || expected !== smith.selected() || smith.busy() || !dialog.visible("smith")) return;
      if (smith.slotChanged() || key !== smith.saveKey()) return smith.close();
      const stash = smith.read(key);
      const item = stash?.inventory?.find(piece => piece.uid === expected.uid);
      const index = affixIndex(item);
      if (index < 0 || !smith.owns(item) || JSON.stringify(item) !== JSON.stringify(expected)) return fail(stale);
      return {stash, item, index};
    }

    dialog.confirm(title, prompt, action, () => {
      // The old confirmation button must not close the next dialog on a second click.
      payButton.disabled = true;
      if (go.disabled) return;
      const target = readTarget();
      if (!target) return;
      if (!smith.writable()) return fail(syncError);
      const {stash, item, index} = target;
      if (!Number.isSafeInteger(stash.kafra) || stash.kafra < COST) {
        return fail(text("No tienes Puntos Kafra suficientes."));
      }
      const tier = smith.tier(item), skills = smith.pool(item.itemId, tier);
      if (!skills.length) return fail(stale);

      // Pay once before revealing the draw. Keeping, dismissing, or reloading
      // needs no further write. The draft is never part of the saved gear.
      const drawn = smith.roll(skills, tier);
      stash.kafra -= COST;
      if (!smith.write(key, stash)) return fail(saveError);
      const preview = {...item, affixes:[drawn]};
      const keep = uiText("保留原詞綴");
      const apply = uiText("使用新詞綴");
      const paid = uiText("已扣除 {0}。", price);
      const choice = (label, gear, affix) =>
        `<div><small>${label}</small><b>${skillIcon(affix)}${smith.bonus(gear)}</b></div>`;
      const comparison = `<div class="smith-choice">
        ${choice(uiText("原詞綴"), item, item.affixes[index])}
        ${choice(uiText("新詞綴"), preview, drawn)}
      </div>`;
      smith.sound();
      smith.say("");
      render();
      dialog.show(title, piece + comparison + `<div class="smith-paid">${paid}</div>`, [
        {label:keep, run() {
          if (!smith.active() || expected !== smith.piece()) return;
          smith.say(`${keep} · ${smith.bonus(item)}`);
          render();
        }},
        {label:apply, primary:true}
      ]);
      const [keepButton, applyButton] = byId("npc-options").querySelectorAll("button");
      // The pay button and the new affix button can occupy the same spot.
      // Ignore the second tap of a double tap while the comparison opens.
      keepButton.disabled = applyButton.disabled = true;
      setTimeout(() => {
        if (!smith.active() || !dialog.visible("npc-dialog") || !keepButton.isConnected) return;
        keepButton.disabled = applyButton.disabled = false;
        keepButton.focus();
      }, 300);
      // A temporary sync or write failure must allow retrying this same paid draw.
      applyButton.onclick = () => {
        if (!dialog.visible("npc-dialog") || !applyButton.isConnected || applyButton.disabled) return;
        const latest = readTarget();
        if (!latest) return dialog.hide("npc-dialog");
        const error = message => {
          const note = byId("npc-text").querySelector(".smith-paid");
          note.textContent = paid + " " + message;
          note.setAttribute("role", "alert");
        };
        if (!smith.writable()) return error(syncError);
        editGear(latest.stash.inventory, latest.item, "skill-reroll").affixes[latest.index] = drawn;
        if (!smith.write(key, latest.stash)) return error(saveError);
        applyButton.disabled = true;
        dialog.hide("npc-dialog");
        smith.say(`${smith.bonus(expected)} → ${smith.bonus(latest.item)}`);
        smith.applied(latest.item);
      };
    });
    const payButton = byId("npc-options").querySelector("button.primary");
  }

  return {affixIndex, render, confirm};
}
