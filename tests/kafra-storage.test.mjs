import assert from "node:assert/strict";
import {test} from "node:test";
import {openStorage} from "../ro-survivors-frontend-2026-12-02/kafra-warehouse.js";
import {BAG, WAREHOUSE, RESERVE, bagCount, gearSpace, markOverflow, wornGear, storeExcess, removeBoundGear}
  from "../ro-survivors-frontend-2026-12-02/kafra-storage.js";
import {addGear, editGear, filterGear, mergeBagChanges, readBagChanges, writeBag}
  from "../ro-survivors-frontend-2026-12-02/bag-changes.js";
import {maxBagDeltaItems, gearDeltaLimit, bagDelta, verifiedBagDelta, expandWarehouse, measureProgress, progressDigest, warehouseUpload}
  from "../ro-survivors-frontend-2026-12-02/cloud-save-sync.js";

const gear = (n, start = 0) => Array.from({length:n}, (_, i) => ({
  uid:"gear-" + (start+i), itemId:1105, refine:4, cards:[null,4115], affixes:[{value:5}], jewels:["g.agi.2"],
}));
const key = k => "alice:" + k;
function setup(stash) {
  const records = new Map([[key(BAG), JSON.stringify(stash)]]);
  return {
    getItem: k => records.get(k) ?? null,
    setItem: (k,v) => records.set(k,v),
    removeItem: k => records.delete(k),
    read: k => JSON.parse(records.get(key(k)) ?? "[]"),
  };
}

test("all heroes keep equipped gear and protected pieces get priority on migration", () => {
  const stash = {inventory:gear(6004),kafra:55,materials:{1:3},cards:{4115:5}};
  stash.inventory.at(-1).safe = true;
  const worn = wornGear([{equipped:{weapon:"gear-1050"}},{equipped:{weapon:"gear-6002"}}]);
  const storage = setup(stash);
  const original = structuredClone(stash.inventory);
  assert.deepEqual(storeExcess(storage,key,stash,worn,undefined,true),{stored:5000,reserved:2,moved:original.filter((_,i) => i>=999 && i!==1050 && i<6002)});
  assert.deepEqual(storage.read(BAG),stash);
  assert.equal(bagCount(stash.inventory,worn),1000);
  assert.deepEqual(stash.inventory.slice(-3).map(item => item.uid),["gear-1050","gear-6002","gear-6003"]);
  const recovered = [...stash.inventory,...storage.read(WAREHOUSE),...storage.read(RESERVE)];
  assert.deepEqual(recovered.sort((a,b) => Number(a.uid.slice(5))-Number(b.uid.slice(5))),original);
  assert.equal(storeExcess(storage,key,stash,worn),null);
});

test("only excess drops move, including when both lists fill during settlement", () => {
  const stash = {inventory:gear(998)};
  const storage = setup(stash);
  storage.setItem(key(WAREHOUSE),JSON.stringify(gear(4998,2000)));
  const drops = gear(6,998);
  drops[0].autoSold = true;
  drops[5].quality = 4;
  const room = gearSpace(storage,key,stash.inventory,new Set());
  assert.equal(room,4);
  assert.equal(markOverflow(drops,room),1);
  assert.deepEqual(drops.filter(item=>item.autoSold).map(item=>item.uid),["gear-998","gear-1003"]);
  stash.inventory.push(...drops.filter(item=>!item.autoSold));
  assert.deepEqual(storeExcess(storage,key,stash,new Set()),{stored:2,reserved:0,moved:gear(2,1001)});
  assert.equal(stash.inventory.length,1000);
  assert.deepEqual(storage.read(WAREHOUSE).slice(-2),gear(2,1001));
  assert.equal(storage.getItem(key(RESERVE)),null);
  stash.inventory.push(...gear(1,1003));
  assert.throws(()=>storeExcess(storage,key,stash,new Set(),undefined,true),/full/);
  assert.equal(storage.getItem(key(RESERVE)),null);
});

test("reserve sales work with no free slots, refund cards, reject protected, bound or stale selections and roll back failures", () => {
  const stash={inventory:gear(1000),kafra:100,cards:{4115:3}};
  const storage=setup(stash);
  const pending=gear(160,6000);
  pending[0].safe=true;
  pending[1].owner="other";
  pending[3].uid=pending[2].uid;
  storage.setItem(key(WAREHOUSE),JSON.stringify(gear(5000,1000)));
  storage.setItem(key(RESERVE),JSON.stringify(pending));
  const panel=()=>openStorage(storage,key,new Set());
  const before=panel(), price=()=>55;
  assert.equal(before.move(2,new Set([2])),false);
  for(const picks of [[0],[1,2],[160],Array.from({length:129},(_,i)=>i+2)]) {
    assert.equal(before.sell(new Set(picks),price),false);
  }
  const write=storage.setItem;
  storage.setItem=(k,v)=>{ if (k===key(BAG)) throw Error("quota"); write(k,v); };
  assert.throws(()=>before.sell(new Set([2]),price),/quota/);
  assert.deepEqual(storage.read(RESERVE),pending);
  storage.setItem=write;
  assert.equal(before.sell(new Set([2,4]),price),110);
  assert.equal(before.sell(new Set([2,4]),price),false);
  assert.deepEqual(storage.read(BAG),{...stash,kafra:210,cards:{4115:5}});
  assert.deepEqual(storage.read(RESERVE),pending.filter((_,i)=>i!==2&&i!==4));
  assert.equal(storage.read(WAREHOUSE).length,5000);
});

test("position-based transfers preserve duplicate legacy UIDs, prevent stale writes and reject worn items", () => {
  const stash = {inventory:gear(4)};
  stash.inventory[2].uid = stash.inventory[1].uid;
  stash.inventory[2].refine = 7;
  const storage = setup(stash);
  let owner = "alice";
  const panel = () => openStorage(storage,k => owner+":"+k,new Set(["gear-0"]));
  const first = panel();
  assert.equal(first.move(0,new Set([0])),false);
  assert.equal(first.move(0,new Set([1,2,4])),false);
  owner = "bob";
  assert.equal(first.move(0,new Set([2])),false);
  owner = "alice";
  assert.equal(first.move(0,new Set([2])),true);
  assert.equal(first.move(0,new Set([1])),false);
  assert.deepEqual(storage.read(WAREHOUSE),[stash.inventory[2]]);
  assert.equal(panel().move(1,new Set([0])),true);
  assert.equal(storage.read(BAG).inventory.length,4);
  assert.deepEqual(storage.read(WAREHOUSE),[]);
});

test("failed local writes leave the original inventory intact", () => {
  const stash = {inventory:gear(1020)};
  const storage = setup(stash);
  const write = storage.setItem;
  storage.setItem = (k,v) => {
    if (k === key(WAREHOUSE)) throw new Error("quota");
    write(k,v);
  };
  assert.throws(() => storeExcess(storage,key,stash,new Set()),/quota/);
  assert.deepEqual(stash.inventory,gear(1020));
  assert.deepEqual(storage.read(BAG),stash);
  assert.deepEqual(storage.read(WAREHOUSE),[]);
});

test("a checkpoint sends only changed gear lists and verifies all versions on restore", async () => {
  const save = {data:{[BAG]:{inventory:gear(100)},[WAREHOUSE]:gear(5000,100),[RESERVE]:gear(10,5100)}};
  const first = await measureProgress(save.data);
  const full = await warehouseUpload(save);
  assert.equal(full.data[WAREHOUSE].items.length,5000);
  const compact = await warehouseUpload(save,first.versions);
  assert.equal(compact.data[WAREHOUSE].items,undefined);
  assert.equal(compact.data[RESERVE].items,undefined);
  const next = await measureProgress(save.data,first.versions);
  assert.equal(first.digest,next.digest);
  assert.ok(next.bytes < first.bytes / 40);
  const changed = {data:{...save.data,[RESERVE]:gear(11,5100)}};
  const update = await warehouseUpload(changed,first.versions);
  assert.deepEqual(update.data[RESERVE].append,gear(1,5110));
  assert.equal(update.data[RESERVE].base,first.versions[RESERVE].digest);
  assert.equal(update.data[WAREHOUSE].items,undefined);
  assert.notEqual(await progressDigest(changed.data),next.digest);
  const lookup = id => id === first.versions[WAREHOUSE].digest ? save.data[WAREHOUSE] : save.data[RESERVE];
  assert.deepEqual(await expandWarehouse(compact,lookup),save);
  const reads = [];
  const restored = await expandWarehouse(compact, id => {
    reads.push(id);
    const list = lookup(id);
    return {parts:[list.slice(0,128),[],list.slice(128)]};
  });
  assert.deepEqual(restored,save);
  assert.deepEqual(reads,[first.versions[WAREHOUSE].digest, first.versions[RESERVE].digest]);
  const list = save.data[WAREHOUSE];
  for (const parts of [null, [null], [list[0],list.slice(1)], [list.slice(1),list.slice(0,1)], [list.slice(0,-1)]]) {
    await assert.rejects(expandWarehouse(compact,() => ({parts})),/Missing warehouse/);
  }
  await assert.rejects(expandWarehouse(compact,() => null),/Missing warehouse/);
  await assert.rejects(expandWarehouse(compact,() => gear(5000,110)),/Missing warehouse/);
  assert.deepEqual(await expandWarehouse(save,() => assert.fail("legacy inline payload")),save);
});

test("a full bag keeps its contents on unequip and deletion cleans only the removed hero's gear", () => {
  const stash = {inventory:gear(1001)};
  const released = stash.inventory[0];
  released.owner = "alice";
  const storage = setup(stash);
  storage.setItem(key(WAREHOUSE),JSON.stringify(gear(2,1001)));
  storage.setItem(key(RESERVE),JSON.stringify([{...gear(1,1003)[0],owner:"bob"}]));
  storeExcess(storage,key,stash,new Set(),new Set([released.uid]));
  assert.deepEqual(stash.inventory,gear(1000,1));
  assert.deepEqual(storage.read(WAREHOUSE).at(-1),released);
  removeBoundGear(storage,key,"alice");
  assert.deepEqual(storage.read(WAREHOUSE),gear(2,1001));
  assert.equal(storage.read(RESERVE)[0].owner,"bob");
});

test("one deposit into an almost full vault sends one item, while an edited prefix forces a full replacement", async () => {
  const items = gear(4999);
  const {versions} = await measureProgress({[WAREHOUSE]: items});
  const data = {[WAREHOUSE]: [...items,...gear(1,4999)]};
  const delta = await warehouseUpload({data},versions);
  assert.deepEqual(delta.data[WAREHOUSE].append,gear(1,4999));
  assert.equal(delta.data[WAREHOUSE].items,undefined);
  assert.equal(delta.data[WAREHOUSE].base,versions[WAREHOUSE].digest);
  const {bytes} = await measureProgress(data,versions);
  assert.equal(bytes,Buffer.byteLength(JSON.stringify(delta.data)));
  assert.ok(bytes < 512);
  const swapped = {[WAREHOUSE]: [items[1],items[0],...data[WAREHOUSE].slice(2)]};
  assert.deepEqual((await warehouseUpload({data:swapped},versions)).data[WAREHOUSE].items,swapped[WAREHOUSE]);
  const removed = {[WAREHOUSE]: items.slice(1)};
  assert.deepEqual((await warehouseUpload({data:removed},versions)).data[WAREHOUSE].items,removed[WAREHOUSE]);
});

test("withdrawals transmit only original positions and retain the canonical progress identity", async () => {
  const original = gear(5000);
  const {versions} = await measureProgress({[WAREHOUSE]:original});
  assert.deepEqual(Object.keys(versions[WAREHOUSE]).sort(),["count","digest"]);
  for (const remove of [[0],[4999],[1,211,4999],Array.from({length:100},(_,i) => i*47)]) {
    const items = original.filter((_,i) => !remove.includes(i));
    const data = {[WAREHOUSE]:items,[BAG]:{inventory:remove.map(i => original[i])}};
    const record = await warehouseUpload({data},versions,true);
    const delta = record.data[WAREHOUSE];
    assert.deepEqual(delta.remove,remove);
    assert.equal(delta.base,versions[WAREHOUSE].digest);
    assert.equal(delta.items,undefined);
    assert.equal(delta.append,undefined);
    assert.ok(Buffer.byteLength(JSON.stringify(delta))<800);
    const {digest,bytes} = await measureProgress(data,versions,true);
    assert.equal(bytes,Buffer.byteLength(JSON.stringify(record.data)));
    assert.equal(digest,await progressDigest(data));
    assert.deepEqual((await expandWarehouse(record,() => items)).data,data);
  }
});

test("a single checkpoint can remove and append gear, including duplicate UIDs, across both lists", async () => {
  const old = gear(10);
  old[1].uid = old[2].uid;
  old[2].safe = true;
  const before = {[WAREHOUSE]:old,[RESERVE]:gear(1,10)};
  const {versions} = await measureProgress(before);
  const data = {[WAREHOUSE]:[old[0],...old.slice(2,9),...gear(3,20)],[RESERVE]:[]};
  const changed = await warehouseUpload({data},versions,true);
  assert.deepEqual(changed.data[WAREHOUSE].remove,[1,9]);
  assert.deepEqual(changed.data[WAREHOUSE].append,gear(3,20));
  assert.deepEqual(changed.data[RESERVE].remove,[0]);
  assert.equal(changed.data[RESERVE].count,0);
  const next = await measureProgress(data,versions,true);
  assert.equal(next.bytes,Buffer.byteLength(JSON.stringify(changed.data)));
  const again = await warehouseUpload({data:{[WAREHOUSE]:data[WAREHOUSE].slice(1)}},next.versions,true);
  assert.deepEqual(again.data[WAREHOUSE].remove,[0]);
  assert.equal(again.data[WAREHOUSE].base,changed.data[WAREHOUSE].digest);
});

test("fallback to complete lists without a verified baseline or compatible server, and on edits", async () => {
  const items = gear(12);
  const {versions} = await measureProgress({[WAREHOUSE]:items});
  const kept = items.slice(1);
  const data = {[WAREHOUSE]:kept};
  for (const [allowed,base] of [[false,versions],[true,JSON.parse(JSON.stringify(versions))],[true,{}]]) {
    const update = await warehouseUpload({data},base,allowed);
    assert.deepEqual(update.data[WAREHOUSE].items,kept);
  }
  for (const list of [[items[1],items[0],...items.slice(2)], [...kept.slice(0,-1),{...kept.at(-1),safe:true}]]) {
    const update = await warehouseUpload({data:{[WAREHOUSE]:list}},versions,true);
    assert.deepEqual(update.data[WAREHOUSE].items,list);
    assert.equal(update.data[WAREHOUSE].remove,undefined);
  }
});

const revision = "22c61440-f0d1-4bd7-b2ef-6bad3fbabb39";

test("bag updates send ranges of unchanged pieces and literal changed items only", async () => {
  const before = gear(100);
  const changed = {...before[35],refine:6,cards:[4044,4115],jewels:["g.dex.2"],safe:true};
  const addition = gear(1,100)[0];
  for (const [items,parts] of [
    [structuredClone(before),undefined],
    [before.map(item => Object.fromEntries(Object.entries(item).reverse())),undefined],
    [before.with(35,changed),[[0,35],changed,[36,64]]],
    [before.toSpliced(5,10),[[0,5],[15,85]]],
    [[...before.slice(20),...before.slice(0,20)],[[20,80],[0,20]]],
    [[addition,...before.slice(1)], [addition,[1,99]]],
    [[...before.slice(0,35),changed,...before.slice(45),addition],[[0,35],changed,[45,55],addition]],
  ]) {
    const {patch,saved} = bagDelta(before,items,revision);
    assert.equal(patch.base,revision);
    assert.equal(patch.count,items.length);
    assert.deepEqual(patch.parts,parts);
    const restored = patch.parts?.flatMap(piece => Array.isArray(piece)
      ? before.slice(piece[0],piece[0]+piece[1]) : [piece]) ?? before;
    assert.deepEqual(restored,items);
    const data = {[BAG]:{inventory:items,kafra:50}};
    const measured = await measureProgress(data);
    assert.equal(measured.bytes-saved,Buffer.byteLength(JSON.stringify({[BAG]:{...data[BAG],inventory:patch}})));
    assert.equal(measured.digest,await progressDigest({[BAG]:{inventory:restored,kafra:50}}));
  }
  assert.equal(before[35].refine,4);
});

test("bag references preserve distinct and identical duplicate UIDs without repeating an index", () => {
  const before = gear(5);
  before[1] = {...before[0],safe:true};
  before[2] = structuredClone(before[0]);
  const next = [before[1],before[2],before[0],before[3],before[4]];
  const {patch} = bagDelta(before,next,revision);
  assert.deepEqual(patch.parts,[[1,1],[0,1],[2,3]]);
});

test("missing or oversized baselines and cheaper full inventory arrays stay self-contained", () => {
  const items = gear(100);
  assert.equal(bagDelta(items,items,undefined),null);
  assert.equal(bagDelta(undefined,items,revision),null);
  assert.equal(bagDelta(items,[],revision),null);
  assert.equal(bagDelta(gear(1201),items,revision),null);
  assert.equal(bagDelta(items,gear(1201),revision),null);
  assert.equal(bagDelta(items,gear(100,200),revision),null);
  assert.equal(bagDelta(items,gear(1,200),revision),null);
});

test("coalesced changes independently reproduce the full diff, including a drop sold before upload", () => {
  const before = gear(100);
  let inventory = structuredClone(before);
  let pending;
  const storage = {setItem(key, json, edits) {
    assert.equal(key, BAG);
    pending = mergeBagChanges(pending, edits);
  }};
  const save = () => writeBag(storage, BAG, JSON.stringify({inventory}), inventory);
  for (let level = 5; level <= 9; level++) {
    editGear(inventory, inventory[3], "refine").refine = level;
    save();
  }
  assert.deepEqual(pending, [{uid:"gear-3",action:"refine"}]);
  editGear(inventory, inventory[1], "card").cards[0] = 4001;
  addGear(inventory, gear(1,101)[0]);
  addGear(inventory, gear(1,102)[0]);
  save();
  inventory = filterGear(inventory, item => !["gear-101","gear-5"].includes(item.uid), "sell");
  save();
  const verified = verifiedBagDelta(before, inventory, revision, pending, assert.fail);
  assert.deepEqual(verified, bagDelta(before, inventory, revision));
  assert.deepEqual(verified.patch.parts.filter(piece => piece.uid).map(piece => piece.uid),
    ["gear-1","gear-3","gear-102"]);
  assert.deepEqual(verifiedBagDelta(before, structuredClone(before), revision, pending, assert.fail).patch,
    {base:revision,count:100}, "canceled changes don't upload literals");
});

test("missed mutations cannot turn a changed bag into an unchanged reference", () => {
  const before = gear(30);
  for (const change of [
    bag => bag[1].jewels.push("g.agi.1"),
    bag => bag[2].cards[1] = null,
    bag => bag[3].affixes[0].value++,
    bag => bag[4].safe = true,
    bag => bag.splice(5,1),
    bag => bag.push(gear(1,105)[0]),
  ]) {
    const current = structuredClone(before);
    change(current);
    const notices = [];
    const expected = bagDelta(before, current, revision);
    assert.ok(expected.patch.parts);
    for (const edits of [undefined, [{uid:"gear-0", action:"refine"}]]) {
      assert.deepEqual(verifiedBagDelta(before,current,revision,edits,(...args) => notices.push(args)),expected);
    }
    assert.equal(notices.length,2);
    assert.ok(notices.every(([,detail]) => detail.missed.length === 1));
    assert.ok(!JSON.stringify(notices).includes("gear-"));
  }
});

test("ambiguous IDs, unknown writes, and oversized journals fall back safely", () => {
  const before = gear(10);
  before[1].uid = before[0].uid;
  const after = structuredClone(before);
  after[1].cards[0] = 4115;
  const expected = bagDelta(before,after,revision);
  const overflow = mergeBagChanges([], new Map(gear(1201).map(item => [item.uid,"sell"])));
  assert.deepEqual(overflow,[{uid:null,action:"untracked"}]);
  for (const pending of [overflow,readBagChanges([null]),readBagChanges("bad"),mergeBagChanges([],undefined),[{uid:before[1].uid,action:"card"}]]) {
    assert.deepEqual(verifiedBagDelta(before,after,revision,pending,()=>{}),expected);
  }
  assert.equal(verifiedBagDelta(undefined,after,revision,[],assert.fail),null);
  assert.equal(verifiedBagDelta(before,gear(1201),revision,[],assert.fail),null);
});

test("Kafra movements record only the affected pieces in the active bag", () => {
  const stash = {inventory:gear(1000)};
  const storage = setup(stash);
  const events = [];
  const persist = storage.setItem;
  storage.setItem = (name,json,edits) => {
    if (name === key(BAG)) events.push([...edits]);
    persist(name,json);
  };
  addGear(stash.inventory,gear(1,1000)[0]);
  storeExcess(storage,key,stash,new Set());
  assert.ok(openStorage(storage,key,new Set()).move(0,new Set([1,2])));
  assert.ok(openStorage(storage,key,new Set()).move(1,new Set([0])));
  assert.deepEqual(events,[
    [["gear-1000","overflow"]],
    [["gear-1","deposit"],["gear-2","deposit"]],
    [["gear-1000","withdraw"]],
  ]);
});

test("1,000 loose pieces plus 20 fully equipped heroes fit the patch boundary", () => {
  const heroes = Array.from({length:20}, (_,h) => ({equipped:Object.fromEntries(
    Array.from({length:10}, (_,slot) => [slot,"gear-"+(h*10+slot)]))}));
  const worn = wornGear(heroes);
  const before = gear(1200);
  const stash = {inventory:structuredClone(before)};
  const storage = setup(stash);
  assert.equal(maxBagDeltaItems,1200);
  assert.equal(bagCount(stash.inventory,worn),1000);
  assert.equal(storeExcess(storage,key,stash,worn),null);
  const last = stash.inventory.at(-1);
  last.refine++;
  const edits = [{uid:last.uid,action:"refine"}];
  const {patch} = verifiedBagDelta(before,stash.inventory,revision,edits,assert.fail);
  assert.deepEqual(patch.parts,[[0,1199],last]);
  let warnings = 0;
  assert.deepEqual(verifiedBagDelta(before,stash.inventory,revision,[],()=>warnings++).patch,patch);
  assert.equal(warnings,1);
  assert.equal(mergeBagChanges([],new Map(before.map(item=>[item.uid,"sell"]))).length,1200);
  stash.inventory.push(...gear(1,1200));
  assert.equal(storeExcess(storage,key,stash,worn).stored,1);
  assert.deepEqual(storage.read(WAREHOUSE),gear(1,1200));
  assert.equal(stash.inventory.length,1200);
});

test("a full bag withdrawal can use positions, including after a legacy limit or a lease change", async () => {
  const old = gear(5000);
  const {versions} = await measureProgress({[WAREHOUSE]:old});
  assert.equal(gearDeltaLimit({warehouseRemoval:true}),512);
  assert.equal(gearDeltaLimit({gearDeltaLimit:9999}),1200);
  assert.equal(gearDeltaLimit({gearDeltaLimit:"1200"}),512);
  for (const n of [513,1000,1200,1201]) {
    const data = {[WAREHOUSE]:old.slice(n)};
    const legacy = await warehouseUpload({data},versions,true,512);
    assert.equal(legacy.data[WAREHOUSE].items,data[WAREHOUSE]);
    const upload = await warehouseUpload({data},versions,true,1200);
    if (n <= 1200) {
      assert.deepEqual(upload.data[WAREHOUSE].remove,Array.from({length:n},(_,i)=>i));
      assert.equal(upload.data[WAREHOUSE].items,undefined);
    } else assert.equal(upload.data[WAREHOUSE].items,data[WAREHOUSE]);
    assert.equal((await measureProgress(data,versions,true,1200)).bytes, Buffer.byteLength(JSON.stringify(upload.data)));
    assert.equal((await warehouseUpload({data},versions,true,512)).data[WAREHOUSE].items,data[WAREHOUSE]);
  }
});
