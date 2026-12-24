// Guild war in numbers. The rules come from the battle service and the files
// both sides share. What a skill does there is measured by casting it once.
const game = new URL("../ro-survivors-frontend-2026-12-02/", import.meta.url);
const round = (n, digits = 1) => String(Number(n.toFixed(digits)));
const percent = n => `${round(n * 100, 2)}%`, cells = px => `${round(px / 32)} 格`;
const elements = { neutral: "無", fire: "火", water: "水", wind: "風", earth: "地", holy: "神聖", shadow: "暗影", dark: "暗影", ghost: "念", poison: "毒", undead: "不死" };
const schools = { melee: "近戰", ranged: "遠程", magic: "魔法", hybrid: "物理與魔法混合" };
// Status fields of guild-war-combat.mjs, in the words of the game.
const states = { damage: n => `造成的傷害 +${percent(n)}`, blessing: n => `造成的傷害 +${percent(n)}`, haste: n => `冷卻縮減 +${round(n)}%`, castHaste: n => `詠唱速度 +${percent(n)}`, reduction: n => `受到的傷害 -${percent(n)}`, advancedWard: n => `受到的傷害 -${percent(n)}`,
  brace: n => `受到的傷害 -${percent(n)}`, armor: n => `護甲 +${round(n)}`, crit: n => `爆擊率 +${percent(n)}`, trueSight: n => `爆擊傷害 +${percent(n)}`, flee: n => `迴避 +${percent(n)}`, autoguard: n => `${percent(n)} 機率擋下攻擊`, charges: n => `擋下接下來 ${n} 次攻擊`,
  immune: () => "不會受傷", hidden: () => "不會被打中", advancedReject: n => `反射 ${percent(n)} 傷害`, revive: n => `倒下時以 ${percent(n)} HP 原地復活`, marked: n => `受到的傷害 +${percent(n)}`, weakened: n => `造成的傷害 -${percent(n)}`, silence: () => "無法施放技能" };

export async function warDocs({ names, cardLines }) {
  const rules = await import(new URL("standalone-guild-war-rules.js", game)), { WAR_JOBS, WAR_CARDS, WAR_MONSTERS, WAR_ACTIONS } = rules;
  const { defaults } = await import("../server/guild-war-settings.mjs"), { profiles, classes } = await import("../server/guild-war-data.mjs");
  const { createWarCombat, prepareCombat, walkPace, warSkillDamageMultiplier } = await import("../server/guild-war-combat.mjs"), service = await (await import("node:fs/promises")).readFile(new URL("../server/guild-war.mjs", import.meta.url), "utf8");
  const [, maxHit, refill] = /MAX_HIT=(\d+), HIT_REFILL=(\d+)/.exec(service), number = pattern => Number(pattern.exec(service)[1]), many = n => Number(n).toLocaleString("en-US");
  const eliteEvery = number(/elite=id%(\d+)===0/), chest = number(/chest=target\.elite\|\|random\(\)<([\d.]+)/), food = number(/food=target\.elite\|\|random\(\)<([\d.]+)/), levelHeal = number(/heal\(q,q\.mhp\*([\d.]+)\*added/), deityLevel = number(/round\.level\+p\.bonus<(\d+)\|\|deity/);

  function seat(id, guild, job, x = 0) {
    const build = rules.freshBuild(job, { level: 60, stats: rules.warBaseStats(30) }), stats = rules.warStats(job, build);
    const p = { id, guild, look: { job }, build, skills: [], stats, mhp: stats.mhp, hp: stats.mhp, picks: [], rollSeed: 1, ready: true, x, y: 0, fields: {} };
    prepareCombat(p, 0, true);
    return p;
  }
  // One cast at time 0 by a player without talents, next to a hurt friend and an enemy.
  function effects(id, job) {
    const me = seat(1, 1, job), mate = seat(2, 1, job, 40), foe = seat(3, 2, job, 60), healed = new Map(), controls = [];
    me.skills = [id]; me.hp = me.mhp * .15; mate.hp = mate.mhp * .15;
    const combat = createWarCombat({ siege: true, players: new Map([me, mate, foe].map(p => [p.id, p])), targets: () => [foe], level: () => 1, random: () => .5,
      record: (kind, row) => { if (kind === "heal" && row.src === id) healed.set(row.to, (healed.get(row.to) ?? 0) + row.amount); if (kind === "control" && row.to === 3) controls.push(row); }, strike: (_, __, amount) => amount });
    combat.cast(me, id, null, 0);
    const parts = [], read = (p, who) => {
      for (const [name, { from, until, ...values }] of Object.entries(p.effects)) {
        const seconds = round((until - from) / 1000), told = Object.entries(values).filter(([key, n]) => n && states[key]).map(([key, n]) => states[key](n));
        if (values.regen) told.push(`每秒回復 ${percent(values.regen / p.mhp)} HP`);
        if (values.kaahi) told.push("被打中時回復 HP");
        if (values.hindsight) told.push("普通攻擊附帶魔法傷害");
        if (told.length && name !== "stun") parts.push(`${who}${told.join("、")}，${seconds} 秒`);
      }
    };
    const both = Object.keys(mate.effects).includes(id) || healed.has(2) && healed.has(1);
    if (healed.size) parts.push(`${both ? "自己與隊友" : healed.has(2) ? "隊友" : "自己"}回復 HP`);
    for (const { amount, tick, until, radius } of Object.values(me.fields)) parts.push(`腳下半徑 ${cells(radius)}的範圍持續 ${round(until / 1000)} 秒，每 ${round(tick / 1000)} 秒為同公會玩家回復 HP`);
    read(me, both ? "自己與附近同公會玩家" : ""); if (!both) read(mate, "隊友");
    read(foe, "目標");
    // A single roll can miss a chance effect. Show its base time before defender VIT.
    const { stun, primaryStun, stunChance = 1 } = profiles[id];
    if (stun || primaryStun) {
      const chance = stunChance < 1 ? percent(stunChance) + " 機率" : "";
      parts.push(`${chance}使${primaryStun ? "主目標" : "目標"}暈眩 ${stun ?? primaryStun} 秒（基礎）`);
    } else if (controls.some(row => row.stun)) parts.push("控場 1 秒");
    if (controls.some(({ slow }) => slow)) parts.push("緩速");
    return parts;
  }
  function skill(id, job) {
    const a = profiles[id];
    if (!a) return "";
    const parts = [`冷卻 ${round(a.cd, 2)} 秒`];
    if (a.damage > 0) parts.push(`${elements[a.element] ? elements[a.element] + "屬性" : ""}${schools[a.school] ?? ""}傷害 ${round(a.damage * warSkillDamageMultiplier(id))}${a.count > 1 ? ` ×${a.count} 段` : ""}`);
    if (a.damage > 0 && a.radius) parts.push(a.self ? `自身周圍半徑 ${cells(a.radius)}` : `目標周圍半徑 ${cells(a.radius)}`);
    if (a.damage > 0 && !a.self && a.reach) parts.push(`射程 ${cells(a.reach)}`);
    if (a.hpCostRatio) parts.push(`消耗 ${percent(a.hpCostRatio)} 最大 HP`);
    if (WAR_ACTIONS[id].shield) parts.push("需要盾牌");
    return `${names.skills[id]}：${[...parts, ...effects(id, job)].join("；")}`;
  }

  const base = { section: "war", entry: "攻守交替", path: ["公會戰", "戰場規則"] }, kit = { section: "war", entry: "天賦與制式裝備", path: ["公會戰", "出戰設定"] };
  const jobs = Object.entries(WAR_JOBS).filter(([id]) => names.jobs[id]), monster = id => names.monsters[id], docs = [
    { ...base, id: "war:hits", words: ["公會戰:"], title: "公會戰的傷害、復活與進場保護", text: ["以下為預設值，管理員可能調整。",
      "暈眩期間無法移動、普攻或施放技能。每點總 VIT 縮短 1% 暈眩時間，100 點免疫。例如總 VIT 為 30 時，受到大地之擊的 1.3 秒暈眩時會縮短為 0.91 秒。",
      `玩家打玩家只算 ${defaults.pvp}% 傷害。同一名對手對你一次最多造成 ${defaults.pvpBurst} 傷害，額度每秒恢復 ${defaults.pvpRefill}，所以被多人集火才會快速倒下。`,
      `對華麗金屬與魔物，每名玩家對每個目標一次最多 ${many(maxHit)} 傷害，額度每秒恢復 ${many(refill)}。金屬基礎 HP ${many(defaults.hp)}，單人全力攻擊至少要 ${Math.ceil((defaults.hp - maxHit) / refill)} 秒，人越多越快。`,
      `金屬連續 ${defaults.regenDelay} 秒沒受傷後，每 ${defaults.regenInterval} 秒回復 ${defaults.regenPercent}%。被攻佔後 ${rules.WAR_RESTART_MS / 1000} 秒重開，金屬有 ${defaults.protection} 秒保護。`,
      `陣亡後第一次 ${defaults.respawn} 秒復活，每次多 ${defaults.respawnStep} 秒，最多 ${defaults.respawnMax} 秒。華麗金屬被擊破時，所有人的陣亡次數歸零，當下的復活倒數也會取消。擊破後再陣亡會計入新一輪。有守方時，守方比攻方早 ${rules.DEFENDER_PRIORITY_MS / 1000} 秒進場。`].join("\n") },
    { ...base, id: "war:lock", words: ["公會戰:"], title: "公會戰鎖定目標", text: ["點擊敵方玩家或華麗金屬即可鎖定，技能優先攻擊鎖定的目標，一次只能鎖一個。魔物不能鎖定。",
      "按 Tab 由近到遠切換畫面內的敵方玩家。「鎖定金屬」按鈕會鎖定金屬並走過去。",
      "鎖定的玩家超出技能射程時，技能改打附近的敵人，鎖定保留。鎖定金屬時，打不到金屬的攻擊技能會先不放，普攻、補血和增益照常。",
      "對方陣亡或離場就解除鎖定，由卡片或凱易哲當場復活則繼續鎖定。"].join("\n") },
    { ...base, id: "war:scores", words: ["公會戰:"], title: "公會戰的得分與勝負", text: ["目標是擊破中央的華麗金屬並守到結束。以下為預設值。", `每次攻佔 1 分；原城主開場 ${defaults.opening} 分；結束時的守方加 ${defaults.hold} 分。`,
      "總分最高的公會成為城主。同分時依序比原城主、擊殺數、誰先達成。", "守方不能攻擊自己佔領的金屬，要靠擋下攻方拿到守城加分。"].join("\n") },
    { ...base, entry: "戰場等級與補箱", id: "war:growth", words: ["公會戰:"], title: "公會戰場內的魔物、升級與寶箱", text: [
      `場內會出現${Object.entries(WAR_MONSTERS).map(([id, mob]) => `${monster(id)}（HP ${many(mob.hp)}、攻擊 ${mob.damage}、經驗 ${mob.exp}）`).join("、")}。每 ${eliteEvery} 隻有一隻菁英怪，HP 2 倍、傷害 1.5 倍、經驗 5 倍。`,
      `菁英怪必掉寶箱與肉。普怪掉寶箱 ${percent(chest)}、掉肉 ${percent(food)}。擊殺魔物也會回復少量 HP。`,
      `經驗寶石同時累積全場共用等級與個人等級，個人最多再多 ${rules.MAX_PERSONAL_LEVELS} 級。每升一級回復 ${percent(levelHeal)} HP，傷害 +3%。`,
      "每招分開計算升級卡。二轉技能傷害從 +5% 起，每張多 2 個百分點，最多 +25%。進階二轉另套用逐招基礎倍率，傷害加成從 +10% 起，每張多 4 個百分點，最多 +50%。治療量不變。",
      `共用等級每 5 級保底一箱，還能用場上撿到的寶箱多開 ${rules.MAX_EXTRA_CHESTS} 箱。等級達 ${deityLevel} 可選一招當神祇技能。`,
      `升到下一級所需經驗：${[1, 5, 10, 15, 20, 30].map(level => `Lv ${level} 要 ${many(rules.warXpNext(level))}`).join("、")}。`].join("\n") },
    { ...base, section: "guild", entry: "研發與權限", path: ["公會", "公會技能"], id: "guild:war-skills", words: ["公會戰:"], title: "公會戰能用的公會技能", text: [
      "公會技能要先由會長研發，並由會長或有「施放公會技能」權限的會員在場內施放。每招每場全會共用一次。",
      "緊急呼叫：立即復活場內所有陣亡會員。",
      "「研發魔物」尚未開放。"].join("\n") },
    { ...kit, id: "war:bodies", words: ["公會戰:", "公會戰職業:"], title: "公會戰各職業的體質與移動速度", text: ["素質點數依出戰角色等級計算，預設帶入角色的六圍。可以重新分配並存入五格紀錄，不影響原角色。以下以六圍各 30、使用預設制式裝備且沒有天賦與卡片為例。",
      ...[...Map.groupBy(jobs, ([id]) => { const p = seat(1, 1, id); return `最大 HP ${many(p.mhp)}、移動每秒 ${cells(walkPace(p))}、職業護甲 ${classes[id].armor}`; })].map(([line, rows]) => `${rows.map(([id]) => names.jobs[id]).join("、")}：${line}`)].join("\n") },
  ];
  for (const [id, job] of jobs) {
    const own = job.skills.filter(skill => names.skills[skill] && !(job.base && WAR_JOBS[job.base].skills.includes(skill))), shown = own.map(name => skill(name, id)).filter(Boolean);
    docs.push({ ...kit, id: `war:skills-${id}`, words: [`公會戰職業:${names.jobs[id]}`], title: `公會戰・${names.jobs[id]}技能`, text: [
      `以${names.jobs[id]}出戰時，全部技能合計最多帶 ${job.limit} 招。${job.base ? `也能使用${names.jobs[job.base]}的技能。所列傷害已套用二轉或進階二轉的起始倍率。` : ""}以下是公會戰的數值，沒有天賦與卡片，和遠征不同。傷害是技能係數，還會乘上攻擊力。`, ...shown].join("\n") });
  }
  const slots = Map.groupBy(Object.entries(WAR_CARDS).filter(([id]) => cardLines[id]), ([, card]) => card.slot);
  // Which bonuses count depends on the target. See outgoing() of the battle service.
  const fight = await (await import("node:fs/promises")).readFile(new URL("../server/guild-war-combat.mjs", import.meta.url), "utf8");
  if (!fight.includes("if(target.elite||target.guardianGuild)scale*=1+(s.bossEliteMult??0);") || fight.includes("bossUndeadMult")) throw Error("The guild war's damage bonuses changed: check war:cards");
  for (const [slot, cards] of slots) docs.push({ ...kit, id: `war:cards-${slot}`, words: [`公會戰卡片:${rules.SLOTS[slot]?.[0].replace(/[一二]$/u, "") ?? slot}`], title: `公會戰可用的${rules.SLOTS[slot]?.[0].replace(/[一二]$/u, "") ?? slot}卡片`,
    text: [`公會戰不需要擁有卡片就能插。${slot === "weapon" ? "武器 4 孔" : "每件 2 孔"}，同一張卡全身只能插一次。`,
      "打玩家與華麗金屬時，「對頭目」「對菁英怪」「對不死族」「對獸人」「對大型魔物」這類加成都沒有作用，請選「傷害」「物理傷害」「爆擊」「爆擊傷害」等一般加成。「對菁英怪與頭目傷害」只對場內的菁英怪有效。", `共 ${cards.length} 張：`, ...cards.map(([id]) => cardLines[id])].join("\n") });
  return docs;
}
