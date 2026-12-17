// Adapter between the existing deterministic tower engine and local storage.
// Checkpoints restart the current floor; they never award tower points.
export function encodeTowerMoves(moves, ticks) {
  if (!Array.isArray(moves) || !Number.isSafeInteger(ticks) || ticks < 0
      || ticks > 2_000_000 || moves.length < ticks * 2) throw new Error("Invalid tower movement log");
  const runs = [];
  for (let i = 0; i < ticks * 2; i += 2) {
    const x = moves[i], y = moves[i + 1], last = runs.length - 3;
    if (![x, y].every(n => Number.isInteger(n) && Math.abs(n) <= 1024)) throw new Error("Invalid tower movement");
    if (last >= 0 && runs[last] === x && runs[last + 1] === y) runs[last + 2]++;
    else runs.push(x, y, 1);
  }
  return runs;
}

export function towerPicksAt(picks, ticks) {
  if (!Array.isArray(picks) || picks.length % 2) throw new Error("Invalid tower choices");
  const result = [];
  let previous = -1;
  for (let i = 0; i < picks.length; i += 2) {
    const tick = picks[i], choice = picks[i + 1];
    if (!Number.isSafeInteger(tick) || tick < previous || !Number.isSafeInteger(choice) || choice < 0) {
      throw new Error("Invalid tower choice");
    }
    previous = tick;
    if (tick <= ticks) result.push(tick, choice);
  }
  return result;
}

export function createStandaloneTowerRuntime({
  store, characterId, started, resumed = false,
  canSave = () => true, onError = () => {},
  schedule = (fn) => setInterval(fn, 10_000), cancel = clearInterval,
}) {
  let game = null, timer = null, closed = false, restoring = resumed;
  const stop = () => { if (timer !== null) cancel(timer); timer = null; };
  const persistable = () => !closed && !restoring && game?.endless && game.replayMoves === null && canSave(game);
  const safely = (operation, work, fallback = false) => {
    try { return work(); } catch (error) { onError(error, operation); return fallback; }
  };
  const runtime = {
    local: true,
    online: false,
    gone: false,
    onGone: null,
    get game() { return game; },
    attach(next) {
      stop(); game = next;
      if (!game.endless.floors) {
        timer = schedule(() => runtime.checkpoint());
        runtime.checkpoint();
      }
    },
    restored() { restoring = false; return runtime.checkpoint(); },
    checkpoint(cut = game?.endless?.resumeTick()) {
      if (!persistable() || game.endless.floors || game.player.dead || game.endless.state === "done") return false;
      return safely("checkpoint", () => {
        const tower = game.endless;
        const score = tower.state === "fight" ? tower.score - tower.waveScore : tower.score;
        return store.saveCheckpoint(characterId, started.run, {
          ticks: cut, runs: encodeTowerMoves(game.moves, cut),
          picks: towerPicksAt(tower.picks, cut), score,
        });
      });
    },
    clearFloor(floor, points) {
      if (!persistable()) return false;
      return safely("clearFloor", () => {
        const tower = game.endless;
        return store.clearFloor(characterId, started.run, floor, points, {
          score: tower.score,
          ...(tower.floors ? {
            deity: game.runItems.slots.get("deity")?.item ?? null,
            cards: structuredClone(tower.build),
          } : {}),
        });
      });
    },
    finishNow(claim) {
      stop(); closed = true;
      return safely("finish", () => store.finish(
        characterId, started.run, claim?.score ?? game?.endless?.score ?? 0,
      ), null);
    },
    finish(claim) { return Promise.resolve(runtime.finishNow(claim)); },
    suspendNow(claim, cut) {
      if (closed || !game?.endless) return false;
      if (resumed || game.endless.floors || game.player.dead || game.endless.state === "done") {
        return Boolean(runtime.finishNow(claim));
      }
      if (!runtime.checkpoint(cut)) return false;
      const saved = safely("suspend", () => store.suspend(characterId, started.run));
      if (saved) { closed = true; stop(); }
      return saved;
    },
    suspend(claim, cut) { return Promise.resolve(runtime.suspendNow(claim, cut)); },
    close() { closed = true; stop(); },
  };
  return runtime;
}
