// Costumes: full-body outfits from the costume designer, seen by everyone with this MOD.
//
// A costume is only a picture. It never touches stats, gender, hair, dyes or gear.
// Add your own art without touching code: see docs/costumes.md.

// Nothing else is downloaded until a costume is worn, seen or chosen.
const loaded = new Map();
function load(name, start) {
  if (!loaded.has(name)) loaded.set(name, start().catch(error => { loaded.delete(name); throw error; }));
  return loaded.get(name);
}
const catalog = () => load("catalog", () => import("./catalog.js"));
const wardrobe = () => load("wardrobe", async () => {
  const module = await import("./wardrobe.js");
  await module.styled;
  return module;
});

// Tucked away in the bottom left corner of the south gate: there is no sign, players find her.
const DESIGNER = { id: "costume-designer", sheet: "npc_lady2", map: "prt_fild08", x: 134, y: 110 };
const designerName = say => say("Diseñadora de trajes", "Costume Designer", "時裝設計師", "Estilista de trajes", "衣装デザイナー");

export const costumes = {
  id: "costumes", apiVersion: 1,
  // An id this copy of the game does not know is left to the normal look.
  async composeLook({ look, ...engine }) {
    if (typeof look?.costume !== "string") return null;
    const { COSTUMES } = await catalog();
    const costume = Object.hasOwn(COSTUMES, look.costume) ? COSTUMES[look.costume] : null;
    if (!costume || !["any", look.gender].includes(costume.gender)) return null;
    const { compose } = await load("renderer", () => import("./renderer.js"));
    return compose(look, costume.version, engine);
  },
  hooks: {
    async town({ map, say, addNpc, openStylist }) {
      if (map !== DESIGNER.map) return;
      const { id, sheet, x, y } = DESIGNER, name = designerName(say);
      await addNpc({ id, sheet, name, x, y,
        action: say("Hablar con la diseñadora", "Talk to the designer", "和時裝設計師說話", "Falar com a estilista", "デザイナーと話す"),
        open() {
          Promise.all([wardrobe(), catalog()]).then(() => openStylist(id, name))
            .catch(error => console.warn("[costumes]", error));
        } });
    },
    stylist(context) {
      const designer = context.opener === DESIGNER.id;
      if (!designer && typeof context.draft.costume !== "string") return;
      let dispose, closed = false;
      Promise.all([wardrobe(), catalog()]).then(([{ mountWardrobe, noteAtStylist }, { COSTUMES }]) => {
        if (!closed) dispose = (designer ? mountWardrobe : noteAtStylist)(context, COSTUMES);
      }).catch(error => console.warn("[costumes]", error));
      return () => { closed = true; dispose?.(); };
    },
  },
};
