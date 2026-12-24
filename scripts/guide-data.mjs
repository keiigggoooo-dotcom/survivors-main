// The numbers the Wiki does not print: drop rates, monster and gear stats, skill
// cooldowns, spawn times, update notes and the modes without a chapter.
// Everything is read from the game's own tables and functions, never typed in.
import { readFile } from "node:fs/promises";
import { warDocs } from "./guide-war.mjs";
export { bossSkills } from "./guide-bosses.mjs";

const game = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);

// Runs inside the game's bundle, which is why it may use the bundle's names.
// facts: lines added to a Wiki passage, by "chapter:key". docs: passages of their own.
/* global extensions Lk Fi x$ k$ Rc L5 southGateServices uiText Zr xh Wl tI oI ki As G7 du KNIGHTS_ID KNIGHTS_HINT PRISON_ID PRISON_HINT ABYSS_ID ABYSS_HINT SPHINX_ID SPHINX_HINT TURTLE_ID TURTLE_HINT ICE_ID ICE_HINT raidJobHint Ri sK eK o8 expeditionBossHpTags Ae Zt We pt Xe jr qi dg $n It we Ue Is d S kt jt uu kn ig ry un wn n8 e8 _u t8 TL Vo Jd ua _e La kl Dr An ej xn pV isRaidStage stageEnemyDefinition */
export function gameData({ looks, squares }) {
  const facts = {}, docs = [];
  const fact = (id, ...lines) => { for (const line of lines) if (line) (facts[id] ??= []).push(line); };
  const plain = text => String(text).replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const round = (n, digits) => String(Number(n.toFixed(digits)));
  const percent = n => (n >= .1 ? round(n * 100, 1) : n >= .01 ? round(n * 100, 2) : round(n * 100, 3)) + "%";
  const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
  const stages = We.filter(stage => stage.map && !stage.storyOnly && pt[stage.id]), stageName = stage => d(stage.name);
  const inStage = stage => [...new Set([...stage.monsters, ...(pt[stage.id].waves ?? []).flatMap(wave => wave.pool), ...pt[stage.id].bosses.map(boss => boss.id),
    pt[stage.id].rareMob?.id, pt[stage.id].rare?.id])].filter(id => Xe[id]);
  // Several versions of an item can share a name and a Wiki entry. Festival versions have their own.
  const label = id => kt(id) + (Ae[id].season ? " 🏮" : "");
  const homes = new Map();
  for (const stage of stages) for (const id of inStage(stage)) homes.set(id, [...homes.get(id) ?? [], stage]);

  // The roll in dropEnemyGear, with every difficulty slider at its lowest (Dr = 1).
  function gearOdds(id) {
    // Anything the Wiki keeps quiet about stays that way.
    const table = (qi[id] ?? []).every(row => eK().has(row.id)) ? qi[id] ?? [] : [], def = Xe[id];
    if (!table.length) return null;
    const byName = Map.groupBy(table, row => label(row.id));
    if (!def.boss) return { rolls: 0, items: [...byName].map(([name, rows]) => [name, 1 - rows.reduce((none, row) => none * (1 - Math.min(1, ry(row.id, row.rate, false) * 2)), 1)]) };
    const weights = table.map(row => [row.id, ry(row.id, row.rate, true)]), sum = weights.reduce((total, [, weight]) => total + weight, 0);
    const chance = def.gearRollChance ?? 1 - weights.reduce((none, [, weight]) => none * (1 - Math.min(1, weight)), 1), rolls = Math.max(1, def.lootRolls ?? 1);
    if (def.uniqueLoot) {
      // Each successful roll takes its item off the table, which starts over once it is empty.
      const missed = (name, left, pool) => {
        if (!left) return 1;
        const total = pool.reduce((all, [, weight]) => all + weight, 0);
        return (1 - chance) * missed(name, left - 1, pool) + chance * pool.reduce((none, row) => label(row[0]) === name ? none :
          none + row[1] / total * missed(name, left - 1, pool.length > 1 ? pool.filter(other => other !== row) : weights), 0);
      };
      return { rolls, any: 1 - (1 - chance) ** rolls, items: [...byName].map(([name]) => [name, 1 - missed(name, rolls, weights)]) };
    }
    return { rolls, any: 1 - (1 - chance) ** rolls, items: [...byName].map(([name, rows]) => [name, 1 - (1 - chance * rows.reduce((total, row) => total + ry(row.id, row.rate, true), 0) / sum) ** rolls]) };
  }
  if (Dr(An) !== 1) throw Error("The default difficulty changes drop rates");

  const drops = new Map(); // item name -> [[monster, chance]]
  // Only ordinary expeditions have the Normal/Easy switch. A raid has levels that multiply the odds instead (killEnemy).
  const levelsOf = places => places.map(stage => pt[stage.id].raidLevels).find(Boolean);
  const raidOdds = (chance, boss, levels) => levels.map(({ name, loot, count }) => `${name} ${percent(chance * loot / (boss ? 1 : count))}`);
  const cardRate = (id, places) => {
    const boss = !!Xe[id].boss, chance = boss ? kl.boss : kl.mob, levels = levelsOf(places), ordinary = places.some(stage => !isRaidStage(stage.id));
    const easy = `出發前「模式」選「簡單」時${boss ? "不掉" : "減半"}`;
    if (!levels) return percent(chance) + (ordinary ? `（${easy}）` : "");
    const [first, ...rest] = raidOdds(chance, boss, levels);
    return ordinary ? `${percent(chance)}（一般遠征，${easy}；大型遠征 ${[first, ...rest].join("，")}）` : `${first.split(" ")[1]}（大型遠征${levels[0].name}難度；${rest.join("；")}）`;
  };
  for (const [id, places] of homes) {
    const def = Xe[id], odds = gearOdds(id), lines = [];
    lines.push([!def.boss && `基礎 HP ${def.hp.toLocaleString("en-US")}`, `基礎攻擊 ${def.damage}`, def.speed ? `移動速度 ${def.speed}` : "不會移動", `基礎經驗 ${def.exp.toLocaleString("en-US")}`,
      def.ranged && "遠程攻擊", def.flee && "會逃跑"].filter(Boolean).join("；") + "。難度與局內時間會再調整。");
    if (odds) {
      for (const [item, chance] of odds.items) drops.set(item, [...drops.get(item) ?? [], [id, chance]]);
      lines.push(`裝備掉落率（每次擊殺，${levelsOf(places) ? `大型遠征${levelsOf(places)[0].name}難度` : "難度滑桿最低"}）：${odds.items.map(([item, chance]) => `${item} ${percent(chance)}`).join("、")}。` +
        (def.boss ? `至少掉一件 ${percent(odds.any)}，最多 ${odds.rolls} 件。` : ""));
    }
    const festival = places.every(stage => stage.season), pet = $n[id];
    if (dg[id] && !(def.boss && festival)) lines.push(`卡片掉落率：${jt(dg[id])} ${cardRate(id, places)}。`);
    if (pet && !pet.from && !pet.secret && !pet.canDrop) lines.push(`寵物蛋掉落率：${percent(pet.fixedEggChance ?? un(!!def.boss))}。`);
    for (const stage of places) {
      const rare = pt[stage.id].rareMob;
      if (rare?.id === id) lines.push(`${stageName(stage)}的稀有魔物：${clock(rare.t)} 有 ${percent(rare.chance)} 機率出現。`);
    }
    fact(`monsters:${id}`, ...lines);
  }

  for (const [id, places] of homes) {
    const card = dg[id], boss = !!Xe[id].boss;
    if (sK().has(card) && !(boss && places.every(stage => stage.season))) fact(`cards:${card}`, `掉落率：${uu(id)} ${cardRate(id, places)}。`);
  }

  const tiersOf = id => [...new Set((drops.get(label(id)) ?? []).flatMap(([monster]) => homes.get(monster).map(stage => stage.tier)))].sort();
  const jobName = id => d(_e(id).name);
  // Bard and dancer are one job with two names.
  const forJob = (word, id) => [...new Set([jobName(id), La(_e(id), "f")])].map(name => `${word}:${name}`);
  const usable = item => {
    const jobs = TL(item);
    if (!jobs?.length) return "所有職業";
    const names = new Set(jobs), first = jobs.filter(id => !_e(id).base);
    return first.length ? [...first.map(id => jobName(id)), ...jobs.filter(id => _e(id).base && !names.has(_e(id).base)).map(jobName)].join("、") + (jobs.some(id => names.has(_e(id).base)) ? "（含其二轉與進階）" : "") : jobs.map(jobName).join("、") + "（含其進階）";
  };
  const gear = Object.values(Ae).filter(item => !item.starter && drops.has(label(item.id)) && eK().has(item.id));
  for (const item of gear) {
    const slots = [0, 1, 2, 3, 4, 5].map(quality => ig(item.id, quality) ?? 0);
    fact(`equip:${item.id}`,
      item.bonuses.length && `固有加成（每一件都有）：${wn(item.bonuses).map(plain).join("、")}。`,
      `可用職業：${usable(item)}${item.gender ? `，限${item.gender === "m" ? "男性" : "女性"}` : ""}。${item.slot === "weapon" ? Vo(item) ? "雙手武器，不能裝備盾牌。" : "單手武器。" : ""}`,
      `依品質的卡片孔：${slots.some(Boolean) ? slots.map((n, quality) => `${Ue[quality].name} ${n}`).join("、") : "無"}。`,
      ...tiersOf(item.id).map(tier => {
        const [low, high] = [0, 4].map(quality => kn({ itemId: item.id, tier, quality, refine: 0 }));
        const values = [["atk", "ATK"], ["matk", "MATK"], ["def", "DEF"]].filter(([key]) => high[key]).map(([key, name]) => `${name} ${low[key]}${high[key] !== low[key] ? `（普通）到 ${high[key]}（傳說）` : ""}`);
        return values.length && `T${tier} 基礎能力（未精煉）：${values.join("、")}。`;
      }),
      `掉落率（每次擊殺，難度滑桿最低）：${drops.get(label(item.id)).sort((a, b) => b[1] - a[1]).map(([monster, chance]) => `${uu(monster)} ${percent(chance)}`).join("、")}。`);
  }

  // What the in-game skill panel shows for a skill that has just been learned.
  const amount = (effect, value) => effect.fmt === "pct" ? round(value * 100, 1) + "%" : effect.fmt === "s" ? round(value, 1) + " 秒" : round(value, 1);
  const skills = {};
  for (const [id, skill] of Object.entries(we)) {
    const parts = [], needs = [skill.needsShield && "盾牌", skill.weapons && skill.weapons.map(type => Jd[type]()).join("或")].filter(Boolean);
    if (needs.length) parts.push(`需要裝備${needs.join("與")}。`);
    let weapon = null;
    if (typeof skill.create === "function") try { weapon = skill.create(); } catch { weapon = null; }
    if (weapon) {
      const numbers = [], cooldown = weapon.cdBase ?? weapon.cooldown?.(), damage = weapon.cfg?.dmg?.(1) * (weapon.dmgScale ?? 1);
      if (cooldown > 0) numbers.push(`基礎冷卻 ${round(cooldown, 2)} 秒`);
      if (damage > 0) numbers.push(`每擊基礎傷害 ${round(damage, 1)}`);
      for (const effect of weapon.effects ?? []) if (effect.fmt && Number.isFinite(effect.base)) numbers.push(`${d(effect.label)} ${amount(effect, effect.base)}${effect.max ? `（上限 ${amount(effect, effect.max)}）` : ""}`);
      if (numbers.length) parts.push(`剛學會時：${numbers.join("；")}。`);
    }
    if (parts.length) skills[id] = parts;
  }

  const talents = {};
  for (const [id, talent] of Object.entries(It)) if (talent.maxRank > 2)
    talents[id] = Array.from({ length: talent.maxRank - 2 }, (_, i) => `Lv ${i + 2} · ${plain(talent.desc(i + 2))}`);

  for (const stage of stages) {
    const script = pt[stage.id], name = stageName(stage), at = { section: "stages", key: stage.id, entry: name, path: ["關卡圖鑑", name] };
    // A raid moves on by floors, not by the clock.
    if (!isRaidStage(stage.id)) docs.push({ ...at, id: `stages:${stage.id}-waves`, words: [`時程:${name}`], title: `${name}・出怪時程`, text: [
      `T${stage.tier}，每局 ${clock(script.runLength)}。${script.jobExp ? `職業經驗 ×${script.jobExp}。` : ""}${script.mobExp ? `普怪經驗 ×${script.mobExp}。` : ""}`,
      ...(script.waves ?? []).map(wave => `${clock(wave.from)}–${clock(Math.min(wave.to, script.runLength))}：${[...new Set(wave.pool.map(uu))].join("、")}；每秒約 ${round(wave.perSecond, 1)} 隻，同時最多 ${wave.maxAlive} 隻（怪物數量最低時）`),
      ...script.bosses.map(boss => boss.t == null ? "" : `${clock(boss.t)}：${Xe[boss.id]?.boss === "mvp" ? "MVP" : "小頭目"} ${uu(boss.id)}`)].filter(Boolean).join("\n") });
    const levels = pt[stage.id].raidLevels, raid = levels ? `大型遠征的${levels[0].name}難度：` : "";
    docs.push({ ...at, id: `stages:${stage.id}-loot`, words: [`掉落率:${name}`], title: `${name}・裝備掉落率`, text: [`${raid}每次擊殺的機率${raid ? `。普怪的機率在${levels.slice(1).map(({ name, loot }) => `${name} ×${loot}`).join("、")}；頭目也會提高，但不能直接乘上倍數，${levels.filter(({ rolls }) => rolls).map(({ name, rolls }) => `${name}多判定 ${rolls} 次`).join("、")}。` : "，難度滑桿最低。怪物更多、更強時機率更高。"}`,
      ...inStage(stage).map(id => { const odds = gearOdds(id); return odds && `${uu(id)}：${odds.items.map(([item, chance]) => `${item} ${percent(chance)}`).join("、")}`; }).filter(Boolean)].join("\n") });
  }

  const table = (id, section, title, path, entry, rows, words) => { if (rows.length) docs.push({ id, section, title, path, entry, words, text: rows.join("\n") }); };
  // Everything a stage can give, and which stage gives what.
  const eggOdds = id => { const pet = $n[id]; return pet && !pet.from && !pet.secret && !pet.canDrop ? pet.fixedEggChance ?? un(!!Xe[id].boss) : 0; };
  const cardOdds = (id, stage) => dg[id] && sK().has(dg[id]) && !(Xe[id].boss && stage.season) ? Xe[id].boss ? kl.boss : kl.mob : 0;
  for (const stage of stages) {
    const name = stageName(stage), ids = inStage(stage), grouped = (odds, thing) => [...Map.groupBy(ids.filter(id => odds(id, stage)), id => odds(id, stage))].map(([chance, list]) => `${percent(chance)}：${[...new Set(list.map(thing))].join("、")}`).join("；");
    const levels = pt[stage.id].raidLevels, cardsOf = boss => [...new Set(ids.filter(id => !!Xe[id].boss === boss && cardOdds(id, stage)).map(id => jt(dg[id])))].join("、");
    const cards = grouped(cardOdds, id => jt(dg[id])), eggs = grouped(eggOdds, uu);
    docs.push({ section: "stages", key: stage.id, entry: name, path: ["關卡圖鑑", name], id: `stages:${stage.id}-treasures`, words: [`掉落率:${name}`], title: `${name}・卡片與寵物蛋掉落率`, text: [
      cards && (levels ? `卡片（每次擊殺）。頭目：${raidOdds(kl.boss, true, levels).join("、")}（${cardsOf(true)}）。普怪：${raidOdds(kl.mob, false, levels).join("、")}（${cardsOf(false)}）。` : `卡片（每次擊殺）${cards}。`), eggs && `會掉寵物蛋的魔物（每次擊殺）${eggs}。`, stage.tier >= L5 && "頭目還會掉寶石。", isRaidStage(stage.id) ? "大型遠征沒有一般遠征的「模式」選項，所以每種難度的頭目都會掉卡。" : "出發前「模式」選「簡單」時，普怪掉卡率減半，頭目不掉卡。"].filter(Boolean).join("\n") });
  }
  const itemsIn = stage => [...new Set(inStage(stage).flatMap(id => gearOdds(id)?.items.map(([item]) => item) ?? []))];
  docs.push({ section: "stages", entry: stageName(stages[0]), path: ["關卡圖鑑", "各關卡掉落"], id: "equip:where", words: ["出處:"], title: "每一關會掉的裝備",
    text: stages.map(stage => `${stageName(stage)}（T${stage.tier}）：${itemsIn(stage).join("、")}`).join("\n") });

  // How the odds change: killEnemy, dropEnemyGear and partyScale of the game.
  const kills = chance => [.5, .9].map(goal => Math.ceil(Math.log(1 - goal) / Math.log(1 - chance)).toLocaleString("en-US"));
  docs.push({ section: "run", entry: "難度", path: ["遠征", "難度"], id: "run:easy-mode", title: "簡單模式在哪裡選", text: [
    "選好關卡、出發前的難度設定裡有「模式」，可以選「正常」或「簡單」。大型遠征與劇情關卡沒有這個選項。",
    `選「簡單」：怪物的生命與傷害較低，但戰利品減少：普怪掉卡率減半（${percent(kl.mob * Lk)}）、頭目不掉卡片，高品質裝備較少，也不能勾選挑戰。`,
    ...stages.filter(stage => pt[stage.id].raidLevels).map(stage => { const levels = pt[stage.id].raidLevels; return `大型遠征「${stageName(stage)}」沒有這個「模式」選項，而是選${levels.map(({ name }) => name).join("、")}${"一二三四五"[levels.length - 1]}種難度。這裡的「${levels[0].name}」只是最低難度，頭目仍會掉卡：${raidOdds(kl.boss, true, levels).join("、")}。`; }),
  ].join("\n") });
  const raised = key => Dr(Object.fromEntries(Fi.map(slider => [slider.key, slider[key] ?? slider.max]))), solo = raised("soloMax"), group = raised("max"), sizes = x$.slice(2).map((scale, i) => ({ ...scale, players: i + 2, gain: k$[i + 2] }));
  docs.push({ section: "run", entry: "難度", path: ["遠征", "掉落機率"], id: "run:drop-rules", words: ["掉寶:"], title: "掉寶率、掉卡率與掉裝率怎麼算", text: [
    `掉卡率：普怪與菁英怪每隻 ${percent(kl.mob)}，頭目 ${percent(kl.boss)}。一般遠征的「模式」選「簡單」時，普怪 ${percent(kl.mob * Lk)}，頭目不掉卡。`,
    "掉裝率：每件裝備、每種魔物不同，請看各關卡的裝備掉落率。普怪約 0.09%～0.3%，頭目高得多。",
    `寵物蛋：多數魔物 ${percent(un(false))}，頭目 ${percent(un(true))}。帳號已有的寵物不會再掉蛋。`,
    `能提高掉落機率的只有難度滑桿與大型遠征的難度。滑桿全滿時，單人 ×${round(solo, 2)}（普怪掉卡 ${percent(kl.mob * solo)}、頭目 ${percent(kl.boss * solo)}），組隊 ×${round(group, 2)}（頭目 ${percent(kl.boss * group)}）。「敵人數量」單人最高 500%，組隊最高 350%。只調這個滑桿時，350% 的戰利品倍率為 ×1.3，之後每增加 50 個百分點再加 0.05，500% 時為 ×1.45。擊殺更多怪物也會增加掉落判定次數。`,
    "尋寶率只提高裝備的品質，不會提高掉落機率。LUK 等素質、裝備與卡片也不會提高掉寶、掉卡或掉裝機率。",
    `普怪掉卡 ${percent(kl.mob)} 時，擊殺 ${kills(kl.mob)[0]} 隻約有一半機會拿到，${kills(kl.mob)[1]} 隻約九成。頭目 ${percent(kl.boss)} 時是 ${kills(kl.boss)[0]} 隻與 ${kills(kl.boss)[1]} 隻。每次擊殺獨立計算，沒有保底。`].join("\n") });
  docs.push({ section: "online", entry: "掉落與選卡", path: ["組隊", "人數與獎勵"], id: "online:rules", words: ["組隊:"], title: "組隊人數對怪物、經驗與掉寶的影響", text: ["一般遠征與單人相比：",
    ...sizes.map(({ players, count, hp, boss, gain }) => `${players} 人：怪物數量 ×${count}，普怪 HP ×${hp}，頭目 HP ×${boss}。每隻普怪掉卡率與寵物蛋掉落率 ÷${count}（掉卡 ${percent(kl.mob / count)}），局內升級經驗與金幣 ×${gain}。`),
    "因為怪物也等比例變多，整場的普怪掉卡機會和單人差不多。菁英怪與頭目的掉卡率、所有魔物的掉裝率都不會因組隊下降，所以組隊整場掉的裝備比較多。",
    "裝備與卡片每人各得一份，不用搶。角色的 Base 與 Job 經驗也不均分：隊友擊殺時，沒有倒下的隊員都得到整隻的經驗。",
    `組隊時難度滑桿的上限較低，掉落最高 ×${round(group, 2)}；單人最高 ×${round(solo, 2)}。`].join("\n") });

  // "The green dragon": what monsters look like, one line each with what they drop.
  const pictures = new Map();
  for (const [id, places] of homes) {
    if (!looks[id]) continue;
    const [colors, shape] = looks[id], gear = gearOdds(id)?.items.map(([item, chance]) => `${item} ${percent(chance)}`).join("、"), card = cardOdds(id, places[0]);
    fact(`monsters:${id}`, `外觀：${colors.map(color => color + "色").join("、")}，${shape}。`);
    const line = `${Xe[id].boss ? "頭目 " : ""}${uu(id)}【${colors.map(color => color + "色").join("、")}；${shape}】出沒：${places.map(stageName).join("、")}。裝備：${gear || "不掉裝備"}。${card ? `卡片：${jt(dg[id])} ${percent(card)}。` : ""}`;
    pictures.set(colors[0], [...pictures.get(colors[0]) ?? [], line]);
  }
  for (const [color, lines] of pictures) table(`monsters:look-${color}`, "monsters", `${color}色的魔物`, ["魔物圖鑑", "依外觀"], uu([...homes.keys()][0]), [...new Set(lines)], ["外觀:"]);

  // Both squares, from where the game puts everyone.
  const people = [{ id: "captain", name: d("Capitán de expediciones") }, ...southGateServices(squares.gacha, null, () => {}, [], { id: "postman", name: d("Cartero") }, extensions.townNpcs), { id: "tower", name: d("Guardián de la Torre") }, { id: "skilltest", name: uiText("技能測試場") }];
  const uses = { vendor: "賣掉裝備與卡片換卡普拉點數、購買精煉礦石", armory: "買武器、逛收藏商店", smith: "精煉裝備", jeweler: "粉碎、製作與鑲嵌寶石", chronicle: "看成就、解鎖技能封印與抽卡特權", petkeeper: "買寵物配件、進化寵物", presets: "儲存與切換整套素質、天賦、裝備、卡片與外觀",
    stylist: "免費換髮型、髮色與染色", librarian: "看 Wiki、問 AI 圖書館員", postman: "收信、看公告、領附件、寫信給管理員", festival: "從列表選燈籠節或薑餅城雪夜祭：出發、開扭蛋與聖誕禮物、做香與許願襪", "new-year": "開願望轉蛋與元旦轉蛋、前往天津跨年祭", event: "特殊副本、世界王與螞蟻地獄、哥布靈營地防衛戰",
    captain: "單人選關、續玩、組隊與快速組隊", "pk-arena": "報名 PK 場", "card-gacha": "用未鑲嵌的卡片和卡普拉點數抽卡", tower: "挑戰無盡之塔", skilltest: "測試技能傷害" };
  const side = (n, more, less) => Math.abs(n) < 1 ? "" : `${n > 0 ? more : less} ${Math.round(Math.abs(n))} 格`, spot = (x, y, up, down) => [side(x, "右", "左"), side(y, down, up)].filter(Boolean).join("、") || "旁邊";
  const { south, arrival, fountain } = squares;
  docs.push({ section: "plaza", entry: "廣場與南門", path: ["普隆德拉廣場與南門", "NPC 位置"], id: "plaza:npcs", words: ["NPC:"], title: "所有 NPC 的位置與用途", text: ["靠近 NPC 後按交談鍵，或直接點選。位置都從你剛抵達該廣場時站的地方算起，格數為約略值。鏡頭轉動過的話，方向會跟著改變。南門的上方是城門。",
    ...people.map(({ id, name, position }) => {
      const gate = south[id] ?? position, square = fountain[id];
      return `${name}：${uses[id] ? uses[id] + "。" : ""}${gate ? `南門：${spot(gate.x, gate.y - arrival, "往上", "往下")}。` : "南門沒有。"}${square ? `噴泉廣場：${spot(square[0] / 32, (square[1] - fountain.arrival) / 32, "往上", "往下")}。` : "噴泉廣場沒有。"}`;
    })].join("\n") });

  // The same facts seen from the other side.
  const where = id => `${uu(id)}（${Xe[id].boss === "mvp" ? "MVP，" : Xe[id].boss ? "小頭目，" : ""}${homes.get(id).map(stageName).join("、")}）`;
  const seen = [...homes.keys()].filter(id => jr[id]), byStage = pick => {
    const chosen = seen.filter(pick), rows = Map.groupBy(chosen, id => stageName(homes.get(id)[0]));
    return [...rows].map(([stage, ids]) => `${stage}：${ids.map(id => (Xe[id].boss === "mvp" ? "MVP " : Xe[id].boss ? "小頭目 " : "") + uu(id)).join("、")}`);
  };
  const first = where(seen[0]) && uu(seen[0]);
  for (const [key, label] of Object.entries(_u)) {
    const name = d(label);
    table(`monsters:weak-${key}`, "monsters", `弱點是${name}的魔物`, ["魔物圖鑑", "依弱點"], first, byStage(id => n8(jr[id].element).includes(key)), [`弱點:${name}`]);
    table(`monsters:element-${key}`, "monsters", `${name.replace(/屬性$/u, "")}屬性的魔物`, ["魔物圖鑑", "依屬性"], first, byStage(id => jr[id].element === key), [`屬性:${name}`]);
  }
  for (const [key, label] of Object.entries(e8)) table(`monsters:race-${key}`, "monsters", `${d(label)}種族的魔物`, ["魔物圖鑑", "依種族"], first, byStage(id => jr[id].race === key), [`種族:${d(label)}`]);
  for (const [key, label] of Object.entries(t8)) table(`monsters:size-${key}`, "monsters", `${d(label)}魔物`, ["魔物圖鑑", "依體型"], first, byStage(id => jr[id].size === key), [`體型:${d(label)}`]);

  table("monsters:elements", "monsters", "屬性相剋", ["魔物圖鑑", "屬性相剋"], first, Object.entries(_u).map(([key, label]) => {
    const weak = n8(key).map(id => d(_u[id])), resists = o8(key);
    return `${d(label).replace(/屬性$/u, "")}屬性的魔物：${weak.length ? `弱點是${weak.join("、")}` : "沒有弱點"}${resists ? `，抵抗${d(_u[resists])}` : ""}`;
  }), ["相剋:"]);

  // "Which one is the highest" needs everything side by side.
  const ranked = (rows, unit, count) => [...Map.groupBy(rows.sort((a, b) => b[0] - a[0]).slice(0, count), ([value]) => value)].map(([value, list]) => `${value.toLocaleString("en-US")}${unit}：${[...new Set(list.map(([, name]) => name))].join("、")}`);
  const gains = seen.flatMap(id => homes.get(id).map(stage => [Number(round(Xe[id].exp * (Xe[id].boss ? 1 : pt[stage.id].mobExp ?? 1), 1)), `${uu(id)}（${stageName(stage)}）`, !!Xe[id].boss]));
  table("monsters:top-exp", "monsters", "經驗最多的魔物", ["魔物圖鑑", "排行"], first, ["每隻的基礎經驗，已含關卡的普怪經驗倍率。等級比魔物高會再減少。", "普怪：", ...ranked(gains.filter(row => !row[2]), "", 18), "小頭目與 MVP：", ...ranked(gains.filter(row => row[2]), "", 14)], ["排行:經驗"]);
  const health = seen.filter(id => Xe[id].boss).flatMap(id => homes.get(id).filter(stage => !isRaidStage(stage.id) && !pt[stage.id].story).map(stage => {
    const text = plain(expeditionBossHpTags(pt[stage.id], stageEnemyDefinition(pt[stage.id], id))), hp = Number(text.split(d("Normal")).at(-1).replace(/\D/g, ""));
    return [hp, `${uu(id)}（${stageName(stage)}）`];
  }));
  table("monsters:top-hp", "monsters", "血量最高的頭目", ["魔物圖鑑", "排行"], first, ["單人一般模式的預設 HP。大型遠征的頭目另計。", ...ranked(health, "", 20)], ["排行:血量"]);

  // "+2 STR" and "+3 STR" are one effect. Written-out effects stay with their own card.
  const effectOf = text => /^[+-][\d.]+%? ?(.{1,14})$/u.exec(text)?.[1] ?? /^(.{1,12}?) [+-][\d.]+%?$/u.exec(text)?.[1];
  const slotName = Object.fromEntries(ua.map(slot => [slot.gear, slot.name]));
  const compound = { weapon: "武器", armor: "護甲", shield: "盾牌", garment: "披肩", shoes: "鞋子", headgear: "頭部", accessory: "飾品" };
  function byEffect(section, noun, path, things) {
    const groups = new Map();
    for (const { name, effects } of things) for (const text of effects) {
      const own = plain(text).replace(/^★ /u, ""), effect = effectOf(own);
      if (effect) groups.set(effect, [...groups.get(effect) ?? [], [name, own]]);
    }
    const entry = things[0].entry;
    for (const [effect, rows] of groups) {
      const size = text => Math.abs(parseFloat(/[+-][\d.]+/.exec(text)[0]));
      const values = Map.groupBy(rows.sort((a, b) => size(b[1]) - size(a[1])), row => row[1]);
      table(`${section}:effect-${effect}`, section, `${effect}的${noun}`, path, entry, [...values].map(([value, list]) => `${value}：${[...new Set(list.map(([name]) => name))].join("、")}`), [`${noun}:${effect}`]);
    }
  }
  byEffect("cards", "卡片", ["各部位卡片", "依效果"], Object.values(Zt).filter(card => sK().has(card.id)).map(card => ({ name: `${jt(card.id)}（${compound[card.compound] ?? card.compound}）`, entry: jt(card.id), effects: wn(card.bonuses) })));
  byEffect("equip", "裝備", ["各部位裝備", "依 ★ 效果"], gear.flatMap(item => tiersOf(item.id).map(tier => ({ name: `${label(item.id)}（${slotName[item.slot]}，T${tier}）`, entry: kt(item.id),
    effects: wn(Ri({ itemId: item.id, tier, quality: 0, refine: 0, cards: [], affixes: [] })) }))));
  byEffect("pets", "寵物", ["寵物", "依忠誠加成"], Object.values($n).filter(pet => !pet.secret).map(pet => ({ name: d(pet.petName ?? Xe[pet.id]?.name ?? pet.id), entry: uu(pet.id), effects: wn(pet.bonuses) })));

  const weapons = gear.filter(item => item.slot === "weapon");
  for (const [key, name, items] of [["atk", "ATK", weapons], ["matk", "MATK", weapons], ["def", "DEF", gear.filter(item => item.slot !== "weapon")]]) {
    const tiers = [...new Set(items.flatMap(item => tiersOf(item.id)))].sort().toReversed();
    table(`equip:top-${key}`, "equip", `基礎 ${name} 最高的裝備`, ["各部位裝備", "排行"], kt(items[0].id), ["傳說品質、未精煉的基礎值，不含詞綴與加成。", ...tiers.flatMap(tier => {
      const rows = items.filter(item => tiersOf(item.id).includes(tier)).map(item => [kn({ itemId: item.id, tier, quality: 4, refine: 0 })[key], `${label(item.id)}（${item.wtype ? Jd[item.wtype]() : slotName[item.slot]}）`]).filter(([value]) => value);
      return rows.length ? [`T${tier}：`, ...ranked(rows, ` ${name}`, tier === tiers[0] ? 18 : 8)] : [];
    })], [`排行:${name}`]);
  }
  for (const id of new Set(weapons.flatMap(item => TL(item) ?? []))) {
    const own = weapons.filter(item => TL(item)?.includes(id)), kinds = Map.groupBy(own, item => Jd[item.wtype]());
    const restricted = gear.filter(item => item.slot !== "weapon" && TL(item)?.includes(id));
    table(`equip:job-${id}`, "equip", `${jobName(id)}可用的武器與專屬裝備`, ["各部位裝備", "依職業"], kt(own[0].id), [`能用的武器類型：${[...kinds.keys()].join("、")}。沒有列出職業限制的防具與飾品所有職業都能穿。`,
      ...[...kinds].map(([kind, items]) => `${kind}：${[...new Set(items.map(item => `${label(item.id)}（T${tiersOf(item.id).join("／T")}）`))].join("、")}`),
      ...(restricted.length ? [`有職業限制、但${jobName(id)}能穿的裝備：${[...new Set(restricted.map(item => label(item.id)))].join("、")}`] : [])], forJob("職業", id));
  }

  // The game's own score of an item for a job. It is the number behind GS, the
  // closest thing the game has to a recommendation.
  const compoundCards = Object.values(Zt).filter(card => sK().has(card.id) && !/\[/.test(jt(card.id))), best = (rows, count) => [...Map.groupBy(rows.filter(([value]) => value > 0).sort((a, b) => b[0] - a[0]), row => row[1])].slice(0, count).map(([name, [[value]]]) => `${name} ${value}`).join("、");
  for (const id of new Set(weapons.flatMap(item => TL(item) ?? []))) {
    const wears = gear.filter(item => !TL(item)?.length || TL(item).includes(id)), score = (item, tier) => Math.round(tI({ itemId: item.id, tier, quality: 4, refine: 0, cards: [], affixes: [] }, id) * (Vo(item) ? oI : 1));
    table(`equip:best-${id}`, "equip", `${jobName(id)}裝備分數最高的裝備`, ["各部位裝備", "依職業"], kt(wears[0].id), ["遊戲替這個職業算出的裝備分數（GS），以傳說品質、未精煉、無詞綴與卡片計算。分數高代表整體價值高，不保證適合每種打法。",
      ...[4, 3, 2].flatMap(tier => { const there = wears.filter(item => tiersOf(item.id).includes(tier)); return [`T${tier}：`, ...ua.map(slot => slot.gear).filter((slot, i, all) => all.indexOf(slot) === i).map(slot => { const text = best(there.filter(item => item.slot === slot).map(item => [score(item, tier), label(item.id)]), tier === 4 ? 4 : 2); return text && `${slotName[slot]}：${text}`; }).filter(Boolean)]; })], forJob("推薦裝備", id));
    table(`cards:best-${id}`, "cards", `${jobName(id)}裝備分數最高的卡片`, ["各部位卡片", "依職業"], jt(compoundCards[0].id), ["遊戲替這個職業算出的卡片分數（GS）。分數高代表整體價值高，不保證適合每種打法。",
      ...[...Map.groupBy(compoundCards, card => card.compound)].map(([kind, cards]) => `${compound[kind] ?? kind}：${best(cards.map(card => [Math.round(Wl(card.id, id)), jt(card.id)]), 6)}`)], forJob("推薦卡片", id));
  }

  // Every level, with the sum so far: "how much from 50 to 60" is a subtraction.
  const steps = (last, next) => { let sum = 0; return Array.from({ length: last - 1 }, (_, i) => { const need = Math.round(next(i + 1)); sum += need; return `Lv ${i + 1} 升 ${i + 2}：${need.toLocaleString("en-US")}（從 Lv 1 累計 ${sum.toLocaleString("en-US")}）`; }); };
  table("progress:base-exp", "progress", "基本等級每一級所需經驗", ["等級", "經驗表"], "基本等級經驗", steps(99, Zr), ["經驗:基本"]);
  table("progress:job-exp", "progress", "職業等級每一級所需經驗", ["等級", "經驗表"], "兩種不同的等級", steps(50, level => xh(level, {})), ["經驗:職業"]);

  // What to bring to a stage, from the traits of everything that appears there.
  const hints = { [KNIGHTS_ID]: KNIGHTS_HINT, [PRISON_ID]: PRISON_HINT, [ABYSS_ID]: ABYSS_HINT, [SPHINX_ID]: SPHINX_HINT, [TURTLE_ID]: TURTLE_HINT, [ICE_ID]: ICE_HINT };
  for (const stage of stages) {
    const name = stageName(stage), here = inStage(stage).filter(id => jr[id]), mobs = here.filter(id => !Xe[id].boss), bosses = here.filter(id => Xe[id].boss);
    const count = (ids, keysOf, names) => [...Map.groupBy(ids.flatMap(id => keysOf(jr[id]).map(key => [key, id])), ([key]) => key)].sort((a, b) => b[1].length - a[1].length).map(([key, list]) => `${d(names[key])} ${list.length} 種（${list.map(([, id]) => uu(id)).join("、")}）`).join("；");
    const weak = trait => n8(trait.element), plainOnes = mobs.filter(id => !n8(jr[id].element).length);
    docs.push({ section: "stages", key: stage.id, entry: name, path: ["關卡圖鑑", name], id: `stages:${stage.id}-tactics`, words: [`攻略:${name}`], title: `${name}・弱點與打法`, text: [
      hints[stage.id] && `頭目打法：${d(hints[stage.id])}`,
      mobs.length && `普怪的弱點：${[count(mobs, weak, _u), plainOnes.length && `沒有弱點 ${plainOnes.length} 種（${plainOnes.map(uu).join("、")}）`].filter(Boolean).join("；")}`,
      mobs.length && `普怪的種族：${count(mobs, trait => [trait.race], e8)}`, mobs.length && `普怪的體型：${count(mobs, trait => [trait.size], t8)}`,
      mobs.some(id => Xe[id].ranged) && `會遠程攻擊：${mobs.filter(id => Xe[id].ranged).map(uu).join("、")}`,
      ...bosses.map(id => `${Xe[id].boss === "mvp" ? "MVP" : "小頭目"} ${uu(id)}：${d(_u[jr[id].element])}${/屬性$/u.test(d(_u[jr[id].element])) ? "" : "屬性"}、${d(e8[jr[id].race])}、${d(t8[jr[id].size])}，${weak(jr[id]).length ? `弱點 ${weak(jr[id]).map(key => d(_u[key])).join("、")}` : "沒有弱點"}`)].filter(Boolean).join("\n") });
  }

  // The options window, tab by tab, as the player sees it.
  const tab = ki, body = As("opt-body"), clean = node => plain(node?.innerHTML ?? ""), start = { section: "start", entry: "操作", path: ["新手上路", "遊戲選項"], words: ["設定:"] };
  try {
    for (const { id, label: name } of G7) {
      ki = id; du();
      const rows = [...body.querySelectorAll(".opt-row")].filter(row => !row.matches("[data-local-diag] *")).map(row => {
        const choices = [...row.querySelectorAll("button")].map(clean).filter(Boolean);
        return `${clean(row.querySelector("b"))}${row.querySelector("small") ? `：${clean(row.querySelector("small"))}` : ""}${choices.length > 1 ? `（${choices.join("／")}）` : ""}`;
      });
      if (id === "controls") {
        const keys = [...body.querySelectorAll(".opt-keys")].map(list => { const cells = [...list.children].map(clean); return cells.flatMap((cell, i) => i % 2 ? [`${cells[i - 1]}：${cell}`] : []); });
        const touch = [["Un dedo", "Moverse (joystick)"], ["Toque corto", "Ir andando hasta ahí"], ["Dos dedos", "Girar la cámara y hacer zoom"], ["❚❚", "Pausa"]].map(pair => pair.map(text => d(text)).join("："));
        rows.unshift(`鍵盤與滑鼠：${keys[0]?.join("；")}`, `手機觸控：${touch.join("；")}`, `手把：${keys[1]?.join("；")}`);
      }
      docs.push({ ...start, id: `start:options-${id}`, title: `遊戲選項・${d(name)}`, text: [`在「選項」的「${d(name)}」分頁設定。`, ...rows].join("\n") });
    }
  } finally { ki = tab; }

  const tanks = Map.groupBy(["swordsman", "knight", "crusader", "merchant", "blacksmith", "alchemist", "acolyte", "priest", "monk", "mage", "wizard", "sage", "archer", "hunter", "thief", "assassin"], id => raidJobHint({ job: id }));
  docs.push({ section: "special", key: "abyss-raid", entry: "大型遠征・深淵湖地下洞穴", path: ["特殊副本", "團隊職責"], id: "special:raid-roles", words: ["坦克:"], title: "團隊副本的坦克姿態與職業提示", text: ["坦克姿態：傷害 -20%、承受傷害 -15%、仇恨 ×5。王會追擊仇恨最高的人。",
    ...[...tanks].map(([hint, ids]) => `${ids.map(jobName).join("、")}：${hint}`)].join("\n") });

  // The game's own quality rolls, run over the whole range of the random number.
  const source = name => Object.getOwnPropertyDescriptor(Is.prototype, name).value.toString();
  function qualities(method, minimum, { easy = 0, discovery = 0, checks = 0, stage = "" }) {
    let at = 0;
    const roll = Function("ge", `return ({${source(method)}})`)(() => at)[method], counts = [0, 0, 0, 0, 0, 0], steps = 20000;
    const run = { difficulty: { easy }, stats: { discovery }, t3n: checks, stageId: stage };
    for (let i = 0; i < steps; i++) { at = (i + .5) / steps; counts[roll.call(run, minimum)]++; }
    return counts.map((n, tier) => n && `${Ue[tier].name} ${round(n / steps * 100, 1)}%`).filter(Boolean).join("、");
  }
  const enemies = ["普怪", "小頭目", "MVP"], quality = { section: "quality", entry: "五種品質", path: ["品質"] };
  docs.push({ ...quality, id: "quality:gear-low", words: ["品質:"], title: "T1、T2 裝備掉落品質機率", text: ["已經掉出一件裝備時，各品質的機率（尋寶率 0；正常模式就是一般模式）：",
    ...enemies.flatMap((name, i) => [`正常模式・${name}：${qualities("rollGearQuality", i, {})}`, `簡單模式・${name}：${qualities("rollGearQuality", i, { easy: 1 })}`]),
    ...enemies.map((name, i) => `正常模式・尋寶率 50%・${name}：${qualities("rollGearQuality", i, { discovery: .5 })}`)].join("\n") });
  docs.push({ ...quality, id: "quality:gear-high", words: ["品質:"], title: "T3 以上裝備掉落品質機率", text: ["T3、T4 掉出一件裝備後，各品質的機率（尋寶率 0；正常模式就是一般模式）。「挑戰 N 項」是勾選的額外挑戰數量，沒勾選是 0 項：",
    ...enemies.flatMap((name, i) => [`簡單模式・${name}：${qualities("rollT3GearQuality", i, { easy: 1 })}`,
      ...[0, 1, 2, 3, 4].map(checks => `正常模式・挑戰 ${checks} 項・${name}：${qualities("rollT3GearQuality", i, { checks })}`)]),
    ...enemies.map((name, i) => `正常模式・挑戰 4 項・尋寶率 50%・${name}：${qualities("rollT3GearQuality", i, { checks: 4, discovery: .5 })}`)].join("\n") });
  docs.push({ ...quality, id: "quality:gear-glast", words: ["品質:古城"], title: "克雷斯特漢姆古城裝備品質機率", text: ["古城掉的裝備最低為稀有。已經掉出一件裝備時，各品質的機率（尋寶率 0；正常模式就是一般模式）：",
    ...enemies.flatMap((name, i) => [`簡單模式・${name}：${qualities("rollT3GearQuality", i, { easy: 1, stage: "glast_heim" })}`,
      ...[0, 4].map(checks => `正常模式・挑戰 ${checks} 項・${name}：${qualities("rollT3GearQuality", i, { checks, stage: "glast_heim" })}`)])].join("\n") });

  return { facts, skills, talents, docs: docs.filter(doc => doc.text), notes: pV,
    names: { skills: Object.fromEntries(Object.entries(we).map(([id, skill]) => [id, d(skill.name)])), jobs: Object.fromEntries([...Wt, ...za].map(job => job.id ?? job).map(id => [id, d(_e(id).name)])), monsters: Object.fromEntries(Object.keys(Xe).map(id => [id, uu(id)])) }, monsters: Object.fromEntries(["goblin", "goblin_3", "goblin_5", "goblin_archer", "condor", "goblin_steam", "goblin_leader"].map(id => [id, uu(id)])),
    jobs: Object.fromEntries(Object.values(we).length ? ["swordsman", "merchant", "knight", "blacksmith", "monk", "taekwon", "star_gladiator", "crusader", "thief", "assassin", "rogue", "ninja", "archer", "hunter", "bard", "gunslinger", "mage", "wizard", "sage", "alchemist", "soul_linker", "acolyte", "priest"].map(id => [id, (() => { try { return jobName(id); } catch { return ""; } })()]) : []) };
}

const dated = text => text.replace(/(\d{4}) 年 (\d{1,2}) 月 (\d{1,2}) 日/u, (_, y, m, day) => `${y}-${m.padStart(2, "0")}-${day.padStart(2, "0")}`);
// Old notes may contradict today's rules. "history" keeps them out of ordinary questions.
function updateNotes(release, notes) {
  const at = { section: "news", entry: "更新紀錄", path: ["平衡調整", "更新紀錄"], history: true };
  const site = [release, ...release.history].map(({ version, date, changes }) => ({ ...at, id: `news:version-${version}`, title: `更新 ${version}（${dated(date)}）`, text: changes.join("\n") }));
  const original = notes.split(/^## /mu).slice(1).map(part => {
    const [head, ...lines] = part.split("\n"), [version, date = ""] = head.split(" — ");
    let chapter = "";
    const text = lines.map(line => line.startsWith("### ") ? (chapter = line.slice(4).trim(), "") : line.startsWith("- ") ? (chapter ? `${chapter}：` : "") + line.slice(2) : line).map(line => line.replace(/\*\*|`/g, "").trim()).filter(Boolean).join("\n");
    return { ...at, id: `news:original-${version.replace(/[^\w.]+/g, "-")}`, title: `更新 ${version}（${dated(date)}）`, text };
  }).filter(doc => doc.text && /\d{4}-/.test(doc.title));
  return [...site, ...original];
}

// Modes the Wiki has no chapter for. Their numbers come from the rules both sides share.
async function modes({ monsters, jobs }) {
  const pk = await import(new URL("extensions/pk-arena/protocol.js", game)), { pkDefaults } = await import("../server/pk-arena-settings.mjs");
  const { ABYSS_LEVELS } = await import(new URL("standalone-abyss-lake.js", game));
  const war = await import(new URL("standalone-guild-war-rules.js", game)), defense = await import(new URL("standalone-tower-defense-rules.js", game));
  const roles = { vanguard: "先鋒", guard: "近衛", defender: "重裝", specialist: "特種", sniper: "狙擊", caster: "術師", medic: "醫療" }, time = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  const arena = { section: "pvp", key: "pk", entry: "PK 場", path: ["PvP", "PK 場"] }, siege = { section: "war", entry: "天賦與制式裝備", path: ["公會戰", "制式裝備"] };
  const camp = { section: "special", key: "goblin-camp", entry: "哥布靈營地防衛戰", path: ["特殊副本", "哥布靈營地防衛戰"] };
  // Three kinds share the name of one goblin.
  const called = enemy => `${monsters[enemy.monster]}（HP ${enemy.hp.toLocaleString("en-US")}）`;
  const kinds = Object.entries(defense.ENEMIES), paths = { north: "北路", south: "南路", northAir: "北側空中", southAir: "南側空中" };
  return [
    { section: "special", key: "abyss-raid", entry: "大型遠征・深淵湖地下洞穴", path: ["特殊副本", "大型遠征"], id: "online:raid-levels", words: ["組隊:", "掉寶:"], title: "大型遠征各難度的強度與掉寶倍率", text: ["深淵湖地下洞穴大型遠征，與單人相比：",
      ...ABYSS_LEVELS.map(({ name, note, count, hp, boss, damage, loot, rolls }) => `${name}（${note}）：掉落機率 ×${loot}${rolls ? `，頭目裝備多判定 ${rolls} 次` : ""}；怪物數量 ×${count}、普怪 HP ×${hp}、頭目 HP ×${boss}、傷害 ×${damage}。`),
      `普怪掉卡率再除以怪物數量 ${ABYSS_LEVELS[0].count}。裝備與卡片每人各得一份。`].join("\n") },
    { ...arena, id: "pvp:pk-arena", title: "PK 場", alias: "PK場", text: [
      `在普隆德拉南門找「PK 場管理員」報名。每場最多 ${pk.PK_CAP} 人混戰，隨時進出，滿了自動開下一場。`,
      ...pk.PK_MAP.map === "prt_throne" ? ["場地和公會戰相同，是普隆德拉城的王座廳。"] : [],
      "PK 場未開放或正在更新時，管理員不會出現在南門。",
      `公開場依戰力（裝備分數）分級：${pk.PK_LEVEL_NAMES.join("、")}，不同級別不會遇到。填房號時不分戰力，相同房號的人進同一場。`,
      `可單獨參戰，也可由隊長把 PK 場設為隊伍目標，最多 ${pk.PK_TEAM_CAP} 人一隊。隊友不互相攻擊。`,
      "自己的裝備、卡片、寶石、素質、天賦和寵物照常生效。場內沒有經驗、掉落與寶箱，離開後存檔不會改變。",
      `進場前從會的技能中選滿欄位，再做 ${pk.PK_PICKS} 次技能強化，下次可沿用上次的選擇。`,
      `點一下玩家就會鎖定，技能優先攻擊鎖定的人。`].join("\n") },
    { ...arena, id: "pvp:pk-arena-rules", title: "PK 場的復活、傷害與離場規則", text: [
      `玩家對玩家的傷害為遠征傷害的 ${pkDefaults.pvp}%（預設值，管理員可能調整）。`,
      `倒下後第一次 ${pkDefaults.respawn} 秒復活，之後每次多 ${pkDefaults.respawnStep} 秒，最多 ${pkDefaults.respawnMax} 秒（預設值）。復活後保護 ${pk.PK_PROTECT_MS / 1000} 秒，攻擊他人會提前結束保護。`,
      `從暫停選單離開。被攻擊後 ${pk.PK_COMBAT_MS / 1000} 秒內離開算倒下一次。`,
      `斷線時角色在場上留 ${pk.PK_OFFLINE_MS / 1000} 秒，${pk.PK_SEAT_MS / 1000} 秒內連回來保留戰績。離場再進也會接續剩餘 HP 與復活等待。`].join("\n") },
    { ...siege, id: "war:standard-gear", title: "公會戰制式裝備數值", text: Object.entries(war.STANDARD).map(([slot, items]) => `${war.SLOTS[slot][0]}：${[...new Set(items.map(([name, stats]) => `${name}（${stats.replaceAll(" · ", "，")}）`))].join("、")}`).join("\n") },
    { ...camp, id: "special:goblin-defense", title: "哥布靈營地防衛戰", text: [
      "到噴泉廣場或南門的「特殊副本」挑戰的單人塔防小遊戲。不能在隊伍中進入。",
      `哥布靈會從兩條路進攻。編隊最多 ${defense.SQUAD_LIMIT} 人，場上同時最多 ${defense.DEPLOY_LIMIT} 人。近戰部署在道路上擋人，弓箭手、法師與補師部署在高台。`,
      `營地耐久 ${defense.LIVES}。漏掉一名一般敵人扣 1，哥布靈首領扣 ${defense.ENEMIES.leader.leak}。耐久全滿得三星，剩 5 以上兩星，其餘一星。`,
      "你的角色會套用素質、裝備、精煉與卡片。傭兵是固定數值，可免費支援。",
      "試著在兩條路的交會處擋人，後方配置弓箭手與法師。"].join("\n") },
    { ...camp, id: "special:goblin-defense-roles", title: "哥布靈營地防衛戰的職務", text: Object.entries(defense.ROLES).map(([role, rule]) =>
      `${roles[role]}：部署費用 ${rule.cost}，擋 ${rule.block} 人，${rule.high ? "高台" : "道路"}，再部署 ${rule.redeploy} 秒${rule.air ? "，可打空中" : ""}${rule.magic ? "，魔法傷害" : ""}${rule.heals ? "，治療隊友" : ""}。職業：${Object.entries(jobs).filter(([job, name]) => name && defense.jobRole(job) === role).map(([, name]) => name).join("、")}`).join("\n") },
    { ...camp, id: "special:goblin-defense-waves", title: "哥布靈營地防衛戰的敵人與波次", text: [
      ...kinds.map(([, enemy]) => `${called(enemy)}：攻擊 ${enemy.atk}，減傷 ${Math.round(enemy.armor * 100)}%${enemy.air ? "，空中" : ""}${enemy.reach ? "，遠程" : ""}`),
      ...defense.DEFENSE_WAVES.map(wave => `${time(wave.t)}：${paths[wave.route]} ${called(defense.ENEMIES[wave.kind])} ×${wave.count}`)].join("\n") },
  ];
}

function bossDocs(bosses, docs) {
  const tactics = id => docs.find(doc => doc.id === `stages:${id}-tactics`), stage = id => tactics(id)?.entry;
  const hint = (homes, name) => homes.map(id => /^頭目打法：(.+)$/mu.exec(tactics(id)?.text ?? "")?.[1]).find(text => text?.includes(name));
  return bosses.map(({ id, words, boss, homes, title, lines }) => ({ section: "monsters", key: boss, entry: title.split("・")[0], path: ["魔物圖鑑", "頭目招式"], id, words, title,
    text: [`出沒：${homes.map(stage).filter(Boolean).join("、") || "特殊副本"}。地上的紅色區域填滿時，還在裡面就會被擊中。傷害以頭目目前的攻擊力為準，未扣護甲。`, ...(hint(homes, title.split("・")[0]) ? [`躲法：${hint(homes, title.split("・")[0])}`] : []), ...lines].join("\n") }));
}

// The main story as written down for the team, scene by scene.
async function story(docs) {
  const outline = await readFile(new URL("../docs/story-outline.md", import.meta.url), "utf8");
  return outline.split(/^## /mu).slice(1).flatMap(part => {
    const [head, ...lines] = part.split("\n"), place = docs.find(({ id, entry }) => id.endsWith("-tactics") && head.startsWith(entry));
    if (!place) throw Error(`No stage for the story of ${head}`);
    const text = lines.map(line => line.replace(/\*\*(.+?)\*\*　/u, "$1：").replace(/\*\*|^#+ ?|^\* ?|\*$|^- /gu, "").trim()).filter(Boolean).join("\n");
    return [{ section: "stages", key: place.key, entry: place.entry, path: ["關卡圖鑑", place.entry], id: `stages:${place.key}-story`, words: ["劇情:", `劇情:${place.entry}`], title: `主線劇情・${head.trim()}（含劇透）`, text }];
  });
}

// What the game says when something is refused or goes wrong. The reason and the
// way out are usually in the sentence itself.
async function messages() {
  const places = [["online", "從南門出發", "組隊", ["standalone-party-ui.js", "standalone-party-client.js", "standalone-town-party.js", "standalone-town-quick-party.js", "standalone-town-captain.js", "standalone-town-services.js", "standalone-town.js"]],
    ["guild", "加入或建立公會", "公會", ["standalone-guilds.js", "standalone-guild-emblem-editor.js"]], ["war", "戰前準備", "公會戰", ["standalone-guild-war.js", "standalone-guild-war-loadout.js"]],
    ["friends", "建立好友名單", "好友與聊天", ["standalone-friends.js", "standalone-town-friends.js", "standalone-town-chat.js", "standalone-town-rooms.js", "standalone-whisper-panel.js", "standalone-party-chat.js"]],
    ["pvp", "快速對戰與指定邀戰", "對戰", ["standalone-town-pvp.js", "standalone-pvp.js", "standalone-duel.js", "standalone-pvp-builds.js", "extensions/pk-arena/arena.js", "extensions/pk-arena/panel.js"]],
    ["saves", "換機與同步", "登入與存檔", ["cloud-save.js", "save-transfer.js", "save-storage.js", "save-code-ui.js", "official-auth.js"]], ["special", "世界王與副本王", "世界王與特殊副本", ["standalone-world-boss.js", "standalone-tower-defense.js"]]];
  return Promise.all(places.map(async ([section, entry, name, files]) => {
    const found = new Set();
    for (const file of files) for (const [, text] of (await readFile(new URL(file, game), "utf8")).matchAll(/"([^"\\\n]*\p{Script=Han}[^"\\\n]*。)"/gu))
      if (text.length >= 10 && !/[\u3040-\u30ff<>$]|管理員|\.com|^[\s。，的]/u.test(text)) found.add(text.replace(/\{\w+\}/g, "…"));
    return { section, entry, path: [name, "遊戲訊息"], id: `${section}:messages`, words: [`訊息:${name}`], title: `${name}時遊戲可能顯示的訊息`, text: [...found].join("\n") };
  }));
}

// Where the south gate (cells) and the fountain square (pixels) put their NPCs.
export async function pageInput(main) {
  const { TOWN_PLAZA_LAYOUT: south, TOWN_ARRIVAL } = await import(new URL("standalone-town-services.js", game)), { FESTIVALS } = await import(new URL("standalone-festivals.js", game));
  const fountain = Object.fromEntries([...main.matchAll(/\bce\.addNpc\("(\w+)",.*?\), ?(-?\d+), ?(-?\d+), ?\d, ?\(/g), ...main.matchAll(/\.addAvatarNpc\("(event)",.*?,(-?\d+),(-?\d+),\d,\(/g)].map(([, id, x, y]) => [id, [Number(x), Number(y)]]));
  const gachaSource = await readFile(new URL("standalone-card-gacha.js", game), "utf8"), { cardGachaName } = await import(new URL("standalone-card-gacha.js", game));
  const gacha = { id: "card-gacha", name: cardGachaName((es, en, zh) => zh) };
  fountain[gacha.id] = /lobby\.addNpc\(id, sheet, name, action, (-?\d+), (-?\d+),/.exec(gachaSource).slice(1, 3).map(Number);
  fountain.arrival = Number(/\[this\.player\.x,this\.player\.y\]=this\.spot\(0,(\d+)\)/.exec(main)[1]);
  if (Object.keys(fountain).length < 15) throw Error("The fountain square's NPCs were not found");
  return { looks: JSON.parse(await readFile(new URL("guide-looks.json", import.meta.url), "utf8")), squares: { gacha, south, arrival: TOWN_ARRIVAL.y, fountain: { ...fountain, ...Object.fromEntries(FESTIVALS.map(({ npc }) => [npc.id, [npc.x, npc.y]])) } } };
}

export async function extraDocs(data, entries) {
  const cardLines = Object.fromEntries(entries.filter(({ section, key }) => section === "cards" && key).flatMap(({ keys, title, text }) => keys.map(key => [key, `${title}：${text.split("\n")[0]}`])));
  const json = async file => JSON.parse(await readFile(new URL(file, game), "utf8"));
  const letters = (await json("mail.json")).map(({ id, date, title, body }) => ({ section: "news", entry: "更新紀錄", path: ["平衡調整", "南門信件"], history: true, id: `news:mail-${id}`, title: `信件：${title["zh-TW"]}（${date}）`, text: body["zh-TW"].replace(/\n+/g, "\n") }));
  return [...data.docs, ...bossDocs(data.bosses, data.docs), ...await story(data.docs), ...await messages(), ...await modes(data), ...await warDocs({ names: data.names, cardLines }), ...updateNotes(await json("release.json"), data.notes), ...letters];
}
