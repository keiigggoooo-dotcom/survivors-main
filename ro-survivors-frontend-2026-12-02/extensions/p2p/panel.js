import { createRoom, MAX_PLAYERS } from "./room.js";
import { createClient } from "./client.js";
import { createTransport } from "./transport.js";
import { createRealtimeSignaler } from "./realtime.js";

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
    '<p>房主建立 4 位數房號，朋友輸入相同房號配對。</p>',
    '<small id="p2p-warning">⚠️ P2P 直連可能讓對方取得你的 IP，請只與信任的朋友連線。</small>',
    '<div class="p2p-room-code">',
    '<button id="p2p-host" class="ro-btn primary" aria-describedby="p2p-warning">建立 4 位數房間</button>',
    '<label for="p2p-code-input">房號</label><input id="p2p-code-input" class="ro-input" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="例如 1234">',
    '<button id="p2p-join" class="ro-btn" aria-describedby="p2p-warning">加入房間</button>',
    '</div>',
    '</div>',
    '<div id="p2p-exchange" hidden>',
    '<label id="p2p-output">將這串代碼傳給朋友<textarea id="p2p-code" readonly rows="3"></textarea><button class="ro-btn small" id="p2p-copy">複製連線碼</button></label>',
    '<label id="p2p-input"><span></span><textarea id="p2p-paste" rows="3" maxlength="1504" spellcheck="false" autocomplete="off"></textarea></label>',
    '<div class="actions"><button class="ro-btn primary" id="p2p-next"></button><button class="ro-btn" id="p2p-cancel">取消</button></div></div>',
    '<p id="p2p-note" aria-live="polite"></p>',
    '<div class="actions"><button class="ro-btn" id="p2p-stop" hidden></button><button class="ro-btn primary" id="p2p-done" hidden>完成</button></div>',
    '</section>',
  ].join("");
  document.body.append(dialog);
  const get = key => dialog.querySelector("#p2p-" + key);
  let room, client, pending, joining, plazaButton, disposed = false, signaler, hostCode, peerId;
  const peers = new Set();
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
    get("host").textContent = room ? "邀請下一位朋友" : "產生邀請碼";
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
  function shutdown() {
    cancel();
    const oldSignaler = signaler;
    signaler = null;
    if (oldSignaler) queueMicrotask(() => oldSignaler.close().catch(() => {}));
    const previous = client;
    client = null;
    room?.close();
    room = null;
    for (const peer of peers) peer.stop();
    peers.clear();
    previous?.close();
    get("code-input").disabled = false;
    get("host").disabled = false;
    get("join").disabled = false;
    update();
  }
  function showExchange() {
    update();
    get("output").hidden = true;
    get("input").hidden = false;
    get("input").querySelector("span").textContent = joining ? "貼上房主的邀請碼" : "貼上朋友的回應碼";
    get("next").hidden = false;
    get("next").disabled = false;
    get("next").textContent = joining ? "產生回應碼" : "連線";
  }
  async function generate(guest) {
    if (pending) return;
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
      showExchange();
      get("next").disabled = true;
      note("正在取得連線位址…");
      const code = await transport.generate(guest ? get("paste").value : undefined);
      if (pending !== transport) return;
      get("paste").value = "";
      get("code").value = code;
      get("output").hidden = false;
      get("input").hidden = get("next").hidden = guest;
      get("next").disabled = false;
      note(guest ? "請將回應碼傳回房主，並保持視窗開啟。" : "請將邀請碼傳給一位朋友，在兩分鐘內完成連線。");
    } catch (error) {
      if (transport && pending !== transport) return;
      cancel();
      note(error.message);
    }
  }
  async function createHostTransport(peer) {
    if (pending || peers.size) return;
    let transport;
    try {
      transport = createTransport({
        open(send) {
          if (pending !== transport) return;
          pending = null;
          peers.add(transport);
          if (!room) {
            room = createRoom();
            const host = room.add(m => queueMicrotask(() => local.receive(m)));
            const local = client = createClient(m => { queueMicrotask(() => host.receive(m)); return true; }, notify);
          }
          const endpoint = room.add(send);
          update();
          note("已連線。房號配對完成。");
          return endpoint;
        },
        close(reason) {
          if (pending === transport) pending = null;
          if (peers.delete(transport) && client) shutdown();
          note(reason);
          update();
        },
      });
      pending = transport;
      const code = await transport.generate();
      await signaler?.send({ type: "offer", peer, code });
      note("房間已建立，等待朋友輸入房號 " + hostCode + "。");
      update();
    } catch (error) {
      cancel();
      note(error.message);
    }
  }
  async function createGuestTransport(code) {
    let transport;
    try {
      transport = createTransport({
        open(send) {
          if (pending !== transport) return;
          pending = null;
          peers.add(transport);
          client = createClient(send, notify);
          update();
          note("已連線。房號配對完成。");
          return { receive: client.receive, drop: () => {} };
        },
        close(reason) {
          if (pending === transport) pending = null;
          if (peers.delete(transport) && client) shutdown();
          note(reason);
          update();
        },
      });
      pending = transport;
      const answer = await transport.generate(code);
      await signaler?.send({ type: "answer", peer: peerId, code: answer });
      note("已送出配對回應，等待房主連線。");
    } catch (error) {
      cancel();
      note(error.message);
    }
  }
  get("host").onclick = async () => {
    shutdown();
    hostCode = String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, "0");
    try {
      signaler = await createRealtimeSignaler(hostCode, payload => {
        if (payload.type === "join" && typeof payload.peer === "string") void createHostTransport(payload.peer);
        if (payload.type === "answer" && typeof payload.code === "string") void pending?.accept(payload.code).catch(error => note(error.message));
      });
      get("code-input").value = hostCode;
      get("code-input").disabled = true;
      get("host").disabled = true;
      get("join").disabled = true;
      note("房號 " + hostCode + "，請把房號私下傳給朋友。");
    } catch (error) {
      note(error.message);
    }
  };
  get("join").onclick = async () => {
    const code = get("code-input").value.trim();
    if (!/^\d{4}$/.test(code)) { note("請輸入 4 位數房號。"); get("code-input").focus(); return; }
    shutdown();
    peerId = crypto.randomUUID();
    try {
      signaler = await createRealtimeSignaler(code, payload => {
        if (payload.type === "offer" && payload.peer === peerId && typeof payload.code === "string") void createGuestTransport(payload.code);
      });
      get("code-input").disabled = true;
      get("host").disabled = true;
      get("join").disabled = true;
      await signaler.send({ type: "join", peer: peerId });
      note("已送出配對請求，等待房主回應。");
    } catch (error) {
      note(error.message);
    }
  };
  get("next").onclick = async () => {
    if (joining) return generate(true);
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
