import { createClient } from "../../vendor/supabase-client.js";

export async function createRealtimeSignaler(code, onSignal) {
  if (!/^\d{4}$/.test(code)) throw Error("房號須為 4 位數字。");
  const response = await fetch(new URL("../../standalone-party-config.json", import.meta.url), {
    cache: "no-store",
    credentials: "omit",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("無法載入 P2P 配對設定。");
  const config = await response.json();
  if (!config.p2p?.enabled || !config.p2p.supabaseUrl?.startsWith("https://") ||
      !config.p2p.publishableKey?.startsWith("sb_publishable_")) throw Error("P2P 配對未啟用。");
  const client = createClient(config.p2p.supabaseUrl, config.p2p.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { heartbeatIntervalMs: 20000 },
  });
  const channel = client.channel("ro4-" + code, {
    config: { broadcast: { self: false, ack: false } },
  });
  // Localized: No global broadcast, restricted to the room-specific channel.
  channel.on("broadcast", { event: "signal" }, ({ payload }) => {
    if (payload && typeof payload === "object") onSignal(payload);
  });
  await new Promise((resolve, reject) => {
    channel.subscribe(status => {
      if (status === "SUBSCRIBED") resolve();
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(Error("無法連接房號配對服務。"));
    });
  });
  return {
    async send(payload) {
      await channel.send({ type: "broadcast", event: "signal", payload });
    },
    async close() {
      await client.removeChannel(channel);
    },
  };
}
