import { createRoom, MAX_PLAYERS } from "./room.js";
import { createClient } from "./client.js";
import { createTransport } from "./transport.js";
import { createRealtime, openRoom } from "./realtime.js";
import { uiText } from "../../standalone-ui-text.js";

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
    '<p data-text="房主建立房號，朋友輸入相同的四位數房號配對。"></p>',
    '<small id="p2p-warning" data-text="⚠️ P2P 直連可能讓對方取得你的 IP，請只與信任的朋友連線。"></small>',
    '<div class="actions"><button id="p2p-host" class="ro-btn primary" aria-describedby="p2p-warning" data-text="建立房號"></button><button id="p2p-join" class="ro-btn" aria-describedby="p2p-warning" data-text="加入房號"></button></div>',
    '</div>',
    '<div id="p2p-room-code" hidden><label>房號（四位數）<input id="p2p-code-input" inputmode="numeric" autocomplete="off" maxlength="4" pattern="[0-9]{4}"></label><strong id="p2p-room-number"></strong><div class="actions"><button class="ro-btn primary" id="p2p-room-go" data-text="配對"></button><button class="ro-btn" id="p2p-room-cancel" data-text="取消"></button></div></div>',
    '<div id="p2p-exchange" hidden>',
    '<label id="p2p-output"><span data-text="將這串代碼傳給朋友"></span><textarea id="p2p-code" readonly rows="3"></textarea><button class="ro-btn small" id="p2p-copy" data-text="複製連線碼"></button></label>',
    '<label id="p2p-input"><span></span><textarea id="p2p-paste" rows="3" maxlength="1504" spellcheck="false" autocomplete="off"></textarea></label>',
    '<div class="actions"><button class="ro-btn primary" id="p2p-next"></button><button class="ro-btn" id="p2p-cancel" data-text="取消"></button></div></div>',
    '<p id="p2p-note" aria-live="polite"></p>',
    '<div class="actions"><button class="ro-btn" id="p2p-stop" hidden></button><button class="ro-btn primary" id="p2p-done" hidden data-text="完成"></button></div>',
    '</section>',
  ].join("");
  document.body.append(dialog);
  const get = key => dialog.querySelector("#p2p-" + key);
  let room, client, pending, joining, plazaButton, disposed = false, realtime, pairing;
  const configUrl = new URL("../../cloud-save-config.json", import.meta.url);
  const randomRoom = () => String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000);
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
    const hint = plazaButton ? uiText("點選朋友即可邀請組隊。") : uiText("按「完成」，再從首頁開始遊戲，進入噴泉廣場。");
    get("status").textContent = client ? title + " · " + hint + " " + uiText("房主要保持分頁開啟。")
      : plazaButton ? uiText("私人廣場已中斷，請回首頁重新連線。") : uiText("私人廣場最多 {0} 人（含房主）",MAX_PLAYERS);
    get("form").hidden = !!pending || !!joining || (client ? !room || peers.size >= MAX_PLAYERS - 1 : !!plazaButton);
    get("join").hidden = !!room;
    get("host").textContent = room ? uiText("建立下一個房號") : uiText("建立房號");
    get("exchange").hidden = !pending && !joining;
    get("stop").hidden = !client;
    get("stop").textContent = room ? uiText("結束房間") : uiText("離開房間");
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
    pairing?.close();
    pairing = null;
    pendingCode = undefined;
    clear();
    update();
  }
  function shutdown() {
    cancel();
    pairing?.close();
    pairing = null;
    pendingCode = undefined;
    const previous = client;
    client = null;
    room?.close();
    room = null;
    for (const peer of peers) peer.stop();
    peers.clear();
    previous?.close();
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
  async function generate(guest, relayCode) {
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
      const code = await transport.generate(guest ? (relayCode ?? get("paste").value) : undefined);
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
  async function ensureRealtime() {
    realtime ??= await createRealtime(configUrl);
  }
  let pendingCode;
  get("host").onclick = async () => {
    if (pending) return;
    try {
      await ensureRealtime();
      const code = randomRoom();
      get("room-number").textContent = code;
      get("room-code").hidden = false;
      get("form").hidden = true;
      pairing = await openRoom(realtime, code, {
        join: () => pairing?.send("offer", { code: pendingCode }),
        answer: async ({ code: answer }) => { if (pending) await pending.accept(answer); },
      });
      pendingCode = await generate(false);
      pairing.send("offer", { code: pendingCode });
      get("room-code").querySelector("label").hidden = true;
      get("room-go").hidden = true;
      note(uiText("房號 {0} 已建立，等待朋友加入。", code));
    } catch (error) { note(error.message); }
  };
  get("join").onclick = () => {
    get("room-code").hidden = false;
    get("form").hidden = true;
    get("room-code").querySelector("label").hidden = false;
    get("room-number").textContent = "";
    get("room-go").hidden = false;
    get("code-input").focus();
  };
  get("room-go").onclick = async () => {
    const code = get("code-input").value;
    if (!/^\d{4}$/.test(code)) { note(uiText("請輸入四位數房號。")); return; }
    try {
      await ensureRealtime();
      pairing = await openRoom(realtime, code, {
        offer: async ({ code: offer }) => {
          if (!offer) return;
          const answer = await generate(true, offer);
          pairing.send("answer", { code: answer });
        },
      });
      pairing.send("join", {});
      note(uiText("正在配對房號 {0}…", code));
    } catch (error) { note(error.message); }
  };
  get("room-cancel").onclick = () => {
    pairing?.close();
    pairing = null;
    pendingCode = undefined;
    cancel();
    get("room-code").hidden = true;
    get("form").hidden = false;
  };
  get("next").onclick = async () => {
    if (joining) return generate(true);
    const current = pending;
    get("next").disabled = true;
    note(uiText("等待連線…"));
    try { await current.accept(get("paste").value); }
    catch (error) { if (current === pending) { note(error.message); get("next").disabled = false; } }
  };
  get("copy").onclick = async () => {
    try { await navigator.clipboard.writeText(get("code").value); note(uiText("已複製。請私下傳送，等待連線時保持視窗開啟。")); }
    catch { get("code").select(); note(uiText("請手動複製已選取的代碼。")); }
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
