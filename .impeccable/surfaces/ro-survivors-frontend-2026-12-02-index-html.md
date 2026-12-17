---
version: 1
slug: "ro-survivors-frontend-2026-12-02-index-html"
primary_target: "ro-survivors-frontend-2026-12-02/index.html"
related_targets: ["ro-survivors-frontend-2026-12-02/standalone-town.js","ro-survivors-frontend-2026-12-02/standalone-town.css"]
---

# South gate town

Mode: Operate inside the existing game experience. This is a scoped extension of the existing RO interface, using its native 3D terrain, character sprites, window chrome, and movement controls. No visual-world replacement or new raster assets.

## Direction contract

THESIS: Enter the real Prontera south gate with the currently selected character, meet other players, and speak through character-anchored bubbles.

OWN-WORLD: Preserve the game's blue beveled windows, light message surfaces, existing type stack and pixel characters. The terrain remains the dominant full-screen surface.

STORY: Use the title-screen South Gate button immediately right of Start, choose a saved character for that destination, or use the south-gate entry immediately left of Friends in the fountain plaza; enter the south gate with the current character, click or use movement keys, and send a short message. Online, reconnecting, failed, and leaving states stay visible and recoverable.

FIRST VIEWPORT: Native south-gate terrain fills the screen, including tall viewports and north-edge positions. The town camera stops at the textured terrain edge and limits horizon-revealing zoom while keeping names and speech bubbles visible. A small place/status panel and bounded-area minimap establish location; character and exit actions sit at the top; the character action reuses the native equipment, stat and skill panel, stops movement and returns to the same town session; the original native chat log, input, expression picker, resize controls and mobile toggle remain below, connected to the town. Player names in the chat log and on the map start a targeted whisper; native /w and /r use a private delivery path and never create public bubbles. Only General and Whisper tabs remain, with General selected on entry. Whisper has its own filtered history, highlights new private messages without stealing focus, and never sends unaddressed text publicly; trade and language channels are removed. Players create public or password rooms from the place panel, Alt+C or /chat; a persistent character-anchored room sign shows title, lock and occupancy. Joining opens a native RO room window with member list and a separate member-only input; membership stops movement. The host edits settings, removes members and closes the room; /q leaves, and host departure closes the room. Password admission and private delivery are enforced by the dedicated server. Mobile keeps movement controls clear. Movement stops at the boundary without a drawn world-space border, as requested by the user.

FORM: seed: none (pinned). User: “同一張地圖走動、聊天，頭上會冒對話框。地圖先固定用普隆德拉南門那張，且限定走動範圍。”

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

Extension documentation: compare with incumbent game code; preserve existing visual files and document the integration and bounds. No new or replaced visual world.
