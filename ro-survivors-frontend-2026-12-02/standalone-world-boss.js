// Hunt reports for the shared world map and solo or party dungeon (default).
import { leaveBattle } from "./standalone-battle-entry.js";
import { BOSS_MODES, WORLD_BOSS_REPORT_SECS, WORLD_BOSS_MAX_BURROWS, WORLD_BOSS_NOTICE_MINUTES, WORLD_BOSS_RESULT_MINUTES, WORLD_BOSS_LOOT_TIER, WORLD_BOSS_RELIC_QUALITY, BOSSES, bossOf, isBossCard, bossLoot, lootShares, worldBossShare, worldBossPhase, worldBossWholePoints } from "./standalone-world-boss-protocol.js";

const PLAYER_KEY = "ro-survivors.world-boss.v1";

// Every line that names a boss or describes it, by its key in BOSSES. A new boss
// needs all of them. text(es, en, zh, pt, ja).
const BOSS_TEXT = {
  maya: text => ({
    name: text("Maya", "Maya", "蟻后", "Maya", "マヤー"),
    egg: text("Huevo de Maya", "Maya Egg", "蟻后寵物蛋", "Ovo de Maya", "マヤーの卵"),
    card: text("Carta de Maya", "Maya Card", "蟻后卡片", "Carta Maya", "マヤーカード"),
    // Prize table: gear is the tier ("T4"), burrow a percentage and odds the last hit's
    // items with theirs (prizeOdds).
    prizes: ({ gear, burrow, rankLimit, odds }) => ({
      burrow: text(`Cada vez que Maya se esconde, hay un ${burrow} de probabilidad de que suelte una pieza de equipo ${gear}.`,
        `Each time Maya burrows, she has a ${burrow} chance to drop one ${gear} item.`,
        `每次鑽地有 ${burrow} 機率掉落一件 ${gear} 裝備。`,
        `Cada vez que Maya se esconde, há ${burrow} de chance de cair um equipamento ${gear}.`,
        `地中に潜るたびに${burrow}の確率で${gear}装備が1個ドロップします。`),
      participation: text(`Si sigues en combate al ganar, recibes el huevo de Maya o una pieza ${gear} si ya la tienes.`,
        `Stay in the hunt until the shared HP reaches zero to earn Maya’s egg, or one ${gear} item if you already own her.`,
        `全服擊敗蟻后時仍在場，結算可得蟻后寵物蛋。已持有蟻后者改得一件 ${gear} 裝備。`,
        `Se estiver na luta quando Maya cair, receba o ovo dela ou um equipamento ${gear} se já a tiver.`,
        `全体HPがゼロになった時に参戦中ならマヤーの卵を獲得。所持済みなら${gear}装備を1個獲得。`),
      contribution: text(`Si estás entre los ${rankLimit} primeros por puntos y sigues en combate al ganar, recibes una pieza de equipo ${gear} de calidad Reliquia adicional.`,
        `Finish in the top ${rankLimit} by hunt points and stay until victory to earn one extra piece of ${gear} Relic gear.`,
        `全服擊敗蟻后時仍在場的累積討伐點前 ${rankLimit} 名，各加發一件 ${gear} 聖物裝備。可與參與獎、最後一擊獎勵疊加。`,
        `Se ficar entre os ${rankLimit} primeiros em pontos e lutar até a vitória, você ganha mais um equipamento ${gear} de qualidade Relíquia.`,
        `討伐時に参戦中で累積ポイント上位${rankLimit}位以内なら、${gear}のレリック装備を追加で1個獲得します。`),
      lastHit: text(`Un premio extra: ${odds}. El equipo es ${gear} de calidad Reliquia.`,
        `One extra reward: ${odds}. Gear is always ${gear} Relic.`,
        `額外抽一份獎品：${odds}。裝備皆為 ${gear} 聖物。`,
        `Um prêmio extra: ${odds}. O equipamento é ${gear} de qualidade Relíquia.`,
        `追加報酬は${odds}。装備はすべて${gear}のレリック品質です。`),
    }),

    // Event feed, HUD, panel and ticker. {name} is a player.
    drivenOff: text("{name} hace que Maya se esconda en el nido", "{name} drives Maya back underground", "{name} 讓蟻后鑽回地底", "{name} faz Maya se esconder no ninho", "{name} がマヤーを地中に追い返した"),
    phase2: text("¡La Maya de todos empieza a poner huevos!", "Everyone's Maya starts laying eggs!", "全服蟻后進入產卵期！", "A Maya de todos começou a pôr ovos!", "全員のマヤーが産卵期に入った！"),
    phase3: text("¡La Maya de todos entra en furia!", "Everyone's Maya is enraged!", "全服蟻后進入狂怒！", "A Maya de todos entrou em fúria!", "全員のマヤーが怒り狂った！"),
    low: text("¡A la Maya de todos le queda un 10 %!", "Everyone's Maya is down to 10%!", "全服蟻后只剩 10%！", "A Maya de todos está com 10%!", "全員のマヤー、残り 10%！"),
    defeated: text("¡Maya derrotada por todos!", "Maya defeated by everyone!", "全服已擊敗蟻后！", "Maya derrotada por todos!", "全員でマヤーを撃破！"),
    escaped: text("Se acabó el tiempo: Maya vuelve al fondo del nido", "Time is up: Maya retreats into the nest", "時間到：蟻后退回巢穴深處", "Acabou o tempo: Maya volta ao fundo do ninho", "時間切れ：マヤーは巣の奥へ退いた"),
    retreated: text("Maya volvió al fondo del nido", "Maya retreated into the nest", "蟻后退回巢穴深處", "Maya voltou ao fundo do ninho", "マヤーは巣の奥へ退いた"),
    gone: text("Escapó", "Escaped", "蟻后已退回巢穴", "Escapou", "逃走"),
    pool: text("Maya mundial", "World Maya", "全服蟻后", "Maya mundial", "ワールドマヤー"),
    here: text("¡Maya está aquí!", "Maya is here!", "蟻后出現中！", "Maya está aqui!", "マヤー出現中！"),
    sharedMap: text("Todos luchan contra la misma Maya. Hasta {n} jugadores por mapa.", "Everyone fights the same Maya. Up to {n} players per map.", "大家在同一張地圖迎戰同一隻蟻后，每張地圖最多 {n} 人。", "Todos enfrentam a mesma Maya. Até {n} jogadores por mapa.", "全員が同じマップで同じマヤーと戦います。1マップ最大{n}人。"),

    // How a run ended, on the result screen.
    endings: {
      time: text("Se acabó el tiempo de esta partida: Maya se esconde en el nido.", "This run is over: Maya burrows back into the nest.", "本場時間到：蟻后鑽回地底。", "O tempo desta partida acabou: Maya se esconde no ninho.", "今回の時間切れ：マヤーは地中に潜った。"),
      escaped: text("Se acabó el tiempo del evento: Maya vuelve al fondo del nido.", "The event is over: Maya retreats into the nest.", "討伐時間結束：蟻后退回巢穴深處。", "O evento acabou: Maya volta ao fundo do ninho.", "討伐時間終了：マヤーは巣の奥へ退いた。"),
      defeated: text("¡Maya ha caído para todos!", "Maya has fallen for everyone!", "全服已擊敗蟻后！", "Maya caiu para todos!", "全員でマヤーを撃破！"),
    },

    // Announcements during the battle (build/main). {n} is a number of points.
    startParty: text("cada uno suma el daño que hace a la Maya de todos", "everyone's own damage counts towards everyone's Maya", "隊伍裡每個人的傷害各自計入全服血量", "o dano de cada um conta para a Maya de todos", "各自のダメージが全員のマヤーに加算される"),
    startSolo: text("tu daño cuenta para la Maya de todos", "your damage counts towards everyone's Maya", "你的傷害會計入全服血量", "seu dano conta para a Maya de todos", "あなたのダメージが全員のマヤーに加算される"),
    burrowed: text("¡Maya se esconde en el nido! +{n} puntos", "Maya burrows into the nest! +{n} points", "蟻后鑽回地底！+{n} 討伐點", "Maya se esconde no ninho! +{n} pontos", "マヤーが巣に潜った！ +{n} ポイント"),
    dropped: text("¡Maya ha soltado un botín!", "Maya dropped loot!", "蟻后掉落了戰利品！", "Maya deixou cair um espólio!", "マヤーが戦利品を落とした！"),
    runOver: text("¡Fin de la partida! Maya se esconde en el nido", "Run over! Maya burrows back into the nest", "本場結束！蟻后鑽回地底", "Fim da partida! Maya se esconde no ninho", "今回はここまで！ マヤーは地中に潜った"),

    // Special dungeon page and party trip. minutes is the length of a run.
    tripSummary: minutes => text(`Dificultad estándar fija a velocidad ×2 · Maya aparece al entrar · ${minutes} minutos por partida · cada uno suma sus puntos`,`Fixed standard difficulty at 2× speed · Maya appears on entry · ${minutes} minutes a run · everyone scores their own points`,`固定標準難度與 2 倍速 · 進場即迎戰蟻后 · 一場 ${minutes} 分鐘 · 每人各自計點`,`Dificuldade padrão fixa em velocidade 2× · Maya aparece ao entrar · ${minutes} minutos por partida · cada um soma seus pontos`,`難易度は標準・2倍速で固定 · 入場と同時にマヤー出現 · 1回${minutes}分 · ポイントは各自`),
    rules: ({ world, minutes }) => [
        text("Maya aparece en el centro al entrar.","Maya appears in the central chamber as soon as you enter.","進場即在地圖中央迎戰蟻后。","Maya aparece no centro assim que você entra.","入場と同時にマップ中央にマヤーが出現します。"),
        ...world?[
          text("Todos luchan en el mismo mapa contra la misma Maya. Entra a solas o con tu grupo, siempre juntos en el mismo mapa.","Everyone fights the same Maya on one map. Join alone or as a party, which always enters the same map.","大家在同一張地圖打同一隻蟻后。可單人或整隊進場，隊友一定在同一張地圖，討伐點各自計算。","Todos enfrentam a mesma Maya no mesmo mapa. Entre a sós ou em grupo, sempre juntos no mesmo mapa.","全員が同じマップで同じマヤーと戦います。ソロでもパーティでも参加でき、パーティは必ず同じマップに入場します。"),
          text("La lucha sigue mientras eliges cartas. Si se corta la conexión, tu partida espera hasta recuperarla.","The fight goes on while you pick cards. If the connection drops, your run waits until it is back.","選卡片時戰鬥不會暫停。斷線時會停下來等待重新連線。","A luta continua enquanto você escolhe cartas. Se a conexão cair, sua partida espera até voltar.","カードを選ぶ間も戦闘は続きます。接続が切れると、回復するまで待機します。"),
        ]:[text("Cada jugador o grupo lucha en su propio mapa contra su propia Maya.","Each player or party fights their own Maya on their own map.","單人或組隊，在自己的地圖各打各的蟻后。","Cada jogador ou grupo enfrenta sua própria Maya em seu próprio mapa.","ソロまたはパーティごとに、専用マップで専用のマヤーと戦います。")],
        text("Mientras quede vida compartida, Maya se esconde y se recupera al vaciarse su barra.","While shared HP remains, emptying Maya’s own bar makes her burrow and recover.","全服血量歸零前，打空蟻后的血條會讓她鑽地回滿。","Enquanto houver vida compartilhada, Maya se esconde e se recupera quando a barra dela esvazia.","全体HPが残っている間は、マヤーのHPがゼロになると地中に潜って全回復します。"),
        text("Cada vez que se esconde, deja un cofre con objetos que solo duran esta partida.","Each burrow drops a chest. Its items last only for this run.",world?"蟻后每次鑽地，這一輪出過力的人各得一個寶箱，開箱抽到的道具僅限本場使用。":"蟻后每次鑽地都會掉落一個寶箱，開箱抽到的道具僅限本場使用。","Cada vez que Maya se esconde, deixa um baú com itens que só valem nesta partida.","地中に潜るたびに宝箱を1個落とします。中のアイテムは今回の戦闘でのみ使えます。"),
        text(`Cada partida dura ${minutes} minutos desde su llegada; tu daño cuenta para la Maya de todos.`,`Each run lasts ${minutes} minutes from her arrival; your damage counts towards everyone's Maya.`,`每場從蟻后登場起算 ${minutes} 分鐘；你的傷害會計入全服蟻后。`,`Cada partida dura ${minutes} minutos desde a chegada dela; seu dano conta para a Maya de todos.`,`1回はマヤー出現から${minutes}分。ダメージは全員のマヤーに加算される。`),
    ],
  }),
  phreeoni: text => ({
    name: text("Phreeoni", "Phreeoni", "皮里恩", "Phreeoni", "フリオニ"),
    egg: text("Huevo de Phreeoni", "Phreeoni Egg", "皮里恩寵物蛋", "Ovo de Phreeoni", "フリオニの卵"),
    card: text("Carta de Phreeoni", "Phreeoni Card", "皮里恩卡片", "Carta Phreeoni", "フリオニカード"),
    prizes: ({ gear, burrow, rankLimit, odds }) => ({
      burrow: text(`Cada vez que Phreeoni se entierra, hay un ${burrow} de probabilidad de que suelte una pieza de equipo ${gear}.`,
        `Each time Phreeoni burrows, he has a ${burrow} chance to drop one ${gear} item.`,
        `每次鑽進沙裡有 ${burrow} 機率掉落一件 ${gear} 裝備。`,
        `Cada vez que Phreeoni se enterra, há ${burrow} de chance de cair um equipamento ${gear}.`,
        `砂に潜るたびに${burrow}の確率で${gear}装備が1個ドロップします。`),
      participation: text(`Si sigues en combate al ganar, recibes el huevo de Phreeoni o una pieza ${gear} si ya lo tienes.`,
        `Stay in the hunt until the shared HP reaches zero to earn Phreeoni’s egg, or one ${gear} item if you already own him.`,
        `全服擊敗皮里恩時仍在場，結算可得皮里恩寵物蛋。已持有皮里恩者改得一件 ${gear} 裝備。`,
        `Se estiver na luta quando Phreeoni cair, receba o ovo dele ou um equipamento ${gear} se já o tiver.`,
        `全体HPがゼロになった時に参戦中ならフリオニの卵を獲得。所持済みなら${gear}装備を1個獲得。`),
      contribution: text(`Si estás entre los ${rankLimit} primeros por puntos y sigues en combate al ganar, recibes una pieza de equipo ${gear} de calidad Reliquia adicional.`,
        `Finish in the top ${rankLimit} by hunt points and stay until victory to earn one extra piece of ${gear} Relic gear.`,
        `全服擊敗皮里恩時仍在場的累積討伐點前 ${rankLimit} 名，各加發一件 ${gear} 聖物裝備。可與參與獎、最後一擊獎勵疊加。`,
        `Se ficar entre os ${rankLimit} primeiros em pontos e lutar até a vitória, você ganha mais um equipamento ${gear} de qualidade Relíquia.`,
        `討伐時に参戦中で累積ポイント上位${rankLimit}位以内なら、${gear}のレリック装備を追加で1個獲得します。`),
      lastHit: text(`Un premio extra: ${odds}. El equipo es ${gear} de calidad Reliquia.`,
        `One extra reward: ${odds}. Gear is always ${gear} Relic.`,
        `額外抽一份獎品：${odds}。裝備皆為 ${gear} 聖物。`,
        `Um prêmio extra: ${odds}. O equipamento é ${gear} de qualidade Relíquia.`,
        `追加報酬は${odds}。装備はすべて${gear}のレリック品質です。`),
    }),

    drivenOff: text("{name} hace que Phreeoni se entierre en la arena", "{name} drives Phreeoni back under the sand", "{name} 讓皮里恩鑽回沙裡", "{name} faz Phreeoni se enterrar na areia", "{name} がフリオニを砂の中に追い返した"),
    phase2: text("¡El Phreeoni de todos tiene hambre!", "Everyone's Phreeoni is hungry!", "全服皮里恩餓了！", "O Phreeoni de todos está com fome!", "全員のフリオニが腹を空かせた！"),
    phase3: text("¡El Phreeoni de todos se vuelve voraz!", "Everyone's Phreeoni turns ravenous!", "全服皮里恩進入暴食！", "O Phreeoni de todos ficou voraz!", "全員のフリオニが暴食状態に！"),
    low: text("¡Al Phreeoni de todos le queda un 10 %!", "Everyone's Phreeoni is down to 10%!", "全服皮里恩只剩 10%！", "O Phreeoni de todos está com 10%!", "全員のフリオニ、残り 10%！"),
    defeated: text("¡Phreeoni derrotado por todos!", "Phreeoni defeated by everyone!", "全服已擊敗皮里恩！", "Phreeoni derrotado por todos!", "全員でフリオニを撃破！"),
    escaped: text("Se acabó el tiempo: Phreeoni desaparece bajo la arena", "Time is up: Phreeoni vanishes under the sand", "時間到：皮里恩潛回沙漠深處", "Acabou o tempo: Phreeoni some sob a areia", "時間切れ：フリオニは砂の奥へ消えた"),
    retreated: text("Phreeoni desapareció bajo la arena", "Phreeoni vanished under the sand", "皮里恩潛回沙漠深處", "Phreeoni sumiu sob a areia", "フリオニは砂の奥へ消えた"),
    gone: text("Escapó", "Escaped", "皮里恩已潛回沙漠", "Escapou", "逃走"),
    pool: text("Phreeoni mundial", "World Phreeoni", "全服皮里恩", "Phreeoni mundial", "ワールドフリオニ"),
    here: text("¡Phreeoni está aquí!", "Phreeoni is here!", "皮里恩出現中！", "Phreeoni está aqui!", "フリオニ出現中！"),
    sharedMap: text("Todos luchan contra el mismo Phreeoni. Hasta {n} jugadores por mapa.", "Everyone fights the same Phreeoni. Up to {n} players per map.", "大家在同一張地圖迎戰同一隻皮里恩，每張地圖最多 {n} 人。", "Todos enfrentam o mesmo Phreeoni. Até {n} jogadores por mapa.", "全員が同じマップで同じフリオニと戦います。1マップ最大{n}人。"),

    endings: {
      time: text("Se acabó el tiempo de esta partida: Phreeoni se entierra en la arena.", "This run is over: Phreeoni burrows back into the sand.", "本場時間到：皮里恩鑽回沙裡。", "O tempo desta partida acabou: Phreeoni se enterra na areia.", "今回の時間切れ：フリオニは砂に潜った。"),
      escaped: text("Se acabó el tiempo del evento: Phreeoni desaparece bajo la arena.", "The event is over: Phreeoni vanishes under the sand.", "討伐時間結束：皮里恩潛回沙漠深處。", "O evento acabou: Phreeoni some sob a areia.", "討伐時間終了：フリオニは砂の奥へ消えた。"),
      defeated: text("¡Phreeoni ha caído para todos!", "Phreeoni has fallen for everyone!", "全服已擊敗皮里恩！", "Phreeoni caiu para todos!", "全員でフリオニを撃破！"),
    },

    startParty: text("cada uno suma el daño que hace al Phreeoni de todos", "everyone's own damage counts towards everyone's Phreeoni", "隊伍裡每個人的傷害各自計入全服血量", "o dano de cada um conta para o Phreeoni de todos", "各自のダメージが全員のフリオニに加算される"),
    startSolo: text("tu daño cuenta para el Phreeoni de todos", "your damage counts towards everyone's Phreeoni", "你的傷害會計入全服血量", "seu dano conta para o Phreeoni de todos", "あなたのダメージが全員のフリオニに加算される"),
    burrowed: text("¡Phreeoni se entierra en la arena! +{n} puntos", "Phreeoni burrows into the sand! +{n} points", "皮里恩鑽進沙裡！+{n} 討伐點", "Phreeoni se enterra na areia! +{n} pontos", "フリオニが砂に潜った！ +{n} ポイント"),
    dropped: text("¡Phreeoni ha soltado un botín!", "Phreeoni dropped loot!", "皮里恩掉落了戰利品！", "Phreeoni deixou cair um espólio!", "フリオニが戦利品を落とした！"),
    runOver: text("¡Fin de la partida! Phreeoni se entierra en la arena", "Run over! Phreeoni burrows back into the sand", "本場結束！皮里恩鑽回沙裡", "Fim da partida! Phreeoni se enterra na areia", "今回はここまで！ フリオニは砂に潜った"),

    tripSummary: minutes => text(`Dificultad estándar fija a velocidad ×2 · Phreeoni aparece al entrar · ${minutes} minutos por partida · cada uno suma sus puntos`, `Fixed standard difficulty at 2× speed · Phreeoni appears on entry · ${minutes} minutes a run · everyone scores their own points`, `固定標準難度與 2 倍速 · 進場即迎戰皮里恩 · 一場 ${minutes} 分鐘 · 每人各自計點`, `Dificuldade padrão fixa em velocidade 2× · Phreeoni aparece ao entrar · ${minutes} minutos por partida · cada um soma seus pontos`, `難易度は標準・2倍速で固定 · 入場と同時にフリオニ出現 · 1回${minutes}分 · ポイントは各自`),
    rules: ({ world, minutes }) => [
      text("Phreeoni aparece en el claro central al entrar.", "Phreeoni appears in the central clearing as soon as you enter.", "進場即在沙漠中央的空地迎戰皮里恩。", "Phreeoni aparece na clareira central assim que você entra.", "入場と同時に砂漠中央の広場にフリオニが出現します。"),
      world ? text("Todos luchan en el mismo mapa contra el mismo Phreeoni.", "Everyone fights the same Phreeoni on one map.", "大家在同一張地圖打同一隻皮里恩。", "Todos enfrentam o mesmo Phreeoni no mesmo mapa.", "全員が同じマップで同じフリオニと戦います。")
        : text("Cada jugador o grupo lucha en su propio mapa contra su propio Phreeoni.", "Each player or party fights their own Phreeoni on their own map.", "單人或組隊，在自己的地圖各打各的皮里恩。", "Cada jogador ou grupo enfrenta seu próprio Phreeoni em seu próprio mapa.", "ソロまたはパーティごとに、専用マップで専用のフリオニと戦います。"),
      text("Cuando abre la boca te aspira. Golpéala de frente para hacer más daño y aléjate de la zona roja antes de que muerda. ¡Cuidado con la petrificación! Sal del círculo en cuanto aparezca a tus pies.", "When he opens his mouth he sucks you in. Hit it from the front for extra damage, and leave the red area before he bites. Beware of Petrify: leave the circle as soon as it appears under you.", "他張口時會把人吸過去。從正面打嘴巴傷害更高，但咬下前一定要離開紅色範圍。小心石化，腳下出現圓圈就快走出去。", "Quando ele abre a boca, suga você. Ataque-a de frente para causar mais dano e saia da área vermelha antes da mordida. Cuidado com Petrificar: saia do círculo assim que ele aparecer sob você.", "口を開けると吸い込まれます。正面から口を攻撃するとダメージが増えます。噛みつく前に赤い範囲から離れてください。石化に注意：足元に円が出たらすぐ外へ出ましょう。"),
      text("Mientras quede vida compartida, Phreeoni se entierra y se recupera al vaciarse su barra.", "While shared HP remains, emptying Phreeoni’s own bar makes him burrow and recover.", "全服血量歸零前，打空皮里恩的血條會讓他鑽進沙裡回滿。", "Enquanto houver vida compartilhada, Phreeoni se enterra e se recupera quando a barra dele esvazia.", "全体HPが残っている間は、フリオニのHPがゼロになると砂に潜って全回復します。"),
      text("Cada vez que se entierra, deja un cofre con objetos que solo duran esta partida.", "Each burrow drops a chest. Its items last only for this run.", "皮里恩每次鑽沙都會掉落一個寶箱，開箱抽到的道具僅限本場使用。", "Cada vez que Phreeoni se enterra, deixa um baú com itens que só valem nesta partida.", "砂に潜るたびに宝箱を1個落とします。中のアイテムは今回の戦闘でのみ使えます。"),
      text(`Cada partida dura ${minutes} minutos desde su llegada; tu daño cuenta para el Phreeoni de todos.`, `Each run lasts ${minutes} minutes from his arrival; your damage counts towards everyone's Phreeoni.`, `每場從皮里恩登場起算 ${minutes} 分鐘；你的傷害會計入全服皮里恩。`, `Cada partida dura ${minutes} minutos desde a chegada dele; seu dano conta para o Phreeoni de todos.`, `1回はフリオニ出現から${minutes}分。ダメージは全員のフリオニに加算される。`),
    ],
  }),
};
// The lines of the boss that an event has now.
export const bossText = (mode, text) => BOSS_TEXT[BOSS_MODES[mode].boss](text);

export function bossModeName(mode, text) {
  return mode === "world" ? text("Jefe mundial", "World boss", "世界王", "Chefe mundial", "ワールドボス")
    : text("Jefe de mazmorra", "Dungeon boss", "副本王", "Chefe de masmorra", "ダンジョンボス");
}
export function bossTitle(mode, text) {
  return bossModeName(mode, text) + text(": ", ": ", "：", ": ", "：") + bossText(mode, text).name;
}

// A random id per browser profile; it only ties reports to one ranking entry.
export function worldBossPlayerId(storage = globalThis.localStorage, random = globalThis.crypto) {
  try {
    const saved = JSON.parse(storage.getItem(PLAYER_KEY) ?? "null");
    if (typeof saved?.pid === "string" && /^[A-Za-z0-9_-]{16,40}$/.test(saved.pid)) return saved.pid;
  } catch {}
  const bytes = random.getRandomValues(new Uint8Array(18));
  const pid = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  try { storage.setItem(PLAYER_KEY, JSON.stringify({ pid })); } catch {}
  return pid;
}

export async function worldBossServer(configLoader = () => fetch(new URL("./standalone-party-config.json", import.meta.url)).then(r => r.json()), mode = "dungeon") {
  try {
    const config = await configLoader();
    if (config?.enabled !== true || typeof config.serverUrl !== "string") return null;
    const url = new URL(config.serverUrl);
    if (!(url.protocol === "https:" || url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname))) return null;
    if (!url.pathname.endsWith("/")) url.pathname += "/";
    return new URL(BOSS_MODES[mode].path, url).href;
  } catch { return null; }
}

// One POST: status for this player, optionally with a report. HTTP throttling
// is separate from the points budget in a successful report.
export async function askWorldBoss(endpoint, body, fetchImpl = globalThis.fetch) {
  if (!endpoint) return { error: "server" };
  try {
    const response = await fetchImpl(endpoint, { method: "POST", signal: globalThis.AbortSignal?.timeout?.(4000), headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (response.status === 409) return {error:"battle_expired"};
    if (response.status === 429) {
      const seconds = Number(response.headers?.get("Retry-After"));
      return { error: "rate", retryAfter: Number.isFinite(seconds) && seconds > 0 ? seconds : WORLD_BOSS_REPORT_SECS };
    }
    if (!response.ok) return { error: response.status === 400 ? "rejected" : "server" };
    const view = await response.json();
    if (typeof view?.active !== "boolean" || (view.active && !view.event)) return { error: "server" };
    if (body.run) {
      const report = view.report;
      const validPoints = n => Number.isFinite(n) && n >= 0 && n <= body.points;
      if (!report?.reason || !validPoints(report.accepted) ||
          (report.previousAccepted != null && !validPoints(report.previousAccepted))) return { error: "server" };
    }
    return view;
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.name === "AbortError") return { error: "timeout" };
    return { error: error?.name === "SyntaxError" ? "server" : "network" };
  }
}

function runId(random = globalThis.crypto) {
  return Array.from(random.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, "0")).join("");
}

// Batch damage and burrows. Retry the same report number to avoid double
// counting. settle() drains pending reports. Parties can join before a view.
export function createWorldBossRun({ endpoint, access = null, pid, name, job, view = null, mode = "dungeon", fetchImpl = globalThis.fetch, random = globalThis.crypto }) {
  if (access) {
    pid = access.pid;
    // The signed device proof and admission token are never player ids.
    try { localStorage.setItem(PLAYER_KEY, JSON.stringify({pid})); } catch {}
  }
  let pending = 0, pendingDamage = 0, burrows = 0, batch = null, seq = 0, busy = null;
  const listeners = new Set();
  const run = {
    id: access?.run ?? runId(random), entry:access?.entry, mode, pid, name, state: view, receivedAt: Date.now(), replaced: false, earned: 0, sent: 0, failures: 0, game: null, closed: false,
    // Set by the battle: seconds left in this run, and how it ended ("time",
    // "escaped", "defeated", "dead", or why the shared map let go), for the HUD and the result screen.
    left: null, ended: null, landedLastHit: false, lastHitReward: null, participation: null, rankReward: null,
    error: null, retryAt: 0,
    // The shared map (standalone-world-boss-arena.js) and the seat to ask for.
    arena: null, arenaSeat: null,
    get outstanding() { return pending + (batch?.points ?? 0); },
    joined: !!view?.active && !!view.event && !view.event.result, finished: false,
    // The event this run belongs to; points never go to a later one.
    eventId: access?.eventId ?? view?.event?.id ?? null,
    // Burrow bonuses grant points without removing HP. Keep the damage and
    // points together when a batch is retried while combat continues.
    add(points, damage = 0) {
      if (points > 0 && !run.closed && !run.finishing) {
        pending += points; pendingDamage += damage; run.earned += points;
      }
    },
    burrow() { if (!run.closed) burrows = Math.min(WORLD_BOSS_MAX_BURROWS, burrows + 1); },
    share() { const event = run.state?.event; return event ? event.share ?? worldBossShare(event.left, event.max) : 1; },
    phase() { return run.state?.event?.phase ?? worldBossPhase(run.share()); },
    open() { const event = run.state?.event; return !!run.state?.active && !!event && !event.result && run.ours(); },
    // Whether this run's event gives items. The dashboard can turn them off for a test.
    prizes: view?.event?.prizes !== false,
    // The items and chances of this run's event (bossLoot).
    loot: bossLoot(mode, view?.event?.loot),
    ours() { const event = run.state?.event; return !run.eventId || !event || event.id === run.eventId; },
    // How this run's event ended, if it has: a newer event means its time ran out.
    over() { const event = run.state?.event; return !event ? null : !run.ours() ? "escaped" : event.result; },
    claimRankReward() { return claimRankReward(run, endpoint, fetchImpl); },
    async confirmParticipation() {
      if (!run.entry || !run.prizes || run.ended!=="defeated" || !run.joined || run.replaced) return;
      run.participationConfirmed = false;
      const base = await endpoint;
      const body = JSON.stringify({kind:"anon",id:run.pid,eventId:run.eventId,run:run.id,entry:run.entry,claimId:runId()});
      for (let i=0; i<2 && !run.closed; i++) {
        try {
          const response = await fetchImpl(base+"/participation",{method:"POST",body,
            headers:{"content-type":"application/json"},signal:AbortSignal.timeout(3500)});
          if (response.status===503) continue;
          if (!response.ok) return;
          const {status} = await response.json();
          run.participationConfirmed = status==="granted" || (i>0 && status==="replayed");
          return;
        } catch { /* one retry with the original receipt id */ }
      }
    },
    onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    flush() {
      if (run.finished || run.closed || Date.now() < run.retryAt) return Promise.resolve();
      busy ??= (async () => {
        // A returning contributor can be present at victory before landing
        // another hit. Bind this run once, without adding points or requests.
        const returning = seq === 0 && run.state?.me?.rank;
        if (!batch && (pending > 0 || returning) && run.open() && !run.replaced) {
          batch = { eventId: run.eventId, seq: ++seq, points: pending, rawDamage: pendingDamage, ...burrows ? { burrows } : {} };
          pending = 0; pendingDamage = 0; burrows = 0;
        }
        const who = { kind: "anon", id: pid, name, job, boss: BOSS_MODES[mode].boss };
        if (access && (mode === "dungeon" || batch)) {
          Object.assign(who,{entry:run.entry,liveRun:run.id,eventId:run.eventId});
        }
        const body = batch ? { ...who, run: run.id, ...batch } : who;
        const answer = await askWorldBoss(await endpoint, body, fetchImpl);
        if (run.finished) return;
        run.error = answer.error ?? null;
        run.retryAt = answer.error === "rate" ? Date.now() + answer.retryAfter * 1000 : 0;
        if (run.error) {
          if (run.error === "battle_expired") {
            run.expired = run.replaced = true;
            run.joined = run.prizes = false;
            batch = null;
          }
          run.failures++;
          if (run.error === "rejected") batch = null;
          for (const listener of listeners) listener(run);
          return;
        }
        run.state = answer; run.failures = 0; run.receivedAt = Date.now();
        run.eventId ??= answer.event?.id ?? null;
        if (answer.event && run.ours()) {
          run.prizes = answer.event.prizes !== false;
          run.loot = bossLoot(mode, answer.event.loot);
        }
        if (run.open()) run.joined = true;
        if (batch) {
          const { reason, accepted, previousAccepted } = answer.report;
          const credited = reason === "duplicate" ? previousAccepted : accepted;
          run.replaced ||= reason === "replaced";
          // A cap is a final receipt. Only unacknowledged batches can be
          // retried, with the original sequence number and original damage.
          if (credited != null) run.sent += credited;
          batch = null;
          // Only the winning batch (or its retry) has this private field.
          // A win with prizes turned off carries null. Other players see no field.
          const reward = answer.report.lastHitReward;
          if (run.over() === "defeated" && reward !== undefined && reward === answer.event.lastHit?.reward) {
            run.landedLastHit = true;
            if (!run.lastHitReward && (reward === bossOf(mode).card || run.loot.gear.some(([id]) => id === reward))) {
              run.lastHitReward = reward;
            }
          }
        }
        for (const listener of listeners) listener(run);
      })().finally(() => { busy = null; });
      return busy;
    },
    // Only one drain, even if the clock, player death and party shutdown
    // coincide. Retry a lost winning reply using the original batch number.
    settle({ partyDeadline = false } = {}) {
      return run.finishing ??= (async () => {
        const started = Date.now(), deadline = started + 6000, interval = WORLD_BOSS_REPORT_SECS * 1000;
        const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
        let timer;
        const drain = async () => {
          await busy;
          let retries = 0;
          while (!run.over() && !run.closed && !run.finished && !run.replaced) {
            // Respect HTTP Retry-After without waiting for future point credit.
            const wait = run.retryAt - Date.now();
            if (run.retryAt >= deadline) return;
            if (wait > 0) await sleep(wait);
            await run.flush();
            if (run.error === "rejected") return;
            if (run.error && run.error !== "rate" && ++retries > 1) return;
            if (!run.error && !(pending > 0 && run.open())) break;
          }
          // Combat has stopped. Allow one regular reporting interval for
          // the other members' final damage before deciding a retreat.
          if (partyDeadline && !run.over() && !run.finished && !run.closed && run.receivedAt < started + interval) {
            await sleep(Math.max(0, started + interval - Date.now()));
            await run.flush();
          }
        };
        try {
          if (!run.over()) await Promise.race([drain(), new Promise(resolve => {
            timer = setTimeout(() => { run.failures++; run.error ??= "timeout"; resolve(); }, 6000);
          })]);
          return run;
        } finally {
          clearTimeout(timer);
          run.finished = true;
        }
      })();
    },
    release() {
      if (!run.entry || run.released) return;
      run.released = true;
      run.arena?.destroy();
      void Promise.resolve(endpoint).then(base=>leaveBattle(base,run.entry));
    },
    close() {
      if (run.closed) return;
      const flushed = run.flush();
      run.closed = true;
      listeners.clear();
      if (run.entry) void flushed.finally(run.release);
      return flushed;
    },
  };
  return run;
}

// The next battle on a boss's stage runs as a boss event run when one is armed. Every
// new hunt is armed before loading. Resumed local saves must never report.
let armed = null, current = null;
export function armWorldBossRun(run) { armed = run; }
export function disarmWorldBossRun() { armed?.release(); armed = null; }
// The next battle there is a boss event run: it starts at the fixed standard
// difficulty, without the difficulty dialog, so every player's queen is the same.
export function worldBossRunArmed() { return armed !== null; }
export function claimWorldBossRun(game) {
  const run = armed;
  armed = null;
  if (run) { run.game = game; current = run; }
  return run;
}
export function currentWorldBossRun() { return current; }
export function closeWorldBossRun() {
  const run = current;
  current = null;
  run?.hud?.remove();
  run?.arena?.destroy();
  run?.partyChat?.destroy();
  return run?.close();
}

const format = n => worldBossWholePoints(n).toLocaleString("en-US");
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

const GEAR_NAMES = {
  1219: text => text("Gladius", "Gladius", "長柄短劍", "Gládio", "グラディウス"),
  2234: text => text("Tiara", "Tiara", "后冠", "Diadema", "ティアラ"),
  2235: text => text("Corona", "Crown", "王冠", "Coroa", "王冠"),
  2248: text => text("Western Grace", "Western Grace", "牛仔帽", "Chapéu do Velho Oeste", "ウエスタングレイス"),
  2288: text => text("Mr. Scream", "Mr. Scream", "整人面具", "Máscara Assustadora", "叫び"),
  2604: text => text("Guantes", "Glove", "防禦手套", "Luvas", "グローブ"),
  2615: text => text("Anillo de defensa", "Safety Ring", "防禦戒指", "Anel de Defesa", "セイフティリング"),
};
// The dashboard can add any gear of the game: its name comes from the game's own
// list, which build/main hands over. "" for an item this version does not have.
let gameItemName = () => "";
export function nameBossGear(find) { gameItemName = find; }
export function worldBossRewardName(id, text) {
  for (const [key, boss] of Object.entries(BOSSES)) {
    if (id === boss.card) return BOSS_TEXT[key](text).card;
    if (id === boss.egg) return BOSS_TEXT[key](text).egg;
  }
  return GEAR_NAMES[id]?.(text) ?? gameItemName(id);
}

function worldBossRewardIcon(id) {
  if (isBossCard(id)) return `assets/cards/${id}.png`;
  return `assets/items/${Object.values(BOSSES).find(boss => boss.egg === id)?.eggIcon ?? id}.png`;
}

// The local check avoids a claim on death, retreat or stale party state.
// Only the service can grant an item, based on its own final standings.
function eligibleRank(run) {
  const { event, me } = run.state ?? {};
  const rank = me?.rank;
  if (run.closed || !run.prizes || run.ended !== "defeated" || !run.joined || run.replaced || !run.eventId ||
      event?.id !== run.eventId || event.result !== "defeated" ||
      !Number.isInteger(rank) || rank < 1 || rank > BOSS_MODES[run.mode].rewards.rankLimit) return null;
  return rank;
}

async function claimRankReward(run, endpoint, fetchImpl) {
  const base = await endpoint;
  if (!base) return null;
  const claimId = runId();
  const body = JSON.stringify({ kind: "anon", id: run.pid, eventId: run.eventId, run: run.id, entry:run.entry, claimId });
  // Only this settlement knows the nonce. A second tab must start a new claim.
  for (let attempt = 0; attempt < 2 && !run.closed; attempt++) {
    try {
      const response = await fetchImpl(base + "/rank-reward", { method: "POST", body,
        headers: { "content-type": "application/json" }, signal: globalThis.AbortSignal?.timeout?.(2000) });
      if (response.status >= 500) continue;
      if (!response.ok) return null;
      const { status, receipt } = await response.json();
      if (status === "claimed") return { claimed: true };
      if (status !== "granted" && !(attempt && status === "replayed")) return null;
      if (receipt?.claimId !== claimId || receipt.run !== run.id || receipt.eventId !== run.eventId ||
          receipt.rank !== eligibleRank(run) || !run.loot.gear.some(([id]) => id === receipt.id)) return null;
      return { rank: receipt.rank, id: receipt.id, quality: WORLD_BOSS_RELIC_QUALITY };
    } catch { /* Retry a lost reply with the same claim ID. */ }
  }
  return null;
}

// The local marker and Web Lock still coordinate tabs. Missing storage must
// neither bypass the service nor block saving unrelated loot.
export async function saveWorldBossRewards(run, save) {
  if (run.entry) await run.confirmParticipation();
  if (!eligibleRank(run)) return save(null);
  const key = `ro-survivors.${BOSS_MODES[run.mode].path}.rank.v1.${run.pid}`;
  const commit = async () => {
    let claimed = false;
    try { claimed = localStorage.getItem(key) === run.eventId; } catch {}
    if (claimed || !eligibleRank(run)) return save(null);
    let prize;
    try { prize = await run.claimRankReward(); } catch { /* Still save normal loot. */ }
    if (!prize) run.rankClaimFailed = true;
    if (!prize || prize.claimed || !eligibleRank(run)) return save(null);
    if (save(prize)) {
      try { localStorage.setItem(key, run.eventId); } catch {}
    }
  };
  let started = false;
  try {
    const locks = globalThis.navigator?.locks;
    if (locks) return await locks.request(key, () => { started = true; return commit(); });
  } catch (error) {
    if (started) throw error; // Never retry a save that already started.
  }
  return commit();
}

const percent = share => Math.round(share * 1000) / 10 + "%";
// The last hit's items with their chances. Neighbours with the same one share it.
function prizeOdds(loot, mode, text) {
  const card = loot.card / 100, groups = [];
  const add = (id, share) => {
    const name = worldBossRewardName(id, text);
    if (!share || !name) return;
    if (groups.at(-1)?.odds === percent(share)) groups.at(-1).names.push(name);
    else groups.push({ odds: percent(share), names: [name] });
  };
  add(bossOf(mode).card, card);
  lootShares(loot, 2).forEach((share, i) => add(loot.gear[i][0], share * (1 - card)));
  const comma = text(", ", ", ", "、", ", ", "・");
  return groups.map(({ odds, names }) => names.length === 1 ? names[0] + " " + odds
    : names.join(comma) + text(` ${odds} cada uno`, ` ${odds} each`, `各 ${odds}`, ` ${odds} cada`, `各${odds}`)).join(text("; ", "; ", "，", "; ", "、"));
}

// The Wiki's line. It has no connection to the service, so it gives the usual odds.
export function worldBossLastHitHint(mode, text) {
  const odds = prizeOdds(bossLoot(mode), mode, text);
  return text(`Solo quien da el último golpe mundial recibe un premio extra. ${odds}. El equipo siempre es de calidad Relic. Los premios pueden cambiar: mira la pantalla de salida.`,
    `Only the player who empties the shared bar earns a bonus. ${odds}. All last-hit gear is Relic quality. Rewards may change: see the departure screen.`,
    `全服最後一擊專屬獎勵為${odds}。抽到裝備必為聖物品質。獎品可能調整，以出發畫面為準。`,
    `Somente o último golpe global rende um prêmio extra. ${odds}. O equipamento é sempre de qualidade Relíquia. Os prêmios podem mudar: veja a tela de partida.`,
    `全体HPをゼロにした人だけに追加報酬。${odds}。装備は必ずレリック品質。報酬は変わることがあるため、出発画面で確認。`);
}

// The gear options are shared by burrows, participation, rank and last hit.
// List each item once and distinguish ground pickups from settlement rewards.
// sent: the table the service gave, if any.
export function worldBossPrizesHtml(text, thumbnail = url => url, mode = "dungeon", sent) {
  const { rankLimit } = BOSS_MODES[mode].rewards, boss = bossOf(mode), loot = bossLoot(mode, sent);
  const detail = bossText(mode, text).prizes({ gear: "T" + WORLD_BOSS_LOOT_TIER, burrow: percent(loot.burrow / 100), rankLimit,
    odds: prizeOdds(loot, mode, text) });
  const items = [boss.egg, ...loot.gear.map(([id]) => id).filter(id => worldBossRewardName(id, text)), ...loot.card ? [boss.card] : []];
  const icons = items.map(id => {
    const name = worldBossRewardName(id, text);
    return `<li data-prize="${id}" tabindex="0"><span class="stg-loot${id === boss.card ? " card" : ""}"><img src="${thumbnail(worldBossRewardIcon(id))}" alt=""></span>${name}</li>`;
  }).join("");
  const rows = [
    ...loot.burrow ? [[text("Al esconderse", "Burrow", "鑽地掉落", "Ao se esconder", "潜伏時"), detail.burrow]] : [],
    [text("Participación", "Participation", "參與獎", "Participação", "参加報酬"), detail.participation],
    [text("Contribución", "Contribution", "貢獻獎", "Contribuição", "貢献報酬"), detail.contribution],
    [text("Último golpe", "Last hit", "最後一擊", "Último golpe", "とどめ"), detail.lastHit],
  ];
  return `<div class="wb-prizes"><ul>${icons}</ul><dl>${rows.map(([name, detail]) =>
    `<dt>${name}</dt><dd>${detail}</dd>`).join("")}</dl></div>`;
}

export const noPrizes = text => text("Sin premios por ahora", "No prizes for now", "暫不發放獎品", "Sem prêmios por enquanto", "報酬は休止中");

function victoryLine(hit, text, mode) {
  const victory = bossText(mode, text).defeated;
  if (!hit?.name) return victory;
  const last = text("Último golpe", "Last hit", "最後一擊", "Último golpe", "とどめ");
  const item = worldBossRewardName(hit.reward, text);
  const suffix = item ? text(" recibe ", " received ", "，獲得", " recebeu ", " が獲得 ") + "[" + item + "]" : "";
  return `${victory} ${last}: ${hit.name}${suffix}`;
}

// One line of the event feed, or null for kinds this client does not know.
// text(es, en, zh, pt, ja); the name stays as sent (show it with textContent).
export function worldBossFeedText(entry, text, mode = "dungeon") {
  const name = entry.name || "?", boss = bossText(mode, text);
  switch (entry.type) {
    case "join": return text("{name} se une a la caza", "{name} joins the hunt", "{name} 加入討伐", "{name} entra na caçada", "{name} が討伐に参加").replace("{name}", name);
    case "burrow": return boss.drivenOff.replace("{name}", name)
      + (entry.count > 1 ? ` ×${entry.count}` : "");
    case "phase": return entry.phase >= 3 ? boss.phase3 : boss.phase2;
    case "low": return boss.low;
    case "defeated": return victoryLine(entry, text, mode);
    case "escaped": return boss.escaped;
    default: return null;
  }
}

// Skip personal actions except the last hit. The first read only marks existing entries as seen.
export function worldBossFeedReader() {
  let seen = null;
  return state => {
    const feed = state?.event?.feed ?? [];
    const last = feed.reduce((max, entry) => Math.max(max, entry.id), seen ?? 0);
    if (seen === null) { seen = last; return []; }
    const fresh = feed.filter(entry => entry.id > seen && (!entry.mine || entry.type === "defeated"));
    seen = last;
    return fresh;
  };
}

function reportProblem(error, text) {
  switch (error) {
    case "rate": return text("Límite de solicitudes", "Too many requests", "伺服器限流", "Limite de solicitações", "リクエスト制限中");
    case "timeout": return text("Tiempo de espera agotado", "Request timed out", "請求逾時", "Tempo esgotado", "タイムアウト");
    case "network": return text("Sin conexión", "Connection lost", "連線中斷", "Sem conexão", "接続が切れました");
    case "rejected": return text("Informe rechazado", "Report rejected", "伺服器拒絕回報", "Envio rejeitado", "報告が拒否されました");
    default: return text("Servicio no disponible", "Service unavailable", "討伐服務暫時無法使用", "Serviço indisponível", "サービスを利用できません");
  }
}

function reportStatus(run, text) {
  if (!run.error || run.replaced || run.finished || run.over()) return "";
  if (run.error === "rejected") return reportProblem(run.error, text);
  const wait = run.retryAt - Date.now();
  const retry = wait > 0
    ? text("Reintento en {t}", "Retry in {t}", "{t} 後重試", "Nova tentativa em {t}", "{t} 後に再試行").replace("{t}", clock(wait))
    : text("Reintentando", "Retrying", "正在重試", "Tentando novamente", "再試行中");
  return reportProblem(run.error, text) + " · " + retry;
}

// Battle HUD: the shared pool under the boss bar, this run's time and the event
// feed. text(es, en, zh, pt, ja).
function arenaText(arena, text) {
  const state = arena?.status();
  if (state === "live") return `<span class="wb-room">${text("{n} jugadores en este mapa", "{n} players on this map", "同場 {n} 人", "{n} jogadores neste mapa", "このマップに{n}人").replace("{n}", arena.count)}</span>`;
  return "";
}

export function mountWorldBossHud(run, text, doc = globalThis.document) {
  const hud = doc.createElement("div");
  hud.id = "wb-hud";
  hud.setAttribute("role", "status");
  const status = doc.createElement("div"), feed = doc.createElement("ul");
  feed.className = "wb-feed";
  feed.setAttribute("aria-live", "polite");
  hud.append(status, feed);
  const fresh = worldBossFeedReader();
  fresh(run.state);
  const show = () => {
    for (const entry of fresh(run.state).slice(-3)) {
      const line = worldBossFeedText(entry, text, run.mode);
      if (!line) continue;
      const item = doc.createElement("li");
      item.textContent = line;
      if (["phase", "low", "defeated", "escaped"].includes(entry.type)) item.className = "wb-big";
      feed.append(item);
      while (feed.children.length > 3) feed.firstElementChild.remove();
      setTimeout(() => item.remove(), 7000);
    }
  };
  const render = () => {
    const event = run.state?.event, share = run.share(), over = run.over(), boss = bossText(run.mode, text);
    hud.classList.toggle("wb-defeated", over === "defeated");
    const pool = event?.cancelled ? cancelText(text, run.mode) : over === "defeated" ? boss.defeated
      : over === "escaped" ? boss.retreated : `${boss.pool} ${Math.ceil(share * 100)}%`;
    const serverNow = (run.state?.now ?? Date.now()) + (Date.now() - run.receivedAt);
    const left = event && !over ? ` · ${clock(event.endsAt - serverNow)}` : "";
    const mine = run.left?.(), runLeft = mine != null && !run.ended ? `<span class="wb-run">${text("Esta partida termina en", "This run ends in", "本場剩餘", "Esta partida termina em", "今回の残り")} ${clock(mine * 1000)}</span>` : "";
    const issue = reportStatus(run, text);
    const room = over || run.ended ? "" : arenaText(run.arena, text);
    status.innerHTML = `<div class="wb-bar"><i style="width:${(share * 100).toFixed(1)}%"></i></div>`
      + `<span class="wb-pool">${pool}${left}</span>` + runLeft + room
      + `<span class="wb-me">${text("Esta partida", "This run", "本場", "Esta partida", "今回")} ${format(run.earned)}`
      + ` · ${text("Total", "Total", "累積", "Total", "累計")} ${format(run.state?.me?.points ?? 0)}${run.state?.me?.rank ? ` (#${run.state.me.rank})` : ""}</span>`
      + (run.replaced ? `<span class="wb-off">${text("Otra partida tuya cuenta ahora: esta ya no suma", "Another run of yours is counting now: this one no longer adds", "你在另一個分頁或另一場正在計點，這一場不再計入", "Outra partida sua está contando agora: esta não soma mais", "別のプレイが集計中：このプレイは加算されない")}</span>` : "")
      + (run.prizes ? "" : `<span class="wb-off">${noPrizes(text)}</span>`)
      + (issue ? `<span class="wb-off">${issue}</span>` : "");
  };
  render();
  run.onChange(() => { render(); show(); });
  doc.body.appendChild(hud);
  const timer = setInterval(render, 1000);
  run.hud = { remove() { clearInterval(timer); hud.remove(); } };
  return run.hud;
}

const taipeiClock=new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const taipeiDate=new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const hhmm=at=>taipeiClock.format(at);
const fill=(line,mode,text)=>line.replace("{boss}",bossTitle(mode,text));
const pad=n=>String(n).padStart(2,"0");

export function worldBossAvailability(view,text){
  if(!view || view.error)return {state:"offline",label:text("Sin conexión","Offline","無法連線","Sem conexão","接続不可")};
  if(view.disabled)return {state:"closed",label:text("Cerrado","Closed","已關閉","Fechado","開催停止")};
  if(view.active && view.event && !view.event.result && view.event.endsAt>view.now)
    return {state:"live",label:text("En combate","In battle","戰鬥中","Em combate","戦闘中")};
  return {state:"waiting",label:text("En espera","Waiting","等待開戰","Aguardando","開催待ち")};
}

function scheduleText(r,text,mode){
  if(!r.enabled)return text("Cierra: ","Closes: ","關閉","Fecha: ","開催停止：")+bossModeName(mode,text);
  const duration=text("{n} min","{n} min","每場 {n} 分鐘","{n} min","各回 {n} 分").replace("{n}",r.duration);
  let hours;
  if(r.schedule==="weekly"){
    const weekdays=text("do lu ma mi ju vi sá","Sun Mon Tue Wed Thu Fri Sat","日 一 二 三 四 五 六","dom seg ter qua qui sex sáb","日 月 火 水 木 金 土");
    const days=r.days===127?text("Cada día","Daily","每天","Todo dia","毎日"):
      text("","","每週","","毎週")+weekdays.split(" ").filter((_,day)=>r.days&(1<<day)).join("、");
    hours=days+" "+r.times.join("、");
  }else if(r.schedule==="repeat"){
    const anchor=pad(Math.floor(r.startMinute/60))+":"+pad(r.startMinute%60);
    hours=r.interval===1440?text("Cada día","Daily","每天","Todo dia","毎日")+" "+anchor:
      r.interval===60&&r.startMinute%60===0?text("Cada hora en punto","Every hour on the hour","每小時整點","A cada hora cheia","毎時00分"):
      r.interval===60?text("Cada hora, minuto {m}","Every hour at :{m}","每小時 {m} 分","A cada hora, minuto {m}","毎時{m}分").replace("{m}",pad(r.startMinute%60)):
      text("Cada {n} min desde {t}","Every {n} min from {t}","以 {t} 為基準，每 {n} 分鐘開戰","A cada {n} min desde {t}","{t} 基準で {n} 分ごと").replace("{t}",anchor).replace("{n}",r.interval);
  }else hours=text("Una cacería","Single hunt","手動一場","Uma caçada","単発開催");
  return hours+" · "+duration;
}

function scheduleHtml(view,text,escape,zone,mode){
  const changes=view.scheduleChanges??[];
  const current=!view.disabled && view.timetable?.enabled
    ? '<div class="wb-hours">'+text("Horario","Schedule","現行時段","Horário","現在の日程")+"　"+escape(scheduleText(view.timetable,text,mode))+"</div>":"";
  if(!changes.length)return current;
  const lines=changes.map(r=>{
    const title=r.reopens?text("Reabre","Reopens","恢復開放","Reabre","開催再開")+" · ":"";
    return '<div class="wb-change"><time>'+taipeiDate.format(r.effectiveAt)+'</time> <span>'+escape(title+scheduleText(r,text,mode))+'</span></div>';
  });
  const more=lines.length>1?'<details><summary>'+text("Otros cambios","More changes","其他變更","Outras alterações","その他の変更")+" ("+(lines.length-1)+")</summary>"+
    lines.slice(1).join("")+"</details>":"";
  return current+'<div class="wb-upcoming"><strong>'+text("Cambios programados","Upcoming changes","排程預告","Alterações programadas","変更予告")+
    (view.disabled?" · "+zone:"")+'</strong>'+lines[0]+more+'</div>';
}

// Special dungeon panel section for one of the two events. text(es, en, zh, pt, ja);
// escape for names; jobName for job ids.
export function worldBossPanelHtml(view, { text, escape, jobName = id => id, now = Date.now(), mode = "dungeon" }) {
  const {state,label}=worldBossAvailability(view,text);
  const panel=(message,body="")=>'<div class="wb-availability" data-state="'+state+'"><div class="wb-current"><strong>'+label+
    '</strong><p class="'+(state==="offline"?"wb-note":"wb-head")+'">'+message+'</p></div>'+body+'</div>';
  if (view?.error) return panel(reportProblem(view.error,text));
  if (!view) return panel(text("No se puede conectar al servicio de caza. Inténtalo más tarde.",
    "The hunt service is unavailable. Please try again later.", "討伐服務目前無法連線，請稍後再試。",
    "O serviço de caça está indisponível. Tente novamente mais tarde.", "討伐サービスに接続できません。しばらくしてからお試しください。"));
  const event=view.event, boss=bossText(mode,text);
  const zone=text("Hora de Taiwán","Taiwan time","台灣時間","Hora de Taiwan","台湾時間");
  const schedule=scheduleHtml(view,text,escape,zone,mode);
  if(view.disabled){
    const closed=event?.cancelled?cancelText(text,mode):text("Evento cerrado","Event closed","{boss}目前未開放","Evento fechado","現在開催されていません").replace("{boss}",bossModeName(mode,text));
    return panel(closed,schedule);
  }
  const next=view.next ? text("Próxima aparición","Next appearance","下次出現","Próxima aparição","次回出現")+" "+taipeiDate.format(view.next)
    :text("Sin horario","No schedule","尚未排定下一場","Sem horário","予定なし");
  const head=state==="live"?text("Hasta","Until","本場至","Até","終了")+" "+taipeiDate.format(event.endsAt):next;
  const test=(state==="live"?event:view).prizes===false?'<br><b>'+noPrizes(text)+'</b>':"";
  const status=panel(head+(view.next||schedule||state==="live"?" · "+zone:"")+test,schedule);
  let result="";
  if(state==="live"){
    result='<b>'+boss.here+'</b> '+
      text("Quedan","Left","剩餘","Restam","残り")+" "+clock(event.endsAt-(view.now??now));
  }else if(event?.cancelled)result=cancelText(text,mode);
  else if(event?.result==="defeated")result=escape(victoryLine(event.lastHit,text,mode));
  else if(event?.result==="escaped")result=boss.gone;
  const share = event ? event.share : 1;
  const bar = event && !event.cancelled ? `<div class="wb-bar"><i style="width:${(share * 100).toFixed(1)}%"></i></div><small>${format(event.left)} / ${format(event.max)} · ${text("Fase", "Phase", "階段", "Fase", "フェーズ")} ${event.phase} · ${text("{n} jugadores", "{n} players", "{n} 人參與", "{n} jogadores", "{n} 人参加").replace("{n}", event.players)}</small>` : "";
  const me = view.me ? `<p class="wb-me">${text("Tus puntos", "Your points", "你的討伐點", "Seus pontos", "あなたの討伐ポイント")}: <b>${format(view.me.points)}</b>${view.me.rank ? ` · #${view.me.rank}` : ""}</p>` : "";
  const top = event?.top?.length ? `<ol class="wb-top">${event.top.slice(0, 5).map(row => `<li><b>${escape(row.name)}</b> <small>${escape(jobName(row.job))}</small> <span>${format(row.points)}</span></li>`).join("")}</ol>` : "";
  const arena = state === "live" && view.arena ? `<p class="wb-arena">${boss.sharedMap.replace("{n}", Number(view.arena.cap) || 0)}</p>` : "";
  return status+(result?"<p>"+result+"</p>":"")+bar+arena+me+top;
}

// The world boss part of the result screen: this run's points, the player's
// total and rank, and the prizes already included in the saved run.
export function worldBossResultHtml(run, text) {
  const reward = (key, id, label) => {
    const item = worldBossRewardName(id, text);
    if (!item) return "";
    const card = isBossCard(id);
    if (key === "last-hit" && !card)
      label += " · " + text("Relic", "Relic", "聖物", "Relíquia", "レリック");
    return `<div class="wb-reward${card ? " wb-card-prize" : ""}" data-reward="${key}">`
      + `<img alt="" src="${worldBossRewardIcon(id)}"><div><small>${label}</small><strong>${item}</strong></div></div>`;
  };
  const rewards = reward("last-hit", run.lastHitReward, text("Último golpe", "Last hit reward", "最後一擊獎勵", "Prêmio do último golpe", "とどめ報酬"))
    + reward("participation", run.participation, text("Participación", "Participation reward", "參與獎", "Participação", "参加報酬"))
    + reward("rank", run.rankReward?.id, text("Contribución", "Contribution", "貢獻獎", "Contribuição", "貢献報酬"));
  const event = run.state?.event, me = run.state?.me;
  const why = event?.cancelled ? cancelText(text, run.mode) : {
    ...bossText(run.mode, text).endings,
    ...arenaEndings(text),
  }[run.ended] ?? "";
  const rank = me?.rank ? `#${me.rank}${event?.players ? ` / ${format(event.players)}` : ""}` : "—";
  const counted = run.failures ? text("Confirmados", "Confirmed", "已確認", "Confirmados", "確認済み")
    : text("Contados", "Counted", "實際計入", "Contados", "計上");
  const capped = worldBossWholePoints(run.sent) < worldBossWholePoints(run.earned) && !run.replaced
    ? `<small>${counted} ${format(run.sent)}</small>` : "";
  return `<h3>${bossTitle(run.mode, text)}</h3>`
    + (why ? `<p class="wb-why">${why}</p>` : "")
    + (rewards ? `<div class="wb-rewards">${rewards}</div>` : "")
    + (run.prizes ? "" : `<p class="wb-off">${noPrizes(text)}</p>`)
    + `<div class="wb-result-grid">`
    + `<span>${text("Puntos de esta partida", "This run's points", "本場討伐點", "Pontos desta partida", "今回の討伐ポイント")}</span><b>${format(run.earned)}</b>${capped}`
    + `<span>${text("Tu total", "Your total", "累積討伐點", "Seu total", "累計")}</span><b>${format(me?.points ?? 0)}</b>`
    + `<span>${text("Clasificación", "Rank", "目前名次", "Classificação", "順位")}</span><b>${rank}</b>`
    + `</div>`
    + (run.replaced ? `<p class="wb-off">${text("Otra partida tuya contaba: esta no sumó", "Another run of yours was counting: this one did not add", "你在另一場計點，這一場沒有計入", "Outra partida sua estava contando: esta não somou", "別のプレイが集計中だったため、このプレイは加算されなかった")}</p>` : "")
    + (run.rankClaimFailed ? `<p class="wb-off">${text("No se pudo confirmar el premio de contribución.", "Could not confirm the contribution reward.", "貢獻獎未取得伺服器確認。", "Não foi possível confirmar o prêmio de contribuição.", "貢献報酬を確認できませんでした。")}</p>` : "")
    + (run.failures ? `<p class="wb-off">${reportProblem(run.error, text)} · ${text("No se pudo confirmar el último informe.", "Could not confirm the final report.", "最後一次討伐回報未能確認。", "Não foi possível confirmar o último envio.", "最終報告を確認できませんでした。")}</p>`
      : run.outstanding >= 1 && !run.replaced ? `<p class="wb-off">${text("Puntos sin enviar", "Unsent points", "未完成補送", "Pontos não enviados", "未送信ポイント")} ${format(run.outstanding)}</p>` : "");
}

export function mountWorldBossResult(run, container, text, doc = globalThis.document) {
  if (!container) return null;
  container.querySelector("#wb-result")?.remove();
  const box = doc.createElement("section");
  box.id = "wb-result";
  box.innerHTML = worldBossResultHtml(run, text);
  container.prepend(box);
  return box;
}

// ---- South gate announcements -------------------------------------------------
// The south gate subscribes to the battle service's streams of both events (server-sent
// events): the public state, and notices as they happen. The single-player fountain
// plaza never subscribes. EventSource reconnects by itself (the service spreads the
// retries) and the first message after a reconnect is the current state.
export function subscribeWorldBossNews({ onState, onNotice, mode = "dungeon", serverLoader = () => worldBossServer(undefined, mode), EventSourceImpl = globalThis.EventSource } = {}) {
  let source = null, closed = false;
  void (async () => {
    const endpoint = await serverLoader();
    if (closed || !endpoint || !EventSourceImpl) return;
    source = new EventSourceImpl(`${endpoint}/stream`);
    source.addEventListener("state", event => { try { onState?.(JSON.parse(event.data)); } catch {} });
    source.addEventListener("notice", event => { try { onNotice?.(JSON.parse(event.data)); } catch {} });
  })();
  return { close() { closed = true; source?.close(); } };
}



// One line for the south gate chat, or null. text(es, en, zh, pt, ja).
function cancelText(text, mode) {
  return fill(text("{boss} · Cacería cancelada", "{boss} · Hunt cancelled", "{boss}討伐已取消，本場不列入戰績", "{boss} · Caçada cancelada", "{boss} · 討伐は中止されました"), mode, text);
}
// Why a player had to leave the shared map (failed() in standalone-world-boss-arena.js).
export function arenaEndings(text) {
  return {
    lost: text("No se pudo recuperar la conexión con el mapa compartido.", "The connection to the shared map could not be restored.", "無法恢復多人戰場的連線，本場結束。", "Não foi possível restaurar a conexão com o mapa compartilhado.", "共有マップへの接続を回復できませんでした。"),
    replaced: text("Has entrado en el mapa desde otra ventana.", "You joined the shared map from another window.", "你已在另一個視窗進入多人戰場，本場結束。", "Você entrou no mapa por outra janela.", "別のウィンドウで共有マップに入場しました。"),
    full: text("Todos los mapas están llenos. Inténtalo más tarde.", "Every map is full. Please try again later.", "所有戰場都已滿員，請稍後再進場。", "Todos os mapas estão cheios. Tente mais tarde.", "すべてのマップが満員です。しばらくしてからお試しください。"),
    version: text("Hay una versión nueva del juego. Recarga la página.", "The game has been updated. Please reload the page.", "遊戲已更新，請重新整理頁面後再進場。", "Há uma nova versão do jogo. Recarregue a página.", "ゲームが更新されました。ページを再読み込みしてください。"),
  };
}
export function worldBossNoticeText(notice, text, mode = "dungeon") {
  if (notice?.type === "cancelled") return cancelText(text, mode);
  if (notice?.type === "soon") return fill(text("{boss} aparece a las {t}: entra desde el Calabozo especial.", "{boss} appears at {t}. Join from the Special Dungeon.", "{boss}將於 {t} 出現，到特殊副本參加討伐！", "{boss} aparece às {t}: entre pelo Calabouço especial.", "{boss} が {t} に出現。特殊ダンジョンから参加しよう！"), mode, text).replace("{t}", hhmm(notice.startsAt));
  if (notice?.type === "open") return fill(text("¡{boss} ha aparecido! Entra desde el Calabozo especial.", "{boss} is here! Join from the Special Dungeon.", "{boss}出現了！到特殊副本參加討伐！", "{boss} apareceu! Entre pelo Calabouço especial.", "{boss}出現！特殊ダンジョンから参加しよう！"), mode, text);
  const line = notice ? worldBossFeedText(notice, text, mode) : null;
  return line && `${bossModeName(mode, text)} · ${line}`;
}

// The ticker line for a state at server time `at`, or null when there is nothing
// to say: the coming event in its last WORLD_BOSS_NOTICE_MINUTES, the open event,
// and for WORLD_BOSS_RESULT_MINUTES after, how it ended (followed by the coming
// event when both apply).
export function worldBossTickerText(state, at, text, mode = "dungeon") {
  const event = state?.event;
  const change=state?.change??state?.scheduleChanges?.[0];
  const imminent=change?.effectiveAt>at && change.effectiveAt-at<=WORLD_BOSS_NOTICE_MINUTES*60000;
  const alert=imminent?(
    fill(!change.enabled?text("{boss} cierra","{boss} closes","{boss}即將關閉","{boss} fecha","{boss}討伐停止"):
    change.reopens?text("{boss} reabre","{boss} reopens","{boss}恢復開放","{boss} reabre","{boss}討伐再開"):
    text("{boss}: cambio de horario","{boss} schedule change","{boss}時段調整","{boss}: mudança de horário","{boss}討伐日程変更"),mode,text)
  )+" · "+hhmm(change.effectiveAt)+" UTC+8":null;
  if(state?.disabled){
    if(event?.cancelled && at-event.endedAt<WORLD_BOSS_RESULT_MINUTES*60000)
      return [cancelText(text,mode),alert].filter(Boolean).join(" · ");
    return alert;
  }
  if (state?.active && event && !event.result)
    return `${fill(text("¡{boss}!", "{boss} is here!", "{boss}出現中！", "{boss}!", "{boss}出現中！"), mode, text)} ${Math.ceil(worldBossShare(event.left, event.max) * 100)}% · ${clock(event.endsAt - at)} · ${alert??text("Calabozo especial", "Special Dungeon", "到特殊副本參加", "Calabouço especial", "特殊ダンジョンへ")}`;
  const coming = state?.next && state.next > at && state.next - at <= WORLD_BOSS_NOTICE_MINUTES * 6e4
    ? fill(text("{boss} aparece a las {t} · {left}", "{boss} appears at {t} · {left}", "{boss}將於 {t} 出現 · 剩 {left}", "{boss} aparece às {t} · {left}", "{boss} は {t} に出現 · 残り {left}"), mode, text)
      .replace("{t}", hhmm(state.next)).replace("{left}", clock(state.next - at))
    : null;
  if (event?.result && at - (event.endedAt ?? 0) < WORLD_BOSS_RESULT_MINUTES * 6e4) {
    const ended = event.cancelled ? cancelText(text, mode) : bossModeName(mode, text) + " · " + (event.result === "defeated"
      ? victoryLine(event.lastHit, text, mode) : bossText(mode, text).retreated);
    return alert || coming ? `${ended} · ${alert??coming}` : ended;
  }
  return alert??coming;
}

// The south gate ticker under the quick party button, one line for each event
// with something to say, plus a chat line for each notice. system(line) writes a local system line in the town chat (not posted).
export function mountWorldBossTicker({ root, system = () => {}, text = (es, en, zh) => zh, subscribe = subscribeWorldBossNews, doc = globalThis.document }) {
  const ticker = doc.createElement("div");
  ticker.className = "town-wb-ticker";
  ticker.id = "town-wb-ticker";
  ticker.setAttribute("role", "status");
  ticker.hidden = true;
  root.appendChild(ticker);
  const events = Object.keys(BOSS_MODES).map(mode => {
    const line = doc.createElement("div");
    line.dataset.mode = mode;
    ticker.append(line);
    return { mode, line, state: null, offset: 0 };
  });
  const render = () => {
    for (const { mode, line, state, offset } of events) {
      const words = worldBossTickerText(state, Date.now() + offset, text, mode);
      line.hidden = !words;
      if (words && line.textContent !== words) line.textContent = words;
    }
    ticker.hidden = events.every(event => event.line.hidden);
  };
  const feeds = events.map(event => subscribe({
    mode: event.mode,
    onState: value => { event.state = value; event.offset = (value?.now ?? Date.now()) - Date.now(); render(); },
    onNotice: notice => {
      const line = worldBossNoticeText(notice, text, event.mode), { state } = event;
      if (line) system(line);
      // Opening and ending change the ticker before the next state arrives.
      if (notice.type === "open" && state) event.state = { ...state, disabled: false, active: true, event: { ...state.event, id: notice.event, startsAt: notice.startsAt, endsAt: notice.endsAt, max: notice.max, left: notice.max, result: null, cancelled: false } };
      if (notice.type === "cancelled" && state?.event?.id === notice.event)
        event.state = { ...state, active: false, disabled: true, next: null, event: { ...state.event, cancelled: true, result: "escaped", endedAt: notice.at } };
      if ((notice.type === "defeated" || notice.type === "escaped") && state?.event)
        event.state = { ...state, active: false, event: { ...state.event, result: notice.type, endedAt: notice.at, ...notice.type === "defeated" ? { left: 0, lastHit: { name: notice.name, job: notice.job, reward: notice.reward } } : {} } };
      render();
    },
  }));
  const timer = setInterval(render, 1000);
  return { destroy() { clearInterval(timer); for (const feed of feeds) feed?.close(); ticker.remove(); } };
}
