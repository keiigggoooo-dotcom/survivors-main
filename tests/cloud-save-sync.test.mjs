import assert from "node:assert/strict";
import {test} from "node:test";
import {measureProgress, createCheckpointBudget, progressDigest, reconcileProgress, recoverUpload, runCheckpoint, uploadReceipt} from "../ro-survivors-frontend-2026-12-02/cloud-save-sync.js";

test("important changes can upload back to back while sustained drops stay below the save limit", () => {
  const budget = createCheckpointBudget();
  for (let i = 0; i < 8; i++) {
    assert.equal(budget.delay(0), 0);
    budget.sent(0);
  }
  assert.equal(budget.delay(0), 2000);
  assert.equal(budget.delay(1500), 500);
  let count = 8;
  for (let time = 2000; time < 60000; time += 100) {
    if (budget.delay(time)) continue;
    budget.sent(time);
    count++;
  }
  assert.equal(count, 37);
  assert.equal(budget.delay(90000), 0);
});

test("changes inside a run wait ten seconds after any upload", () => {
  const budget = createCheckpointBudget();
  assert.equal(budget.runDelay(1000), 0);
  budget.sent(1000);
  assert.equal(budget.runDelay(1000), 10000);
  assert.equal(budget.delay(1000), 0, "settlement and refinement may still follow at once");
  budget.sent(4000);
  assert.equal(budget.runDelay(11000), 3000);
  assert.equal(budget.runDelay(14000), 0);
});

test("progress identity ignores JSON object order and keeps array order", async () => {
  const a = {chars: [{id: "one", level: 12}, {id: "two", level: 3}], account: {kafra: 5}};
  const reordered = {account: {kafra: 5}, chars: [{level: 12, id: "one"}, {level: 3, id: "two"}]};
  assert.equal(await progressDigest(a), await progressDigest(reordered));
  assert.notEqual(await progressDigest(a), await progressDigest({...a, chars: [...a.chars].reverse()}));
});

test("only local changes against a verified cloud version upload automatically", () => {
  const owner = "player";
  const base = {owner, revision: "r1", digest: "saved"};
  const oldCloud = {revision: "r1", digest: "saved"};
  const newCloud = {revision: "r2", digest: "new"};
  const decide = fields => reconcileProgress({owner, base, local: "saved", cloud: oldCloud, hasLocal: true, ...fields});
  assert.equal(decide({}), "adopt");
  assert.equal(decide({local: "local"}), "upload");
  assert.equal(decide({local: "empty", hasLocal: false}), "restore");
  assert.equal(decide({local: "shared", legacy: true}), "restore");
  assert.equal(decide({legacy: true}), "adopt");
  assert.equal(decide({cloud: newCloud}), "restore");
  assert.equal(decide({cloud: newCloud, local: "local"}), "restore");
  assert.equal(decide({cloud: newCloud, local: "new"}), "adopt");
  assert.equal(decide({base: null, cloud: newCloud, local: "fresh", hasLocal: false}), "restore");
  assert.equal(decide({base: null, cloud: newCloud}), "restore");
  assert.equal(decide({base: null, cloud: null}), "upload");
  assert.equal(decide({base: null, cloud: null, hasLocal: false}), "idle");
  assert.equal(decide({owner: "different", local: "local"}), "restore");
  assert.equal(decide({cloud: null}), "missing");
  assert.equal(decide({owner: "different", cloud: null}), "missing");
});

test("a lost response advances only the verified checkpoint, including on first upload", async () => {
  const owner = "player", copies = async () => [];
  const cloud = {revision: "r2", digest: "checkpoint", uploadId: "attempt"};
  for (const base of [null, {owner, revision: "r1", digest: "previous"}]) {
    const receipt = await uploadReceipt({owner, revision: base?.revision,
      uploadId: cloud.uploadId, digest: cloud.digest});
    const recovered = await recoverUpload({owner, base, receipts: [receipt], cloud, copies});
    assert.deepEqual(recovered, {owner, revision: "r2", digest: "checkpoint"});
    const decide = local => reconcileProgress({owner, base: recovered, local, cloud, hasLocal: true});
    assert.equal(decide("checkpoint"), "adopt");
    assert.equal(decide("later"), "upload");
  }
});

test("a different upload, progress, account, restored copy or base cannot authorize an upload", async () => {
  const owner = "player", copies = async () => [];
  const base = {owner, revision: "r1", digest: "previous"};
  const cloud = {revision: "r2", digest: "checkpoint", uploadId: "attempt"};
  const receipt = await uploadReceipt({owner, revision: base.revision,
    uploadId: cloud.uploadId, digest: cloud.digest});
  for (const override of [
    {receipts: []}, {receipts: ["another upload"]}, {cloud: null}, {cloud: {...cloud, uploadId: undefined}},
    {cloud: {...cloud, uploadId: "independent"}}, {cloud: {...cloud, digest: "other progress"}},
    {owner: "other", base: {...base, owner: "other"}}, {base: {...base, owner: "other"}},
    {copies: async () => [{revision: "r2"}], cloud: {...cloud, revision: "restored"}},
    {base: null}, {base: {...base, revision: "new base"}},
  ]) {
    const input = {owner, base, receipts: [receipt], cloud, copies, ...override};
    const recovered = await recoverUpload(input);
    assert.equal(recovered, null);
    assert.equal(reconcileProgress({...input, local: "local", hasLocal: true}), input.cloud ? "restore" : "missing");
  }
});

test("an earlier unanswered upload that arrives late is still recognised", async () => {
  const owner = "player", copies = async () => [];
  const base = {owner, revision: "r1", digest: "previous"};
  const [first, second] = await Promise.all(["first", "second"].map(uploadId =>
    uploadReceipt({owner, revision: base.revision, uploadId, digest: uploadId + " progress"})));
  const cloud = {revision: "r2", digest: "first progress", uploadId: "first"};
  assert.deepEqual(await recoverUpload({owner, base, receipts: [first, second], cloud, copies}),
    {owner, revision: "r2", digest: "first progress"});
  assert.equal(await recoverUpload({owner, base, receipts: [second], cloud, copies}), null);
});

test("the history snapshot a device handoff takes is not a restored copy", async () => {
  const owner = "player";
  const cloud = {revision: "r2", digest: "checkpoint", uploadId: "attempt"};
  const receipt = await uploadReceipt({owner, uploadId: cloud.uploadId, digest: cloud.digest});
  const copies = async id => id === cloud.uploadId ? [{revision: "r2"}] : [];
  assert.deepEqual(await recoverUpload({owner, base: null, receipts: [receipt], cloud, copies}),
    {owner, revision: "r2", digest: "checkpoint"});
});

test("compact checkpoints require the acknowledged account, lease, revision and unchanged non-run entries", async () => {
  const account = "ro-survivors.account.v1", run = "ro-survivors.run.v1.hero", chars = "ro-survivors.characters.v1";
  const shared = {inventory:[{uid:"blade",itemId:1101,cards:[4001,null]}],kafra:10};
  const old = {[chars]:[{id:"hero"}], [account]:shared, [run]:{time:1}};
  const data = {...old, [run]:{time:2}};
  const entries = value => new Map(Object.entries(value).map(([k,v]) => [k,JSON.stringify(v)]));
  const id = {owner:"alice",lease:"lease-a",revision:"r2"};
  const confirmed = {...id, entries:entries(old)};
  const args = (value = data) => ({...id, entries:entries(value),
    save:{format:"ro-survivors-save",version:1,exportedAt:"2026-12-26T00:00:00Z",uploadId:"attempt",data:value}});
  const small = runCheckpoint(confirmed,args());
  assert.equal(small.format,"ro-survivors-run-v1");
  assert.equal(small.data,undefined);
  assert.equal(small.body.data[account],undefined);
  assert.equal(data[account],shared);
  assert.equal(small.body.uploadId,"attempt");
  const merged = {...small.body.data,[account]:shared};
  assert.deepEqual(merged,data);
  const digest = await progressDigest(data);
  const receipt = await uploadReceipt({...id,digest,uploadId:"attempt"});
  const cloud = {revision:"r3",uploadId:small.body.uploadId,digest:await progressDigest(merged)};
  assert.deepEqual(await recoverUpload({owner:id.owner,base:id,receipts:[receipt],cloud,copies:async () => []}),
    {owner:id.owner, revision:"r3",digest});
  assert.equal(runCheckpoint(null,args()),null);
  for (const mismatch of [{owner:"bob"},{lease:"new"},{revision:"r1"},{lease:null},{revision:null}]) {
    assert.equal(runCheckpoint(confirmed,{...args(),...mismatch}),null);
  }
  for (const changed of [old, {...data,[account]:{...shared,kafra:11}}, {...data,[chars]:[{id:"new"}]},
      {...data,"ro-survivors.pets.v1":{}}, {[chars]:old[chars],[account]:shared}, {[chars]:old[chars],[run]:data[run]}]) {
    assert.equal(runCheckpoint(confirmed,args(changed)),null);
  }
  const legacy = {...data,[chars]:[{id:"hero",inventory:[]}]};
  assert.equal(runCheckpoint({...id,entries:entries({...legacy,[run]:old[run]})},args(legacy)),null);
});

test("large uploads share a fixed deadline, even after idle time and during sustained drops", () => {
  for (const [bytes, interval] of [[128 * 1024 - 1, 0], [128 * 1024, 5000], [256 * 1024, 10000],
      [512 * 1024, 15000], [1024 * 1024, 30000], [16 * 1024 * 1024, 30000]]) {
    const budget = createCheckpointBudget();
    assert.equal(budget.delay(0), 0);
    budget.sent(0, bytes);
    assert.equal(budget.delay(0), interval);
    if (!interval) continue;
    for (let t = 100; t < interval; t += 100) assert.equal(budget.delay(t), interval - t);
    assert.equal(budget.delay(interval), 0);
    budget.sent(90000, bytes);
    assert.equal(budget.delay(90000), interval);
    budget.sent(90000 + interval, 512);
    assert.equal(budget.delay(90000 + interval), 0, "a smaller stash can burst again");
  }
});

test("checkpoint size uses the UTF-8 bytes of all progress, including legacy character inventories", async () => {
  const data = {"ro-survivors.characters.v1": [{inventory: [{name: "大".repeat(45000)}]}]};
  const {bytes, digest} = await measureProgress(data);
  assert.equal(bytes, Buffer.byteLength(JSON.stringify(data)));
  assert.equal(digest, await progressDigest(data));
  const budget = createCheckpointBudget();
  budget.sent(0, bytes);
  assert.equal(budget.delay(0), 5000);
});

test("drops coalesce after every write without delaying a sale or bypassing the large-upload budget", () => {
  const budget = createCheckpointBudget();
  budget.sent(0);
  const sent = [];
  for (let ms = 2000; ms <= 60000; ms += 2000) {
    if (budget.delay(ms) || budget.runDelay(ms)) continue;
    sent.push(ms);
    budget.sent(ms);
  }
  assert.deepEqual(sent, [10000, 20000, 30000, 40000, 50000, 60000]);
  assert.equal(budget.delay(61000), 0);
  budget.sent(61000, 1024 * 1024);
  assert.equal(budget.runDelay(64000), 7000);
  assert.equal(budget.delay(71000), 20000);
});

test("only run changes on the exact acknowledged lease can omit equipment", async () => {
  const bag = "ro-survivors.account.v1", run = "ro-survivors.run.v1.hero";
  const warehouse = "ro-survivors.warehouse.v1", reserve = "ro-survivors.reserve.v1";
  const chars = "ro-survivors.characters.v1";
  const id = {owner:"player", lease:"session", revision:"r1"};
  const data = {[chars]:[{id:"hero"}], [bag]:{inventory:[{uid:"one",refine:0}]},
    [warehouse]:[{uid:"two"},{uid:"three"}], [reserve]:[{uid:"four"}], [run]:{time:1}};
  const entries = value => new Map(Object.entries(value).map(([k,v]) => [k,JSON.stringify(v)]));
  const confirmed = {...id, entries:entries(data)};
  const changed = {...data, [run]:{time:2}};
  const args = (doc = changed) => ({...id, entries:entries(doc), retainStorage:true,
    save:{format:"ro-survivors-save", version:1, uploadId:"attempt", data:doc}});
  const compact = runCheckpoint(confirmed, args());
  assert.deepEqual(compact.body.data, {[chars]:data[chars], [run]:changed[run]});
  assert.equal(compact.data, undefined);
  assert.equal(runCheckpoint(confirmed, {...args(),retainStorage:false}).body.data[warehouse], data[warehouse]);
  assert.equal(runCheckpoint(null, args()), null);
  for (const mismatch of [{owner:"other"},{lease:"new"},{revision:"r2"},{lease:null}]) {
    assert.equal(runCheckpoint(confirmed,{...args(),...mismatch}), null);
  }
  // A missed refinement still changes the actual serialized account.
  for (const doc of [data, {...changed,[bag]:{inventory:[{uid:"one", refine:1}]}},
      {...changed,[warehouse]:changed[warehouse].toReversed()}, {...changed,[reserve]:[]},
      {...changed,[chars]:[{id:"other"}]}, {...changed,extra:true}]) {
    assert.equal(runCheckpoint(confirmed,args(doc)), null);
  }
  for (const key of [bag, run, warehouse, reserve]) {
    const doc = {...changed};
    delete doc[key];
    assert.equal(runCheckpoint(confirmed,args(doc)), null);
  }
  const merged = {...data,...compact.body.data};
  const digest = await progressDigest(changed);
  const receipt = await uploadReceipt({...id,digest,uploadId:"attempt"});
  const cloud = {revision:"r2",uploadId:compact.body.uploadId,digest:await progressDigest(merged)};
  assert.deepEqual(await recoverUpload({...id,base:id,receipts:[receipt],cloud,copies:async () => []}),
    {owner:id.owner,revision:"r2",digest});
});
