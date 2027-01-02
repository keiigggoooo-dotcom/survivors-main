export async function createRealtimeSignaler(code, onSignal) {
  if (!/^\d{4}$/.test(String(code ?? ""))) throw Error("房號須為 4 位數字。");
  return {
    offline: true,
    async send(_payload) {},
    close() {}
  };
}
