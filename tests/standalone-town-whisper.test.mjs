import test from "node:test";
import assert from "node:assert/strict";
import { createWhisperIdentity, createWhisperTransport } from "../ro-survivors-frontend-2026-12-02/standalone-town-whisper.js";

const [alice, bob, eve] = await Promise.all([createWhisperIdentity(), createWhisperIdentity(), createWhisperIdentity()]);
const [a, b, e] = [alice.id, bob.id, eve.id];
const room = "whisper-unit-test";
const message = () => ({ from: a, to: b, messageId: crypto.randomUUID(), kind: "message" });
const peers = new Map([[a, { id: a, name: "甲", whisperKey: alice.publicKey }], [b, { id: b, name: "乙", whisperKey: bob.publicKey }], [e, { id: e, name: "丙", whisperKey: eve.publicKey }]]);

test("a third player cannot decrypt a copied whisper, change its recipient, impersonate its sender or move it to another room", async () => {
  const packet = await alice.seal(bob.publicKey, message(), room, "只有乙能讀的密語🗨️");
  assert.equal(await bob.open(alice.publicKey, packet, room), "只有乙能讀的密語🗨️");
  assert.ok(!JSON.stringify(packet).includes("只有乙"));
  await assert.rejects(eve.open(alice.publicKey, packet, room));
  await assert.rejects(bob.open(alice.publicKey, { ...packet, to: e }, room));
  await assert.rejects(bob.open(alice.publicKey, packet, "different-room"));
  await assert.rejects(eve.seal(bob.publicKey, message(), room, "冒充甲"));
  await assert.rejects(alice.seal(eve.publicKey, message(), room, "偷換乙的公鑰"));
  await assert.rejects(bob.open(alice.publicKey, { ...packet, body: "bad" }, room));
});

test("private delivery waits for a decryptable recipient acknowledgement and duplicate packets render once", async () => {
  const inboxes = new Map(), messages = [], wire = [];
  const make = (id, identity) => createWhisperTransport({ id, room, identity, getPeer: peerId => peers.get(peerId), online: () => true,
    sendInbox: async (to, packet) => { wire.push(packet); queueMicrotask(() => { void inboxes.get(to)?.receive(packet); }); return true; },
    onWhisper: value => messages.push({ recipient: id, ...value }),
  });
  const left = make(a, alice), right = make(b, bob), third = make(e, eve);
  inboxes.set(a, left); inboxes.set(b, right); inboxes.set(e, third);
  assert.deepEqual(await left.send(peers.get(b), "指定給乙"), { ok: true });
  assert.deepEqual(messages.map(value => [value.recipient, value.id, value.text]), [[b, a, "指定給乙"]]);
  const original = wire.find(value => value.kind === "message");
  await right.receive(original);
  await third.receive(original);
  assert.equal(messages.length, 1);
  right.close();
  const reconnected = make(b, bob);
  inboxes.set(b, reconnected);
  await reconnected.receive(original);
  assert.equal(messages.length, 1, "a reconnect with the same in-memory identity must not replay a delivered message");
  assert.ok(wire.some(value => value.kind === "ack" && value.from === b && value.to === a));
  for (const transport of [left, right, third, reconnected]) transport.close();
});

test("forged acknowledgements cannot produce a false delivered state, and disconnect settles pending sends", async () => {
  let sent;
  const transport = createWhisperTransport({ id: a, room, identity: alice, getPeer: peerId => peers.get(peerId), online: () => true, timeout: 150,
    sendInbox: async (_to, packet) => { sent = packet; return true; }, onWhisper() {},
  });
  const delivery = transport.send(peers.get(b), "等待乙確認");
  while (!sent) await new Promise(resolve => setTimeout(resolve, 1));
  const forged = await eve.seal(alice.publicKey, { from: e, to: a, messageId: sent.messageId, kind: "ack" }, room);
  await transport.receive({ ...forged, from: b });
  assert.deepEqual(await delivery, { ok: false, reason: "timeout" });
  sent = null;
  const interrupted = transport.send(peers.get(b), "中途離線");
  while (!sent) await new Promise(resolve => setTimeout(resolve, 1));
  transport.disconnect();
  assert.deepEqual(await interrupted, { ok: false, reason: "offline" });
  assert.deepEqual(await transport.send({ id: b }, "舊版玩家"), { ok: false, reason: "unsupported" });
  transport.close();
});

test("party invitations and replies are encrypted, recipient-bound, replay-safe and separate from chat", async () => {
  const inboxes=new Map(),invites=[],messages=[],wire=[];
  const make=(id,identity)=>createWhisperTransport({id,room,identity,getPeer:key=>peers.get(key),online:()=>true,
    sendInbox:async(to,packet)=>{wire.push(packet);queueMicrotask(()=>void inboxes.get(to)?.receive(packet));return true;},
    onWhisper:value=>messages.push(value),onParty:value=>invites.push({recipient:id,...value})});
  const left=make(a,alice),right=make(b,bob),third=make(e,eve);
  inboxes.set(a,left);inboxes.set(b,right);inboxes.set(e,third);
  const data={type:"invite",inviteId:crypto.randomUUID(),code:"ABC234",expiresAt:Date.now()+60000};
  assert.deepEqual(await left.send(peers.get(b),data,"party"),{ok:true});
  assert.deepEqual(invites.map(({recipient,id,data})=>({recipient,id,data})),[{recipient:b,id:a,data}]);
  const original=wire.find(packet=>packet.kind==='party');
  assert.ok(!JSON.stringify(wire).includes(data.code));
  await third.receive(original);await right.receive(original);
  await right.receive({...original,kind:'message'});
  assert.equal(invites.length,1);assert.equal(messages.length,0);
  assert.deepEqual(await right.send(peers.get(a),{type:'reply',inviteId:data.inviteId,status:'accepted'},'party'),{ok:true});
  assert.equal(invites[1].recipient,a);assert.equal(invites[1].data.status,'accepted');
  assert.deepEqual(await left.send(peers.get(b),{...data,code:'../bad'},'party'),{ok:false,reason:'invalid'});
  for(const transport of [left,right,third])transport.close();
});
