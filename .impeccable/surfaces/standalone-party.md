---
version: 1
slug: "standalone-party"
primary_target: "ro-survivors-frontend-2026-12-02/standalone-party-ui.js"
related_targets: ["ro-survivors-frontend-2026-12-02/standalone-party.css", "ro-survivors-frontend-2026-12-02/standalone-town.js", "ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js"]
---

# 三人組隊原型

Mode: Operate inside the established RO game experience. This extends existing south-gate actions, native NPC dialogs and the archived party battle HUD. No visual-world replacement.

THESIS: Three current-character guests create or join a private room and fight together on an original co-op stage the leader chooses.

OWN-WORLD: Preserve existing blue beveled windows, light dialog surfaces, native fonts, terrain and pixel characters. Party controls inherit this world and keep readable labels, errors and focus states.

STORY: Enter south gate; the native Expedition Captain offers solo expeditions and 組隊. Solo reuses the original stage, difficulty, unlock, save/resume and eligible story-skip interfaces, requires explicit consent before leaving a party, and returns to south gate. The NPC remains local scenery and never changes Presence counts. Party keeps three people; the leader picks one of the 11 original co-op stages and party difficulty through the native stage picker and difficulty dialog, the room shows the native trip summary, and any change clears readiness; click a player and invite, creating a room if needed; the recipient accepts with their current character through a nonmodal native window; encrypted, session-bound invitations expire after 60 seconds and report refusals or busy recipients; the share-link action stays, while the invitation link field and room code fold under a closed 其他加入方式 section (join by code appears only when it is open); inspect three roster/readiness rows; an unfinished solo run shows a warm notice with 放棄進度, which after confirmation settles that run's EXP and loot exactly like the solo 放棄 choice and unblocks readiness; dialog actions sit in three rows (main: create/join or ready/start, room tools: share/choose map, quiet exits: leave/back); a classic bottom-right party window in south gate keeps leader, job and readiness in view, collapses to its title bar (remembered per browser), lets you ready up or cancel from your own row's chip, leaves the party with a two-tap 退出 (the first tap arms it for four seconds), opens the party dialog, and moves under the minimap while mobile chat is open; on phones it docks under the minimap at all times so the bottom row stays free for the NPC talk prompt, and collapses to a minimap-wide chip reading 組隊準備 n/m; battle keeps the teammate portraits instead; ready up; leader starts; play with shared monsters, level choices, rescue and a full copy of drops for every participant; reconnect without duplicate receipts; settle once and return to south gate.

FIRST VIEWPORT: A centered native NPC dialog leads with membership, the trip and the primary action; the invitation link and room code wait in a folded 其他加入方式 section. Empty, error, disabled, ready and online states remain understandable. Mobile town actions clear the minimap. Party combat reuses the south-gate chat controller and chrome, with public south-gate and private party tabs, separate drafts and connection states, and party selected by default. Public history follows scene changes; party history never enters town. The public tab is clearly labeled as public. Chat clears both native skill/item bars; the landscape collapse toggle follows the actual window height so it clears both tabs; auto-choice controls clear teammate portraits. Speed and skip-display controls are absent. Game art remains dominant.

FORM: seed: none (pinned incumbent). User chose “那就三人” and “先做普隆德拉原野三人原型”. Established visual authority is the existing game and the south-gate surface brief; this task inherits that RO visual system.

FINISH: Verify the three-client room/battle/settlement flow, incumbent solo/town/tower regressions, and desktop/mobile screenshots. New-party styles are scoped to this feature. Existing unrelated game design findings remain separate.
