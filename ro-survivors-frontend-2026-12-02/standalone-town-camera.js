const finite = Number.isFinite;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const TOWN_MAX_CAMERA_ZOOM = 0.5;

export function terrainCameraBounds(map, area, tileSize) {
  const { width, height, cells } = map;
  const ground = (x, y) => x >= 0 && y >= 0 && x < width && y < height && finite(cells[(y * width + x) * 8]);
  const rect = {
    x0: Math.floor(area.bounds.x0 * area.cellSize / tileSize),
    y0: Math.floor(area.bounds.y0 * area.cellSize / tileSize),
    x1: Math.ceil(area.bounds.x1 * area.cellSize / tileSize),
    y1: Math.ceil(area.bounds.y1 * area.cellSize / tileSize),
  };
  const row = (y, x0, x1) => {
    for (let x = x0; x < x1; x++) if (!ground(x, y)) return false;
    return true;
  };
  const column = (x, y0, y1) => {
    for (let y = y0; y < y1; y++) if (!ground(x, y)) return false;
    return true;
  };
  for (let y = rect.y0; y < rect.y1; y++) {
    if (!row(y, rect.x0, rect.x1)) throw new Error("The town activity area contains missing terrain");
  }
  while (rect.y0 > 0 && row(rect.y0 - 1, rect.x0, rect.x1)) rect.y0--;
  while (rect.y1 < height && row(rect.y1, rect.x0, rect.x1)) rect.y1++;
  while (rect.x0 > 0 && column(rect.x0 - 1, rect.y0, rect.y1)) rect.x0--;
  while (rect.x1 < width && column(rect.x1, rect.y0, rect.y1)) rect.x1++;
  return Object.freeze({
    x0: rect.x0 * tileSize + tileSize, y0: rect.y0 * tileSize + tileSize,
    x1: rect.x1 * tileSize - tileSize, y1: rect.y1 * tileSize - tileSize,
  });
}

export function cameraTargetForFootprint(x, y, footprint, bounds) {
  const xs = footprint.map(point => point.x - x), ys = footprint.map(point => point.y - y);
  const left = bounds.x0 - Math.min(...xs), right = bounds.x1 - Math.max(...xs);
  const top = bounds.y0 - Math.min(...ys), bottom = bounds.y1 - Math.max(...ys);
  return { x: clamp(x, left, right), y: clamp(y, top, bottom), fits: left <= right && top <= bottom };
}

function minimumTerrainHeight(world) {
  const heights = world.map.altitude?.heights ?? world.map.heights;
  let result = Infinity;
  for (const value of heights) if (finite(value)) result = Math.min(result, -value * world.hScale);
  return finite(result) ? result - 1 : -10000;
}

// Native updateFootprint clips every ray at 1700 units, so it cannot be used
// to constrain the full view. Intersect uncapped rays with the actual terrain.
export function groundViewFootprint(world, minimumHeight = minimumTerrainHeight(world)) {
  const camera = world.activeCamera, origin = world.target.clone(), direction = world.target.clone();
  const result = [];
  const edge = [];
  for (let i = 0; i < 4; i++) edge.push([-1 + i * 0.5, 1]);
  for (let i = 0; i < 4; i++) edge.push([1, 1 - i * 0.5]);
  for (let i = 0; i < 4; i++) edge.push([1 - i * 0.5, -1]);
  for (let i = 0; i < 4; i++) edge.push([-1, -1 + i * 0.5]);
  for (const [x, y] of edge) {
    origin.set(x, y, -1).unproject(camera);
    direction.set(x, y, 1).unproject(camera).sub(origin);
    if (direction.y >= -1e-8) return null;
    let low = 0, high = (minimumHeight - origin.y) / direction.y;
    if (!finite(high) || high <= 0) return null;
    for (let iteration = 0; iteration < 16; iteration++) {
      const t = (low + high) / 2;
      const px = origin.x + direction.x * t, py = origin.z + direction.z * t;
      if (origin.y + direction.y * t > world.heightAt(px, py)) low = t;
      else high = t;
    }
    result.push({ x: origin.x + direction.x * high, y: origin.z + direction.z * high });
  }
  return result;
}

export function installTownCameraGuard(lobby, area, cameraState, tileSize) {
  const world = lobby.world3d, bounds = terrainCameraBounds(world.map, area, tileSize);
  const minHeight = minimumTerrainHeight(world);
  const original = world.setView;
  const hadOwnMethod = Object.hasOwn(world, "setView");
  const previous = { zoom: cameraState.zoom, targetZoom: cameraState.targetZoom, rig: cameraState.rig };
  const previousEdgeFog = world.atmos.edgeFog.value.clone();
  let restored = false;
  // Full-field terrain is now kept in view; the plaza's edge fade would turn
  // valid north-side ground into the same flat colour as the missing area.
  world.atmos.edgeFog.value.set(0, 0, 0);
  world.setView = function (x, y) {
    // On phones the north-edge framing also needs room below the status window
    // for the player's name and overhead speech bubble.
    const maxZoom = window.innerWidth <= 600 ? 0.4 : TOWN_MAX_CAMERA_ZOOM;
    cameraState.zoom = clamp(finite(cameraState.zoom) ? cameraState.zoom : 0.3, 0, maxZoom);
    cameraState.targetZoom = clamp(finite(cameraState.targetZoom) ? cameraState.targetZoom : 0.3, 0, maxZoom);
    cameraState.rig = null;
    let focus = { x, y };
    for (let iteration = 0; iteration < 6; iteration++) {
      original.call(world, focus.x, focus.y);
      const footprint = groundViewFootprint(world, minHeight);
      if (!footprint) {
        const orbit = world.activeCamera.position.distanceTo(world.target);
        cameraState.rig = { orbit, pitch: Math.PI / 3, fov: Math.min(35, world.activeCamera.fov) };
        continue;
      }
      const next = cameraTargetForFootprint(focus.x, focus.y, footprint, bounds);
      if (!next.fits) {
        const width = Math.max(...footprint.map(p => p.x)) - Math.min(...footprint.map(p => p.x));
        const height = Math.max(...footprint.map(p => p.y)) - Math.min(...footprint.map(p => p.y));
        const factor = Math.min((bounds.x1 - bounds.x0) / width, (bounds.y1 - bounds.y0) / height) * 0.9;
        const camera = world.activeCamera, orbit = camera.position.distanceTo(world.target);
        const pitch = Math.asin(clamp((camera.position.y - world.target.y) / orbit, -1, 1));
        cameraState.rig = { orbit: orbit * factor, pitch, fov: camera.fov };
        continue;
      }
      if (Math.hypot(next.x - focus.x, next.y - focus.y) < 0.05) return;
      focus = next;
    }
    original.call(world, focus.x, focus.y);
  };
  return () => {
    if (restored) return;
    restored = true;
    if (hadOwnMethod) world.setView = original; else delete world.setView;
    Object.assign(cameraState, previous);
    world.atmos.edgeFog.value.copy(previousEdgeFog);
  };
}
