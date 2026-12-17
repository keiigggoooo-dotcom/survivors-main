// Party drops are announced beside the minimap instead of the full-screen
// reveal, so nobody's battle pauses while a shared reward is shown.
const LIMIT = 4;
const LIFETIME_MS = 4200;

export function showPartyLootDrop({ name, label, image, card = false, color, qualityClass = "" }, doc = document) {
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
  sub.textContent = label;
  text.append(title, sub);
  item.append(art, text);
  feed.prepend(item);
  while (feed.children.length > LIMIT) feed.lastElementChild.remove();
  setTimeout(() => item.remove(), LIFETIME_MS);
  return item;
}

export function clearPartyLootDrops(doc = document) {
  doc.getElementById("party-loot-feed")?.replaceChildren();
}
