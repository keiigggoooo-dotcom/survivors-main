// Opt-in live integration check. Paces joins and always uses an isolated room.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { createTownArea, TOWN_MAP, TOWN_VERSION } from "../ro-survivors-frontend-2026-12-02/standalone-town-protocol.js";
import { createTownNetwork } from "../ro-survivors-frontend-2026-12-02/standalone-town-network.js";

const total = Number(process.argv[2] ?? 200);
assert.ok(Number.isInteger(total) && total >= 2 && total <= 200, "Use between 2 and 200 test participants");
const config = JSON.parse(await readFile(new URL("../ro-survivors-frontend-2026-12-02/standalone-town-config.json", import.meta.url), "utf8"));
config.room += "-load-" + crypto.randomUUID().slice(0, 8);
const mask = new Uint8Array(await readFile(new URL("../ro-survivors-frontend-2026-12-02/assets/maps/prt_fild08/walk.bin", import.meta.url)));
const area = createTownArea({ w: 400, h: 400, mask }, 32);
const connections = [], states = [], counts = new Map(), online = new Set(), movement = new Set(), chat = new Set();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, timeout, label) {
  const deadline = Date.now() + timeout;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`${label} timed out (${online.size}/${total} online)`);
    await sleep(100);
  }
}
const started = performance.now();
const report = { participants: total };
try {
  for (let index = 0; index < total; index++) {
    const id = crypto.randomUUID();
    const point = area.nearest((area.bounds.x0 + 5 + index % 10 * 9) * area.cellSize, (area.bounds.y0 + 5 + Math.floor(index / 10) * 4) * area.cellSize);
    states[index] = { v: TOWN_VERSION, map: TOWN_MAP, id, name: `連線測試${index + 1}`, look: { job: "swordsman", gender: index % 2 ? "f" : "m", hair: 1, hairColor: 0, cloth: 0, equip: {} }, motion: { type: "stop", ...point, seq: 0, at: Date.now(), f: 192 } };
    connections.push(await createTownNetwork({
      config, id, metadata: () => states[index], area, jobs: new Set(["swordsman"]), equipment: new Set(), clientFactory: createClient,
      onPeer() {}, onLeave() {},
      onMotion(peerId) { if (peerId === states[0].id) movement.add(index); },
      onChat(message) { if (message.id === states[0].id) chat.add(index); },
      onStatus(status) { if (status === "online") online.add(index); else online.delete(index); },
      onCount(count) { counts.set(index, count); },
    }));
    if ((index + 1) % 25 === 0) console.log(JSON.stringify({ started: index + 1, online: online.size }));
    await sleep(75);
  }
  await until(() => online.size === total && [...counts.values()].filter(count => count === total).length === total, 45000, "Presence synchronization");
  report.allClientsSawAllParticipants = true;
  states[0] = { ...states[0], motion: { ...states[0].motion, type: "velocity", vx: area.speed, vy: 0, seq: 1, at: Date.now() } };
  assert.equal(await connections[0].sendMotion(states[0].motion), true);
  await until(() => movement.size === total - 1, 15000, "Movement broadcast");
  report.movementRecipients = movement.size;
  assert.equal((await connections[0].sendChat("隔離房間連線驗證")).ok, true);
  await until(() => chat.size === total - 1, 15000, "Chat broadcast");
  report.chatRecipients = chat.size;
  report.onlineAtCompletion = online.size;
  report.seconds = Math.round((performance.now() - started) / 100) / 10;
  report.ok = true;
} catch (error) {
  report.ok = false; report.error = error.message; process.exitCode = 1;
} finally {
  await Promise.allSettled(connections.map(connection => connection.close()));
  const directory = new URL("../test-results/town/", import.meta.url);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL("load-report.json", directory), JSON.stringify(report, null, 2));
}
console.log(JSON.stringify(report, null, 2));
