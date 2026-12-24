// Draws a costume's arrows, enemy hits and ground circle for the local player.
// Only pictures change here. The engine keeps deciding where shots go and what they hit.
const LIMITS = { arrow: 48, "arrow-launch": 12, "arrow-hit": 20, "enemy-hit": 12, ground: 3 };
const ARROW_SKILLS = new Set(["double_strafe", "arrow_repel", "arrow_shower", "arrow_rain", "retreat", "fire_arrow", "arcane_shot",
  "beast_strafing", "phantasmic_arrow", "musical_strike", "throw_arrow"]);
const GROUND_MS = 600;

export function createBattle({ info, sheet, ground, Container, Sprite }) {
  // Live pictures per battle, so a busy fight on a phone keeps a fixed cost.
  const live = new WeakMap();
  const room = (game, name) => {
    if (!live.has(game)) live.set(game, {});
    return (live.get(game)[name] ?? 0) < LIMITS[name] && game.fxRoom();
  };
  const count = (game, name, step) => { const used = live.get(game); used[name] = (used[name] ?? 0) + step; };

  const picture = name => {
    const { frames } = info.battle[name], sprite = new Sprite(sheet.textures[frames[0]]);
    sprite.show = index => {
      const texture = sheet.textures[frames[index]];
      if (sprite.texture === texture) return;
      sprite.texture = texture;
      sprite.anchor.copyFrom(texture.defaultAnchor);
    };
    sprite.anchor.copyFrom(sprite.texture.defaultAnchor);
    return sprite;
  };
  // Plays once at a place on the map, `lift` above the ground.
  function burst(game, name, x, y, lift) {
    if (!info.battle?.[name] || !room(game, name)) return;
    const { delay, frames } = info.battle[name], sprite = picture(name), view = new Container();
    view.addChild(sprite);
    count(game, name, 1);
    let age = 0;
    game.addFx({ view, upright: true, anchor: { x, y }, lift, update(ms) {
      age += ms;
      const index = Math.floor(age / delay);
      if (index >= frames.length) { count(game, name, -1); return true; }
      sprite.show(index);
      return false;
    } });
  }
  const loop = (sprite, age) => sprite.show(Math.floor(age / info.battle.arrow.delay) % info.battle.arrow.frames.length);

  const launched = new WeakMap();
  const battle = {
    // An arrow the engine moves by itself. Null keeps the engine's own picture.
    arrowView(game, { from, duration, many }) {
      if (!info.battle?.arrow || !room(game, "arrow")) return null;
      const view = new Container(), sprite = picture("arrow");
      let age = 0;
      sprite.scale.set(many ? .63 : 1);
      view.addChild(sprite);
      count(game, "arrow", 1);
      view.update = ms => {
        if (age < duration && age + ms >= duration) count(game, "arrow", -1);
        loop(sprite, age += ms);
      };
      // A volley leaves the bow at once, so it opens one flower.
      if (launched.get(game) !== game.time) burst(game, "arrow-launch", from.x, from.y, 34);
      launched.set(game, game.time);
      return view;
    },
    // Shots drawn as effects: `arrows` tells where each one is from 0 to 1 of its flight.
    shot(game, fx, { parts, arrows }) {
      if (!info.battle?.arrow || !room(game, "arrow")) return;
      const world = game.world3d, start = arrows[0].at(0);
      const project = point => world.project(point.x, point.z, point.y - world.heightAt(point.x, point.z));
      const flying = arrows.map(arrow => {
        const sprite = picture("arrow");
        sprite.visible = false;
        fx.view.addChild(sprite);
        return { ...arrow, sprite };
      });
      const place = age => {
        const origin = project(start), scale = game.pixelScale(start.x, start.z) || 1;
        for (const { at, delay, ms, sprite } of flying) {
          const t = (age - delay) / ms;
          sprite.visible = t >= 0 && t < 1;
          if (!sprite.visible) continue;
          const from = project(at(t)), to = project(at(Math.min(1, t + .025)));
          sprite.position.set((from.x - origin.x) / scale, (from.y - origin.y) / scale);
          sprite.rotation = Math.atan2(to.y - from.y, to.x - from.x);
          loop(sprite, age);
        }
      };
      // `start` is a point on the map, while `lift` counts pixels of an upright picture.
      const lift = (start.y - world.heightAt(start.x, start.z)) / (world.spriteLift(1) || 1);
      Object.assign(fx, { anchor: { x: start.x, y: start.z }, upright: true, lift });
      for (const part of parts) part.visible = false;
      place(0);
      count(game, "arrow", 1);
      const update = fx.update.bind(fx);
      let age = 0;
      fx.update = ms => {
        const done = update(ms);
        age += ms;
        if (done) count(game, "arrow", -1);
        else place(age);
        return done;
      };
      burst(game, "arrow-launch", start.x, start.z, lift);
    },
    // Shots that fly as projectiles: the bow's basic attack and a few skills.
    projectile(game, shot) {
      if (!info.battle?.arrow || shot.ghost || shot.returns || shot.sound !== "hit_arrow") return;
      const view = new Container(), sprite = picture("arrow"), old = shot.view;
      let age = 0;
      view.addChild(sprite);
      view.update = ms => loop(sprite, age += ms);
      shot.model?.dispose();
      Object.assign(shot, { model: undefined, view, baseScale: 1, orient: 0, spin: 0 });
      old.destroy({ children: true });
      burst(game, "arrow-launch", shot.x, shot.y + 30, 31);
    },
    hit(game, enemy, damage, hit) {
      if (!(damage > 0) || !hit?.src) return;
      if (hit.sound === "hit_arrow" || ARROW_SKILLS.has(hit.src)) {
        burst(game, "arrow-hit", enemy.x, enemy.y, Math.min(65, Math.max(24, (enemy.sprite?.height || 64) * .42)));
      } else burst(game, "enemy-hit", enemy.x, enemy.y, 16);
    },
    // A circle that opens on the ground and fades. `size` is its width on the map.
    ground(game, size) {
      if (!ground || !size || !room(game, "ground")) return;
      const circle = game.groundSprite(ground, false), { x, y } = game.player;
      Object.assign(circle, { x, y, size: size * .57, alpha: 0 });
      count(game, "ground", 1);
      let age = 0;
      game.addFx({ view: new Container(), update(ms) {
        const t = Math.min(1, (age += ms) / GROUND_MS);
        circle.size = size * (.57 + .43 * Math.min(1, t * 2));
        circle.alpha = (1 - t) * .65;
        if (t < 1) return false;
        circle.dispose();
        count(game, "ground", -1);
        return true;
      } });
    },
  };
  // A picture that cannot be drawn must never stop the fight.
  return Object.fromEntries(Object.entries(battle).map(([name, run]) => [name, (...args) => {
    try { return run(...args); } catch (error) { console.warn("[costumes]", name, error); return null; }
  }]));
}
