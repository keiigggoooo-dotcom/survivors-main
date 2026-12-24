import {uiText} from "./standalone-ui-text.js";
import { guildEmblemArt, validGuildPixels } from "./standalone-guild-war-emblem.js";
import { partyServerURL } from "./standalone-party-client.js";
import { TOWN_GATE_DX } from "./standalone-town-services.js";
import { createBannerPair } from "./standalone-town-banner-model.js";

// Only settled winners own the castles. The field's current holder and the
// visitor's own guild can both differ from the owner, including at first join.
export function castleBanner(status) {
  if (!Number.isFinite(status?.now) || !Number.isFinite(status?.end) ||
      (status.open!==false && (status.end <= status.now || status.end - status.now > (status.rules?86400000:3600000)))) return null;
  const { owner } = status;
  if (owner === null) return { emblem: null, name: null };
  if (typeof owner?.name !== "string" || !owner.name.trim() || !guildEmblemArt(owner.emblem)) return null;
  return { emblem: owner.emblem, name: owner.name, ...(validGuildPixels(owner.pixels) ? {pixels:owner.pixels} : {}) };
}

export function castleBanners(status) {
  if (!status?.castles) return castleBanner(status);
  const left = castleBanner({ ...status, owner: status.castles.left });
  const right = castleBanner({ ...status, owner: status.castles.right });
  return left && right ? { left, right } : null;
}

// The public status route needs no guild membership, account token or extra
// socket. Use server time so even a device with a skewed clock changes flags.
export function watchCastleOwner(serverUrl, show, doc = document, request = fetch) {
  const url = new URL("guild-war", partyServerURL(serverUrl));
  let timer, pending, closed = false;
  async function refresh() {
    if (closed || doc.hidden || pending) return;
    clearTimeout(timer);
    const controller = pending = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    let next = 60000, banner = null;
    try {
      const response = await request(url, { cache: "no-store", credentials: "omit", signal: controller.signal });
      if (response.ok) {
        const status = await response.json();
        banner = castleBanners(status);
        if (banner) {
          next = status.open===false ? 30000 : status.end - status.now + 250;
          if (banner.pixels || banner.left || banner.right) next = Math.min(next, 60000);
        }
      } else if (response.status === 404) {
        // Disabled on this server. Check again only on a new visit.
        next = 0;
      }
    } catch {
      // A temporary outage must not block arrival or leave a stale crest.
    } finally {
      clearTimeout(timeout);
      pending = null;
    }
    if (closed || doc.hidden) return;
    if (next) timer = setTimeout(refresh, next);
    else doc.removeEventListener("visibilitychange", visibility);
    show(banner);
  }
  function visibility() {
    if (doc.hidden) clearTimeout(timer);
    else void refresh();
  }
  doc.addEventListener("visibilitychange", visibility);
  void refresh();
  return () => {
    closed = true;
    clearTimeout(timer);
    pending?.abort();
    doc.removeEventListener("visibilitychange", visibility);
  };
}

export function mountTownBanners({ area, world, three, serverUrl, root }) {
  const { spawn, cellSize } = area;
  const x = spawn.x + TOWN_GATE_DX * cellSize, z = spawn.y - 20.5 * cellSize;
  const map = root.querySelector(".town-minimap");
  let pair;
  const painted = [];
  function remove() {
    pair?.destroy();
    pair = undefined;
    painted.length = 0;
    map.removeAttribute("aria-description");
    delete root.dataset.castleBanners;
  }
  const stop = watchCastleOwner(serverUrl, banner => {
    if (!banner) return remove();
    try {
      pair ??= createBannerPair(world, three, x, z, cellSize);
      const flags = banner.left ? [banner.left, banner.right] : [banner, banner];
      flags.forEach((flag, index) => {
        const design = flag.pixels ?? flag.emblem;
        if (painted[index] === design) return;
        const art = guildEmblemArt(flag.emblem, flag.pixels);
        painted[index] = design;
        if (art?.src) {
          const target = pair, image = new Image();
          pair.paint(guildEmblemArt(flag.emblem), index);
          image.onload = () => {
            if (pair === target && painted[index] === design) target.paint({ image }, index);
          };
          image.src = art.src;
        } else pair.paint(art, index);
      });
      root.dataset.castleBanners = flags.some(flag => flag.name) ? "owned" : "neutral";
      map.setAttribute("aria-description", banner.left
        ? uiText("普隆德拉城主公會　左旗 {0}　右旗 {1}",banner.left.name ?? uiText("無"),banner.right.name ?? uiText("無"))
        : banner.name ? uiText("普隆德拉城主公會　{0}",banner.name) : uiText("普隆德拉尚無城主"));
    } catch (error) {
      remove();
      console.warn("[south-gate] Could not draw guild banners", error);
    }
  });
  return { destroy() { stop(); remove(); } };
}
