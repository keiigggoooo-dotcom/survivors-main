import { uiText } from "./standalone-ui-text.js";
// Practice has no entry in the expedition catalog, no save key and no resume path.
export const SKILL_TEST = "skill_test";
const duration = 300, interval = 30, picks = 15, totalHp = 50000000;    //修改了 500000 變成 50000000 高 DPS 角色才不會太快打完
const slots = {potion:"藥水", elixir:"萬能藥", blessing:"祝福", dish:"料理", deity:"神器"};
const aspects = {dmg:"傷害", cd:"冷卻縮減", count:"數量", targets:"目標數量", area:"範圍",
  reach:"射程", pierce:"穿透", speed:"速度", duration:"持續時間"};
const number = value => Math.round(value).toLocaleString(uiText("zh-TW"));
const clock = seconds => Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
// label 與 detail 使用時才翻譯，切換語言後才會更新。
const targets = {
  single:{count:1, monster:"poring", label:() => uiText("單體 · 1 隻"), detail:() => uiText("波利 · 共 ")},
  group:{count:40, monster:"poring", label:() => uiText("群體 · 40 隻"), detail:() => uiText("波利 · 共 ")},
  elite:{count:1, monster:"poring", elite:true, label:() => uiText("菁英波利 · 1 隻"), detail:() => uiText(" · 共 ")},
  mvp:{count:1, monster:"mastering", label:() => uiText("波利之王 MVP · 1 隻"), detail:() => uiText(" · 共 ")},
};
const targetOf = config => targets[config.target] ?? (config.count === 1 ? targets.single : targets.group);

export function practiceStage({map, bgm}, count) {
  if (count !== 1 && count !== 40) throw Error("Invalid target count");
  // preload：先載入波利之王的圖
  return {map, bgm, preload:["mastering"], runLength:duration, bosses:[], jobExp:0, charExp:0, mobExp:0,
    waves:[{from:0, to:duration, pool:["poring"], perSecond:0, maxAlive:count}]};
}

function chestValues(item) {
  const value = item.range[0];
  return Array(11).fill(item.unit ? Math.round(value) : value);
}

// Limit each roll to one candidate. This uses the same prerequisites, caps,
// composite upgrades and values as the normal skill without random retries.
export function practiceChoices(game, weapon = game.weapons[0]) {   // weapon：要抽卡的技能（普攻也可以）
  const candidates = new Set([...weapon.upgradeAspects(), ...weapon.effects.map(e => "effect:" + e.key)]);
  const old = game.upBanned.get(weapon.id);
  const choices = [];
  try {
    for (const key of candidates) {
      const blocked = new Set(candidates);
      blocked.delete(key);
      game.upBanned.set(weapon.id, blocked);
      const upgrade = weapon.rollTower(0, game);
      if (!upgrade) continue;
      const label = uiText(aspects[key]) ?? weapon.effects.find(e => "effect:" + e.key === key)?.label ?? key;
      choices.push({upgrade, label});
    }
  } finally {
    if (old) game.upBanned.set(weapon.id, old);
    else game.upBanned.delete(weapon.id);
  }
  return choices;
}

export function practiceBattle(Game, killEffects) {
  return class PracticeBattle extends Game {
    get isSkillTest() { return true; }
    snapshot() { throw Error("Practice battles cannot be saved"); }
    // Skills can request pickups outside the normal enemy death path.
    gainExp() {}
    collect() {}
    dropGem() {}
    dropPickup() {}
    dropMeat() {}
    spawnJewelPickup() {}
    tryOpenChest() {}
    zenyPayout() {}
    syncSkillDeity() {}
    hurtPlayer() {}
    losePlayerHp() {}

    prepare(config, items) {
      this.state = "levelup";
      this.localStageLoot = this.serverLoot = this.serverDrops = false;
      this.config = config;
      this.picks = [];
      this.total = 0;
      this.basicTotal = 0;   // 普攻造成的傷害，與技能分開統計
      this.bins = Array(duration / interval).fill(0);
      // 普攻選項：記下角色原本的普攻（依武器、附魔決定），重設時再用它建立普攻
      this.practiceBasicId = this.basicAttack;
      const basic = this.weapons.find(w => w.id === this.basicAttack);
      this.practiceBasicBase = basic && "base" in basic ? basic.base : undefined;
      if (config.basic === "only") {   // 測「普攻」：測試對象直接換成角色目前武器的普攻
        if (!this.practiceBasicId) throw Error("No basic attack");
        config.skill = this.practiceBasicId;
      }
      this.basicAttack = null;
      this.resetSkill();
      for (const [slot, id] of Object.entries(config.items)) {
        if (!Object.hasOwn(slots, slot) || items[id]?.slot !== slot) throw Error("Invalid practice item");
        this.runItems.grant({slot, item:id, vals:chestValues(items[id]), quality:0});
      }
      if (this.skillDeitySkills().includes(config.skill)) {
        this.runItems.grant({slot:"skill", item:config.skill, vals:[1,1,1], quality:0});
      }
      this.recomputeStats();
      this.hp = this.stats.maxHp;
    }

    resetSkill() {
      this.weapons = [];
      this.slots = [];
      const mode = this.practiceBasicId ? this.config.basic : "off";
      if (mode !== "only") this.addWeapon(this.config.skill);
      this.basicAttack = null;
      if (mode === "with" || mode === "only") {   // 普攻每次重新建立，「上一步」時升級才會正確退回
        this.basicAttack = this.practiceBasicId;
        this.addWeapon(this.basicAttack, false);
        if (this.practiceBasicBase !== undefined) this.weapons[this.weapons.length - 1].base = this.practiceBasicBase;
      }
      for (const pick of this.picks) (pick.basic ? this.practiceBasicWeapon() : this.weapons[0]).applyUpgrade(pick.upgrade);
      this.recomputeStats();
    }

    practiceBasicWeapon() {
      return this.basicAttack ? this.weapons.find(w => w.id === this.basicAttack) ?? null : null;
    }

    // 記下這一下是誰打的，用來把普攻傷害分開統計（中毒、燃燒等持續傷害算在技能）
    damageEnemy(enemy, amount, opts) {
      const prev = this.hitSrc;
      this.hitSrc = opts?.src;
      try { return super.damageEnemy(enemy, amount, opts); }
      finally { this.hitSrc = prev; }
    }

    spawn() {
      let alive = 0;
      for (const enemy of this.enemies) if (!enemy.dead) alive++;
      for (let i = alive; i < this.config.count; i++) {
        const angle = i * 2.4, distance = 96 + 13 * Math.sqrt(i);
        const x = this.player.x + Math.cos(angle) * distance;
        const y = this.player.y + Math.sin(angle) * distance;
        const [px, py] = this.walk?.nearestWalkable(x, y) ?? [x, y];
        const target = targetOf(this.config);
        const enemy = super.spawnEnemy(target.monster, 1, false, {x:px, y:py}, !!target.elite);
        if (!enemy) break;
        if (enemy.def.boss) {
          this.bossBrains.delete(enemy);   // 波利之王不放技能、不叫小怪
          enemy.tierFury = true;   // 視為已狂暴過：半血時不會進入無敵，DPS 才不會被打斷
        }
        enemy.maxHp = enemy.hp = totalHp / this.config.count;
        enemy.def = {...enemy.def, damage:0, exp:0};
        enemy.damage = 0;
      }
    }

    killEnemy(enemy, shatter = false) {
      if (enemy.killed) return;
      enemy.killed = true;
      if (!(this.timeStopUntil > this.time)) for (const effect of killEffects) effect(this, enemy);
      this.deathEffects(enemy, shatter);
      enemy.setState("dead");
      enemy.sprite.tint = 0xffffff;
      this.kills++;
    }

    recordHit(hp, amount) {
      const dealt = Math.min(hp, amount);
      if (this.state !== "playing" || !(dealt > 0)) return;
      this.total += dealt;
      if (this.config.basic === "with" && this.hitSrc && this.hitSrc === this.basicAttack) this.basicTotal += dealt;
      const bin = Math.min(this.bins.length - 1, Math.floor(this.time / interval));
      this.bins[bin] += dealt;
    }

    step(dt) {
      super.step(dt);
      if (this.state !== "playing") return;
      this.hp = this.stats.maxHp;
      if (this.time >= duration - 1e-7) {
        this.state = "levelup";
        this.releaseKeys();
        this.showResults();
      } else if (this.nextReadout <= this.time) {
        this.nextReadout = this.time + 0.2;
        this.updateReadout();
      }
    }
  };
}

function element(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}
function button(text, click, cls = "ro-btn") {
  const el = element("button", cls, text);
  el.type = "button";
  el.onclick = click;
  return el;
}
function panel(title, onEscape) {
  const root = element("div","overlay skill-test");
  const box = element("section","ro-window practice-window");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", title);
  const body = element("div","ro-body practice-body");
  const footer = element("div","btn-row pad practice-actions");
  box.append(element("div","ro-title",title),body,footer);
  root.append(box);
  document.body.append(root);
  const keys = event => {
    if (event.key === "Escape") {
      event.stopImmediatePropagation();
      if (event.type === "keydown" && !event.repeat) onEscape?.();
    }
  };
  window.addEventListener("keydown", keys, true);
  for (const type of ["keydown","keyup","keypress"]) root.addEventListener(type, e => e.stopPropagation());
  function close() {
    window.removeEventListener("keydown", keys, true);
    root.remove();
  }
  return {body,footer,close};
}

function skillTitle(catalog, id) {
  const row = element("span","practice-skill");
  const icon = element("img");
  icon.alt = "";
  icon.src = catalog.icon(id) || catalog.icon("sword_mastery");   // 普攻沒有圖示時用劍術修練的圖
  row.append(icon, element("b",null,catalog.translate(catalog.skills[id].name)));
  return row;
}

export function openPractice(catalog, launch) {
  const {skills, items, translate} = catalog;
  const {body, footer, close} = panel(uiText("技能測試場"), () => close());
  const config = {count:1, target:"single", items:{}};
  const columns = element("div","practice-columns");
  const left = element("div","practice-left");
  const search = element("input","practice-search");
  search.type = "search";
  search.placeholder = uiText("搜尋技能名稱");
  search.setAttribute("aria-label", search.placeholder);
  const list = element("div","practice-list");
  const selected = element("div","practice-selection",uiText("請選擇一個技能"));
  const go = button(uiText("開始選卡"), () => { close(); launch(config); }, "ro-btn primary");
  go.disabled = true;
  let current;
  const ids = Object.keys(skills).filter(id => {
    const skill = skills[id];
    // 輔助技能（影步、祝福、狂暴…）也列出來；普攻另外放在最上面
    return skill.kind === "weapon" && skill.create && !skill.tags?.includes("basic");
  }).sort((a,b) => translate(skills[a].name).localeCompare(translate(skills[b].name),"zh-TW"));
  const isBuff = id => !!skills[id].tags?.includes("buff");
  // 普攻：依角色目前的武器（短劍、弓、法杖…）與附魔，自動用對應的普攻
  config.basic = "off";
  let kind = null, withBasic = false;   // kind：目前選的是 basic（普攻）／buff（輔助技能）／skill（攻擊技能）
  const basicRow = button("", () => {
    current?.setAttribute("aria-pressed","false");
    current = basicRow;
    basicRow.setAttribute("aria-pressed","true");
    config.skill = undefined;
    kind = "basic";
    syncBasic();
    selected.replaceChildren(basicTitle());
    go.disabled = false;
  }, "practice-option");
  function basicTitle() {
    const row = element("span","practice-skill");
    const icon = element("img");
    icon.alt = "";
    icon.src = catalog.icon("sword_mastery");   // 普攻本身沒有圖示，借用劍術修練的圖
    row.append(icon, element("b",null,uiText("普攻")), element("small","practice-tag",uiText("依目前武器")));
    return row;
  }
  basicRow.dataset.skill = "basic";
  basicRow.dataset.search = "普通攻擊 attack";
  basicRow.setAttribute("aria-pressed","false");
  basicRow.append(basicTitle());
  list.append(basicRow);
  for (const id of ids) {
    const row = button("", () => {
      current?.setAttribute("aria-pressed","false");
      current = row;
      row.setAttribute("aria-pressed","true");
      config.skill = id;
      kind = isBuff(id) ? "buff" : "skill";
      syncBasic();
      selected.replaceChildren(skillTitle(catalog,id));
      go.disabled = false;
    }, "practice-option");
    row.dataset.skill = id;
    row.setAttribute("aria-pressed","false");
    const title = skillTitle(catalog,id);
    if (isBuff(id)) title.append(element("small","practice-tag",uiText("輔助＋普攻")));
    row.append(title);
    list.append(row);
  }
  const empty = element("p","practice-note",uiText("找不到符合的技能"));
  empty.hidden = true;
  search.oninput = () => {
    const term = search.value.toLowerCase().trim();
    for (const row of list.children) row.hidden = ![row.textContent, row.dataset.skill, row.dataset.search].join(" ").toLowerCase().includes(term);
    empty.hidden = !!list.querySelector("button:not([hidden])");
    list.scrollTop = 0;
  };
  left.append(search,list,empty);
  const right = element("div","practice-settings");
  const modes = element("div","practice-modes");
  for (const [id, target] of Object.entries(targets)) {
    const {count} = target;
    const mode = button(target.label(), () => {
      config.count = count;
      config.target = id;
      for (const el of modes.children) el.setAttribute("aria-pressed", String(el === mode));
    });
    mode.dataset.target = id;
    if (target === targets.single || target === targets.group) mode.dataset.count = count;
    mode.setAttribute("aria-pressed", String(id === config.target));
    mode.append(element("small", null, uiText("每隻 ") + number(totalHp / count) + " HP"));
    modes.append(mode);
  }
  // 「加入普攻」開關：攻擊技能可自己開關；輔助技能大多沒有傷害，固定加入；選「普攻」時不用這個開關
  const basicLabel = element("span", null, uiText("加入普攻：關"));
  const basicNote = element("small");
  const basicToggle = button("", () => { withBasic = !withBasic; syncBasic(); }, "ro-btn practice-basic");
  basicToggle.append(basicLabel, basicNote);
  function syncBasic() {
    config.basic = kind === "basic" ? "only" : kind === "buff" || withBasic ? "with" : "off";
    basicToggle.hidden = kind === "basic";
    basicToggle.disabled = kind === "buff";
    basicToggle.setAttribute("aria-pressed", String(config.basic === "with"));
    basicLabel.textContent = config.basic === "with" ? uiText("加入普攻：開") : uiText("加入普攻：關");
    basicNote.textContent = kind === "buff" ? uiText("輔助技能固定加入普攻") : uiText("普攻一起打，卡片可分給普攻，傷害分開列出");
  }
  syncBasic();
  const basicBox = element("div","practice-basic-row");
  basicBox.append(basicToggle);
  right.append(selected, modes, basicBox, element("h3",null,uiText("寶箱道具 · 普通品質 +10")));
  for (const [slot,source] of Object.entries(slots)) {
    const label = uiText(source);
    const row = element("label","practice-item");
    const select = element("select");
    select.name = slot;
    select.add(new Option(uiText("不裝備"), ""));
    for (const [id,item] of Object.entries(items)) {
      if (item.slot === slot) select.add(new Option(translate(item.name), id));
    }
    const effect = element("small");
    select.onchange = () => {
      if (!select.value) {
        delete config.items[slot];
        effect.textContent = "";
        return;
      }
      config.items[slot] = select.value;
      const item = items[select.value];
      effect.textContent = catalog.itemText(item, chestValues(item)).replace(/<[^>]*>/g,"");
    };
    row.append(element("b",null,label),select,effect);
    right.append(row);
  }
  right.append(element("p","practice-note",uiText("沿用角色裝備與天賦。選擇 15 張普通升級卡後，對不攻擊的波利測試 5 分鐘。有專屬神祇的技能自動獲得神祇 +2。")), element("p","practice-note",uiText("選「普攻」會測試目前武器的普攻。開啟「加入普攻」後，15 張卡可分給技能或普攻，傷害分開列出。輔助技能固定加入普攻。中毒、流血、燃燒等持續傷害都算在技能。")),
    element("p","practice-note",uiText("菁英波利會套用「對菁英」的加成。波利之王是 MVP，會套用「對頭目」的加成與部分技能對頭目的減傷，體積也比波利大，更容易被範圍攻擊打中。兩隻都不會攻擊。")));
  columns.append(left,right);
  body.append(columns);
  footer.append(element("span","practice-note",uiText("不存檔、不同步、無經驗與掉寶")),button(uiText("取消"), close),go);
  return close;
}

export function mountPractice(game, catalog, exit) {
  const {skill, items} = game.config;
  const target = targetOf(game.config);
  const name = catalog.translate(catalog.skills[skill].name);
  const cardPicks = game.picks;
  const readout = element("div", "practice-readout");
  let modal;
  game.cleanup.push(() => { modal?.close(); readout.remove(); });
  game.updateReadout = () => {
    readout.textContent = [clock(Math.ceil(duration - game.time)), uiText("總傷害 ") + number(game.total),
      "DPS " + number(game.total / Math.max(1,game.time)),
      ...(game.config.basic === "with" ? [uiText("（普攻 {0}）", number(game.basicTotal))] : []), uiText("擊殺 ") + game.kills].join("　");
  };
  function summary() {
    const tally = new Map();
    for (const {label} of cardPicks) tally.set(label, (tally.get(label) ?? 0) + 1);
    return [...tally].map(([key,n]) => key + " ×" + n).join("、");
  }
  function choose() {
    modal?.close();
    // 卡片分組：技能一組，加入普攻時再加一組（只測普攻時，第一組就是普攻）
    const mode = game.config.basic;
    const basicWeapon = mode === "with" ? game.practiceBasicWeapon() : null;
    const groups = cardPicks.length < picks ? [[game.weapons[0], mode === "only"], ...(basicWeapon ? [[basicWeapon, true]] : [])]
      .map(([weapon, basic]) => ({weapon, basic, choices:practiceChoices(game, weapon)})).filter(g => g.choices.length) : [];
    // 普攻卡片的說明文字要用普攻的數值來算
    const asBasic = Object.create(game, {config:{value:{...game.config, skill:game.basicAttack}}});
    if (!groups.length) {
      game.releaseKeys();
      game.nextReadout = 0;
      game.state = "playing";
      document.body.append(readout);
      game.updateReadout();
      return;
    }
    modal = panel(uiText("選擇升級卡　") + (cardPicks.length + 1) + " / " + picks, exit);
    const sections = [];
    for (const {weapon, basic, choices} of groups) {
      const options = element("div","practice-cards");
      for (const {upgrade, label} of choices) {
        const text = basic ? uiText("普攻・{0}", catalog.translate(label)) : catalog.translate(label);
        const card = button("", () => {
          weapon.applyUpgrade(upgrade);
          cardPicks.push({label:text, upgrade, basic});
          game.recomputeStats();
          choose();
        }, "practice-card");
        card.append(element("small",null,basic ? uiText("普通 · 普攻") : uiText("普通")),element("strong",null,text),
          element("span",null,catalog.cardText(basic ? asBasic : game,upgrade)));
        options.append(card);
      }
      if (groups.length > 1) sections.push(element("h3",null,basic ? uiText("普攻升級") : uiText("技能升級")));
      sections.push(options);
    }
    const undo = button(uiText("上一步"), () => { cardPicks.pop(); game.resetSkill(); choose(); });
    undo.disabled = !cardPicks.length;
    modal.body.append(skillTitle(catalog,skill), ...sections, element("p","practice-note",summary() || uiText("每次選擇一張卡，選好後自動開始測試。")));
    modal.footer.append(button(uiText("放棄並返回廣場"),() => exit()),undo);
  }
  game.showResults = () => {
    readout.remove();
    modal = panel(uiText("技能測試結果"), exit);
    const metrics = {[uiText("總傷害")]:game.total, DPS:game.total / duration, [uiText("擊殺")]:game.kills};
    if (game.config.basic === "with") {   // 另外列出技能和普攻各自的傷害與 DPS
      const skillTotal = game.total - game.basicTotal;
      Object.assign(metrics, {[uiText("技能傷害")]:skillTotal, [uiText("技能 DPS")]:skillTotal / duration,
        [uiText("普攻傷害")]:game.basicTotal, [uiText("普攻 DPS")]:game.basicTotal / duration});
    }
    const stats = element("div","practice-stats");
    for (const [key,value] of Object.entries(metrics)) {
      const metric = element("div",null,key);
      metric.append(element("strong",null,number(value)));
      stats.append(metric);
    }
    const graph = element("div","practice-graph");
    const max = Math.max(1,...game.bins);
    game.bins.forEach((value,i) => {
      const col = element("div");
      col.title = i*interval + "–" + (i+1)*interval + uiText(" 秒　") + number(value);
      col.setAttribute("aria-label",col.title);
      const bar = element("i");
      bar.style.height = (value / max * 78) + "%";
      col.append(bar,element("small",null,String((i+1)*interval)));
      graph.append(col);
    });
    const gear = Object.values(items).map(id => catalog.translate(catalog.items[id].name) + " +10");
    if (game.runItems.deityLevel(skill)) gear.push(uiText("技能神祇 +2"));
    const desc = target.label() + target.detail() + number(totalHp) + uiText(" HP · 5 分鐘") +
      ({with:uiText(" · 搭配普攻"), only:uiText(" · 普攻")}[game.config.basic] ?? "");
    const info = [uiText("升級卡　") + (summary() || uiText("無")),uiText("寶箱　") + (gear.join("、") || uiText("無"))];
    const text = [uiText("【技能測試】") + name + "　" + desc, ...info,
      ...Object.entries(metrics).map(([k,v]) => k + " " + number(v)), uiText("每 30 秒傷害　") + game.bins.map(number).join(" / ")].join("\n");
    const copy = button(uiText("複製結果"), async () => {
      try {
        await navigator.clipboard.writeText(text);
        copy.textContent = uiText("已複製");
      } catch {
        const area = element("textarea");
        area.readOnly = true;
        area.value = text;
        modal.body.append(area);
        area.select();
        copy.textContent = uiText("請手動複製");
        copy.disabled = true;
      }
    }, "ro-btn primary");
    modal.body.append(skillTitle(catalog,skill),element("p","practice-note",desc),stats,
      element("h3",null,uiText("每 30 秒傷害")),graph,...info.map(line => element("p","practice-note",line)));
    modal.footer.append(button(uiText("返回廣場"), () => exit()),button(uiText("再測一次"), () => exit(true)),copy);
  };
  choose();
}
