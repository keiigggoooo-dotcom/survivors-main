import { sampleMotion } from "./standalone-town-protocol.js";

// Send intent changes immediately. Only joystick noise is coalesced; periodic
// poses repair drift without waiting four seconds for another direction change.
export function createMotionGate(speed) {
  let previous = null, lastKey = "", lastSentAt = -Infinity;
  return {
    reset() { previous = null; lastKey = ""; lastSentAt = -Infinity; },
    shouldSend(motion, now = performance.now()) {
      const target = motion.type === "path" ? motion.points.at(-1) : null;
      const key = target ? `path:${target.x},${target.y}`
        : motion.type === "velocity" ? `velocity:${Math.round(motion.vx / speed * 16)},${Math.round(motion.vy / speed * 16)}`
          : `stop:${Math.round(motion.x)},${Math.round(motion.y)},${motion.f}`;
      const interval = motion.type === "velocity" ? 500 : motion.type === "path" ? 1000 : Infinity;
      if (key === lastKey && now - lastSentAt < interval) return false;
      if (previous?.type === "velocity" && motion.type === "velocity" && key !== lastKey) {
        const before = Math.hypot(previous.vx, previous.vy), after = Math.hypot(motion.vx, motion.vy);
        const turn = before * after > 0 ? (previous.vx * motion.vx + previous.vy * motion.vy) / (before * after) : -1;
        if (turn >= 0.98 && Math.abs(before - after) <= speed * 0.2 && now - lastSentAt < 80) return false;
      }
      previous = { ...motion }; lastKey = key; lastSentAt = now;
      return true;
    },
  };
}

// Sender clocks have arbitrary offsets. Use relative timestamps and the earliest
// observed arrival, so a slow initial Presence message cannot postpone newer
// poses. Render the newest received intent without an added playback buffer.
export function createRemoteMotion(initial, area, receivedAt = performance.now()) {
  let originAt = initial.at, originNow = receivedAt;
  let active = { motion: initial, start: receivedAt };
  let newestSeq = initial.seq;
  let x = initial.x, y = initial.y;
  return {
    receive(motion, now = performance.now()) {
      if (motion.seq <= newestSeq) return false;
      newestSeq = motion.seq;
      let start = originNow + motion.at - originAt;
      // An actual clock adjustment or a long interruption starts a new time
      // mapping, while retaining the rendered position for smooth recovery.
      if (Math.abs(start - now) > 2000) {
        originAt = motion.at; originNow = now; start = now;
      } else if (start > now) {
        // Arrival is an upper bound on this pose's start, not a future play date.
        originNow -= start - now;
        start = now;
      }
      active = { motion, start };
      return true;
    },
    step(now = performance.now(), elapsed = 1 / 60) {
      const dt = Math.max(0, Math.min(0.05, elapsed));
      const target = sampleMotion(active.motion, (now - active.start) / 1000, area);
      let dx = target.x - x, dy = target.y - y;
      const distance = Math.hypot(dx, dy), limit = area.speed * dt * 1.5;
      if (distance > limit) { dx *= limit / distance; dy *= limit / distance; }
      const oldX = x, oldY = y;
      // Resolve short steps so a correction cannot tunnel across collision cells.
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (area.cellSize * 0.25)));
      for (let index = 0; index < steps; index++) ({ x, y } = area.resolve(x, y, x + dx / steps, y + dy / steps));
      return { x, y, dx: x - oldX, dy: y - oldY, facing: active.motion.f };
    },
  };
}
