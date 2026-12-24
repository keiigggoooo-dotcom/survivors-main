// The SDK still builds the signed v1 request. Only change its media type,
// downstream of both the main game and the official delegated login bridge.
export const fullTextMinBytes = 256 * 1024;

function eligible(body, lease) {
  if (!lease || typeof body !== "string") return false;
  // Only measure ambiguous multibyte sizes. Small requests keep the SDK path.
  if (body.length * 3 < fullTextMinBytes ||
      (body.length < fullTextMinBytes && new Blob([body]).size < fullTextMinBytes)) return false;
  try {
    const {p_lease, p_revision, p_manual, p_restore, p_save} = JSON.parse(body);
    return p_lease === lease && typeof p_revision === "string" && !!p_revision &&
      p_manual === false && p_restore === null && p_save?.format === "ro-survivors-save" &&
      p_save.version === 1 && typeof p_save.uploadId === "string" && !!p_save.uploadId;
  } catch {
    return false;
  }
}

export function fullSaveFetch(send) {
  let lease, generation = 0, unavailable = false;
  return async (url, init) => {
    if (init?.method !== "POST" || unavailable) return send(url, init);
    const path = new URL(url).pathname;
    if (path.endsWith("/rpc/ro_cloud_release")) {
      generation++;
      lease = undefined;
    }
    if (path.endsWith("/rpc/ro_cloud_claim")) {
      const claim = ++generation;
      lease = undefined;
      const response = await send(url, init);
      if (response.ok) {
        try {
          const data = await response.clone().json();
          if (generation === claim && data?.full_text === 1 && typeof data.lease_id === "string") {
            lease = data.lease_id;
          }
        } catch { /* The SDK handles invalid responses. Default to v1 JSON. */ }
      }
      return response;
    }
    if (!path.endsWith("/rpc/ro_cloud_commit") || !eligible(init.body, lease)) return send(url, init);
    const headers = new Headers(init.headers);
    headers.set("Content-Type", "text/plain");
    try {
      const response = await send(url, {...init, headers});
      // Retry only after an explicit pre-write refusal. Never replay a timeout,
      // a validation error, a conflict or an ambiguous server-side failure.
      let answer;
      if (response.ok || response.status === 404) {
        try {
          answer = await response.clone().json();
        } catch {
          // Leave an unreadable or truncated response to the SDK and its receipt checks.
          unavailable = true;
          return response;
        }
      }
      if ((response.ok && answer?.retry_json === true && Object.keys(answer).length === 1) ||
          response.status === 415 || (response.status === 404 && answer?.code === "PGRST202")) {
        unavailable = true;
        return send(url, init);
      }
      if (response.status >= 500) unavailable = true;
      return response;
    } catch (error) {
      unavailable = true;
      throw error;
    }
  };
}
