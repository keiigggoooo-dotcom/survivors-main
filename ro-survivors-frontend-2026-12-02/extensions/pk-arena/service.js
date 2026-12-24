// The battle service of the PK arena, and whether it has the same rules and map as this page.
import { uiText } from "../../standalone-ui-text.js";
import { partyServerURL } from "../../standalone-party-client.js";
import { PK_PROTOCOL } from "./protocol.js";

export async function arenaServer(ms = 6000) {
  const config = await (await fetch(new URL("../../standalone-party-config.json", import.meta.url), { signal: AbortSignal.timeout(ms) })).json();
  if (config?.enabled !== true) throw Error("disabled");
  return new URL("pk-arena", partyServerURL(config.serverUrl)).href;
}
// Fails with "404" while the arena is closed, and with "version" until the service is updated.
export async function arenaStatus(server, ms = 6000) {
  const response = await fetch(server, { cache: "no-store", signal: AbortSignal.timeout(ms) });
  if (!response.ok) throw Error(String(response.status));
  const status = await response.json();
  if (status.v !== PK_PROTOCOL) throw Error("version");
  return status;
}
export const closedText = error => ({ 404: uiText("PK 場尚未開放。"), disabled: uiText("PK 場尚未開放。"), version: uiText("PK 場正在更新，請稍後再來。") })[error.message];
// Nobody can enter now, so the NPC stays away. With a bad connection it is there: its window explains.
export async function arenaOpen() {
  try { await arenaStatus(await arenaServer(3000), 3000); return true; }
  catch (error) { return !closedText(error); }
}
