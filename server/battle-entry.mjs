// Single battle process, shared by the two hunts, PK and guild war. No client
// address, device proof, account seat or access token is part of a public view.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pkNetwork } from "./pk-arena.mjs";

const HOLD = 60_000;
const opaque = () => randomBytes(24).toString("base64url");
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const denied = error => ({ error });

function deviceSecret(path) {
  if (!path) return randomBytes(32);
  try { writeFileSync(path, randomBytes(32), { flag:"wx", mode:0o600, flush:true }); }
  catch (error) { if (error.code !== "EEXIST") throw error; }
  const secret = readFileSync(path);
  if (secret.length !== 32) throw Error("Invalid battle device key");
  return secret;
}

export function battleEntryFromEnv(env) {
  if (env.BATTLE_ENTRY === "off" || (env.NODE_ENV !== "production" && env.BATTLE_ENTRY !== "on")) return null;
  const sitekey = env.BATTLE_TURNSTILE_SITE_KEY, secret = env.BATTLE_TURNSTILE_SECRET;
  if (!!sitekey !== !!secret) throw Error("Configure both battle Turnstile keys");
  const url = env.GUILD_WAR_SUPABASE_URL, key = env.GUILD_WAR_PUBLIC_KEY;
  if (!!url !== !!key || url && (new URL(url).protocol !== "https:" || !key.startsWith("sb_publishable_")))
    throw Error("Invalid battle account service");
  return {
    secret: deviceSecret(env.BATTLE_DEVICE_KEY_FILE),
    redeem: url && (async token => {
      const res = await fetch(new URL("/rest/v1/rpc/ro_redeem_battle_pass", url), {
        method:"POST", redirect:"error", signal:AbortSignal.timeout(5000),
        headers:{ "content-type":"application/json", apikey:key }, body:JSON.stringify({p_token:token}),
      });
      if (!res.ok) throw Error("Account service unavailable");
      return res.status === 204 ? null : res.json();
    }),
    sitekey,
    verify: secret && (async (proof, ip, origin) => {
      const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method:"POST", redirect:"error", signal:AbortSignal.timeout(6000),
        body:new URLSearchParams({secret,response:proof,remoteip:ip}),
      });
      if (!res.ok) return false;
      const result = await res.json();
      return result.success === true && result.action === "battle_entry" && result.hostname === new URL(origin).hostname;
    }),
  };
}

export function createBattleEntry({secret = randomBytes(32), sitekey, verify, redeem, now = Date.now}) {
  const seats = new Map(), devices = new Map(), accounts = new Map(), networks = new Map();
  const sign = value => createHmac("sha256", secret).update(value).digest("base64url");
  function device() {
    const id = opaque();
    return id + "." + sign("device:" + id);
  }
  function readDevice(value) {
    if (typeof value !== "string" || !/^[\w-]{32}\.[\w-]{43}$/.test(value)) return null;
    const id = value.slice(0, 32);
    return timingSafeEqual(Buffer.from(sign("device:" + id)), Buffer.from(value.slice(33))) ? id : null;
  }
  function drop(seat) {
    if (!seat || !seats.delete(seat.token)) return;
    devices.delete(seat.device);
    if (seat.account) accounts.delete(seat.account);
    const group = networks.get(seat.net);
    group.delete(seat);
    if (!group.size) networks.delete(seat.net);
  }
  function alive(seat) {
    if (!seat) return false;
    if (seat.socket || seat.until > now()) return true;
    drop(seat);
    return false;
  }
  function sweep() { for (const seat of seats.values()) alive(seat); }
  function lookup(token, mode, ip) {
    const seat = seats.get(token);
    return alive(seat) && seat.mode === mode && seat.net === pkNetwork(ip) ? seat : null;
  }
  // A player who already left does not wait for a dead transport to time out.
  // Close it with the seat, so nobody can keep fighting without one.
  function taken(seat) {
    if (!alive(seat)) return false;
    if (!seat.released) return true;
    const {socket} = seat;
    drop(seat);
    socket?.terminate();
    return false;
  }
  function conflict(id, account, net, fingerprint) {
    if (taken(devices.get(id))) return "battle_device";
    if (account && taken(accounts.get(account))) return "battle_account";
    const others = [...(networks.get(net) ?? [])].filter(taken);
    if (others.length >= 2 || others.some(s => s.fingerprint === fingerprint)) return "battle_verify";
    return null;
  }
  async function enter(value, ip, origin, currentEvent) {
    const {mode, fingerprint, proof, pass} = value;
    const id = readDevice(value.device), net = pkNetwork(ip);
    if (!id) return denied("battle_invalid_device");
    if (!net || !["world","dungeon","pk","guild"].includes(mode) ||
        typeof fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(fingerprint)) return denied("bad_request");
    let verified = false, account = null;
    const challenge = () => sitekey && verify
      ? {error:"battle_verify",sitekey} : denied("battle_limit");
    const check = conflict(id, null, net, fingerprint);
    if (check === "battle_verify") {
      if (!proof || !verify) return challenge();
      if (!origin || typeof proof !== "string" || proof.length > 2048 || !await verify(proof,ip,origin))
        return denied("battle_failed");
      verified = true;
    } else if (check) return denied(check);
    // Guild war already has a mandatory single-use membership pass. Its
    // verified account is bound atomically when the roster is admitted.
    if (pass != null) {
      if (!redeem || mode === "guild" || typeof pass !== "string" || !uuid.test(pass)) return denied("battle_login");
      account = await redeem(pass);
      if (typeof account !== "string" || !uuid.test(account)) return denied("battle_login");
    }
    // Recheck after the last await. Simultaneous tickets cannot both win.
    const busy = conflict(id, account, net, fingerprint);
    if (busy === "battle_verify") { if (!verified) return challenge(); }
    else if (busy) return denied(busy);
    if (seats.size >= 12000) return denied("capacity");
    const hunt = mode === "world" || mode === "dungeon";
    const event = hunt ? currentEvent(mode) : null;
    if (hunt && (!event || value.eventId != null && value.eventId !== event.id ||
        value.boss != null && value.boss !== event.boss)) return denied("battle_closed");
    const token = opaque();
    const seat = {mode, token, account, device:id, net, fingerprint, until:now()+HOLD};
    if (event) {
      seat.eventId = event.id;
      seat.boss = event.boss;
      seat.pid = sign(account ? "account:"+account : "guest:"+id).slice(0,32);
      seat.run = randomBytes(12).toString("hex");
    }
    seats.set(token,seat);
    devices.set(id,seat);
    if (account) accounts.set(account,seat);
    if (!networks.has(net)) networks.set(net,new Set());
    networks.get(net).add(seat);
    return {entry:token, ...event ? {pid:seat.pid, run:seat.run, eventId:event.id} : {}};
  }
  // A guild can spend two minutes assembling before requesting its membership
  // passes. Only this waiting connection may turn the reservation into a seat.
  function waitForGuild(socket, token, ip, until) {
    const seat = lookup(token,"guild",ip);
    if (!seat || seat.socket || seat.waiting || seat.joined) return false;
    seat.waiting = socket;
    seat.until = until + 15_000;
    socket.once("close", () => { if (seat.waiting === socket) drop(seat); });
    return true;
  }
  function holdReady(token, ip, member) {
    const seat = lookup(token,"dungeon",ip);
    if (seat && seat.member === member) seat.until = now() + HOLD;
  }
  // Reusing a ticket cannot spawn a second live transport. Bind the PK
  // reconnect token and the authoritative guild identity on first use.
  // A player whose network dropped can be back before the old transport is
  // known to be dead. The guild war and world boss then retire that transport.
  function attach(socket, token, mode, ip, identity) {
    const seat = lookup(token,mode,ip);
    const returning = ["guild","world"].includes(mode) && seat?.joined && !seat.released && seat.identity === identity;
    if (!seat || !identity || seat.socket && !returning || seat.waiting && seat.waiting !== socket || seat.identity && seat.identity !== identity) return "battle_expired";
    if (mode === "guild") {
      const other = accounts.get(identity);
      if (other !== seat && taken(other)) return "battle_account";
      accounts.set(identity,seat);
      seat.account = identity;
    }
    if (mode === "world" && seat.pid !== identity) return "battle_expired";
    seat.waiting = null;
    seat.identity = identity;
    seat.socket = socket;
    socket.once("close", code => {
      if (seat.socket !== socket) return;
      seat.socket = null;
      if (!seat.joined || seat.released || mode !== "world" && (code === 1000 || code === 1008)) drop(seat);
      else seat.until = now() + HOLD;
    });
    return null;
  }
  function joined(token) {
    const seat = seats.get(token);
    if (seat) seat.joined = true;
  }
  function report(value, mode, ip, {final = false, claim = false, boss} = {}) {
    const seat = lookup(value.entry,mode,ip);
    if (!seat || seat.pid !== value.id || seat.eventId !== value.eventId || (!claim && seat.boss !== boss) ||
        (value.run ?? value.trackRun ?? value.liveRun) !== seat.run ||
        (mode === "world" && (!seat.joined || !seat.socket && !final))) return false;
    if (mode === "dungeon") {
      // A lobby reservation alone is not participation. A live heartbeat
      // counts for support players even if they have not dealt any damage.
      if (claim && !seat.joined) return false;
      if (!final && !claim && (value.run || value.liveRun)) seat.joined = true;
      seat.until = now() + HOLD;
    }
    return true;
  }
  function release(token, ip) {
    const seat = seats.get(token);
    if (!seat || seat.net !== pkNetwork(ip)) return;
    if (!seat.socket) drop(seat);
    else if (seat.mode === "world" || seat.mode === "guild") seat.released = true;
  }
  return {device, enter, waitForGuild, holdReady, attach, joined, release, lookup, report, sweep, accountsEnabled:!!redeem};
}
