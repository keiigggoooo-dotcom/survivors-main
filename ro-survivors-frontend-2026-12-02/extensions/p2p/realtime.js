export async function createRealtime(configUrl) {
  const response = await fetch(configUrl);
  if (!response.ok) throw Error("無法載入配對設定。");
  const config = await response.json();
  if (!/^https:/.test(config.supabaseUrl || "") || typeof config.publishableKey !== "string")
    throw Error("配對服務設定無效。");
  const { createClient } = await import("../../vendor/supabase-client.js");
  return createClient(config.supabaseUrl, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function openRoom(client, code, handlers) {
  const channel = client.channel(`p2p-room-${code}`, {
    config: { broadcast: { self: false, ack: false } },
  });
  channel
    .on("broadcast", { event: "join" }, ({ payload }) => handlers.join?.(payload))
    .on("broadcast", { event: "offer" }, ({ payload }) => handlers.offer?.(payload))
    .on("broadcast", { event: "answer" }, ({ payload }) => handlers.answer?.(payload));
  return new Promise((resolve, reject) => {
    channel.subscribe(status => {
      if (status === "SUBSCRIBED") resolve({
        send(event, payload) {
          void channel.send({ type: "broadcast", event, payload });
        },
        close: () => void client.removeChannel(channel),
      });
      else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status))
        reject(Error("無法連線到配對服務。"));
    });
  });
}
