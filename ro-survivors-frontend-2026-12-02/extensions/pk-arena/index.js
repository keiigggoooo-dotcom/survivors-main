import { uiText } from "../../standalone-ui-text.js";
// PK arena: drop-in battles between up to 16 players with their own characters.
// The rooms live in the battle service (server/pk-arena.mjs). See docs/extensions.md.
export const pkArena = {
  id: "pk-arena", apiVersion: 1,
  // The minimap shows the name of the area (PK_MAP in protocol.js).
  translations: { en: { "PK 場": "PK Arena" }, es: { "PK 場": "Arena PK" }, "pt-BR": { "PK 場": "Arena PK" }, ja: { "PK 場": "PKアリーナ" } },
  // The south gate party's destination. Everybody gets a ticket for the same room.
  partyTrips: [{
    stage: "pk_arena", name: "PK 場",
    summary: ({ code }) => `${code ? uiText("房號 {0}，不分戰力", code) : uiText("公開場，依隊伍最高戰力分級")} · ${uiText("整隊進同一場，自動成為隊友 · 裝備、卡片、天賦和寵物照常生效")}`,
    enter: async context => (await import("./panel.js")).enterWithParty(context),
  }],
  hooks: {
    town({ map, announce }) {
      if (map !== "prt_fild08" || !announce) return;
      let stop, left = false;
      Promise.all([import("./news.js"), import("./service.js")]).then(([{ mountNews }, { arenaServer, arenaStatus }]) => {
        if (!left) stop = mountNews({ announce, load: async () => arenaStatus(await arenaServer()) });
      }).catch(error => console.warn("[pk-arena]", error));
      return () => { left = true; stop?.(); };
    },
  },
  townNpcs: [{
    id: "pk-arena", sheet: "npc_royalguard", name: "PK 場管理員", action: "與 PK 場管理員交談",
    southGate: { x: -10, y: 1.5, dir: 5 },
    // Away while the battle service is closed or still has another version.
    available: async () => (await import("./service.js")).arenaOpen(),
    async open(context) {
      try { (await import("./panel.js")).openPanel(context); }
      catch (error) {
        console.warn("[pk-arena]", error);
        context.showDialog(uiText("PK 場管理員"), `<p>${uiText("PK 場暫時無法載入，請檢查網路後再試。")}</p>`, [{ label: uiText("關閉"), primary: true }]);
      }
    },
  }],
};
