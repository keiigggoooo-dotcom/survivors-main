// Skills go to the locked target first: a player here, the Emperium in the guild war.
// The engine picks every target through these few functions, so changing them on this
// one battle covers all skills, including ones added later. Out of reach, a skill takes
// its normal target instead, unless only(weapon) says to take the locked one or none.
// The advanced skills search on their own and ask lockedTarget and lockedOnly.
export function aimAtLocked(g, lockedTarget, only = () => false) {
  const near = (target, x, y, range) => (target.x - x) ** 2 + (target.y - y) ** 2 < range * range;
  const usable = () => { const target = lockedTarget(); return target && !target.dead && !target.removed ? target : null; };
  g.lockedTarget = usable;
  // Basic attacks have no aimer and always find a target.
  g.lockedOnly = () => !!g.aimer && !!usable() && only(g.aimer);
  const inReach = range => { const target = usable(); return target && near(target, g.player.x, g.player.y, range) ? target : null; };
  const inView = () => { const target = usable(); return target && g.inView(target.x, target.y) ? target : null; };
  const first = (target, list, count) => target ? [target, ...list.filter(other => other !== target)].slice(0, count) : g.lockedOnly() ? [] : list;
  const change = (name, make) => { const native = g[name].bind(g); g[name] = make(native); };

  for (const name of ["nearestEnemies", "priorityEnemies"]) {
    change(name, native => (count, range) => first(inReach(range), native(count, range), count));
  }
  // These also take targets that are farther away but on screen.
  for (const name of ["priorityEnemiesOrVisible", "randomEnemiesOrVisible"]) {
    change(name, native => (count, range) => first(inReach(range) ?? inView(), native(count, range), count));
  }
  for (const name of ["randomVisibleEnemies", "clusterTargets", "strongestVisibleEnemies"]) {
    change(name, native => (count, ...rest) => first(inView(), native(count, ...rest), count));
  }
  // Area skills land on the locked player, not on the largest crowd.
  change("clusterSpot", native => (...args) => {
    const target = inView();
    return target ? { x: target.x, y: target.y, e: target } : g.lockedOnly() ? null : native(...args);
  });
  // The next target of a projectile or a chain.
  change("nearestEnemyTo", native => (x, y, range, except, ...rest) => {
    const target = usable();
    return target && target !== except && near(target, x, y, range) ? target : native(x, y, range, except, ...rest);
  });
}

// Skills that were already being cast turn to the new target as well, if they reach it.
export function aimAgain(g) {
  const { aimer } = g;
  for (const weapon of g.weapons) if (weapon.isCasting()) { g.aimer = weapon; const aim = weapon.aim(g); if (aim) weapon.casting.st.aim = aim; }
  g.aimer = aimer;
}

// The nearest player on screen first, then the next one with every press.
export function nextTarget(people, current, from) {
  const far = ({ avatar }) => Math.hypot(avatar.x - from.x, avatar.y - from.y);
  const near = people.filter(({ at }) => at.x > 0 && at.y > 0 && at.x < innerWidth && at.y < innerHeight).map(({ person }) => person).sort((a, b) => far(a) - far(b));
  return near[(near.indexOf(current) + 1) % near.length] ?? null;
}

// Tab switches the target, except while typing or in a window that needs the key.
export function onTab(ready, cycle, signal) {
  const busy = () => ["pause", "npc-dialog", "picker"].some(id => document.getElementById(id)?.classList.contains("hidden") === false);
  window.addEventListener("keydown", event => {
    if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey || busy() || !ready() || event.target?.matches?.("input, textarea")) return;
    event.preventDefault(); cycle();
  }, { signal });
}

// One reusable ground decal. The world camera projects it with the same frame,
// zoom, perspective and depth as the avatar, including during camera shake.
let marker;
function markerCanvas() {
  if (marker) return marker;
  marker = document.createElement("canvas");
  marker.width = marker.height = 256;
  const ctx = marker.getContext("2d");
  ctx.translate(128, 128);
  const fade = ctx.createRadialGradient(0, 0, 64, 0, 0, 117);
  fade.addColorStop(0, "#ff392000");
  fade.addColorStop(.65, "#ff271d70");
  fade.addColorStop(1, "#ff392000");
  ctx.fillStyle = fade;
  ctx.fillRect(-128, -128, 256, 256);
  ctx.lineJoin = "round";
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.arc(0, 0, 98, .17, Math.PI / 2 - .17);
    for (const [color, width] of [["#5d1019", 12], ["#ff3328", 8], ["#ffceaa", 3]]) {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
    }
    // Four inward points remain legible against both carpet and pale stone.
    ctx.beginPath();
    ctx.moveTo(74, 0); ctx.lineTo(115, -16); ctx.lineTo(108, 0); ctx.lineTo(115, 16); ctx.closePath();
    ctx.strokeStyle = "#5d1019"; ctx.lineWidth = 9; ctx.stroke();
    ctx.fillStyle = "#ff3228"; ctx.fill();
    ctx.strokeStyle = "#fff2dc"; ctx.lineWidth = 3; ctx.stroke();
  }
  return marker;
}

export function createReticle(native) {
  let ring;
  return {
    // view: the locked character's sprite, or anything with a place on the ground.
    follow(view, size) {
      if (!view?.visible) { if (ring) ring.visible = false; return; }
      ring ??= native.groundMarker(markerCanvas());
      ring.visible = true;
      ring.x = view.x; ring.y = view.y;
      ring.size = size;
    },
    destroy() { ring?.dispose(); },
  };
}

// Tapping a player: feet at (x, y) on screen, the body stands above them.
export function playerAt(people, x, y, touch = false) {
  const side = touch ? 48 : 34, up = touch ? 128 : 112, down = touch ? 34 : 20;
  let best = null, distance = Infinity;
  for (const { person, at } of people) {
    const dx = Math.abs(x - at.x), dy = y - at.y;
    if (dx > side || dy < -up || dy > down) continue;
    const far = Math.hypot(dx, dy + 45);
    if (far < distance) { distance = far; best = person; }
  }
  return best;
}
