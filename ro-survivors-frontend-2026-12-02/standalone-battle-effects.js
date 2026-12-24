// "off" is a manual choice, never an automatic performance downgrade.
const LEVELS = ["low", "mid", "high"];
const DROP_SECONDS = 3;
const RECOVER_SECONDS = 6;

// Renderers read settings.fxQuality. Menus and storage always use the player's
// preference, even when saving another option during an accelerated battle.
// frameCap returns a temporary limit from battle pacing, or 0 for none.
export function createBattleEffects(settings, notify, frameCap = () => 0) {
  let preferred = settings.fxQuality;
  let elapsed = 0, frames = 0, slow = 0, smooth = 0;

  function suspend() {
    elapsed = frames = slow = smooth = 0;
  }

  function apply(quality) {
    suspend();
    if (settings.fxQuality === quality) return;
    settings.fxQuality = quality;
    notify();
  }

  // Count real frames in consecutive one-second windows. The simulation clock
  // is scaled by battle speed and clips long frames, so never use it here.
  function frame(ms) {
    if (preferred === "off") return;
    if (!(ms > 0 && ms < 1000)) return suspend();
    elapsed += ms;
    frames++;
    // Fractional ticker timestamps can sum to 999.9999999999999 ms.
    const windowMs = Math.round(elapsed);
    if (windowMs < 1000) return;

    const target = Math.min(settings.fpsCap ? settings.fpsLimit : 60, frameCap() || 60);
    const fps = frames * 1000 / windowMs;
    elapsed = frames = 0;
    slow = fps < target * 0.75 ? slow + 1 : 0;
    smooth = fps >= target * 0.9 ? smooth + 1 : 0;

    const level = LEVELS.indexOf(settings.fxQuality);
    if (slow >= DROP_SECONDS && level > 0) apply(LEVELS[level - 1]);
    if (smooth >= RECOVER_SECONDS && level < LEVELS.indexOf(preferred)) apply(LEVELS[level + 1]);
  }

  return {
    get preferred() { return preferred; },
    settingsChanged(patch) {
      if ("fxQuality" in patch) preferred = patch.fxQuality;
      if ("fxQuality" in patch || "resolution" in patch || "fpsCap" in patch || "fpsLimit" in patch) suspend();
    },
    frame,
    suspend,
    reset() { apply(preferred); },
  };
}

// A native STR clip projected onto the HUD so it follows the player even
// when combat is slowed or the camera zooms during the final hit.
export function createMvpBadge(game, effects) {
  // A mounted character can lean much lower during the killing blow.
  const height = Math.max(84, Math.min(120, game.playerIdleHeight));
  let clip;
  return {
    restart() {
      clip?.view.destroy({ children: true });
      clip = effects.clip("mvp", 0, 0, 1);
      clip.view.label = "MVP";
      clip.view.zIndex = 1;
      game.numberLayer.addChild(clip.view);
    },
    update(dt, settings) {
      const { player } = game;
      const { view } = clip;
      if (player.dead || clip.update(dt * 1000)) {
        view.destroy({ children: true });
        return true;
      }
      const { x, y } = player.view;
      const pos = game.screenPos(x, y);
      const zoom = game.pixelScale(x, y);
      const head = pos.y - height * zoom;
      // The STR rises from 83 to 160 pixels above its origin. Keep that
      // motion intact and reserve room above the rider on short screens.
      const size = Math.min(zoom, 1.3, game.app.screen.width / 270, Math.max(.55, head / 180));
      view.visible = zoom > 0 && player.view.visible;
      view.scale.set(size);
      view.position.set(Math.round(pos.x), Math.round(head + 82 * size));
      view.alpha = settings.fxOpacity;
      return false;
    },
  };
}

// The world already exempts terrain, actors, warnings and loot from FX opacity
// via keep. Skip drawing the other meshes, but let their game timers run.
export function renderWithoutEffects(world) {
  const hidden = [];
  for (const node of world.scene.children) {
    if (!node.visible || world.keep.has(node)) continue;
    node.visible = false;
    hidden.push(node);
  }
  try {
    world.renderer.render(world.scene, world.activeCamera);
  } finally {
    for (const node of hidden) node.visible = true;
  }
}
