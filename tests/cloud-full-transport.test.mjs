import test from "node:test";
import assert from "node:assert/strict";
import {fullSaveFetch, fullTextMinBytes} from "../ro-survivors-frontend-2026-12-02/cloud-full-transport.js";

const rpc = "https://api.example.test/rest/v1/rpc/";
const save = {format: "ro-survivors-save", version: 1, uploadId: "receipt",
  data: {"ro-survivors.account.v1": {inventory: [{unknown: "倉庫", extra: "x".repeat(fullTextMinBytes)}]}}};
const args = {p_lease: "a", p_revision: "r1", p_manual: false, p_restore: null, p_save: save};
const headers = new Headers({"Content-Type":"application/json", Authorization:"Bearer fixture", apikey:"test"});
const init = body => ({method: "POST", headers, body: JSON.stringify(body)});
function transport() {
  const writes = [];
  let claim = {lease_id: "a", full_text: 1}, answer;
  const fetch = fullSaveFetch(async (url, options) => {
    if (url.endsWith("/ro_cloud_claim")) return Response.json(claim);
    writes.push({url, ...options});
    if (answer) return answer();
    return Response.json({revision: "ok"});
  });
  return {
    writes, respond: fn => {answer = fn;},
    claim: data => {if (data) claim = data; return fetch(rpc+"ro_cloud_claim", init({}));},
    commit: (body=args, name="ro_cloud_commit") => fetch(rpc+name, init(body)),
    types: () => writes.map(w => w.headers.get("content-type")),
  };
}
const json = "application/json", plain = "text/plain";
test("full text is per-client and per-lease, and keeps all body bytes and auth headers", async () => {
  const a = transport(), b = transport();
  await a.commit();
  assert.deepEqual(await (await a.claim()).json(), {lease_id: "a", full_text: 1});
  await a.commit();
  await b.commit();
  await a.commit({...args, p_lease:"b"});
  await a.claim({lease_id:"a", run_sync:1});
  await a.commit();
  await a.claim({lease_id:"a", full_text:1});
  await a.commit({}, "ro_cloud_release");
  await a.commit();
  assert.deepEqual(a.types(),[json,plain,json,json,json,json]);
  assert.deepEqual(b.types(),[json]);
  const sent = a.writes[1];
  assert.equal(sent.body, init(args).body);
  for (const key of ["authorization","apikey"]) assert.equal(sent.headers.get(key),headers.get(key));
  assert.equal(headers.get("content-type"),json);
});
test("never changes initial, small, compact, import, restore or manual requests", async () => {
  const c = transport();
  await c.claim();
  for (const patch of [{p_revision:null}, {p_save:{...save,data:{}}}, {p_save:{...save,version:2}},
    {p_save:{...save,uploadId:null}}, {p_save:{format:"ro-survivors-run-v1", body:save}},
    {p_restore:"old"}, {p_manual:true}]) await c.commit({...args,...patch});
  await c.commit(args, "ro_cloud_replace");
  assert.deepEqual(c.types(), Array(8).fill(json));
});
test("pre-write refusals switch to JSON once using the identical receipt", async () => {
  for (const refusal of [Response.json({retry_json:true}),new Response(null,{status:415}),
      Response.json({code:"PGRST202"},{status:404})]) {
    const c = transport(); await c.claim();
    c.respond(() => c.writes.length===1 ? refusal : Response.json({revision:"ok"}));
    assert.deepEqual(await (await c.commit()).json(), {revision:"ok"});
    await c.claim(); await c.commit();
    assert.deepEqual(c.types(),[plain,json,json]);
    assert.equal(c.writes[0].body,c.writes[1].body);
  }
});
test("no second request after timeout, unknown outcome, conflict, lock or rejection", async () => {
  for (const result of [{conflict:true},{locked:true},{retry_json:true,revision:"ok"},
      {revision:"ok"},{status:422},{status:429},{status:500},{status:502},{status:404}]) {
    const c = transport(); await c.claim();
    c.respond(() => Response.json(result,{status:result.status ?? 200}));
    assert.deepEqual(await (await c.commit()).json(), result);
    assert.deepEqual(c.types(),[plain]);
  }
  const c = transport();await c.claim();
  c.respond(() => {throw new Error("acknowledgement lost");});
  await assert.rejects(c.commit(),/lost/);
  assert.deepEqual(c.types(),[plain]);
  c.respond(null); await c.commit();
  assert.deepEqual(c.types(),[plain,json]);
});
test("an invalid or truncated reply is preserved and never causes a replay", async () => {
  for (const status of [200,404]) {
    const c = transport(); await c.claim();
    c.respond(() => new Response("incomplete", {status}));
    assert.equal(await (await c.commit()).text(), "incomplete");
    assert.deepEqual(c.types(),[plain]);
    c.respond(null); await c.commit();
    assert.deepEqual(c.types(),[plain,json]);
  }
});
test("a stale claim cannot enable a transport after a newer claim",async () => {
  let resolve;
  const first = new Promise(done => {resolve = done;});
  const responses = [first,Response.json({lease_id:"b"})];
  let sent;
  const fetch = fullSaveFetch(async (url, opts) => {
    if (url===rpc+"ro_cloud_claim") return responses.shift();
    sent=opts; return Response.json({revision:"ok"});
  });
  const delayed=fetch(rpc+"ro_cloud_claim",init({}));
  await fetch(rpc+"ro_cloud_claim",init({}));
  resolve(Response.json({lease_id:"a",full_text:1}));await delayed;
  await fetch(rpc+"ro_cloud_commit",init(args));
  assert.equal(sent.headers.get("Content-Type"),json);
});
