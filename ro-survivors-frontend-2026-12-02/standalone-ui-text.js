// Interface text for every supported language. Call sites pass the Traditional
// Chinese source to uiText(); the other languages look it up in their own table,
// and a string with no translation keeps its source.
//
// The title screen's labels stay here because the native translator reads them
// from the built-in extension registry at once. Everything else loads with the
// selected language, so players only download the table they use.
export const shellLabels = {
  en: {
    "P2P 私人廣場": "Private P2P plaza",
    "南門組隊聊天": "South Gate",
    "快速組隊": "Quick party",
    "PVP 配置": "PvP setup",
    "公會": "Guild",
    "PVP 開場配置": "PvP opening setup",
    "今日更新": "Today's updates",
    "今日更新內容": "Today's update details",
    "正在讀取更新…": "Loading updates…",
    "完整更新紀錄": "Full update history",
    "原作者為R大": "Original author: R大",
    "公會功能": "Guild options",
    "返回成員名單": "Back to members",
    "關閉": "Close",
    "關閉公會": "Close guild",
    "密語紀錄": "Whisper history",
    "還沒有密語": "No messages yet",
    "新訊息": "New messages",
    "輸入密語": "Type a whisper",
    "傳送": "Send",
    "重新整理": "Refresh",
    "收到隊伍邀請。選好自己的角色，再按南門，即可確認加入隊伍。": "You have a party invitation. Choose your character, then select “South Gate” to confirm and join.",
  },
  es: {
    "P2P 私人廣場": "Plaza privada P2P",
    "南門組隊聊天": "Puerta Sur",
    "快速組隊": "Grupo rápido",
    "PVP 配置": "Config. PvP",
    "公會": "Gremio",
    "PVP 開場配置": "Config. inicial PvP",
    "今日更新": "Novedades de hoy",
    "今日更新內容": "Detalles de la actualización de hoy",
    "正在讀取更新…": "Cargando novedades…",
    "完整更新紀錄": "Historial de actualizaciones",
    "原作者為R大": "Autor original: R大",
    "公會功能": "Opciones del gremio",
    "返回成員名單": "Volver a miembros",
    "關閉": "Cerrar",
    "關閉公會": "Cerrar gremio",
    "密語紀錄": "Mensajes privados",
    "還沒有密語": "Sin mensajes",
    "新訊息": "Mensajes nuevos",
    "輸入密語": "Escribe un mensaje",
    "傳送": "Enviar",
    "重新整理": "Actualizar",
    "收到隊伍邀請。選好自己的角色，再按南門，即可確認加入隊伍。": "Tienes una invitación de grupo. Elige tu personaje y pulsa “Puerta Sur” para confirmar y unirte.",
  },
  ja: {
    "P2P 私人廣場": "プライベートP2P広場",
    "南門組隊聊天": "南門",
    "快速組隊": "クイックパーティ",
    "PVP 配置": "PvP設定",
    "公會": "ギルド",
    "PVP 開場配置": "PvP開始設定",
    "今日更新": "本日の更新",
    "今日更新內容": "本日の更新内容",
    "正在讀取更新…": "更新情報を読み込み中…",
    "完整更新紀錄": "更新履歴をすべて見る",
    "原作者為R大": "原作者：R大",
    "公會功能": "ギルドメニュー",
    "返回成員名單": "メンバー一覧に戻る",
    "關閉": "閉じる",
    "關閉公會": "ギルドを閉じる",
    "密語紀錄": "ささやき履歴",
    "還沒有密語": "メッセージはありません",
    "新訊息": "新着メッセージ",
    "輸入密語": "メッセージを入力",
    "傳送": "送信",
    "重新整理": "更新",
    "收到隊伍邀請。選好自己的角色，再按南門，即可確認加入隊伍。": "パーティに招待されています。キャラクターを選んで「南門」を押すと、確認して参加できます。",
  },
  "pt-BR": {
    "P2P 私人廣場": "Praça privada P2P",
    "南門組隊聊天": "Portão Sul",
    "快速組隊": "Grupo rápido",
    "PVP 配置": "Config. PvP",
    "公會": "Clã",
    "PVP 開場配置": "Config. inicial PvP",
    "今日更新": "Novidades de hoje",
    "今日更新內容": "Detalhes da atualização de hoje",
    "正在讀取更新…": "Carregando novidades…",
    "完整更新紀錄": "Histórico de atualizações",
    "原作者為R大": "Autor original: R大",
    "公會功能": "Opções do clã",
    "返回成員名單": "Voltar à lista de membros",
    "關閉": "Fechar",
    "關閉公會": "Fechar clã",
    "密語紀錄": "Histórico de mensagens privadas",
    "還沒有密語": "Nenhuma mensagem privada",
    "新訊息": "Novas mensagens",
    "輸入密語": "Escrever mensagem privada",
    "傳送": "Enviar",
    "重新整理": "Atualizar",
    "收到隊伍邀請。選好自己的角色，再按南門，即可確認加入隊伍。": "Você recebeu um convite. Escolha seu personagem e toque em “Portão Sul” para confirmar a entrada no grupo.",
    "Mummy": "Múmia", "Ancient Mummy": "Múmia Anciã", "Isis": "Ísis", "Mimic": "Mímico",
    "Orc Baby": "Orc Bebê", "Orc Archer": "Orc Arqueiro",
    "Stem Worm": "Verme Sábio", "Side Winder": "Cobra Negra", "Hunter Fly": "Mosca Caçadora",
    "Mantis": "Louva-a-Deus", "Killer Mantis": "Louva-a-Deus Assassino",
    "Mazmorra de Geffen 2F": "Masmorra de Geffen 2F", "Patio sureste": "Pátio Sudeste",
    "Dungeon Whisper": "Sussurro", "Dungeon Hunter Fly": "Mosca Caçadora", "Dungeon Ghoul": "Carniçal",
    "Marionette": "Marionete", "Nightmare": "Pesadelo", "Nightmare Lord": "Senhor dos Pesadelos",
    "Mighty Deviruchi": "Deviruchi Poderoso", "Paso de pesadilla": "Passo do Pesadelo",
    "Noche sin luna": "Noite sem Lua", "Tridente oscuro": "Tridente Sombrio",
    "Llamada infernal": "Chamado Infernal", "Tajo espectral": "Corte Espectral",
    "Paso espectral": "Passo Espectral", "Cruz espectral": "Cruz Espectral"
  },
};

const sources = {
  en: () => import("./standalone-ui-en.js"),
  es: () => import("./standalone-ui-es.js"),
  ja: () => import("./standalone-ui-ja.js"),
  "pt-BR": () => import("./standalone-ui-pt-br.js"),
};
const tables = new Map();
const current = () => globalThis.document?.documentElement?.lang;

// Resolves when the language is ready to use. A failed download is reported and
// tried again on the next call; until then the source text is shown.
export async function loadUiText(language = current()) {
  if (tables.has(language) || !Object.hasOwn(sources, language)) return;
  try {
    tables.set(language, (await sources[language]()).default);
  } catch (error) {
    console.error("[i18n] Could not load " + language, error);
  }
}

// Undefined when the selected language has no text of its own for this source.
export function uiLabel(source, language = current()) {
  for (const table of [tables.get(language), shellLabels[language]]) {
    if (table && Object.hasOwn(table, source)) return table[source];
  }
}

// Only developer-authored UI strings belong here. Names, chat and other player
// content are passed separately, never looked up or interpreted as templates.
export function uiText(source, ...values) {
  const text = uiLabel(source) ?? source;
  return values.length ? text.replace(/\{(\d+)\}/g, (_, index) => String(values[index])) : text;
}

// Interface already on screen redraws once a newly selected language arrives.
globalThis.window?.addEventListener?.("ro-lang", async () => {
  const language = current();
  if (tables.has(language) || !Object.hasOwn(sources, language)) return;
  await loadUiText(language);
  if (tables.has(language) && current() === language) window.dispatchEvent(new Event("ro-lang"));
});
