import { createRoom, MAX_PLAYERS } from "./room.js";
import { createClient } from "./client.js";
import { createTransport } from "./transport.js";
import { uiText } from "../../standalone-ui-text.js";
import { createRealtimeSignaler } from "./realtime.js";

export function createPanel(entry) {
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("./panel.css", import.meta.url).href;
  document.head.append(css);
  const dialog = document.createElement("dialog");
  dialog.id = "ro-private-plaza";
  dialog.setAttribute("aria-labelledby", "p2p-title");
  // Fixed, local markup. Codes, errors and player data never become HTML.
  dialog.innerHTML = [
    '<header class="ro-title"><strong id="p2p-title" data-text="P2P 私人廣場"></strong><button type="button" data-label="關閉" id="p2p-close">×</button></header>',
    '<section><p id="p2p-status" role="status"></p>',
    '<div id="p2p-form">',
    '<p data-text="房主建立 4 位數房號，朋友輸入相同房號配對。"></p>',
    '<small id="p2p-warning" data-text="⚠️ P2P 直連可能讓對方取得你的 IP，請只與信任的朋友連線。"></small>',
    '<div class="p2p-room-code">',
    '<button id="p2p-host" class="ro-btn primary" aria-describedby="p2p-warning" data-text="建立 4 位數房間"></button>',
    '<label for="p2p-code-input" data-text="房號"></label><input id="p2p-code-input" class="ro-input" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="1234">',
    '<button id="p2p-join" class="ro-btn" aria-describedby="p2p-warning" data-text="加入房間"></button>',
    '</div>',
    '<div id="p2p-info" hidden class="p2p-info">',
    '<p id="p2p-info-text"></p>',
    '<button class="ro-btn small" id="p2p-copy-room" data-text="複製房號"></button>',
    '</div>',
    '</div>',
    '<p id="p2p-note" aria-live="polite"></p>',
    '<div class="actions"><button class="ro-btn" id="p2p-reset" data-text="離開／重設房間" hidden></button></div>',
    '</section>',
  ].join("");
  document.body.append(dialog);
  const get = key => dialog.querySelector("#p2p-" + key);
  let room, client, pending, joining, plazaButton, disposed = false, signaler, hostCode, peerId;
  const peers = new Set();
  const note = text => { get("note").textContent = text; };
  const notify = text => { note(text); if (!dialog.open) dialog.showModal(); };
  // Labels in the markup name their source text, so a language change only has
  // to look them up again. The live parts are written by update().
  function translate() {
    for (const node of dialog.querySelectorAll("[data-text]")) node.textContent = uiText(node.dataset.text);
    for (const node of dialog.querySelectorAll("[data-label]")) node.setAttribute("aria-label", uiText(node.dataset.label));
    update();
  }
  function update() {
    const title = room ? uiText("房主 · 已連線 {0} 位朋友",peers.size) : client ? uiText("已加入私人廣場") : uiText("P2P 私人廣場");
    entry.textContent = title;
    if (plazaButton) plazaButton.textContent = client ? (room ? uiText("管理房間") : uiText("離開房間")) : uiText("房間已關閉");
    
    get("form").hidden = !!client;
    get("info").hidden = !client;
    get("reset").hidden = !client;
    
    if (client) {
      get("info-text").textContent = hostCode ? uiText("房主已開房：{0}（等待朋友加入）", hostCode) : uiText("已加入房間");
    }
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
    get("input").querySelector("span").textContent = joining ? uiText("貼上房主的邀請碼") : uiText("貼上朋友的回應碼");
    get("next").hidden = false;
    get("next").disabled = false;
    get("next").textContent = joining ? uiText("產生回應碼") : uiText("連線");
  }
  async function generate(guest) {
    if (pending) return;
    let transport;
    try {
      if (!globalThis.RTCPeerConnection || !crypto.subtle) throw Error(uiText("請使用支援 WebRTC 的瀏覽器，並透過 HTTPS 或本機開啟。"));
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
          note(uiText("已連線。可以關閉視窗，連線會保留。"));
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
      note(uiText("正在取得連線位址…"));
      const code = await transport.generate(guest ? get("paste").value : undefined);
      if (pending !== transport) return;
      get("paste").value = "";
      get("code").value = code;
      get("output").hidden = false;
      get("input").hidden = get("next").hidden = guest;
      get("next").disabled = false;
      note(guest ? uiText("請將回應碼傳回房主，並保持視窗開啟。") : uiText("請將邀請碼傳給一位朋友，在兩分鐘內完成連線。"));
    } catch (error) {
      if (transport && pending !== transport) return;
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
      note(uiText("房號 ") + hostCode + uiText("，請把房號私下傳給朋友。"));
    } catch (error) {
      note(error.message);
    }
  };
  get("join").onclick = async () => {
    const code = get("code-input").value.trim();
    if (!/^\d{4}$/.test(code)) { note(uiText("請輸入 4 位數房號。")); get("code-input").focus(); return; }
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
      note(uiText("已送出配對請求，等待房主回應。"));
    } catch (error) {
      note(error.message);
    }
  };
  get("next").onclick = async () => {
    if (joining) return generate(true);
    const current = pending;
    get("next").disabled = true;
    note(uiText("等待連線…"));
    try { await current.accept(get("paste").value); }
    catch (error) { if (current === pending) { note(error.message); get("next").disabled = false; } }
  };
  get("copy-room").onclick = () => {
    navigator.clipboard.writeText(hostCode);
    note(uiText("房號已複製"));
  };
  get("reset").onclick = shutdown;
  get("close").onclick = () => dialog.close();
  dialog.onclose = () => { if (!dialog.open) cancel(); };
  dialog.onkeydown = dialog.onkeyup = e => e.stopPropagation();
  const open = () => {
    note(""); update(); dialog.showModal();
  };
  window.addEventListener("pagehide", shutdown);
  translate();
  return {
    open,
    translate,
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
