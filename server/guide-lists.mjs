// Complete lists taken straight from the Wiki: which katars drop and where,
// what a stage drops, every place one item comes from. A model that reads the
// best few passages leaves entries out, so these questions never reach it.

const all = (...kinds) => kinds;
const swords = all("單手劍", "雙手劍"), spears = all("單手矛", "雙手矛"), axes = all("單手斧", "雙手斧");
const guns = all("手槍", "步槍", "散彈槍"), heads = all("頭部（上）", "頭部（中）", "頭部（下）");
const weapons = all("短劍", ...swords, "拳刃", ...spears, ...axes, "鈍器", "拳套", "法杖", "書", "弓", "樂器", "鞭子", ...guns, "風魔");
// What players call each kind, and the Wiki groups it stands for.
const names = [
  [["拳刃", "拳劍", "katars", "katar"], ["拳刃"]], [["短劍", "匕首", "daggers", "dagger"], ["短劍"]],
  [["單手劍"], ["單手劍"]], [["雙手劍", "大劍", "巨劍"], ["雙手劍"]], [["劍", "swords", "sword"], swords],
  [["單手矛"], ["單手矛"]], [["雙手矛"], ["雙手矛"]], [["長矛", "矛", "spears", "spear"], spears],
  [["單手斧"], ["單手斧"]], [["雙手斧"], ["雙手斧"]], [["斧頭", "斧", "axes", "axe"], axes],
  [["鈍器", "錘子", "鎚子", "槌子", "錘", "鎚", "maces", "mace"], ["鈍器"]], [["拳套", "指虎", "knuckles", "knuckle"], ["拳套"]],
  [["法杖", "魔杖", "權杖", "杖", "staves", "staff", "rod"], ["法杖"]], [["書本", "書", "books", "book"], ["書"]],
  [["弓箭", "弓", "bows", "bow"], ["弓"]], [["樂器", "吉他", "instruments", "instrument"], ["樂器"]], [["鞭子", "鞭", "whips", "whip"], ["鞭子"]],
  [["手槍"], ["手槍"]], [["步槍", "來福槍"], ["步槍"]], [["散彈槍", "霰彈槍"], ["散彈槍"]], [["槍械", "槍", "guns", "gun"], guns],
  [["風魔飛鏢", "風魔", "飛鏢", "手裡劍", "手裏劍", "huuma"], ["風魔"]], [["盾牌", "盾", "shields", "shield"], ["盾牌"]],
  [["頭部（上）", "上段頭飾", "頭上", "頭部上"], [heads[0]]], [["頭部（中）", "中段頭飾", "頭中", "頭部中"], [heads[1]]], [["頭部（下）", "下段頭飾", "頭下", "頭部下"], [heads[2]]],
  [["頭飾", "頭部", "頭盔", "帽子", "headgear"], heads], [["護甲", "鎧甲", "盔甲", "衣服", "armor"], ["護甲"]],
  [["披肩", "披風", "斗篷"], ["披肩"]], [["鞋子", "靴子", "鞋", "shoes"], ["鞋子"]], [["飾品", "首飾", "項鍊", "項鏈", "戒指", "耳環", "accessories", "accessory"], ["飾品"]],
  [["武器", "weapons", "weapon"], weapons], [["裝備", "掉落物", "gear", "equipment"], null],
].flatMap(([words, kinds]) => words.map(word => ({ word, kinds }))).sort((a, b) => b.word.length - a.word.length);

const asks = /哪|怎[麼样樣]|如何|掉|刷|農|取得|獲得|入手|出處|有什麼|有甚麼|清單|列出|所有|全部|\b(?:where|which|list|drops?|get|find)\b/iu;
// Words that only ask. Whatever is left narrows the question.
const plain = /告訴我|請問|想知道|我想要|我想|我要|請|哪一?[裡裏里邊兒些個張關把件]|哪|可以|能夠|打得到|打到|掉落物|掉落|掉寶|取得|獲得|拿到|得到|入手|出處|地點|地圖|關卡|怪物|魔物|什麼|甚麼|怎[麼样樣]|如何|所有|全部|列出|清單|一覽|種類|各種|目前|現在|遊戲|\b(?:where|which|what|can|do|does|i|to|the|a|an|all|list|is|are|get|find|drops?|in|from|of)\b|[在能會要去打刷農掉拿買找有的了呢嗎啊呀吧到是種把件張問？?！!，,。.、~～\s]/giu;

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const bare = text => text.replace(/ ?🏮.*$/u, "");
export function dropsOf(text) {
  return text.split("\n").flatMap(line => {
    const match = /^(.+?)(?: T(\d+))? : (.+)$/u.exec(line);
    return match ? match[3].split(/\s*,\s*/u).map(mob => ({ stage: match[1], tier: match[2], mob })) : [];
  });
}
const places = drops => {
  const stages = new Map();
  for (const { stage, tier, mob } of drops) {
    const name = stage + (tier ? ` T${tier}` : "");
    stages.set(name, [...stages.get(name) ?? [], mob.replace(/👑\s*/gu, "頭目 ")]);
  }
  return [...stages].map(([name, mobs]) => `${name}（${[...new Set(mobs)].join("、")}）`).join("、");
};

// Ready-made tables, built with the corpus and named "kind:value" in their words.
const elements = "無|水|地|火|風|毒|神聖|聖|暗影|暗|念|不死", fullElement = name => ({ 無: "無屬性", 聖: "神聖", 暗: "暗影" })[name] ?? name;
// How players name a monster they only saw, and the words of guide-looks.json.
const hues = { 粉紅: /粉紅|粉色/u, 紅: /(?<!粉)[紅赤]/u, 橙: /[橙橘]/u, 金: /金色|黃金|金[龍龜蟲]/u, 黃: /(?<!金)黃/u, 綠: /綠|青色/u, 藍: /藍|水色/u, 紫: /紫/u, 白: /白/u, 灰: /灰|銀/u, 黑: /黑/u, 棕: /[棕褐]|咖啡/u };
const shapes = [[/騎[著在]?馬/u, /騎馬/u], [/三頭|三個頭/u, /三個頭/u], [/龍(?!蝦|蠅)|恐龍/u, /龍(?!蝦)/u], [/龍蝦/u, /龍蝦/u], [/蜥蜴/u, /蜥蜴/u], [/蛇/u, /蛇/u], [/兔/u, /兔/u], [/[青]?蛙/u, /蛙/u], [/松鼠/u, /松鼠/u], [/鼠/u, /老鼠/u], [/狼|狗|犬/u, /狼|狗|犬/u], [/狐/u, /狐/u], [/貓/u, /貓/u], [/熊/u, /熊/u], [/虎/u, /虎/u], [/蝙蝠/u, /蝙蝠/u], [/蜘蛛/u, /蜘蛛/u],
  [/蜈蚣/u, /蜈蚣/u], [/蜜蜂|蜂/u, /蜂/u], [/蝴蝶/u, /蝴蝶/u], [/蜻蜓/u, /蜻蜓/u], [/螳螂/u, /螳螂/u], [/蠍/u, /蠍/u], [/蒼蠅/u, /蒼蠅/u], [/甲蟲|蟑螂|小強/u, /甲蟲|蟑螂/u], [/美人魚|人魚/u, /人魚|魚人/u], [/烏賊|魷魚|章魚/u, /烏賊/u], [/水母/u, /水母/u], [/魚/u, /魚/u], [/螃蟹|蟹/u, /蟹/u], [/蘑菇|香菇|菇/u, /蘑菇/u],
  [/史萊姆|果凍/u, /史萊姆/u], [/骷髏|骨頭/u, /骷髏/u], [/殭屍|喪屍|僵屍/u, /殭屍/u], [/木乃伊|繃帶/u, /木乃伊/u], [/幽靈|鬼/u, /幽靈|女鬼|鬼火|小鬼/u], [/惡魔/u, /惡魔/u], [/死神/u, /死神/u], [/盔甲|騎士/u, /盔甲|騎士/u], [/馬/u, /馬/u], [/[山]?羊/u, /羊/u], [/牛/u, /牛/u], [/龜/u, /烏龜/u], [/禿鷹|鳥/u, /鳥/u], [/雞/u, /雞/u], [/豬/u, /豬/u], [/書/u, /書/u], [/時鐘|鐘/u, /鐘/u],
  [/寶箱|箱子/u, /寶箱/u], [/禮物|禮盒/u, /禮物/u], [/聖誕老/u, /聖誕老/u], [/南瓜/u, /南瓜/u], [/雪怪/u, /雪怪/u], [/巨人/u, /巨人/u], [/女僕/u, /女僕/u], [/娃娃|人偶/u, /娃娃/u], [/士兵/u, /士兵/u], [/獸人/u, /獸人/u], [/哥布靈/u, /哥布靈/u], [/機械|齒輪/u, /機械/u], [/河童/u, /河童/u], [/狸/u, /狸/u], [/蝗蟲|蚱蜢/u, /蝗蟲/u], [/樹/u, /樹(?!叢)/u], [/花/u, /花/u], [/蟲/u, /蟲|蜈蚣/u], [/女/u, /女/u]];
const effects = [["爆擊傷害", /[爆暴]擊傷害|[爆暴]傷/u], ["普攻速度", /攻速|普攻速度/u], ["移動速度", /移速|跑速|移動速度|跑得?快/u], ["冷卻縮減", /冷卻|\bcd\b|急速/iu], ["雙重詠唱", /雙重詠唱|雙詠/u],
  ["對頭目與不死族傷害", /(?:對|打)(?:頭目|王|boss|mvp|不死)/iu], ["對菁英怪與頭目傷害", /(?:對|打)(?:頭目|王|boss|mvp|菁英)/iu], ["受到傷害", /減傷|受到(?:的)?傷害/u], ["HP/秒", /回血|回復|hp ?\/ ?秒/iu],
  ["最大 HP", /最大 ?hp|血量|生命|(?<![a-z])hp(?! ?\/)/iu], ["爆擊", /[爆暴]擊(?!傷)|爆率(?!高)|\bcrit/iu], ["迴避", /迴避|閃避|flee/iu], ["護甲", /護甲值|防禦|減傷|\bdef\b|加護甲/iu], ["範圍", /範圍/u], ["投射物", /投射物/u],
  ["金幣", /金幣|zeny/iu], ["物理傷害", /物理傷害/u], ...["STR", "AGI", "VIT", "INT", "DEX", "LUK"].map(name => [name, new RegExp(`(?<![a-z])${name}(?![a-z])`, "iu")]), ["傷害", /(?<![爆暴]擊|受到的?|物理)傷害|增傷/u]];

export function createGuideLists(corpus, jobNames = [], jobLines = []) {
  const byWord = new Map();
  for (const doc of corpus.docs) for (const word of doc.words ?? []) byWord.set(word, [...byWord.get(word) ?? [], doc]);
  const bossNames = [...byWord.keys()].filter(word => word.startsWith("招式:")).map(word => word.slice(3)).sort((a, b) => b.length - a.length);
  const monsterNames = corpus.docs.filter(doc => doc.section === "monsters" && doc.key && doc.title === doc.entry).map(doc => doc.title);
  const npcNames = (byWord.get("NPC:") ?? []).flatMap(doc => [...doc.text.matchAll(/^(.+?)：.*南門/gmu)].map(([, name]) => name));
  const stageNames = [...byWord.keys()].filter(word => word.startsWith("時程:") || word.startsWith("掉落率:")).map(word => word.slice(word.indexOf(":") + 1));

  // "金字塔" is enough for "夢羅克金字塔" while no other stage ends like it.
  const nicknames = stage => {
    const short = stage.replace(/\s|\d+ ?樓|地下\d樓?/gu, ""), others = [...new Set(stageNames)].filter(name => name !== stage).map(name => name.replace(/\s/gu, ""));
    return Array.from({ length: Math.max(0, short.length - 2) }, (_, i) => short.slice(i)).slice(1).filter(name => name.length > 2 && !others.some(other => other.includes(name)));
  };

  // Bosses with their rank, race and shape: "龍王" is nobody's name, yet only one MVP is a dragon.
  const shapeOf = new Map((byWord.get("外觀:") ?? []).flatMap(doc => [...doc.text.matchAll(/^(?:頭目 )?(.+?)【.+?；(.+?)】/gmu)].map(([, name, shape]) => [name, shape])));
  const bosses = [...new Map(corpus.docs.filter(doc => doc.section === "monsters" && doc.key && !doc.words).flatMap(doc => {
    const [, rank, race] = /^(MVP|小頭目)(?: · (\S+) · |$)/mu.exec(doc.text) ?? [];
    return rank ? [[doc.title, { name: doc.title, mvp: rank === "MVP", race, shape: shapeOf.get(doc.title) ?? "" }]] : [];
  })).values()];
  const everyName = [...new Set(corpus.docs.filter(doc => ["monsters", "equip", "cards", "pets", "stages"].includes(doc.section) && doc.key).map(doc => bare(doc.title)))].filter(name => name.length > 1).sort((a, b) => b.length - a.length);
  const cardOwners = [...new Set(corpus.docs.filter(doc => doc.section === "monsters" && doc.key && !doc.words).map(doc => doc.title))];
  const kingly = /(?:族|系)?的?(?:之王|大王|王(?!冠|座|室|牌|者|子|國)|老大|首領|頭目|mvp|boss)/iu;

  // What the player means, in the names of the game. "without" are the names they rule out.
  function interpret(asked) {
    let question = asked, understood = "";
    const without = [];
    for (const name of everyName) question = question.replace(new RegExp(`[，,、。\\s]*(?:(?<!是)不是|而非|不要|不包括|不含)(?:說|指|問|講|在說|在問)?[「『]?${escape(name)}[」』]?(?!嗎|吗)`, "u"), () => { without.push(name); return " "; });
    question = question.trim();
    if (!question) question = asked;
    const swap = (word, found, why) => {
      question = question.replace(word, found.map(({ name }) => name).join("、"));
      understood = `遊戲裡沒有叫「${word}」的魔物，${why}「${found.map(({ name }) => name).join("」「")}」${found.length > 1 ? "一起" : ""}回答。`;
    };
    const covered = word => everyName.some(name => name.includes(word) && question.includes(name));
    const short = /([\p{Script=Han}]{2,4}?)王/gu;
    for (const [word, start] of question.matchAll(short)) {
      const boss = !covered(word) && bosses.find(({ name }) => name === `${start}之王` && !without.includes(name));
      if (boss) { swap(word, [boss], "我當成"); break; }
    }
    if (!understood) for (const [kind, shape] of shapes) {
      if (/^(?:女|蟲|花|\/?惡魔)$/u.test(kind.source)) continue; // Too many of them.
      // "冰狼王" says more than "狼王": that is for the model.
      const word = new RegExp(`(?<![\\p{Script=Han}--[的是打找刷問說指要殺那隻這和跟與或個了哪掉]])(?:${kind.source})${kingly.source}`, "iv").exec(question)?.[0];
      if (!word || covered(word)) continue;
      const race = word.startsWith("龍") ? "龍族" : null;
      let found = bosses.filter(boss => !without.includes(boss.name) && (race && boss.race === race || shape.test(boss.shape)));
      // "狼王" is a wolf before it is a dog.
      const literal = found.filter(({ name, shape }) => (name + shape).replaceAll("魷魚", "").replaceAll("狼牙棒", "").includes(word.replace(kingly, "")));
      if (literal.length) found = literal;
      if (found.some(({ mvp }) => mvp)) found = found.filter(({ mvp }) => mvp);
      if (found.length && found.length <= 3) { swap(word, found, `我當成${race ?? "外形相符"}的${found[0].mvp ? " MVP" : "頭目"}`); break; }
    }
    // "巴風特卡" is short for the card's name.
    for (const name of cardOwners) if (question.includes(name)) question = question.replace(new RegExp(`${escape(name)}的?卡(?!片|崙|利|那)`, "u"), `${name}卡片`);
    return { question, understood, without };
  }

  // Every monster in one line, for a model that has to tell which one a player describes.
  const looksOf = new Map((byWord.get("外觀:") ?? []).flatMap(doc => [...doc.text.matchAll(/^(?:頭目 )?(.+?)【(.+?)；(.+?)】出沒：(.+?)。/gmu)].map(([, name, colors, shape, homes]) => [name, `${colors}，${shape}；${homes}`])));
  const catalog = [...new Map(corpus.docs.filter(doc => doc.section === "monsters" && doc.key && !doc.words && looksOf.has(doc.title)).map(doc => {
    const [, rank = "普怪", race = ""] = /^(?:(MVP|小頭目)(?: · |$))?(?:(\S+) · \S+ · [大中小]型)?/u.exec(doc.text.split("\n")[0]) ?? [];
    return [doc.title, [doc.title, doc.alias ?? "", rank, race, looksOf.get(doc.title)].join("｜")];
  }))];
  // A colour with a shape, or a shape only few have, is answered by the table of looks.
  const narrowed = text => { const [doc] = looks(text); return !!doc && (Object.values(hues).some(hue => hue.test(text)) || doc.text.split("\n").length <= 4); };
  // Neither a name of the game nor a description the tables know.
  const unclear = question => {
    const text = question.normalize("NFKC").trim();
    return (text.length <= 12 || /[王怪魔隻卡掉龍]|頭目|弱點|哪|誰|mvp|boss/iu.test(text)) && !everyName.some(name => text.includes(name)) && !jobNames.some(name => text.includes(name)) &&
      !interpret(text).understood && !list(text) && !narrowed(text);
  };
  // What a model made of it. Names come from the catalog, so they are real.
  function apply(question, heard) {
    const { said, names } = heard ?? {};
    if (!names?.length || !said) return { question, understood: "" };
    const word = said.replace(/的?卡片?$/u, "") || said, chosen = names.join("、");
    return { question: question.includes(word) ? question.replace(word, chosen) : `${question}（${chosen}）`, understood: `我把「${word}」當成「${names.join("」「")}」回答。` };
  }

  // Models add badly. A question about two levels gets its sum worked out here.
  function experience(text) {
    const job = /職業|job/iu.test(text), rows = byWord.get(job ? "經驗:職業" : "經驗:基本") ?? [], levels = [...text.matchAll(/(?<![\d.])\d{1,2}(?![\d.%])/gu)].map(([n]) => Number(n));
    const steps = new Map(rows.flatMap(doc => [...doc.text.matchAll(/^Lv (\d+) 升 \d+：([\d,]+)/gmu)]).map(([, level, need]) => [Number(level), Number(need.replaceAll(",", ""))]));
    const to = Math.max(...levels), from = levels.length > 1 ? Math.min(...levels) : 1, wanted = Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
    if (!levels.length || !wanted.length || !wanted.every(level => steps.has(level))) return rows;
    const shown = n => n.toLocaleString("en-US"), kind = job ? "職業等級 Job Lv" : "基本等級 Base Lv";
    return [{ ...rows[0], text: [`${kind} ${from} 升到 ${to} 總共需要 ${shown(wanted.reduce((sum, level) => sum + steps.get(level), 0))} 經驗。`, ...wanted.slice(-12).map(level => `Lv ${level} 升 ${level + 1}：${shown(steps.get(level))}`)].join("\n") }];
  }

  // "The green dragon": a colour, a shape or both, for players who do not know the name.
  function looks(text) {
    const rows = (byWord.get("外觀:") ?? []).flatMap(doc => doc.text.split("\n")).map(line => /^(?:頭目 )?(.+?)【(.+?)；(.+?)】/u.exec(line)).filter(Boolean).map(([, name, colors, shape], i, all) => ({ name, colors, shape, line: all[i].input }));
    const color = Object.entries(hues).find(([, pattern]) => pattern.test(text))?.[0], shape = shapes.find(([word]) => word.test(text));
    if (!color && !shape) return [];
    const spoken = /[色銀]的?/u.test(text) || /長得|看起來|外觀|外型|樣子|好像|很像|像.{1,6}的|那[隻種個條頭匹]/u.test(text);
    // A real name is not a description: "紅蝙蝠", "綠貝勒斯".
    const titled = monsterNames.some(name => name.length > 2 && text.includes(name)) || titles.some(title => title.length > 2 && text.includes(title));
    if (titled || !spoken && !(color && shape) || !shape && !/怪|魔物|頭目|王|隻|生物|傢伙|東西/u.test(text)) return [];
    let fitting = rows.filter(row => (!color || row.colors.includes(color)) && (!shape || shape[1].test(row.shape)));
    const near = !fitting.length && shape;
    if (near) fitting = rows.filter(row => shape[1].test(row.shape));
    const doc = byWord.get("外觀:")?.[0];
    if (!fitting.length || !doc) return [];
    const lines = [];
    for (const { line } of fitting) if (lines.join("").length + line.length < 5000) lines.push(line);
    return [{ ...doc, title: "符合外觀描述的魔物", text: [near ? `沒有${color}色的。外形相符的魔物有 ${lines.length} 種：` : `符合玩家描述的魔物有 ${lines.length} 種，無法確定是哪一種，每一種都要回答：`, ...lines].join("\n") }];
  }

  // Tables that answer a question about a whole kind of thing: what is weak to
  // fire, which cards add STR, what a job can wield, when bosses appear.
  function tables(question) {
    const text = question.normalize("NFKC").replaceAll("工會", "公會"), found = [], add = (...words) => found.push(...words.flatMap(word => byWord.get(word) ?? []));
    const element = new RegExp(`(?:怕|剋|克制?|弱點(?:是|為|屬性)*|打)\\s*(${elements})(?!${"[\\p{Script=Han}]*卡片"})(?=屬|系|的|怪|魔|$|[?？])|(${elements})(?:屬性|屬|系)`, "u").exec(text);
    if (element && /怪|魔物|頭目|王|誰|哪|什麼|打|剋|弱/u.test(text)) {
      const name = fullElement(element[1] ?? element[2]);
      if (/怕|剋|弱點|打/u.test(text) || !/屬性的?(?:怪|魔物|頭目|王)/u.test(text)) add(`弱點:${name}`);
      if (!/怕|弱點/u.test(text)) add(`屬性:${name}`);
    }
    if (/相剋|屬性.{0,4}(?:剋|怕|弱點|打)|(?:剋|怕|弱點).{0,4}屬性|怕什麼屬/u.test(text)) add("相剋:");
    if (/最(?:高|大|多|強|好|厚|硬|肥)|排行|排名|前幾/u.test(text)) {
      if (/經驗|exp/iu.test(text)) add("排行:經驗");
      if (/血|hp|生命|厚|硬/iu.test(text) && /王|頭目|boss|mvp|怪|魔物/iu.test(text)) add("排行:血量");
      if (/攻擊|(?<!m)atk|武器/iu.test(text) && !/魔法|matk/iu.test(text)) add("排行:ATK");
      if (/魔法攻擊|魔攻|matk/iu.test(text)) add("排行:MATK");
      if (/防禦|def/iu.test(text)) add("排行:DEF");
    }
    const race = /(無形|不死|動物|植物|昆蟲|魚貝|惡魔|人形|天使|龍)族?(?:系|型|族|種族)/u.exec(text)?.[1];
    if (race) add(`種族:${race === "龍" ? "龍族" : race}`);
    const size = /([大中小]型)(?:的)?(?:怪|魔物|頭目)/u.exec(text)?.[1];
    if (size) add(`體型:${size}`);

    const nouns = [["卡片", /卡/u], ["裝備", /裝備|配裝|武器|飾品|防具|護甲|鞋|披肩|盾|頭飾|穿|戴/u], ["寵物", /寵物|寵|蛋/u]].filter(([, pattern]) => pattern.test(text)).map(([noun]) => noun);
    if (/加|增|提高|提升|堆|疊|流|配裝|哪|什麼|推薦|有沒有|\+/u.test(text)) {
      const wanted = effects.filter(([, pattern]) => pattern.test(text)).map(([effect]) => effect);
      // "How much damage" is not about gear.
      if (wanted.length && (nouns.length || /堆|疊|加[^入油]|提高|提升/u.test(text) && !wanted.includes("傷害")))
        for (const effect of wanted.slice(0, 3)) for (const noun of nouns.length && !/流|配裝/u.test(text) ? nouns : ["裝備", "卡片", "寵物"]) add(`${noun}:${effect}`);
    }
    // The longest name wins: "雄壯幽靈劍士" is not "幽靈劍士".
    const boss = bossNames.find(name => text.includes(name));
    if (boss && /招|技能|打法|怎麼打|怎樣打|如何打|打不|躲|閃|攻略|階段|狂暴|注意|難|秒殺|攻擊方式|弱點|策略|撐|召喚|小弟|變強|好強|很強|血.{0,4}(?:半|剩|低|少)|[一半] ?血|幾 ?%/u.test(text)) add(`招式:${boss}`);
    if (/劇情|故事|主線|公主|所長|haru|selene|lain/iu.test(text)) { const chapter = [...byWord.keys()].find(word => word.startsWith("劇情:") && word.length > 3 && text.includes(word.slice(3).split(" ")[0])); add(chapter ?? "劇情:"); }
    if (/設定|選項|音量|音效|靜音|畫質|解析度|特效|卡頓|很卡|會卡|延遲|\blag|fps|發燙|耗電|省電|手把|搖桿|按鍵|快捷鍵|鍵盤|操作|視角|鏡頭|語言|字太|字體|介面大小|傷害數字|震動/iu.test(text)) add("設定:");
    if (/坦克|仇恨|拉怪|扛王|坦王/u.test(text)) add("坦克:");
    found.push(...looks(text));
    const war = /公會戰|攻城|守城|城戰|華麗金屬|打金屬|城主|戰場等級|\bgvg\b|\bwoe\b/iu.test(text);
    if (war) {
      const hero = jobNames.find(name => text.includes(name)), line = hero && (jobLines.find(line => line.includes(hero)) ?? [hero]).slice(0, 2);
      if (hero) add(...(line.indexOf(hero) === 0 ? [hero] : line.toReversed()).map(name => `公會戰職業:${name}`));
      else if (/治療|補師|補血|補職|奶媽/u.test(text)) add("公會戰職業:祭司", "公會戰職業:服事");
      if (/卡/u.test(text)) { const slots = [...byWord.keys()].filter(word => word.startsWith("公會戰卡片:")); add(...slots.filter(word => text.includes(word.slice(6)))); if (!slots.some(word => text.includes(word.slice(6)))) add("公會戰卡片:武器", "公會戰卡片:鎧甲", "公會戰卡片:盾牌"); }
      if (!hero || /怎麼|規則|贏|傷害/u.test(text)) add("公會戰:");
      if (/職業/u.test(text)) add("公會戰職業:");
    }
    const people = /組隊|隊友|多人|(?:[兩二三五23５5] ?|單)人|雙人|一起打|一起玩|獨自|單刷|噩夢|大型遠征/u.test(text);
    if (people && !war && /經驗|掉|寶|卡|裝|血|怪|難|強|差|影響|怎麼|分|好處|划算|獎勵|金幣|倍|噩夢|變/u.test(text)) add("組隊:");
    if (/(?:掉|爆|出)(?:[寶卡裝蛋寶]|落|寵)|掉率|爆率|尋寶|保底|機率|臉黑|非洲/u.test(text) && !war && (/率|提高|提升|增加|加成|影響|怎麼算|難度|滑桿|簡單|噩夢|保底|多少|有用|會不會|黑|非洲/u.test(text))
      // How much of the stat to collect, and how rare a quality is, have tables of their own.
      && !/(?:要|堆|疊)到?多少|cp ?值/iu.test(text) && (!/普通(?!攻擊)|優良|稀有|史詩|傳說|聖物/u.test(text) || /提高|提升|增加/u.test(text))) add("掉寶:");
    if (/(?:打|刷|殺|擊殺).{0,3}(?:幾|多少)[隻次].{0,6}(?:掉|出)|(?:幾|多少)[隻次]才?會?(?:掉|出)/u.test(text) && !war) add("掉寶:");
    if (/(?:刷|打|農|拿)不到|(?:都|一直|完全)(?:沒|不)掉|不掉[卡寶裝]/u.test(text) && !war) add("掉寶:");
    if (/npc|找誰|(?:哪裡|哪裏|哪|怎麼|如何)(?:可以|能|才能)?.{0,4}(?:染|換髮|換造型|精煉|收信|賣裝|賣卡|鑲嵌|轉扭蛋|存套裝)|(?:在哪|哪裡|哪裏|位置|怎麼找|找不到|做什麼|幹嘛|功能|用途)/iu.test(text) && (/npc|找誰|染|髮|造型|精煉|收信|信件|賣裝|賣卡|鑲嵌|寶石|扭蛋|套裝|預設/iu.test(text) || npcNames.some(name => text.includes(name) || name.length > 3 && text.includes(name.slice(-3))) || /卡普拉|鐵匠|商人|管理員|老人|隊長|守護者|店/u.test(text))) add("NPC:");
    if (/(?:每一?|各|所有|全部|哪)[個件關張種]?.{0,5}(?:關|寶物|裝備|掉落)/u.test(text) && /每|各|所有|全部/u.test(text) && /掉|出|寶物/u.test(text) && !jobNames.some(name => text.includes(name))) add("出處:");
    if (/經驗/u.test(text) && /升|多少|需要|累計|每一?級|\d+ ?(?:到|~|-)/u.test(text) && !/怪|魔物|頭目|卡片|裝備/u.test(text)) found.push(...experience(text));
    const compact = text.replace(/\s/gu, ""), named = [...new Set(stageNames)].filter(stage => compact.includes(stage.replace(/\s/gu, "")));
    const stages = named.length ? named : /古城(?!騎士團|監獄)/u.test(compact) ? ["克雷斯特漢姆古城"] : [...new Set(stageNames)].filter(stage => compact.includes(stage.replace(/\s|\d+ ?樓|地下\d樓?/gu, "")) || nicknames(stage).some(name => compact.includes(name)));
    // "古城騎士團" is a place, not a knight.
    const job = jobNames.find(name => text.includes(name) && !stages.some(stage => stage.includes(name)));
    const second = job && ((jobLines.find(line => line.includes(job)) ?? [job]).slice(0, 2).findLast((name, i, line) => name === job || i === 1 && line[0] !== job) ?? job);
    const advice = /推薦|最好|最強|該|適合|畢業|配裝|配什麼|怎麼配|搭配|值得|分數|\bgs\b|優先|哪[些件張把]|什麼(?:裝|卡|武|飾|防|鞋|披|盾|頭)/iu.test(text);
    if (job && advice && /裝|武器|防具|飾品|鞋|披肩|盾|頭飾|畢業|分數|\bgs\b/iu.test(text)) add(`推薦裝備:${second}`);
    if (job && advice && /卡|配裝|畢業|分數|\bgs\b/iu.test(text)) add(`推薦卡片:${second}`);
    if (job && /裝備|武器|穿|拿|帶|能用|可以用/u.test(text)) add(`職業:${second}`);

    for (const stage of stages.slice(0, 2)) {
      if (/攻略|怎麼打|打法|弱點|屬性|推薦|準備|帶什麼|適合|注意|種族|體型|好打|難/u.test(text)) add(`攻略:${stage}`);
      if (/多久|幾分|時程|出怪|刷怪|時間|什麼時候|何時|第幾|密度|幾隻|數量/u.test(text)) add(`時程:${stage}`);
      if (/掉[寶落]?率|機率|幾 ?%|爆率|掉|刷|農|值得|好裝/u.test(text)) add(`掉落率:${stage}`);
    }
    if (/普通(?!攻擊)|優良|稀有|史詩|傳說|聖物|品質/u.test(text) && /機率|幾 ?%|掉|刷|多少|哪|容易|率/u.test(text) && !/詞綴|升級卡|強化卡/u.test(text)) { if (/古城(?!騎士團|監獄)/u.test(compact)) add("品質:古城"); add("品質:"); }
    const chosen = [...new Set(found)];
    let length = 0;
    return chosen.filter(doc => (length += doc.text.length) <= 9000);
  }

  const items = [], shop = [];
  for (const doc of corpus.docs) {
    // An item named like its group ("弓") has no group in its path.
    if (["equip", "cards"].includes(doc.section) && doc.key) {
      const [, first = doc.title, second = first === "武器" && doc.section === "equip" ? doc.title : first] = doc.path;
      const drops = dropsOf(doc.text);
      if (drops.length) items.push({ doc, kind: second, drops });
    } else if (doc.section === "collection" && doc.path.length) shop.push({ doc, kind: doc.path[1] ?? doc.title });
  }
  const stages = [...new Set(items.flatMap(({ drops }) => drops.map(drop => drop.stage)))];
  const titles = [...new Set([...items, ...shop].map(({ doc }) => bare(doc.title)))].sort((a, b) => b.length - a.length);

  // What the question names: one item, or a kind of gear or card.
  function subject(question) {
    let text = question.normalize("NFKC").toLowerCase().replaceAll("(", "（").replaceAll(")", "）");
    const title = titles.find(title => title.length > 1 && text.includes(title.toLowerCase()));
    // "弓箭手" is a job, not a bow.
    const placed = stages.filter(stage => text.replace(/\s/gu, "").includes(stage.replace(/\s/gu, "").toLowerCase()));
    if (!title) for (const name of jobNames) if (!placed.some(stage => stage.includes(name))) text = text.replaceAll(name, ` ${"職".repeat(2)} `);
    const group = names.find(({ word }) => /^[a-z]/.test(word) ? new RegExp(`\\b${word}\\b`).test(text) : text.includes(word));
    if (title && (!group || title.length > group.word.length)) return { title, rest: text.replace(title.toLowerCase(), " ") };
    const card = /卡片|卡/u.exec(text)?.[0];
    if (!group && !card) return null;
    const rest = (group ? text.replace(group.word, " ") : text).replace(card ?? " ", " ");
    return { word: group?.word, kinds: group?.kinds ?? null, card: !!card, rest };
  }
  const groupLink = (section, title, doc) => ({ id: `${section}:list-${title}`, section, title, path: doc.path.slice(0, 1), key: doc.key, entry: doc.entry, text: "" });
  // "波利 0.09%、…" from the item's own passages.
  const partsOf = Map.groupBy(corpus.docs.filter(({ key }) => key), ({ section, key }) => `${section}:${key}`);
  const oddsOf = doc => new Map((partsOf.get(`${doc.section}:${doc.key}`) ?? []).flatMap(({ text }) =>
    [...text.matchAll(/^掉落率(?:（[^）]*）)?：(.+)。$/gmu)].flatMap(([, list]) => list.replace(/（[^）]*）/gu, "").split("、").map(part => /^(.+) ([\d.]+%)$/u.exec(part)?.slice(1)).filter(Boolean))));
  const oddsKnown = new Map(), oddsFor = doc => { const id = `${doc.section}:${doc.key}`; if (!oddsKnown.has(id)) oddsKnown.set(id, oddsOf(doc)); return oddsKnown.get(id); };
  const rated = (doc, drops) => { const odds = oddsFor(doc); return drops.map(drop => { const rate = odds.get(drop.mob.replace(/👑\s*/gu, "").trim()); return rate ? { ...drop, mob: `${drop.mob} ${rate}` } : drop; }); };
  const entryLink = ({ doc: { id, section, title, path, key, entry, text } }) => ({ id, section, title, path, ...(key ? { key } : {}), entry, text });

  function list(question) {
    const every = /(?:每一?|各|所有|全部)[個關張]?(?:關卡?|地圖).{0,4}(?:掉|出|有)|(?:每一?|各|所有|全部).{0,3}(?:寶物|裝備).{0,4}哪.{0,2}[關張個]/u.test(question) && !/卡片|寵物|蛋|推薦|適合|最/u.test(question) && byWord.get("出處:");
    if (every) return { sources: [entryLink({ doc: every[0] })], blocks: [{ title: "", text: "每一關會掉的裝備如下。想知道掉落率，請再問其中一關或一件裝備。", items: every.flatMap(doc => doc.text.split("\n")), sources: [0] }] };
    if (!asks.test(question)) return null;
    const found = subject(question);
    if (!found) return /掉|\bdrops?\b/iu.test(question) ? stageDrops(question) : null;
    const rest = found.rest.replace(plain, "");
    const where = rest.length > 1 ? stages.filter(stage => stage.replace(/\s/gu, "").toLowerCase().includes(rest)) : [];
    if (rest && !where.length) return null;
    const inPlace = item => !where.length ? item : { ...item, drops: item.drops.filter(drop => where.includes(drop.stage)) };
    const blocks = [], sources = [];
    const link = source => { const at = sources.findIndex(({ id }) => id === source.id); return at >= 0 ? at : sources.push(source) - 1; };
    const place = where.length ? where.length === 1 ? where[0] : `${where[0]}等 ${where.length} 個關卡` : "";

    if (found.title) {
      const rows = items.filter(({ doc }) => bare(doc.title) === found.title).map(inPlace).filter(({ drops }) => drops.length);
      const sold = shop.filter(({ doc }) => doc.title === found.title);
      if (!rows.length && (where.length || !sold.length)) return null;
      for (const [i, row] of rows.entries()) blocks.push({ title: i || rows.length > 1 ? row.doc.title.replace(/ ?🏮 ?/u, "・") : "", text: `${row.doc.title.replace(/ ?🏮 ?/u, "・")}的掉落地點共 ${new Set(row.drops.map(drop => drop.stage)).size} 處：`,
        items: [...new Set(row.drops.map(drop => drop.stage))].map(stage => places(rated(row.doc, row.drops.filter(drop => drop.stage === stage)))), sources: [link(entryLink(row))] });
      if (sold.length && !where.length) blocks.push({ title: rows.length ? "也能購買" : "", text: `${found.title}可在廣場武器商人的收藏商店用卡普拉點數購買，為第 1 階普通品質。`, items: [], sources: sold.map(row => link(entryLink(row))) });
      return { blocks, sources };
    }

    // A weapon card fits any weapon.
    const kinds = found.card ? found.kinds?.some(kind => weapons.includes(kind)) ? ["武器"] : found.kinds?.some(kind => heads.includes(kind)) ? null : found.kinds : found.kinds;
    const headCards = found.card && found.kinds?.some(kind => heads.includes(kind));
    if (!where.length && !kinds && !headCards) return null; // Every item of the game is not an answer.
    const section = found.card ? "cards" : "equip";
    const matching = items.filter(({ doc, kind }) => doc.section === section && (headCards ? /頭/u.test(kind) : !kinds || kinds.includes(kind))).map(inPlace).filter(({ drops }) => drops.length);
    const sold = found.card || where.length ? [] : shop.filter(({ doc, kind }) => kinds.includes(kind) || kinds.length === 1 && doc.title.includes(kinds[0]));
    if (!matching.length && !sold.length) return null;
    const groups = Map.groupBy(matching, ({ kind }) => kind), noun = found.card ? "卡片" : "裝備", unit = found.card ? "張" : "件";
    // Past this many, names are easier to scan than every place at once.
    const brief = matching.length > 40;
    for (const [kind, rows] of groups) {
      const name = found.card ? `${kind}卡片` : kind, single = groups.size === 1;
      const text = `${place ? `${place}掉落的` : "會從關卡掉落的"}${name}共 ${rows.length} ${unit}${brief ? "：" + rows.map(({ doc }) => doc.title.replace(/ ?🏮 ?/u, "・")).join("、") + "。" : "："}`;
      blocks.push({ title: single ? "" : name, text, items: brief ? [] : rows.map(({ doc, drops }) => `${doc.title.replace(/ ?🏮 ?/u, "・")}：${found.card ? doc.text.split("\n")[0].replace(/。$/u, "") + "。" : ""}${where.length === 1 ? places(rated(doc, drops)).replace(/^.*?（(.*)）$/u, "$1") : places(drops)}`),
        sources: single && rows.length <= 8 ? rows.map(row => link(entryLink(row))) : [link(groupLink(section, `全部${name}`, rows[0].doc))] });
    }
    if (brief) blocks.push({ title: "", text: `想知道掉落地點，請再問其中一${unit}，或只問一個部位。`, items: [], sources: [blocks[0].sources[0]] });
    if (sold.length) blocks.push({ title: "收藏商店", text: `另有 ${sold.length} 件不會掉落，在廣場武器商人的收藏商店用卡普拉點數購買，都是第 1 階普通品質：`,
      items: sold.map(({ doc }) => `${doc.title}：${doc.text}`), sources: [link(groupLink("collection", "收藏商店專屬", { path: ["收藏商店專屬"], key: undefined, entry: "收藏商店專屬" }))] });
    return { blocks, sources };
  }

  // "燈籠節掉什麼": gear and cards together.
  function stageDrops(question) {
    const parts = ["裝備", "卡片"].map(kind => list(`${question} ${kind}`)).filter(Boolean);
    if (!parts.length) return null;
    const sources = parts.flatMap(part => part.sources);
    return { sources, blocks: parts.flatMap((part, i) => part.blocks.map(block => ({ ...block, sources: block.sources.map(index => index + (i ? parts[0].sources.length : 0)) }))) };
  }

  // The whole group as evidence when a question asks for more than a list.
  function group(question) {
    const found = (asks.test(question) || /最|推薦|適合|多少|比較|好用/u.test(question)) && subject(question);
    if (!found || !found.kinds || found.card || found.word.length < 2 && !/^(?:[打刷農掉拿找買用的把有哪跟和與或還比]|$)/u.test(found.rest.trim()) && !/[的把支本件個張款] /u.test(found.rest)) return [];
    // "杖跟弓哪個好" compares two kinds.
    const other = /[跟和與或比]/u.test(found.rest) ? subject(found.rest)?.kinds ?? [] : [];
    const rows = items.filter(({ doc, kind }) => doc.section === "equip" && [...found.kinds, ...other].includes(kind));
    return rows.length <= 30 ? rows.map(({ doc }) => doc) : [];
  }

  // Places an answer left out: for the whole kind of gear asked about, or else for the items it cites.
  function missing(question, answer, sources) {
    if (!/哪[裡裏里邊兒]|在哪|掉(?!寶率|落率|級)|出處|入手|取得|獲得|\b(?:where|drops?)\b/iu.test(question)) return null;
    const asked = group(question), complete = asked.every(({ title, text }) => answer.includes(bare(title)) && dropsOf(text).every(({ stage }) => answer.includes(stage)));
    if (asked.length && asked.length <= 15) {
      if (complete) return null;
      const linked = asked.filter(({ id }) => !sources.some(source => source.id === id)), all = [...sources, ...linked.map(doc => entryLink({ doc }))];
      return { sources: all, block: { title: "完整掉落地點", text: "", items: asked.map(({ title, text }) => `${title.replace(/ ?🏮 ?/u, "・")}：${places(dropsOf(text))}`),
        sources: asked.map(({ id }) => all.findIndex(source => source.id === id)) } };
    }
    const rows = sources.map((source, index) => ({ index, title: source.title, drops: ["equip", "cards"].includes(source.section) ? dropsOf(source.text ?? "") : [] }))
      .filter(({ title, drops }) => drops.length && answer.includes(bare(title)) && drops.some(({ stage }) => !answer.includes(stage)));
    return rows.length ? { sources, block: { title: "完整掉落地點", text: "", items: rows.map(({ title, drops }) => `${title.replace(/ ?🏮 ?/u, "・")}：${places(drops)}`), sources: rows.map(({ index }) => index) } } : null;
  }
  return { list, group, missing, tables, interpret, unclear, apply, catalog };
}
