import { uiText } from "../../standalone-ui-text.js";

let panel;
export const p2p = {
  id: "p2p", apiVersion: 1,
  hooks: {
    ready() {
      const entry = document.createElement("button");
      entry.type = "button";
      entry.id = "sp-p2p";
      entry.className = "ro-btn sp-submit";
      entry.style.gridColumn = "1 / -1";
      let failed = false;
      const label = () => {
        if (panel) panel.translate();
        else entry.textContent = uiText(failed ? "私人廣場載入失敗，點此重試" : "P2P 私人廣場");
      };
      label();
      window.addEventListener("ro-lang", label);
      document.querySelector(".sp-start-actions").append(entry);
      entry.onclick = async () => {
        entry.disabled = true;
        try {
          const { createPanel } = await import("./panel.js");
          if (!entry.isConnected) return;
          panel ??= createPanel(entry);
          panel.open();
        } catch (error) {
          console.warn("[p2p]", error?.name, error?.message, error?.stack || error);
          failed = true;
          label();
        } finally { entry.disabled = false; }
      };
      return () => { window.removeEventListener("ro-lang", label); panel?.destroy(); panel = null; entry.remove(); };
    },
    town({ usePlaza }) {
      if (usePlaza) return panel?.attach(usePlaza);
    },
  },
};
