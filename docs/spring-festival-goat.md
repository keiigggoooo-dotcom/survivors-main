# 春節備用設計：魔羌與賀歲羊

2027 年的農曆新年是 2 月 6 日，羊年（丁未）從這一天開始。這套內容原本放在[天津跨年祭](new-year-festival.md)，2026-12-31 移出，留給春節活動。當時已在遊戲裡完整測試過，之後照[季節關卡](extensions.md)的格式放進春節的 MOD 就能使用。

目前遊戲不會載入這份文件的任何內容，圖檔、音效與造型也已移除，可用下方的匯入清單從客戶端重建。稀有頭目、登場儀式與御守的共用程式在 `standalone-festivals.js`，跨年祭也在使用。

「賀歲羊」是暫定名稱，客戶端的怪物表沒有。其他中文名稱取自客戶端。

## 從跨年祭移來的內容

2026-12-31 查證後，下列三樣屬於農曆新年，已從跨年祭移除，留給春節活動。

| 內容 | 編號 | 依據 |
| --- | --- | --- |
| 新年娃娃（怪物與寵物） | 蛋 9038 | iRO 2008 年農曆新年活動（2008-02-05 至 02-12）的寵物，見 [iRO Wiki](https://irowiki.org/wiki/Lunar_New_Year_Event_(2008/02/05)_~_(2008/02/12)) 與 rAthena 的 `npc/events/lunar_2008.txt` |
| 迎春福袋 | 23101 | 客戶端說明：「迎接農曆春節，所精心設計的福袋。」 |
| 洛陽的新年帽子 | 5392 | 韓文原名是農曆新年帽，客戶端說明提到活動期間打怪會掉紅包 |

活動的故事可以沿用：老鼠偷走斐揚年糕店老奶奶的米袋，玩家搶回來，請她的兒子加工，再交給老奶奶，換到年糕與新年娃娃的蛋，之後還有機會得到紅包。

### 新年娃娃

曾在跨年祭試玩站擔任小頭目與寵物，2026-12-31 換成麻糬。設定如下，圖檔以 `새해인형` 重新匯入。

```js
{ id: "new_year_doll", name: "New Year Doll", level: 98, hp: 7_400_000, speed: 110, damage: 235, exp: 3600, radius: 36, scale: 2.2, boss: "mini" },
new_year_doll: ["formless", "fire", "medium"],
// pets
{ id: "new_year_doll", egg: 9038, petName: "New Year Doll", scale: .75, bonuses: [["luk", 4], ["maxHpPct", .05]] },
// moves
new_year_doll: [
  m.skill("Cohetes", 9, 700, m.fireballs(7, 60, 1100, .2, 220, 1.6, 2)),
  m.skill("Ristra de petardos", 14, 750, m.grid(grid([["v", 0], ["h", 0], ["v", .5]]), 240, 90, 1000, 1100, 1.1, 1.8)),
  m.skill("Sobres rojos", 13, 650, m.presents(6, 62, 1000, .2, 200, 1.5, 260)),
  m.skill("Rueda de fuego", 11, 260, m.nova(225, 1200, 2, "blaze")),
],
// phases
new_year_doll: [{ at: .5, name: "Gran traca", run: m.grid(grid([["v", 0], ["h", .5], ["v", .5], ["h", 0]]), 240, 90, 1000, 900, 1.1, 1.8), haste: .6 }],
```

```js
Cohetes: { en: "Rockets", "zh-TW": "沖天炮", "pt-BR": "Rojões", ja: "ロケット花火" },
"Ristra de petardos": { en: "Firecracker String", "zh-TW": "連環鞭炮", "pt-BR": "Bateria de Bombinhas", ja: "爆竹の連なり" },
"Sobres rojos": { en: "Red Envelopes", "zh-TW": "發紅包", "pt-BR": "Envelopes Vermelhos", ja: "お年玉" },
"Rueda de fuego": { en: "Fire Wheel", "zh-TW": "火輪煙火", "pt-BR": "Roda de Fogo", ja: "回転花火" },
"Gran traca": { en: "Grand Finale", "zh-TW": "煙火大會", "pt-BR": "Grande Queima de Fogos", ja: "花火大会" },
"New Year Doll Egg": { "zh-TW": "新年娃娃寵物蛋", "pt-BR": "Ovo de New Year Doll", ja: "新年人形の卵" },
"Spring Lucky Bag": { "zh-TW": "迎春福袋", "pt-BR": "Sacola da Sorte", ja: "迎春福袋" },
"Louyang New Year Hat": { "zh-TW": "洛陽的新年帽子", "pt-BR": "Chapéu de Ano-Novo de Louyang", ja: "洛陽の新年帽" },
```

怪物名稱：`New Year Doll` 為「新年娃娃」、「新年人形」。寵物蛋圖示是 `풍속성알`。圖書館員的外觀描述是 `[["粉紅", "紅"], "戴毛帽的女孩娃娃與幽靈"]`。

## 規則

- 單人擊敗 MVP 後，魔羌有 20% 機率登場。帶上御守平安符必定登場，出發時消耗一個。組隊時必定登場，不消耗御守。
- 魔羌會召喚賀歲羊，靠近時自爆。
- 魔羌掉羊年禮盒，內含 3 件造型。重複時得到羔羊角。
- 御守用碎片製作：每種碎片的數量見 `charm.costs`，鍵是轉蛋編號。
- 御守平安符（6499）、`Amuleto…` 相關文字與轉蛋編號 6–8 已由跨年祭的元靈武士使用。春節要換一種召喚道具與碎片，轉蛋從 9 開始編號，並加進 `FESTIVAL_BALLS`。

## 怪物

```js
// The Year of the Goat's guest: the rare boss. Its sheep must be killed before they reach you.
{ id: "goat", name: "Goat", level: 99, hp: 32_000_000, speed: 130, damage: 355, exp: 12000, radius: 46, scale: 2.2, boss: "mvp" },
{ id: "leader_sheep", name: "New Year Sheep", level: 99, hp: 26000, speed: 160, damage: 120, exp: 0, radius: 16, scale: 1.3,
  fuse: { secs: 7, m: 2.2, mult: .95, touch: true } },
goat: ["brute", "fire", "medium"],
leader_sheep: ["brute", "neutral", "small"],
```

## 招式與血量階段

放在 `moves(kit)` 的 `moves` 與 `phases`。

```js
goat: [
  m.skill("Cornada", 6, 290, m.cone(290, .6, 900, 2.4, "slash")),
  m.skill("Embestida del carnero", 9, 600, m.charge(600, 120, 1000, 2.5, "dust", { streak: true })),
  m.skill("Salto montañés", 11, 600, m.repeat(3, 1, m.leap(105, 950, 2.1, "dust"))),
  m.skill("Pezuñas sísmicas", 13, 500, m.quadrants(2, 500, 1000, .45, 2.3)),
  m.skill("Rebaño", 16, 700, m.summon("leader_sheep", 4)),
  m.skill("Balido atronador", 11, 260, m.nova(240, 1400, 2.4, "sound")),
],
goat: [
  { at: .66, name: "Estampida", run: m.summon("leader_sheep", 7) },
  { at: .33, name: "Fin de año", run: m.rings([180, 360, 540, 720], 1.4, 2800, 2.4), haste: .6 },
],
```

## 關卡設定

稀有頭目的 HP 也要加入 `script.bossHp`，`ballBosses` 加上 `goat: 8`，`cosmetics` 加上最後一行。

```js
const rare = { id: "goat", t: 846, chance: .2 };
Object.freeze({ index: 8, item: 22898, fragment: 6958, name: "Caja del Año de la Cabra", glow: 0xc78cff }),
const charm = Object.freeze({ item: 6499, used: "{name} lleva un amuleto del santuario.", costs: Object.freeze({ 6: 20, 7: 10, 8: 5 }), chance: 1 });
ritual: Object.freeze({ tint: [1, .72, .35], fx: "blaze", burst: "gold", start: "Las campanas llaman al Año de la Cabra…", done: "¡Ha llegado la Cabra!" }),
stockTab: "Amuleto", stockName: "Amuleto del santuario", stockLight: "Llevar el amuleto",
stockMade: "+{n} amuleto", fragments: "Fragmentos: con ellos se hace un amuleto del santuario",
stockHint: "Lleva el amuleto con el check de encima de Jugar: se gasta uno al entrar y la Cabra sale en el {p} de las partidas (sin amuleto, en el {q}). En grupo no hace falta: la Cabra sale siempre y no se gasta amuleto.",
...cosmetics(8, { head_top: [20273, 20234, 5374] }),
```

`panel` 另外需要 `stock: charm.item, costs: charm.costs, stockChance: charm.chance, rareChance: rare.chance`，並拿掉 `noIncense`。

登場前的天色，放在 `sky()`：

```js
// The Goat arrives under a sky the colour of the first sunrise.
atmosphere.omenTint = { env: [.7, .22, .55, .1, .45, .04], fog: [.34, .16, .1] };
```

## 文字

介面與招式：

```js
Cornada: { en: "Horn Strike", "zh-TW": "角擊", "pt-BR": "Chifrada", ja: "角突き" },
"Embestida del carnero": { en: "Ram Charge", "zh-TW": "山羊衝撞", "pt-BR": "Investida do Carneiro", ja: "山羊の突進" },
"Salto montañés": { en: "Mountain Leap", "zh-TW": "山岳跳躍", "pt-BR": "Salto da Montanha", ja: "山跳び" },
"Pezuñas sísmicas": { en: "Quaking Hooves", "zh-TW": "震地蹄", "pt-BR": "Cascos Sísmicos", ja: "地響きの蹄" },
"Rebaño": { en: "Flock", "zh-TW": "呼喚羊群", "pt-BR": "Rebanho", ja: "羊の群れ" },
"Balido atronador": { en: "Thunderous Bleat", "zh-TW": "震天羊鳴", "pt-BR": "Balido Trovejante", ja: "轟く鳴き声" },
Estampida: { en: "Stampede", "zh-TW": "羊群狂奔", "pt-BR": "Estouro do Rebanho", ja: "群れの暴走" },
"Fin de año": { en: "Year's End", "zh-TW": "歲末終章", "pt-BR": "Fim do Ano", ja: "年の終わり" },
// The Goat's arrival.
"Las campanas llaman al Año de la Cabra…": { en: "The bells call the Year of the Goat…", "zh-TW": "鐘聲喚來了羊年……", "pt-BR": "Os sinos chamam o Ano da Cabra…", ja: "鐘の音が未年を呼んでいる…" },
"¡Ha llegado la Cabra!": { en: "The Goat has arrived!", "zh-TW": "魔羌登場了！", "pt-BR": "A Cabra chegou!", ja: "ゴートが現れた！" },
"Caja del Año de la Cabra": { en: "Year of the Goat Gift Box", "zh-TW": "羊年禮盒", "pt-BR": "Caixa do Ano da Cabra", ja: "未年ギフトボックス" },
Amuleto: { en: "Amulet", "zh-TW": "御守", "pt-BR": "Amuleto", ja: "お守り" },
"Amuleto del santuario": { en: "Shrine amulet", "zh-TW": "御守平安符", "pt-BR": "Amuleto do santuário", ja: "神社のお守り" },
"Llevar el amuleto": { en: "Carry the amulet", "zh-TW": "帶上御守", "pt-BR": "Levar o amuleto", ja: "お守りを持つ" },
"{name} lleva un amuleto del santuario.": { en: "{name} carries a shrine amulet.", "zh-TW": "{name}帶上了御守平安符。", "pt-BR": "{name} leva um amuleto do santuário.", ja: "{name}がお守りを持ちました。" },
"+{n} amuleto": { en: "+{n} amulet", "zh-TW": "御守 +{n}", "pt-BR": "+{n} amuleto", ja: "お守り +{n}" },
"Fragmentos: con ellos se hace un amuleto del santuario": { en: "Fragments: they make a shrine amulet", "zh-TW": "碎片：可以用來製作御守平安符",
  "pt-BR": "Fragmentos: com eles se faz um amuleto do santuário", ja: "かけら：お守りの材料になります" },
"Lleva el amuleto con el check de encima de Jugar: se gasta uno al entrar y la Cabra sale en el {p} de las partidas (sin amuleto, en el {q}). En grupo no hace falta: la Cabra sale siempre y no se gasta amuleto.": {
  en: "Carry the amulet with the check above Play: one is used when you enter and the Goat shows up in {p} of runs ({q} without one). A party needs none: the Goat always shows up and no amulet is used.",
  "zh-TW": "勾選「開始遊戲」上方的選項即可帶上御守：進場時消耗一個，魔羌出現的機率變為 {p}（不帶御守為 {q}）。組隊時不需要御守：魔羌一定會出現，也不會消耗御守。",
  "pt-BR": "Leve o amuleto com o check acima de Jogar: gasta-se um ao entrar e a Cabra aparece em {p} das partidas ({q} sem amuleto). Em grupo não precisa: a Cabra sempre aparece e nenhum amuleto é gasto.",
  ja: "「プレイ」の上のチェックでお守りを持つと、入場時に1つ使い、ゴートが {p} の確率で出現します（なしでは {q}）。パーティーでは不要です：ゴートは必ず出現し、お守りも使いません。" },
```

怪物名稱：`Goat` 為「魔羌」、「ゴート」，`New Year Sheep` 為「賀歲羊」、「新年の羊」。

物品：

```js
"Soft Sheep Hat": { "zh-TW": "柔軟羊帽", "pt-BR": "Chapéu de Ovelha Macia", ja: "ふわふわ羊帽" },
"Warm Goat Hood": { "zh-TW": "暖呼呼羊咩咩帽", "pt-BR": "Capuz Quentinho de Bode", ja: "あったか山羊フード" },
"Giant Majestic Goat": { "zh-TW": "大型山羊頭盔", "pt-BR": "Chifres Majestosos Gigantes", ja: "巨大なマジェスティックゴート" },
"Year of the Goat Gift Box": { "zh-TW": "羊年禮盒", "pt-BR": "Caixa do Ano da Cabra", ja: "未年ギフトボックス" },
"Fluffy Wool": { "zh-TW": "毛絨絨羊毛", "pt-BR": "Lã Fofinha", ja: "ふわふわの羊毛" },
"Lamb Horn": { "zh-TW": "羔羊角", "pt-BR": "Chifre de Cordeiro", ja: "子羊の角" },
"Shrine Amulet": { "zh-TW": "御守平安符", "pt-BR": "Amuleto do Santuário", ja: "神社のお守り" },
```

## 匯入清單

怪物圖集與音效，加入 `import_native_stage` 的 `MONSTERS`：

```python
("goat", "goat"), ("leader_sheep", "e_leader_sheep")
```

造型與材料，加入 `COSMETICS` 與 `MATERIALS`：

```python
# Year of the Goat Gift Box.
    (20273, "head_top", "Soft Sheep Hat"), (20234, "head_top", "Warm Goat Hood"), (5374, "head_top", "Giant Majestic Goat"),
# MATERIALS
(22898, "Year of the Goat Gift Box"), (6957, "Fluffy Wool"), (6958, "Lamb Horn"), (6499, "Shrine Amulet")
```

圖書館員的外觀描述，加入 `scripts/guide-looks.json`：

```json
"goat": [["棕", "白"], "大彎角山羊、羊"],
"leader_sheep": [["白"], "小綿羊"],
```

## 瀏覽器測試

原本 `tests/new-year-browser.mjs` 的魔羌段落（現在的 `rare` 段落由它改寫），關卡代號、轉蛋編號與頭目編號要換成春節的：

```js
// The amulet brings the Goat after the samurai, with its ritual, its sheep and its gift box.
async goat(page) {
  const report = await page.evaluate(async () => {
    const t = window.__roTest, c = t.make("swordsman", "new-year-goat");
    t.Yo({ ...t.Pt(), materials: { ...t.Pt().materials, 12311: 20, 6499: 0, 22898: 0 } });
    t.controls.craft(6, 1);
    if (t.Pt().materials[6499] !== 1 || t.Pt().materials[12311] !== 0) throw Error("Crafting an amulet went wrong");
    let refused = false; try { t.controls.craft(6, 1); } catch { refused = true; }
    if (!refused) throw Error("An amulet was crafted without fragments");
    t.controls.light(true);
    const random = Math.random;
    Math.random = () => .3; // over the base 20%: only the amulet brings the Goat
    try { await t.start(c, undefined, { ...t.An, bank: 1 }, "newyear"); } finally { Math.random = random; }
    const w = t.getWorld(); await w.world3d.whenReady(); w.god = true;
    if (w.rareId !== "goat" || t.Pt().materials[6499]) throw Error("The amulet did not bring the Goat");
    const run = secs => { for (let i = 0; i < secs * 20; i++) { w.state = "playing"; w.tick(.05); } };
    w.time = 838; w.waveTime = 838; w.nextBoss = 4; run(4);
    const samurai = w.bosses.find(b => b.def.id === "incantation_samurai");
    if (!samurai) throw Error("The samurai never came");
    samurai.hp = 0; w.killEnemy(samurai);
    let goat = null, omen = 0;
    for (let guard = 0; guard < 600 && !goat; guard++) { run(.05); omen = Math.max(omen, w.atmosphere.omen); goat = w.bosses.find(b => !b.dead && b.def.id === "goat"); }
    if (!goat || omen < .5) throw Error("The Goat never came: " + omen);
    let sheep = 0;
    for (let i = 0; i < 20 * 90 && !sheep; i++) { goat.hp = goat.maxHp; run(.05); sheep = w.enemies.filter(e => !e.dead && e.def.id === "leader_sheep").length; }
    Object.assign(window, { __w: w, __goat: goat });
    return { omen, sheep, hp: goat.maxHp };
  });
  assert.ok(report.sheep > 0);
  await page.evaluate(() => { window.__w.renderWorld?.(); window.__roTest.app.render(); });
  await shot(page, "goat");
  Object.assign(report, await page.evaluate(() => {
    const t = window.__roTest, w = window.__w;
    window.__goat.hp = 0; w.killEnemy(window.__goat);
    const balls = [...w.runBalls];
    t.settle(true);
    return { balls, boxes: t.Pt().materials[22898] };
  }));
  assert.ok(report.balls.includes(8)); assert.equal(report.boxes, 1);
  return report;
},
```
