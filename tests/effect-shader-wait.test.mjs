import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const engine = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js", import.meta.url), "utf8");
const source = engine.match(/const EFFECT_WAIT=\d+;\nfunction effectShaderReady\(t\)\{.*\}\n/)?.[0];

function setup() {
  const clock = { time: 5000, now() { return this.time; } };
  const { ready, wait } = new Function("performance", `${source}return { ready: effectShaderReady, wait: EFFECT_WAIT };`)(clock);
  return { clock, ready, wait };
}

test("an effect is drawn as soon as its shader is compiled", () => {
  const { clock, ready } = setup(), program = { done: false, isReady() { return this.done; } };
  assert.equal(ready(program), false);
  clock.time += 16;
  program.done = true;
  assert.equal(ready(program), true);
});

test("an effect never stays hidden when the browser does not report the end", () => {
  const { clock, ready, wait } = setup();
  let asked = 0;
  const program = { isReady() { asked++; return false; } };
  assert.ok(wait <= 100, "shorter than the shortest effects");
  assert.equal(ready(program), false);
  clock.time += wait - 1;
  assert.equal(ready(program), false);
  clock.time += 1;
  assert.equal(ready(program), true);
  const before = asked;
  assert.equal(ready(program), true, "it does not disappear again");
  assert.equal(asked, before, "and the browser is not asked again");
});

test("only effects wait for their shader", () => {
  assert.equal(engine.split("effectShaderReady(").length, 3);
  assert.ok(engine.includes("if(ee.userData.fxFade===!0&&!effectShaderReady(En))return null;"));
});
