import assert from "node:assert/strict";

// In a real battle: the Hunter's falcon sits on the shoulder, flies out for
// Blitz Beat and is back on the shoulder once the flight lands.
export async function verifyFalcon(page) {
  const report = await page.evaluate(async () => {
    const t = window.__roTest, check = (ok, message) => { if (!ok) throw Error(message); };
    const node = t.It["hunter.0.blitz"];
    check(node?.learn === "blitz_beat", "The Falcon tree no longer starts with Blitz Beat");
    // The talent says it brings the falcon, in every language.
    const mainSrc = [...document.scripts].find(script => script.src.includes("/build/main-")).src;
    const { e: settings, eh: seed } = await import(new URL("soul_linker-JI7_ZzFw.js", mainSrc).href);
    const auto = t.It["hunter.0.auto_blitz"];
    const lang = settings.lang, texts = {};
    for (const code of ["zh-TW", "en", "es", "pt-BR", "ja"]) {
      settings.lang = code;
      texts[code] = node.desc(1);
      const text = auto.desc(1);
      check(text.includes("15%") && text.includes("+1%") && text.includes("3") &&
        text.includes(code === "pt-BR" ? "SOR" : "LUK"), `Missing Free Falcon scaling in ${code}: ${text}`);
    }
    settings.lang = lang;
    const promise = { "zh-TW": "學習技能閃電衝擊，將擁有獵鷹: ", en: "and gain a falcon: ", es: "y tendrás un halcón: ", "pt-BR": "e terá um falcão: ", ja: "鷹を連れる: " };
    for (const [code, text] of Object.entries(promise)) check(texts[code].includes(text), `The ${code} Blitz talent does not mention the falcon: ${texts[code]}`);
    const plain = t.make("hunter", "falcon-plain");
    check(!t.Qs(plain).falcon, "A Hunter without the Falcon talent carries a falcon");
    const knight = t.make("knight", "falcon-knight");
    knight.talents["hunter.0.blitz"] = 1;
    check(!t.Qs(knight).falcon, "A non-Hunter carries a falcon");
    const hunter = t.make("hunter", "falcon-hunter");
    hunter.talents["hunter.0.blitz"] = 1; t.io(hunter);
    const saved = t.st("falcon-hunter");
    check(t.Qs(saved).falcon === true, "The Falcon talent does not add the falcon");
    const sheets = await t.Ta(t.Cn(saved), saved.look, t.Qs(saved));
    check(sheets.falcon?.actions?.idle, "The character sheets do not load the falcon part");

    t.close();
    await t.start(saved, undefined, { ...t.An, bank: 1 }, "prontera");
    const w = t.getWorld();
    await w.world3d?.whenReady?.();
    w.god = true;
    const view = w.player.sprite;
    const shown = () => ["falconFront", "falconBack"].some(role => view.sprites.get(role).visible);
    const perched = [];
    for (let dir = 0; dir < 8; dir++) {
      view.dir = dir; view.refresh();
      perched.push(view.sprites.get(dir >= 5 ? "falconBack" : "falconFront").visible);
    }
    check(perched.every(Boolean), "The perched falcon is missing in some direction");
    // The perched bird keeps flapping: its texture changes as the character's clock runs.
    view.dir = 0; view.refresh();
    const front = view.sprites.get("falconFront"), frames = new Set();
    for (let i = 0; i < 8; i++) { view.update(100); frames.add(front.texture); }
    check(frames.size >= 4, "The perched falcon does not flap");
    for (const enemy of w.enemies) enemy.setState("dead");
    const target = w.spawnEnemy("orc_warrior", 1, false, { x: w.player.x + 220, y: w.player.y - 40 });
    target.speedMult = 0; target.hp = target.maxHp = 1e9;
    if (!w.weapons.some(weapon => weapon.id === "blitz_beat")) w.addWeapon("blitz_beat");
    let left = false, launched = false, back = false;
    for (let i = 0; i < 160 && !back; i++) {
      w.advance(.025);
      if (view.falconFlights > 0) { launched = true; left ||= !shown(); }
      else if (launched) back = shown();
    }
    check(launched, "Blitz Beat did not launch a falcon flight");
    check(left, "The perched falcon stayed on the shoulder during the flight");
    check(back, "The falcon did not return to the shoulder");

    const chanceText = () => {
      const tip = document.createElement("div");
      tip.innerHTML = t.skillTooltip(w, "blitz_beat");
      return [...tip.querySelectorAll(".st-rows span")].find(el => el.textContent === auto.name)?.nextElementSibling.textContent;
    };
    check(!chanceText(), "Blitz Beat shows Free Falcon before learning it");
    w.loadout = t.yg({ ...saved, talents: { ...saved.talents, [auto.id]: 1 } });
    w.recomputeStats();
    // Replay the same hits without advancing the clock or casting regular Blitz Beat.
    const countDives = (luk, expected) => {
      w.stats.luk = luk;
      check(chanceText() === expected, `Free Falcon at ${luk} LUK shows ${chanceText()}`);
      seed(12345);
      const start = w.scheduled.length;
      for (let i = 0; i < 32; i++) w.damageEnemy(target, 1, { src: "atk_bow" });
      return w.scheduled.splice(start).length;
    };
    const low = countDives(2, "15%"), high = countDives(99, "48%");
    check(high > low, `LUK did not increase Free Falcon dives: ${low} -> ${high}`);
    return { perched: perched.length, launched, back, low, high };
  });
  assert.equal(report.perched, 8);
  return report;
}
