import test from "node:test";
import assert from "node:assert/strict";
import { waitForPagesArtifact } from "../scripts/wait-pages-artifact.mjs";

const current = { id: 42, name: "github-pages-123-4", size_in_bytes: 100, expired: false };
const ok = artifacts => ({ ok: true, json: async () => ({ artifacts }) });
function fixture(responses) {
  let clock = 0, count = 0;
  const requests = [], delays = [];
  const options = {
    repository: "owner/game", runId: "123", name: current.name, token: "fixture",
    timeoutMs: 5000, pollMs: 2000, log() {}, now: () => clock,
    sleep: async ms => { clock += ms; delays.push(ms); },
    fetchImpl: async (url, request) => {
      requests.push({ url: String(url), request });
      const response = responses[Math.min(count++, responses.length - 1)];
      if (response instanceof Error) throw response;
      return response;
    },
  };
  return { options, requests, delays };
}

test("waits for REST visibility after an upload, then returns the current attempt", async () => {
  const f = fixture([ok([]), ok([current])]);
  assert.deepEqual(await waitForPagesArtifact(f.options), current);
  assert.deepEqual(f.delays, [2000]);
  const url = new URL(f.requests[0].url);
  assert.equal(url.pathname, "/repos/owner/game/actions/runs/123/artifacts");
  assert.equal(url.searchParams.get("name"), current.name);
});

test("old same-name artifacts from previous attempts cannot confuse a unique current name", async () => {
  const f = fixture([ok([{...current,id:1,name:"github-pages"},{...current,id:2,name:"github-pages"},current])]);
  assert.equal((await waitForPagesArtifact(f.options)).id, 42);
  assert.equal(f.requests.length, 1);
});

test("expired and empty artifacts are not ready for deployment", async () => {
  const f = fixture([ok([{...current,expired:true}]), ok([{...current,size_in_bytes:0}]), ok([current])]);
  assert.equal((await waitForPagesArtifact(f.options)).id, 42);
  assert.equal(f.requests.length, 3);
});

test("permission failures stop immediately instead of repeatedly retrying", async () => {
  const f = fixture([{ok:false,status:403}]);
  await assert.rejects(waitForPagesArtifact(f.options), /HTTP 403/);
  assert.equal(f.requests.length, 1);
  assert.deepEqual(f.delays, []);
});

test("temporary API and network failures can recover within the deadline", async () => {
  const f = fixture([new Error("connection reset"), {ok:false,status:503}, ok([current])]);
  assert.equal((await waitForPagesArtifact(f.options)).id, 42);
  assert.equal(f.requests.length, 3);
});

test("ambiguous artifacts for the current attempt fail rather than selecting the wrong site", async () => {
  const f = fixture([ok([current,{...current,id:43}])]);
  await assert.rejects(waitForPagesArtifact(f.options), /Multiple current-attempt artifacts/);
});

test("an artifact that never becomes visible fails at the bounded deadline", async () => {
  const f = fixture([ok([])]);
  await assert.rejects(waitForPagesArtifact(f.options), /unavailable after 5000ms/);
  assert.equal(f.requests.length, 3);
  assert.deepEqual(f.delays, [2000,2000,1000]);
});
