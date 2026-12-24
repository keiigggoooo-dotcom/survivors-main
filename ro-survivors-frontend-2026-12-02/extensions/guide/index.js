// Ask the librarian: a page of the Wiki that answers questions about the game
// from its entries and the character in play. Turn it off with ?nomod=guide.
// The answers come from server/guide-server.mjs; see server/GAME-GUIDE.md.

let conversation; // Kept while the game is open, so closing the Wiki loses nothing.

export const guide = {
  id: "guide", apiVersion: 1,
  hooks: {
    wiki({ language, addPage, character, account }) {
      // The librarian only reads and writes Traditional Chinese.
      if (!/^zh/i.test(language)) return;
      if (!document.getElementById("guide-styles")) {
        const styles = document.createElement("link");
        styles.id = "guide-styles";
        styles.rel = "stylesheet";
        styles.href = new URL("./guide.css", import.meta.url).href;
        document.head.append(styles);
      }
      addPage({
        id: "guide", icon: "💬", name: "問圖書館員", sub: "用 AI 查 Wiki 與角色進度",
        searchLabel: query => `問圖書館員：「${query}」`,
        mount(root, { open, question }) {
          let left = false, leave;
          import("./panel.js").then(({ createConversation }) => {
            if (left) return;
            conversation ??= createConversation();
            leave = conversation.show(root, { open, character, account, question });
          }).catch(error => {
            console.warn("[guide]", error);
            if (!left) root.textContent = "暫時無法載入，請重新整理遊戲後再試。";
          });
          return () => { left = true; leave?.(); };
        },
      });
    },
  },
};
