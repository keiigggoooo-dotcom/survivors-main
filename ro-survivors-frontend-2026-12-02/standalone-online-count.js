// How many accounts are signed in right now, wherever they are playing. The
// database returns one integer, so visitors need no login to read it.
export function watchOnlineCount({supabaseUrl, publishableKey}, onCount, {request=globalThis.fetch, page=globalThis.document, interval=30000, stale=90000}={}) {
  let closed = false, timer, expiry, pending = null;
  async function read() {
    const response = await request(`${supabaseUrl}/rest/v1/rpc/ro_online_count`, {
      headers:{apikey:publishableKey}, signal:AbortSignal.timeout(10000), cache:"no-store",
    });
    const count = response.ok ? await response.json() : null;
    if (closed || !Number.isSafeInteger(count) || count < 0) return;
    clearTimeout(expiry);
    // One failed request keeps the last number. A longer outage hides it.
    expiry = setTimeout(() => onCount(null), stale);
    onCount(count);
  }
  function refresh() {
    clearTimeout(timer);
    // Nobody sees the number in a hidden tab. It is read again on return.
    if (closed || page?.hidden) return;
    timer = setTimeout(refresh, interval);
    pending ??= read().catch(() => {}).finally(() => { pending = null; });
  }
  page?.addEventListener("visibilitychange", refresh);
  refresh();
  return () => {
    closed = true;
    clearTimeout(timer); clearTimeout(expiry);
    page?.removeEventListener("visibilitychange", refresh);
  };
}
