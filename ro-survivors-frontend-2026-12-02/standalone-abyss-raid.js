import {uiText} from "./standalone-ui-text.js";
import {DarkLordRaid, threatBattle} from "./standalone-dark-lord-raid.js";
import {abyssLevel} from "./standalone-abyss-lake.js";

// Large expeditions with floors (Abyss Lake and Nameless Island Abbey): the stage
// lists them as `raidFloors`, with one boss each, `mvpTime` is the limit to beat each boss, and the fight is the same for
// one to five players. Unlike the Dark Lord trial it is a regular
// expedition in every other way: monsters, level-ups, loot, EXP and clear credit.
// The game loads this file when a run starts. Menus read the module of the stage.
export const FLOOR_SECS = 180;       // monsters only, then the floor boss
export const FLOOR_BREAK = 8;        // to rest and collect after a boss falls
const SHIELD = Object.freeze({first: 25, every: 45, seconds: 10, share: .04, stun: 5});
const RUPTURE = 2.6;

export class AbyssRaid extends DarkLordRaid {
  constructor(game, effects, options) {
    super(game, effects, options);
    // Everything found here is kept, even after a defeat.
    this.rewards = true;
    this.scale = abyssLevel();
    this.floor = 0;
    this.remote = 0;
    this.state = {
      time:0, target:0, forced:0, until:0, shout:0, barrier:0, shield:0, expires:0, stun:0,
      cast:"", at:0, victim:0, hit:0, attack:"", struck:0, hitAt:0,
      floor:0, floorAt:0, moveAt:0, gateAt:0, nextMark:0, marked:0, markId:0, markAt:0,
    };
    // Poison pools of a stage with `raidPools`: the host places them, every screen
    // draws them and burns its own hero.
    this.pools = [];
    this.poolId = 0;
    this.burnAt = 0;
    this.warned = 0;
    this.decals = new Map();
    // The portal of a stage with `raidGate`, drawn on every screen.
    this.portal = null;
    this.trail = null;
    this.told = 0;
  }
  get floors() { return this.game.script.raidFloors; }
  get loot() { return this.scale.loot; }
  get boss() { return this.game.bosses.find(b => !b.dead && !b.removed); }
  get floorTime() { return this.state.time - this.state.floorAt; }
  get shieldHp() { return Math.round((this.boss?.maxHp ?? 0) * SHIELD.share); }
  // A teammate's own stance and buffs were already counted on their screen.
  outgoing(amount) { return this.remote ? amount : super.outgoing(amount); }
  damage(amount, id = this.me, source, enemy = this.boss) {
    if (!enemy || enemy !== this.boss) return amount;
    if (this.remote) id = this.remote;
    // Without a shield a replica predicts boss HP like in any party run.
    if (this.replica && !this.state.shield) {
      const factor = this.multiplier(source);
      if (factor > 1) this.credit(id, amount * (factor - 1));
      return amount;
    }
    return super.damage(amount, id, source);
  }
  finishShield(success) {
    const s = this.state;
    s.shield = 0;
    s.stun = success ? s.time + SHIELD.stun : 0;
    s.barrier = s.time + SHIELD.every;
    if (!success) this.impact("rupture");
  }
  impactFactor() { return RUPTURE; }
  // The bosses keep their own skills, so this clock runs beside their brains.
  tick(dt) {
    const s = this.state, g = this.game, boss = this.boss;
    s.time += dt;
    if (boss) {
      this.select();
      if (!s.barrier) s.barrier = s.time + SHIELD.first;
      if (s.shield) {
        if (s.time >= s.expires) this.finishShield(false);
      } else if (s.time >= s.barrier && s.time >= s.stun) {
        s.shield = this.shieldHp;
        s.expires = s.time + SHIELD.seconds;
      }
      if (s.shield || s.time < s.stun) boss.busyUntil = g.time + .1;
    } else if (g.nextBoss > s.floor && s.floor < this.floors.length - 1) {
      const {gate} = this;
      if (!s.moveAt && !s.gateAt) {
        Object.assign(s, {barrier:0, shield:0, stun:0, until:0},
          gate ? {gateAt:s.time + gate.secs} : {moveAt:s.time + FLOOR_BREAK});
        this.threat.clear();
        g.floorCleared();
      } else if (s.moveAt) {
        if (s.time >= s.moveAt) {
          Object.assign(s, {floor:s.floor + 1, floorAt:s.time, moveAt:0, gateAt:0});
          this.enterFloor();
        }
      } else if (this.members().some(id => this.inGate(this.actor(id)))) {
        s.moveAt = s.time + gate.leave;
      } else if (s.time >= s.gateAt) {
        return g.gateMissed();
      }
    }
    this.spread(this.boss);
    this.render();
  }
  // The living members, on whichever screen.
  members() { return [this.me, ...(this.game.coop?.mates.keys() ?? [])].filter(id => this.actor(id)); }
  // The portal of the floor being left, in world units.
  get gate() {
    const rules = this.game.script.raidGate, at = this.floors[this.state.floor].gate, {cell} = this.effects;
    return rules && at ? {...rules, x:(at[0] + .5) * cell, y:(at[1] + .5) * cell, r:rules.radius * cell} : null;
  }
  inGate({x, y}) {
    const {gate} = this;
    return Math.hypot(x - gate.x, y - gate.y) <= gate.r && (this.game.walk?.lineClear(x, y, gate.x, gate.y) ?? true);
  }
  // Nobody took the portal in time. A teammate learns it from the last frame of the host.
  get missedGate() {
    const s = this.state;
    return s.gateAt > 0 && !s.moveAt && s.gateAt - s.time < 3;
  }
  // Runs on every screen: the portal, the way to it for whoever plays here, and the warnings.
  guide() {
    const s = this.state, g = this.game, gate = s.gateAt ? this.gate : null;
    if (!gate) {
      this.portal?.dispose();
      this.trail?.dispose();
      this.portal = this.trail = null;
      this.told = 0;
      return;
    }
    this.portal ??= this.effects.portal?.(gate.x, gate.y, gate.r) ?? null;
    this.portal?.update(s.time);
    if (s.moveAt ? this.told < 2 : !this.told && s.gateAt - s.time <= gate.warn) {
      this.told = s.moveAt ? 2 : 1;
      g.events.onAnnounce(s.moveAt ? uiText("傳送點已啟動！{0} 秒後全隊前往下一層", gate.leave)
        : uiText("快到傳送點！剩下 {0} 秒，沒人抵達就會失敗", gate.warn));
    }
    this.trail ??= this.effects.trail?.(gate.x, gate.y) ?? null;
    this.trail?.update(g.time, !g.player.dead && !s.moveAt);
  }
  // The red dot of the client's minimap grows and blinks while the portal is open.
  drawMinimap(ctx, project, scale, size) {
    if (!this.state.gateAt || !this.gate) return;
    const {x, y} = this.gate, beat = .5 + .5 * Math.sin(this.state.time * 7), radius = (4.5 + 3 * beat) * scale;
    const clamp = n => Math.max(radius + scale, Math.min(size - radius - scale, n)), [px, py] = project(x, y);
    ctx.save();
    ctx.beginPath();
    ctx.arc(clamp(px), clamp(py), radius, 0, 2 * Math.PI);
    ctx.fillStyle = "#ff2020";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5 * scale;
    ctx.stroke();
    ctx.restore();
  }
  enterFloor() {
    if (this.floor === this.state.floor) return;
    this.floor = this.state.floor;
    this.game.enterFloor(this.floors[this.floor]);
  }
  frame() {
    return {...super.frame(), pools:this.pools.map(({id, x, y}) => [id, x, y])};
  }
  // Mark someone, then leave the pool where they stand when the fuse ends.
  spread(boss) {
    const s = this.state, rules = this.game.script.raidPools;
    if (!rules || boss?.def.id !== rules.boss) {
      this.pools = [];
      s.marked = s.nextMark = 0;
      return;
    }
    if (!s.nextMark) s.nextMark = s.time + rules.first;
    if (s.marked) {
      if (s.time < s.markAt) return;
      s.marked = 0;
      const player = this.actor(s.markId);
      if (player) this.pools.push({id:++this.poolId, x:Math.round(player.x), y:Math.round(player.y)});
      if (this.pools.length > rules.max) this.pools.shift();
    } else if (s.time >= s.nextMark) {
      const ids = [this.me, ...(this.game.coop?.mates.keys() ?? [])].filter(id => this.actor(id));
      if (!ids.length) return;
      s.marked = 1;
      s.markId = ids[Math.floor(Math.random() * ids.length)];
      s.markAt = s.time + rules.fuse;
      s.nextMark = s.time + (boss.hp < boss.maxHp * rules.below ? rules.fast : rules.every);
    }
  }
  decal(key, x, y, progress) {
    const rules = this.game.script.raidPools;
    let zone = this.decals.get(key);
    if (!zone) {
      zone = this.effects.zone?.(rules.radius);
      if (!zone) return;
      this.decals.set(key, zone);
    }
    Object.assign(zone, {x, y, progress, alpha:.85});
  }
  // Runs on every screen, after the world has moved.
  hazard() {
    const s = this.state, g = this.game, rules = g.script.raidPools;
    if (!rules) return;
    const live = new Set(this.pools.map(pool => pool.id));
    for (const pool of this.pools) this.decal(pool.id, pool.x, pool.y, 1);
    const carrier = s.marked ? this.actor(s.markId) : null;
    if (carrier) {
      live.add("mark");
      this.decal("mark", carrier.x, carrier.y, Math.max(0, Math.min(1, 1 - (s.markAt - s.time) / rules.fuse)));
      if (s.markId === this.me && this.warned !== s.markAt) {
        this.warned = s.markAt;
        g.events.onAnnounce(uiText("蟲群腐蝕盯上你了！把毒帶到不擋路的地方"));
      }
    }
    for (const [key, zone] of this.decals) if (!live.has(key)) {
      zone.dispose();
      this.decals.delete(key);
    }
    const {player} = g;
    if (player.dead || g.time < this.burnAt
      || !this.pools.some(pool => Math.hypot(pool.x - player.x, pool.y - player.y) < rules.radius)) return;
    this.burnAt = g.time + rules.tick;
    // Direct damage: it can't be dodged, and defense does not lower it.
    g.hurtPlayer(Math.round(g.stats.maxHp * rules.share), undefined, true);
    if (g.buffValue("slow") <= rules.slow) g.addBuff("slow", rules.slow, rules.tick + .2);
  }
  sync(frame) {
    const s = this.state, moving = s.moveAt || s.gateAt;
    if (!Number.isSafeInteger(frame?.floor) || !this.floors[frame.floor]) return;
    if (this.replica && frame.time >= s.time && Array.isArray(frame.pools))
      this.pools = frame.pools.filter(row => Array.isArray(row) && row.every(Number.isFinite))
        .slice(-(this.game.script.raidPools?.max ?? 0)).map(([id, x, y]) => ({id, x, y}));
    super.sync(frame);
    if (!this.replica) return;
    if (!moving && (s.moveAt || s.gateAt)) this.game.floorCleared();
    this.enterFloor();
  }
  render() {
    const s = this.state, name = uiText(this.floors[s.floor].title);
    if (!this.effects.status) return;
    const left = end => Math.max(0, end - s.time).toFixed(1) + uiText(" 秒");
    const boss = this.boss;
    this.effects.standings?.(this.standings());
    if (!boss && s.gateAt) {
      const wait = s.gateAt - s.time, {secs, warn} = this.gate;
      return s.moveAt ? this.effects.status(name, uiText("前往下一層 ") + left(s.moveAt), "stun", 1, null, this.tank)
        : this.effects.status(name, uiText("前往傳送點 ") + left(s.gateAt), wait <= warn ? "danger" : "stun",
          Math.max(0, wait / secs), null, this.tank);
    }
    if (!boss) {
      const cleared = this.game.nextBoss > s.floor, spawn = s.floorAt + FLOOR_SECS;
      return this.effects.status(name, s.moveAt ? uiText("前往下一層 ") + left(s.moveAt)
        : cleared ? uiText("討伐成功！") : uiText("頭目出現 ") + left(spawn), cleared ? "stun" : "normal",
        cleared ? 1 : this.floorTime / FLOOR_SECS, null, this.tank);
    }
    const locked = s.until > s.time;
    const threat = uiText("仇恨  ") + this.nameOf(s.target) + (locked ? " · " + uiText(s.shout ? "吶喊" : "挑釁") + " " + left(s.until) : "");
    if (s.shield) {
      const shield = Math.ceil(s.shield).toLocaleString();
      this.effects.status(threat, uiText("擊破護盾  ") + shield + " · " + left(s.expires), "shield", s.shield / this.shieldHp, boss, this.tank);
    } else if (s.stun > s.time) {
      this.effects.status(threat, uiText("破盾成功！暈眩 ") + left(s.stun), "stun", (s.stun - s.time) / SHIELD.stun, boss, this.tank);
    } else if (s.hit && s.time - s.hitAt < 1.4) {
      this.effects.status(threat, uiText(this.game.script.raidBurst), "danger", 1, boss, this.tank);
    } else {
      this.effects.status(threat, uiText("下次護盾 ") + left(s.barrier), "normal", 0, boss, this.tank);
    }
  }
}

// Every override is confined to this run.
export function abyssBattle(Game, effects) {
  return class AbyssBattle extends threatBattle(Game) {
    prepareRaid(job, tanks) {
      this.raid = new AbyssRaid(this, effects(this), {job, tanks});
      // Each boss waits for its floor instead of a fixed minute of the run.
      this.script = {...this.script, bosses:this.script.bosses.map(boss => ({...boss, t:Infinity}))};
      this.recomputeStats();
      this.hp = this.stats.maxHp;
    }
    // The run sets its difficulty after preparing the raid, so the level goes in here.
    setDifficulty(diff) {
      super.setDifficulty(diff);
      if (!this.raid) return;
      this.raid.scale = abyssLevel(this.difficulty);
      this.charExp.raidBaseMult = this.raid.scale.baseExp;
      this.mobDmg *= this.raid.scale.damage;
    }
    // Monsters stay at the strength of the floor however long its boss lasts.
    get waveTime() {
      if (!this.raid) return super.waveTime;
      return this.raid.state.floor * FLOOR_SECS + Math.max(0, Math.min(FLOOR_SECS - .01, this.raid.floorTime));
    }
    // Only a floor boss puts the party on the clock.
    get timeUp() {
      if (!this.raid || this.coop?.replica || this.mvpUntil >= 0) return super.timeUp;
      const s = this.raid.state;
      return this.time + Math.max(1, s.moveAt || s.gateAt ? (s.moveAt || s.gateAt) - s.time : FLOOR_SECS - this.raid.floorTime);
    }
    takeHost() {
      super.takeHost();
      this.hostLag = 0;
    }
    step(dt) {
      const before = this.time, {x, y} = this.player;
      super.step(dt);
      // A dash begun on the floor above still writes its old coordinates for a
      // moment, which would leave the hero against a wall of the new floor.
      if (this.raid && before - (this.arrivedAt ?? -Infinity) < .5
        && Math.hypot(this.player.x - x, this.player.y - y) > this.raid.effects.cell) {
        [this.player.x, this.player.y] = [x, y];
        this.walk?.updateFlow(x, y);
      }
      if (!this.raid || this.time <= before || this.state === "over") return;
      if (!this.raid.replica) this.raid.tick(this.time - before);
      if (this.state === "over") return;
      this.raid.hazard();
      this.raid.guide();
    }
    spawn(dt) {
      const {raid, nextBoss} = this;
      if (raid.state.moveAt || raid.state.gateAt) return;
      if (nextBoss === raid.state.floor && raid.floorTime >= FLOOR_SECS) this.script.bosses[nextBoss].t = -Infinity;
      super.spawn(dt);
      if (this.nextBoss > nextBoss) this.mvpUntil = this.time + this.script.mvpTime;
    }
    floorCleared() {
      this.mvpUntil = -1;
      this.meteorsOn = false;
      this.fadeMobs();
      this.vacuum();
      const {gate} = this.raid;
      this.events.onAnnounce(gate ? uiText("頭目已倒下！{0} 秒內走到紅點的傳送點", gate.secs) : uiText("頭目已倒下！{0} 秒後前往下一層", FLOOR_BREAK));
    }
    // Only the host decides. The regular "over" message ends it for everyone.
    gateMissed() {
      this.state = "over";
      this.events.onGameOver(false);
    }
    enterFloor({title, start}) {
      const {cell} = this.raid.effects, {player} = this;
      this.mvpUntil = -1;
      this.movePath = null;
      this.arrivedAt = this.time;
      // Spread the party around the arrival point, the same way on every screen. The
      // floors are not connected, so a search from the old one would never get here.
      const mids = [this.raid.me, ...(this.coop?.mates.keys() ?? [])].sort((a, b) => a - b);
      const turn = mids.indexOf(this.raid.me) / mids.length * Math.PI * 2, gap = mids.length > 1 ? 1.5 : 0;
      player.x = (start[0] + .5 + Math.cos(turn) * gap) * cell;
      player.y = (start[1] + .5 + Math.sin(turn) * gap) * cell;
      if (this.pet) [this.pet.x, this.pet.y] = [player.x, player.y];
      this.walk?.updateFlow(player.x, player.y);
      // Whatever is still on its way to the hero comes along.
      for (const item of this.pickups) if (!item.dead) [item.x, item.y] = [player.x + 40, player.y];
      if (!this.raid.replica) {
        for (const enemy of this.enemies) if (!enemy.dead && !enemy.removed) this.vanishEnemy(enemy);
        this.openingDue = true;
      }
      this.raid.effects.arrive?.(player);
      this.events.onAnnounce(uiText(title));
    }
    // Hits reported by teammates keep their sender for the threat list.
    fromMate(id, run) {
      this.raid.remote = id;
      try { run(); } finally { this.raid.remote = 0; }
    }
    netHit(enemy, amount, id) { this.fromMate(id, () => super.netHit(enemy, amount)); }
    netKilled(enemy, id) {
      // A shielded boss can't have fallen on anyone's screen.
      if (enemy !== this.raid.boss || !this.raid.state.shield) this.fromMate(id, () => super.netKilled(enemy));
    }
    takeDealt(enemy) {
      const hidden = enemy === this.raid.boss ? this.raid.takeDamage() : 0;
      return super.takeDealt(enemy) + hidden;
    }
  };
}
