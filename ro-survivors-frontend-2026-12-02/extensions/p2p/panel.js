import { createRoom, MAX_PLAYERS } from "./room.js";
import { createClient } from "./client.js";
import { createTransport } from "./transport.js";

const SUPABASE_URL = "https://cfpdporfialegbxqtmxp.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_CCPd95HUlCRFRUy5hantWA_RPnHqjcJ";

export function createPanel(entry) {
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("./panel.css", import.meta.url).href;
  document.head.append(css);
  const dialog = document.createElement("dialog");
  dialog.id = "ro-private-plaza";
  dialog.lang = "zh-Hant";
  dialog.setAttribute("aria-labelledby", "p2p-title");
  // Fixed, local markup. Codes, errors and player data never become HTML.
  dialog.innerHTML = [
    '<header class="ro-title"><strong id="p2p-title">P2P 私人廣場</strong><button type="button" aria-label="關閉" id="p2p-close">×</button></header>',
    '<section><p id="p2p-status" role="status"></p>',
    '<div id="p2p-form">',
    '<p>房主建立房號，朋友輸入相同房號即可透過 Supabase 自動連線。</p>',
    '<small id="p2p-warning">⚠️ P2P 直連可能讓對方取得你的 IP，請只與信任的朋友連線。</small>',
    '<label id="p2p-host-room">房號（4 位數字）<input id="p2p-room-host-input" type="text" inputmode="numeric" maxlength="4" autocomplete="off" pattern="[0-9]{4}" /></label>',
    '<div class="actions"><button id="p2p-host" class="ro-btn primary" aria-describedby="p2p-warning">建立房間</button><button id="p2p-join" class="ro-btn" aria-describedby="p2p-warning">加入朋友房間</button></div>',
    '</div>',
    '<div id="p2p-exchange" hidden>',
    '<label id="p2p-output">房號 <strong id="p2p-room-number"></strong><button class="ro-btn small" id="p2p-copy-room">複製房號</button></label>',
    '<label id="p2p-code-block" hidden>將這串代碼傳給朋友<textarea id="p2p-code" readonly rows="3"></textarea><button class="ro-btn small" id="p2p-copy">複製連線碼</button></label>',
    '<label id="p2p-join-room">加入房號（4 位數字）<input id="p2p-room-join-input" type="text" inputmode="numeric" maxlength="4" autocomplete="off" pattern="[0-9]{4}" /></label>',
    '<label id="p2p-input" hidden><span></span><textarea id="p2p-paste" rows="3" maxlength="1504" spellcheck="false" autocomplete="off"></textarea></label>',
    '<div class="actions"><button class="ro-btn primary" id="p2p-next"></button><button class="ro-btn" id="p2p-cancel">取消</button></div></div>',
    '<p id="p2p-note" aria-live="polite"></p>',
    '<div class="actions"><button class="ro-btn" id="p2p-stop" hidden></button><button class="ro-btn primary" id="p2p-done" hidden>完成</button></div>',
    '</section>',
  ].join("");
  document.body.append(dialog);
  const get = key => dialog.querySelector("#p2p-" + key);
  let room, client, pending, joining, plazaButton, disposed = false;
  let realtimeClient, realtimeChannel, realtimeRole = null, hostOffer = null, realtimeOfferHostId = null;
  const hostSessionId = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  const guestSessionId = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  const pendingGuests = new Set();
  let handledOffer = null;
  const peers = new Set();
  const randomRoomNumber = () => String(Math.floor(Math.random() * 10000)).padStart(4, "0");
  const validRoomNumber = value => /^\d{4}$/.test(value);
  get("room-host-input").value = randomRoomNumber();
  const note = text => { get("note").textContent = text; };
  const notify = text => { note(text); if (!dialog.open) dialog.showModal(); };
  function update() {
    const title = room ? "房主 · 已連線 " + peers.size + " 位朋友" : client ? "已加入私人廣場" : "P2P 私人廣場";
    entry.textContent = title;
    if (plazaButton) plazaButton.textContent = client ? (room ? "管理房間" : "離開房間") : "房間已關閉";
    const hint = plazaButton ? "點選朋友即可邀請組隊。" : "按「完成」，再從首頁開始遊戲，進入噴泉廣場。";
    get("status").textContent = client ? title + "。" + hint + "房主要保持分頁開啟。"
      : plazaButton ? "私人廣場已中斷，請回首頁重新連線。" : `私人廣場最多 ${MAX_PLAYERS} 人（含房主）`;
    get("form").hidden = !!pending || !!joining || (client ? !room || peers.size >= MAX_PLAYERS - 1 : !!plazaButton);
    get("join").hidden = !!room;
    get("host").textContent = room ? "邀請下一位朋友" : "建立房間";
    get("exchange").hidden = !pending && !joining;
    get("stop").hidden = !client;
    get("stop").textContent = room ? "結束房間" : "離開房間";
    get("done").hidden = !client || !!pending || joining;
  }
  function clear() {
    get("paste").value = get("code").value = "";
    joining = false;
  }
  function cancel() {
    const old = pending;
    pending = null;
    old?.stop();
    clear();
    update();
  }
  async function shutdown() {
    cancel();
    if (realtimeChannel && realtimeClient) await realtimeClient.removeChannel(realtimeChannel);
    realtimeChannel = null;
    realtimeRole = null;
    const previous = client;
    client = null;
    room?.close();
    room = null;
    for (const peer of peers) peer.stop();
    peers.clear();
    previous?.close();
    update();
  }
  function showExchange(automatic = false) {
    update();
    get("output").hidden = true;
    get("join-room").hidden = !joining;
    get("code-block").hidden = true;
    get("input").hidden = true;
    get("input").querySelector("span").textContent = joining ? "貼上房主的邀請碼" : "貼上朋友的回應碼";
    get("next").hidden = automatic;
    get("next").disabled = false;
    get("next").textContent = joining ? "加入房間" : "連線";
  }
  async function broadcastSignal(payload) {
    if (!realtimeChannel) return false;
    return (await realtimeChannel.send({ type: "broadcast", event: "p2p", payload })) !== "timed out";
  }
  async function acceptRealtimeAnswer(answer, target) {
    if (target !== hostSessionId || !pending) return;
    try {
      await pending.accept(answer);
    } catch (error) {
      note(error.message);
    }
  }
  async function joinFromRealtimeOffer(offer, target) {
    if (target !== guestSessionId || handledOffer === offer) return;
    handledOffer = offer;
    await generate(true, offer, true);
  }
  function realtimeHandler(payload) {
    if (!payload || typeof payload !== "object") return;
    if (realtimeRole === "host") {
      if (payload.type === "join" && payload.guestId) {
        pendingGuests.add(payload.guestId);
        if (hostOffer) void broadcastSignal({ type: "offer", code: hostOffer, target: payload.guestId, hostId: hostSessionId });
      } else if (payload.type === "answer" && payload.target === hostSessionId) {
        void acceptRealtimeAnswer(payload.code, payload.target);
      }
    } else if (realtimeRole === "guest" && payload.type === "offer" && payload.target === guestSessionId) {
      realtimeOfferHostId = payload.hostId;
      void joinFromRealtimeOffer(payload.code, payload.target);
    }
  }
  async function openRealtime(roomNumber, role) {
    if (!realtimeClient) {
      const { createClient: createSupabaseClient } = await import("../../vendor/supabase-client.js");
      realtimeClient = createSupabaseClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        realtime: { heartbeatIntervalMs: 20000 },
      });
    }
    if (realtimeChannel) await realtimeClient.removeChannel(realtimeChannel);
    realtimeRole = role;
    realtimeChannel = realtimeClient.channel(`p2p-room:${roomNumber}`, { config: { broadcast: { ack: true, self: false } } });
    realtimeChannel.on("broadcast", { event: "p2p" }, ({ payload }) => realtimeHandler(payload));
    await new Promise((resolve, reject) => {
      realtimeChannel.subscribe(status => {
        if (status === "SUBSCRIBED") resolve();
        else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) reject(Error("無法連線房號頻道，請檢查網路或 Supabase 設定。"));
      });
    });
  }
  async function generate(guest, offerCode = null, automatic = false) {
    if (pending) return;
    const roomNumber = (guest ? get("room-join-input").value : get("room-host-input").value).trim();
    if (!validRoomNumber(roomNumber)) {
      note("房號格式不符：請輸入剛好 4 位數字（例如 0042 或 9999）。");
      (guest ? get("room-join-input") : get("room-host-input")).focus();
      return;
    }
    let transport;
    try {
      if (!globalThis.RTCPeerConnection || !crypto.subtle) throw Error("請使用支援 WebRTC 的瀏覽器，並透過 HTTPS 或本機開啟。");
      transport = createTransport({
        open(send) {
          if (pending !== transport) return;
          pending = null;
          peers.add(transport);
          let endpoint;
          if (guest) {
            client = createClient(send, notify);
            endpoint = { receive: client.receive, drop: () => {} };
          } else {
            if (!room) {
              room = createRoom();
              const host = room.add(m => queueMicrotask(() => local.receive(m)));
              const local = client = createClient(m => { queueMicrotask(() => host.receive(m)); return true; }, notify);
            }
            endpoint = room.add(send);
          }
          clear();
          update();
          note("已連線。可以關閉視窗，連線會保留。");
          return endpoint;
        },
        close(reason) {
          if (pending === transport) {
            pending = null;
            clear();
          } else if (peers.delete(transport) && guest && client) {
            shutdown();
            if (!disposed && plazaButton) notify(reason);
          }
          note(reason);
          update();
        },
      });
      pending = transport;
      showExchange(automatic);
      get("next").disabled = automatic;
      note("正在取得連線位址…");
      const code = await transport.generate(guest ? (automatic ? offerCode : get("paste").value) : undefined, roomNumber);
      if (pending !== transport) return;
      get("paste").value = "";
      get("code").value = code;
      get("room-number").textContent = roomNumber;
      get("output").hidden = false;
      get("code-block").hidden = true;
      get("input").hidden = true;
      get("next").hidden = automatic;
      get("next").disabled = false;
      if (automatic && realtimeChannel) {
        if (guest) {
          await broadcastSignal({ type: "answer", code, target: realtimeOfferHostId, guestId: guestSessionId });
          note("已自動回傳回應碼，正在等待房主連線。");
        } else {
          hostOffer = code;
          for (const guestId of pendingGuests) {
            await broadcastSignal({ type: "offer", code, target: guestId, hostId: hostSessionId });
          }
          note("房號已建立，朋友加入後會自動交換連線碼。");
        }
      } else {
        note(guest ? "請將回應碼傳回房主，並保持視窗開啟。" : "請將邀請碼傳給一位朋友，在兩分鐘內完成連線。");
      }
    } catch (error) {
      if (transport && pending !== transport) return;
      cancel();
      note(error.message);
    }
  }
  get("host").onclick = async () => {
    const roomNumber = get("room-host-input").value.trim();
    if (!validRoomNumber(roomNumber)) {
      note("房號格式不符：請輸入剛好 4 位數字（例如 0042 或 9999）。");
      get("room-host-input").focus();
      return;
    }
    try {
      await openRealtime(roomNumber, "host");
      await generate(false, null, true);
    } catch (error) {
      note(error.message);
    }
  };
  get("join").onclick = () => {
    joining = true; note(""); showExchange(); get("room-join-input").focus();
  };
  get("next").onclick = async () => {
    if (joining) {
      const roomNumber = get("room-join-input").value.trim();
      if (!validRoomNumber(roomNumber)) {
        note("房號格式不符：請輸入剛好 4 位數字（例如 0042 或 9999）。");
        get("room-join-input").focus();
        return;
      }
      try {
        await openRealtime(roomNumber, "guest");
        get("next").disabled = true;
        note("已加入房號頻道，正在等待房主連線碼…");
        await broadcastSignal({ type: "join", guestId: guestSessionId });
      } catch (error) { note(error.message); }
      return;
    }
    const current = pending;
    get("next").disabled = true;
    note("等待連線…");
    try { await current.accept(get("paste").value); }
    catch (error) { if (current === pending) { note(error.message); get("next").disabled = false; } }
  };
  get("copy").onclick = async () => {
    try { await navigator.clipboard.writeText(get("code").value); note("已複製。請私下傳送，等待連線時保持視窗開啟。"); }
    catch { get("code").select(); note("請手動複製已選取的代碼。"); }
  };
  get("copy-room").onclick = async () => {
    try { await navigator.clipboard.writeText(get("room-number").textContent); note("已複製房號。"); }
    catch { note("請手動複製顯示的房號。"); }
  };
  get("cancel").onclick = () => { cancel(); note(""); };
  get("close").onclick = get("done").onclick = () => dialog.close();
  get("stop").onclick = () => { shutdown(); dialog.close(); };
  dialog.onclose = () => { if (!dialog.open) cancel(); };
  dialog.onkeydown = dialog.onkeyup = e => e.stopPropagation();
  const open = () => {
    note(""); update(); dialog.showModal();
  };
  window.addEventListener("pagehide", shutdown);
  return {
    open,
    attach(usePlaza) {
      if (!client) return;
      client.attach(usePlaza);
      plazaButton = document.createElement("button");
      plazaButton.className = "ro-btn small";
      plazaButton.id = "p2p-room";
      plazaButton.onclick = open;
      document.getElementById("lobby-place").append(plazaButton);
      update();
      return () => { cancel(); dialog.close(); plazaButton.remove(); plazaButton = null; update(); };
    },
    destroy() {
      disposed = true;
      window.removeEventListener("pagehide", shutdown);
      shutdown(); dialog.remove(); css.remove();
    },
  };
}
