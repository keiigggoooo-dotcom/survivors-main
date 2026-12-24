import {gearDeltaLimit} from "./save-limits.js";
const renewMs = 25000;
// Start the local timeout at request dispatch and pause before the server's 60s limit.
const playMs = 58000;
const handoffGraceMs = 4200;
const handoffPollMs = 1200;
// After signing in or coming back from the background, sort the device out
// without a window: nothing at first, then a one-line hint, and only when it
// takes this long the dialog itself.
const quietMs = 10000;
const hintMs = 1200;
const returnRetryMs = 1200;
const reloadGapMs = 15000; // never reload in a loop
const quietReasons = ["syncBusy", "deviceOffline", "handoffWait"];

export function createCloudPlay({getClient, storageKey, label, setPlayBlocked, retry, exit, flush, confirmedImports, onLeaseChange, onFriend, onGuild, beforeReload = () => true}) {
  const dialog = document.getElementById("cloud-device");
  const again = dialog.querySelector("#cloud-device-retry");
  const leave = dialog.querySelector("#cloud-device-exit");
  const takeover = dialog.querySelector("#cloud-device-takeover");
  const key = storageKey + ":device";
  let device = sessionStorage.getItem(key);
  if (!device) {
    device = crypto.randomUUID();
    sessionStorage.setItem(key, device);
  }
  let deltaLimit = 0;
  let warehouse = false, warehouseParts = false, warehouseRemoval = false, bagDelta = false;
  let runSync = false, retainStorage = false, deferGear = false;
  let player, lease, expires = 0, nextCheck = 0, timer, pending;
  let reason;
  let channel, incoming, outgoing, waitTimer, completed;
  // arriving: the player just signed in, or the page was hidden since play was
  // last confirmed. Play then moves here without asking. seen: the player has
  // had the dialog on screen. tookOver: play just moved here. leaving: the page
  // is reloading and must not resume.
  let arriving = false, seen = false, tookOver = false, leaving = false, requestedAt = 0;
  let quietTimer, hintTimer, retryTimer;

  function transferring() {
    return Boolean(incoming || outgoing || reason === "deviceMoved");
  }

  function render() {
    if (!reason) return;
    dialog.querySelector("h2").textContent = label("deviceTitle");
    dialog.querySelector("p").textContent = label(
      flush && reason === "deviceLocked" ? "handoffOffer" : quiet() && reason === "deviceOffline" ? "syncBusy" : reason);
    again.textContent = label(reason === "deviceReload" ? "returnTitle" : "retry");
    leave.textContent = label("signOut");
    again.hidden = ["deviceMoved", "handoffSaving", "handoffWait"].includes(reason);
    again.disabled = leave.disabled = ["syncBusy", "handoffWait", "handoffSaving"].includes(reason);
    takeover.hidden = !flush || !["deviceLocked", "deviceMoved"].includes(reason);
    takeover.textContent = label("takeOver");
    again.classList.toggle("primary", takeover.hidden);
  }

  const quiet = () => dialog.classList.contains("quiet");

  // The dialog stays modal while quiet, so nothing behind it can be used until
  // the server confirms that no other device is playing.
  function setQuiet(on) {
    dialog.classList.toggle("quiet", on);
    if (on && !document.hidden) {
      hintTimer ??= setTimeout(() => dialog.classList.toggle("hint", true), hintMs);
      quietTimer ??= setTimeout(() => {
        arriving = false;
        seen = true;
        setQuiet(false);
        render();
      }, quietMs);
      // The first request often fails while a phone's network wakes up.
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        if (quiet() && reason === "deviceOffline") retry();
      }, returnRetryMs);
      return;
    }
    clearTimeout(hintTimer);
    clearTimeout(quietTimer);
    clearTimeout(retryTimer);
    hintTimer = quietTimer = undefined;
    dialog.classList.toggle("hint", false);
  }

  function block(key) {
    reason = key;
    setPlayBlocked(true);
    const hush = quietReasons.includes(key) && arriving && !seen;
    if (!hush && !document.hidden) seen = true;
    setQuiet(hush);
    if (!dialog.open) dialog.showModal();
    render();
  }

  function unblock() {
    reason = undefined;
    arriving = document.hidden;
    seen = tookOver = false;
    setQuiet(false);
    if (dialog.open) dialog.close();
    setPlayBlocked(false);
  }

  async function returnToTitle() {
    if (leaving) return;
    const current = player;
    leaving = true;
    block("syncBusy");
    const saved = await beforeReload();
    if (player !== current) return;
    if (saved) return location.reload();
    leaving = false;
    block("deviceReload");
    dialog.querySelector("p").textContent = label("notSavedHere");
  }

  // The cloud save is newer than the run on screen, and it can only load at
  // the title. Right after a switch, go there without asking.
  function reload() {
    const reloadKey = storageKey + ":device-reload";
    const last = Number(sessionStorage.getItem(reloadKey) ?? 0);
    if ((tookOver || (arriving && !seen)) && !document.hidden && Math.abs(Date.now() - last) > reloadGapMs) {
      sessionStorage.setItem(reloadKey, String(Date.now()));
      return returnToTitle();
    }
    block("deviceReload");
  }

  // Everything the player would otherwise have to tap after coming back.
  function arrive() {
    if (!player || incoming || outgoing) return;
    if (flush && ["deviceMoved", "deviceLocked", "handoffBusy"].includes(reason)) void takeOver("request");
    else if (reason === "deviceReload") reload();
    else if (lease && !valid()) lose("deviceOffline");
    else if (!valid()) block(reason ?? "deviceOffline");
  }

  function valid() {
    return Boolean(lease) && Date.now() < expires;
  }

  function lose(key) {
    clearTimeout(timer);
    lease = undefined;
    // Without an answer the same device usually gets play back within seconds.
    onLeaseChange?.(key === "deviceOffline");
    block(key);
    nextCheck = quiet() ? 0 : Date.now() + 15000;
  }

  function clearTransfer() {
    clearTimeout(waitTimer);
    incoming = outgoing = undefined;
  }

  async function signal(action, requestId, token = null) {
    const {data, error} = await getClient().rpc("ro_cloud_handoff", {
      p_action: action, p_device: device, p_request: requestId, p_lease: token,
    });
    if (error) throw error;
    return data;
  }

  // The socket is a wake-up signal. Only a fresh server claim can start play.
  async function acquire() {
    const identity = player;
    // The HTTP response and the socket notification can arrive in either order.
    completed = outgoing ?? incoming;
    clearTransfer();
    tookOver = true;
    block("syncBusy");
    await retry();
    if (identity === player && reason === "syncBusy") block("deviceOffline");
  }

  async function takeOver(action) {
    if (!player || incoming) return;
    if (action === "request") {
      if (outgoing) return;
      outgoing = crypto.randomUUID();
      requestedAt = Date.now();
    }
    const id = outgoing;
    if (!id) return;
    clearTimeout(waitTimer);
    block("handoffWait");
    try {
      const result = await signal(action, id);
      if (outgoing !== id) return;
      if (result === "available" || result === "moved") return acquire();
      if (result !== "waiting") {
        clearTransfer();
        // While quiet, check again shortly instead of reporting it.
        block(quiet() ? "deviceOffline" : result === "busy" ? "handoffBusy" : "deviceLocked");
        return;
      }
      // Right after signing in, the socket can join too late to hear that play
      // moved, so ask too. A device that stays silent is closed, asleep or
      // offline: continue from the cloud. The server keeps a restore point, and
      // that device backs up anything it had not uploaded.
      const left = requestedAt + handoffGraceMs - Date.now();
      waitTimer = setTimeout(() => {
        if (outgoing === id) void takeOver(Date.now() - requestedAt < handoffGraceMs ? "status" : "force");
      }, left > 0 ? Math.min(handoffPollMs, left) : 500);
    } catch {
      if (outgoing === id) {
        clearTransfer();
        block("deviceOffline");
      }
    }
  }

  function displaced() {
    completed = incoming;
    clearTransfer();
    lose("deviceMoved");
  }

  async function prepare(identity, id) {
    if (player !== identity || !valid() || reason || transferring() || !id) return;
    const token = lease;
    try {
      if (await signal("check", id, token) !== "ready") return;
      if (player !== identity || token !== lease || !valid() || reason || transferring()) return;
      incoming = id;
      block("handoffSaving");
      const saved = await flush();
      if (incoming !== id || player !== identity) return;
      if (!saved) {
        clearTransfer();
        if (valid() && reason === "handoffSaving") unblock();
        return;
      }
      if (token === lease && await signal("finish", id, token) === "moved") {
        if (incoming === id) displaced();
        return;
      }
    } catch {
      // A lost response may mean ownership already moved. Check before resuming.
    }
    if (incoming === id && player === identity) await acquire();
  }

  function listen(identity) {
    if (player !== identity) return;
    let joined = false;
    channel = getClient().channel("ro-play:" + identity.owner, {config: {private: true}});
    if (onGuild) channel.on("broadcast", {event: "guild"}, ({payload}) => {
      if (player === identity && valid() && !transferring()) onGuild(payload?.kind);
    });
    if (onFriend) channel.on("broadcast", {event: "friend"}, ({payload}) => {
      if (player === identity && valid() && !transferring()) onFriend(payload);
    });
    channel.on("broadcast", {event: "prepare"}, ({payload}) => {
      if (flush) void prepare(identity, payload?.request);
    }).on("broadcast", {event: "moved"}, ({payload}) => {
      if (player !== identity || !payload?.request || payload.request === completed) return;
      if (outgoing === payload.request) void acquire();
      else if (incoming === payload.request) displaced();
      else if (valid() && !transferring()) void claim().catch(() => {});
    }).subscribe(status => {
      if (player !== identity || status !== "SUBSCRIBED") return;
      if (joined && valid() && !transferring()) onGuild?.("reconnect");
      if (joined && valid() && !transferring()) void claim().catch(() => {});
      joined = true;
    });
  }

  function reset(owner) {
    leaving = false;
    clearTimeout(timer);
    clearTransfer();
    completed = undefined;
    if (channel) {
      void getClient().removeChannel(channel);
      channel = undefined;
    }
    player = owner ? {owner} : null;
    warehouse = warehouseParts = warehouseRemoval = bagDelta = runSync = retainStorage = false;
    deferGear = Boolean(owner);
    deltaLimit = 0;
    pending = lease = undefined;
    nextCheck = expires = 0;
    arriving = Boolean(owner);
    seen = tookOver = false;
    if (owner) block("syncBusy");
    else unblock();
    // Wait for the Supabase Auth callback to release its session lock.
    if (owner && (flush || onFriend || onGuild)) {
      const identity = player;
      setTimeout(() => listen(identity), 0);
    }
  }

  async function request(identity) {
    // A suspended page wakes before its overdue timer runs. Expire the lease
    // first, or that timer would discard the answer to this request.
    if (lease && !valid()) lose("deviceOffline");
    const started = Date.now();
    const previous = lease;
    try {
      const {data, error} = await getClient().rpc("ro_cloud_claim", {p_device: device, p_previous: previous ?? null});
      if (player !== identity || previous !== lease) return;
      if (error) throw error;
      if (data.locked) {
        if (flush && lease) return displaced();
        // Never from a page left open: two devices must not keep taking play
        // from each other.
        if (flush && arriving && !seen && !document.hidden) return void takeOver("request");
        return lose("deviceLocked");
      }
      if (!data.lease_id || Date.now() >= started + playMs) throw new Error("Missing or expired play lease");
      warehouse = data.warehouse === true;
      warehouseParts = warehouse && data.warehouseParts === true;
      warehouseRemoval = warehouse && data.warehouseRemoval === true;
      bagDelta = data.bagDelta === true;
      deltaLimit = gearDeltaLimit(data);
      runSync = data.run_sync === 1;
      retainStorage = warehouse && data.run_storage === 1;
      deferGear = data.defer_gear === true;
      lease = data.lease_id;
      nextCheck = started + renewMs;
      expires = started + playMs;
      if (!reason) arriving = document.hidden;
      if (lease !== previous) onLeaseChange?.();
      clearTimeout(timer);
      timer = setTimeout(() => {
        lose("deviceOffline");
        if (document.visibilityState === "visible" && navigator.onLine) retry();
      }, expires - Date.now());
      return data.head;
    } catch (error) {
      if (player === identity && previous === lease) {
        nextCheck = Date.now() + 8000;
        if (!valid()) lose("deviceOffline");
      }
      throw error;
    }
  }

  function claim() {
    if (!pending) {
      const job = request(player).finally(() => {
        if (pending === job) pending = undefined;
      });
      pending = job;
    }
    return pending;
  }

  async function commit(revision, save, manual = false, restoreRevision = null, known = {}) {
    if (!valid()) {
      lose("deviceOffline");
      throw new Error("Play lease expired");
    }
    const token = lease;
    const checkpoint = save?.format === "ro-survivors-run-v1";
    if (save && warehouse && !checkpoint) {
      const {warehouseUpload} = await import("./cloud-save-sync.js");
      save = await warehouseUpload(save, known, warehouseRemoval, deltaLimit);
    }
    if (token !== lease || !valid()) throw new Error("Play lease changed");
    const args = {p_lease: token, p_revision: revision ?? null, p_save: save};
    const replace = confirmedImports && manual && revision && !restoreRevision;
    const {data, error} = replace
      ? await getClient().rpc("ro_cloud_replace", args)
      : await getClient().rpc("ro_cloud_commit", {...args, p_manual: manual, p_restore: restoreRevision});
    if (error) throw error;
    if (token !== lease) throw new Error("Play lease changed");
    if (data.locked) {
      if (flush) displaced();
      else lose("deviceLocked");
      throw new Error("Play lease lost");
    }
    if (data.conflict) return null;
    if (checkpoint && data.full === true) {
      runSync = false;
      return data;
    }
    if (!data.revision) throw new Error("Missing save revision");
    return data;
  }

  async function release() {
    if (lease && navigator.onLine) {
      try {
        await getClient().rpc("ro_cloud_release", {p_lease: lease});
      } catch {
        // The short expiry also handles tab closure and lost connections.
      }
    }
  }

  // While the focused login field is being replaced, Escape can target the
  // document instead of the modal. Do not open game options behind it.
  window.addEventListener("keydown", event => {
    if (dialog.open && event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  dialog.oncancel = event => event.preventDefault();
  dialog.onkeydown = event => event.stopPropagation();
  again.onclick = () => {
    if (reason === "deviceReload") return returnToTitle();
    clearTransfer();
    retry();
  };
  takeover.onclick = () => takeOver("request");
  leave.onclick = exit;
  window.addEventListener("ro-lang", render);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      arriving = true;
      seen = false;
      setQuiet(quiet());
    } else {
      arrive();
      if (quiet()) setQuiet(true);
    }
  });
  return {
    reset, claim, commit, release, valid, transferring,
    separateWarehouse: () => warehouse,
    warehouseParts: () => warehouseParts,
    warehouseRemoval: () => warehouseRemoval,
    gearDeltaLimit: () => deltaLimit,
    supportsBagDelta: (...lists) => bagDelta && lists.every(list => Array.isArray(list) && list.length <= deltaLimit),
    supportsRunSync: () => valid() && runSync,
    retainStorage: () => retainStorage,
    deferGear: () => deferGear,
    saveLease: () => valid() ? lease : null,
    friendLease: () => valid() && !transferring() ? lease : null,
    due: () => Date.now() >= nextCheck,
    blocked: () => dialog.open,
    offline: () => { if (!valid()) lose("deviceOffline"); },
    ready: blockedBy => {
      if (leaving || !valid() || !reason || reason === "deviceReload" || transferring()) return;
      if (blockedBy) block(blockedBy === "connection" ? "deviceOffline" : blockedBy);
      else unblock();
    },
    reload,
  };
}
