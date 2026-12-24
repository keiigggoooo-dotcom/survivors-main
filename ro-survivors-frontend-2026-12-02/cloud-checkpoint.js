export function sameProgress(left, right) {
  return left.size === right.size && [...left].every(([key, value]) => right.get(key) === value);
}

// Use the transmitted bytes after bag and warehouse deltas.
// Space large snapshots apart from dispatch, so a stream of drops cannot
// keep moving the deadline or start a burst after a long idle period.
function checkpointInterval(bytes) {
  if (bytes >= 1024 * 1024) return 30000;
  if (bytes >= 512 * 1024) return 15000;
  if (bytes >= 256 * 1024) return 10000;
  if (bytes >= 128 * 1024) return 5000;
  return 0;
}

// Small saves can burst, then sustain 30 writes/minute under the 48/minute limit.
export function createCheckpointBudget() {
  const interval = 2000;
  const capacity = 8 * interval;
  let credit = capacity, updated = 0, nextWrite = 0, lastSent = -Infinity;
  function refill(now) {
    credit = Math.min(capacity, credit + Math.max(0, now - updated));
    updated = now;
  }
  return {
    delay(now) {
      refill(now);
      return Math.max(0, interval - credit, nextWrite - now);
    },
    runDelay(now) {
      return Math.max(0, lastSent + 10000 - now);
    },
    sent(now, bytes = 0) {
      lastSent = now;
      refill(now);
      credit = Math.max(0, credit - interval);
      nextWrite = now + checkpointInterval(bytes);
    },
  };
}
