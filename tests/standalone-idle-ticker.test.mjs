import assert from "node:assert/strict";
import { test } from "node:test";
import { createIdlePause } from "../ro-survivors-frontend-2026-12-02/standalone-idle-ticker.js";

function setup(context) {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const ticker = { started: true, start() { this.started = true; }, stop() { this.started = false; } };
  const scene = { busy: false };
  return { ticker, scene, idlePause: createIdlePause(ticker, () => scene.busy) };
}

test("the canvas ticker stops with nothing to draw and wakes when a scene opens", context => {
  const { ticker, scene, idlePause } = setup(context);
  assert.equal(idlePause(), true);
  assert.equal(ticker.started, false);
  context.mock.timers.tick(500);
  assert.equal(ticker.started, false);
  scene.busy = true;
  context.mock.timers.tick(100);
  assert.equal(ticker.started, true);
  assert.equal(idlePause(), false);
  assert.equal(ticker.started, true);
});

test("a stop from elsewhere during an idle pause is not undone by the wake", context => {
  const { ticker, scene, idlePause } = setup(context);
  idlePause();
  ticker.stop();
  scene.busy = true;
  context.mock.timers.tick(500);
  assert.equal(ticker.started, false);
});
