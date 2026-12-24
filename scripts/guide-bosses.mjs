// What every boss does: each skill is cast once in an empty arena, and the
// warning zones, delays, damage and side effects it really makes are written down.
// Runs inside the game's bundle, which is why it may use the bundle's names.
/* global Ec S1 QF Xe We pt lO d uu GT ke ue ti Fe je qf Tt */
export function bossSkills() {
  /* eslint-disable no-global-assign */
  const real = { ke, ue, ti, Fe, je, qf };
  const blank = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => 0 : key === Symbol.iterator ? function* () {} : key === "then" ? undefined : blank, set: () => true, apply: () => blank, construct: () => blank });
  let game, record, zone;
  const hurt = amount => (zone ? zone.hits : record.direct).push(amount);
  const strike = (at, action) => { const before = zone; zone = at; try { action?.(); } catch { record.failed = true; } zone = before; };
  const round = n => String(Number(n.toFixed(1))), cells = n => round(n / 32), DISTANCE = 200;

  function cast(id, skill, stage) {
    record = { zones: [], direct: [], buffs: [], summons: [] };
    zone = null;
    const effects = [], timers = [], player = { x: 3000 + DISTANCE, y: 3000, dead: false, r: 14 };
    const known = { time: 0, timers, player, script: pt[stage] ?? {}, stageId: stage, isHost: true, stats: { maxHp: 1000, flee: 0, ext: {} }, walk: null, coop: undefined, endless: null, hiddenUntil: 0, bosses: [], enemies: [], state: "play",
      addFx: effect => (effect && effects.push(effect), effect), schedule: (after, action) => timers.push([known.time + after, action]), buffValue: () => 0, addBuff: (name, value, seconds) => record.buffs.push([name, value, seconds]),
      summon: (who, x, y, count) => (record.summons.push([who, count]), null), hurtPlayer: amount => hurt(amount / 100), scriptSecs: () => 0, itemTier: () => 3, fxRoom: () => false, shake() {} };
    game = new Proxy(known, { get: (own, key) => key in own ? own[key] : blank });
    const boss = { def: Xe[id], x: 3000, y: 3000, damage: 100, hp: 1e6, maxHp: 1e6, dead: false, removed: false, speedMult: 1, busyUntil: 0, hiddenUntil: 0, castLockUntil: 0, tierFury: false, sprite: blank, setState() {}, face() {}, stopped: () => false, skillCap: 9 };
    try { skill.run(game, boss, { aim: () => ({ x: player.x, y: player.y }), rnd: GT(7331) }); } catch { record.failed = true; }
    for (let time = 0; time < 14; time += .05) {
      known.time = time;
      for (let i = 0; i < timers.length; i++) if (timers[i][0] <= time) { const [[, action]] = timers.splice(i--, 1); strike(null, action); }
      for (let i = 0; i < effects.length; i++) { let done = true; try { done = typeof effects[i].update !== "function" || effects[i].update(50); } catch { /* A picture that is not loaded. */ } if (done) effects.splice(i--, 1); }
    }
    return { ...record, moved: Math.hypot(boss.x - 3000, boss.y - 3000) };
  }

  const shape = ({ kind, r, half, len, w, x, y }) => kind === "circle" ? `${Math.hypot(x - 3000, y - 3000) < 8 ? "以頭目為中心的圓形" : Math.hypot(x - 3000 - DISTANCE, y - 3000) < 8 ? "落在你腳下的圓形" : "圓形"}（半徑 ${cells(r)} 格）`
    : kind === "cone" ? `朝你的扇形（半徑 ${cells(r)} 格、夾角 ${Math.round(half * 2 * 180 / Math.PI)} 度）` : kind === "line" ? `直線（長 ${cells(len)} 格、寬 ${cells(w)} 格）` : null;
  const effect = { slow: value => value >= .8 ? "幾乎無法移動" : `移動速度 -${Math.round(value * 100)}%`, silence: () => "沉默", weaponBreak: value => `造成的傷害 -${Math.round(value * 100)}%` };

  function describe(id, skill, stage) {
    const { zones, direct, buffs, summons, moved } = cast(id, skill, stage), parts = [], size = zone => zone.kind + Math.round(zone.r ?? 0) + "/" + Math.round(zone.w ?? 0);
    const groups = [...Map.groupBy(zones, size).values()];
    for (const same of groups.slice(0, 3)) {
      // Name the place of a zone only when all of them share it.
      const texts = new Set(same.map(shape)), text = texts.size === 1 ? shape(same[0]) : shape({ ...same[0], x: -1e4, y: -1e4 }), warns = same.map(zone => zone.warn);
      if (!text) continue;
      parts.push(`${same.length > 1 ? `${same.length} ${same[0].kind === "line" ? "道" : "個"}` : ""}${text}，預警 ${round(Math.min(...warns) / 1000)}${Math.max(...warns) - Math.min(...warns) > 100 ? `～${round(Math.max(...warns) / 1000)}` : ""} 秒`);
    }
    const hits = [...zones.flatMap(zone => zone.hits), ...direct], share = hits.filter(hit => typeof hit === "string").map(Number), times = hits.filter(hit => typeof hit === "number" && hit >= .5);
    if (share.length) parts.push(`命中扣最大 HP 的 ${Math.round(Math.max(...share) * 100)}%`);
    // A phase without zones of its own starts something the arena has no player to answer.
    else if (times.length && (zones.length || skill.cd)) parts.push(`命中造成攻擊力 ${round(Math.max(...times))} 倍的傷害`);
    for (const [name, value, seconds] of new Map(buffs.map(buff => [buff[0], buff])).values()) if (effect[name] && seconds) parts.push(`附帶${effect[name](value)} ${round(seconds)} 秒`);
    for (const [who, count] of new Map(summons.map(row => [row[0], row])).values()) if (Xe[who]) parts.push(`召喚${uu(who)}${count > 1 ? ` ×${count}` : ""}`);
    if (moved > 60 && zones.some(zone => zone.kind === "line")) parts.push("頭目會沿直線衝過去");
    return parts.join("；");
  }

  // Some names were never translated: the game shows them in Spanish.
  const named = skill => { const name = d(skill.name); return /\p{Script=Han}/u.test(name) ? name : `遊戲內顯示為「${name}」的招式`; };
  const docs = [];
  try {
    ke = (at, boss, area, warn, hit, shown) => {
      const row = { ...area, warn: Math.round(warn), hits: [] };
      record.zones.push(row);
      game.timers.push([game.time + warn / 1000, () => { strike(row, shown); strike(row, hit); }]);
    };
    ue = (at, boss, times) => hurt(boss.def.t3 ? String(times) : times * (lO[boss.def.id] ?? 1));
    ti = (at, boss, part) => hurt(String(part));
    Fe = je = qf = () => blank;
    const stages = We.filter(stage => stage.map && !stage.storyOnly && pt[stage.id]);
    for (const [id, skills] of Object.entries(Ec)) {
      const homes = stages.filter(stage => pt[stage.id].bosses.some(boss => boss.id === id) || stage.minis?.some(boss => boss.id === id) || stage.mvp?.id === id);
      if (!Xe[id] || !homes.length && id !== "maya") continue;
      const stage = homes[0]?.id ?? "prontera", tier = Math.max(...homes.filter(home => !home.season).map(home => home.tier), 0), lines = [];
      for (const skill of skills) { const text = describe(id, skill, stage); lines.push(`${named(skill)}：冷卻 ${round(skill.cd)} 秒${text ? `；${text}` : ""}。`); }
      for (const phase of QF[id] ?? []) { const text = describe(id, phase, stage); lines.push(`HP 降到 ${Math.round(phase.at * 100)}% 時施放「${named(phase)}」${text ? `：${text}` : ""}${phase.haste ? `；之後出招間隔縮短為 ${Math.round(phase.haste * 100)}%` : ""}。`); }
      if (tier >= 3) for (const skill of S1[id] ?? []) { const text = describe(id, skill, stage); lines.push(`勾選挑戰「頭目強化」時多一招${named(skill)}：冷卻 ${round(skill.cd)} 秒${text ? `；${text}` : ""}。`); }
      if (tier >= 4) lines.push("T4 一般遠征中，HP 降到一半時會狂暴：攻擊、移動速度與出招速度都變成 2 倍。");
      docs.push({ id: `monsters:${id}-skills`, words: [`招式:${uu(id)}`], boss: id, homes: homes.map(home => home.id), title: `${uu(id)}・招式與階段`, lines });
    }
  } finally { ({ ke, ue, ti, Fe, je, qf } = real); }
  return docs;
}
