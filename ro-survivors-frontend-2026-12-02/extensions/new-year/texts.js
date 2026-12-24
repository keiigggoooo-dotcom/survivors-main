// Stage, NPC, boss skill and gacha texts, keyed by the game's Spanish source strings.
const TEXTS = {
  "Festival de Año Nuevo": { en: "New Year Festival", "zh-TW": "天津跨年祭", "pt-BR": "Festival de Ano-Novo", ja: "アマツ年越し祭" },
  "Amatsu": { en: "Amatsu", "zh-TW": "天津町", "pt-BR": "Amatsu", ja: "アマツ" },
  "Campos de Amatsu": { en: "Amatsu Field", "zh-TW": "天津町原野", "pt-BR": "Campos de Amatsu", ja: "アマツフィールド" },
  "Doncella del santuario": { en: "Shrine Maiden", "zh-TW": "神社巫女", "pt-BR": "Donzela do Santuário", ja: "神社の巫女" },
  "Hablar con la doncella del santuario": { en: "Talk to the Shrine Maiden", "zh-TW": "與神社巫女交談", "pt-BR": "Falar com a Donzela do Santuário", ja: "神社の巫女と話す" },
  // Countdown.
  "Falta un minuto para el Año Nuevo": { en: "One minute to the New Year", "zh-TW": "距離新年還有一分鐘", "pt-BR": "Falta um minuto para o Ano-Novo", ja: "新年まであと1分" },
  "¡{n}!": { en: "{n}!", "zh-TW": "{n}！", "pt-BR": "{n}!", ja: "{n}！" },
  "¡Feliz Año Nuevo! Recuperas HP y te mueves más rápido": { en: "Happy New Year! You recover HP and move faster", "zh-TW": "新年快樂！恢復 HP，移動速度提升",
    "pt-BR": "Feliz Ano-Novo! Você recupera HP e se move mais rápido", ja: "あけましておめでとう！HPが回復し、移動速度が上がります" },
  "El primer amanecer del año": { en: "The first sunrise of the year", "zh-TW": "新年的第一道曙光", "pt-BR": "O primeiro nascer do sol do ano", ja: "初日の出" },
  // Boss skills and HP phases.
  "Danza de abanicos": { en: "Fan Dance", "zh-TW": "扇之舞", "pt-BR": "Dança dos Leques", ja: "扇の舞" },
  "Pétalos afilados": { en: "Razor Petals", "zh-TW": "櫻花刃", "pt-BR": "Pétalas Afiadas", ja: "花びらの刃" },
  "Hilos malditos": { en: "Cursed Strings", "zh-TW": "詛咒絲線", "pt-BR": "Fios Amaldiçoados", ja: "呪いの糸" },
  "Paso fantasma": { en: "Ghost Step", "zh-TW": "幽魂步", "pt-BR": "Passo Fantasma", ja: "幽霊歩き" },
  "Último baile": { en: "Last Dance", "zh-TW": "最後之舞", "pt-BR": "Última Dança", ja: "最後の舞" },
  "Lluvia de shuriken": { en: "Shuriken Rain", "zh-TW": "手裏劍雨", "pt-BR": "Chuva de Shuriken", ja: "手裏剣の雨" },
  "Red de alambre": { en: "Wire Net", "zh-TW": "鋼絲網", "pt-BR": "Rede de Arame", ja: "鋼糸の網" },
  "Paso de sombra": { en: "Shadow Step", "zh-TW": "影步", "pt-BR": "Passo Sombrio", ja: "影渡り" },
  "Corte veloz": { en: "Swift Slash", "zh-TW": "疾風斬", "pt-BR": "Corte Veloz", ja: "疾風斬り" },
  "Cruz de acero": { en: "Steel Cross", "zh-TW": "鋼之十字", "pt-BR": "Cruz de Aço", ja: "鋼の十字" },
  "Vendaval del abanico": { en: "Fan Gale", "zh-TW": "羽扇狂風", "pt-BR": "Vendaval do Leque", ja: "羽団扇の烈風" },
  "Salto del tengu": { en: "Tengu Leap", "zh-TW": "天狗跳", "pt-BR": "Salto do Tengu", ja: "天狗跳び" },
  "Torbellino de hojas": { en: "Leaf Whirlwind", "zh-TW": "落葉旋風", "pt-BR": "Redemoinho de Folhas", ja: "木の葉つむじ" },
  "Lluvia de plumas": { en: "Feather Rain", "zh-TW": "羽毛雨", "pt-BR": "Chuva de Penas", ja: "羽根の雨" },
  "Ojo del tifón": { en: "Eye of the Typhoon", "zh-TW": "颱風眼", "pt-BR": "Olho do Tufão", ja: "台風の目" },
  "Rebote creciente": { en: "Growing Bounce", "zh-TW": "越彈越大", "pt-BR": "Quique Crescente", ja: "ふくらむ弾み" },
  "Mochi elástico": { en: "Stretchy Mochi", "zh-TW": "麻糬拉長", "pt-BR": "Mochi Elástico", ja: "のびるお餅" },
  "Pegado al mortero": { en: "Stuck to the Mortar", "zh-TW": "黏住就搗", "pt-BR": "Preso ao Pilão", ja: "臼にくっつけ" },
  "Reparto de mochi": { en: "Sharing the Mochi", "zh-TW": "分麻糬", "pt-BR": "Partilha do Mochi", ja: "お餅のおすそ分け" },
  "Los 108 golpes": { en: "The 108 Strokes", "zh-TW": "除夕搗麻糬", "pt-BR": "Os 108 Golpes", ja: "除夜の餅つき" },
  "Aliento abrasador": { en: "Scorching Breath", "zh-TW": "灼熱吐息", "pt-BR": "Sopro Abrasador", ja: "灼熱の息" },
  "Picado ígneo": { en: "Blazing Dive", "zh-TW": "烈焰俯衝", "pt-BR": "Mergulho Flamejante", ja: "炎の急降下" },
  "Plumas ardientes": { en: "Burning Plumes", "zh-TW": "火羽雨", "pt-BR": "Plumas Ardentes", ja: "火の羽" },
  "Vuelo de llamas": { en: "Flame Flight", "zh-TW": "烈焰飛躍", "pt-BR": "Voo de Chamas", ja: "炎の飛翔" },
  "Halo de fuego": { en: "Halo of Fire", "zh-TW": "炎環", "pt-BR": "Halo de Fogo", ja: "炎の輪" },
  "Alas de fuego": { en: "Wings of Fire", "zh-TW": "火焰之翼", "pt-BR": "Asas de Fogo", ja: "炎の翼" },
  "Primer alba": { en: "First Dawn", "zh-TW": "初日烈焰", "pt-BR": "Primeira Alvorada", ja: "初日の炎" },
  "Tajo relámpago": { en: "Lightning Draw", "zh-TW": "居合斬", "pt-BR": "Saque Relâmpago", ja: "居合斬り" },
  "Carga del guerrero": { en: "Warrior's Charge", "zh-TW": "武者突擊", "pt-BR": "Investida do Guerreiro", ja: "武者の突進" },
  "Talismanes malditos": { en: "Cursed Talismans", "zh-TW": "咒符", "pt-BR": "Talismãs Amaldiçoados", ja: "呪符" },
  "Círculo de espadas": { en: "Circle of Swords", "zh-TW": "劍之圓陣", "pt-BR": "Círculo de Espadas", ja: "剣の円陣" },
  Fusileros: { en: "Firelocks", "zh-TW": "火槍隊出擊", "pt-BR": "Fuzileiros", ja: "鉄砲隊" },
  "Campanadas de medianoche": { en: "Midnight Bells", "zh-TW": "除夕鐘聲", "pt-BR": "Badaladas da Meia-Noite", ja: "除夜の鐘" },
  "Filo del nuevo año": { en: "Blade of the New Year", "zh-TW": "新年之刃", "pt-BR": "Lâmina do Ano-Novo", ja: "新年の刃" },
  // The samurai's arrival.
  "Una hoja maldita sale de su vaina…": { en: "A cursed blade leaves its sheath…", "zh-TW": "怨靈之刃緩緩出鞘……", "pt-BR": "Uma lâmina amaldiçoada deixa a bainha…", ja: "呪われた刃が鞘を離れる…" },
  "¡Ha llegado el Samurai Specter!": { en: "The Samurai Specter has arrived!", "zh-TW": "元靈武士登場了！", "pt-BR": "O Samurai Specter chegou!", ja: "怨霊武士が現れた！" },
  // Gacha and the shrine maiden's panel.
  "Cápsula de los deseos": { en: "Wish Capsule", "zh-TW": "願望轉蛋", "pt-BR": "Cápsula dos Desejos", ja: "願いのカプセル" },
  "Cápsula de Año Nuevo": { en: "New Year Capsule", "zh-TW": "元旦轉蛋", "pt-BR": "Cápsula de Ano-Novo", ja: "元旦カプセル" },
  "Cápsula sellada": { en: "Sealed Capsule", "zh-TW": "封印轉蛋", "pt-BR": "Cápsula Selada", ja: "封印カプセル" },
  Amuleto: { en: "Amulet", "zh-TW": "御守", "pt-BR": "Amuleto", ja: "お守り" },
  "Amuleto del santuario": { en: "Shrine amulet", "zh-TW": "御守平安符", "pt-BR": "Amuleto do santuário", ja: "神社のお守り" },
  "Llevar el amuleto": { en: "Carry the amulet", "zh-TW": "帶上御守", "pt-BR": "Levar o amuleto", ja: "お守りを持つ" },
  "{name} lleva un amuleto del santuario.": { en: "{name} carries a shrine amulet.", "zh-TW": "{name}帶上了御守平安符。", "pt-BR": "{name} leva um amuleto do santuário.", ja: "{name}がお守りを持ちました。" },
  "+{n} amuleto": { en: "+{n} amulet", "zh-TW": "御守 +{n}", "pt-BR": "+{n} amuleto", ja: "お守り +{n}" },
  "Fragmentos: con ellos se hace un amuleto del santuario": { en: "Fragments: they make a shrine amulet", "zh-TW": "碎片：可以用來製作御守平安符",
  "pt-BR": "Fragmentos: com eles se faz um amuleto do santuário", ja: "かけら：お守りの材料になります" },
  "Lleva el amuleto con el check de encima de Jugar: se gasta uno al entrar y el Samurai Specter sale en el {p} de las partidas (sin amuleto, en el {q}). En grupo no hace falta: sale siempre y no se gasta amuleto.": {
    en: "Carry the amulet with the check above Play: one is used when you enter and the Samurai Specter shows up in {p} of runs ({q} without one). A party needs none: it always shows up and no amulet is used.",
    "zh-TW": "勾選「開始遊戲」上方的選項即可帶上御守：進場時消耗一個，元靈武士出現的機率變為 {p}（不帶御守為 {q}）。組隊時不需要御守：元靈武士一定會出現，也不會消耗御守。",
    "pt-BR": "Leve o amuleto com o check acima de Jogar: gasta-se um ao entrar e o Samurai Specter aparece em {p} das partidas ({q} sem amuleto). Em grupo não precisa: ele sempre aparece e nenhum amuleto é gasto.",
    ja: "「プレイ」の上のチェックでお守りを持つと、入場時に1つ使い、怨霊武士が {p} の確率で出現します（なしでは {q}）。パーティーでは不要です：怨霊武士は必ず出現し、お守りも使いません。" },
  "Temporada de Año Nuevo · Amatsu": { en: "New Year season · Amatsu", "zh-TW": "跨年季 · 天津町", "pt-BR": "Temporada de Ano-Novo · Amatsu", ja: "年越しシーズン · アマツ" },
  "Cada premio da un cosmético de su colección. Un cosmético repetido da un fragmento, que se guarda en tu cuenta.": {
    en: "Each prize gives a cosmetic from its collection. A duplicate gives a fragment, kept in your account.",
    "zh-TW": "每個獎品會開出所屬收藏中的一件造型。抽到重複的造型會變成碎片，保留在帳號中。",
    "pt-BR": "Cada prêmio dá um cosmético da sua coleção. Um cosmético repetido dá um fragmento, que fica guardado na sua conta.",
    ja: "開けると、そのコレクションのコスチュームが1つ出ます。重複したコスチュームはかけらになり、アカウントに残ります。" },
  "Sale en: {ball}. Ábrela con la doncella del santuario de la plaza.": {
    en: "Comes from the {ball}: open it with the Shrine Maiden in the plaza.", "zh-TW": "從{ball}開出：到廣場找神社巫女打開。",
    "pt-BR": "Vem de: {ball}. Abra com a Donzela do Santuário na praça.", ja: "{ball}から出ます。広場の神社の巫女で開けられます。" },
  "Sale al repetir un cosmético en la gacha de la doncella del santuario.": {
    en: "Comes from a duplicate cosmetic opened with the Shrine Maiden.", "zh-TW": "在神社巫女那裡抽到重複造型時獲得。",
    "pt-BR": "Vem de um cosmético repetido na gacha da Donzela do Santuário.", ja: "神社の巫女のガチャでコスチュームが重複すると手に入ります。" },
};

// zh-TW names from the client's navigation table (navi_mob_tw.lub); the Rice Cake is
// 麻糬 on purpose: it is モチリン in Japan, and the client's 糕餅 (item 9028) reads as pastry. The Kapha already has its name in the game.
const NAMES = {
  "zh-TW": {
    Karakasa: "傘妖", "Mi Gao": "米糕", "Poison Toad": "牛蛙", Blazer: "火焰妖", "Firelock Soldier": "武士火槍兵", "Miyabi Doll": "米雅畢",
    Shinobi: "火忍西怒畢", Tengu: "天狗", "Rice Cake": "麻糬", Kasa: "火鳥", "Samurai Specter": "元靈武士",
  },
  ja: {
    Karakasa: "唐傘", "Mi Gao": "ミーガオ", "Poison Toad": "毒ガエル", Blazer: "ブレイザー", "Firelock Soldier": "鉄砲足軽", "Miyabi Doll": "雅人形",
    Shinobi: "忍者", Tengu: "天狗", "Rice Cake": "モチリン", Kasa: "カーサ", "Samurai Specter": "怨霊武士",
  },
};

// Grouped by language, as the extension registry expects.
export const NEW_YEAR_TRANSLATIONS = Object.freeze(Object.fromEntries(["en", "zh-TW", "pt-BR", "ja"].map(lang => [lang, Object.freeze({
  ...Object.fromEntries(Object.entries(TEXTS).map(([source, byLang]) => [source, byLang[lang]])), ...NAMES[lang],
})])));

// Item names (manifest English → other languages); zh-TW from the client's item table.
export const NEW_YEAR_ITEM_NAMES = Object.freeze({
  "Fox Ear Bell Ribbon": { "zh-TW": "狐狸耳朵鈴鐺髮帶", "pt-BR": "Laço de Sino com Orelhas de Raposa", ja: "狐耳の鈴リボン" },
  "Pinwheel Hat": { "zh-TW": "風車帽子", "pt-BR": "Chapéu de Cata-vento", ja: "風車の帽子" },
  "Rice Ball Hat": { "zh-TW": "御飯糰帽子", "pt-BR": "Chapéu de Onigiri", ja: "おにぎり帽" },
  "Hometown Cherry Blossom": { "zh-TW": "憂鄉之櫻", "pt-BR": "Cerejeira da Terra Natal", ja: "故郷の桜" },
  "Cherry Blossom Crown": { "zh-TW": "櫻花冠", "pt-BR": "Coroa de Cerejeira", ja: "桜の花冠" },
  "Cherry Blossom Hairpin": { "zh-TW": "櫻花髮簪", "pt-BR": "Grampo de Cerejeira", ja: "桜のかんざし" },
  "Red Pinwheel Hairpin": { "zh-TW": "紅色風車髮簪", "pt-BR": "Grampo de Cata-vento Vermelho", ja: "赤い風車のかんざし" },
  "Cherry Blossom Hat": { "zh-TW": "櫻花帽", "pt-BR": "Chapéu de Cerejeira", ja: "桜の帽子" },
  "Folding Fan in Mouth": { "zh-TW": "扇子", "pt-BR": "Leque na Boca", ja: "くわえた扇子" },
  "Lifelike Fireworks Hat": { "zh-TW": "栩栩如生煙火牛仔帽", "pt-BR": "Chapéu de Fogos de Artifício", ja: "花火のテンガロンハット" },
  "Flashy Romantic Hairpin": { "zh-TW": "浮華浪漫髮簪", "pt-BR": "Grampo Romântico Extravagante", ja: "華やかなかんざし" },
  "Fox Mask": { "zh-TW": "狐狸面具", "pt-BR": "Máscara de Raposa", ja: "キツネのお面" },
  "Crow Tengu Mask": { "zh-TW": "烏鴉天狗面具", "pt-BR": "Máscara de Tengu Corvo", ja: "烏天狗の面" },
  "Wishing Cherry Blossom": { "zh-TW": "許願櫻", "pt-BR": "Cerejeira dos Desejos", ja: "祈願の桜" },
  "Japanese Samurai Helm": { "zh-TW": "日本武士頭盔", "pt-BR": "Elmo de Samurai Japonês", ja: "武者の兜" },
  "Necromancer's Hood": { "zh-TW": "降靈師的頭巾", "pt-BR": "Capuz do Necromante", ja: "ネクロマンサーのフード" },
  "Samurai Mask": { "zh-TW": "日本武士面具", "pt-BR": "Máscara de Samurai", ja: "武者の面頬" },
  "Tengu Scroll": { "zh-TW": "天狗卷軸", "pt-BR": "Pergaminho do Tengu", ja: "天狗の巻物" },
  "Wish Capsule": { "zh-TW": "願望轉蛋", "pt-BR": "Cápsula dos Desejos", ja: "願いのカプセル" },
  "New Year Capsule": { "zh-TW": "元旦轉蛋", "pt-BR": "Cápsula de Ano-Novo", ja: "元旦カプセル" },
  "Sealed Capsule": { "zh-TW": "封印轉蛋", "pt-BR": "Cápsula Selada", ja: "封印カプセル" },
  "Blade Lost in Darkness": { "zh-TW": "斷柄之刀", "pt-BR": "Lâmina Perdida na Escuridão", ja: "闇に沈んだ刃" },
  "Shrine Amulet": { "zh-TW": "御守平安符", "pt-BR": "Amuleto do Santuário", ja: "神社のお守り" },
  "Large Cherry Blossom Branch": { "zh-TW": "大型櫻花樹枝", "pt-BR": "Ramo Grande de Cerejeira", ja: "大きな桜の枝" },
  "Miyabi Doll Egg": { "zh-TW": "米雅畢寵物蛋", "pt-BR": "Ovo de Miyabi Doll", ja: "雅人形の卵" },
  "Shinobi Egg": { "zh-TW": "火忍西怒畢寵物蛋", "pt-BR": "Ovo de Shinobi", ja: "忍者の卵" },
  "Rice Cake Egg": { "zh-TW": "麻糬寵物蛋", "pt-BR": "Ovo de Rice Cake", ja: "モチリンの卵" },
  "Samurai Specter Egg": { "zh-TW": "元靈武士寵物蛋", "pt-BR": "Ovo de Samurai Specter", ja: "怨霊武士の卵" },
  "Firecracker": { "zh-TW": "鞭炮", "pt-BR": "Bombinha", ja: "爆竹" },
});

// The Wiki's paragraphs: [zh-TW, en, pt-BR, es, ja].
export const NEW_YEAR_WIKI = Object.freeze({
  // The shrine maiden's entry in the south gate list.
  npc: [
    "在節慶主持人右側。開轉蛋、製作御守，或前往天津町參加跨年祭。",
    "To the right of the host. Open capsules or visit Amatsu.",
    "À direita da anfitriã. Abra cápsulas ou visite Amatsu.",
    "A la derecha de la anfitriona. Abre cápsulas o visita Amatsu.",
    "案内人の右側です。カプセルを開けたり、アマツに行ったりできます。",
  ],
  // The stage's note in the expedition list.
  stage: [
    "向神社巫女出發，沒有門檻，但魔物是 Lv 95–99，強度高於冰之洞窟。從除夕傍晚打到元旦日出：14:00 跨年，倒數結束時恢復 30% HP，並提高移動速度 12%，持續 60 秒，火鳥同時登場。擊敗火鳥後，元靈武士有 20% 機率出現，帶上御守平安符或組隊時必定出現。",
    "Depart with the Shrine Maiden. No requirement, but the monsters are Lv 95–99 and stronger than the Ice Dungeon's. The run goes from New Year's Eve at dusk to the first sunrise. Midnight strikes at 14:00: it restores 30% HP and gives 12% movement speed for 60 seconds, and Kasa appears. Once it falls, the Samurai Specter has a 20% chance to follow, or always with a shrine amulet or in a party.",
    "Parta com a Donzela do Santuário. Não há requisito, mas os monstros são Nv. 95–99 e mais fortes que os da Caverna de Gelo. A partida vai do entardecer de 31 de dezembro ao primeiro nascer do sol. A meia-noite chega aos 14:00: recupera 30% do HP, dá 12% de velocidade de movimento por 60 segundos, e Kasa aparece. Ao derrotá-la, o Samurai Specter tem 20% de chance de surgir, ou sempre com um amuleto do santuário ou em grupo.",
    "Sal con la Doncella del santuario. No hay requisito, pero los monstruos son Nv. 95–99 y más fuertes que los de la Cueva de Hielo. La partida va del atardecer de Nochevieja al primer amanecer. La medianoche llega a los 14:00: recupera un 30% de HP y da un 12% de velocidad de movimiento durante 60 segundos, y aparece Kasa. Al derrotarla, el Samurai Specter tiene un 20% de probabilidad de salir, o siempre con un amuleto del santuario o en grupo.",
    "神社の巫女から出発します。入場条件はありませんが、モンスターは Lv 95–99 で、アイスダンジョンより強力です。大晦日の夕方から初日の出まで戦います。14:00 に年が明け、HP が30%回復し、60秒間移動速度が12%上がります。同時にカーサが現れます。倒すと20%の確率で怨霊武士が出現し、神社のお守りを持つかパーティーなら必ず出現します。",
  ],
  // The festivals chapter.
  festival: [
    "找神社巫女開轉蛋，重複造型的碎片可以做御守平安符。火槍兵會在遠處射擊，優先靠近擊倒。",
    "Open capsules with the Shrine Maiden, and turn duplicate fragments into shrine amulets. Firelock Soldiers shoot from afar, so close in on them.",
    "Abra cápsulas com a Donzela do Santuário e troque os fragmentos por amuletos do santuário. Os Firelock Soldiers atiram de longe: aproxime-se deles.",
    "Abre cápsulas con la Doncella del santuario y convierte los fragmentos en amuletos. Los Firelock Soldiers disparan de lejos: acércate a ellos.",
    "神社の巫女のところでカプセルを開けられます。重複のかけらはお守りになります。鉄砲足軽は遠くから撃ってくるので、近づいて倒しましょう。",
  ],
});
