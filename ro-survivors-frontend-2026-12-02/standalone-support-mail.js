import {playerMailbox} from "./cloud-save.js";

// Only translate the published admin gift. Keep custom replies, player mail,
// URLs, reward data and the original message used by the API intact.
const giftSource = [
  "謝謝你陪我們冒險！",
  "冒險者，你好！",
  "謝謝你一路支持 RO Survivors。不管是第一次走出南門，還是和隊友一起挑戰古城，都很高興有你同行。",
  "隨信送上黑暗之王卡片一張。按下「領取獎勵」就能收下，這張卡片可以鑲嵌在鞋子上。",
  "如果遇到問題，歡迎到南門找郵差，選「管理員信箱 → 寫信給管理員」，也可以點下方邀請連結，加入 Discord（DC）群的一般討論。",
  "祝你冒險順利，南門見！",
  "RO Survivors 遊戲管理員",
];
const giftText = {
  en: [
    "Thank you for adventuring with us!",
    "Hello, adventurer!",
    "Thank you for supporting RO Survivors! From your first steps out of the South Gate to party battles in Glast Heim, we are glad to have you with us.",
    "We are sending you a Dark Lord Card. Press “Claim” to receive it. The card fits in shoes.",
    "If you run into a problem, find the Mail Carrier at the South Gate and choose “Contact admin → Write”. You can also use the invite link below to join the general channel on Discord.",
    "Have a good adventure. See you at the South Gate!",
    "RO Survivors administration",
  ],
  es: [
    "¡Gracias por acompañarnos en esta aventura!",
    "¡Hola, aventurero!",
    "¡Gracias por apoyar RO Survivors! Desde tus primeros pasos fuera de la Puerta Sur hasta los combates en grupo en Glast Heim, nos alegra tenerte con nosotros.",
    "Te enviamos una Carta Dark Lord. Pulsa “Recoger” para recibirla. Se puede poner en el calzado.",
    "Si tienes algún problema, busca al Cartero en la Puerta Sur y elige “Contacto → Escribir”. También puedes usar la invitación de abajo para unirte al canal general de Discord.",
    "¡Buena aventura! ¡Nos vemos en la Puerta Sur!",
    "Administración de RO Survivors",
  ],
  ja: [
    "一緒に冒険してくれてありがとう！",
    "冒険者さん、こんにちは！",
    "RO Survivorsを応援していただき、ありがとうございます。初めて南門を出たときも、仲間とグラストヘイムに挑むときも、一緒に冒険できてうれしく思います。",
    "ダークロードカードを1枚お送りします。「受け取る」を押すと受け取れます。このカードは靴に装着できます。",
    "困ったことがあれば、南門の郵便屋から「運営への手紙 → 手紙を書く」を選んでください。下の招待リンクからDiscordの一般チャンネルにも参加できます。",
    "よい冒険を！　南門でお会いしましょう！",
    "RO Survivors 運営",
  ],
  "pt-BR": [
    "Obrigado por se aventurar conosco!",
    "Olá, aventureiro!",
    "Obrigado por apoiar o RO Survivors! Desde os primeiros passos pelo Portão Sul até as batalhas em grupo em Glast Heim, é uma alegria ter você conosco.",
    "Enviamos uma Carta Senhor das Trevas de presente. Toque em “Receber” para resgatar a carta. Você pode equipá-la nos calçados.",
    "Se tiver algum problema, procure o Carteiro no Portão Sul e escolha “Contato → Escrever”. Você também pode usar o convite abaixo para participar do canal geral no Discord.",
    "Boa aventura! Até mais no Portão Sul!",
    "Administração do RO Survivors",
  ],
};

export function localizedAdminGift(row, language) {
  const lines = giftText[language];
  if (!lines || !row.from_admin || row.subject !== giftSource[0]
      || row.reward?.[4168] !== 1 || typeof row.reply !== "string") return row;
  return { ...row, subject: lines[0],
    reply: row.reply.split(/\r?\n/).map(line => lines[giftSource.indexOf(line.trim())] ?? line).join("\n") };
}

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function button(text, action, primary = false) {
  const el = node("button", text, "ro-btn" + (primary ? " primary" : ""));
  el.type = "button";
  el.onclick = action;
  return el;
}

export function createSupportMailbox({panel, translate:t, language, alert, onPublic}) {
  const api = playerMailbox();
  if (!api) return;
  const publicArea = panel.querySelector(".mb-body-wrap");
  const privateArea = node("div", "", "ro-body support-mail");
  const content = node("div"), status = node("div", "", "mb-note");
  status.setAttribute("role", "status");
  privateArea.append(content, status);
  privateArea.hidden = true;
  publicArea.after(privateArea);
  const toggle = button("", switchMode);
  toggle.id = "mb-support";
  panel.querySelector("#mb-close").before(toggle);
  const date = new Intl.DateTimeFormat(language, {dateStyle:"short",timeStyle:"short"});
  const stamp = value => date.format(new Date(value));
  const title = t("Contacto", "Contact admin", "管理員信箱", "Contato", "運営への手紙");
  const pending = t("En espera","Awaiting reply","等待回覆","Aguardando resposta","返信待ち");
  const reply = t("Respuesta","Admin reply","管理員回覆","Resposta","運営からの返信");
  const fromAdmin = t("Del administrador","From the game admin","遊戲管理員來信","Da administração","運営からのお知らせ");
  const gift = t("Recompensa","Reward","獎勵附件","Recompensa","報酬");
  const read = t("Leído","Read","已讀","Lida","既読");
  const unread = t("Sin leer","Unread","未讀","Não lida","未読");
  const unclaimed = t("Sin recoger","Unclaimed","未領取","Não recebido","未受取");
  const claimed = t("Recogido","Claimed","已領取","Recebido","受取済み");
  const back = t("Volver","Back","返回信件列表","Voltar","一覧へ");
  const rewards = {
    4168:t("Carta Dark Lord","Dark Lord Card","黑暗之王卡片","Carta Senhor das Trevas","ダークロードカード"),
    1010:"Phracon", 1011:"Emveretarcon", 984:"Oridecon", 985:"Elunium",
    7620:"Enriched Oridecon", 7619:"Enriched Elunium",
  };
  if (language === "zh-TW") Object.assign(rewards, {
    984:"神之金屬",985:"鋁",7620:"濃縮神之金屬",7619:"濃縮鋁",
  });
  if (language === "pt-BR") Object.assign(rewards, {7620:"Oridecon Enriquecido", 7619:"Elunium Enriquecido"});
  rewards.kafra = t("Puntos Kafra","Kafra Points","卡普拉點數","Pontos Kafra","カプラポイント");
  let page = 1, waiting = 0, generation = 0, checking = false, destroyed = false;
  function update(count) {
    waiting = count;
    toggle.textContent = api.officialSite
      ? t("Correo oficial ↗","Official inbox ↗","前往官網收寄信 ↗","Correio oficial ↗","公式サイトで確認 ↗")
      : privateArea.hidden ? title + (waiting ? " ("+waiting+")" : "")
      : t("Avisos","Notices","公開信","Avisos","お知らせ");
    alert(waiting > 0);
  }
  function close() {
    generation++;
    privateArea.hidden = true;
    publicArea.hidden = false;
    panel.classList.remove("private-mail");
    content.replaceChildren();
    status.textContent = "";
    update(waiting);
  }
  function switchMode() {
    if (!privateArea.hidden) { close(); onPublic(); return; }
    if (api.officialSite) {
      window.open(api.officialSite, "_blank", "noopener,noreferrer");
      return;
    }
    panel.classList.add("private-mail");
    publicArea.hidden = true;
    privateArea.hidden = false;
    page = 1;
    update(waiting);
    list();
  }
  async function refresh() {
    if (api.officialSite || checking || !privateArea.hidden || destroyed) return;
    const current = generation;
    checking = true;
    try {
      const result = await api.list(0);
      if (generation === current) update(result.waiting);
    } catch { /* Public mail stays available offline. */ }
    finally { checking = false; }
  }
  function screen(...nodes) {
    content.replaceChildren(...nodes);
    privateArea.scrollTop = 0;
    status.textContent = "";
    return ++generation;
  }
  function error(e) {
    status.textContent = e?.code === "PT429" || e?.status === 429
      ? t("Espera un minuto.","Try again in a minute.","操作太頻繁，請稍候一分鐘。","Aguarde um minuto.","1分後にお試しください。")
      : t("No se pudo completar. Inténtalo de nuevo.","Could not complete this request. Please retry.",
        "暫時無法完成，請稍後再試。","Não foi possível concluir. Tente novamente.","処理できませんでした。再度お試しください。");
  }
  async function list(sent = false) {
    const toolbar = node("div", "", "support-tools");
    const reload = button(t("Actualizar","Refresh","重新整理","Atualizar","更新"), () => list());
    toolbar.append(node("strong", title), reload,
      button(t("Escribir","Write","寫信給管理員","Escrever","手紙を書く"), compose, true));
    const current = screen(toolbar);
    reload.disabled = true;
    try {
      const data = await api.list(page);
      if (generation !== current) return;
      update(data.waiting);
      if (sent) status.textContent = t("Enviado.","Message sent.","信件已寄出。","Enviado.","送信しました。");
      if (!data.total) content.append(node("p",t("Sin cartas.","No messages yet.","目前沒有信件。","Sem cartas.","まだ手紙はありません。")));
      for (const message of data.items) {
        const row = localizedAdminGift(message, language);
        const item = node("button", "", "chr-ach mb-row");
        item.type = "button";
        const info = node("span", "", "chr-info");
        info.append(node("b", row.subject),node("small",(row.from_admin ? fromAdmin : row.reply ? reply : pending)+" · "+stamp(row.replied_at ?? row.sent_at)));
        item.append(info);
        if (row.reply) {
          const flags = node("span","","support-flags");
          flags.append(node("small",row.read_at ? read : unread,row.read_at ? "mb-meta" : "mb-tag"));
          if (Object.keys(row.reward).length)
            flags.append(node("small",row.claimed_at ? claimed : unclaimed,row.claimed_at ? "mb-meta" : "mb-tag"));
          item.append(flags);
        }
        item.onclick = () => show(row);
        content.append(item);
      }
      if (data.total > 10) {
        const prev = button("‹", () => { page--; list(); });
        const next = button("›", () => { page++; list(); });
        prev.disabled = page <= 1;
        next.disabled = page*10 >= data.total;
        content.append(prev, node("span",page+" / "+Math.ceil(data.total/10)), next);
      }
    } catch (e) { if (generation === current) error(e); }
    finally { reload.disabled = false; }
  }
  function compose() {
    const form = node("form");
    const field = (tag, name, label, max) => {
      const wrap = node("label",label);
      const el = node(tag);
      el.name = name;
      el.maxLength = max;
      el.required = true;
      el.autocomplete = "off";
      wrap.append(el);
      form.append(wrap);
      return el;
    };
    const subject = field("input","subject",t("Asunto","Subject","主旨","Assunto","件名"),80);
    const body = field("textarea","body",t("Mensaje","Message","信件內容","Mensagem","本文"),2000);
    body.rows = 6;
    const submit = node("button",t("Enviar","Send","寄出","Enviar","送信"),"ro-btn primary");
    submit.type = "submit";
    form.append(button(back,() => list()),submit);
    const current = screen(node("strong",title), form);
    let request;
    form.oninput = () => {
      request = null;
      submit.disabled = !subject.value.trim() || !body.value.trim();
    };
    form.oninput();
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = subject.disabled = body.disabled = true;
      request ??= crypto.randomUUID();
      try {
        await api.send(request,subject.value.trim(),body.value.trim());
        if (generation === current) { page = 1; list(true); }
      } catch (e) {
        if (generation !== current) return;
        error(e);
        submit.disabled = subject.disabled = body.disabled = false;
      }
    };
    subject.focus();
  }
  async function show(row) {
    const current = screen(button(back,() => list()),node("div",row.subject,"mb-title"),
      node("div",stamp(row.sent_at),"mb-meta"));
    if (!row.from_admin) content.append(node("p",row.body,"mb-body"));
    if (!row.reply) return content.append(node("strong",pending));
    const box = node("div","","info-panel");
    box.append(node("strong",row.from_admin ? fromAdmin : reply));
    if (!row.from_admin) box.append(node("div",stamp(row.replied_at),"mb-meta"));
    const text = node("p","","mb-body");
    // Keep the message plain text, except for a project invite on its own line.
    const invite = "https://discord.gg/XMHsHVp2Vf";
    for (const [i,line] of row.reply.split(/\r?\n/).entries()) {
      if (i) text.append("\n");
      if (line !== invite) { text.append(line); continue; }
      const link = node("a",line);
      Object.assign(link,{href:line,rel:"noopener noreferrer",target:"_blank"});
      text.append(link);
    }
    box.append(text);
    content.append(box);
    const items = Object.entries(row.reward);
    if (items.length) {
      const action = button(row.claimed_at ? claimed : t("Recoger","Claim","領取獎勵","Receber","受け取る"),async () => {
        action.disabled = true;
        try {
          await api.claim(row.id);
          if (generation !== current) return;
          action.textContent = claimed;
          status.textContent = t("Guardado.","Saved to your account.","獎勵已存入帳號。","Salvo na conta.","アカウントに保存しました。");
          update(Math.max(0,waiting-1));
        } catch (e) {
          if (generation !== current) return;
          status.textContent = t("Actualiza y comprueba el guardado.","Refresh and check your cloud save.",
            "無法確認領取結果，請重新整理信箱並確認雲端同步。","Atualize e confira o salvamento.","更新してクラウドセーブをご確認ください。");
          action.disabled = false;
        }
      },true);
      action.disabled = !!row.claimed_at;
      box.append(node("b",gift),node("div",items.map(([key,n])=>(rewards[key] ?? "#"+key)+" × "+n).join(" · ")),action);
    }
    if (!row.read_at) {
      try {
        if (await api.read(row.id) && generation === current && !items.length) update(Math.max(0,waiting-1));
      } catch (e) { if (generation === current) error(e); }
    }
  }
  // Keep gameplay and chat shortcuts out of both text fields.
  privateArea.addEventListener("keydown", event => {
    if (event.key !== "Escape" && event.target.matches("input,textarea")) event.stopPropagation();
  });
  update(0);
  return {refresh,close,destroy() { destroyed = true; close(); toggle.remove(); privateArea.remove(); }};
}
