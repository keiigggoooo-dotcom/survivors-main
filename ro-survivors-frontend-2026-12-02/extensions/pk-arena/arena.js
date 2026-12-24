// The PK arena in the browser. It works like the guild war: skills fire here as in any
// battle, but only as pictures. The battle service (server/pk-arena.mjs) hears where
// this player walks and which skill they use on whom, and answers with everybody's HP,
// hits, healing, defeats and revivals. Each opponent gets a hidden stand-in enemy at
// their position, so skills find and aim at them like at any monster.
import { uiText } from "../../standalone-ui-text.js";
import {
  PK_PROTOCOL, PK_PICKS, PK_SEND_MS, PK_COMBAT_MS, PK_MAX_ACTIONS, PK_CELL, PK_HALL, PK_SPAWNS,
  PK_IN, PK_DOWN, PK_SAFE, PK_HELD, PK_AWAY, PK_HIT, PK_MISS, PK_HEAL, PK_REVIVE, pkNid,
} from "./protocol.js";
import { arenaName } from "../../standalone-world-boss-arena.js";
import { aimAtLocked, aimAgain, playerAt, nextTarget, onTab, createReticle } from "./targets.js";
import { bestUpgrade, ordered, saveChoice, skillPlan, stillFits, upgradeHands } from "./picks.js";
import { battleMessage } from "../../standalone-battle-entry.js";
import { createHud } from "./hud.js";

const LAG_MS = 150, KEEP_MS = 400, GIVE_UP_MS = 45000, IDLE_MS = 300000, NEAR = 1100;
const FINAL = {
  replaced: "這個角色已在另一個視窗進入 PK 場。", idle: "太久沒有操作，已離開 PK 場。",
  version: "遊戲版本已更新，請重新整理頁面後再進入。", full: "這個房間已滿，請換一個房號或稍後再來。",
  no_party: "找不到隊伍在 PK 場的位置，請回南門重新出發。", team_full: "隊伍的位置已滿，請回南門重新出發。", bad_request: "連線資料無法辨識，請重新整理頁面後再試。",
  hours: "公開場現在沒有開放。填房號隨時可以進場，開放時段請問 PK 場管理員。",
  address: "同一個網路的進場人數已達上限，請等其他人離開後再進入。",
  level: "你的戰力高於隊伍所在的公開場，請回南門重新準備後再出發。",
  weapon: "請先裝備這個職業可用的武器，再進入 PK 場。", talents: "天賦配置無法通過 PK 場的檢查，請在角色畫面重置天賦後再試。",
};
const STREAKS = { 3: "{0} 三連勝", 5: "{0} 五連勝！勢不可擋", 10: "{0} 十連勝！！全場公敵" };
const share = value => Math.max(0, Math.min(1, value ?? 0));

// The hall from above, one pixel per walk cell. The map's own minimap picture shows the
// city, so the floor comes from the walk mask, in the colors of the guild war.
function drawFloor({ w, mask }) {
  const x0 = PK_HALL.x0 / PK_CELL, y0 = PK_HALL.y0 / PK_CELL, floor = document.createElement("canvas");
  floor.width = Math.ceil(PK_HALL.x1 / PK_CELL) - x0; floor.height = Math.ceil(PK_HALL.y1 / PK_CELL) - y0;
  const ctx = floor.getContext("2d");
  ctx.fillStyle = "#253044"; ctx.fillRect(0, 0, floor.width, floor.height);
  ctx.fillStyle = "#c1b097";
  for (let y = 0; y < floor.height; y++) for (let x = 0; x < floor.width; x++) if (mask[(y0 + y) * w + x0 + x]) ctx.fillRect(x, y, 1, 1);
  return floor;
}

// ticket: this member's place in the party's room. Without one the player is alone.
// last: the choice to use again, or null to choose anew.
export function mountArena({ game: g, native, server, entry, code = null, ticket = null, heroId, last = null, WebSocketImpl = globalThis.WebSocket, clock = () => performance.now() }) {
  const people = new Map(), byTarget = new Map(), mates = new Map(), stands = new Map();
  g.guildPeers=people;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(24)), n => (n % 36).toString(36)).join("");
  const own = { id: null, name: native.name, team: null, kills: 0, deaths: 0, streak: 0, best: 0, entered: false };
  let ws = null, online = false, ended = false, failures = 0, retry = 0, lostAt = clock(), picking = false, picker = null;
  let kit = null, choice = null, life = 0, hp = 1, dead = false, safeUntil = 0, engaged = false, heldUntil = 0, reviveAt = 0, hurtAt = -Infinity;
  let locked = null, lastInput = clock(), sentAt = 0, sentKey = "", actions = [];

  document.body.classList.add("pka-on");
  const hud = createHud({ native, onLock: id => lock(people.get(id)), onUnlock: () => lock(null) });
  const reticle = createReticle(native);
  const say = message => { if (online && ws?.readyState === 1) ws.send(JSON.stringify(message)); };
  const playing = () => online && own.entered && !dead && !ended;
  // Protected players do not start a fight by themselves: skills fire on their own
  // here. Locking somebody does.
  let heldX, heldY;
  const controlled = () => clock() < heldUntil;
  const fighting = () => playing() && !controlled() && (engaged || clock() >= safeUntil);
  const hittable = peer => !peer.mate && (peer.state & PK_IN) !== 0 && (peer.state & (PK_DOWN | PK_SAFE)) === 0;
  const actor = id => id === own.id ? g.player : people.get(id)?.avatar?.player ?? null;

  // --- The battle of this one game: no monsters, loot, levels or own HP rules.
  g.bounds = { ...PK_HALL };
  // The engine starts in the middle of the map, which is the city outside. The service says
  // where to stand only after the skills are chosen, so wait in the middle of the hall.
  move(...PK_SPAWNS.at(-1));
  const floor = drawFloor(g.walk);
  g.pvp = { controlled };
  Object.assign(g.script, { bosses: [], rare: undefined });
  g.mvpUntil = -1; g.nextHordeAt = 1e9; g.stats.revives = 0; g.revivesUsed = Number.MAX_SAFE_INTEGER;
  // Upgrades cannot be rerolled, so the picker has no buttons for it.
  g.perksMax = g.perksLeft = Object.fromEntries(Object.keys(g.perksLeft).map(key => [key, 0]));
  const spawnEnemy = g.spawnEnemy.bind(g), addNumber = g.addNumber.bind(g);
  g.spawnEnemy = () => null;
  g.needsSkillDeity = g.askSkillDeity = () => false;
  // Nothing calculated here may change HP or show a number: that is the service's part.
  for (const name of ["spawn", "dropPickup", "gainExp", "revivePlayer", "hurtPlayer", "healPlayer", "trickleHeal", "flushHeal", "damageEnemy", "killEnemy", "shareParty", "logDamage"]) g[name] = () => {};
  const recompute = g.recomputeStats.bind(g);
  g.recomputeStats = () => { recompute(); if (kit) { g.stats.maxHp = kit.mhp; g.hp = Math.min(kit.mhp, Math.max(dead ? 0 : 1, hp)); } };

  function standIn(peer) {
    const target = spawnEnemy("orc_warrior", 1, false, { x: peer.x, y: peer.y });
    g.enemies = g.enemies.filter(enemy => enemy !== target);
    target.def = { ...target.def, id: "mod_player", name: peer.name, hp: peer.mhp, boss: undefined, elite: undefined, undead: false, speed: 0, exp: 0, radius: 18, damage: 0 };
    target.damage = 0; target.busyUntil = Infinity; target.nid = pkNid(peer.id); target.view.visible = false;
    // Projectiles count what is already on its way to a target against its HP. Here
    // that says nothing: the service decides how much HP a hit takes.
    Object.defineProperty(target, "incoming", { get: () => 0, set() {} });
    return target;
  }
  function refresh(peer) {
    const { target } = peer;
    target.maxHp = peer.mhp; target.hp = Math.max(1, peer.hp);
    target.stunUntil = target.freezeUntil = target.slowUntil = target.weakUntil = 0;
    target.killed = target.removed = false; if (target.dead) target.setState("move");
  }
  const updateEnemies = g.updateEnemies.bind(g);
  g.updateEnemies = (dt, ms) => {
    g.addNumber = () => {};
    try { updateEnemies(dt, ms); } finally { g.addNumber = addNumber; }
    for (const enemy of g.enemies) { const peer = byTarget.get(enemy); if (peer) refresh(peer); }
  };
  const updateRunWeapons = g.updateRunWeapons.bind(g);
  g.updateRunWeapons = dt => { if (fighting()) updateRunWeapons(dt); };
  const onSkillCast = g.onSkillCast.bind(g);
  g.onSkillCast = weapon => {
    if (controlled()) return;
    onSkillCast(weapon);
    if (!fighting() || !kit || actions.length >= PK_MAX_ACTIONS) return;
    const peer = byTarget.get(weapon.shot?.e) ?? locked;
    actions.push([weapon.id === g.basicAttack ? kit.basic : weapon.id, peer?.id ?? null, peer?.life ?? null]);
  };
  // The service's cooldowns count, also when it refused a skill.
  function wait(cooldowns) {
    for (const weapon of g.weapons) {
      const left = cooldowns[weapon.id === g.basicAttack ? "basic" : weapon.id] / 1000;
      if (!Number.isFinite(left) || weapon.isCasting()) continue;
      weapon.timer = Math.max(0, left - weapon.finalCastTime(g)); weapon.cdTotal = Math.max(weapon.timer, weapon.cdTotal);
    }
  }
  aimAtLocked(g, () => locked && hittable(locked) ? locked.target : null);
  const chat = ticket === null ? null : native.partyChat(mates);

  // --- Locking
  function lock(peer) {
    const next = !peer || peer === locked || peer.mate ? null : peer;
    if (next === locked) return;
    locked?.label?.classList.remove("target-locked");
    locked = next;
    locked?.label?.classList.add("target-locked");
    if (locked) { engaged = true; native.sound("ef_steal", .35); if (hittable(locked)) aimAgain(g); }
    hud.target(locked); hud.score(standings(), own.id, locked?.id);
  }
  const onScreen = () => [...people.values()].filter(peer => peer.avatar?.player && !peer.mate && !(peer.state & PK_DOWN)).map(person => ({ person, at: g.world3d.project(person.avatar.x, person.avatar.y) }));
  function cycle() {
    const next = nextTarget(onScreen(), locked, g.player);
    if (next && next !== locked) lock(next);
  }
  const events = new AbortController();
  for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, () => { lastInput = clock(); }, { capture: true, passive: true, signal: events.signal });
  onTab(() => own.entered, cycle, events.signal);

  // --- Other players
  const standings = () => [own, ...people.values()].filter(p => p.entered).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.id - b.id);
  function meet([id, name, look, side, kills, deaths, streak, entered, mhp, artifact]) {
    if (id === own.id) {
      Object.assign(own, { kills, deaths, streak });
      g.guildArtifact=artifact||undefined;
      g.recomputeStats();
      return;
    }
    forget(people.get(id));
    const mate = own.team !== null && side === own.team;
    const peer = { id, name, look, artifact, team: side, mate, kills, deaths, streak, entered: !!entered, job: native.jobName(look), life: 0,
      x: 0, y: 0, hp: mhp, mhp, state: 0, avatar: null, label: null, target: null, get down() { return (this.state & PK_DOWN) !== 0; } };
    peer.target = standIn(peer); byTarget.set(peer.target, peer); stands.set(peer.target.nid, peer.target);
    people.set(id, peer); refresh(peer);
  }
  function forget(peer) {
    if (!peer) return;
    if (locked === peer) { hud.feed(uiText("{0} 離開了，已解除鎖定", peer.name)); lock(null); }
    peer.avatar?.destroy(); peer.label?.remove();
    g.enemies = g.enemies.filter(enemy => enemy !== peer.target);
    byTarget.delete(peer.target); stands.delete(peer.target.nid); mates.delete(peer.id); people.delete(peer.id);
    if (self?.of === peer) self = null;
    peer.target.setState("dead"); peer.target.removed = true; peer.target.view.destroy({ children: true });
  }
  function appear(peer) {
    const label = document.createElement("div"), name = document.createElement("b"), bar = document.createElement("i");
    label.className = "run-mate pka-name " + (peer.mate ? "pka-ally" : "pka-foe");
    name.textContent = peer.name; bar.append(document.createElement("span")); label.append(name, bar);
    document.getElementById("run-labels").append(label);
    peer.label = label;
    peer.avatar = native.avatar({ id: peer.id, name: peer.name, look: peer.look, x: peer.x, y: peer.y, f: 0 }, label, LAG_MS);
    if (peer.mate) mates.set(peer.id, peer);
    if (locked === peer) label.classList.add("target-locked");
  }
  // A skill of another player can be aimed at this one.
  let self = null;
  const aimAtMe = base => new Proxy(base, { get: (target, key) => key === "x" || key === "y" ? g.player[key] : key === "dead" ? g.player.dead : Reflect.get(target, key) });

  // --- Connection
  function connect() {
    if (ended) return;
    const url = new URL(server + "/socket"); url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    let socket; try { socket = new WebSocketImpl(url.href); } catch { return again(); }
    ws = socket;
    socket.onopen = () => socket.send(JSON.stringify({ t: "hello", v: PK_PROTOCOL, token, code, ticket, entry, kit: native.kit, profile: { name: arenaName(native.name), look: native.look } }));
    socket.onmessage = event => { if (ws === socket && !ended) { let message; try { message = JSON.parse(event.data); } catch { return; } receive(message); } };
    socket.onclose = event => {
      if (ws !== socket) return;
      ws = null; if (online) lostAt = clock(); online = false;
      if (event.reason?.startsWith("battle_")) finish(battleMessage(event.reason));
      else if (FINAL[event.reason]) finish(uiText(FINAL[event.reason])); else again();
    };
  }
  function again() {
    if (ended) return;
    clearTimeout(retry);
    retry = setTimeout(connect, Math.min(5000, 500 * 2 ** failures++) * (.75 + Math.random() * .5));
  }
  function move(x, y) {
    // The engine does not carry the picture of a fallen player along.
    g.player.x = g.player.view.x = x; g.player.y = g.player.view.y = y; g.movePath = null; g.walk?.updateFlow(x, y); g.updateCamera();
  }
  function fall(ms) {
    dead = true; hp = g.hp = 0; reviveAt = clock() + ms; engaged = false; heldUntil = 0; actions = [];
    native.releaseKeys(); if (!g.player.dead) g.player.die();
  }

  // Only the service can credit damage. Absolute totals also cover hits missed
  // while disconnected, without counting the last frame again on reconnect.
  function damage(rows) {
    for (const [id, total, max] of rows) {
      if (!(total > 0) || !/^[a-z0-9_]+$/.test(id)) continue;
      // "Golpe" is the engine's primary hit (one named row per skill).
      const part = id === "reflect" ? uiText("反射傷害") : "Golpe";
      if (!g.dmgSince.has(id)) g.dmgSince.set(id, g.time);
      g.dmgLog.set(id, new Map([[part, total]]));
      g.dmgMax.set(`${id}|${part}`, max);
    }
  }
  function hold({ stun, x, y }) {
    if (!stun || dead) return;
    heldUntil = Math.max(heldUntil, clock() + stun * 1000);
    heldX = x ?? g.player.x; heldY = y ?? g.player.y;
    actions = [];
    g.holdPvpPlayer(heldX, heldY);
  }
  function receive(m) {
    if (m.t === "welcome") {
      online = true; failures = 0; sentKey = ""; own.id = m.me; own.entered = m.entered; own.team = m.team; kit = m.kit; g.recomputeStats();
      if (!m.damage?.length) { g.dmgLog.clear(); g.dmgSince.clear(); g.dmgMax.clear(); }
      else damage(m.damage);
      const again = locked && people.has(locked.id) ? locked.name : null, at = locked?.id;
      for (const peer of [...people.values()]) { if (peer === locked) locked = null; forget(peer); }
      m.players.forEach(meet); self = null;
      for (const [id, value] of m.lives) if (people.has(id)) people.get(id).life = value;
      hud.room(m.room, m.cap);
      if (again !== null && people.get(at)?.name === again) lock(people.get(at)); else hud.target(null);
      if (m.entered) {
        // Back while still down: the map is drawn from now on, not only after getting up.
        if (g.state === "partywait") g.state = "playing";
        life = m.life; hp = m.hp; move(m.x, m.y); wait(m.cooldowns); if (m.dead) { if (!dead) hud.down({ by: null }); fall(m.dead); } else if (dead) stand();
        heldUntil = 0; hold(m);
      }
      else { hp = g.hp = kit.mhp; if (choice) say({ t: "enter", ...choice }); else if (!picking) choose(); }
      scored();
    } else if (own.id === null) return;
    else if (m.t === "battlePass") {
      const current=ws;
      void Promise.resolve(native.battlePass?.()).then(token=>{
        if (token && online && ws===current && !ended) say({t:"battlePass",token});
      }).catch(()=>{});
    }
    else if (m.t === "artifact") {
      if(m.id===own.id){
        kit.mhp=m.mhp;
        hp=m.hp;
        g.guildArtifact=m.item||undefined;
        g.recomputeStats();
      } else {
        const peer=people.get(m.id);
        if(peer){peer.artifact=m.item;peer.mhp=m.mhp;peer.hp=m.hp;peer.target.maxHp=m.mhp;}
      }
    }
    else if (m.t === "join") { meet(m.p); hud.feed(uiText("{0} 進場準備中", m.p[1])); }
    else if (m.t === "enter") { const peer = people.get(m.id); if (peer) { peer.entered = true; scored(); } }
    else if (m.t === "leave") { const peer = people.get(m.id); if (peer && peer !== locked && peer.entered) hud.feed(uiText("{0} 離開了 PK 場", peer.name)); forget(peer); scored(); }
    else if (m.t === "alive") { const peer = people.get(m.id); if (peer) peer.life = m.life; }
    else if (m.t === "spawn") spawned(m);
    else if (m.t === "life") { life = m.life; heldUntil = 0; actions = []; }
    // The choice no longer fits the character: choose again.
    else if (m.t === "again") { choice = null; last = null; if (!picking) choose(); }
    else if (m.t === "put") move(m.x, m.y);
    else if (m.t === "wait") wait(m.cooldowns);
    else if (m.t === "damage") damage(m.rows);
    else if (m.t === "hold") { if (m.slow) g.addBuff("slow", .5, m.slow); hold(m); }
    else if (m.t === "kill") defeated(m);
    else if (m.t === "f") { m.p?.forEach(rowUpdate); m.c?.forEach(castShown); m.e?.forEach(effectShown); }
  }
  function scored() { g.kills = own.kills; hud.score(standings(), own.id, locked?.id); }
  // Also after a reconnect: the revival itself may have been missed.
  function stand() {
    dead = false; heldUntil = 0; reviveAt = 0; hud.down(null);
    if (g.player.dead) g.player.revive();
  }
  function spawned(m) {
    const first = !own.entered;
    own.entered = true; stand(); life = m.life; hp = m.hp; engaged = false; safeUntil = clock() + m.safe; actions = [];
    move(m.x, m.y); g.hp = hp; g.state = "playing"; sentKey = "";
    if (!first) return;
    native.announce(uiText("點一下玩家即可鎖定")); scored();
    if (kit.dropped) hud.feed(uiText("{0} 項裝備設定不符合遊戲規則，沒有計入", kit.dropped), "bad");
  }
  function defeated({ by, to, streak, score, wait: ms }) {
    for (const [id, kills, deaths, run] of score) { const p = id === own.id ? own : people.get(id); if (p) Object.assign(p, { kills, deaths, streak: run }); }
    own.best = Math.max(own.best, own.streak);
    const name = id => id === own.id ? uiText("你") : people.get(id)?.name ?? "？";
    hud.feed(by === null ? uiText(to === own.id ? "你倒下了" : "{0} 倒下了", name(to)) : to === own.id ? uiText("{0} 把你擊倒了", name(by)) : by === own.id ? uiText("你擊倒了 {0}", name(to)) : uiText("{0} 擊倒了 {1}", name(by), name(to)), by === own.id ? "good" : to === own.id ? "bad" : "");
    if (to === own.id) { fall(ms); hud.down({ by: by === null ? null : name(by), locked: by !== null && locked?.id === by, avenge: by === null ? null : () => { if (locked?.id !== by) lock(people.get(by)); } }); }
    if (by !== null && STREAKS[streak]) native.announce(uiText(STREAKS[streak], name(by)));
    scored();
  }
  function rowUpdate([id, x, y, f, health, state]) {
    if (id === own.id) {
      if (!dead && !(state & PK_DOWN)) { hp = health; g.hp = hp; if (!(state & PK_SAFE)) safeUntil = 0; }
      return;
    }
    const peer = people.get(id);
    if (!peer) return;
    const jumped = peer.avatar && Math.hypot(x - peer.x, y - peer.y) > 400;
    Object.assign(peer, { x, y, hp: health, state });
    if (!(state & PK_IN)) return;
    if (!peer.entered) { peer.entered = true; scored(); }
    if (!peer.avatar) appear(peer);
    // After a revival: appear there instead of running across the map.
    if (jumped) peer.avatar.samples.length = 0;
    peer.avatar.push(x, y, f);
    if (jumped) peer.avatar.push(x, y, f);
    refresh(peer);
    if (peer === locked) hud.target(peer);
  }
  function castShown([id, effect, shot]) {
    const avatar = people.get(id)?.avatar;
    if (id === own.id || !avatar?.player) return;
    avatar.player.attack();
    if (!native.room()) return;
    self ??= { of: people.get(id), target: aimAtMe(people.get(id).target) };
    avatar.cast([effect, 1, shot], new Map([...stands, [pkNid(own.id), self.target]]));
  }
  function effectShown([from, to, amount, kind]) {
    const target = actor(to), mine = to === own.id;
    if (!target || !mine && from !== own.id && Math.hypot(target.x - g.player.x, target.y - g.player.y) > NEAR) return;
    // The picture only: a dodge must not start this player's own answers to it.
    if (kind === PK_MISS) native.miss({ x: target.x, y: target.y });
    else if (kind === PK_REVIVE) { native.ring(target.x, target.y, 85, 0xffdc73, 450); if (mine) native.announce(uiText("原地復活！")); }
    else if (kind === PK_HEAL) { if (amount >= Math.max(2, (mine ? kit.mhp : people.get(to).mhp) * .01)) native.healed(target, amount); }
    else if (kind === PK_HIT && !(mine && dead)) {
      target.hurtFlash = 150;
      if (mine) { hurtAt = clock(); native.number(amount, target.x, target.y, 0xff5038, 1.5); return; }
      const seen = from === own.id;
      native.number(amount, target.x, target.y, seen ? to === locked?.id ? 0xffe066 : 0xffffff : 0xc9d3e6, seen ? 1.6 : 1.1);
    }
  }

  // --- Skills and upgrades before the first entry
  function choose() {
    picking = true;
    if (stillFits(kit, last)) { const hands = equip(last.skills, last.picks); if (hands.done) return chosen(last.skills, hands.taken); }
    let wanted = last?.skills ?? [];
    picker?.remove();
    picker = hud.skills({
      render(root, change) { native.skillTiles(root, skillPlan(kit, wanted), next => { wanted = next; change(); }, { title: uiText("PK 場技能"), hint: uiText("可帶的技能來自角色目前的職業、天賦和武器。🔒 是天賦固定攜帶的技能。") }); },
      count: () => skillPlan(kit, wanted).equipped.length, max: Math.min(kit.max, kit.pool.length),
      done(auto) { picker.remove(); picker = null; const skills = ordered(kit, wanted); upgrade(skills, equip(skills), auto); },
      leave: () => finish(""),
    });
  }
  const local = card => ({ ...card, id: card.id === kit.basic ? g.basicAttack : card.id });
  const apply = card => { g.weapons.find(weapon => weapon.id === local(card).id)?.applyUpgrade(card.upgrade); g.level++; };
  // Gives this battle exactly these skills, with the upgrades taken so far.
  function equip(skills, picks = []) {
    for (const weapon of g.weapons) if (weapon.id !== g.basicAttack) weapon.destroy?.(g);
    g.weapons = g.weapons.filter(weapon => weapon.id === g.basicAttack); g.slots.length = 0; g.level = 1;
    g.grantSkills(skills);
    const hands = upgradeHands(kit.basic, skills);
    for (const index of picks) { const card = hands.take(index); if (!card) break; apply(card); }
    g.recomputeStats();
    return hands;
  }
  function upgrade(skills, hands, auto = false) {
    if (ended) return;
    while (auto && !hands.done) apply(hands.take(bestUpgrade(hands.hand(), kit.basic)));
    if (hands.done) return chosen(skills, hands.taken);
    const offer = hands.hand();
    // The picker applies the card itself.
    native.skill(offer.map(local), card => { hands.take(offer.findIndex(other => local(other).id === card.id)); g.level++; upgrade(skills, hands); }, () => { native.close(); upgrade(skills, hands, true); });
    hud.picks(hands.taken.length + 1);
  }
  function chosen(skills, picks) {
    native.close(); hud.picks(null);
    picking = false; choice = { skills, picks }; g.hand = null; g.pendingLevelUps = 0; g.level = PK_PICKS + 1; g.recomputeStats(); g.state = "partywait";
    saveChoice(heroId, choice);
    say({ t: "enter", ...choice });
  }

  function send(at) {
    if (!playing() || at - sentAt < PK_SEND_MS) return;
    // Rounded down, a position never slips into the next cell of the map.
    const message = { t: "move", x: Math.floor(g.player.x), y: Math.floor(g.player.y), f: native.facing(), life }, key = JSON.stringify(message);
    if (key === sentKey && !actions.length && at - sentAt < KEEP_MS) return;
    sentAt = at; sentKey = key;
    say(actions.length ? { ...message, a: actions } : message); actions = [];
  }
  function finish(message) {
    if (ended) return;
    ended = true; clearTimeout(retry); native.close(); picker?.remove(); picker = null;
    const socket = ws; ws = null; online = false; socket?.close(1000);
    const node = document.createElement("div"), lines = [message, own.entered ? uiText("本場戰績：擊倒 {0} 次、倒下 {1} 次、最高連勝 {2}", own.kills, own.deaths, own.best) : null];
    for (const line of lines.filter(Boolean)) { const p = document.createElement("p"); p.textContent = line; node.append(p); }
    void native.exit(node.innerHTML);
  }

  return {
    get quitLabel() { return uiText("離開 PK 場"); },
    // Defence and the per-target limit can leave less than one HP of damage.
    // Keep normal abbreviations for long totals; hovering shows the full number.
    formatDamage(value, compact = false) {
      if (compact && value >= 1000) return;
      const digits = compact && value >= 1 ? 1 : 2;
      return value > 0 && value < .01 ? "&lt;0.01" : String(Number(value.toFixed(digits)));
    },
    // The test and the console can read the state; nothing in the game uses it.
    get state() { return { online, entered: own.entered, dead, hp, life, id: own.id, kit, choice, locked: locked?.id ?? null, kills: own.kills, deaths: own.deaths, people: [...people.values()] }; },
    start: () => { g.state = "partywait"; connect(); },
    lock: id => lock(people.get(id)),
    pick(x, y) {
      if (!own.entered || dead) return false;
      const peer = playerAt(onScreen(), x, y, native.touch);
      // Another click on the locked player walks up to them. Releasing the lock takes
      // a button, or impatient clicking would keep switching it off.
      if (!peer || peer === locked) return false;
      lock(peer);
      return true;
    },
    // Stand-ins never walk: they are where the players are.
    follow: enemy => byTarget.has(enemy),
    // Called on every drawn frame, also while something is being picked.
    update(dt) {
      if (ended) return;
      const at = clock();
      if (!online && at - lostAt > GIVE_UP_MS) return finish(own.entered ? uiText("連線中斷太久，已離開 PK 場。") : uiText("連不上 PK 場，請稍後再試。"));
      if (own.entered && at - lastInput > IDLE_MS) return finish(uiText(FINAL.idle));
      if (controlled()) g.holdPvpPlayer(heldX, heldY);
      g.renderPvpStun(g.player, controlled(), dt);
      let changed = false;
      for (const peer of people.values()) {
        const { avatar, label, target } = peer;
        if ((!!avatar && hittable(peer)) !== g.enemies.includes(target)) changed = true;
        if (!avatar) continue;
        avatar.update(dt);
        g.renderPvpStun(avatar.player, !!(peer.state & PK_HELD), dt);
        target.x = avatar.x; target.y = avatar.y; target.view.visible = false;
        if (avatar.player && avatar.player.dead !== peer.down) { if (peer.down) avatar.player.die(); else avatar.player.revive(); }
        label.classList.toggle("pka-down", peer.down); label.classList.toggle("away", (peer.state & (PK_SAFE | PK_AWAY)) !== 0); label.classList.toggle("pka-held", (peer.state & PK_HELD) !== 0);
        label.querySelector("span").style.width = Math.round(share(peer.hp / peer.mhp) * 100) + "%";
        native.place(avatar);
      }
      if (changed) g.enemies = [...g.enemies.filter(enemy => !byTarget.has(enemy)), ...[...people.values()].filter(peer => peer.avatar && hittable(peer)).map(peer => peer.target)];
      if (own.entered && !dead) { g.hp = Math.max(1, hp); if (!online) g.addBuff("slow", 1, .1); }
      chat?.frame();
      reticle.follow(locked?.down ? null : locked?.avatar?.player?.view, locked?.look.peco ? 110 : 86);
      hud.frame({ online, joining: own.id === null, reviveIn: dead ? Math.max(0, reviveAt - at) : null, safeIn: !dead && !engaged && own.entered ? Math.max(0, safeUntil - at) : 0, held: at < heldUntil, combat: at - hurtAt < PK_COMBAT_MS });
      send(at);
    },
    drawMinimap(ctx, project, scale) {
      const [left, top] = project(PK_HALL.x0, PK_HALL.y0), [right, bottom] = project(PK_HALL.x1 + 1, PK_HALL.y1 + 1);
      ctx.save(); ctx.imageSmoothingEnabled = false;
      ctx.drawImage(floor, left, top, right - left, bottom - top);
      ctx.strokeStyle = "#1d2d57";
      for (const peer of people.values()) {
        if (!peer.avatar || peer.down) continue;
        const [x, y] = project(peer.avatar.x, peer.avatar.y), mine = peer === locked;
        ctx.fillStyle = peer.mate ? "#3fbf4d" : mine ? "#ffd23e" : "#ee5544";
        ctx.beginPath(); ctx.arc(x, y, (mine ? 4.2 : 3) * scale, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = (mine ? 2 : 1.2) * scale; ctx.stroke();
      }
      ctx.restore();
    },
    quit: () => finish(""),
    destroy() {
      ended = true; clearTimeout(retry); events.abort(); chat?.destroy(); picker?.remove(); hud.destroy(); reticle.destroy(); document.body.classList.remove("pka-on");
      const socket = ws; ws = null; online = false; socket?.close(1000);
      for (const peer of people.values()) { peer.avatar?.destroy(); peer.label?.remove(); }
      people.clear(); byTarget.clear(); mates.clear();
    },
  };
}
