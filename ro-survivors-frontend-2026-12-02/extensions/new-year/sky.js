// New Year's Eve: the stage's sky follows the battle clock instead of the fields' own day.
// It starts at dusk, midnight strikes with the MVP at 14:00, and the first sunrise of the year
// comes two minutes later. Everything reads game.time, so a resumed battle keeps its hour.
export const MIDNIGHT = 840;
export const SUNRISE = 960;

// [battle seconds, sky phase]; phase .26 is sunrise, .76 dusk and whole numbers midnight.
const PHASES = [[0, .76], [120, .9], [MIDNIGHT, 1], [900, 1.2], [SUNRISE, 1.27], [1020, 1.36], [1500, 1.5]];
// [battle seconds, minutes from midnight]: the clock shown with the weather.
const CLOCK = [[0, -360], [120, -180], [MIDNIGHT, 0], [SUNRISE, 410], [1500, 720]];

function follow(points, time) {
  for (let i = 1; i < points.length; i++) {
    const [t0, v0] = points[i - 1], [t1, v1] = points[i];
    if (time <= t1) return v0 + (v1 - v0) * (Math.max(t0, time) - t0) / (t1 - t0);
  }
  return points.at(-1)[1];
}
export const newYearPhase = time => follow(PHASES, time) % 1;
export function newYearClock(time) {
  const minutes = (Math.floor(follow(CLOCK, time) + 1e-6) + 1440) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

const still = { rain: 0, lightning: 0 };
export const NEW_YEAR_WEATHER = Object.freeze({
  clear: Object.freeze({ name: "Despejado", weight: 60, fog: .3, dark: 0, wind: .1, ...still }),
  cloudy: Object.freeze({ name: "Nublado", weight: 22, fog: .36, dark: .12, wind: .4, ...still }),
  fog: Object.freeze({ name: "Niebla", weight: 8, fog: .6, dark: .06, wind: .1, ...still }),
});

// ── Fireworks ──────────────────────────────────────────────────────────────
// Screen-space bursts over the upper part of the view, only decoration: warnings on the
// ground stay readable below them.
const COLOURS = [0xffd45e, 0xff6b6b, 0x7fd4ff, 0xb58cff, 0x8dffa8, 0xff9ad5];
const BURST_SECS = 1.7;
// Seconds between rockets: a dense opening at midnight, then a few until the first light.
export function fireworkGap(time) {
  if (time < MIDNIGHT || time > SUNRISE - 20) return Infinity;
  return time < MIDNIGHT + 25 ? .26 : time < MIDNIGHT + 60 ? 1.1 : 3;
}

export class Fireworks {
  constructor(play, random = Math.random) {
    this.play = play; this.random = random;
    this.bursts = []; this.wait = 0; this.quiet = 0;
  }
  launch(width, height) {
    const { random } = this, count = 30 + Math.floor(random() * 14), speed = 110 + random() * 80;
    // Two shells: a wide ring and a slower core in a second colour.
    const shell = (n, pace) => Array.from({ length: n }, (_, i) => {
      const angle = i / n * Math.PI * 2 + random() * .15, v = pace * (.8 + random() * .3);
      return [Math.cos(angle) * v, Math.sin(angle) * v];
    });
    const pick = () => COLOURS[Math.floor(random() * COLOURS.length)];
    this.bursts.push({
      x: width * (.06 + random() * .88), y: height * (.08 + random() * .32), age: 0,
      shells: [[pick(), shell(count, speed)], [pick(), shell(count >> 1, speed * .5)]],
    });
    if (this.quiet <= 0) { this.quiet = .5; this.play?.("ef_firehit", .16, 2); }
  }
  // g: the graphics object to redraw. Returns how many bursts are alight.
  draw(g, dt, width, height, time) {
    g.clear();
    this.quiet -= dt;
    const gap = fireworkGap(time);
    if (gap === Infinity) this.wait = 0;
    else if ((this.wait -= dt) <= 0) {
      this.wait = gap * (.6 + this.random() * .8);
      if (this.bursts.length < 8) this.launch(width, height);
    }
    this.bursts = this.bursts.filter(burst => (burst.age += dt) < BURST_SECS);
    // Sparks shoot out, slow down and fall, each with a short tail.
    const reach = age => (1 - Math.exp(-age * 2.6)) * .85;
    for (const { x, y, age, shells } of this.bursts) {
      const now = reach(age), then = reach(Math.max(0, age - .14)), fall = 30 * age * age, fade = 1 - age / BURST_SECS;
      for (const [colour, sparks] of shells) {
        for (const [vx, vy] of sparks) g.moveTo(x + vx * then, y + vy * then + fall * .8).lineTo(x + vx * now, y + vy * now + fall);
        g.stroke({ width: 2.4, color: colour, alpha: .55 * fade });
        for (const [vx, vy] of sparks) g.circle(x + vx * now, y + vy * now + fall, 1.4 + 2 * fade);
        g.fill({ color: colour, alpha: .95 * fade });
      }
      if (age < .25) g.circle(x, y, 14 + age * 90).fill({ color: 0xffffff, alpha: .4 * (1 - age / .25) });
    }
    return this.bursts.length;
  }
}

// Sets the stage's sky up on the engine's field atmosphere. kit: { graphics, play, weatherFx }.
export function applyNewYearSky(atmosphere, kit) {
  const fireworks = new Fireworks(kit.play);
  const canvas = kit.graphics?.();
  if (canvas) atmosphere.view.addChild(canvas);
  let time = 0;
  atmosphere.table = NEW_YEAR_WEATHER;
  atmosphere.weather = "clear";
  atmosphere.cur = { ...NEW_YEAR_WEATHER.clear };
  // The samurai arrives under a spectral green sky. env: [scale, add] for r, g and b.
  atmosphere.omenTint = { env: [.42, .02, .6, .1, .55, .1], fog: [.06, .2, .18] };
  atmosphere.battleClock = now => { time = now; };
  atmosphere.phase = () => newYearPhase(time);
  const label = atmosphere.label;
  atmosphere.label = function () { return `${newYearClock(time)} · ${label.call(this)}`; };
  atmosphere.drawSky = (dt, width, height) => {
    if (!canvas) return;
    if (kit.weatherFx()) fireworks.draw(canvas, dt, width, height, time);
    else canvas.clear();
  };
}

// ── Countdown ──────────────────────────────────────────────────────────────
// Temple bells every ten seconds of the last minute, the count of ten, and the year's blessing.
export const BLESSING = Object.freeze({ heal: .3, speed: .12, secs: 60 });
export const NEW_YEAR_CUES = Object.freeze([
  { at: MIDNIGHT - 60, run: ({ game, announce, text }) => {
    announce(text("Falta un minuto para el Año Nuevo"));
    // The sky clears for the fireworks.
    if (game.atmosphere) Object.assign(game.atmosphere, { weather: "clear", weatherLeft: 180 });
  } },
  ...[60, 50, 40, 30, 20].map(left => ({ at: MIDNIGHT - left, run: ({ play }) => play("bell_ding", .35, 1) })),
  ...Array.from({ length: 10 }, (_, i) => 10 - i).map(left => ({ at: MIDNIGHT - left, run: ({ announce, text, play }) => {
    play("bell_ding", .4, 1);
    announce(text("¡{n}!", { n: left }));
  } })),
  { at: MIDNIGHT, run: ({ game, announce, text, play }) => {
    announce(text("¡Feliz Año Nuevo! Recuperas HP y te mueves más rápido"));
    play("ef_blessing", .6, 1);
    if (game.player.dead) return;
    game.healPlayer(game.stats.maxHp * BLESSING.heal);
    game.addBuff("speed", BLESSING.speed, BLESSING.secs);
  } },
  { at: SUNRISE, run: ({ announce, text }) => announce(text("El primer amanecer del año")) },
].map(cue => Object.freeze(cue)));
