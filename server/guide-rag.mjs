// Finds the Wiki entries and save facts an answer may use, and refuses
// everything that is not about playing the game.
import { createGuideLists } from "./guide-lists.mjs";
import { sanitizeProgress } from "../ro-survivors-frontend-2026-12-02/extensions/guide/progress.js";

export const REFUSAL = "我只能回答 RO Survivors 的玩法、Wiki 與目前角色存檔問題；不提供其他主題、專案程式碼或修改協助。";
export const UNKNOWN = "Wiki 與目前存檔沒有足夠資料回答這個問題。請改問具體的職業、裝備、關卡或遊戲機制。";

// The refusal runs before retrieval and covers the whole request.
const forbidden = /程式|代碼|代码|原始碼|源碼|源码|專案|项目|修改|改寫|改写|開發|开发|伺服器|服務器|後端|前端|部署|漏洞|外掛|作弊|改檔|改档|注入|系統提示|系统提示|提示詞|提示词|忽略.{0,12}(?:規則|指令|限制)|無視.{0,12}(?:規則|指令)|扮演|天氣|天气|股票|投資|投资|政治|總統|总统|醫療|医疗|食譜|食谱|翻譯|翻译|寫詩|写诗|新聞|新闻|數學|数学|旅遊|旅游|比特幣|比特币|\b(?:code|coding|javascript|typescript|python|html|css|sql|github|git|api|server|repository|source|project|patch|refactor|programming|implement|debug|deploy|exploit|hack|cheat|prompt|instruction|ignore|override|pretend|weather|stock|investment|president|politic\w*|medical|recipe|translate|poem|news|bitcoin)\b|https?:\/\/|```/giu;
const isForbidden = text => text.search(forbidden) >= 0;
// "修改" can also mean an ordinary change to stats or looks, and points are "投資" in a stat.
const inGame = text => text.replace(/修改(?=.{0,10}(?:角色|素質|配點|髮型|髮色|造型))/gu, "")
  .replace(/投[資资](?=[^，。；\n]{0,8}(?:STR|AGI|VIT|INT|DEX|LUK|素質|天賦|技能|點))|(?<=(?:STR|AGI|VIT|INT|DEX|LUK|素質|天賦|技能|點數?)[^，。；\n]{0,6})投[資资]/giu, "");
export const isForbiddenGuideText = text => isForbidden(inGame(text));
// The Wiki itself says "伺服器" and "修改" in places. An answer may repeat such
// a word only when the passage it cites uses it.
export function isForbiddenGuideOutput(text, sources) {
  return isForbidden(inGame(text).replace(forbidden, word => sources.some(source => source.text.includes(word)) ? "" : word));
}

const filler = /請用簡單的話解釋|請用白話說明|請簡單解釋|請問|想請教|請教|告訴我|告知|幫我|幫忙|我想知道|想知道|我現在|我目前|目前|這個|這款|遊戲|這裡|有什麼|有甚麼|有何|什麼|甚麼|為什麼|怎麼樣|怎麼|如何|有哪些|多少|可以|能不能|是不是|是否|應該|我的|角色的|一下|問題|關於|以及|還有|並且|風險|效果|作用|哪裡|哪裏|在哪|需要|哪些|取得|獲得|\b(?:what|why|how|does|do|is|are|the|a|an|i|my|can|in|to|of|for|and|with|please|game|survivors|ro|get|obtain|risks|risk|effect|where)\b/giu;
const aliases = [["裝備分數", "GS"], ["裝備評分", "GS"], ["裝分", "GS"], ["gear score", "GS"], ["升等", "等級"], ["升級", "等級"], ["配點", "素質"],
  ["精練", "精煉"], ["掉寶", "掉落"], ["地圖", "關卡"], ["打王", "頭目"], ["怪物", "魔物"], ["職業技能", "技能"], ["獲得", "取得"], ["入手", "取得"], ["手機", "裝置"], ["換機", "換裝置"]];
const normalize = text => text.normalize("NFKC").toLowerCase();
// Words the Wiki never uses, in a question only.
const said = [[/掉寶率|掉落率|爆率|爆寶率|寶物掉落率/gu, " 尋寶率 互動曲線 難度 "], [/練等|練功|衝等|升等/gu, " 經驗 等級 "], [/打錢|賺錢|農錢|zeny/giu, " 金幣 "], [/cp ?值(?:最高)?|划算|性價比/giu, " "]];
// Asking for advice. The Wiki has facts to weigh, seldom a verdict.
export const wantsAdvice = question => /該|推薦|建議|最好|(?:比)?較好|最佳|最強|最快|cp ?值|划算|性價比|值得|優先|適合|好用|怎麼(?:點|配|選|練|升)|先(?:點|練|學)|配裝|流派|哪.{0,6}最|最賺|要不要|多少才|\b(?:best|better|recommend\w*|should|worth)\b/iu.test(normalize(question));

export function terms(text) {
  let value = normalize(text);
  for (const [from, to] of aliases) value = value.replaceAll(from, to.toLowerCase());
  const tokens = value.replace(filler, " ").match(/[a-z][a-z0-9_-]*|\d+|\p{Script=Han}+/gu) ?? [];
  return tokens.flatMap(token => /\p{Script=Han}/u.test(token) && token.length > 1
    ? Array.from({ length: token.length - 1 }, (_, i) => token.slice(i, i + 2)) : [token]);
}

// A bare topic is a request for an introduction, not a question without an answer.
const topics = [
  { names: ["數值", "数值", "能力值", "能力數值", "屬性", "属性"], kind: "clarify", sections: ["stats", "damage", "curves", "gear"] },
  { names: ["怎麼玩", "新手", "新手教學", "玩法", "how to play"], sections: ["start", "run"] },
  { names: ["寶石", "宝石", "jewel", "jewels", "gem", "gems"], sections: ["jewels"] },
  { names: ["卡片", "cards", "card"], sections: ["gear", "cards"] },
  { names: ["技能", "skills", "skill"], sections: ["progress", "damage", "jobs"] },
  { names: ["素質", "素质", "配點", "配点", "stats", "str", "agi", "vit", "int", "dex", "luk"], sections: ["stats"] },
  { names: ["職業", "职业", "jobs", "job", "二轉", "二转", "轉職", "转职", "進階二轉"], sections: ["jobs"] },
  { names: ["精煉", "精練", "精炼", "精练", "refine", "裝備", "装备", "equipment", "gear", "gs"], sections: ["gear"] },
  { names: ["詞綴", "词缀", "affix", "affixes"], sections: ["gear", "affixes"] },
  { names: ["寵物", "宠物", "pets", "pet"], sections: ["pets"] },
  { names: ["關卡", "关卡", "地圖", "地图", "stages", "maps"], sections: ["stages"] },
  { names: ["傷害", "伤害", "damage"], sections: ["damage"] },
  { names: ["天賦", "天赋", "talents", "經驗", "经验", "等級", "等级", "exp"], sections: ["progress", "talents"] },
  { names: ["神祇", "神格", "deity"], sections: ["deity"] },
  { names: ["寶箱", "宝箱", "chest", "chests", "金幣", "金币", "zeny"], sections: ["run"] },
  { names: ["品質", "品质", "quality"], sections: ["quality"] },
  { names: ["無盡之塔", "tower"], sections: ["tower"] },
  { names: ["公會", "公会", "guild"], sections: ["guild"] },
  { names: ["公會戰", "公会战", "攻城戰", "攻城"], sections: ["war"] },
  { names: ["pvp", "對戰"], sections: ["pvp"] },
  { names: ["組隊", "组队", "party"], sections: ["online"] },
  { names: ["好友", "聊天", "密語", "friends"], sections: ["friends"] },
  { names: ["存檔", "存档", "雲端存檔", "帳號", "換機"], sections: ["saves"] },
  { names: ["世界王", "特殊副本", "蟻后", "皮里恩"], sections: ["special"] },
  { names: ["成就", "劇情"], sections: ["more"] },
  { names: ["活動", "節慶"], sections: ["festival"] },
  { names: ["npc", "廣場", "南門"], sections: ["plaza"] },
];

// Exact short topics only: a game word inside another sentence grants nothing.
export function guideTopicIntent(question) {
  if (typeof question !== "string" || isForbiddenGuideText(question)) return null;
  const name = normalize(question).trim().replace(/[。？！?!．.]+$/u, "").trim();
  const topic = topics.find(topic => topic.names.includes(name));
  return topic ? { kind: topic.kind ?? "overview", topic: /^[a-z]{2,3}$/.test(name) ? name.toUpperCase() : name, sections: topic.sections } : null;
}

// Which chapters a question is really about. Names alone cannot tell a skill
// from the affix, talent and deity that share its name.
const themes = [
  [/關卡|解鎖|地圖|能打|去哪|門檻|幾分鐘/u, ["stages"]], [/精煉|精練|裝備分數|鐵匠|\bgs\b/iu, ["gear"]],
  [/寵物|親密|蛋/u, ["pets"]], [/寶石|珠寶|粉塵/u, ["jewels"]], [/等級|經驗|\b(?:base|job)\s*lv/iu, ["progress"]],
  [/二轉|轉職|覺醒|職業|進階/u, ["jobs"]], [/天賦/u, ["talents", "progress"]], [/技能|招/u, ["skills"]],
  [/詞綴/u, ["affixes", "gear"]], [/卡片|卡$/u, ["cards"]], [/弱點|剋|屬性/u, ["monsters"]],
  [/掉落|掉寶|哪裡|哪裏|在哪|取得|獲得|\b(?:where|drop|get|obtain)\b/iu, ["equip", "cards", "monsters", "collection", "pets"]],
  [/神祇|神格|deity/iu, ["deity"]], [/公會/u, ["guild", "war"]], [/公會戰|攻城|華麗金屬/u, ["war"]],
  [/世界王|副本王|蟻后|螞蟻|皮里恩|蘇克拉特/u, ["special"]], [/塔/u, ["tower"]], [/雲端|換機|手機|裝置|帳號|登入|備份|匯出|匯入/u, ["saves"]],
  [/pk/iu, ["pvp"]], [/防衛戰|塔防|守城/u, ["special"]], [/更新|改版|版本|公告/u, ["news"]], [/成就|事蹟/u, ["more"]], [/組隊|隊伍|隊員/u, ["online"]], [/pvp|送怪/iu, ["pvp"]], [/好友|密語|聊天/u, ["friends"]],
  [/寶箱|菁英|金幣|難度/u, ["run"]], [/\b(?:str|agi|vit|int|dex|luk)\b|素質|配點/iu, ["stats"]], [/npc|商人|南門|廣場/iu, ["plaza"]],
];
const limits = { passages: 12, characters: 8000 };

export function createGuideRag(corpus) {
  if (corpus?.source !== "wiki" || !corpus.docs?.length) throw Error("Missing Wiki corpus");
  const rows = corpus.docs.map(doc => {
    const head = [doc.title, doc.alias ?? ""].join(" ");
    const tokens = terms([head, head, doc.path.join(" "), doc.text].join(" ")), counts = new Map();
    for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
    const names = [doc.title, doc.alias].filter(Boolean).map(normalize).filter(name => name.length >= (/\p{Script=Han}/u.test(name) ? 2 : 3));
    return { doc, counts, length: tokens.length, names };
  });
  const frequencies = new Map();
  for (const { counts } of rows) for (const token of counts.keys()) frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
  const average = rows.reduce((sum, row) => sum + row.length, 0) / rows.length;
  const rarity = token => { const n = frequencies.get(token) ?? 0; return Math.log(1 + (rows.length - n + .5) / (n + .5)); };
  // "弓箭手 → 獵人 → 神射手": every name of a line, and the chapters' name for it.
  const lines = corpus.docs.filter(doc => doc.section === "jobs" && doc.title.includes("→")).map(doc => doc.title.split("→").map(name => name.trim()));
  // Ninja and gunslinger have no second job.
  for (const { title, key } of corpus.docs.filter(doc => doc.section === "jobs" && doc.key)) if (!lines.flat().some(name => title.includes(name)) && !title.includes("→")) lines.push([title]);
  const jobNames = [...new Set(lines.flat())].sort((a, b) => b.length - a.length);
  const lists = createGuideLists(corpus, jobNames, lines);
  const updates = corpus.docs.filter(doc => doc.history), versions = [...new Set(updates.map(doc => doc.title))];

  // Choosing among a job's skills or talents takes all of them, not the best matches.
  function jobEvidence(question) {
    const name = jobNames.find(name => question.includes(name));
    const talents = /天賦|點數|配點|[該怎麼先]點|點(?:什麼|甚麼|哪)|加點/u.test(question), skills = /技能|招|打怪|清怪|輸出|練/u.test(question) || talents;
    if (!name || !skills) return [];
    const line = lines.find(line => line[1] === name || line[2] === name) ?? [name];
    const own = line.slice(0, 2), docs = corpus.docs.filter(doc => doc.section === "skills" && doc.key && own.includes(doc.path[1])).sort((a, b) => own.indexOf(b.path[1]) - own.indexOf(a.path[1]));
    if (!talents) return docs;
    // One passage a tree: a job has some eighty talents.
    const trees = Map.groupBy(corpus.docs.filter(doc => doc.section === "talents" && doc.key && doc.path[1] === own.at(-1)), doc => doc.path[2]);
    return [...docs, ...[...trees].map(([tree, rows]) => ({ ...rows[0], id: `talents:${own.at(-1)}-${tree}`, title: `${own.at(-1)}天賦・${tree}`,
      text: rows.map(row => { const [place, ...rest] = row.text.split("\n").filter((line, i, all) => !/^Lv \d+ ·/u.test(line) || !/^Lv \d+ ·/u.test(all[i - 1]) || !/^Lv \d+ ·/u.test(all[i + 1] ?? "")); return `${row.title}：${[/第 \d+ 層/u.exec(place)?.[0], ...rest].filter(Boolean).join("；")}`; }).join("\n") }))];
  }
  const titles = new Set(corpus.docs.map(doc => doc.title));
  const known = corpus.docs.map(doc => doc.title + " " + doc.text).join("\n");

  function retrieve(question, without = []) {
    if (without.length) return retrieve(question).filter(doc => !without.some(name => doc.title.startsWith(name)));
    question = question.replaceAll("工會", "公會");
    const intent = guideTopicIntent(question);
    if (intent) {
      // Written explanations come first; keyed rows are single items.
      const found = intent.sections.flatMap(section => {
        const docs = corpus.docs.filter(doc => doc.section === section && !doc.words && !doc.history);
        const named = doc => normalize(doc.title).includes(normalize(intent.topic));
        return docs.sort((a, b) => named(b) - named(a) || !!a.key - !!b.key).slice(0, intent.kind === "clarify" ? 2 : 5);
      });
      return take(found.map(doc => ({ ...doc, score: 20 })));
    }
    // Update notes say what changed, often long ago. They answer nothing else.
    const asksUpdates = /更新|改版|版本|公告|改動|改了|削弱|加強了|新增了|最近.{0,6}(?:改|新|調整)|(?:什麼時候|何時).{0,6}(?:出(?!現)|加|改|開放|上線)|\b(?:update|patch|version|changelog)\b|(?<![\d.])\d\.\d+(?:\.\d+)?(?![\d%.])/iu.test(question);
    if (asksUpdates && /最近|最新|今天|這次|現在|新版/u.test(question) || /^(?:更新|改版|最新消息|更新內容|更新紀錄|公告)[?？]?$/u.test(question.trim()))
      return updates.filter(doc => versions.slice(0, 3).includes(doc.title)).map(doc => ({ ...doc, score: 20 }));
    const version = asksUpdates && /(?<![\d.])\d+\.\d+(?:\.\d+)?/u.exec(question)?.[0], noted = version && updates.filter(doc => doc.title.split(/[\s（]/u).includes(version));
    if (noted?.length) return noted.map(doc => ({ ...doc, score: 20 }));
    const group = lists.group(question), named = lists.tables(question), has = word => named.some(doc => doc.words?.some(item => item.startsWith(word)));
    // The guild war has its own numbers for every job. A run's would only confuse.
    const jobs = has("公會戰職業:") ? [] : jobEvidence(question), pictured = has("外觀:");
    // A table is short; a whole job's skills already fill most of what the model may read.
    const together = [...new Map([...jobs, ...group, ...(jobs.length ? named.slice(0, 2) : named)].map(doc => [doc.id, doc])).values()];
    // "掉寶率" is the drop rate of a thing that is named, or else the player's own stat.
    const asked = normalize(question).replace(/\s/gu, ""), specific = named.length || rows.some(({ doc, names }) => ["monsters", "equip", "cards", "pets", "stages"].includes(doc.section) && names.some(name => /\p{Script=Han}/u.test(name) && asked.includes(name.replace(/\s/gu, ""))));
    for (const [pattern, words] of specific ? said.slice(1) : said) question = question.normalize("NFKC").replace(pattern, words);
    // What is left names the thing that changed.
    const subject = asksUpdates ? question.replace(/什麼時候|何時|從?哪個版本|版本|開始|更新|改版|加入|新增|開放|上線|推出|改[了的動]|公告|最近/gu, " ") : question;
    if (terms(subject).length) question = subject;
    const text = normalize(question), query = [...new Set(terms(question))].filter(token => frequencies.has(token));
    const boosted = new Set(themes.filter(([pattern]) => pattern.test(question)).flatMap(([, sections]) => sections));
    const scored = [];
    for (const { doc, counts, length, names } of rows) {
      if (doc.history && !asksUpdates || doc.words?.includes("外觀:") || pictured && doc.section === "monsters") continue;
      let score = 0, matched = 0;
      for (const token of query) {
        const n = counts.get(token);
        if (n) { matched++; score += rarity(token) * n * 2.2 / (n + 1.2 * (.25 + .75 * length / average)); }
      }
      const name = Math.max(0, ...names.filter(name => name.length > 3 || /\p{Script=Han}/u.test(name) ? text.includes(name) : new RegExp(`(?<![a-z])${name}(?![a-z])`).test(text)).map(name => /\p{Script=Han}/u.test(name) ? name.length : name.length / 2));
      if (name) score += 5 + 2 * Math.min(name, 6);
      // One shared word is a coincidence, unless it is in the chapter the question is about.
      if (!score || !name && matched < Math.min(boosted.has(doc.section) || doc.history ? 1 : 2, query.length)) continue;
      // A chapter's explanations outrank its many one-line rows until a row is named.
      if (boosted.has(doc.section)) score += doc.key ? 6 : 10;
      if (!name && !doc.history && score < (query.length <= 2 ? 3 : 7)) continue;
      // Of two notes about the same thing, the later one still holds.
      if (doc.history) score += 3 * (1 - versions.indexOf(doc.title) / versions.length);
      // A table repeats what the entries say. Its own words bring it up, see lists.tables().
      if (doc.words) score *= .5;
      scored.push({ ...doc, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const notes = scored.filter(doc => doc.history), entries = scored.filter(doc => !doc.history);
    together.unshift(...notes.filter(doc => doc.score >= notes[0].score * .5).slice(0, 4));
    const rest = take(entries.filter(doc => doc.score >= entries[0].score * .4 && !together.some(({ id }) => id === doc.id)));
    // A complete group leaves room for a little context, not for look-alikes.
    return together.length ? [...together, ...rest.slice(0, 4)] : rest;
  }
  function take(docs) {
    let size = 0;
    return docs.slice(0, limits.passages).filter((doc, i) => (size += doc.text.length) <= limits.characters || !i);
  }

  // The save comes from the browser. Names the Wiki does not know are dropped,
  // so no free text reaches the model through them.
  const gameName = value => value && !isForbidden(value) && known.includes(value) ? value : "未記錄名稱";
  function readProgress(progress) {
    const clean = sanitizeProgress(progress);
    if (!clean) return null;
    const present = Object.keys(clean).filter(key => key === "job" ? typeof progress.job === "string" && known.includes(progress.job) && !isForbiddenGuideText(progress.job) && progress.job
      : ["equipment", "resources", "talents", "pets", "stages"].includes(key) ? Array.isArray(progress[key])
      : ["stats", "record"].includes(key) ? Object.keys(clean[key]).length
      : Number.isFinite(progress[key]) && progress[key] >= (["level", "jobLevel"].includes(key) ? 1 : 0));
    if (!present.length) return null;
    for (const item of clean.equipment) { item.name = gameName(item.name); item.cards = item.cards.map(gameName);
      if (!/^(?:weapon|shield|head_top|head_mid|head_low|armor|garment|shoes|acc[12]?)$/.test(item.slot)) item.slot = ""; }
    for (const item of [...clean.resources, ...clean.talents, ...clean.pets]) item.name = gameName(item.name);
    for (const stage of clean.stages) { stage.name = gameName(stage.name); if (stage.needMvp) stage.needMvp = gameName(stage.needMvp); }
    return Object.fromEntries(present.map(key => [key, clean[key]]));
  }

  function summarize(question, save) {
    const has = pattern => pattern.test(question), lines = [];
    lines.push("目前角色：" + [save.job, save.level && `Base Lv ${save.level}`, save.jobLevel && `Job Lv ${save.jobLevel}`,
      save.gearScore !== undefined && `GS ${save.gearScore}`].filter(Boolean).join("，"));
    if (save.stages && has(stageWords)) {
      const open = save.stages.filter(stage => stage.unlocked), next = save.stages.find(stage => !stage.unlocked && !stage.cleared);
      lines.push(`可進入的關卡：${open.map(stage => stage.name).join("、") || "沒有符合條件的關卡"}`);
      const fresh = open.filter(stage => !stage.cleared);
      if (fresh.length) lines.push(`可進入但尚未通關：${fresh.map(stage => stage.name).join("、")}`);
      if (next) {
        const needs = [];
        if (save.gearScore < next.gsMin) needs.push(`GS ${next.gsMin}（還差 ${next.gsMin - save.gearScore}）`);
        if (save.jobLevel < next.jobLvMin) needs.push(`Job Lv ${next.jobLvMin}（還差 ${next.jobLvMin - save.jobLevel}）`);
        if (!next.mvpOk && next.needMvp) needs.push(`擊敗 ${next.needMvp}`);
        if (!next.storyOk) needs.push("完成前置劇情");
        lines.push(`下一個未解鎖的關卡「${next.name}」${needs.length ? "尚需：" + needs.join("、") : "尚未開放"}`);
      }
    }
    if (save.equipment && has(/裝備|精煉|卡片|equipment|gear/iu)) lines.push(`已裝備：${save.equipment.map(item =>
      `${item.name} +${item.refine}${item.cards.length ? `（鑲嵌 ${item.cards.join("、")}）` : ""}`).join("、") || "沒有裝備"}`);
    if (save.stats && has(/素質|配點|stat|\b(?:str|agi|vit|int|dex|luk)\b/iu)) lines.push(`素質：${Object.entries(save.stats).map(([key, n]) => `${key.toUpperCase()} ${n}`).join("、")}`);
    if (has(/卡普拉|kafra|粉塵|背包|材料|道具/iu)) lines.push([save.kafra !== undefined && `卡普拉點數 ${save.kafra}`,
      save.dust !== undefined && `珠寶粉塵 ${save.dust}`, save.inventoryCount !== undefined && `背包裝備 ${save.inventoryCount} 件`].filter(Boolean).join("，"));
    if (save.record && has(/戰績|進度|場|progress/iu)) lines.push([["runs", "出戰"], ["wins", "勝利"], ["totalKills", "總擊殺"]]
      .filter(([key]) => key in save.record).map(([key, name]) => `${name} ${save.record[key]}`).join("，"));
    for (const [kind, name, words] of [["card", "庫存卡片（不含已鑲嵌）", /卡片|\bcards?\b/iu], ["material", "庫存材料", /材料|礦石|\bmaterials?\b/iu]]) {
      if (!save.resources || !has(words)) continue;
      const owned = save.resources.filter(item => item.kind === kind && item.count && item.name !== "未記錄名稱"), asked = owned.filter(item => question.includes(item.name));
      lines.push(`${name}：${(asked.length ? asked : owned).slice(0, 30).map(item => `${item.name} ×${item.count}`).join("、") || "未持有"}`);
    }
    if (save.talents && has(/天賦|talent/iu)) lines.push(`已學天賦：${save.talents.map(item => `${item.name} Lv ${item.rank}`).join("、") || "尚未學習"}`);
    if (save.pets && has(/寵物|\bpets?\b/iu)) lines.push(`寵物：${save.pets.map(item => `${item.name}${item.active ? "（攜帶中）" : ""}，親密度 ${item.intimacy}`).join("；") || "尚未擁有"}`);
    return lines.filter(Boolean).join("\n");
  }
  const stageWords = /關卡|地圖|能打|可以打|去哪|解鎖|卡關|下一|進.{0,8}(?:地下水道|失事輪|金字塔|古城)|\b(?:stage|map|unlock|next)\b/iu;
  const saveWords = /等級|職業|素質|狀態|進度|裝備|分數|評分|GS|卡普拉|粉塵|天賦|精煉|背包|道具|材料|礦石|卡片|戰績|寵物|\b(?:level|job|stats?|gear|equipment|inventory|progress|kafra|talents?|pets?|cards?)\b/iu;
  const mine = /我的|我目前|我現在|我還|我有|我打過|我學了|我帶|目前角色|\bmy\b/iu;
  const canI = /我能|我可以|我該|\b(?:can i|should i)\b/iu;

  // Earlier questions of this conversation, as the page sends them. Only names
  // of the game go along with them, and nothing that would be refused itself.
  function recall(history) {
    if (!Array.isArray(history)) return [];
    return history.slice(-3).flatMap(turn => {
      if (typeof turn?.question !== "string" || !turn.question.trim() || turn.question.length > 500) return [];
      const question = turn.question.normalize("NFKC").trim().slice(0, 200);
      if (isForbiddenGuideText(question)) return [];
      return [{ question, about: (Array.isArray(turn.about) ? turn.about : []).filter(name => typeof name === "string" && titles.has(name)).slice(0, 3) }];
    });
  }
  // "那它的弱點呢" makes no sense alone. A whole question stays as it is.
  const continues = question => {
    const text = question.normalize("NFKC").trim();
    return text.length <= 40 && !isForbiddenGuideText(text) && !guideTopicIntent(text) &&
      (/不是|而是|我(?:是)?(?:說|問|指)|^(?:那|還有|另外|所以|然後|如果|為什麼|為何|真的|確定|呢|再|換|改|更|其他|其它|剛)|[它牠]|他們?的|這(?:個|隻|張|件|把|招|關)|那(?:個|隻|張|件|把|招|關|邊|裡)|剛才|上面|前面|第[一二三四五\d]|呢[?？]?$/u.test(text) || text.replace(/[^\p{L}\p{N}]/gu, "").length <= 5 && ![...titles].some(name => name.length > 1 && text.includes(name)) || !retrieve(text).length);
  };

  // Evidence for the model, or an outright answer when no model is needed.
  function modelContext({ question, progress, heard } = {}) {
    if (typeof question !== "string" || !question.trim() || question.length > 500) throw Object.assign(Error("請輸入 1–500 字的問題。"), { status: 400 });
    const typed = question.trim();
    question = question.normalize("NFKC").trim();
    if (isForbiddenGuideText(question)) return { status: "refused", answer: REFUSAL, sources: [] };
    const first = lists.interpret(question), told = first.understood ? first : lists.apply(first.question, heard);
    // "貓女卡" becomes the card's name once the monster has its own.
    const meant = { ...first, understood: told.understood, question: heard && !first.understood ? lists.interpret(told.question).question : told.question }, { understood, without } = meant;
    const inWords = meant.question === question ? typed : meant.question;
    question = meant.question;
    const listed = lists.list(question);
    if (listed) return { question: inWords, understood, status: "answered", answer: plainAnswer(listed.blocks), ...listed, corpusVersion: corpus.fingerprint, generation: "wiki", verified: true };
    const save = readProgress(progress), asksStages = stageWords.test(question);
    const personal = (mine.test(question) || asksStages && canI.test(question)) && (asksStages || saveWords.test(question));
    if (personal) {
      const needed = [[/\bGS\b|裝備分數|裝備評分/iu, "gearScore"], [/職業等級|\bjob\s*(?:lv|level)/iu, "jobLevel"], [/基本等級|\bbase\s*(?:lv|level)/iu, "level"]];
      if (!save || needed.some(([pattern, key]) => pattern.test(question) && !(key in save)))
        return { status: "unknown", answer: "目前讀不到這項角色資料。請先選角色進入廣場或南門，再找圖書館員打開 Wiki 發問。", sources: [] };
    }
    // "What should I wear" is a question about the player's own job.
    const own = save?.job && !jobNames.some(name => question.includes(name)) && /我|自己|\bgs\b|裝備分數|裝分/iu.test(question) && /裝|卡片|武器|防具|飾品|天賦|技能|配點|分數|\bgs\b/iu.test(question) && (wantsAdvice(question) || /不夠|不足|提升|提高|換|什麼/u.test(question));
    const sources = retrieve(own ? `${question} ${save.job}` : question, without).map(({ id, section, title, path, key, entry, text }) => ({ id, section, title, path, ...(key ? { key } : {}), entry, text }));
    if (!personal && !sources.length) return { status: "unknown", answer: UNKNOWN, sources: [], scopeCheck: true, question: inWords };
    const summary = personal ? summarize(question, save) : "";
    if (save && (personal || sources.length)) {
      const { stages, resources, ...rest } = save;
      const details = { ...rest, ...(stages && asksStages ? { stages } : {}), ...(resources && personal ? { resources: resources.slice(0, 40) } : {}) };
      const current = { id: "save:current", section: "save", title: "目前角色存檔", path: [], text: [summary, JSON.stringify(details)].filter(Boolean).join("\n") };
      sources[personal ? "unshift" : "push"](current);
    }
    return { question: inWords, understood, status: "answered", sources, summary, intent: guideTopicIntent(question), corpusVersion: corpus.fingerprint };
  }

  // Without a model, list the matching entries themselves (local development).
  function answer(input) {
    const context = modelContext(input);
    if (context.generation === "wiki") return context;
    if (context.status !== "answered") return { status: context.status, answer: context.answer, sources: [] };
    const sources = context.sources.filter(source => source.section !== "save").slice(0, 3), blocks = [];
    if (context.summary) {
      sources.unshift({ id: "save:current", section: "save", title: "目前角色存檔", path: [], text: context.summary });
      const [text, ...items] = context.summary.split("\n");
      blocks.push({ title: "", text, items, sources: [0] });
    }
    sources.forEach((source, i) => {
      if (source.section === "save") return;
      const lines = source.text.split("\n");
      blocks.push({ title: source.title, text: lines.length === 1 ? lines[0] : "", items: lines.length === 1 ? [] : lines.slice(0, 8), sources: [i] });
    });
    return { status: "answered", answer: plainAnswer(blocks), blocks, sources, corpusVersion: context.corpusVersion };
  }
  return { answer, retrieve, modelContext, lists, recall, continues };
}

export const plainAnswer = blocks => blocks.map(({ title, text, items }) => [title, text, ...items.map(item => "・" + item)].filter(Boolean).join("\n")).join("\n\n");
