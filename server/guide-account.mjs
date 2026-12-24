// Only registered players may ask. Their sign-in is checked with the account
// service and used for nothing but today's count; the model never sees it.
export function createAccountCheck({ url, key, fetcher = fetch }) {
  const service = new URL(url);
  if (service.protocol !== "https:" || service.username || service.password) throw Error("GUIDE_ACCOUNT_URL must be an HTTPS address");
  if (!/^sb_publishable_[\w-]+$/.test(key ?? "")) throw Error("GUIDE_ACCOUNT_KEY must be the publishable key of the game");
  const endpoint = new URL("/auth/v1/user", service);
  return async session => {
    if (typeof session !== "string" || session.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(session)) return null;
    let response, user;
    try {
      response = await fetcher(endpoint, { headers: { apikey: key, Authorization: `Bearer ${session}` }, redirect: "error", signal: AbortSignal.timeout(5000) });
      if (response.ok) user = await response.json();
    } catch { /* Reported below as unavailable. */ }
    // An expired or revoked sign-in is a refusal; anything else is an outage.
    if ([400, 401, 403, 404].includes(response?.status)) return null;
    if (!user) throw Object.assign(Error("暫時無法確認登入狀態，請稍後再試。"), { status: 503 });
    return typeof user.id === "string" && user.is_anonymous !== true ? user.id : null;
  };
}
