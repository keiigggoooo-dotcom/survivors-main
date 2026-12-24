import { fetchAsset } from "./standalone-asset-timeout.js";

// Sizes are visual references in sprite pixels. The battle supplies the actual
// radius for scaling. No timing or target calculation is read back from a clip.
export const skillAnimations = {
  holy_light: { name: "holyhit", scale: 1 },
  signum_crucis: { name: "cross", second: "mix_signum_light", self: true, scale: 1 },
  chain_combo: { name: "chaincombo", second: "mix_combo_rays", caster: "mix_combo_ring", scale: 1 },
  envenom: { name: "invenom", scale: .6 },
  brandish_spear: { name: "brandish", caster: "brandish2", size: 205 },
  pierce: { name: "pierce", hit: "mix_pierce_hit", self: true, scale: .6 },
  spear_boomerang: { name: "spearboomerang", projectile: "mix_spear_flight", self: true, scale: .65 },
  auto_counter: { name: "autocounter", scale: .8 },
  bowling_bash: { name: "bowling", hit: "mix_bowling_hit", self: true, scale: .55 },
  shield_charge: { name: "shield_charge", scale: .72 },
  holy_cross: { name: "holy_cross", scale: .62 },
  fire_pillar: { name: "firepillar", second: "mix_pillar_wait", hit: "firepillarbomb", size: 130 },
  storm_gust: { name: "stormgust", second: "mix_storm_spikes", hit: "mix_coldhit", size: 200,
    reduced: { name: "storm_min", second: null } },
  lord_of_vermilion: { name: "lord", quakes: [50, 100, 150, 200], size: 410,
    reduced: { name: "lord_min", quakes: null } },
  claymore_trap: { name: "claymore", waiting: "mix_claymore_wait", size: 215 },
  sandman: { name: "sandman", size: 165 },
  sanctuary: { name: "sanctuary", field: "mix_sanctuary_floor", size: 240 },
  safety_wall: { name: "safetywall", second: "mix_wall_light", scale: .63 },
  benedictio: { name: "benedictio", size: 300 },
  magnus_exorcismus: { name: "magnus", field: "mix_magnus_floor", hit: "holyhit", size: 245,
    reduced: { field: "mix_magnus_floor_min" } },
  impositio: { name: "impositio", self: true, scale: .85 },
  magnificat: { name: "magnificat", reduced: { name: "magnificat_min" }, self: true, scale: .75 },
  sonic_blow: { name: "sonicblow", second: "mix_sonic_wave", hit: "mix_sonic_hit", self: true, scale: .76 },
  venom_dust: { name: "venomdust", field: "mix_poison_mist", size: 85 },
  divest_weapon: { name: "strip_weapon", scale: .8 },
  steal_coin: { name: "steal_coin", second: "mix_coins", scale: .65 },
  axe_tornado: { name: "new_axetornado", bottom: "new_axetornado_bottom", self: true, size: 280,
    reduced: { name: "new_axetornado_min", bottom: "new_axetornado_bottom_min" } },
  axe_boomerang: { name: "new_axeboomerang_cast", bottom: "new_axeboomerang_cast_bottom",
    projectile: "new_axeboomerang", hit: "new_axeboomerang_hit", scale: .75,
    reduced: { projectile: "new_axeboomerang_min", hit: "new_axeboomerang_hit_min" } },
  weapon_perfection: { name: "weaponperfection", reduced: { name: "weaponperfection_min" }, self: true, scale: .72 },
  rush_quake: { name: "new_rush_quake", bottom: "new_rush_quake_bottom", hit: "new_rush_quake_hit", size: 270 },
  solar_burst: { name: "solar_burst", size: 280 },
  full_moon_kick: { name: "fullmoon_kick", second: "mix_moon_clouds", caster: "mix_moon_beams", size: 205 },
  new_moon_kick: { name: "newmoon_kick", scale: .7 },
  falling_star: { name: "falling_star", size: 135 },
  advanced_assumptio: { name: "asum", body: "light", self: true, scale: .57 },
  advanced_shatter: { name: "melt", self: true, size: 235 },
  advanced_freezing_trap: { name: "freezing", size: 115 },
  advanced_lex_aeterna: { name: "lexaeterna", reduced: { name: "lexaeterna_min" }, scale: .6 },
  advanced_gloria: { name: "gloria", reduced: { name: "gloria_min" }, self: true, scale: .62 },
  advanced_poison_react: { name: "poisonreact_1st", reaction: "poisonreact", self: true, scale: .8 },
  advanced_strip_armor: { name: "strip_armor", scale: .85 },
  advanced_hammer_fall: { name: "crashearth", quakes: [35], size: 235 },
  advanced_soul_burn: { name: "soulburn", body: "flicker", quakes: [30], scale: .72 },
  advanced_cart_boost: { name: "cart", self: true, scale: .7 },
};

// Only the drawing callbacks use these references. A moving projectile or
// orbit owns its view, while a cast, hit or field lives in the game's FX list.
const composites = {
  bash: {}, magnum: { size: 120 }, endure: { self: true },
  soul_strike: {}, napalm: { size: 90 },
  double_strafe: { projectile: "double_strafe_flight" },
  arrow_shower: { projectile: "arrow_shower_flight" },
  arrow_repel: { projectile: "arrow_repel_flight" },
  heal: {}, ruwach: { orbit: true },
  sand_attack: { size: 100 }, throw_stone: {}, hiding: {},
  shield_boomerang: { name: "mix_shield_flight", projectile: "shield_flight" }, auto_guard: { self: true },
  grand_cross: { size: 160 }, advanced_reflect_shield: { self: true },
  jupitel_thunder: { projectile: "thunder_flight" }, earth_spike: { hit: "earthhit", quakes: [0] },
  heavens_drive: { size: 110, hit: "earthhit", quakes: [0] }, frost_nova: { size: 120 },
  volcano: { size: 100, ground: true }, deluge: { size: 100, ground: true },
  hindsight: { self: true }, blitz_beat: { size: 65 }, detecting: {},
  advanced_falcon_assault: {}, arrow_vulcan: { projectile: "arrow_vulcan_flight" },
  dissonance: { size: 110 }, lullaby: { size: 110 }, lokis_veil: { size: 100 },
  drum_battlefield: { self: true }, siegfried: { self: true },
  call_spirits: { orbit: true }, finger_offensive: { projectile: "finger_flight" },
  combo_finish: { size: 88 }, asura_strike: { self: true, hit: "mix_asura_hit" },
  grimtooth: { size: 100 }, enchant_poison: { self: true }, cloaking: {},
  venom_knife: { name: "mix_knife_flight", projectile: "knife_flight" }, back_stab: {}, intimidate: {}, raid: { size: 100 },
  acid_terror: { projectile: "acid_flight" }, demonstration: { size: 100, projectile: "fire_flight" },
  potion_pitcher: { projectile: "potion_flight" }, chemical_protection: { self: true },
  tornado_kick: { size: 100 }, heel_drop: {}, roundhouse: { size: 100 },
  counter_kick: { size: 100, second: "counter", bottom: "counter_bottom" },
  sprint: { self: true, ground: true },
  esma: {}, estin: { size: 84 }, estun: {},
  kaizel: { self: true }, kaahi: { self: true }, kaupe: { self: true },
  advanced_spider_web: { size: 100, ground: true }, advanced_tarot: { body: "blue" },
};
for (const [id, options] of Object.entries(composites)) {
  const spec = { name: "mix_" + id.replace(/^advanced_/, ""), ...options };
  if (!spec.size) spec.scale = 1;
  if (spec.projectile) spec.projectile = "mix_" + spec.projectile;
  skillAnimations[id] = spec;
}

export function animationFor(id, quality, manifest) {
  const current = skillAnimations[id];
  const spec = manifest?.legacySkillAnimations?.[id] ?? current;
  if (quality !== "low" || !current?.reduced) return spec;
  const custom = manifest?.customSkillClips;
  if (!custom) return { ...spec, ...current.reduced };

  // A fork may supply just one of the two axe layers, or just the high
  // quality timeline. Prefer its matching low variant only when provided.
  const result = { ...spec };
  for (const [layer, low] of Object.entries(current.reduced)) {
    if (low && custom.includes(spec[layer]) && !custom.includes(low)) continue;
    result[layer] = low;
  }
  return result;
}

// The thrown spear keeps its size when its hit area grows, so a crowded cast
// does not hide the battlefield. The original art turns steadily to gold up to
// two and a half times the base area, inside a glow as wide as the hits.
const SPEAR_RADIUS = 22; // The skill's own hit radius at the base area.
export function areaGold(view, area, game) {
  const t = view.glow = Math.min(1, Math.max(0, (area - 1) / 1.5));
  const mix = end => Math.round(255 + (end - 255) * t);
  view.tint = 0xff0000 | mix(0xd8) << 8 | mix(0x4d);
  view.reach = SPEAR_RADIUS * area;
  // The camera looks down at an angle, which flattens distances on the ground.
  view.squash = game?.world3d?.groundSquashAt(game.player.x, game.player.y) ?? 1;
}

// A glow that parts the air around a spear flying right: brightest at the tip,
// with streaks inside and a curved front whose edge is AURA_EDGE of the height.
const AURA_EDGE = .86;
let auraCanvas;
function spearAura() {
  if (auraCanvas) return auraCanvas;
  const width = 256, height = 128;
  auraCanvas = document.createElement("canvas");
  auraCanvas.width = width;
  auraCanvas.height = height;
  const context = auraCanvas.getContext("2d"), image = context.createImageData(width, height);
  const bump = (value, size) => Math.exp(-((value / size) ** 2));
  const smooth = value => { const t = Math.min(1, Math.max(0, value)); return t * t * (3 - 2 * t); };
  for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) {
    const x = (column + .5) / width * 2 - 1, y = Math.abs((row + .5) / height * 2 - 1);
    const front = AURA_EDGE * Math.sqrt(Math.min(1, Math.max(0, .86 - x)));
    const tail = smooth((x + 1) / 1.1) ** 1.4;
    const inside = front ? Math.max(0, 1 - y / front) : 0;
    const streak = .55 + .45 * Math.sin(y * 34 + Math.sin(x * 5) * 1.3) * Math.sin(y * 13 + 1);
    const light = tail * (.8 * bump(y - front, y > front ? .05 : .15) * smooth((.98 - x) / .1)
      + .6 * inside * streak + .7 * bump(y, .2) * smooth((.9 - x) / .2))
      + .9 * bump(Math.hypot((x - .62) * 1.6, y), .24);
    const at = (row * width + column) * 4, bright = Math.min(1, light);
    image.data[at] = 255;
    image.data[at + 1] = 170 + 85 * bright;
    image.data[at + 2] = 60 + 180 * bright * bright;
    image.data[at + 3] = 255 * bright;
  }
  context.putImageData(image, 0, 0);
  return auraCanvas;
}

const folder = "assets/str/skills/";
export function createSkillAnimations(scene, Container, makeStr, quality, flyFalcon, Sprite) {
  const pending = new Map();
  // The scene is constructed before the startup manifest arrives.
  const resolve = id => animationFor(id, quality(), scene.manifest);
  const legacy = id => !!scene.manifest?.legacySkillAnimations?.[id];

  // Use the existing STR texture cache and player. The extra timelines are
  // fetched only for equipped skills, including a remote player's first cast.
  async function load(name, key) {
    if (!scene.strs.has(key)) {
      if (["invenom", "counter", "counter_bottom"].includes(name)) return; // Standard battle pack.
      const response = await fetchAsset(fetch, folder + name + ".json", {}, 15000);
      if (!response.ok) throw Error("STR HTTP " + response.status);
      const { fps, layers } = await response.json();
      scene.strs.set(key, {
        data: { fps, ready: false, layers: layers.map(({ keys, tex }) => ({ keys, frames: tex.length, tex: [] })) },
        urls: layers.map(layer => layer.tex.map(file => folder + file)),
        loading: null,
      });
    }
    scene.str(key);
    await scene.strs.get(key).loading;
  }

  function request(name) {
    const key = "str_" + name;
    if (scene.strs.get(key)?.data.ready || globalThis.__roHeadless) return;
    if (!pending.has(key)) {
      pending.set(key, load(name, key)
        .catch(error => console.warn("Cannot load skill animation", name, error))
        .finally(() => pending.delete(key)));
    }
    return pending.get(key);
  }

  function preload(id) {
    if (quality() === "off") return;
    const spec = resolve(id);
    if (!spec) return;
    return Promise.all([spec.name, spec.bottom, spec.second, spec.caster, spec.field,
      spec.projectile, spec.hit, spec.waiting, spec.reaction]
      .filter(Boolean).map(request));
  }

  // A first cast can beat its texture requests. Wait on the visual clock only.
  // Never schedule gameplay work or retain a view in a network callback.
  function clip(name, x, y, scale, duration = 0, loop = false, roll, onFrame, fitDuration = false) {
    const key = "str_" + name;
    const view = new Container();
    view.position.set(x, y);
    let player, waited = 0, elapsed = 0, speed = 1;
    request(name);
    const effect = {
      view, upright: true, animation: name,
      get firstSprite() { return player?.sprites[0]; },
      update(ms) {
        if (effect.stopped) return true;
        if (!player) {
          if (!scene.strs.get(key)?.data.ready) {
            waited += ms;
            return waited >= 1200 || !pending.has(key);
          }
          player = makeStr(key, 0, 0, scale, loop ? duration : 0);
          if (name === "mix_tarot" && player.sprites.at(-1)) {
            // Pick from the existing roll, keeping simultaneous cards independent.
            const faces = player.data.layers.at(-1);
            const face = faces.tex[Math.floor((roll ?? 0) * faces.tex.length)] ?? faces.tex[0];
            player.sprites.at(-1).texture = face;
            const layers = player.data.layers.slice();
            layers[layers.length-1] = { ...faces, tex: [face] };
            player.data = { ...player.data, layers };
          }
          view.addChild(player.view);
          // Only old custom clips were authored to fit the cast duration.
          if (fitDuration && duration && !loop) speed = player.end * 1000 / player.data.fps / duration;
        }
        // The visual clock never schedules damage pulses.
        elapsed += ms;
        if (onFrame) onFrame(elapsed * player.data.fps / 1000);
        return player.update(ms * speed);
      },
    };
    effect.update(0);
    return effect;
  }

  // Body flags EF375 / 380 / 500. Mirror the current pose into the FX layer.
  // Never overwrite an actor's damage tint, visibility, transform or animation.
  function bodyLight(effect, actor, kind) {
    if (!Sprite || !actor?.sprite) return;
    const pose = new Container();
    pose.blendMode = "add";
    const copies = new Map();
    const update = effect.update;
    let age = 0;
    effect.update = ms => {
      const done = update(ms);
      if (!effect.view.children.length) return done;
      if (!pose.parent) effect.view.addChild(pose);
      const frame = Math.floor((age += ms)*.06);
      const flicker = kind === "flicker";
      const active = flicker ? frame >= 30 && frame <= 60 : kind === "blue" ? frame <= 30 : !done;
      const root = actor.sprite;
      pose.visible = active && root && !root.destroyed && !actor.dead && root.visible;
      if (pose.visible) {
        const color = flicker ? (Math.imul(frame+1, 0x9e3779b1) >>> 8)
          : kind === "blue" && frame % 2 === 0 ? 0x0000ff : 0xffffff;
        const body = root.texture ? [root] : root.children;
        for (const copy of copies.values()) copy.visible = false;
        for (const part of body ?? []) {
          if (!part.visible || !part.texture || part.destroyed) continue;
          if (!copies.has(part)) {
            const copy = new Sprite(part.texture);
            copies.set(part, copy);
            pose.addChild(copy);
          }
          const copy = copies.get(part);
          copy.visible = true;
          copy.texture = part.texture;
          copy.anchor.copyFrom(part.anchor);
          copy.position.copyFrom(part.position);
          copy.pivot.copyFrom(part.pivot);
          copy.scale.copyFrom(part.scale);
          copy.rotation = part.rotation;
          copy.alpha = part.alpha * (kind === "light" ? .4 : .75);
          copy.tint = color;
        }
        if (!root.texture) {
          pose.position.copyFrom(root.position);
          pose.scale.copyFrom(root.scale);
          pose.rotation = root.rotation;
        }
      }
      return done && !active;
    };
  }

  function play(game, id, x, y, radius, duration = 0, loop = false, roll, target) {
    const spec = resolve(id);
    if (!spec || !game.fxRoom?.()) return;
    if (id === "heavens_drive" && duration && legacy(id)) return; // Old art plays per tick.
    const scale = spec.scale ?? radius / spec.size;
    // Consume each screen cue once, even when a long render step skips its frame.
    let next = 0;
    const cue = spec.quakes && (frame => {
      while (next < spec.quakes.length && frame >= spec.quakes[next]) {
        game.shake?.(.65, 3);
        next++;
      }
    });
    function add(name, actor, ground, repeat = false, onFrame) {
      const effect = clip(name, actor?.x ?? x, actor?.y ?? y, scale, duration, repeat, roll, onFrame, legacy(id));
      if (actor) effect.anchor = actor;
      if (spec.body && name === spec.name) bodyLight(effect, actor, spec.body);
      effect.upright = !ground;
      game.addFx(effect);
    }
    const actor = spec.self ? game.player : target;
    if (spec.bottom) add(spec.bottom, actor, true);
    if (spec.field && duration) add(spec.field, null, false, true);
    if (spec.caster) add(spec.caster, game.player, false);
    if (spec.second) add(spec.second, actor, false);
    add(spec.name, actor, spec.ground, loop && !spec.field, cue);
  }

  function impact(id, x, y) {
    const spec = resolve(id);
    // The old single-stage effects already include the impact.
    if (legacy(id) && !spec.hit && skillAnimations[id].hit) return;
    return clip(spec.hit ?? spec.name, x, y, spec.scale ?? .6);
  }

  function follow(game, id, actor, radius) {
    play(game, id, actor.x, actor.y, radius, 0, false, undefined, legacy(id) ? undefined : actor);
  }

  function waitingTrap(game, x, y, duration) {
    if (legacy("claymore_trap") || !game.fxRoom?.()) return;
    const trap = clip(skillAnimations.claymore_trap.waiting, x, y, 1, duration, true);
    game.addFx(trap);
    return trap;
  }

  function cone(game, id, x, y, angle, reach, half) {
    if (!game.fxRoom?.()) return;
    const spec = skillAnimations[id];
    const effect = clip(spec.name, x, y, reach / spec.size);
    effect.upright = false;
    // Rotate inside the terrain projection, so the cone still points along
    // the attack after the camera squashes its ground plane.
    const update = effect.update;
    effect.update = ms => {
      const done = update(ms);
      const art = effect.view.children[0];
      if (art) {
        art.rotation = angle;
        if (id === "sand_attack") art.scale.y = Math.tan(half) / .64;
      }
      return done;
    };
    game.addFx(effect);
  }

  // EF249 leaves three fading positions every three ticks. EF80 launches
  // four spear images at four-tick intervals. Sample only the projected
  // projectile view. None of these images becomes a game projectile.
  let auras = 0;
  function auraAround(view) {
    if (auras >= ({ high: 40, mid: 20 }[quality()] ?? 0)) return;
    const layers = [0, 1].map(index => {
      const layer = Sprite.from(spearAura());
      layer.anchor.set(.5);
      layer.blendMode = "add";
      view.addChildAt(layer, index); // Behind the spear.
      return layer;
    });
    auras++;
    view.once("destroyed", () => auras--);
    return frame => {
      const across = view.reach * Math.hypot(Math.sin(view.rotation), Math.cos(view.rotation) * view.squash);
      const height = across * 2 / AURA_EDGE, length = 150 + across;
      // Many spears share the brightness of a few, so monsters stay visible.
      const light = (.75 + .25 * view.glow) / Math.sqrt(Math.max(1, auras / 2));
      layers[0].setSize(length, height);
      layers[0].alpha = light * (.88 + .12 * Math.sin(frame * .5));
      // A second front keeps opening from the shaft out to the edge.
      const wave = frame / 20 % 1;
      layers[1].setSize(length * (.75 + .25 * wave), height * (.25 + .75 * wave));
      layers[1].alpha = light * .7 * (1 - wave);
      for (const layer of layers) layer.x = 62 - layer.width * .43; // Keep the front at the tip.
    };
  }

  function flightTrail(view, effect, shield) {
    const interval = shield ? 3 : 4;
    const trail = [], history = [];
    let frame = 0, next = 0, previous, shine, aura;
    view.onRender = () => {
      const sprite = effect.firstSprite;
      if (!sprite || !sprite.visible || !view.scale.x || !view.scale.y) return;
      // The spear bitmap points down, but its ACT key already turns it 180°.
      const rotation = shield ? -frame*Math.PI/12 : view.rotation+Math.PI/2;
      effect.view.rotation = rotation-view.rotation;
      const current = { x: view.x, y: view.y, frame, rotation };
      if (!previous) {
        previous = current;
        history.unshift(current);
        next = Math.max(interval, Math.ceil(frame/interval)*interval);
        for (let i=0; i<3; i++) {
          const copy = new Sprite(sprite.texture);
          copy.anchor.set(.5);
          copy.visible = false;
          copy.alpha = shield ? (105-i*25)/255 : 1;
          view.addChild(copy);
          trail.push(copy);
        }
        if (view.glow) { // Lights up the dark shaft, see areaGold.
          shine = new Sprite(sprite.texture);
          shine.anchor.set(.5);
          shine.blendMode = "add";
          shine.alpha = view.glow;
          view.addChild(shine);
          aura = auraAround(view);
        }
      }
      // Interpolate skipped samples if rendering is slower than the STR.
      while (next <= frame) {
        const t = (next-previous.frame)/(frame-previous.frame || 1);
        history.unshift({
          x: previous.x + (view.x-previous.x)*t,
          y: previous.y + (view.y-previous.y)*t,
          rotation: shield ? -next*Math.PI/12 : rotation
        });
        if (history.length > 4) history.pop();
        next += interval;
      }
      previous = current;
      if (shine) {
        shine.rotation = effect.view.rotation+sprite.rotation;
        shine.scale.copyFrom(sprite.scale);
        aura?.(frame);
      }
      const c = Math.cos(view.rotation), s = Math.sin(view.rotation);
      for (let i=0; i<trail.length; i++) {
        const sample = history[i+1], copy = trail[i];
        copy.visible = !!sample && (shield || frame <= 15+(i+1)*interval);
        if (!copy.visible) continue;
        const x = sample.x-view.x, y = sample.y-view.y;
        copy.position.set((x*c+y*s)/view.scale.x, (y*c-x*s)/view.scale.y);
        copy.rotation = sample.rotation-view.rotation+sprite.rotation;
        copy.scale.copyFrom(sprite.scale);
      }
    };
    return ms => { frame += ms*.06; };
  }

  function movingView(id, arrow, fallback) {
    const spec = resolve(id);
    const effect = clip(spec.projectile ?? spec.name, 0, 0, 1, Infinity, true);
    const view = new Container();
    view.addChild(effect.view);
    const trail = Sprite && !legacy(id) && (id === "shield_boomerang" || id === "spear_boomerang")
      ? flightTrail(view, effect, id === "shield_boomerang") : null;
    if (arrow) {
      arrow.rotation = Math.PI; // The client's a2 frame faces left.
      view.addChild(arrow);
    }
    let placeholder;
    if (fallback && !effect.view.children.length) {
      placeholder = fallback();
      view.addChild(placeholder);
    }
    view.update = ms => {
      effect.update(ms);
      trail?.(ms);
      if (placeholder && effect.view.children.length) {
        placeholder.destroy();
        placeholder = null;
      }
    };
    view.animation = effect.animation;
    return view;
  }

  function pitch(game, target) {
    follow(game, "potion_pitcher", target);
    if (!game.fxRoom?.()) return;
    const { x, y } = game.player;
    const anchor = { x, y };
    const view = movingView("potion_pitcher");
    let elapsed = 0;
    const bottle = {
      view, anchor, upright: true, animation: view.animation, lift: 30,
      update(ms) {
        elapsed += ms;
        const t = Math.min(1, elapsed / 380);
        anchor.x = x + (target.x-x)*t;
        anchor.y = y + (target.y-y)*t;
        bottle.lift = 30 + 72*Math.sin(Math.PI*t);
        view.rotation = 2*Math.PI*t;
        view.update(ms);
        return t >= 1;
      },
    };
    game.addFx(bottle);
  }

  // Double Strafe and Arrow Shower do their own hit scheduling. These arrows
  // only interpolate between projected endpoints, never creating colliders.
  function arrow(game, id, from, to, side, duration, sprite) {
    if (!game.fxRoom?.()) return;
    // A custom look may bring its own arrow. The path and timing stay the same.
    const own = game.player?.dead ? null : game.player?.sprite?.sheets?.custom?.battle?.arrowView?.(game, { from, duration, many: id === "arrow_shower" });
    if (own) sprite?.destroy();
    const view = own ?? movingView(id, sprite);
    const anchor = { x: from.x, y: from.y };
    let elapsed = 0;
    const effect = {
      view, anchor, animation: view.animation, upright: true, lift: 34,
      update(ms) {
        elapsed += ms;
        const t = Math.min(1, elapsed / duration);
        const curve = side * Math.sin(Math.PI*t);
        anchor.x = from.x + (to.x-from.x)*t;
        anchor.y = from.y + (to.y-from.y)*t;
        effect.lift = 34 - 5*t + curve;
        const a = game.screenPos(from.x, from.y, 34);
        const b = game.screenPos(to.x, to.y, 29);
        view.rotation = Math.atan2(b.y-a.y, b.x-a.x);
        view.update(ms);
        return t >= 1;
      },
    };
    game.addFx(effect);
  }

  function volley(game, x, y, angle, reach, half, makeArrow) {
    if (quality() === "off") return;
    const count = quality() === "low" ? 5 : 9;
    for (let i=0; i<count; i++) {
      const direction = angle + half*(2*i/(count-1)-1);
      arrow(game, "arrow_shower", {x,y}, {
        x: x + reach*Math.cos(direction), y: y + reach*Math.sin(direction),
      }, 18, 210, makeArrow(.8));
    }
  }

  function axeView(fallback) {
    const name = resolve("axe_boomerang").projectile;
    // FP moves and spins this view. Centre the STR's elevated artwork on
    // the existing projectile, leaving its position and collider untouched.
    const root = new Container();
    const axe = clip(name, 0, 80, 1, Infinity, true);
    let pendingIcon = axe.view.children.length ? null : fallback();
    if (pendingIcon) root.addChild(pendingIcon);
    root.addChild(axe.view);
    root.update = ms => {
      axe.update(ms);
      if (pendingIcon && axe.view.children.length) {
        pendingIcon.destroy();
        pendingIcon = null;
      }
    };
    return root;
  }

  function advanced(game, id, at, radius, duration, roll, event) {
    if (!skillAnimations[id]) return false;
    if (event === "reaction") {
      const spec = resolve(id);
      if (spec.reaction && game.fxRoom?.()) {
        const effect = clip(spec.reaction, at.x, at.y, spec.scale);
        effect.anchor = at;
        game.addFx(effect);
      }
      return true;
    }
    if (event === "recipient") {
      play(game, id, at.x, at.y, radius, 0, false, roll, at);
      return true;
    }
    if (id === "advanced_spider_web" && !legacy(id)) {
      play(game, id, at.x, at.y, radius, 2000, true);
      return true;
    }
    if (id === "advanced_falcon_assault") flyFalcon(game, at, { out: 120, stay: 490, dives: 5 });
    play(game, id, at.x, at.y, radius, duration, false, roll);
    return true;
  }

  advanced.legacy = legacy;
  return { legacy, request, clip, preload, play, impact, follow, waitingTrap, cone, movingView, areaGold, pitch, arrow, volley, axeView, advanced };
}
