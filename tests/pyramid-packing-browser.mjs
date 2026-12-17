import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

// Optional before/after test: RO_PACKING_BASELINE points to a saved assets root.
export async function verifyPyramidPacking(page, url, baselineDirectory) {
  const baseline = pathToFileURL(resolve(baselineDirectory) + sep);
  const assets = new URL("../ro-survivors-frontend-2026-12-02/assets/", import.meta.url);
  const ids = ["mummy", "ancient_mummy", "isis", "matyr", "mimic", "osiris", "fx_pyramid_blackbubble"];
  const sheets = await Promise.all(ids.map(async id => ({ id,
    before: JSON.parse(await readFile(new URL(`sprites/pyramid/${id}.json`, baseline), "utf8")),
    after: JSON.parse(await readFile(new URL(`sprites/pyramid/${id}.json`, assets), "utf8")),
  })));
  const routePattern = "**/__packing_before/**";
  const serveBaseline = async route => {
    const image = new URL(route.request().url()).pathname.split("/__packing_before/")[1];
    assert.ok(sheets.some(sheet => image === `sprites/pyramid/${sheet.before.image}`));
    await route.fulfill({ contentType: "image/png", body: await readFile(new URL(image, baseline)) });
  };
  await page.route(routePattern, serveBaseline);
  try {
    const report = await page.evaluate(async ({ sheets, url }) => {
      const t = window.__roTest;
      await t.start(t.make("knight"), undefined, { ...t.An, bank: 1 }, "pyramid");
      const game = t.getWorld();
      await game.world3d.whenReady();
      const enemy = game.spawnEnemy("mummy", 1, false, { x: game.player.x + 40, y: game.player.y });
      const Sprite = enemy.sprite.constructor, renderer = t.app.renderer;
      const report = { frames: 0, mirrored: 0, mismatches: [] };
      try {
        for (const { id, before, after } of sheets) {
          const Sheet = t.scene().sheet(id).constructor;
          // The 3D renderer parks ordinary source images at 1x1 after upload.
          // Fresh fx_ copies keep source pixels available for Pixi extraction,
          // using the unchanged production sheet/UV and sprite constructors.
          const oldSheet = new Sheet(`fx_packing_before_${id}`,
            new URL(`__packing_before/sprites/pyramid/${before.image}`, url).href, before);
          const newSheet = new Sheet(`fx_packing_after_${id}`,
            new URL(`assets/sprites/pyramid/${after.image}?packing_gpu=after`, url).href, after);
          await Promise.all([oldSheet.load(), newSheet.load()]);
          if (!oldSheet.loaded || !newSheet.loaded) throw Error(`Sheet failed to load: ${id}`);
          if (oldSheet.frames.length !== newSheet.frames.length) throw Error(`Frame count changed: ${id}`);
          const a = new Sprite(oldSheet, Object.keys(before.actions)[0]);
          const b = new Sprite(newSheet, Object.keys(after.actions)[0]);
          try {
            for (let frame = 0; frame < oldSheet.frames.length; frame++) {
              a.texture = oldSheet.frames[frame]; a.anchor.copyFrom(a.texture.defaultAnchor);
              b.texture = newSheet.frames[frame]; b.anchor.copyFrom(b.texture.defaultAnchor);
              const aa = renderer.extract.pixels({ target: a, resolution: 1, antialias: false });
              const bb = renderer.extract.pixels({ target: b, resolution: 1, antialias: false });
              const x = aa.pixels ?? aa, y = bb.pixels ?? bb;
              const ba = a.getLocalBounds(), bounds = b.getLocalBounds();
              if (x.length !== y.length || x.some((value, index) => value !== y[index]) ||
                ["x", "y", "width", "height"].some(key => ba[key] !== bounds[key])) {
                report.mismatches.push({ id, frame, rotate: b.texture.rotate });
              }
              report.frames++;
              if (b.texture.rotate) report.mirrored++;
            }
          } finally {
            a.destroy(); b.destroy(); oldSheet.unload(); newSheet.unload();
          }
        }
      } finally { t.close(); }
      return report;
    }, { sheets, url });
    assert.equal(report.mismatches.length, 0, JSON.stringify(report.mismatches.slice(0, 12)));
    assert.equal(report.frames, sheets.reduce((sum, sheet) => sum + sheet.before.frames.length, 0));
    assert.ok(report.mirrored > 0, "mirror UV rendering must be exercised");
    return report;
  } finally {
    await page.unroute(routePattern, serveBaseline);
  }
}
