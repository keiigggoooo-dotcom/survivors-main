// The costume designer's window. It reuses the stylist's preview and buttons.
import { artURL } from "./renderer.js";

const node = (tag, className = "", text = "") => {
  const result = document.createElement(tag);
  result.className = className;
  result.textContent = text;
  return result;
};
const styles = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("./costumes.css", import.meta.url).href });
// The window opens once it is styled. It still works if the style sheet cannot be loaded.
export const styled = new Promise(resolve => { styles.onload = styles.onerror = resolve; });
document.head.append(styles);

const wears = (costumes, look) => Object.hasOwn(costumes, look.costume ?? "") ? costumes[look.costume] : null;

export function mountWardrobe({ panel, draft, say, changed, useTab }, costumes) {
  const nameOf = ({ name }) => {
    const any = name.en ?? Object.values(name)[0];
    return say(name.es ?? any, any, name["zh-TW"] ?? any, name["pt-BR"] ?? any, name.ja ?? any);
  };
  const form = panel.querySelector(".form-col"), note = form.querySelector(".info-panel");
  const fields = [...form.children].filter(child => child !== note);
  const page = node("div"), list = node("div", "costume-list");
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", say("Trajes", "Costumes", "時裝", "Trajes", "衣装"));

  const entries = [null, ...Object.keys(costumes)].map(id => {
    const costume = costumes[id], button = node("button", "costume-option"), text = node("span");
    button.type = "button";
    button.dataset.costume = id ?? "";
    if (costume) {
      const image = document.createElement("img");
      image.src = artURL(id, "portrait.webp", costume.version);
      image.alt = "";
      button.append(image);
      text.append(node("b", "", nameOf(costume)));
      if (!["any", draft.gender].includes(costume.gender)) {
        button.disabled = true;
        text.append(node("small", "", costume.gender === "f"
          ? say("Solo para personajes femeninos", "Female characters only", "僅限女性角色", "Só para personagens femininas", "女性キャラクター専用")
          : say("Solo para personajes masculinos", "Male characters only", "僅限男性角色", "Só para personagens masculinos", "男性キャラクター専用")));
      }
    } else {
      const blank = node("span", "costume-none");
      blank.setAttribute("aria-hidden", "true");
      button.append(blank);
      text.append(node("b", "", say("Aspecto normal", "Normal look", "原本外觀", "Visual normal", "通常の見た目")));
    }
    button.append(text);
    button.onclick = () => { draft.costume = id ?? undefined; changed(); };
    return button;
  });
  list.append(...entries);
  const label = node("label", "costume-effects"), effects = document.createElement("input");
  effects.type = "checkbox";
  label.append(effects, node("span", "", say("Mostrar efectos del traje", "Show costume effects", "顯示時裝特效", "Mostrar efeitos do traje", "衣装のエフェクトを表示")));
  page.append(list, label);
  form.prepend(page);
  for (const field of fields) field.hidden = true;
  effects.onchange = () => { draft.costumeFx = effects.checked ? undefined : false; changed(); };

  useTab({
    showsCustomLook: () => true,
    refresh() {
      const worn = wears(costumes, draft);
      for (const button of entries) {
        const on = button.dataset.costume === (worn ? draft.costume : "");
        button.classList.toggle("active", on);
        button.setAttribute("aria-pressed", String(on));
      }
      effects.checked = draft.costumeFx !== false;
      effects.disabled = !worn;
    },
    note: () => say(
      "Un traje cubre todo el personaje, también el arma y los adornos de cabeza. No cambia tus estadísticas. Los demás jugadores también lo ven.",
      "A costume covers the whole character, including weapons and headgear. It does not change your stats. Other players see it too.",
      "時裝會蓋住整個角色，武器和頭飾也不會顯示。能力值不變。其他玩家也看得到。",
      "O traje cobre o personagem inteiro, inclusive a arma e os acessórios de cabeça. Não muda seus atributos. Os outros jogadores também o veem.",
      "衣装は武器や頭装備も含めて全身を覆います。能力値は変わりません。他のプレイヤーにも表示されます。"),
  });
  return () => {
    page.remove();
    for (const field of fields) field.hidden = false;
  };
}

// Hair and dyes cannot be judged under a costume, so the stylist previews the normal look and says why.
export function noteAtStylist({ draft, say, useTab }, costumes) {
  useTab({
    showsCustomLook: () => false,
    refresh() {},
    note: () => wears(costumes, draft) && say(
      "Llevas un traje, así que el peinado y los colores no se ven. La diseñadora de trajes de la puerta sur puede devolverte el aspecto normal.",
      "You are wearing a costume, so hair and colors do not show. The costume designer at the south gate can restore your normal look.",
      "目前穿著時裝，所以看不到這裡的髮型和顏色。要換回原本外觀，請找南門的時裝設計師。",
      "Você está usando um traje, por isso o penteado e as cores não aparecem. A estilista de trajes do portão sul pode devolver seu visual normal.",
      "衣装を着用中のため、髪型と色は表示されません。通常の見た目に戻すには、南門の衣装デザイナーに話しかけてください。"),
  });
}
