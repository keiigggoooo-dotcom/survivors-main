import { uiText } from "./standalone-ui-text.js";

// A line that runs around a portrait, or around the compact name plate, and
// closes as that member's threat reaches the target's.
export function threatRings() {
  const drawn = new Map(), svg = "http://www.w3.org/2000/svg";
  return members => {
    for (const [id, ring] of drawn) if (!members.some(member => member.id === id)) { ring.root.remove(); drawn.delete(id); }
    for (const {id, share, kind, row} of members) {
      const plate = row ?? document.getElementById("basic-info");
      const host = row?.parentElement?.classList.contains("raid-compact") ? row : plate?.querySelector(".rp-portrait, .hud-portrait");
      if (!host) continue;
      let ring = drawn.get(id);
      if (!ring) {
        const root = document.createElementNS(svg, "svg"), line = document.createElementNS(svg, "rect");
        root.setAttribute("class", "raid-threat");
        root.setAttribute("role", "img");
        root.append(document.createElementNS(svg, "rect"), line);
        line.setAttribute("pathLength", "100");
        drawn.set(id, ring = {root, line, seen:""});
      }
      if (ring.root.parentElement !== host) host.prepend(ring.root);
      const seen = share + kind;
      if (ring.seen === seen) continue;
      ring.seen = seen;
      ring.root.dataset.threat = kind;
      ring.root.setAttribute("aria-label", uiText("仇恨  ").trim() + " " + share + "%");
      ring.line.style.strokeDasharray = share + " 100";
    }
  };
}
