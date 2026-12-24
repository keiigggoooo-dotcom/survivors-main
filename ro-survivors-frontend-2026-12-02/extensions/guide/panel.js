import { sanitizeProgress } from "./progress.js";

const examples = ["精煉有什麼風險？", "波利卡片在哪裡掉？"], ownExample = "我現在能打哪些關卡？";
const patience = 25000;

export function serverURL(value, base = document.baseURI) {
  const url = new URL(value, base), page = new URL(base);
  const local = url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || !(url.protocol === "https:" || url.origin === page.origin || local)) throw Error("Invalid guide server");
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// Everything the server sends is shown as text, never as HTML.
export function renderAnswer(result, open) {
  const body = document.createDocumentFragment(), shown = new Set();
  const sources = Array.isArray(result.sources) ? result.sources : [];
  const links = entries => {
    const row = element("div", "guide-links");
    for (const source of entries) {
      const id = JSON.stringify([source?.section, source?.key, source?.entry]);
      if (typeof source?.title !== "string" || shown.has(id)) continue;
      shown.add(id);
      if (source.section === "save") { row.append(element("span", "guide-save", "依據目前角色存檔")); continue; }
      const link = element("button", "guide-link");
      const chapter = [source.path].flat().filter(name => typeof name === "string").slice(0, 2).join(" › ");
      link.type = "button";
      link.append(element("b", "", source.title), element("small", "", chapter || "Wiki"));
      link.setAttribute("aria-label", `在 Wiki 開啟「${source.title}」`);
      link.onclick = () => open(source.section, { target: source.key, entry: source.entry });
      row.append(link);
    }
    return row.children.length ? row : "";
  };
  if (Array.isArray(result.blocks) && result.blocks.length) {
    for (const block of result.blocks) {
      const section = element("section", "guide-block");
      if (block.title) section.append(element("h4", "", block.title));
      if (block.text) section.append(element("p", "", block.text));
      if (block.items?.length) {
        const list = element("ul");
        list.append(...block.items.map(item => element("li", "", item)));
        section.append(list);
      }
      section.append(links((block.sources ?? []).map(index => sources[index])));
      body.append(section);
    }
  } else body.append(element("p", "", result.answer));
  if (Array.isArray(result.related) && result.related.length)
    body.append(element("p", "guide-related", "這些 Wiki 條目可能相關："), links(result.related));
  return body;
}

// One conversation, shown again each time its Wiki page opens.
export function createConversation() {
  const panel = element("section", "guide-panel");
  panel.id = "guide-panel";
  panel.setAttribute("aria-label", "問圖書館員");
  panel.innerHTML = `
    <div class="guide-log" role="log" aria-live="polite" tabindex="0" aria-label="問答紀錄"></div>
    <form class="guide-form">
      <textarea class="ro-input" rows="1" maxlength="500" enterkeyhint="send" aria-label="想問的遊戲問題" placeholder="職業、裝備、關卡、機制…"></textarea>
      <button class="ro-btn primary" type="submit">送出</button>
      <p class="guide-quota" role="status"></p>
      <small>AI 依 Wiki 與角色進度回答，可能出錯。登入資訊只用來驗證身分和計算每日提問次數，不會傳給 AI。</small>
    </form>`;
  const log = panel.querySelector(".guide-log"), form = panel.querySelector("form");
  const input = form.querySelector("textarea"), send = form.querySelector("button");
  const status = form.querySelector(".guide-quota");
  let request = false, open = true, server, page, scroll = 0;
  // What "那隻" and "不是這個" refer to: the last questions and the entries they led to.
  const history = [];

  function update() {
    input.disabled = !open;
    send.disabled = request || !open;
    for (const button of log.querySelectorAll(".guide-examples button, .guide-retry")) button.disabled = !open;
  }
  function showQuota({ limit, remaining, siteFull }) {
    if (!Number.isInteger(limit) || !Number.isInteger(remaining)) return; // A trial server does not count.
    open = remaining > 0;
    status.textContent = open ? `今天還可以問 ${remaining} 題（每天 ${limit} 題）`
      : `${siteFull ? "今天全站的題數已經用完" : `今天的 ${limit} 題已經問完`}，台灣時間午夜後可以再問。`;
    update();
  }
  function askToSignIn(...content) {
    open = false;
    status.replaceChildren(...content);
    update();
  }

  async function post(path, body, signal) {
    server ??= await connect(signal);
    const session = await page.account()?.token();
    const response = await fetch(new URL(path, server), { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, session }), cache: "no-store", credentials: "omit", redirect: "error", signal });
    const result = await response.json();
    if (response.status === 401) askToSignIn("登入帳號後才能發問，請回到首頁登入。");
    else showQuota(result);
    if (!response.ok) throw Object.assign(Error(), { reason: typeof result.error === "string" ? result.error.slice(0, 100) : "" });
    return result;
  }
  // The account may have changed since the page was last open.
  async function readQuota() {
    open = true;
    status.textContent = "";
    update();
    const { officialSite } = page.account() ?? {};
    if (officialSite) {
      const link = element("a", "", "正式站");
      Object.assign(link, { href: officialSite, target: "_blank", rel: "noopener noreferrer" });
      return askToSignIn("這個網站不能發問，請到", link, "登入帳號使用。");
    }
    // Asking still works without the number, and shows it then.
    await post("quota", {}, AbortSignal.timeout(10000)).catch(error => console.warn("[guide]", error));
  }

  function message(who, ...content) {
    const article = element("article", `guide-message guide-${who}`);
    article.append(...content);
    log.append(article);
    while (log.children.length > 40) log.firstElementChild.remove();
    log.scrollTop = scroll = log.scrollHeight;
    return article;
  }
  const welcome = message("librarian", element("p", "", "想知道什麼？我會查 Wiki 和你目前的角色進度，並附上可以直接翻開的條目。"));
  const starters = element("div", "guide-examples");
  welcome.append(starters);

  async function connect(signal) {
    const response = await fetch(new URL("./guide-config.json", import.meta.url), { cache: "no-store", credentials: "omit", signal });
    const config = response.ok ? await response.json() : null;
    if (!config?.enabled) throw Object.assign(Error(), { reason: "問答服務目前沒有開放。" });
    return serverURL(config.serverUrl);
  }

  // The answer still arrives when the player reads another chapter meanwhile.
  async function ask(question) {
    question = question.trim().slice(0, 500);
    if (request || !open || !question) return;
    request = true;
    starters.remove();
    message("player", element("p", "", question));
    const reply = message("librarian", element("p", "guide-wait", "正在翻閱 Wiki…"));
    const signal = AbortSignal.timeout(patience);
    update();
    let content;
    try {
      // Read the save for every question: gear and progress change between them.
      const result = await post("ask", { question, progress: sanitizeProgress(page.character()), history }, signal);
      if (!["answered", "refused", "unknown"].includes(result.status) || typeof result.answer !== "string") throw Error("Invalid answer");
      content = renderAnswer(result, (section, at) => page.open(section, at));
      if (typeof result.asked === "string") content.prepend(element("p", "guide-asked", `我理解的問題：${result.asked}`));
      reply.dataset.status = result.status;
      if (result.status !== "refused") {
        history.push({ question: typeof result.asked === "string" ? result.asked : question, about: (result.sources ?? []).filter(source => source?.section !== "save").map(source => source?.title).filter(title => typeof title === "string").slice(0, 3) });
        if (history.length > 3) history.shift();
      }
    } catch (error) {
      console.warn("[guide]", error);
      content = document.createDocumentFragment();
      const retry = element("button", "ro-btn small guide-retry", "再問一次");
      retry.type = "button";
      retry.onclick = () => { if (!request) { retry.remove(); void ask(question); } };
      content.append(element("p", "", signal.aborted ? "查太久了，請再問一次。" : error.reason || "暫時連不上圖書館員，請確認網路後再試。"), retry);
      reply.dataset.status = "error";
    }
    request = false;
    reply.replaceChildren(content);
    update();
    // Long answers start at their first line, below the question.
    log.scrollTop = scroll = reply.previousElementSibling.offsetTop - log.offsetTop - 8;
  }

  const grow = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight + 2, 110) + "px"; };
  input.oninput = grow;
  form.onsubmit = event => {
    event.preventDefault();
    if (request || !open || !input.value.trim()) return;
    void ask(input.value);
    input.value = "";
    grow();
  };
  input.addEventListener("keydown", event => {
    event.stopPropagation();
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); form.requestSubmit(); }
  });

  return {
    show(root, next) {
      page = next;
      starters.replaceChildren(...[...page.character() ? [ownExample] : [], ...examples].map(text => {
        const example = element("button", "ro-btn small", text);
        example.type = "button";
        example.onclick = () => void ask(text);
        return example;
      }));
      root.append(panel);
      log.scrollTop = scroll;
      // On a phone this would open the keyboard over the answer.
      if (matchMedia("(pointer: fine)").matches) input.focus({ preventScroll: true });
      let left = false;
      void readQuota().then(() => {
        if (left || !page.question) return;
        if (request || !open) { input.value = page.question; grow(); }
        else void ask(page.question);
      });
      return () => { left = true; scroll = log.scrollTop; panel.remove(); };
    },
  };
}
