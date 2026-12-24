// Shared party rewards and compact solo drops use the same non-blocking feed.
const LIMIT = 4;
const LIFETIME_MS = 4200;
const SPECIAL_LIFETIME_MS = 8000;

function startNotice(item) {
  item.hidden = false;
  const lifetime = item.dataset.special ? SPECIAL_LIFETIME_MS : LIFETIME_MS;
  item.style.setProperty("--loot-life", `${lifetime}ms`);
  setTimeout(() => {
    const feed = item.parentElement;
    item.remove();
    const waiting = feed?.querySelector(".party-loot[hidden]");
    if (waiting) startNotice(waiting);
  }, lifetime);
}

export function showPartyLootDrop({ name, label, image, card = false, color, qualityClass = "", special = "" }, doc = document) {
  const hud = doc.getElementById("hud");
  if (!hud) return null;
  let feed = doc.getElementById("party-loot-feed");
  if (!feed) {
    feed = doc.createElement("div");
    feed.id = "party-loot-feed";
    feed.setAttribute("role", "status");
    feed.setAttribute("aria-live", "polite");
    hud.append(feed);
  }
  const item = doc.createElement("div");
  item.className = ["party-loot", qualityClass].filter(Boolean).join(" ");
  if (special) item.dataset.special = special;
  if (color) item.style.setProperty("--q", color);
  const art = doc.createElement("span");
  art.className = card ? "party-loot-art card" : "party-loot-art";
  const img = doc.createElement("img");
  img.src = image;
  img.alt = "";
  art.append(img);
  const text = doc.createElement("span");
  text.className = "party-loot-text";
  const title = doc.createElement("b");
  title.textContent = name;
  const sub = doc.createElement("small");
  if (special === "mvp") {
    sub.innerHTML = `<svg viewBox="0 0 24 20" fill="currentColor" aria-hidden="true">
      <path d="M2 4l6 4 4-7 4 7 6-4-2 10H4zm2 12h16v2H4z"/></svg>MVP `;
  } else if (special === "egg") {
    sub.innerHTML = `<svg viewBox="0 0 24 20" fill="currentColor" aria-hidden="true">
      <ellipse cx="8" cy="4" rx="2.5" ry="3.5"/><ellipse cx="16" cy="4" rx="2.5" ry="3.5"/>
      <ellipse cx="3" cy="10" rx="2.4" ry="3"/><ellipse cx="21" cy="10" rx="2.4" ry="3"/>
      <path d="M5 16q0-2 4-6a4 4 0 0 1 6 0q4 4 4 6c0 5-5 2-7 2s-7 3-7-2"/></svg>`;
    art.insertAdjacentHTML("beforeend", `<svg viewBox="0 0 44 44" fill="#fffbd0" aria-hidden="true">
      <path d="M36 0q0 8 8 8-8 0-8 8 0-8-8-8 8 0 8-8M7 29q0 7 7 7-7 0-7 7 0-7-7-7 7 0 7-7"/></svg>`);
  }
  sub.append(label);
  text.append(title, sub);
  item.append(art, text);
  // Keep MVPs and eggs in arrival order. If all slots are pinned, another
  // special drop waits for its own full display time. Rewards never wait.
  feed.insertBefore(item, feed.querySelector(".party-loot:not([data-special])"));
  if (feed.children.length > LIMIT) {
    if (feed.lastElementChild.dataset.special) item.hidden = true;
    else feed.lastElementChild.remove();
  }
  if (item.parentElement && !item.hidden) startNotice(item);
  return item;
}

export function clearPartyLootDrops(doc = document) {
  doc.getElementById("party-loot-feed")?.replaceChildren();
}
