// Calls to the PK arena at the south gate: shortly before it opens, when it opens, after a
// guild war and before it closes. A few set moments bring more players together than an
// open door does. The service says when they are, so a change in the back end counts here too.
import { uiText } from "../../standalone-ui-text.js";
import { clockText, closingText } from "./hours.js";

const MINUTE = 60000, SOON = 10 * MINUTE, LAST = 30 * MINUTE, CHECK = 5 * MINUTE;
// The guild war shows its result first, in the same panel.
const AFTER_WAR = 15000;
// A sleeping tab wakes up late. Old news is no news.
const STALE = 90000;

// The moments ahead, the nearest one first: [{kind, wait}] in milliseconds.
export function pkCalls({ hours, war = null }) {
  const calls = [], add = (kind, wait) => { if (wait > 0) calls.push({ kind, wait }); };
  if (hours && !hours.open) { add("soon", hours.left - SOON); add("open", hours.left); }
  else {
    const over = war === null ? Infinity : war + AFTER_WAR, left = hours?.left ?? Infinity, last = left - LAST;
    // The last half hour often starts when a guild war is over: one call for both.
    const both = Math.abs(over - last) <= MINUTE;
    if (left !== Infinity) add(both ? "warLast" : "last", both ? over : last);
    if (!both && over < left) add("war", over);
  }
  return calls.sort((a, b) => a.wait - b.wait);
}
// status: from this very moment. Nothing to say when the hours have changed since.
export function pkCall(kind, { hours, players = 0 }) {
  const crowd = players > 0 ? uiText("目前 {0} 人在場內，", players) : "";
  const signUp = crowd + uiText("找 PK 場管理員報名") + closingText(hours);
  if (kind === "soon") return hours?.open === false ? [uiText("PK 場快開放了"), uiText("公開場 {0} 開放，剩 {1} 分鐘", clockText(hours.from), Math.max(1, Math.round(hours.left / MINUTE)))] : null;
  if (hours?.open === false) return null;
  if (kind === "open") return [uiText("PK 場開放了"), signUp];
  if (kind === "war") return [uiText("公會戰結束，PK 場集合"), signUp];
  return [uiText(kind === "warLast" ? "公會戰結束，PK 場最後半小時" : "PK 場最後半小時"), signUp];
}

export function mountNews({ announce, load, random = Math.random, now = Date.now }) {
  let timer = null, closed = false;
  async function look(due) {
    let status = null;
    try { status = await load(); } catch { /* closed, being updated or out of reach: look again later */ }
    if (closed) return;
    const words = status && due && now() - due.at < STALE ? pkCall(due.kind, status) : null;
    if (words) announce(...words);
    const next = status && pkCalls(status)[0], soon = next?.wait <= CHECK;
    // Not everybody at the gate asks in the same second.
    const wait = (soon ? next.wait : CHECK) + random() * 3000;
    timer = setTimeout(look, wait, soon ? { kind: next.kind, at: now() + wait } : null);
  }
  void look(null);
  return () => { closed = true; clearTimeout(timer); };
}
