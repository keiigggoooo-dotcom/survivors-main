import { cardGachaName, cardGachaRules } from "./standalone-card-gacha.js";
import { advancedSkillsFor } from "./standalone-advanced-skills.js";
import { extensions } from "./extensions/index.js";
import { ALICE_PET, KNIGHTS_ID, KNIGHTS_STAGE, PRISON_ID } from "./standalone-glast-heim.js";
import { SPHINX_ID } from "./standalone-sphinx.js";
import { TURTLE_ID } from "./standalone-turtle-island.js";
import { ICE_ID } from "./standalone-ice-dungeon.js";
import { ABYSS_ID, ABYSS_LEVELS, ABYSS_BOSS_HIT } from "./standalone-abyss-lake.js";
import { ABBEY_ID } from "./standalone-nameless-abbey.js";
import { FESTIVALS, festivalOfStage } from "./standalone-festivals.js";
import { glastAdvancement } from "./standalone-glast-heim-story.js";
import { AWAKENING, AWAKENING_JOBS } from "./standalone-awakening.js";
import { isRaidStage, PARTY_LIMIT, RAID_LIMIT, PARTY_STAGES } from "./standalone-party-protocol.js";
import { QUICK_PARTY_STAGES, QUICK_PARTY_PACE, QUICK_PARTY_WAIT } from "./standalone-town-quick-party.js";
import { TIME_STOP } from "./standalone-time-stop.js";
import { BOSS_MODES, BOSSES, bossOf, WORLD_BOSS_PHASES, WORLD_BOSS_RANK_LIMIT, WORLD_BOSS_BURROW_BONUS,
  WORLD_BOSS_POINTS_PER_BAR, WORLD_BOSS_RUN_SECS, WORLD_BOSS_PACE } from "./standalone-world-boss-protocol.js";
import { FURY_SECONDS, BOSS_FURY_MULTIPLIER } from "./standalone-boss-fury.js";
import { ARENA_CAP } from "./standalone-world-boss-arena-protocol.js";
import { ANT_NEST_WORLD_WAVES, MAYA_EGGS, MAYA_PHASES, WORLD_BOSS_BURROW_LOOT_CHANCE } from "./standalone-ant-hell.js";
import { PHREEONI, SOGRAT_WAVES } from "./standalone-phreeoni.js";
import { uiText } from "./standalone-ui-text.js";
import { MOVEMENT_SKILLS } from "./standalone-skill-toggle.js";
import { PK_CAP, PK_TEAM_CAP, PK_LEVELS, PK_PICKS } from "./extensions/pk-arena/protocol.js";
import { SQUAD_LIMIT, DEPLOY_LIMIT, LIVES } from "./standalone-tower-defense-rules.js";
import { PVP_SECONDS, PVP_DELAY_MS, PVP_FORWARD_HP, PVP_FORWARD_DAMAGE, PVP_CHEST_SECONDS, PVP_TRIP } from "./standalone-pvp-protocol.js";
import { STANDALONE_TOWER_RESUME_WINDOW } from "./standalone-tower.js";
import { ADVANCED_DAMAGE_NEWS, KICK_DAMAGE_NEWS, SKILL_DAMAGE_NEWS } from "./standalone-wiki-news.js";

const percent = value => Math.round(value * 100) + "%";
const clock = seconds => Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
// Keep the original slot, stat and combat references alongside the standalone
// guides. All names, portraits and tables are resolved in the current language.
export function createWikiLibrary(data) {
  const { tr, wikiLink, box, banner, paragraph: p, image, sprite, art, icon, item, card, mob, stages, jobs } = data;
  const t = (zh, en, pt = en, es = en, ja = en) => tr(es, en, zh, pt, ja);
  const pages = new Map(data.native.map(page => [page.id,{...page}]));
  const stage = id => stages.find(s => s.id === id);
  const face = id => image(sprite(id,1));
  const group = {
    basics: tr("Primeros pasos","Getting started","冒險入門","Primeiros passos","はじめに"),
    world: tr("Mundo","World","遠征與活動","Mundo","遠征とイベント"),
    character: tr("Personaje","Character","角色養成","Personagem","キャラクター"),
    loot: tr("Botín","Loot","裝備與收藏","Saque","装備と収集"),
    combat: tr("Combate","Combat","戰鬥機制","Combate","戦闘"),
    online: tr("En línea","Online","南門與公會","Online","オンライン"),
  };
  const groups = [
    ["",["home"]],
    [group.basics,["news","start","plaza","saves","more"]],
    [group.world,["stages","monsters","festival","special","tower"]],
    [group.character,["jobs","skills","talents","progress","stats","deity","pets"]],
    [group.loot,["equip","affixes","cards","gear","jewels","collection","quality"]],
    [group.combat,["run","damage","survival","curves"]],
    [group.online,["online","friends","pvp","guild","war"]],
  ];
  function add(id, name, sub, portrait, background, body) {
    const category = groups.find(([,ids]) => ids.includes(id))[0];
    pages.set(id, { id, name:()=>name, sub:()=>sub, face:()=>face(portrait),
      render: indexing => banner(name,sub,category,{art:art(background),face:indexing ? "" : image(sprite(portrait,1.8))}) + body(indexing) });
  }
  const links = (...ids) => `<div class="wk-links" data-wk-skip>${ids.map(id=>wikiLink(id,pages.get(id).name())).join("")}</div>`;
  const article = (title,...lines) => box(title, lines.map(p).join(""));
  function appendGuide(id, renderGuide) {
    const page = pages.get(id), render = page.render;
    page.render = indexing => render(indexing) + renderGuide();
  }
  const npc = (id,title,body,to) => `<div class="wk-npc"><span class="wk-npc-face">${face(id)}</span><div>
    <b>${title}</b><small>${body}</small>${to ? links(to) : ""}</div></div>`;
  const latest = `${SKILL_DAMAGE_NEWS.date}｜${t("二轉與進階二轉技能傷害、拳刃與暈眩","Second-job and advanced damage, katars and stun","Dano de segunda classe e avançada, katares e atordoamento","Daño de segunda clase y avanzada, katares y aturdimiento","二次職・上位二次職のダメージ、カタールとスタン")}`;
  const advancedNews = {...ADVANCED_DAMAGE_NEWS, title:t("進階二轉技能傷害提高","Advanced skills hit harder","Habilidades avançadas mais fortes","Las habilidades avanzadas pegan más fuerte","上位二次職スキルのダメージ上昇")};
  const home = t("冒險百科","Adventurer’s guide", "Guia do aventureiro","Guía del aventurero","冒険者ガイド");
  pages.set("home", {id:"home",name:()=>home,sub:()=>t("圖書館總覽","Library index", "Índice da biblioteca","Índice de la biblioteca","図書館の目次"),face:()=>face("npc_librarian"),
    render() {
      const featured = [
        ["stages","payon","mastering",stages.length,t("張地圖","maps", "mapas","mapas","マップ")],
        ["skills","glast_heim","npc_knight",jobs.length,t("種職業","jobs", "classes","clases","職業")],
        ["cards","xmas","marin",data.cardCount(),t("張卡片","cards", "cartas","cartas","カード")],
      ];
      return banner(home, t("從第一場遠征到普隆德拉公會戰","From your first expedition to the siege of Prontera", "Da primeira expedição ao cerco de Prontera","De tu primera expedición al asedio de Prontera","初めての遠征からプロンテラ攻城戦まで"),
        "RO Survivors", {art:art("prontera"), face:image(sprite("npc_librarian",2))}) +
        `<div class="wk-featured">${featured.map(([id,map,portrait,count,unit])=>`
          <button type="button" data-wk-go="${id}" style="--art:url('${art(map)}')">${image(sprite(portrait,1.5))}
          <span><b>${pages.get(id).name()}</b><small>${count} ${unit} ›</small></span></button>`).join("")}</div>
        ${box(t("最新調整","Latest changes","Ajustes recentes","Últimos cambios","最新の調整"),p(latest) + links("news"))}
        <div class="wk-directory">${groups.slice(1).map(([title,ids])=>`<section><h3>${title}</h3>
        ${ids.map(id=>`<button type="button" data-wk-go="${id}"><span>${pages.get(id).face()}</span>${pages.get(id).name()}<i>›</i></button>`).join("")}</section>`).join("")}</div>`;
    }});

  const sealTitle = t("技能封印","Skill seals","Selos","Sellos","スキル封印");
  const pickTitle = t("升級選卡與累積升級","Immediate and banked upgrades","Melhorias imediatas e acumuladas","Mejoras inmediatas y acumuladas","即時強化とまとめて強化");
  add("plaza",t("廣場與南門","Plaza & South Gate", "Praça e Portão Sul","Plaza y Puerta Sur","広場と南門"),t("NPC 位置與服務","NPCs and services", "NPCs e serviços","NPC y servicios","NPCとサービス"),"npc_knight","prontera",()=>
    p(t("噴泉廣場可單人整備。南門能看到其他玩家，從出生點往上走，沿城門兩側就能找到同一批服務。靠近後按交談鍵，或直接點選 NPC。",
      "Prepare in the fountain plaza or meet other players at the South Gate. Walk toward the gate and interact with the NPCs on either side.",
        "Prepare-se na Praça da Fonte ou encontre outros jogadores no Portão Sul. Caminhe em direção ao portão e fale com os NPCs dos dois lados.","Prepárate en la Plaza de la Fuente o conoce a otros jugadores en la Puerta Sur. Camina hacia la puerta y habla con los NPC de ambos lados.","噴水広場で準備するか、南門でほかのプレイヤーに会えます。門へ歩いていき、両側のNPCに話しかけてください。")) +
    box(t("南門右側｜遠征與裝備","East side · Expeditions & gear", "Leste · Expedições e equipamentos","Lado este · Expediciones y equipo","東側 · 遠征と装備"),`<div class="wk-npcs">` +
      npc("npc_knight",t("遠征隊長","Expedition Captain", "Capitão da Expedição","Capitán de expedición","遠征隊長"),t("單人選關、續玩、組隊與快速組隊。","Solo, resume, party and quick party.", "Partida solo, continuar, grupo ou grupo rápido.","Solitario, continuar, grupo y grupo rápido.","ソロ、続きから、パーティ、クイックパーティ。"),"stages") +
      npc("npc_vendor",t("礦石商人","Ore Merchant", "Mercador de Minérios","Vendedor de minerales","鉱石商人"),t("賣裝備與卡片換卡普拉點數，購買精煉礦石。選角畫面也能賣裝。","Sell gear and cards for Kafra Points and buy refine ores. Also available at character selection.",
        "Venda equipamentos e cartas por pontos Kafra e compre minérios de refino. Também disponível na seleção de personagens.","Vende equipo y cartas por Puntos Kafra y compra minerales de refine. También en la selección de personaje.","装備とカードを売ってカプラポイントを得て、精錬用の鉱石を買えます。キャラクター選択画面でも使えます。"),"gear") +
      npc("npc_weapons",t("武器商人","Weapon Dealer", "Vendedor de Armas","Armero","武器商人"),t("補買初始武器，或在收藏商店查找其他職業的裝備。","Buy starter weapons or browse the Collection shop.", "Compre armas iniciais ou visite a loja de coleção.","Compra armas iniciales o mira la tienda de Colección.","初期武器を買ったり、コレクションショップを見たりできます。"),"collection") +
      npc("npc_postman",t("郵差","Mail Carrier", "Carteiro","Cartero","郵便屋"),t("只在南門，位於武器商人右下方。訪客與登入玩家都能收到公告和活動信。登入後可在「管理員信箱」寫信、查看回覆及領取獎勵。驚嘆號表示有未讀信件或未領附件。","Only at the South Gate, southeast of the Weapon Dealer. Guests and signed-in players receive announcements and event letters. Sign in to contact the admin, read replies and claim rewards. An exclamation mark means unread mail or unclaimed attachments.",
        "Só no Portão Sul, a sudeste do Vendedor de Armas. Todos recebem avisos e cartas de eventos. Entre na conta para escrever à administração, ler respostas e resgatar recompensas. Uma exclamação indica cartas não lidas ou recompensas pendentes.","Solo en la Puerta Sur, al sureste del Armero. Invitados y usuarios con cuenta reciben anuncios y cartas de eventos. Inicia sesión para escribir al administrador, leer respuestas y reclamar recompensas. El signo de exclamación indica correo sin leer o adjuntos sin reclamar.","南門だけにいて、武器商人の南東です。ゲストもログイン済みのプレイヤーもお知らせやイベントの手紙を受け取れます。管理者への連絡、返信の閲覧、報酬の受け取りにはログインが必要です。「!」は未読か未受取の添付があることを示します。")) +
      npc("npc_smith",t("鐵匠忽克連","Hollgrehenn", "Hollgrehenn","Hollgrehenn","ホルグレン"),t("精煉到 +4 安全。從 +5 起失敗會損毀裝備。","Refining is safe up to +4. Failure from +5 destroys the item.", "Refino seguro até +4. A partir do +5, uma falha destrói o item.","Refinar es seguro hasta +4. Desde +5, un fallo destruye el objeto.","+4までは安全に精錬できます。+5以降は失敗すると装備が壊れます。"),"gear") +
      npc("npc_jeweler",t("珠寶商","Jeweler", "Joalheiro","Joyero","宝石商"),t("粉碎、製作與鑲嵌 T3 以上裝備的寶石。","Break, craft and socket jewels for T3+ gear.", "Triture, crie e encaixe gemas em equipamentos T3 ou superiores.","Rompe, fabrica y engasta gemas para equipo T3+.","T3以上の装備用の宝石を分解、製作、装着できます。"),"jewels") +
      npc("npc_lantern_girl",t("節慶主持人","Festival Host", "Anfitriã do Festival","Anfitriona del Festival","灯籠祭りの案内人"),t("從列表選燈籠節或薑餅城雪夜祭：出發、開扭蛋、看收藏，或製作香與許願襪。後方城牆旁是「特殊副本」。","Choose the Lantern or Snow Festival from the list to depart, open capsules, view your collection or craft incense and stockings. Special Dungeons is by the wall behind her.", "Escolha na lista o Festival das Lanternas ou o da Neve para partir, abrir cápsulas, ver a coleção ou criar incenso e meias. A Masmorra especial fica junto ao muro atrás dela.","Elige en la lista el Festival de los Faroles o el de la Nieve para partir, abrir cápsulas, ver tu colección o fabricar incienso y calcetines. Las Mazmorras especiales están junto al muro, detrás de ella.","一覧からランタン祭りか雪祭りを選んで、出発、カプセル、コレクション、お香と靴下の製作ができます。特殊ダンジョンは後ろの壁際にあります。"),"special") +
      FESTIVALS.map(({npc:host,wiki})=>npc(host.sprite,data.text(host.name),t(...wiki.npc),"festival")).join("") + "</div>") +
    box(t("南門左側｜角色服務","West side · Character services", "Oeste · Serviços para personagens","Lado oeste · Servicios de personaje","西側 · キャラクターのサービス"),'<div class="wk-npcs">' +
      npc("npc_minister",t("事蹟記錄者","Chronicler", "Cronista de Feitos","Cronista","年代記作家"),t("查成就，花事蹟點數解鎖技能封印、重抽、放逐、專注與復活。","View achievements and spend points on skill seals, rerolls, banish, focus and revival.", "Veja as conquistas e use os pontos para selar habilidades, sortear de novo, banir, focar ou reviver.","Consulta los logros y gasta puntos en sellar habilidades, repetir, descartar, enfocar y revivir.","実績を確認し、ポイントをスキル封印、引き直し、除外、集中、復活に使えます。"),"more") +
      npc("npc_petkeeper",t("寵物管理員","Pet Keeper", "Cuidadora de Mascotes","Cuidadora de pets","ペット飼育係"),t("購買寵物配件、進化忠誠的寵物。","Buy accessories or evolve loyal pets.", "Compre acessórios ou evolua mascotes leais.","Compra accesorios o evoluciona mascotas leales.","アクセサリーを買ったり、親密なペットを進化させたりできます。"),"pets") +
      npc("npc_vending",cardGachaName(tr),cardGachaRules(tr)) +
      npc("npc_stylist",t("造型師","Stylist", "Estilista","Estilista","スタイリスト"),t("免費更換髮型、髮色與服裝染色。","Change hairstyle, hair color and dye for free.", "Mude o penteado, a cor do cabelo e a tintura de graça.","Cambia gratis de peinado, color de pelo y tinte.","髪型、髪色、服の色を無料で変えられます。")) +
      npc("npc_kafra",t("預設組合卡普拉","Preset Kafra", "Kafra de Presets","Kafra de configuraciones","プリセットカプラ"),data.presetHelp()) +
      npc("npc_librarian",t("圖書館員","Librarian", "Bibliotecário","Bibliotecario","司書"),t("首頁的 Wiki 按鈕也能開啟這本百科。","You can also open this guide from the title screen.", "Este guia também fica disponível na tela inicial.","También puedes abrir esta guía desde la pantalla de título.","このガイドはタイトル画面からも開けます。"),"home") + "</div>") +
    article(t("南門設定與特效","South Gate settings and effects","Configurações e efeitos no Portão Sul","Ajustes y efectos en la Puerta Sur","南門の設定とエフェクト"),
      t("點齒輪或按 Esc 開啟設定。把「特效品質」設為「關」可隱藏技能特效、打擊特效和傷害數字，仍看得到地面警示、敵方飛箭與掉寶。",
        "Use the gear button or Esc. Set Effect quality to Off to hide skill and hit effects and damage numbers. Ground warnings, enemy projectiles and drops remain visible.",
        "Use a engrenagem ou Esc. Desative a qualidade dos efeitos para ocultar efeitos de habilidades, impactos e números de dano. Alertas no chão, projéteis inimigos e saques continuam visíveis.",
        "Usa el engranaje o Esc. Desactiva la calidad de efectos para ocultar habilidades, impactos y cifras de daño. Los avisos en el suelo, proyectiles enemigos y objetos siguen visibles.",
        "歯車かEscで設定を開きます。エフェクト品質をオフにするとスキル・打撃の演出とダメージ数値が消えます。地面の予告、敵の飛び道具、ドロップは表示されます。")) +
    article(t("技能測試場","Skill testing ground", "Teste de habilidades","Zona de prueba de habilidades","スキル試験場"),
      t("在噴泉廣場找遠征隊長右側的圖書館員。選一招技能或普攻、測試對象及寶箱道具，再選 15 張普通升級卡。對象有單隻波利、一群波利、菁英波利和波利之王。攻擊技能可加入普攻，輔助技能固定加入普攻，兩者的傷害分開列出。測試沿用角色的裝備和天賦。",
        "Visit the librarian to the right of the Expedition Captain in the fountain plaza. Choose a skill or your basic attack, a target, chest items and 15 common upgrades. Targets are one Poring, a group, an Elite Poring or Mastering. Attack skills can include your basic attack and support skills always do, with separate damage totals. Your gear and talents carry over.",
          "Procure o bibliotecário à direita do Capitão da Expedição na Praça da Fonte. Escolha uma habilidade ou o ataque básico, um alvo, itens de baú e 15 melhorias comuns. Os alvos são um Poring, um grupo, um Poring de elite ou Mastering. Habilidades de ataque podem incluir o ataque básico e as de suporte sempre o incluem, com o dano separado. Seus equipamentos e talentos continuam valendo.","Visita al bibliotecario, a la derecha del Capitán de expedición en la Plaza de la Fuente. Elige una habilidad o el ataque básico, un objetivo, objetos de cofre y 15 mejoras comunes. Los objetivos son un Poring, un grupo, un Poring élite o Mastering. Las habilidades de ataque pueden incluir el ataque básico y las de apoyo siempre lo incluyen, con el daño por separado. Se usan tu equipo y tus talentos.","噴水広場の遠征隊長の右にいる司書に話しかけてください。スキル1つか通常攻撃、対象、宝箱アイテム、通常強化15回を選べます。対象はポリン1体、群れ、エリートポリン、マスターリングです。攻撃スキルには通常攻撃を追加でき、補助スキルには必ず加わります。ダメージは別々に表示します。装備と天賦はそのまま使います。"),
      t("測試持續 5 分鐘。可複製總傷害、每秒傷害與每 30 秒的統計。測試沒有經驗或掉寶，也不會覆蓋未完成的遠征。",
        "After five minutes, copy your total damage, DPS and 30-second breakdown. Practice gives no EXP or loot and keeps your saved expedition intact.",
          "Após 5 minutos, copie o dano total, o DPS e o dano a cada 30 segundos. O teste não dá EXP nem saque e preserva a expedição salva.","Tras cinco minutos, copia tu daño total, DPS y desglose cada 30 segundos. La práctica no da EXP ni botín y conserva tu expedición guardada.","5分後に総ダメージ、DPS、30秒ごとの内訳をコピーできます。練習では経験値もドロップもなく、保存中の遠征は残ります。")) +
    article(t("噴泉廣場限定","Fountain plaza", "Praça da Fonte","Plaza de la Fuente","噴水広場"),t("找塔之守護者挑戰無盡之塔。","Talk to the Tower Keeper to enter the Endless Tower.", "Fale com o guardião para entrar na Torre sem Fim.","Habla con el Guardián de la Torre para entrar en la Torre Sin Fin.","塔の番人に話しかけるとエンドレスタワーに入れます。")) + links("skills","tower","online","friends","pvp","special"));

  add("saves",t("帳號與存檔","Accounts & saves", "Contas e progresso","Cuentas y partidas","アカウントとセーブ"),t("訪客、雲端、備份與轉移","Guest, cloud, backup and transfer", "Visitante, nuvem, cópia e transferência","Invitado, nube, copia y traspaso","ゲスト、クラウド、バックアップ、引き継ぎ"),"npc_kafra","byalan",()=>
    article(t("訪客與登入","Guest or sign in", "Jogar como visitante ou entrar","Invitado o con cuenta","ゲストかログイン"),
      t("訪客進度存在這台裝置的瀏覽器。換裝置或清除網站資料前，先匯出存檔。訪客與每個登入帳號各有自己的角色、倉庫與紀錄。",
        "Guest saves stay in this browser. Export before switching devices or clearing site data. Each guest profile and signed-in account has separate characters, storage and history.",
          "O progresso de visitante fica neste navegador. Exporte antes de trocar de dispositivo ou limpar os dados do site. Cada visitante e conta tem seus próprios personagens, armazém e histórico.","Las partidas de invitado se quedan en este navegador. Expórtalas antes de cambiar de dispositivo o borrar los datos del sitio. Cada perfil de invitado y cada cuenta tiene personajes, almacén e historial propios.","ゲストのセーブはこのブラウザに残ります。端末の変更やサイトデータの削除の前に書き出してください。ゲストプロフィールとログイン中のアカウントは、キャラクター、倉庫、履歴が別々です。"),
      t("有開放雲端存檔的站台可用 Email 和驗證碼註冊。換機後登入同一帳號，等待同步完成再開始。共用裝置用完記得登出。",
        "On sites with cloud saves, register by email and verification code. On another device, sign in and wait for sync. Sign out on shared devices.",
          "Nos sites com salvamento na nuvem, cadastre-se com e-mail e código de verificação. Em outro dispositivo, entre e aguarde a sincronização. Saia da conta em dispositivos compartilhados.","En sitios con guardado en la nube, regístrate con correo y código de verificación. En otro dispositivo, inicia sesión y espera la sincronización. Cierra sesión en dispositivos compartidos.","クラウドセーブ対応サイトでは、メールと確認コードで登録します。別の端末ではログインして同期を待ってください。共用の端末では必ずログアウトしてください。")) +
    article(t("南門郵差與管理員信箱","South Gate mail and admin replies", "Carteiro e respostas da administração","Correo de la Puerta Sur y respuestas","南門の郵便と管理者の返信"),
      t("從南門武器商人往右下走找郵差。訪客也能收公開信，已讀與刪除紀錄由同一存檔的角色共用。登入後選「管理員信箱」→「寫信給管理員」，按「重新整理」查看回覆。使用官方帳號的分站玩家請回官網收寄信。",
        "Find the Mail Carrier southeast of the South Gate Weapon Dealer. Guests can read public mail. Read and deleted status is shared across characters on one save. Sign in and choose Contact admin → Write. Refresh to see replies. If you use an official account on another site, visit the official site for private mail.",
          "O Carteiro fica a sudeste do Vendedor de Armas no Portão Sul. Visitantes podem ler avisos públicos. O estado de leitura e exclusão é compartilhado pelos personagens do mesmo arquivo. Entre e escolha “Contato → Escrever”. Atualize para ver respostas. Se usar a conta oficial em outro site, abra o site oficial para ler mensagens privadas.","El Cartero está al sureste del Armero en la Puerta Sur. Los invitados pueden leer el correo público. Lo leído y borrado se comparte entre los personajes de la misma partida. Inicia sesión y elige Contactar al admin → Escribir. Actualiza para ver respuestas. Si usas una cuenta oficial en otro sitio, visita el sitio oficial para el correo privado.","郵便屋は南門の武器商人の南東にいます。ゲストは公開メールを読めます。既読と削除の状態は同じセーブのキャラクターで共有します。ログインして「管理者に連絡 → 書く」を選んでください。返信は更新すると表示されます。別サイトで公式アカウントを使う場合、個別メールは公式サイトで確認してください。"),
      t("按「領取獎勵」將附件存入共用倉庫。私信與領取紀錄跟著帳號，不會隨存檔匯出。還原領獎前的存檔會覆蓋倉庫，已領過的附件無法再領。",
        "Claim attachments to your shared storage. Private messages and claims stay on your account and are excluded from exports. Restoring an older save replaces storage and does not let you claim the same reward again.",
          "Os anexos resgatados vão para o armazém compartilhado. Mensagens privadas e resgates ficam na conta e não são exportados. Restaurar um arquivo antigo substitui o armazém e não permite resgatar o mesmo prêmio de novo.","Los adjuntos van a tu almacén compartido. Los mensajes privados y reclamaciones quedan en tu cuenta y no se exportan. Restaurar una partida anterior reemplaza el almacén y no permite reclamar otra vez la misma recompensa.","添付は共有倉庫に入ります。個別メールと受け取り記録はアカウントに残り、書き出しには含まれません。古いセーブを復元すると倉庫は置き換わり、同じ報酬は再度受け取れません。")) +
    article(t("從手機主畫面登入分站","Sign in from a home screen shortcut", "Entrar por um atalho da tela inicial","Iniciar sesión desde un acceso directo","ホーム画面のショートカットからログイン"),
      t("只授權信任的分站。選「使用 RO Survivors 官方帳號登入」→「前往官方網站登入」。確認官方網址是 ro.philforge.com，分站網址與兩邊的六位配對號碼都相符，再於官網登入。號碼只需核對。",
        "Only authorize sites you trust. Choose the official RO Survivors account option and open the official site. Verify ro.philforge.com, the game site address and the matching six-digit numbers before signing in. You do not need to type the pairing number.",
          "Autorize apenas sites de confiança. Escolha a conta oficial do RO Survivors e abra o site oficial. Confira ro.philforge.com, o endereço do jogo e os códigos de 6 dígitos antes de entrar. Não é preciso digitar o código de pareamento.","Autoriza solo sitios de confianza. Elige la opción de cuenta oficial de RO Survivors y abre el sitio oficial. Comprueba ro.philforge.com, la dirección del sitio de juego y que los seis dígitos coincidan antes de iniciar sesión. No hace falta escribir el número.","信頼できるサイトだけを許可してください。RO Survivors公式アカウントの項目を選び、公式サイトを開きます。ログイン前に ro.philforge.com、ゲームサイトのアドレス、6桁の番号の一致を確認してください。番号の入力は不要です。"),
      t("看到「授權完成」後，關閉官方頁面並切回原本的遊戲。配對期間請勿重新整理。也可選「使用 Email 驗證碼登入」，回到遊戲輸入收到的驗證碼。",
        "Once authorized, close the official page and return to the game. Do not refresh during pairing. Alternatively, choose email verification and enter the code in the game.",
          "Após autorizar, feche a página oficial e volte ao jogo. Não recarregue durante o pareamento. Outra opção é escolher a verificação por e-mail e digitar o código no jogo.","Tras autorizar, cierra la página oficial y vuelve al juego. No actualices durante el emparejamiento. También puedes elegir la verificación por correo y escribir el código en el juego.","許可したら公式ページを閉じてゲームに戻ってください。連携中は更新しないでください。メール確認を選び、ゲーム内でコードを入力することもできます。")) +
    article(t("本機存檔自動搬移","Local save migration", "Migração do progresso local","Migración de partidas locales","ローカルセーブの移行"),
      t("用原裝置、瀏覽器和網址開啟遊戲，舊進度會自動移到瀏覽器的本機資料庫，無須匯入。若搬移失敗，先檢查網站儲存權限和剩餘空間，再按「重試」。請勿清除網站資料。",
        "Open the same game URL in the same browser on your original device. Existing saves move to IndexedDB automatically. If migration fails, check site storage permissions and free space, then retry without clearing site data.",
          "Abra o mesmo endereço no navegador e dispositivo originais. Os dados passam automaticamente para o IndexedDB. Se falhar, confira as permissões de armazenamento e o espaço livre. Tente de novo sem limpar os dados do site.","Abre la misma dirección del juego en el mismo navegador de tu dispositivo original. Las partidas pasan a IndexedDB automáticamente. Si falla, revisa los permisos de almacenamiento y el espacio libre y reinténtalo sin borrar los datos del sitio.","元の端末の同じブラウザで、同じゲームのURLを開いてください。既存のセーブは自動でIndexedDBに移ります。失敗した場合は保存権限と空き容量を確認し、サイトデータを消さずに再試行してください。")) +
    article(t("換機與同步","Sync and device changes", "Sincronização e troca de dispositivo","Sincronización y cambio de dispositivo","同期と端末の変更"),
      t("同一帳號一次在一台裝置遊玩。換機時選「在此裝置接管」，等原裝置上傳進度。若選「從雲端接管」，只能取得最後一次上傳的存檔。",
        "Play on one device at a time. Take over and wait for the previous device to upload. Taking over from the cloud uses the last uploaded save.",
          "Jogue em um dispositivo por vez. Ao assumir a sessão, aguarde o envio pelo dispositivo anterior. Se assumir pela nuvem, será usado o último arquivo enviado.","Juega en un solo dispositivo a la vez. Toma el control y espera a que el anterior suba su partida. Si tomas el control desde la nube, se usa la última partida subida.","同時に使える端末は1台です。引き継ぎを選び、前の端末のアップロードを待ってください。クラウドから引き継ぐと、最後にアップロードしたセーブを使います。"),
      t("換機前先在選角畫面確認「進度已同步」。只有本機有新進度時會自動補傳。兩邊都更新時，遊戲會先嘗試備份本機進度到「存檔紀錄」，再載入雲端存檔。若備份失敗，尚未上傳的進度可能遺失。",
        "Confirm sync at character selection before switching. Local-only changes upload automatically. If both saves changed, the game tries to back up your local progress in Save History, then loads the cloud save even if the backup failed. Unsynced progress may be lost.",
          "Confirme a sincronização na seleção de personagens antes de trocar de dispositivo. Mudanças apenas locais sobem automaticamente. Se ambos os arquivos mudarem, o jogo tenta criar uma cópia local no histórico e carrega a versão da nuvem mesmo que a cópia falhe. O progresso não sincronizado pode ser perdido.","Confirma la sincronización en la selección de personaje antes de cambiar. Los cambios solo locales se suben automáticamente. Si cambiaron ambas partidas, el juego intenta guardar tu progreso local en el Historial y luego carga la de la nube, aunque la copia falle. Podrías perder progreso sin sincronizar.","端末を変える前に、キャラクター選択画面で同期を確認してください。ローカルだけの変更は自動でアップロードされます。両方が変わっていた場合、ローカルの進行をセーブ履歴に保存しようとし、失敗してもクラウドのセーブを読み込みます。未同期の進行は失われることがあります。")) +
    article(t("把訪客進度帶到帳號","Transfer guest progress", "Transferir progresso de visitante","Transferir progreso de invitado","ゲストの進行を移す"),
      t("登入目標帳號，開啟「雲端存檔 → 轉移訪客進度」。核對信箱與角色後再確認。帳號原進度會先備份，再由訪客整份存檔取代。訪客原檔保留，兩份物品不會合併。",
        "Sign in to the destination account and choose Cloud Save → Transfer guest progress. Check the email and characters. This backs up and replaces the entire account save. The guest copy stays intact and items are not merged.",
          "Entre na conta de destino e escolha “Save na nuvem → Transferir progresso de visitante”. Confira e-mail e personagens. O jogo cria uma cópia da conta antes de substituir todo o progresso. O original de visitante permanece e os itens não são combinados.","Inicia sesión en la cuenta de destino y elige Guardado en la nube → Transferir progreso de invitado. Comprueba el correo y los personajes. Se hace una copia y se reemplaza toda la partida de la cuenta. La copia de invitado se conserva y los objetos no se combinan.","移行先のアカウントにログインし、「クラウドセーブ → ゲストの進行を移す」を選びます。メールとキャラクターを確認してください。バックアップを取ったうえでアカウントのセーブ全体を置き換えます。ゲスト側は残り、アイテムは統合されません。")) +
    article(t("手動備份與還原","Back up and restore", "Cópia e restauração","Copia y restauración","バックアップと復元"),
      t("選角畫面可匯出 JSON 或複製存檔碼。到另一個瀏覽器匯入檔案或貼上存檔碼，預覽角色與裝備後再取代。存檔碼含完整進度，請勿貼在公開聊天。",
        "Export JSON or copy a save code at character selection. Import the file or paste the code in the other browser and preview the save before replacing it. Keep codes private.",
          "Na seleção de personagens, exporte o JSON ou copie um código. No outro navegador, importe o arquivo ou cole o código e confira a prévia antes de substituir o progresso. Guarde os códigos em segredo.","Exporta un JSON o copia un código en la selección de personaje. Importa el archivo o pega el código en el otro navegador y revisa la partida antes de reemplazarla. No compartas los códigos.","キャラクター選択画面でJSONを書き出すか、セーブコードをコピーします。別のブラウザでファイルを読み込むかコードを貼り付け、内容を確認してから置き換えてください。コードは他人に見せないでください。"),
      t("「存檔紀錄」保留最近三份不同的本機備份。還原前確認目前是訪客或哪個帳號，也先把現況匯出留底。公會會籍與戰功由伺服器保存。",
        "Save History retains the last three distinct local backups. Check the active account and export a copy before restoring. Guild membership and merit stay on the server.",
          "O histórico guarda as 3 últimas cópias locais distintas. Confira a conta ativa e exporte uma cópia antes de restaurar. O vínculo e os pontos de mérito do clã ficam no servidor.","El Historial conserva las tres últimas copias locales distintas. Comprueba la cuenta activa y exporta una copia antes de restaurar. La pertenencia y el mérito del gremio quedan en el servidor.","セーブ履歴には、異なる直近3件のローカルバックアップが残ります。復元前に使用中のアカウントを確認し、書き出しておいてください。ギルドの所属と戦功はサーバーに残ります。")) + links("friends","guild"));

  add("more",t("成就與劇情","Achievements & story", "Conquistas e história","Logros e historia","実績とストーリー"),t("事蹟點數、劇情門檻與獎勵","Deeds, chapters and rewards", "Feitos, capítulos e recompensas","Hazañas, capítulos y recompensas","功績、章、報酬"),"npc_minister","sunken",()=>
    article(t("四段劇情","Story chapters", "Capítulos da história","Capítulos de la historia","ストーリーの章"),
      t("失事輪（沉船）先完成劇情再刷一般遠征。普隆德拉城是一次性的轉職劇情。古城救援與研究所劇情由單人進行，通過後一般遠征才套用各自的 GS 門檻。",
        "Complete the Sunken Ship story before its normal expedition. Prontera Castle is a one-time promotion chapter. Glast Heim rescue and the Biolab story are solo. Their GS gates apply to subsequent expeditions.",
          "Conclua a história do Navio Fantasma antes da expedição normal. O Castelo de Prontera é um capítulo único de mudança de classe. O resgate de Glast Heim e a história do laboratório são individuais. O GS mínimo vale para as expedições seguintes.","Completa la historia del Barco Hundido antes de su expedición normal. El Castillo de Prontera es un capítulo único de ascenso. El rescate de Glast Heim y la historia del Biolab son en solitario. Sus requisitos de GS se aplican a las expediciones posteriores.","沈没船は通常遠征の前にストーリーを終える必要があります。プロンテラ城は一度きりの転職の章です。グラストヘイムの救出と生体研究所のストーリーはソロ専用で、GS条件はその後の遠征に適用されます。"),
      t("若選關時出現「跳過劇情」，可以直接選取提供的獎勵，跳過不會取得戰鬥經驗。","If Skip Story is available, you can choose the offered reward without earning combat EXP.",
        "Se a opção de pular a história estiver disponível, você pode escolher a recompensa sem receber EXP de combate.","Si aparece Saltar historia, puedes elegir la recompensa sin ganar EXP de combate.","「ストーリーをスキップ」が使える場合、戦闘の経験値なしで報酬を選べます。")) + links("stages","jobs") +
    article(t("事蹟記錄者","Chronicler", "Cronista de Feitos","Cronista","年代記作家"),
      t("同一存檔的角色共用成就。首次達成取得事蹟點數，用來強化抽卡特權。點開分類可查每項條件與點數。",
        "Achievements are shared across characters in the same save. Spend the points from each first completion on run perks. Expand a category for its objectives.",
          "Os personagens do mesmo arquivo compartilham conquistas. Use os pontos da primeira conclusão em melhorias para as partidas. Abra uma categoria para ver os objetivos.","Los logros se comparten entre los personajes de la misma partida. Gasta los puntos de cada primera vez en ventajas para tus expediciones. Abre una categoría para ver sus objetivos.","実績は同じセーブのキャラクターで共有します。初達成のポイントは遠征の特典に使えます。分類を開くと目標を確認できます。")) +
    `<div data-wk-key="skill-seals">` + article(sealTitle,
      t("在噴泉廣場或南門找「事蹟記錄者」，選「技能封印」。三格依序花費 10、20、30 點事蹟點數，共 60 點。解鎖後全帳號永久共用，各角色可免費更換，最多封印三招。",
        "Visit the Chronicler in the fountain plaza or South Gate and choose Skill seals. Slots cost 10, 20 and 30 deed points in order, 60 total. Unlocks are permanent and account-wide. Each character can freely change up to three seals.",
        "Fale com o Cronista de Feitos na Praça da Fonte ou no Portão Sul e escolha Selos. Os espaços custam 10, 20 e 30 pontos de feitos, 60 no total. São permanentes para a conta. Cada personagem pode trocar até três selos grátis.",
        "Visita al Cronista en la Plaza de la Fuente o la Puerta Sur y elige Sellos. Las casillas cuestan 10, 20 y 30 puntos de hazaña, 60 en total. Son permanentes para toda la cuenta. Cada personaje puede cambiar hasta tres sellos gratis.",
        "噴水広場か南門の年代記作家で「スキル封印」を選びます。枠は順に実績ポイント10、20、30、合計60で永久解放され、アカウント共通です。各キャラで最大3つまで無料で変更できます。"),
      t("新遠征不會抽到封印的技能，重抽和放逐後的補牌也一樣。封印天賦自帶的技能，開場就能空出該技能欄。被動效果與前置點數保留，觸發條件不變。續玩沿用開局封印，已學技能仍能強化。",
        "Sealed skills stay out of new runs, rerolls and banish replacements. Sealing a talent’s starting skill frees its slot. Passive effects, prerequisites and trigger conditions stay intact. A resumed run keeps its original seals and learned skills can still be upgraded.",
        "Os selos excluem habilidades da partida nova, dos novos sorteios e das reposições. Selar uma habilidade inicial libera o espaço sem mudar passivas, requisitos ou condições. Ao continuar, valem os selos iniciais e as habilidades aprendidas ainda podem ser melhoradas.",
        "Los sellos excluyen habilidades de la partida nueva, las repeticiones y las cartas de reemplazo. Sellar una habilidad inicial libera su espacio sin alterar pasivas, requisitos ni condiciones. Al continuar se mantienen los sellos iniciales y se pueden mejorar las habilidades aprendidas.",
        "新しい遠征の候補、引き直し、除外後の補充には出ません。天賦の初期スキルを封印すると枠が空きます。パッシブ、前提ポイント、発動条件は変わりません。再開時は開始時の封印を使い、習得済みのスキルは強化できます。")) + "</div>" +
    data.achievements.map(({name,entries})=>`<details class="wk-fold"><summary>${name} · ${entries.length} <span>+${entries.reduce((n,a)=>n+a.points,0)}</span></summary>
      ${entries.map(entry=>`<div class="wk-ach" data-wk-entry><b>${entry.name}</b><small>${entry.desc}</small><strong>+${entry.points}</strong></div>`).join("")}</details>`).join("") + links("run"));

  const single = t("單人","Solo", "Solo","Solitario","ソロ"), party = t("組隊","Party", "Grupo","Grupo","パーティ"), quick = t("快速組隊","Quick party", "Grupo rápido","Grupo rápido","クイックパーティ");
  const story = t("劇情","Story", "História","Historia","ストーリー"), rare = t("稀有","Rare", "Raro","Raro","レア");
  const bossList = s => [...s.minis,s.mvp,...(s.rare ? [{id:s.rare.id}] : [])];
  const locations = new Map();
  for (const s of stages) for (const id of new Set([...s.monsters, ...bossList(s).map(b => b.id)])) {
    if (!locations.has(id)) locations.set(id,[]);
    locations.get(id).push(s);
  }
  const huntGrounds = [
    [{name:t("螞蟻地獄","Ant Hell", "Formigueiro Infernal","Infierno de Hormigas","アントヘル")}, ["maya","ant_egg", ...ANT_NEST_WORLD_WAVES.flatMap(wave=>wave.pool)]],
    [{name:t("蘇克拉特沙漠","Sograt Desert", "Deserto de Sograt","Desierto de Sograt","ソグラト砂漠")}, ["phreeoni", ...SOGRAT_WAVES.flatMap(wave=>wave.pool)]],
  ];
  for (const [place, ids] of huntGrounds) for (const id of new Set(ids)) {
    if (!locations.has(id)) locations.set(id,[]);
    locations.get(id).push(place);
  }
  const alice = KNIGHTS_STAGE.rareMob;
  const aliceNote = t(`${clock(alice.t)} 有 ${percent(alice.chance)} 機率出現一隻${mob(alice.id).name}。尚未擁有她時，各難度掉蛋機率皆為 ${percent(ALICE_PET.fixedEggChance)}。`,
    `At ${clock(alice.t)}, one ${mob(alice.id).name} has a ${percent(alice.chance)} chance to appear. If you don’t own her yet, the egg chance is ${percent(ALICE_PET.fixedEggChance)} on any difficulty.`,
      `Aos ${clock(alice.t)}, há ${percent(alice.chance)} de chance de aparecer ${mob(alice.id).name}. Se ainda não tiver a mascote, a chance de obter o ovo é de ${percent(ALICE_PET.fixedEggChance)} em qualquer dificuldade.`,`En ${clock(alice.t)} hay un ${percent(alice.chance)} de probabilidad de que aparezca ${mob(alice.id).name}. Si aún no la tienes, la probabilidad de huevo es del ${percent(ALICE_PET.fixedEggChance)} en cualquier dificultad.`,`${clock(alice.t)}に${percent(alice.chance)}の確率で${mob(alice.id).name}が1体出現します。まだ持っていなければ、難易度に関係なく${percent(ALICE_PET.fixedEggChance)}の確率で卵が出ます。`);
  const notes = {
    prt_castle:t("僅有劇情。通關時選擇二轉，忍者與神槍手則覺醒。","Story only. Choose a second job on clear. Ninja and Gunslinger awaken.",
      "Apenas história. Ao concluir, escolha uma segunda classe. Ninjas e Justiceiros despertam.","Solo historia. Elige tu segunda clase al completarla. Ninja y Pistolero despiertan.","ストーリー専用。クリアすると二次職を選べます。忍者とガンスリンガーは覚醒します。"),
    sunken:t("首次進入先進行沉船劇情。","Complete the ship story first.", "Conclua a história do navio primeiro.","Completa antes la historia del barco.","先に船のストーリーを終えてください。"),
    glast_heim:t(`先擊敗巴風特並達 Job Lv ${data.glastJob}，單人救援免 GS。完成劇情後才可組隊。`,`Defeat Baphomet and reach Job Lv ${data.glastJob}. Solo rescue has no GS requirement. Finish the story to party up.`,
      `Derrote Bafomé e alcance o nível de classe ${data.glastJob}. O resgate solo não exige GS. Termine a história para jogar em grupo.`,`Derrota a Baphomet y alcanza Job Lv ${data.glastJob}. El rescate en solitario no pide GS. Termina la historia para ir en grupo.`,`バフォメットを倒し、Job Lv ${data.glastJob}に到達してください。ソロの救出にGS条件はありません。ストーリーを終えるとパーティで行けます。`),
    geffen_dungeon:t("死靈開啟狂暴後攻擊更快。避開扇形攻擊，保留撤退路線。","Doppelganger attacks faster during Frenzy. Leave room to retreat from frontal attacks.",
      "Doppelganger ataca mais rápido em Frenesi. Deixe espaço para recuar dos ataques frontais.","Doppelganger ataca más rápido durante el frenesí. Deja espacio para retroceder ante sus ataques frontales.","ドッペルゲンガーは狂乱中に攻撃が速くなります。正面の攻撃を避けられるよう、下がる場所を空けておきましょう。"),
    clock_tower:t(`時間支配者的時鐘蓄力 ${TIME_STOP.warning} 秒，爆氣後更快。走出錶盤可避免被定住 ${TIME_STOP.duration} 秒。`,`Leave Timeholder’s dial before the ${TIME_STOP.warning}s warning ends or be stopped for ${TIME_STOP.duration}s. Fury shortens the warning.`,
      `Saia do mostrador do Guardião do Tempo antes do fim do aviso de ${TIME_STOP.warning} s ou ficará paralisado por ${TIME_STOP.duration} s. A fúria encurta o aviso.`,`Sal de la esfera de Timeholder antes de que acabe el aviso de ${TIME_STOP.warning} s o quedarás detenido ${TIME_STOP.duration} s. La furia acorta el aviso.`,`タイムホルダーの文字盤からは、${TIME_STOP.warning}秒の予告が終わる前に出てください。出られないと${TIME_STOP.duration}秒止められます。激怒中は予告が短くなります。`),
    biolab_b1:t("擊敗時間支配者即可進入單人劇情，免 GS。一般遠征每次同時出兩位 MVP。闇●祭司會治療自己與闇●騎士，優先處理。","Defeat Timeholder for the solo story with no GS gate. Normal expeditions spawn MVP pairs. Prioritize the Dark Priest who heals both the Priest and Knight.",
      "Derrote o Guardião do Tempo para jogar a história solo sem GS mínimo. Expedições normais têm duplas de MVPs. Priorize o Sacerdote Sombrio, que cura a si mesmo e ao Cavaleiro.","Derrota a Timeholder para la historia en solitario, sin requisito de GS. En las expediciones normales aparecen parejas de MVP. Prioriza a Dark Priest, que cura a ambos.","タイムホルダーを倒すとソロのストーリーに進めます。GS条件はありません。通常遠征ではMVPが2体ずつ出ます。両方を回復する闇●プリーストを先に倒しましょう。"),
    [KNIGHTS_ID]:t("須在研究所的一般遠征擊敗闇●獵人，劇情不計。","Defeat the Dark Hunter on a normal Biolab expedition. The story clear does not count. ", "Derrote Dark Hunter numa expedição normal ao laboratório. A história não conta. ","Derrota a Dark Hunter en una expedición normal del Biolab. Completar la historia no cuenta. ","生体研究所の通常遠征で闇●ハンターを倒してください。ストーリーのクリアは数えません。") +
      aliceNote + " " + wikiLink("pets",t("愛麗絲進化","Evolving Alice", "Evolução de Alice","Evolución de Alice","アリスの進化"),"alice-guide"),
    [PRISON_ID]:t("須在古城騎士團 1 樓擊敗迷幻之王。艾斯恩魔女揮鞭前先離開扇形警示區；施放鎖鏈之舞時，站到鎖鏈之間的空隙。","Defeat Dark Illusion in Glast Heim Chivalry 1F. Leave the wedge before Zealotus's whip crosses it, and stand between the chains of the Chain Dance.",
      "Derrote a Ilusão das Trevas na Cavalaria de Glast Heim 1F. Saia do cone antes da chicotada de Zealotus e fique entre as correntes da Dança das Correntes.","Derrota a Dark Illusion en Caballería de Glast Heim 1F. Sal de la cuña antes de que la cruce el látigo de Zealotus y colócate entre las cadenas de su danza.","グラストヘイム騎士団1Fでダークイリュージョンを倒してください。ジェルツシュの鞭が届く前に扇形の範囲から出て、鎖の舞では鎖の間に立ちましょう。"),
    [ICE_ID]:t("須在烏龜島擊敗烏龜將軍。水晶龍的雪花會爆開兩次，第二片會轉一個角度，先站在枝條之間，再換到旁邊的空隙；絕對零度只有四個圓圈內安全；同一次暴風雪被打中 3 下會凍結 3 秒，不能移動也不能出招，要一直走動。冰巨人會先打一側再打另一側，要跟著換邊；牠跳起砸地後還有一圈衝擊波，退回落點中心就安全；冰刺地裂會連續瞄準三次，持續橫向移動。蓋俄斯提會射出三道冰凍箭。掉落研究所的多種職業武器，卡片偏向 INT、DEX 與冷卻縮減。","Defeat the Turtle General on Turtle Island. Ktullanux's snowflake bursts twice, and the second one is turned: stand between the arms, then change gaps. Only the four circles are safe from Absolute Zero. Three hits from one Storm Gust freeze you for 3 seconds, so keep walking. The Ice Titan strikes one side and then the other, so change sides; its slam sends out a shock wave that spares the middle; and Ice Rifts aim three times, so keep moving sideways. Gazeti fires three freezing arrows. Drops Biolab weapons for many classes, and cards for INT, DEX and cooldowns.",
      "Derrote o General Tartaruga na Ilha das Tartarugas. O floco de neve de Ktullanux explode duas vezes, e o segundo sai girado: fique entre os braços e depois troque de vão. Só os quatro círculos protegem do Zero Absoluto. Três golpes da mesma Nevasca congelam por 3 segundos, então continue andando. O Titã de Gelo golpeia um lado e depois o outro, então troque de lado; sua pancada solta uma onda de choque que poupa o centro; e as Fendas de Gelo miram três vezes, então continue andando para os lados. O Gazeti dispara três flechas congelantes. Dá armas do laboratório para várias classes e cartas de INT, DES e recarga.","Derrota al General Tortuga en Isla Tortuga. El copo de nieve de Ktullanux estalla dos veces y el segundo sale girado: colócate entre los brazos y luego cambia de hueco. Solo los cuatro círculos protegen del Cero absoluto. Tres impactos de la misma Tormenta de nieve te congelan 3 segundos, así que no dejes de moverte. El Titán de Hielo golpea un lado y luego el otro: cambia de lado; su golpe contra el suelo lanza una onda que no alcanza el centro; y las Grietas de hielo apuntan tres veces, así que muévete de lado. Gazeti dispara tres flechas congelantes. Da armas del laboratorio para muchas clases y cartas de INT, DEX y recarga.","タートルアイランドでタートルジェネラルを倒してください。クトルラナックスの雪の結晶は二回はじけ、二回目は向きが変わります。枝の間に立ち、次の隙間へ移りましょう。アブソリュートゼロは四つの円の中だけが安全です。同じストームガストに三回当たると3秒間凍結するので、動き続けてください。アイスタイタンは片側ずつ殴るので反対側へ回り、地面を叩いた後の衝撃波は中心に戻って避けます。氷の裂け目は三回狙ってくるので横へ動き続けましょう。ガゼティは凍結の矢を三本放ちます。研究所の武器と、INT・DEX・クールタイム短縮のカードを落とします。"),
    [TURTLE_ID]:t("須在人面獅身像 地下 5 樓擊敗法老王。烏龜將軍會沿三角形連撞三次，站進三角形內側就能躲開；水球術會瞄準當下的位置，持續橫向移動；武器被破壞時傷害降低 30%。水靈龜會冰凍，風靈龜會瞬移到身邊接音速投擲。掉落多種職業武器，卡片偏向暴擊、HP 與全傷害。","Defeat the Pharaoh in Sphinx Dungeon B5. The Turtle General charges three times along a triangle, so step inside it. Water Ball aims at where you stand, so keep moving sideways; Weapon Break cuts your damage by 30%. The Freezer freezes, and the Assulter snaps beside you for a Sonic Blow. Drops weapons for many classes, and cards for critical hits, HP and damage.",
      "Derrote o Faraó na Masmorra da Esfinge B5. O General Tartaruga investe três vezes em triângulo: entre no centro dele. A Esfera d'Água mira onde você está: ande para os lados; Quebrar Arma reduz seu dano em 30%. O Freezer congela, e o Assulter surge ao seu lado com Lâminas Destruidoras. Dá armas para várias classes e cartas de crítico, HP e dano.","Derrota al Faraón en la Mazmorra de la Esfinge B5. El General Tortuga embiste tres veces en triángulo: colócate dentro. Water Ball apunta a donde estás, así que muévete siempre de lado. Weapon Break reduce tu daño un 30%. Freezer congela y Assulter aparece a tu lado con Sonic Blow. Da armas para varias clases y cartas de crítico, HP y daño.","スフィンクスダンジョン B5 でファラオを倒してください。タートルジェネラルは三角形を描いて3回突進するので、三角形の内側に入れば避けられます。ウォーターボールは今いる場所を狙うため、横に動き続けましょう。武器を壊されると与ダメージが30%下がります。フリーザーは凍結させ、アサルターは瞬時に隣へ来てソニックブローを放ちます。多くの職業の武器と、クリティカル・HP・ダメージ系のカードが手に入ります。"),
    [SPHINX_ID]:t("須在古城監獄 2 樓擊敗艾斯恩魔女。法老王會射出兩波太陽神光，第二波照向第一波的空隙；光線會被牆擋住。魔物與頭目的卡片以物理攻擊與防禦為主。","Defeat Zealotus in the Glast Heim Underprison. The Pharaoh fires two volleys of sun rays, and the second one fills the gaps of the first. Walls stop them. The cards here raise physical attack and defense.",
      "Derrote Zealotus na Prisão Subterrânea de Glast Heim. O Faraó dispara duas rajadas de raios de sol, e a segunda cobre os vãos da primeira. As paredes bloqueiam os raios. As cartas daqui aumentam o ataque físico e a defesa.","Derrota a Zealotus en la Prisión Subterránea de Glast Heim. El Faraón lanza dos ráfagas de rayos solares y la segunda cubre los huecos de la primera. Las paredes los detienen. Las cartas de aquí mejoran el ataque físico y la defensa.","グラストヘイム地下監獄でジェルツシュを倒してください。ファラオは太陽の光線を2回放ち、2回目は1回目のすき間を埋めます。光線は壁で防げます。ここのカードは物理攻撃と防御が中心です。"),
    [ABBEY_ID]:t("從特殊副本出發，沒有入場門檻。規則和深淵湖的大型遠征相同：每層先清 3 分鐘小怪再打頭目，10 秒內擊破護盾可讓牠暈眩，陣亡也能保留已拿到的裝備。擊敗 1 樓和地下 1 樓的頭目後，要有一人在 90 秒內跟著藍色箭頭走到小地圖紅點的傳送點，否則遠征失敗。行妖術者的雷鳴術分兩拍落下，第一拍落完就站進空格。墮落大神官施放死亡天譴時，貼近腳邊才安全。貝雷傑的脈震衝撞由內往外炸，炸過的地方馬上就能站。","Depart from the Special Dungeon. There is no entry requirement. The rules are those of the Abyss Lake expedition: each floor is 3 minutes of monsters, then a boss. Break its shield within 10 seconds to stun it. Loot is kept even after a defeat. After the bosses of 1F and B1, one hero must follow the blue arrows to the portal on the red dot of the minimap within 90 seconds, or the expedition fails. The Necromancer's Thunderstorm falls in two beats, so step into a gap after the first. Stay next to the Fallen Bishop during Hell Judgement. Beelzebub's rings burst outwards, and the ground is safe as soon as it has burst.",
      "Parta da Masmorra Especial. Não há requisito de entrada. As regras são as da expedição do Lago do Abismo: cada andar tem 3 minutos de monstros e depois um chefe. Quebre o escudo em 10 segundos para atordoá-lo. O saque é mantido mesmo após uma derrota. Depois dos chefes do 1F e do B1, um herói precisa seguir as setas azuis até o portal no ponto vermelho do minimapa em 90 segundos, ou a expedição fracassa. A Tempestade de Raios do Necromante cai em dois tempos: entre em um espaço livre após o primeiro. Fique junto ao Bispo Decadente durante o Julgamento Infernal. Os anéis de Belzebu explodem de dentro para fora, e o chão fica seguro assim que explode.","Entra desde la Mazmorra especial. No hay requisito de entrada. Sigue las reglas de la expedición del Lago del Abismo: cada piso tiene 3 minutos de monstruos y luego un jefe. Rompe el escudo en 10 segundos para aturdirlo; si caes, conservas lo conseguido. Tras los jefes de 1F y B1, un héroe debe seguir las flechas azules hasta el portal en el punto rojo del minimapa en 90 segundos, o la expedición fracasa. La Tormenta del Nigromante cae en dos tiempos: pasa a un hueco tras el primero. Durante el Juicio infernal del Obispo Caído solo es seguro pegarse a él. Los anillos de Belcebú estallan de dentro afuera y el suelo queda libre enseguida.","特殊ダンジョンから出発します。入場条件はありません。ルールは深淵の湖の大型遠征と同じで、各階は雑魚3分のあとボス戦です。10秒以内にシールドを壊すとスタンし、倒れても入手した装備は残ります。1階と地下1階のボスを倒したら、90秒以内に誰か1人が青い矢印に沿ってミニマップの赤い点のポータルへ行かないと遠征失敗です。ネクロマンサーの雷は2回に分かれて落ちるので、1回目の後に空いたマスへ。堕ちた大神官のヘルジャッジメントは足元だけが安全です。ベルゼブブの輪は内側から順に爆発し、爆発した場所はすぐ安全になります。"),
    [ABYSS_ID]:t("從特殊副本出發，沒有入場門檻。每層先清 3 分鐘普怪再打頭目，10 秒內擊破護盾可讓牠暈眩。會掉寶，陣亡也能保留。龍蛋約 8 秒後孵化成諾博斯，先打破。迪塔勒泰晤勒斯噴火時離開扇形，暗黑吐息時往側邊走，龍之恐懼會把靠近的人震退。","Depart from the Special Dungeon. There is no entry requirement. Each floor is 3 minutes of monsters, then a boss. Break its shield within 10 seconds to stun it. Loot is kept even after a defeat. Dragon Eggs hatch into Novus after about 8 seconds, so break them first. Leave the fire wedge, sidestep the dark lane, and keep away from Dragon Fear, which throws you back.",
      "Parta da Masmorra Especial. Não há requisito de entrada. Cada andar tem 3 minutos de monstros e depois um chefe. Quebre o escudo em até 10 segundos para atordoá-lo. O saque é mantido mesmo após uma derrota. Ovos de Dragão viram Novus após cerca de 8 segundos, então quebre-os primeiro. Saia do cone de fogo, desvie de lado do sopro sombrio e afaste-se do Medo do Dragão, que empurra você para trás.","Sal desde la Mazmorra Especial. No hay requisito de entrada. Cada piso tiene 3 minutos de monstruos y luego un jefe. Rompe su escudo en 10 segundos para aturdirlo. El botín se conserva aunque caigas. Los huevos de dragón se convierten en Novus tras unos 8 segundos: rómpelos primero. Sal del cono de fuego, esquiva de lado la franja oscura y aléjate de Dragon Fear, que te empuja.","特殊ダンジョンから出発します。入場条件はありません。各階で3分間雑魚と戦い、その後ボスと戦います。シールドを10秒以内に壊すとスタンします。倒れてもドロップは失いません。ドラゴンの卵は約8秒でノーヴスに孵るので、先に壊しましょう。炎の扇形からは離れ、闇のブレスは横に避けてください。ドラゴンフィアーは近くの人を吹き飛ばします。"),
    louyang:t("向節慶主持人出發。擊敗白素貞後有機會遇到稀有頭目。","Depart with the Festival Host. A rare boss can appear after White Lady.", "Parta com a Anfitriã do Festival. Um chefe raro pode aparecer após a Dama Branca.","Sal con la Anfitriona del Festival. Tras White Lady puede aparecer un jefe raro.","灯籠祭りの案内人から出発します。月夜花の後にレアボスが現れることがあります。"),
    xmas:t("向節慶主持人出發。冰面會滑行，雪盲時靠近亮著的聖誕樹或花圈。","Depart with the Festival Host. Watch for slippery ice. Approach lit trees or wreaths to clear snow blindness.",
      "Parta com a Anfitriã do Festival. Cuidado com o gelo escorregadio. Aproxime-se das árvores ou guirlandas iluminadas para recuperar a visão.","Sal con la Anfitriona del Festival. Cuidado con el hielo resbaladizo. Acércate a árboles o coronas iluminados para quitarte la ceguera de nieve.","灯籠祭りの案内人から出発します。滑る氷に注意してください。灯りのついたツリーやリースに近づくと雪盲が治ります。"),
    ...Object.fromEntries(FESTIVALS.map(({stage,wiki})=>[stage,t(...wiki.stage)])),
  };
  function mapCard(s,indexing) {
    const raid = isRaidStage(s.id), supportsParty = raid || PARTY_STAGES.includes(s.id), supportsQuick = QUICK_PARTY_STAGES.includes(s.id);
    const modes = raid ? [t("大型遠征 1～5 人","Large expedition, 1–5 players","Grande expedição, 1–5 jogadores","Gran expedición, 1–5 jugadores","大型遠征 1～5人")] : [single, supportsParty && party, supportsQuick && quick].filter(Boolean);
    const requirements = [s.previous && mob(s.previous.mvp.id).name,s.gsMin && "GS "+s.gsMin,s.jobLvMin && "Job Lv "+s.jobLvMin].filter(Boolean);
    const label = s.storyOnly ? story : raid ? t("簡單／標準／困難／噩夢 · 1～3 倍速","Easy, Standard, Hard or Nightmare · ×1–×3 speed","Fácil, Padrão, Difícil ou Pesadelo · velocidade ×1–×3","Fácil, Estándar, Difícil o Pesadilla · velocidad ×1–×3","イージー／標準／ハード／ナイトメア · 1～3倍速") : t("一般","Normal", "Normal","Normal","通常");
    return `<article class="wk-map" data-wk-key="${s.id}" data-wk-entry="${s.name}" data-tier="${s.tier}" data-party="${supportsParty}" data-quick="${supportsQuick}" data-season="${!!s.season}">
      <div class="wk-map-cover" style="--art:url('${art(s.id)}')">
      ${indexing?"":image(sprite(s.mvp.id,1.25))}<span>T${s.tier} · ${s.levelsLabel}${!s.storyOnly && !raid ? " · "+clock(s.duration) : ""}</span><b>${s.name}</b><small>${modes.join(" · ")}</small></div>
      <div class="wk-map-body">
      <strong>${label} · ${requirements.join(" + ") || t("無門檻","Open", "Aberto","Abierto","開放中")}</strong>
      ${s.challengeGS.length ? p(wikiLink("run", t("挑戰","Challenges", "Desafios","Desafíos","挑戦"),"difficulty") + " · GS " + s.challengeGS.join(" / ")) : ""}
      ${notes[s.id]?p(notes[s.id]):""}
      ${raid?wikiLink("run",pickTitle,"banked-upgrades"):""}
      ${bossList(s).map((b,i)=>`<div class="wk-spawn"><time>${raid ? t(`${i+1} 樓`,`${i+1}F`,`Andar ${i+1}`,`Piso ${i+1}`,`${i+1}階`) : b.t == null ? rare : clock(b.t)}</time>${wikiLink("monsters",mob(b.id).name,b.id)}<small>${mob(b.id).boss === "mvp" ? "MVP" : t("小頭目","Mini", "Mini","Mini","中ボス")}</small></div>`).join("")}
      <div class="wk-links">${s.monsters.map(id=>wikiLink("monsters",mob(id).name,id)).join("")}</div>
      </div></article>`;
  }
  function filterable(id, choices) {
    const page = pages.get(id), render = page.render;
    page.render = indexing => `<div class="wk-filters">${choices.map(([label],i)=>`<button type="button" aria-pressed="${i===0}" data-filter="${i}">${label}</button>`).join("")}</div>` + render(indexing);
    page.bind = el => {
      const filters = [...el.querySelectorAll("[data-filter]")];
      filters.forEach((button,i)=>button.onclick=()=>{
        filters.forEach(other=>other.setAttribute("aria-pressed",String(other===button)));
        for (const row of el.querySelectorAll("[data-wk-entry]")) row.hidden = i>0 && !choices[i][1](row.dataset);
      });
    };
  }
  const all = t("全部","All", "Todos","Todos","すべて");
  add("stages",t("關卡圖鑑","Stage atlas", "Atlas de fases","Atlas de mapas","マップ図鑑"),t("解鎖條件、隊伍模式與頭目時間","Requirements, modes and boss times", "Requisitos, modos e horários dos chefes","Requisitos, modos y horas de jefes","条件、モード、ボスの出現時間"),"mastering","payon_cave",indexing=>
    p(t("用同一角色擊敗列出的前置 MVP，並達到裝備分數（GS）和職業等級門檻。時間以局內時鐘為準。點選魔物可查弱點與掉落物。T4 一般關卡的頭目在半血時會爆氣，攻擊節奏加快。",
      "Defeat the listed prerequisite MVP on this character and meet the GS and Job requirements. Times use the in-game clock. Select a monster for weaknesses and drops. T4 bosses enter Fury at half HP.",
        "Derrote o MVP exigido com este personagem e cumpra os requisitos de GS e classe. Os horários seguem o relógio do jogo. Selecione um monstro para ver suas fraquezas e saques. Chefes T4 entram em fúria com metade do HP.","Derrota con este personaje al MVP previo indicado y cumple los requisitos de GS y Job. Las horas usan el reloj de la partida. Elige un monstruo para ver debilidades y botín. Los jefes T4 entran en furia con la mitad del HP.","表示された前提MVPをこのキャラクターで倒し、GSとJobの条件を満たしてください。時間はゲーム内の時計です。モンスターを選ぶと弱点とドロップを確認できます。T4のボスはHPが半分になると激怒します。")) +
    `<div class="wk-atlas">${stages.map(s=>mapCard(s,indexing)).join("")}</div>` + links("special","festival","online"));
  filterable("stages",[[all],...[...new Set(stages.map(s=>s.tier))].map(n=>["T"+n,row=>Number(row.tier)===n]),
    [party,row=>row.party==="true"],
    [quick,row=>row.quick==="true"],[t("節慶","Festivals", "Festivais","Festivales","祭り"),row=>row.season==="true"]]);

  appendGuide("run",()=>
    `<div data-wk-key="difficulty">` +
    article(t("出發前的難度設定","Difficulty settings", "Configurações de dificuldade","Ajustes de dificultad","難易度の設定"),
      t(`一般遠征可選 ${data.speeds.join("／")} 倍速。一般難度的普怪（含稀有怪）與菁英怪基礎掉卡率為 0.1%，頭目為 1%。簡單模式下，普怪（含稀有怪）與菁英怪降至 0.05%，頭目不直接掉卡片，高品質裝備也較少。`,
        `Normal expeditions offer ${data.speeds.join("/")}× speed. On Normal, base card rates are 0.1% for regular and rare monsters and 1% for bosses. Easy lowers these to 0.05% and zero respectively, and reduces high-quality gear.`,
          `Nas expedições normais, escolha ${data.speeds.join("/")}×. No normal, as chances básicas de carta são de 0,1% para monstros comuns e raros e de 1% para chefes. No fácil, caem para 0,05% e zero, respectivamente, e há menos equipamentos de alta qualidade.`,`Las expediciones normales permiten velocidad ${data.speeds.join("/")}×. En Normal, la probabilidad base de carta es del 0,1% para monstruos comunes y raros y del 1% para jefes. En Fácil baja al 0,05% y a cero, y hay menos equipo de alta calidad.`,`通常遠征では${data.speeds.join("/")}倍速を選べます。ノーマルの基本カード率は通常とレアが0.1%、ボスが1%です。イージーではそれぞれ0.05%と0になり、高品質の装備も減ります。`),
      t(`T${data.challengeTier} 起的一般遠征可額外勾選挑戰。關卡圖鑑依序列出勾選 1 到 ${data.challenges.length} 項所需的 GS。組隊看全隊最低 GS。每多勾一項，掉出的裝備越容易是傳說與聖物。「模式」選「正常」時不勾選也可能掉聖物，選「簡單」則不會。`,
        `From T${data.challengeTier}, normal expeditions offer extra challenges. The atlas shows GS for 1 to ${data.challenges.length} choices. The lowest party GS counts. Each one makes Legendary and Relic gear more likely. Normal mode can drop Relics without any challenge; Easy cannot.`,
          `A partir de T${data.challengeTier}, há desafios extras nas expedições normais. O atlas mostra o GS para 1 a ${data.challenges.length} desafios. Vale o menor GS do grupo. Cada desafio aumenta a chance de equipamentos lendários e relíquias. No modo Normal, relíquias podem cair mesmo sem desafios; no Fácil, não.`,`Desde T${data.challengeTier}, las expediciones normales ofrecen desafíos extra. El atlas muestra el GS para 1 a ${data.challenges.length} opciones. Cuenta el GS más bajo del grupo. Cada uno hace más probable el equipo Legendario y Reliquia. En modo Normal pueden caer Reliquias sin ningún desafío; en Fácil, no.`,`T${data.challengeTier}以降の通常遠征では追加の挑戦を選べます。図鑑には1～${data.challenges.length}個選んだときのGSが載っています。パーティでは最も低いGSを使います。1つ選ぶごとにレジェンダリーとレリックの装備が出やすくなります。ノーマルでは挑戦を選ばなくてもレリックが出ることがありますが、イージーでは出ません。`),
      ...data.challenges.map(rule=>`<b>${rule.name}</b> · ${rule.desc}`)) +
    article(t("T4 頭目爆氣","T4 boss Fury", "Fúria dos chefes T4","Furia de jefes T4","T4ボスの激怒"),
      t(`一般遠征的小頭目與 MVP 降到半血時會中斷攻擊，接下來 ${FURY_SECONDS} 秒不會受傷。之後傷害、移動速度和攻擊頻率都變為 ${BOSS_FURY_MULTIPLIER} 倍。趁爆氣動畫拉開距離。`,
        `At half HP, minis and MVPs interrupt attacks and ignore damage for ${FURY_SECONDS}s. Damage, movement and attack rate become ${BOSS_FURY_MULTIPLIER}×. Move away during the burst.`,
          `Ao chegar à metade do HP, minichefes e MVPs interrompem os ataques e ficam imunes por ${FURY_SECONDS} s. Dano, movimento e frequência de ataque sobem para ${BOSS_FURY_MULTIPLIER}×. Afaste-se durante a explosão.`,`Con la mitad del HP, los minis y MVP interrumpen su ataque e ignoran el daño durante ${FURY_SECONDS} s. Daño, movimiento y ritmo de ataque pasan a ${BOSS_FURY_MULTIPLIER}×. Aléjate durante la explosión.`,`HPが半分になると中ボスとMVPは攻撃を中断し、${FURY_SECONDS}秒間ダメージを受けません。その後ダメージ、移動、攻撃速度が${BOSS_FURY_MULTIPLIER}倍になります。爆発中は離れてください。`)) +
    "</div>" +
    `<div data-wk-key="banked-upgrades">` + article(pickTitle,
      t("一般遠征和深淵湖大型遠征共用上次設定。選「立即」會在升級或開箱時選卡。選「累積」可按「升級」或 B 鍵，先開寶箱再選升級卡。組隊由隊長設定並開啟選卡，隊員各自挑選，戰鬥持續進行。",
        "Normal expeditions and the Abyss Lake raid remember the same setting. Immediate opens cards on level-up or chest pickup. With banked upgrades, press Upgrade or B to choose chests first, then levels. In a party the leader sets the mode and opens banked picks. Everyone chooses separately while combat continues.",
        "Expedições normais e o Lago do Abismo lembram a mesma opção. No modo imediato, escolha ao subir de nível ou abrir baús. No acumulado, use Melhorar ou B para escolher baús antes dos níveis. Em grupo, o líder define o modo e abre as escolhas acumuladas. Cada um escolhe sem pausar a luta.",
        "Las expediciones normales y el Lago del Abismo comparten la opción. En inmediato se elige al subir de nivel o abrir cofres. En acumulado, pulsa Mejorar o B para elegir primero cofres y luego niveles. En grupo, el líder configura el modo y abre las elecciones acumuladas. Cada uno elige sin pausar la lucha.",
        "通常遠征とアビスレイクの大型遠征は設定を共有します。即時ならレベルアップや宝箱のたびに選びます。まとめて選ぶ場合は強化ボタンかBキーで宝箱、レベルの順に選びます。パーティではリーダーが設定と開始を行い、戦闘中に各自で選びます。")) + "</div>" +
    box(t("位移技能的自動施放","Movement skill auto-cast","Uso automático de habilidades de movimento","Lanzamiento automático de desplazamientos","移動スキルの自動発動"),
      p(t("電腦點技能圖示可切換單招，按 F 一次切換所有已學的位移技能。手機長按圖示。","Click a skill icon to toggle one skill, or press F to toggle all equipped movement skills. On mobile, hold the icon.",
        "Clique no ícone para alternar uma habilidade ou pressione F para todas as de movimento equipadas. No celular, segure o ícone.","Pulsa un icono para cambiar una habilidad o F para todas las de movimiento equipadas. En móvil mantén pulsado el icono.","アイコンをクリックして個別に切り替え、Fキーで装備中の移動スキルをまとめて切り替えます。スマホはアイコンを長押しします。")) +
      `<div class="wk-links">${[...MOVEMENT_SKILLS].map(id=>skillRef(id).link).join("")}</div>`) +
    article(t("戰鬥工具列","Battle toolbar", "Barra de batalha","Barra de combate","戦闘ツールバー"),
      t("單人遠征可隨時切換速度。組隊、世界王、副本王和公會戰的速度已固定。開啟「略過掉落展示」會以短提示取代掉落展示，獎勵照常入袋。",
        "Change speed during solo expeditions. Parties, world hunts and sieges use fixed speeds. Skip drop display replaces the presentation with a short notice and keeps your rewards.",
          "Mude a velocidade nas expedições solo. Grupos, caçadas mundiais e cercos têm velocidade fixa. Ocultar o saque troca a animação por um aviso breve e mantém as recompensas.","Cambia la velocidad en expediciones en solitario. Grupos, cacerías mundiales y asedios usan velocidad fija. Omitir la presentación de botín la sustituye por un aviso breve y conserva tus recompensas.","ソロ遠征では速度を変えられます。パーティ、世界ボス、攻城戦は固定です。ドロップ演出のスキップを選ぶと短い通知になり、報酬はそのまま受け取れます。"),
      t("自動技能、寶箱和神祇可分別開關。使用自動賣出前，先選好要賣的最高品質。想保留低階裝備時，再按一次關閉。",
        "Toggle automatic skills, chests and deity separately. Set the highest quality to sell automatically. Tap again to keep low-quality equipment.",
          "Ative habilidades, baús e divindades automáticas separadamente. Escolha a qualidade máxima para a venda automática. Toque de novo para manter os equipamentos inferiores.","Activa por separado habilidades, cofres y deidad automáticos. Elige hasta qué calidad vender automáticamente. Pulsa otra vez para conservar el equipo de baja calidad.","自動スキル、宝箱、神はそれぞれ切り替えられます。自動売却する最高品質も選べます。もう一度押すと低品質の装備を残します。")) +
    p(t("手機上可以從底部道具欄、技能欄或按鈕開始拖曳來移動角色。","On mobile, start dragging on the bottom item bar, skill bar or buttons to move.",
      "No celular, arraste a partir da barra inferior de itens, habilidades ou botões para se mover.","En el móvil, puedes empezar a arrastrar sobre la barra de objetos, la de habilidades o los botones para moverte.","スマホでは、下のアイテム欄、スキル欄、ボタンの上からでもドラッグして移動できます。")) +
    links("stages","quality","gear"));

  appendGuide("gear",()=>
    article(t("連續精煉","Auto-refine", "Refino automático","Refine automático","自動精錬"),
      t("在鐵匠處選定目標等級，預設停在安全上限 +4。若選 +5 以上，確認前請先檢查裝備上的卡片與寶石。精煉失敗時會連同裝備一起損毀。",
        "Choose a target at the smith. The default stops at the safe limit of +4. Before confirming +5 or higher, check the socketed cards and jewels. A failed refine destroys them along with the gear.",
          "Escolha um alvo no ferreiro. O padrão é o limite seguro de +4. Antes de confirmar +5 ou mais, confira as cartas e gemas encaixadas. A falha destrói tudo junto com o equipamento.","Elige un objetivo en el herrero. Por defecto se detiene en el límite seguro de +4. Antes de confirmar +5 o más, revisa las cartas y gemas engastadas. Si falla, se destruyen junto con el equipo.","鍛冶屋で目標を選びます。初期設定は安全な+4で止まります。+5以上にする前に、装着中のカードと宝石を確認してください。失敗すると装備と一緒に失われます。")) +
    article(t("背包與外觀","Inventory and appearance", "Mochila e aparência","Inventario y apariencia","所持品と見た目"),
      t("使用「僅限新物品」時，選取裝備後仍能直接穿戴。舞孃可裝備鞭子並解鎖外觀。若想隱藏盾牌，在「外觀」選擇盾牌，再點預覽右上角的眼睛。",
        "With New items only enabled, you can still equip the selected item after inspecting it. Dancers can equip whips and unlock their looks. To hide a shield, select it in Appearance and tap the eye at the top right of the preview.",
          "Com “Apenas itens novos” ativo, você ainda pode equipar o item após inspecioná-lo. Odaliscas podem usar chicotes e desbloquear seus visuais. Para ocultar um escudo, selecione-o em Aparência e toque no olho no canto superior direito da prévia.","Con Solo objetos nuevos activado, aún puedes equipar el objeto elegido tras verlo. Las bailarinas pueden equipar látigos y desbloquear su aspecto. Para ocultar un escudo, elígelo en Apariencia y pulsa el ojo arriba a la derecha de la vista previa.","「新しいアイテムのみ」を使っていても、確認したアイテムは装備できます。ダンサーは鞭を装備して見た目を解放できます。盾を隠すには見た目で盾を選び、プレビュー右上の目のアイコンを押してください。")));

  const combatTips = {
    whisper_boss:t("離開頭目身邊的警示圈。鬼火接連落下時，持續往空地移動。","Leave the circle around the boss. Keep moving into open space as the wisps land.",
      "Saia do círculo ao redor do chefe. Continue andando para uma área livre quando os fogos-fátuos caírem.","Sal del círculo alrededor del jefe. Sigue moviéndote a zonas libres mientras caen los fuegos.","ボスの周りの円から出てください。鬼火が落ちる間は、空いている場所へ動き続けましょう。"),
    mighty_raydric:t("看到衝鋒路線就往側邊走，等扇形斬擊結束再靠近。","Step out of the charge lane and wait for the sweeping slash to end before closing in.", "Saia da trajetória da investida. Espere o corte terminar antes de se aproximar.","Sal de la línea de carga y espera a que termine el tajo amplio antes de acercarte.","突進の通り道から出て、なぎ払いが終わってから近づきましょう。"),
    dark_illusion:t("幻影槍陣出現時，橫移到兩條警示線之間。開啟頭目強化後，遇到十字槍陣就斜走到空格。隕石術會連落 7 顆隕石，注意腳下，走出警示圈。",
      "Sidestep between the lance lines. With stronger bosses enabled, move diagonally into a gap when the lines cross. Watch your feet and leave the circles as seven meteors fall.",
        "Desvie entre as lanças. Com chefes fortalecidos, mova-se na diagonal quando as linhas se cruzarem. Fique de olho no chão e saia dos círculos durante a queda dos 7 meteoros.","Esquiva de lado entre las líneas de lanzas. Con jefes reforzados, muévete en diagonal al hueco cuando se crucen. Mira tus pies y sal de los círculos cuando caen siete meteoros.","槍の列の間を横に避けてください。強化ボスでは列が交差するときに斜めに隙間へ入ります。隕石が7つ落ちるときは足元を見て円から出ましょう。"),
  };
  add("monsters",t("魔物圖鑑","Bestiary", "Bestiário","Bestiario","モンスター図鑑"),t("屬性、弱點與出沒地點","Elements, weaknesses and locations", "Elementos, fraquezas e locais","Elementos, debilidades y lugares","属性、弱点、出現場所"),"poring","labyrinth",indexing=>
    p(t("點擊地圖看進場條件，點擊掉落物看裝備屬性或卡片效果。節慶頭目的卡片從對應扭蛋或禮物取得。","Select a map for its requirements or an item for its bonuses. Festival boss cards come from capsules or gifts.",
      "Selecione um mapa para ver os requisitos ou um item para ver os bônus. Cartas dos chefes de festival vêm de cápsulas ou presentes.","Elige un mapa para ver sus requisitos o un objeto para ver sus bonos. Las cartas de jefes de festival salen de cápsulas o regalos.","マップを選ぶと条件、アイテムを選ぶと効果を確認できます。祭りのボスカードはカプセルかプレゼントから出ます。")) +
    `<div class="wk-monsters">${[...locations].map(([id,maps])=>{
      const m = mob(id);
      const sources = maps.map(s=>{
        if (!s.id) return wikiLink("special",s.name);
        const {level,hp} = data.encounter(s,id);
        return `<div class="wk-location">${wikiLink("stages",s.name,s.id)}
          ${level ? `<small>Lv ${level}</small>` : ""}${hp}</div>`;
      });
      const gear = BOSSES[id]?.gear.map(g=>g.id) ?? m.gear;
      const drops = gear.map(g=>wikiLink("equip",item(g),String(g)));
      const cardId = BOSSES[id]?.card ?? m.card;
      if (cardId) drops.push(wikiLink("cards",card(cardId),String(cardId)));
      if (m.ball != null) drops.push(wikiLink("festival",data.ball(m.ball).name));
      if (m.pet) drops.push(wikiLink("pets",m.pet,id));
      return `<div class="wk-creature" data-kind="${m.boss || "normal"}" data-wk-entry="${m.name}" data-wk-key="${id}">
        <div class="wk-creature-head"><span>${indexing ? "" : face(id)}</span><div><b>${m.name}</b>
        <small>${[m.boss==="mvp"?"MVP":m.boss?t("小頭目","Mini", "Mini","Mini","中ボス"):null,...m.traits].filter(Boolean).join(" · ")}</small>
        ${m.weak ? `<small>${t("弱點","Weak to", "Fraqueza","Débil a","弱点")} · ${m.weak}</small>` : ""}</div></div>
        ${combatTips[id] ? p(combatTips[id]) : ""}
        <div class="wk-links">${sources.join("")}</div>${drops.length?`<div class="wk-links wk-drops">${drops.join("")}</div>`:""}</div>`;
    }).join("")}</div>` + links("special","cards","equip"));
  filterable("monsters",[[all],[t("普怪","Regular", "Comum","Común","通常"),row=>row.kind==="normal"],[t("小頭目","Mini", "Mini","Mini","中ボス"),row=>row.kind==="mini"],["MVP",row=>row.kind==="mvp"]]);

  appendGuide("pets",()=>`<div data-wk-key="alice-guide">` + box(t("愛麗絲女僕與愛麗莎","Alice and Aliza", "Alice e Aliza","Alice y Aliza","アリスとエリザ"),
    p(wikiLink("stages",stage(KNIGHTS_ID).name,KNIGHTS_ID) + " · " + aliceNote) +
    p(t("只要有人還沒有愛麗絲，擊敗她時全隊就有一次掉蛋機會。卡片另外判定。撿起蛋後，所有尚未擁有她的隊員都會在結算時孵化。",
      "If anyone still needs Alice, the party gets one egg roll on defeat, separate from the card roll. Pick up the egg and everyone missing Alice hatches her at the results screen.",
        "Se alguém ainda não tiver Alice, o grupo terá uma chance de obter o ovo ao derrotá-la, independente da carta. Recolha o ovo e todos que ainda não tiverem Alice receberão a mascote no fim da partida.","Si a alguien le falta Alice, el grupo tiene una tirada de huevo al derrotarla, aparte de la de carta. Recoge el huevo y nacerá para todos los que no la tengan en la pantalla de resultados.","アリスを持っていない人がいれば、倒したときにカードとは別に卵の判定が1回あります。卵を拾うと、持っていない全員が結果画面でアリスを孵化させます。")) +
    p(t("親密度達 910（忠誠）後，到噴泉廣場或南門找寵物管理員進化。愛麗絲和她的親密度都會保留，愛麗莎的初始親密度為 250。",
      "At 910 intimacy (Loyal), visit the Pet Keeper in the plaza or South Gate. You keep Alice and her intimacy. Aliza starts at 250.",
        "Com 910 de intimidade (Leal), procure a Cuidadora de Mascotes na praça ou no Portão Sul. Você mantém Alice com a mesma intimidade. Aliza começa com 250.","Con 910 de intimidad (Leal), visita a la Cuidadora de pets en la plaza o la Puerta Sur. Conservas a Alice y su intimidad. Aliza empieza en 250.","親密度910（きわめて親しい）になったら、広場か南門のペット飼育係を訪ねてください。アリスと親密度は残り、エリザは250から始まります。")) +
    p(t("愛麗莎忠誠時，護甲 +2、受到傷害 −2%、技能與肉類治療量 +6%。組隊治療看施法者的加成，自己與隊友都受益。自然回血與吸血不受影響。",
      "Loyal Aliza grants +2 armor, −2% damage taken and +6% healing from skills and meat. The caster’s bonus applies to self and allies. Regeneration and life steal are unchanged.",
        "Quando leal, Aliza dá +2 de armadura, −2% de dano recebido e +6% de cura por habilidades e carne. O bônus de quem lança a cura vale para si e para os aliados. Regeneração e roubo de vida não mudam.","Aliza leal da +2 de armadura, −2% de daño recibido y +6% de curación de habilidades y carne. El bono del lanzador vale para él y sus aliados. La regeneración y el robo de vida no cambian.","親密なエリザは装甲+2、被ダメージ−2%、スキルと肉の回復+6%を与えます。使用者の効果は自分と仲間に適用されます。自然回復と吸血は変わりません。")) +
    `<div class="wk-links">${wikiLink("pets",mob(alice.id).name,alice.id)}${wikiLink("pets",t("愛麗莎","Aliza", "Aliza","Aliza","エリザ"),"aliza")}</div>`) + "</div>");

  add("festival",t("季節活動","Festivals", "Festivais","Festivales","祭り"),t("燈籠節、薑餅城雪夜祭與天津跨年祭","Lantern, Snow & New Year Festivals", "Festivais das Lanternas, da Neve e de Ano-Novo","Festivales de los Faroles, la Nieve y Año Nuevo","ランタン祭り、雪祭り、年越し祭り"),data.festivalHost,"xmas",()=>
    p(t("燈籠節與雪夜祭找節慶主持人，跨年祭找她右側的神社巫女，噴泉廣場和南門都有。燈籠節與雪夜祭有稀有頭目：組隊從隊伍選關出發必定出現，不耗香或許願襪。單人可用同一種碎片製作保證出現的道具，出發前記得啟用。",
      "At the plaza and South Gate, the Festival Host runs the Lantern and Snow Festivals, and the Shrine Maiden to her right runs New Year. The Lantern and Snow Festivals have a rare boss: choose the map in a party to guarantee it without spending incense or stockings. Solo players can craft and activate an item using one type of fragment.",
        "Na praça e no Portão Sul, a Anfitriã do Festival cuida dos Festivais das Lanternas e da Neve; a Donzela do Santuário, à direita dela, do Ano-Novo. Os Festivais das Lanternas e da Neve têm um chefe raro: selecione o mapa em grupo para garanti-lo sem gastar incenso ou meias. A sós, crie e ative um item usando um tipo de fragmento.","En la plaza y la Puerta Sur, la Anfitriona del Festival lleva los Festivales de los Faroles y la Nieve; la doncella del santuario, a su derecha, el de Año Nuevo. Los Festivales de los Faroles y la Nieve tienen un jefe raro: en grupo, elegir el mapa lo garantiza sin gastar incienso ni calcetines. En solitario puedes fabricar y activar un objeto con un tipo de fragmento.","広場と南門では、灯籠祭りの案内人がランタン祭りと雪祭りを、その右の巫女が年越し祭りを担当します。ランタン祭りと雪祭りにはレアボスがいます。パーティでマップを選ぶと、お香や靴下を使わずに必ず出ます。ソロでは1種類の欠片でアイテムを作って使えます。")) +
    stages.filter(s=>s.season).map(s=>{
      const snow = s.id==="xmas", festival = festivalOfStage(s.id);
      const balls = s.balls.map(data.ball);
      const rareBoss = s.rare && mob(s.rare.id).name, looks = balls.reduce((n,b)=>n+b.looks,0);
      return box(s.name, p(festival ? t(...festival.wiki.festival) : snow ?
        t("找節慶主持人開禮物或掛上許願襪。遇到卡崙先處理會自爆的幼犬。冰面會延長滑行距離，提早轉向。","Open gifts and hang a wish stocking with the Festival Host. Kill Garm’s exploding pups first. Turn early on ice.",
          "Abra presentes e pendure uma meia dos desejos com a Anfitriã do Festival. Derrote primeiro os filhotes explosivos de Garm. Antecipe as curvas no gelo.","Abre regalos y cuelga un calcetín de los deseos con la Anfitriona del Festival. Mata antes a las crías explosivas de Garm. En el hielo, gira con antelación.","灯籠祭りの案内人のところでプレゼントを開けたり、願いの靴下を吊るしたりできます。ガルムの爆発する子を先に倒してください。氷の上では早めに曲がりましょう。") :
        t("找節慶主持人開扭蛋或點香。擊敗蛇王還能解鎖 Shadow 染色。","Open capsules or light incense with the Festival Host. Defeat Evil Snake Lord for the Shadow dye.",
          "Abra cápsulas ou acenda incenso com a Anfitriã do Festival. Derrote o Rei Serpente para obter a tintura das sombras.","Abre cápsulas o enciende incienso con la Anfitriona del Festival. Derrota a Evil Snake Lord para conseguir el tinte Sombra.","灯籠祭りの案内人のところでカプセルを開けたり、お香を焚いたりできます。イビルスネークロードを倒すと「影」の染色が手に入ります。")) +
        p(rareBoss ? t(`單人擊敗${mob(s.mvp.id).name}後，${rareBoss}的基礎出現率為 ${percent(s.rare.chance)}。共有 ${looks} 件收藏造型。重複造型換成對應碎片。`,
          `After defeating ${mob(s.mvp.id).name} solo, the base chance to face ${rareBoss} is ${percent(s.rare.chance)}. Collect ${looks} cosmetics. Duplicates become fragments.`,
            `Após derrotar ${mob(s.mvp.id).name} a sós, a chance básica de enfrentar ${rareBoss} é de ${percent(s.rare.chance)}. Colecione ${looks} visuais. Os repetidos viram fragmentos.`,`Tras derrotar a ${mob(s.mvp.id).name} en solitario, la probabilidad base de enfrentarte a ${rareBoss} es del ${percent(s.rare.chance)}. Colecciona ${looks} cosméticos. Los repetidos se convierten en fragmentos.`,`ソロで${mob(s.mvp.id).name}を倒した後、${percent(s.rare.chance)}の基本確率で${rareBoss}が現れます。見た目は全${looks}種で、重複は欠片になります。`) :
          t(`共有 ${looks} 件收藏造型。重複造型換成對應碎片。`,`Collect ${looks} cosmetics. Duplicates become fragments.`,`Colecione ${looks} visuais. Os repetidos viram fragmentos.`,
            `Colecciona ${looks} cosméticos. Los repetidos se convierten en fragmentos.`,`見た目は全${looks}種で、重複は欠片になります。`)) +
        balls.map(b=>`<div class="wk-reward" data-wk-entry><b>${image(b.icon)}${b.name}</b>
          <small>${b.cards.length ? t("開出卡片","Card chance", "Chance de carta","Probabilidad de carta","カード率")+" "+percent(b.rate)+" · " : ""}${b.cost ? `${b.cost} ${t("碎片可製作 1 個","fragments per craft", "fragmentos por criação","fragmentos por fabricación","個の欠片で1回製作")}` : `${b.looks} ${t("件造型","cosmetics","visuais","cosméticos","種の見た目")}`}</small>
          <div class="wk-links">${b.cards.map(id=>wikiLink("cards",card(id),String(id))).join("")}</div></div>`).join("") +
        wikiLink("stages",s.name,s.id));
    }).join(""));

  add("special",t("特殊副本、世界王與副本王","Dungeons & event bosses", "Masmorras e chefes de eventos","Mazmorras y jefes de evento","ダンジョンとイベントボス"),t("蟻后、皮里恩與 Ms008","Maya, Phreeoni & Ms008", "Maya, Phreeoni e Ms008","Maya, Phreeoni y Ms008","マヤー、フリオニ、Ms008"),"maya","ant_hell",()=>
    (BOSS_MODES.world.boss==="maya" ? p(t("世界王蟻后即將關閉。副本王皮里恩有獨立場次，請在「特殊副本」確認開放時間。",
      "World boss Maya is closing soon. Check Special Dungeons for Phreeoni’s separate dungeon boss schedule.",
      "O evento da chefe mundial Maya termina em breve. Confira os horários separados de Phreeoni nas Masmorras especiais.",
      "El evento de la jefa mundial Maya termina pronto. Consulta el horario independiente de Phreeoni en Mazmorras especiales.",
      "ワールドボスのマヤーはまもなく終了します。フリオニの開催時間は特殊ダンジョンで別途確認できます。")) : "") +
    article(t("世界王與副本王","World boss & dungeon boss", "Chefes mundial e de masmorra","Jefe mundial y jefe de mazmorra","ワールドボスとダンジョンボス"),
      t(`到南門城牆旁的「特殊副本」查場次。世界王是蟻后，在螞蟻地獄，大家進入同一張地圖打同一隻，每張最多 ${ARENA_CAP} 人，可單人或整隊進場，隊友一定在同一張地圖，補血與增益會互相生效，也能用隊伍聊天，討伐點各自計算；先倒下的人可從組隊視窗回到隊友身邊。選卡片時戰鬥不會暫停。副本王是皮里恩，在蘇克拉特沙漠，單人或組隊，在自己的地圖各打各的。兩者的時段、全服血量、排名和獎勵各自獨立。進場就會遇到頭目，固定標準難度、${WORLD_BOSS_PACE} 倍速，個人倒數 ${WORLD_BOSS_RUN_SECS/60} 分鐘（遊戲時間）。全服活動另有倒數。`,
      `Check both events at Special Dungeons by the South Gate wall. The world boss is Maya in Ant Hell. Everyone is on one map against the same queen, up to ${ARENA_CAP} players each. Join alone or as a party, which always lands on the same map with separate points. The fight goes on while you pick cards. The dungeon boss is Phreeoni in Sograt Desert, and each player or party fights on a map of their own. The two have separate schedules, shared HP, rankings and rewards. The boss is there from the start. Normal difficulty, ${WORLD_BOSS_PACE}× speed, ${WORLD_BOSS_RUN_SECS/60} in-game minutes. The shared event has a separate timer.`,
        `Veja os eventos em Masmorra especial, junto ao muro do Portão Sul. O chefe mundial é Maya, no Formigueiro Infernal: até ${ARENA_CAP} jogadores enfrentam a mesma rainha por mapa. Entre a sós ou em grupo. O grupo fica no mesmo mapa, com pontos individuais. A luta continua durante a escolha das cartas. O chefe de masmorra é Phreeoni, no Deserto de Sograt: cada jogador ou grupo tem seu próprio mapa. Os horários, o HP compartilhado, a classificação e os prêmios são separados. O chefe aparece desde o início. Dificuldade normal, velocidade ${WORLD_BOSS_PACE}× e duração de ${WORLD_BOSS_RUN_SECS/60} minutos de jogo. O evento compartilhado tem um cronômetro próprio.`,`Consulta ambos eventos en Mazmorras especiales, junto al muro de la Puerta Sur. El jefe mundial reúne a todos en un mapa contra la misma reina, hasta ${ARENA_CAP} jugadores por mapa. Entra solo o en grupo, que siempre cae en el mismo mapa con puntos separados. El combate sigue mientras eliges cartas. En el jefe de mazmorra, cada jugador o grupo lucha en su propio mapa. Ambos tienen horarios, HP compartido, clasificación y recompensas distintos. Por ahora los dos son Maya y está desde el principio. Dificultad Normal, velocidad ${WORLD_BOSS_PACE}×, ${WORLD_BOSS_RUN_SECS/60} minutos de juego. El evento compartido tiene su propio reloj.`,`どちらも南門の壁際の「特殊ダンジョン」で日程を確認できます。世界ボスは全員が同じマップで同じ女王と戦い、1マップ最大${ARENA_CAP}人です。ソロでもパーティでも参加でき、パーティは必ず同じマップに入り、ポイントは個別です。カード選択中も戦闘は続きます。ダンジョンボスは各プレイヤーかパーティが専用マップで戦います。日程、共有HP、順位、報酬はそれぞれ別です。現在はどちらもマヤで、最初から出現します。難易度はノーマル、${WORLD_BOSS_PACE}倍速、ゲーム内${WORLD_BOSS_RUN_SECS/60}分です。共有イベントの時計は別です。`),
      t(`兩種活動都是全服一起扣血，每人各自計點。打掉相當於一條個人血量計 ${WORLD_BOSS_POINTS_PER_BAR} 點（皮里恩的血條有 ${BOSSES.phreeoni.bar} 倍厚，打空一條計 ${WORLD_BOSS_POINTS_PER_BAR*BOSSES.phreeoni.bar} 點），鑽地另加 ${WORLD_BOSS_BURROW_BONUS} 點，有 ${percent(WORLD_BOSS_BURROW_LOOT_CHANCE)} 機會掉裝。蟻后在全服剩 ${percent(MAYA_PHASES.eggs)} 開始產卵，在 ${MAYA_EGGS.hatchSecs} 秒內清掉蟻卵。剩 ${percent(MAYA_PHASES.enraged)} 時進入狂暴。`,
      `Individual contributions reduce a shared bar. Each full personal bar earns ${WORLD_BOSS_POINTS_PER_BAR} points (Phreeoni’s bar is ${BOSSES.phreeoni.bar}× as thick and earns ${WORLD_BOSS_POINTS_PER_BAR*BOSSES.phreeoni.bar}), plus ${WORLD_BOSS_BURROW_BONUS} per burrow with a ${percent(WORLD_BOSS_BURROW_LOOT_CHANCE)} gear chance. Destroy Maya’s eggs within ${MAYA_EGGS.hatchSecs}s from ${percent(MAYA_PHASES.eggs)}. Maya enrages at ${percent(MAYA_PHASES.enraged)}.`,
        `Cada contribuição reduz a barra coletiva. Esgotar uma barra pessoal rende ${WORLD_BOSS_POINTS_PER_BAR} pontos (a de Phreeoni é ${BOSSES.phreeoni.bar}× maior e rende ${WORLD_BOSS_POINTS_PER_BAR*BOSSES.phreeoni.bar}). Cada vez que o chefe se esconde rende mais ${WORLD_BOSS_BURROW_BONUS} pontos e ${percent(WORLD_BOSS_BURROW_LOOT_CHANCE)} de chance de equipamento. A partir de ${percent(MAYA_PHASES.eggs)} de HP, destrua os ovos em ${MAYA_EGGS.hatchSecs} s. Maya entra em fúria com ${percent(MAYA_PHASES.enraged)}.`,`Las aportaciones reducen una barra compartida. Cada barra personal completa da ${WORLD_BOSS_POINTS_PER_BAR} puntos (la de Phreeoni es ${BOSSES.phreeoni.bar}× mayor y da ${WORLD_BOSS_POINTS_PER_BAR*BOSSES.phreeoni.bar}), más ${WORLD_BOSS_BURROW_BONUS} por madriguera, con un ${percent(WORLD_BOSS_BURROW_LOOT_CHANCE)} de probabilidad de equipo. Destruye los huevos en ${MAYA_EGGS.hatchSecs} s desde el ${percent(MAYA_PHASES.eggs)}. Maya se enfurece al ${percent(MAYA_PHASES.enraged)}.`,`全員のダメージで共有のHPを減らします。個人のHPバー1本分ごとに${WORLD_BOSS_POINTS_PER_BAR}ポイント（フリオニのHPバーは${BOSSES.phreeoni.bar}倍の厚さで${WORLD_BOSS_POINTS_PER_BAR*BOSSES.phreeoni.bar}ポイント）、巣穴1つごとに${WORLD_BOSS_BURROW_BONUS}ポイントで、${percent(WORLD_BOSS_BURROW_LOOT_CHANCE)}の確率で装備が出ます。HP${percent(MAYA_PHASES.eggs)}からは${MAYA_EGGS.hatchSecs}秒以内に卵を壊してください。マヤは${percent(MAYA_PHASES.enraged)}で激怒します。`)) +
    box(t("勝利獎勵","Victory rewards", "Prêmios de vitória","Recompensas de victoria","勝利報酬"),
      p(t(`擊敗時仍在討伐者獲得該頭目的寵物蛋，已持有則改得 T4 裝備。當次活動累積討伐點前 ${WORLD_BOSS_RANK_LIMIT} 名且仍在場者，額外取得一件 T4 聖物。參與、貢獻與最後一擊可同時領取。`,
        `Players still in the hunt on victory earn that boss’s egg, or T4 gear if already owned. Active players in the top ${WORLD_BOSS_RANK_LIMIT} by event points receive another T4 Relic. These stack with the last hit.`,
          `Quem ainda estiver lutando na vitória ganha o ovo desse chefe ou equipamento T4 se já tiver a mascote. Jogadores ativos entre os ${WORLD_BOSS_RANK_LIMIT} primeiros em pontos do evento recebem mais uma relíquia T4. Os prêmios se acumulam com o do último golpe.`,`Quien siga en la cacería al ganar recibe un huevo de Maya, o equipo T4 si ya la tiene. Los ${WORLD_BOSS_RANK_LIMIT} primeros por puntos que participaran reciben otra Reliquia T4. Se suman al golpe final.`,`勝利時に討伐中だった人は、マヤの卵か、すでに持っていればT4装備をもらえます。イベントポイント上位${WORLD_BOSS_RANK_LIMIT}人の参加者は、さらにT4レリックをもらえます。最後の一撃の報酬とも重複します。`)) +
      p(t(`皮里恩在全服剩 ${percent(WORLD_BOSS_PHASES.eggs)} 開始會用「大口吞食」：張口 ${PHREEONI.swallow.secs} 秒把人吸過去，再咬下地上的紅色範圍，傷害高達 ${PHREEONI.swallow.damage} 倍。從正面打嘴巴傷害 +${percent(PHREEONI.swallow.mouth-1)}，打空他的血條會讓他中斷並鑽進沙裡。石化的圓圈 ${PHREEONI.stone.warning} 秒後生效，走出去就沒事。剩 ${percent(WORLD_BOSS_PHASES.enraged)} 時進入暴食，甩著舌頭追人時要退開，轉完會頭暈 ${PHREEONI.whirl.dizzy} 秒。`,
        `From ${percent(WORLD_BOSS_PHASES.eggs)} shared HP, Phreeoni uses Big Swallow: he sucks players in for ${PHREEONI.swallow.secs}s, then bites the red area for ${PHREEONI.swallow.damage}× damage. Hitting his mouth from the front deals +${percent(PHREEONI.swallow.mouth-1)} damage, and emptying his bar interrupts him and sends him under the sand. Leave the Petrify circle before its ${PHREEONI.stone.warning}s run out. From ${percent(WORLD_BOSS_PHASES.enraged)} he is ravenous: back away from his whirling tongue, which leaves him dizzy for ${PHREEONI.whirl.dizzy}s.`,
          `A partir de ${percent(WORLD_BOSS_PHASES.eggs)} do HP compartilhado, Phreeoni usa Grande Bocada: suga os jogadores por ${PHREEONI.swallow.secs} s e morde a área vermelha com ${PHREEONI.swallow.damage}× de dano. Acertar a boca de frente causa +${percent(PHREEONI.swallow.mouth-1)} de dano, e esvaziar a barra dele o interrompe e o faz se enterrar na areia. Saia do círculo de Petrificar antes dos ${PHREEONI.stone.warning} s. Com ${percent(WORLD_BOSS_PHASES.enraged)} ele fica voraz: afaste-se da língua giratória, que o deixa tonto por ${PHREEONI.whirl.dizzy} s.`,`Desde el ${percent(WORLD_BOSS_PHASES.eggs)} del HP compartido, Phreeoni usa Gran bocado: absorbe a los jugadores durante ${PHREEONI.swallow.secs} s y muerde la zona roja con ${PHREEONI.swallow.damage} veces su daño. Golpear su boca de frente da +${percent(PHREEONI.swallow.mouth-1)} de daño, y vaciar su barra lo interrumpe y lo hace enterrarse en la arena. El círculo de petrificación se activa a los ${PHREEONI.stone.warning} s: sal de él y no pasa nada. Al ${percent(WORLD_BOSS_PHASES.enraged)} entra en Gula: aléjate cuando persiga girando la lengua. Al terminar queda mareado ${PHREEONI.whirl.dizzy} s.`,`全体HPが残り${percent(WORLD_BOSS_PHASES.eggs)}になると、フリオニは「大飲み込み」を使います。${PHREEONI.swallow.secs}秒間口を開けて人を吸い寄せ、赤い範囲に噛みついて${PHREEONI.swallow.damage}倍のダメージを与えます。正面から口を攻撃するとダメージが+${percent(PHREEONI.swallow.mouth-1)}になります。HPゲージを空にすると中断して砂に潜ります。石化の円は${PHREEONI.stone.warning}秒後に発動するので、外に出れば安全です。残り${percent(WORLD_BOSS_PHASES.enraged)}で暴食状態になります。舌を振り回して追ってくるときは離れましょう。終わると${PHREEONI.whirl.dizzy}秒間目を回します。`)) +
      ["world","dungeon"].map(mode => p(data.lastHit(mode)) + '<div class="wk-links">' + wikiLink("cards",card(bossOf(mode).card),String(bossOf(mode).card)) +
      bossOf(mode).gear.map(({id})=>wikiLink("equip",item(id),String(id))).join("") + "</div>").join("")) +
    `<div data-wk-key="abyss-raid">` + box(t("大型遠征・深淵湖地下洞穴","Abyss Lake raid","Grande expedição ao Lago do Abismo","Gran expedición al Lago del Abismo","大型遠征・アビスレイク地下洞窟"),
      p(t("從「特殊副本」出發，1～5 人，免 GS。組隊由隊長選難度與選卡方式。難度不隨人數調整。中途陣亡仍保留已取得的獎勵，直接關閉網頁則會失去本次收穫。",
        "Enter via Special Dungeons with 1–5 players and no GS requirement. The leader sets difficulty and upgrades. Difficulty stays fixed regardless of party size. Defeat keeps earned loot, but closing the tab loses this run’s rewards.",
        "Entre por Masmorras especiais com 1 a 5 jogadores, sem GS mínimo. O líder escolhe dificuldade e melhorias. A dificuldade não varia com o grupo. A derrota preserva o saque, mas fechar a aba perde as recompensas.",
        "Entra desde Mazmorras especiales con 1 a 5 jugadores, sin GS mínimo. El líder elige dificultad y mejoras. La dificultad no varía con el grupo. Conservas el botín al caer, pero lo pierdes si cierras la pestaña.",
        "特殊ダンジョンから1～5人で参加。GS制限はありません。リーダーが難易度と強化方法を選びます。人数で難易度は変わりません。倒れても獲得品は残りますが、タブを閉じると今回の報酬は失われます。")) +
      p(t("坦克姿態使仇恨值 ×5、受到傷害 −15%、造成傷害 −20%。紅框代表頭目正在追你，黃框代表仇恨已達當前目標的 80%。噩夢難度的頭目會瞬移到目標身旁，看到紅圈就往外跑。",
        "Tank stance gives ×5 threat, −15% damage taken and −20% damage dealt. Red marks the boss target and yellow means at least 80% of that threat. Nightmare bosses teleport to their target. Leave the red circle.",
        "Postura de tanque dá ameaça ×5, dano recebido −15% e causado −20%. Vermelho marca o alvo e amarelo indica 80% da ameaça dele. No Pesadelo, o chefe se teletransporta até o alvo. Saia do círculo vermelho.",
        "La postura de tanque da amenaza ×5, daño recibido −15% e infligido −20%. El rojo marca al objetivo y el amarillo indica el 80% de su amenaza. En Pesadilla el jefe se teletransporta junto a su objetivo. Sal del círculo rojo.",
        "タンク姿勢でヘイト5倍、被ダメージ−15%、与ダメージ−20%。赤枠はボスの標的、黄枠はその80%以上のヘイトです。ナイトメアではボスが標的のそばに瞬間移動するので赤い円から離れましょう。")) +
      newsTable([t("難度","Difficulty","Dificuldade","Dificultad","難易度"),t("頭目 HP","Boss HP","HP do chefe","HP del jefe","ボスHP"),
        t("頭目傷害","Boss damage","Dano do chefe","Daño del jefe","ボス攻撃力"),t("戰利品","Loot","Saque","Botín","ドロップ")],
        ABYSS_LEVELS.map(({boss,damage,loot},i)=>[
          [t("簡單","Easy","Fácil","Fácil","イージー"),t("標準","Standard","Padrão","Estándar","標準"),t("困難","Hard","Difícil","Difícil","ハード"),t("噩夢","Nightmare","Pesadelo","Pesadilla","ナイトメア")][i],
          ...[boss,damage*ABYSS_BOSS_HIT,loot].map(n=>figure("×"+n))])) +
      `<div class="wk-links">${wikiLink("stages",stage(ABYSS_ID).name,ABYSS_ID)}${wikiLink("run",pickTitle,"banked-upgrades")}</div>`) + "</div>" +
    `<div data-wk-key="goblin-camp">` + article(t("哥布靈營地防衛戰","Goblin Camp Defense","Defesa do Acampamento Goblin","Defensa del campamento goblin","ゴブリンキャンプ防衛戦"),
      t(`在噴泉廣場或南門的「特殊副本」單人出發。編入最多 ${SQUAD_LIMIT} 人，同時部署 ${DEPLOY_LIMIT} 人。近戰守道路，遠程上高台。守住兩路且營地耐久維持 ${LIVES} 可得三星。沒有經驗與掉寶，最佳紀錄和編隊只存於本機。`,
        `Play solo via Special Dungeons at the plaza or South Gate. Bring up to ${SQUAD_LIMIT}, deploy ${DEPLOY_LIMIT}. Place melee on roads and ranged units on high ground. Defend both paths with all ${LIVES} lives for three stars. No EXP or loot. Best score and squad stay on this device.`,
        `Jogue solo nas Masmorras especiais da praça ou do Portão Sul. Leve até ${SQUAD_LIMIT} e posicione ${DEPLOY_LIMIT}. Use corpo a corpo nas estradas e atiradores no alto. Defenda as duas rotas com ${LIVES} vidas para três estrelas. Sem EXP nem saque. Recorde e equipe ficam neste dispositivo.`,
        `Juega en solitario en Mazmorras especiales en la plaza o la Puerta Sur. Lleva hasta ${SQUAD_LIMIT} y despliega ${DEPLOY_LIMIT}. Usa cuerpo a cuerpo en caminos y tiradores en alto. Defiende ambas rutas con ${LIVES} vidas para tres estrellas. Sin EXP ni botín. Récord y equipo se guardan en este dispositivo.`,
        `広場か南門の特殊ダンジョンからソロで挑戦。最大${SQUAD_LIMIT}人を編成し${DEPLOY_LIMIT}人まで配置します。近接は道、遠距離は高台に置き、2つの道を守って耐久${LIVES}を保つと星3つ。経験値とドロップはなく、記録と編成は端末に残ります。`)) + "</div>" +
    article(data.arena.name,t(`到「特殊副本」選 Ms008。前 45 秒先打波利，菁英怪掉落的寶箱只要 ${data.arena.cost} Zeny。第 1 分鐘同時出現 ${data.arena.count} 位頭目。沒有時間限制、一般掉落或角色經驗。全部擊敗可領巴風特卡片［獎品］，每份存檔限一次。`,
      `Choose Ms008 at Special Dungeons. Fight Porings for 45 seconds and open elite chests for ${data.arena.cost} Zeny. All ${data.arena.count} bosses arrive at 1:00. No timer, regular loot or character EXP. Win a Baphomet Card [Prize] once per save.`,
        `Escolha Ms008 em Masmorra especial. Enfrente Porings por 45 segundos e abra baús de elite por ${data.arena.cost} Zeny. Os ${data.arena.count} chefes chegam juntos em 1:00. Sem limite de tempo, saque normal ou EXP de personagem. Ganhe uma Carta Bafomé [Prêmio] por arquivo de progresso.`,`Elige Ms008 en Mazmorras especiales. Lucha contra Porings 45 segundos y abre cofres de élite por ${data.arena.cost} Zeny. Los ${data.arena.count} jefes llegan en 1:00. Sin límite de tiempo, botín normal ni EXP. Gana la Carta Baphomet [Premio] una vez por partida.`,`特殊ダンジョンでMs008を選んでください。最初の45秒はポリンと戦い、エリート宝箱を${data.arena.cost} Zenyで開けられます。1:00にボス${data.arena.count}体が一斉に現れます。制限時間、通常ドロップ、キャラクター経験値はありません。バフォメットカード［賞品］はセーブごとに1回だけ獲得できます。`)) +
    wikiLink("cards",card(data.arena.prize),String(data.arena.prize)));

  add("tower",t("無盡之塔","Endless Tower", "Torre sem Fim","Torre Sin Fin","エンドレスタワー"),t("解鎖樓層、計分與逐層模式","Floors, score and progress", "Andares, pontuação e progresso","Pisos, puntuación y progreso","階層、スコア、進行"),"npc_tower","geffen",()=>
    box(t("進場與解鎖","Entry and unlocks", "Entrada e desbloqueios","Entrada y desbloqueo","入場と解放"),p(t("在普隆德拉城完成二轉後，找噴泉廣場的塔之守護者。跆拳可轉為拳聖或悟靈士，忍者與神槍手則在覺醒後進塔。依序擊敗下列遠征 MVP 即可開放對應樓層。進度與最佳成績隨角色儲存，訪客也能挑戰。",
      "Visit the Tower Keeper in the fountain plaza after advancing at Prontera Castle. Taekwons can become Star Gladiators or Soul Linkers. Ninjas and Gunslingers enter after awakening. Beat these expedition MVPs in order to unlock floors. Progress and personal best are saved per character, including guests.",
        "Fale com o guardião da torre na Praça da Fonte após avançar no Castelo de Prontera. Taekwons podem se tornar Mestres Taekwon ou Espiritualistas. Ninjas e Justiceiros entram após o despertar. Derrote os MVPs das expedições na ordem indicada para liberar andares. Progresso e recorde ficam salvos por personagem, inclusive para visitantes.","Visita al Guardián de la Torre en la Plaza de la Fuente tras ascender en el Castillo de Prontera. Los taekwon pueden ser Gladiador Estelar o Espiritista. Ninjas y pistoleros entran tras despertar. Vence en orden a estos MVP de expedición para abrir pisos. El progreso y el récord se guardan por personaje, también para invitados.","プロンテラ城で転職した後、噴水広場の塔の番人を訪ねてください。テコンキッドは拳聖かソウルリンカーになれます。忍者とガンスリンガーは覚醒後に入れます。次の遠征MVPを順に倒すと階層が開きます。進行と自己ベストは、ゲストでもキャラクターごとに保存されます。")) +
      data.tower.map(({id,first,last,points})=>`<div class="wk-spawn"><b>${first}–${last}F</b>${wikiLink("stages",mob(stage(id).mvp.id).name,id)}<small>${points} pt</small></div>`).join("")) +
    article(t("通關條件與塔點數","Clears and tower points", "Vitórias e pontos da torre","Victorias y puntos de torre","クリアと塔ポイント"),
      t("一般層限時一分鐘，達到最低分數並清掉頭目才能上樓。每十層限時兩分鐘，MVP 會召喚援軍。上表列出整段全通的塔點數，可向守護者購買技能與強化。",
        "Reach the required score and kill all bosses in one minute. Every tenth floor gives two minutes to defeat an MVP with reinforcements. The table totals points per block. Spend them on skills and upgrades.",
          "Alcance a pontuação exigida e derrote todos os chefes em 1 minuto. A cada 10 andares, você tem 2 minutos para derrotar um MVP com reforços. A tabela soma os pontos de cada bloco. Use-os em habilidades e melhorias.","Alcanza la puntuación y mata a todos los jefes en un minuto. Cada décimo piso da dos minutos para vencer a un MVP con refuerzos. La tabla suma los puntos por bloque. Gástalos en habilidades y mejoras.","1分以内に必要スコアへ到達し、すべてのボスを倒してください。10階ごとに2分間で援軍つきのMVPを倒します。表は区間ごとのポイントの合計です。スキルと強化に使えます。"),
      t("入場選神祇，每十層升一級。每層選一張強化卡，第五層與第十層過後可選史詩卡。已通過的樓層可按 V 切換 2× 或 4×。",
        "Pick a deity on entry. It ranks up every ten floors. Choose a card each floor, with epics after floors five and ten of a block. Press V for 2× or 4× on cleared floors.",
          "Escolha uma divindade na entrada. Ela sobe de nível a cada 10 andares. Escolha uma carta por andar, com épicas após o 5º e o 10º de cada bloco. Aperte V para jogar em 2× ou 4× nos andares concluídos.","Elige una deidad al entrar. Sube de rango cada diez pisos. Elige una carta por piso, con épicas tras los pisos cinco y diez de cada bloque. Pulsa V para 2× o 4× en pisos superados.","入場時に神を選びます。10階ごとにランクが上がります。各階でカードを1枚選び、区間の5階と10階の後はエピックが出ます。クリア済みの階ではVで2倍か4倍にできます。")) +
    article(t("計分與逐層","Score and floor modes", "Modos de pontuação e andar","Modos de puntuación y de pisos","スコアモードと階層モード"),
      t(`計分模式從一樓開始，存下進度後 ${STANDALONE_TOWER_RESUME_WINDOW/86400000} 天內可續玩一次。逐層模式會記住下一層與已選卡片，入場前可重選。從頭開始不會清除最佳樓層與塔點數。`,
        `Score mode starts on floor one. Resume once within ${STANDALONE_TOWER_RESUME_WINDOW/86400000} days of saving. Floor mode remembers your next floor and cards and allows reselecting them. Restarting preserves best floor and points.`,
          `O modo de pontuação começa no 1º andar. Continue uma vez em até ${STANDALONE_TOWER_RESUME_WINDOW/86400000} dias após salvar. O modo de andar lembra o próximo andar e as cartas e permite trocá-las. Reiniciar preserva o recorde e os pontos.`,`El modo de puntuación empieza en el piso uno. Puedes continuar una vez en los ${STANDALONE_TOWER_RESUME_WINDOW/86400000} días tras guardar. El modo de pisos recuerda tu próximo piso y tus cartas y permite reelegirlas. Reiniciar conserva el mejor piso y los puntos.`,`スコアモードは1階から始まり、保存後${STANDALONE_TOWER_RESUME_WINDOW/86400000}日以内に1回だけ再開できます。階層モードは次の階とカードを記憶し、選び直しもできます。最初からやり直しても最高階とポイントは残ります。`),
      t("通過 50 層解鎖 Blood Savage 染色，55、60 層分別解鎖頭盔與眼罩。","Clear floors 50, 55 and 60 for the Blood Savage dye, helm and eyepatch.",
        "Conclua os andares 50, 55 e 60 para obter a tintura, o elmo e o tapa-olho do Selvagem Sangrento.","Supera los pisos 50, 55 y 60 para conseguir el tinte, el yelmo y el parche Salvaje Sangriento.","50、55、60階をクリアすると「血の狂戦士」の染色、兜、眼帯が手に入ります。")) + links("deity","stages"));

  const routes = jobs.map(job=>{
    const character = {job:job.id,look:{gender:job.key==="dancer"?"f":"m"}};
    const next = glastAdvancement(character);
    const advanced = next ? advancedSkillsFor({...character,advancedJob:next.id}) : [];
    return {...job,next:next && t(next.zh,next.en,next.pt),advanced};
  });
  function jobPanes(pageId, body, lazy=false) {
    const page = pages.get(pageId), render = page.render;
    let active = jobs[0].key;
    if (lazy) page.prepare = key=>{
      const selected = key?.split(":")[0];
      if (routes.some(route=>route.key===selected)) active = selected;
    };
    page.render = indexing => render(indexing) +
      `<div class="wk-picker">${routes.map(job=>`<button class="wk-jobbtn${job.key===active?" sel":""}" type="button" aria-pressed="${job.key===active}" data-pane-tab="${job.key}" data-${pageId==="jobs"?"job":"sjob"}="${job.key}">${image(job.icon)}<small>${job.name}</small></button>`).join("")}</div>` +
      routes.map(job=>`<div class="wk-pane${job.key===active?" on":""}" data-pane="${job.key}">${lazy && (indexing || job.key!==active) ? "" : body(job)}</div>`).join("");
    page.bind = root=>{
      for (const button of root.querySelectorAll("[data-pane-tab]")) button.onclick=()=>{
        active = button.dataset.paneTab;
        root.querySelectorAll("[data-pane-tab]").forEach(b=>{
          b.classList.toggle("sel",b===button);
          b.setAttribute("aria-pressed",String(b===button));
        });
        root.querySelectorAll("[data-pane]").forEach(pane=>{
          pane.classList.toggle("on",pane.dataset.pane===active);
          if (lazy && pane.dataset.pane===active && !pane.hasChildNodes()) {
            pane.innerHTML = body(routes.find(job=>job.key===active));
          }
        });
      };
    };
  }
  const routeName = job => [job.base,job.name,job.next].filter(Boolean).join(" → ");
  add("jobs",t("職業與轉職","Jobs & promotion", "Classes e evolução","Clases y ascensos","職業と転職"),t("二轉、覺醒與進階路線","Promotion, awakening and advanced jobs", "Mudança de classe, despertar e classes avançadas","Ascenso, despertar y clases avanzadas","転職、覚醒、上位職"),"npc_knight","prt_castle",()=>
    article(t("普隆德拉城","Prontera Castle", "Castelo de Prontera","Castillo de Prontera","プロンテラ城"),
      t(`創角可直接選跆拳少年、忍者或神槍手。通過斐揚洞穴並達 GS ${stage("prt_castle").gsMin}、Job Lv ${stage("prt_castle").jobLvMin} 後挑戰城堡。二轉保留一轉技能與天賦，新增職業技能與一格技能欄。弓箭手轉職時，男性為吟遊詩人，女性為舞孃。`,
        `Taekwon, Ninja and Gunslinger are available at creation. Clear Payon Cave and reach GS ${stage("prt_castle").gsMin} and Job Lv ${stage("prt_castle").jobLvMin} for the castle. Second jobs keep first-job skills and talents and gain an extra slot. Male performers become Bards and female performers become Dancers.`,
          `Taekwon, Ninja e Justiceiro estão disponíveis na criação. Conclua a Caverna de Payon e alcance ${stage("prt_castle").gsMin} de GS e nível de classe ${stage("prt_castle").jobLvMin} para entrar no castelo. A segunda classe mantém habilidades e talentos da primeira e ganha um espaço extra. Artistas homens tornam-se Bardos e mulheres, Odaliscas.`,`Taekwon, Ninja y Pistolero se eligen al crear el personaje. Supera la Cueva de Payon y alcanza GS ${stage("prt_castle").gsMin} y Job Lv ${stage("prt_castle").jobLvMin} para el castillo. Las segundas clases conservan habilidades y talentos de la primera y ganan una ranura. Los artistas hombres pasan a Bardo y las mujeres a Bailarina.`,`テコンキッド、忍者、ガンスリンガーは作成時に選べます。フェイヨン洞窟をクリアし、GS ${stage("prt_castle").gsMin}とJob Lv ${stage("prt_castle").jobLvMin}に達すると城に行けます。二次職は一次職のスキルと天賦を引き継ぎ、枠が1つ増えます。演奏系は男性がバード、女性がダンサーになります。`),
      t(`忍者與神槍手通關後自動覺醒，基礎 HP ×${AWAKENING.hpMult}，套用二轉威力成長，多一格技能欄，Job Lv 上限 ${AWAKENING.jobCap}。`,
        `Ninja and Gunslinger automatically awaken on clear, gaining ×${AWAKENING.hpMult} base HP, second-job power scaling, one skill slot and a Job Lv cap of ${AWAKENING.jobCap}.`,
          `Ninjas e Justiceiros despertam ao concluir o capítulo. Ganham HP base ×${AWAKENING.hpMult}, crescimento de poder da segunda classe, um espaço de habilidade e nível de classe máximo de ${AWAKENING.jobCap}.`,`Ninja y Pistolero despiertan al completarlo: ×${AWAKENING.hpMult} de HP base, escalado de segunda clase, una ranura de habilidad y límite de Job Lv ${AWAKENING.jobCap}.`,`忍者とガンスリンガーはクリア時に自動で覚醒し、基本HP×${AWAKENING.hpMult}、二次職の威力成長、スキル枠+1、Job Lv上限${AWAKENING.jobCap}になります。`)) +
    article(t("古城救援與進階二轉","Glast Heim and advanced jobs", "Glast Heim e classes avançadas","Glast Heim y clases avanzadas","グラストヘイムと上位職"),
      t(`用同一角色擊敗巴風特並達 Job Lv ${data.glastJob} 後進行古城救援。可進階的職業完成轉職後能選兩條專精，Job Lv 上限 ${data.jobCap}。拳聖與悟靈士沒有進階二轉，會在此覺醒並獲得相同的上限、專精和能力加成，但沒有新技能。計入 VIT 後基礎 HP +25%，素質換算的 ATK、MATK +15%。`,
        `Defeat Baphomet and reach Job Lv ${data.glastJob} for the solo rescue. Advanced jobs can choose two specializations and reach Job Lv ${data.jobCap}. Star Gladiators and Soul Linkers have no advanced job. They awaken here for the same cap, specializations and bonuses, without new skills. Gain 25% base HP after VIT and 15% more attribute-derived ATK and MATK.`,
          `Derrote Bafomé e alcance o nível de classe ${data.glastJob} para o resgate solo. Classes avançadas podem escolher duas especializações e chegar ao nível de classe ${data.jobCap}. Mestres Taekwon e Espiritualistas não têm classe avançada. Eles despertam aqui e recebem o mesmo limite, especializações e bônus, sem novas habilidades. Ganhe 25% de HP base após a VIT e 15% a mais de ATQ e ATQM dos atributos.`,`Derrota a Baphomet y alcanza Job Lv ${data.glastJob} para el rescate en solitario. Las clases avanzadas pueden elegir dos especializaciones y llegar a Job Lv ${data.jobCap}. El Taekwon Master y el Soul Linker no tienen clase avanzada: despiertan aquí y reciben el mismo límite, especializaciones y bonus, sin habilidades nuevas. Ganan 25% de HP base tras VIT y 15% más de ATK y MATK por atributos.`,`バフォメットを倒し、Job Lv ${data.glastJob}に達するとソロの救出に挑めます。上位職は専門を2つ選べ、Job Lv ${data.jobCap}まで上がります。拳聖とソウルリンカーには上位職がなく、ここで覚醒します。上限・専門・ボーナスは同じで、新しいスキルはありません。VIT適用後の基本HPが25%、ステータス由来のATKとMATKが15%増えます。`)) + links("stages","progress"));
  jobPanes("jobs",job=>{
    const next = routes.filter(r=>r.baseId===job.id).map(r=>r.name);
    const name = routeName(job);
    const skills = [...job.inherited,...job.skills,...job.advanced.map(skill=>skill.id)];
    return `<div data-wk-entry="${name}" data-wk-key="${job.key}" id="wk-job-${job.key}">` + box(name,
      p(job.desc) + data.chips([[t("成長","Scaling", "Crescimento","Escalado","成長"),job.scaling],["HP",job.hp],[t("速度","Speed", "Velocidade","Velocidad","速度"),job.speed],[t("護甲","Armor", "Armadura","Armadura","装甲"),job.armor],[t("起始技能","Starting skill", "Habilidade inicial","Habilidad inicial","初期スキル"),data.skill(job.start)?.name ?? "—"]]) +
      (next.length ? p(t("可轉職為","Promotion", "Mudança de classe","Ascenso","転職") + " · " + next.join(" / ")) : "") +
      (AWAKENING_JOBS.includes(job.id)?p(t("通過普隆德拉城自動覺醒。","Awakens at Prontera Castle.", "Desperta no Castelo de Prontera.","Despierta en el Castillo de Prontera.","プロンテラ城で覚醒します。")):"") +
      `<div class="wk-links">${skills.map(id=>wikiLink("skills",data.skill(id).name,(job.inherited.includes(id)?job.baseId:job.key)+"-"+id)).join("")}</div>`, "wk-job-box") + "</div>";
  });
  // Shared performer skills belong to both routes, but link to the first one.
  function skillRef(id) {
    const advanced = id.startsWith("advanced_");
    const owners = routes.filter(route=>advanced ? route.advanced.some(skill=>skill.id===id) : route.skills.includes(id));
    const name = data.skill(id).name;
    return {name, job:owners.map(route=>advanced ? route.next : route.name).join("／"),
      link:wikiLink("skills",name,owners[0].key+"-"+id)};
  }
  const newsTable = (heads,rows,attributes = () => "") => `<div class="wk-table-wrap"><table class="wk-table"><thead><tr>${heads.map(head=>`<th>${head}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((cells,i)=>`<tr${attributes(i)}>${cells.map(cell=>`<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const decimal = value => String(value).replace(".",t(".",".",",",",","."));
  const figure = value => `<span class="wk-figure">${decimal(value)}</span>`;
  const change = (before,after) => before == null ? "—" : before === after ? figure(before.toFixed(1)) : `${figure(before.toFixed(1))} → <b>${figure(after.toFixed(1))}</b>`;
  const factorTitle = t("技能傷害倍率","Skill damage multipliers","Multiplicadores de dano","Multiplicadores de daño","スキルダメージ倍率");
  const isolated = t("單體","Isolated","Isolado","Aislado","単独");
  const crowded = t("群體","Crowd","Grupo","Grupo","密集");
  const hitNotes = new Map([
    ["advanced_spiral", t("每一刺分開判定。只要附近有 1 名其他敵人，就改用群體倍率。單體比群體多 10%。",
      "Each thrust checks again. One neighbor triggers the crowd value. An isolated target takes 10% more.",
      "Cada golpe verifica de novo. Basta um vizinho para usar o valor de grupo. O alvo isolado sofre 10% a mais.",
      "Se comprueba en cada golpe. Basta un vecino para usar el valor de grupo. Un objetivo aislado recibe un 10% más.",
      "一撃ごとに判定し、周囲にほかの敵が1体でもいれば密集時の倍率になります。単独ならさらに10%増加します。")],
    ["bowling_bash", t("前兩擊使用表中倍率。後方碰撞在原本 60% 的傷害上再乘 1.75，依被撞目標周圍的敵人數計算。",
      "The first two hits use the listed factor. The rear collision uses the struck enemy’s own surroundings and multiplies its original 60% damage by 1.75.",
      "Os dois golpes usam o valor da tabela. A colisão atrás considera os vizinhos do alvo atingido e multiplica os 60% originais por 1,75.",
      "Los dos golpes usan el valor de la tabla. La colisión trasera cuenta los vecinos de la víctima y multiplica el 60% original por 1,75.",
      "最初の2撃は表の倍率です。後方の衝突は巻き込まれた敵の周囲で判定し、元の60%のダメージにさらに1.75倍を掛けます。")],
    ["advanced_sharpshot", t("瞄準的目標用主目標倍率，箭穿過的其他敵人用貫穿倍率，與周圍敵人數無關。",
      "The aimed target and other enemies pierced by the arrow use different factors regardless of crowd size.",
      "O alvo da mira e os demais atravessados pela flecha usam valores diferentes, independentemente do grupo.",
      "El objetivo y los demás enemigos atravesados usan valores distintos sin importar el tamaño del grupo.",
      "周囲の敵の数に関係なく、狙った敵と矢が貫通したほかの敵で倍率が異なります。")],
    ["advanced_chain_crush", t("前五擊維持原傷害。只有第六擊在原本 1.8 倍的基礎上再乘表中倍率。",
      "The first five hits are unchanged. Only the sixth hit multiplies its original ×1.8 by the listed factor.",
      "Os cinco primeiros golpes não mudam. Só o sexto multiplica seu ×1,8 original pelo valor da tabela.",
      "Los cinco primeros golpes no cambian. Solo el sexto multiplica su ×1,8 original por el valor de la tabla.",
      "最初の5撃は変わりません。6撃目の元の1.8倍にだけ表の倍率を掛けます。")],
    ["venom_dust", t("施毒時套用一次。後續毒傷與擴散不會重複乘算。",
      "Applies once when poison is inflicted. Ticks and spread do not multiply it again.",
      "Aplica-se uma vez ao envenenar. O dano periódico e a propagação não repetem o multiplicador.",
      "Se aplica al envenenar. El daño periódico y la propagación no vuelven a multiplicarlo.",
      "毒を付与した時に一度だけ適用します。継続ダメージや伝染時には重ねて掛けません。")],
  ]);
  const factors = new Map(SKILL_DAMAGE_NEWS.factors.map(([id,a,b])=>{
    const [first,other] = id==="advanced_sharpshot"
      ? [t("主目標","Primary","Principal","Principal","主対象"),t("貫穿","Pierced","Perfuração","Perforación","貫通")]
      : [isolated,crowded];
    const text = b == null ? `×${decimal(a)}` : `${first} ×${decimal(a)} · ${other} ×${decimal(b)}`;
    return [id,text];
  }));
  const jobHead = t("職業","Job","Classe","Clase","職業");
  const skillHead = t("技能","Skill","Habilidade","Habilidad","スキル");
  const damageGroups = [
    [t("二轉技能","Second-job skills","Habilidades de segunda classe","Habilidades de segunda clase","二次職スキル"),false],
    [t("進階二轉技能","Advanced skills","Habilidades avançadas","Habilidades avanzadas","上位二次職スキル"),true],
  ].map(([title,advanced])=>({title,ids:[...factors.keys()].filter(id=>id.startsWith("advanced_")===advanced)}));
  function damageTable({title,ids}) {
    const skills = ids.map(skillRef);
    return `<details class="wk-fold wk-damage"><summary>${title} · ${ids.length}</summary>` +
      newsTable([skillHead,jobHead,factorTitle],ids.map((id,i)=>[
        skills[i].link,skills[i].job,
        `<b>${factors.get(id)}</b>${hitNotes.has(id)?` <small>${hitNotes.get(id)}</small>`:""}`,
      ]), i=>` data-wk-entry="${factorTitle} · ${skills[i].name}" data-wk-key="factor-${ids[i]}"`) + "</details>";
  }
  const critTitle = t("拳刃與爆擊率","Katars and critical chance","Katares e chance de crítico","Katares y probabilidad de crítico","カタールとクリティカル率");
  const stunTitle = t("公會戰與 PK 場的暈眩","Stun in sieges and the PK arena","Atordoamento no cerco e na arena PK","Aturdimiento en asedios y en la arena PK","攻城戦とPKアリーナのスタン");
  function currentBalance() {
    const [second,advanced] = damageGroups.map(group=>group.ids.length);
    const poison = skillRef("advanced_deadly_poison").link, overthrust = skillRef("advanced_overthrust_max").link;
    return `<div data-wk-key="skill-damage">` + box(latest,
      p(t(`${second} 招二轉、${advanced} 招進階二轉技能的傷害提高了。以調整前的同一擊為基準，原有技能和升級卡加成照算，再乘上表中的倍率。遠征、PvP、決鬥、PK 場與公會戰共用這組倍率，各模式的減傷與傷害上限仍有效。一轉和治療量不變。`,
        `${second} second-job and ${advanced} advanced skills deal more damage. Each factor multiplies the same hit before this change, including prior skill and upgrade bonuses. Expeditions, PvP, duels, PK and sieges share these factors. Mode reductions and caps still apply. First-job skills and healing are unchanged.`,
        `${second} habilidades de segunda classe e ${advanced} avançadas causam mais dano. Os fatores multiplicam o golpe anterior com seus bônus. Valem em expedições, PvP, duelos, arena PK e cercos, respeitando reduções e limites de cada modo. Primeira classe e cura não mudam.`,
        `${second} habilidades de segunda clase y ${advanced} avanzadas infligen más daño. Los valores multiplican el golpe anterior con sus bonificaciones. Se aplican en expediciones, PvP, duelos, arena PK y asedios, con los límites y reducciones de cada modo. La primera clase y la curación no cambian.`,
        `二次職${second}種と上位二次職${advanced}種を強化。表の倍率は従来のスキル・強化カード補正を含む同じ一撃に掛かります。遠征、PvP、決闘、PKアリーナ、攻城戦で共通です。各モードの軽減と上限は有効です。一次職と回復量は変わりません。`)) +
      p(t("標有「單體／群體」的技能會在命中時，計算目標半徑 180 內的其他存活敵人。沒有其他敵人時用單體倍率，4 名以上用群體倍率。每多 1 名就往群體倍率移動 1/4，2 名時取兩者平均。螺旋擊刺只要有 1 名就用群體倍率。",
        "Count other living enemies within 180 units of the victim on each hit. Use Isolated at zero and Crowd at four or more. Each neighbor moves the factor a quarter of the way, so two give the average. Spiral Pierce switches to Crowd with just one neighbor.",
        "A cada golpe, conte os outros inimigos vivos até 180 unidades da vítima. Com zero, use Isolado. Com quatro ou mais, Grupo. Cada vizinho percorre 1/4 da diferença, com dois vale a média. Perfurar em Espiral usa Grupo já com um vizinho.",
        "En cada golpe cuenta los demás enemigos vivos a 180 unidades de la víctima. Con cero usa Aislado y con cuatro o más, Grupo. Cada vecino recorre 1/4 de la diferencia, con dos se usa la media. Perforación en Espiral usa Grupo desde el primer vecino.",
        "命中ごとに対象の半径180以内で生きているほかの敵を数えます。0体なら単独、4体以上なら密集です。1体ごとに差の1/4ずつ変化し、2体なら平均です。スパイラルピアースは1体でも密集扱いです。")) +
      `<div class="wk-links">${wikiLink("damage",upgradeTitle,"skill-upgrades")}${wikiLink("news",critTitle,"katar")}${wikiLink("news",stunTitle,"stun")}</div>`) + "</div>" +
      damageGroups.map(damageTable).join("") +
      article(t("增傷技能","Damage buffs","Bônus de dano","Bonificaciones de daño","ダメージ強化"),
        t(`${poison}（6 秒）與 ${overthrust}（7 秒）的傷害加成從 +30% 提高至 +40%。`,
          `${poison} (6 s) and ${overthrust} (7 s) now grant +40% damage, up from +30%.`,
          `${poison} (6 s) e ${overthrust} (7 s) passam de +30% para +40% de dano.`,
          `${poison} (6 s) y ${overthrust} (7 s) pasan de +30% a +40% de daño.`,
          `${poison}（6秒）と${overthrust}（7秒）のダメージ増加が+30%から+40%になりました。`)) +
      `<div data-wk-key="katar">` + article(critTitle,
        t("刺客和十字刺客裝備拳刃時，總爆擊率翻倍，上限 100%。角色面板已計入翻倍。戰鬥中的臨時加成也會翻倍，例如 +8 個百分點變成 +16 個百分點。爆擊傷害倍率不變。",
          "Assassins and Assassin Crosses wielding a katar double their total critical chance, capped at 100%. The stat panel already includes it. Temporary bonuses double too, so +8 points becomes +16. Critical damage is unchanged.",
          "Mercenários e Algozes com katar dobram a chance total de crítico até 100%. O painel já mostra o dobro. Bônus temporários também dobram, de +8 para +16 pontos, por exemplo. O dano crítico não muda.",
          "Los Asesinos y Assassin Cross con katar duplican la probabilidad total de crítico hasta el 100%. El panel ya lo incluye. Los bonos temporales también se duplican, por ejemplo de +8 a +16 puntos. El daño crítico no cambia.",
          "アサシンとアサシンクロスがカタールを装備すると合計クリティカル率が2倍になり、上限は100%です。ステータス画面は適用済みです。一時効果も+8ポイントなら+16になります。クリティカルダメージは変わりません。")) + "</div>" +
      `<div data-wk-key="stun">` + article(stunTitle,
        t("每 1 點總 VIT 縮短 1% 暈眩時間，100 點免疫，觸發機率不變。例如總 VIT 為 30 時，伏虎拳的 1.4 秒會縮短至 0.98 秒。暈眩時不能移動、普攻或施放技能。再次暈眩取較晚的結束時間。",
          "Each point of total VIT shortens stun by 1% without changing its chance. At 100 VIT you are immune. With 30 total VIT, Tiger Fist lasts 0.98 s instead of 1.4 s. Stun stops movement, attacks and skills. Overlapping stuns keep the later end time.",
          "Cada ponto de VIT total reduz a duração em 1% sem mudar a chance. Com 100 há imunidade. Com 30 de VIT total, um atordoamento de 1,4 s dura 0,98 s. Não é possível andar, atacar ou usar habilidades. Prevalece o término mais tardio.",
          "Cada punto de VIT total acorta el aturdimiento un 1% sin cambiar su probabilidad. Con 100 hay inmunidad. Con 30 de VIT total, 1,4 s pasan a 0,98 s. Impide moverse, atacar y usar habilidades. Si se solapan, rige el final más tardío.",
          "合計VITが1増すごとにスタン時間が1%短縮され、100で無効になります。発動率は変わりません。合計VITが30なら1.4秒が0.98秒になります。スタン中は移動・通常攻撃・スキル使用ができず、重複時は遅い方の終了時刻を使います。")) + "</div>";
  }
  function earlierBalance() {
    const phreeoni = wikiLink("pets",mob("phreeoni").name,"phreeoni");
    const acid = skillRef("advanced_acid_bomb").link;
    const spears = ["spear_boomerang","pierce"].map(id=>skillRef(id).link).join(" · ");
    return box("2026-12-27｜"+t("敵人數量與公會戰","Enemy count and sieges","Número de inimigos e cercos","Cantidad de enemigos y asedios","敵の数と攻城戦"),
      p(t("一般遠征的敵人數量上限，單人由 350% 提高至 500%，組隊由 300% 提高至 350%。只調這一項時，350% 的戰利品倍率為 ×1.30，之後每增加 50 個百分點加 0.05，500% 時為 ×1.45。",
        "Normal expedition enemy limits rose from 350% to 500% solo and from 300% to 350% in parties. With only this slider raised, loot is ×1.30 at 350%, then gains 0.05 per 50 points to ×1.45 at 500%.",
        "Em expedições normais, o limite de inimigos subiu de 350% para 500% solo e de 300% para 350% em grupo. Ajustando só essa opção, o saque é ×1,30 a 350% e ganha 0,05 a cada 50 pontos até ×1,45 a 500%.",
        "En expediciones normales, el máximo de enemigos subió del 350% al 500% en solitario y del 300% al 350% en grupo. Solo con este ajuste, el botín es ×1,30 al 350% y sube 0,05 por cada 50 puntos hasta ×1,45 al 500%.",
        "通常遠征の敵数上限がソロで350%から500%、パーティで300%から350%に上昇。この項目だけなら350%でドロップ倍率は1.30倍、以降50ポイントごとに0.05増え、500%で1.45倍です。")) +
      p(t("公會戰加入二轉與進階二轉的升級卡加成和進階技能個別增傷。華麗金屬被擊破時，全員復活等待次數與倒數歸零。",
        "Sieges gained upgrade bonuses for second and advanced jobs and individual advanced skill boosts. Breaking the Emperium resets everyone’s respawn count and timer.",
        "O cerco recebeu bônus de melhorias de segunda classe e avançada e aumentos por habilidade avançada. Destruir o Emperium zera a contagem e a espera de renascimento de todos.",
        "Los asedios incorporaron mejoras de segunda clase y avanzada y aumentos por habilidad avanzada. Romper el Emperium reinicia el contador y la espera de reaparición de todos.",
        "攻城戦に二次職・上位二次職のカード強化と上位スキルごとの威力補正を適用。エンペリウム破壊時に全員の復活回数と待ち時間がリセットされます。")) + links("run","war")) +
      article("2026-12-26｜"+t("皮里恩寵物","Phreeoni pet","Mascote Phreeoni","Mascota Phreeoni","フリオニのペット"),
        t(`${phreeoni} 中立時爆擊率 +2%、LUK +2。忠誠時爆擊率由 +2% 提高至 +4%，並新增 LUK +4。已孵化的寵物也適用。`,
          `${phreeoni} grants +2% critical chance and +2 LUK at Neutral. At Loyal, critical chance rose from +2% to +4% and it gained +4 LUK. Existing pets benefit too.`,
          `${phreeoni} dá +2% de crítico e +2 LUK em Neutro. Em Leal, o crítico passou de +2% para +4% e ganhou +4 LUK. Vale também para mascotes existentes.`,
          `${phreeoni} otorga +2% de crítico y +2 LUK en Neutral. En Leal, el crítico pasó de +2% a +4% y se añadió +4 LUK. También se aplica a las mascotas existentes.`,
          `${phreeoni}は普通でクリティカル率+2%とLUK+2。忠誠ではクリティカル率が+2%から+4%になり、LUK+4も追加されました。育成中でも適用されます。`)) +
      article("2026-12-25｜"+t("強酸火煙瓶投擲與長矛","Acid Demonstration and spears","Demonstração Ácida e lanças","Demostración Ácida y lanzas","アシッドデモンストレーションと槍"),
        t(`${acid} 優先瞄準射程內的頭目，其次是菁英怪。爆炸與三次酸池全中時，對頭目傷害約提高 68%，對其他敵人提高 20%。`,
          `${acid} prioritizes bosses in range, then elites. With the blast and all three pool hits, damage rose by about 68% against bosses and 20% against others.`,
          `${acid} prioriza chefes ao alcance e depois elites. Acertando a explosão e os três golpes da poça, o dano subiu cerca de 68% contra chefes e 20% contra os demais.`,
          `${acid} prioriza jefes al alcance y luego élites. Si aciertan la explosión y los tres golpes del charco, el daño subió un 68% contra jefes y un 20% contra los demás.`,
          `${acid}は射程内のボス、次にエリートを優先。爆発と酸の3回がすべて命中した場合、ボスへのダメージは約68%、ほかの敵には20%増加しました。`),
        spears+" · "+t("須裝備單手矛或雙手矛。","Requires a one- or two-handed spear.","Exige lança de uma ou duas mãos.","Requiere lanza de una o dos manos.","片手槍か両手槍が必要です。")) +
      box("2026-12-24｜"+t("跆拳少年、拳聖與悟靈士","Taekwon, Star Gladiator and Soul Linker","Taekwon, Mestre Taekwon e Espiritualista","Taekwon, Star Gladiator y Soul Linker","テコンキッド・拳聖・ソウルリンカー"),
        newsTable([skillHead,t("原倍率","Before","Antes","Antes","変更前"),t("新倍率","After","Depois","Después","変更後")],
          KICK_DAMAGE_NEWS.map(([ids,before,after])=>[`<div class="wk-links">${ids.map(id=>skillRef(id).link).join("")}</div>`,figure("×"+before),figure("×"+after)])));
  }
  add("news",t("平衡調整","Balance changes","Ajustes de equilíbrio","Cambios de equilibrio","バランス調整"),t("最新改動與詳細數據","Latest changes in detail","Mudanças recentes em detalhes","Últimos cambios en detalle","最新の変更と詳しい数値"),"npc_postman","glast_heim",()=>{
    const {date,title,raised,unchanged,strength} = advancedNews;
    return currentBalance() + earlierBalance() +
      `<details class="wk-fold wk-archive"><summary>${date}｜${title}</summary><div data-wk-key="advanced-damage">` + box(date+"｜"+t("歷史數據","Historical figures","Dados históricos","Datos históricos","当時の数値"),
      p(t(`當時提高了 ${raised.length} 招進階二轉攻擊技能的基礎傷害，調整為原本的 1.5～3 倍。下表保留當天的數據，未計入後續調整。`,
        `This update raised base damage for ${raised.length} advanced attacks to 1.5–3 times the original. These tables show that day’s values before later adjustments.`,
        `O dano base de ${raised.length} ataques avançados subiu para 1,5 a 3 vezes o original. As tabelas mostram os valores daquela data, antes dos ajustes posteriores.`,
        `El daño base de ${raised.length} ataques avanzados subió a entre 1,5 y 3 veces el original. Las tablas muestran los valores de esa fecha, antes de ajustes posteriores.`,
        `上位二次職の攻撃スキル${raised.length}種の基本ダメージが従来の1.5～3倍になりました。表は当時の値で、その後の調整は含みません。`)) +
      `<div class="wk-links">${wikiLink("damage",upgradeTitle,"skill-upgrades")}${wikiLink("skills",pages.get("skills").name())}</div>`) + "</div>" +
      box(date+"｜"+t("提高傷害的技能","Raised skills","Habilidades fortalecidas","Habilidades mejoradas","ダメージが上がったスキル"),
        p(t("數字是每一擊的基礎傷害，還沒計入技能等級、角色攻擊力與各種加成。",
          "Figures are base damage per hit, before skill level, attack power and other bonuses.",
            "Os valores são o dano base por golpe, antes do nível da habilidade, do poder de ataque e de outros bônus.","Las cifras son el daño base por golpe, antes del nivel de la habilidad, el ataque y otras bonificaciones.","数値は1ヒットの基本ダメージです。スキルレベル・攻撃力・各種ボーナスは含みません。")) +
        newsTable([jobHead,skillHead,t("調整前","Before","Antes","Antes","調整前"),t("調整後","After","Depois","Después","調整後"),t("倍率","Change","Aumento","Aumento","倍率")],
          raised.map(([id,before,after])=>{
            const {job,link} = skillRef(id);
            return [job,link,figure(before),`<b>${figure(after)}</b>`,figure("×"+(after/before).toFixed(2))];
          }))) +
      box(date+"｜"+t("維持不變的技能","Unchanged skills","Habilidades sem alteração","Habilidades sin cambios","変更のないスキル"),
        p(t("超魔導師的群體傷害原本就很高。其他幾招會隨混合攻擊力、最大 HP 或被複製的技能變強，因此這次不調整。",
          "High Wizards already deal high area damage. The others grow with hybrid attack power, max HP or the skill they copy, so they stay the same.",
            "Os Arquimagos já causam muito dano em área. As demais crescem com o poder de ataque híbrido, o HP máximo ou a habilidade copiada, por isso continuam iguais.","Los High Wizard ya hacen mucho daño en área. Las demás crecen con el ataque híbrido, el HP máximo o la habilidad copiada, así que siguen igual.","ハイウィザードの範囲ダメージはもともと高めです。ほかのスキルは複合攻撃力・最大HP・コピーしたスキルに応じて強くなるため、今回は調整しません。")) +
        `<div class="wk-links">${unchanged.map(id=>skillRef(id).link).join("")}</div>`) +
      box(date+"｜"+t("進階與二轉的強度比較","Advanced vs. second-job strength","Comparação entre avançadas e segunda classe","Avanzadas frente a segunda clase","上位と二次職の強さ比較"),
        p(t("同職業「最強的進階技能 ÷ 最強的二轉技能」，大於 1 表示進階較強。測試條件為技能滿級、各選 10 張升級卡，不計裝備、天賦與其他升級效果。",
          "Each job’s best advanced skill divided by its best second-job skill. Above 1 means the advanced skill is stronger. Tested at max level with 10 upgrades each, without gear, talents or other upgrade effects.",
            "A melhor habilidade avançada de cada classe dividida pela melhor da segunda classe. Acima de 1, a avançada é mais forte. Teste no nível máximo com 10 melhorias cada, sem equipamentos, talentos ou outros efeitos.","La mejor habilidad avanzada de cada clase dividida entre la mejor de segunda clase. Por encima de 1, la avanzada es más fuerte. Prueba a nivel máximo con 10 mejoras cada una, sin equipo, talentos ni otros efectos.","職業ごとに「最強の上位スキル ÷ 最強の二次職スキル」を示します。1より大きければ上位の方が強力です。スキル最大レベル、強化カード各10枚で測定し、装備・天賦・ほかの強化効果は含みません。")) +
        newsTable([t("職業","Job","Classe","Clase","職業"),t("單體","Single target","Alvo único","Un objetivo","単体"),t("群體（40 隻）","Area (40 targets)","Área (40 alvos)","Área (40 objetivos)","範囲（40体）")],
          strength.map(([job,...n])=>[jobs.find(row=>row.id===job).name,change(n[0],n[1]),change(n[2],n[3])])) +
        p(t("群體數值會因站位有一到兩成誤差。流氓的單體數值是「自由保護」複製施毒的結果。",
          "Area results vary by 10–20% with positioning. The Rogue single-target result has Preserve copying Envenom.",
            "Os resultados em área variam de 10% a 20% conforme a posição. No Arruaceiro, o resultado de alvo único usa Preservar copiando Envenenar.","Los resultados en área varían un 10–20% según la posición. El del Rogue con un objetivo usa Preserve copiando Envenom.","範囲の数値は位置取りにより10～20%ほど変わります。ローグの単体の数値は、プリザーブでインベナムをコピーした結果です。"))) + "</details>";
  });
  const upgradeTitle = t("升級卡與技能傷害","Skill upgrades and damage", "Melhorias de habilidades e dano","Mejoras de habilidad y daño","スキル強化とダメージ");
  appendGuide("damage",()=>`<div class="wk-links">${wikiLink("news",factorTitle,"skill-damage")}${wikiLink("news",critTitle,"katar")}${wikiLink("news",stunTitle,"stun")}</div>` +
    `<div data-wk-key="skill-upgrades">` + box(upgradeTitle,
    p(t("每招分開計算，只算取得技能後為該招選的升級卡，最多計入 10 張。二轉技能每張增加 2 個百分點，進階技能每張增加 4 個百分點。一轉技能與治療量不受影響。",
      "Count only upgrades picked for that skill after learning it, up to 10. Each adds 2 percentage points for second-job skills or 4 for advanced skills. First-job skills and healing are unaffected.",
        "Conte só as melhorias escolhidas após aprender a habilidade, até 10. Cada uma soma 2 pontos percentuais para a segunda classe ou 4 para habilidades avançadas. Habilidades da primeira classe e curas não mudam.","Cuentan solo las mejoras elegidas para esa habilidad después de aprenderla, hasta 10. Cada una suma 2 puntos porcentuales en segundas clases o 4 en avanzadas. No afecta a habilidades de primera clase ni a curaciones.","習得後にそのスキルで選んだ強化だけを数え、最大10回です。1回ごとに二次職は2ポイント、上位職は4ポイント増えます。一次職のスキルと回復には影響しません。")) +
    `<div class="wk-table-wrap"><table class="wk-table"><thead><tr><th>${t("升級卡","Cards", "Cartas","Cartas","カード")}</th><th>${t("二轉技能","Second job", "Segunda classe","Segunda clase","二次職")}</th><th>${t("進階技能","Advanced", "Avançada","Avanzada","上位職")}</th></tr></thead>
    <tbody><tr><td>0</td><td>+5%</td><td>+10%</td></tr><tr><td>5</td><td>+15%</td><td>+30%</td></tr><tr><td>10</td><td>+25%</td><td>+50%</td></tr></tbody></table></div>` +
    p(t(`例如選了 5 張${wikiLink("skills","暴風雪","wizard-storm_gust")}升級卡，暴風雪的額外傷害由 +5% 變成 +15%，其他技能不變。`,
      `For example, five ${wikiLink("skills","Storm Gust","wizard-storm_gust")} upgrades raise its bonus from +5% to +15%. Your other skills keep their own bonuses.`,
        `Por exemplo, com 5 melhorias de ${wikiLink("skills","Nevasca","wizard-storm_gust")}, o bônus passa de +5% para +15%. As outras habilidades mantêm seus próprios bônus.`,`Por ejemplo, cinco mejoras de ${wikiLink("skills","Storm Gust","wizard-storm_gust")} suben su bono de +5% a +15%. Tus otras habilidades conservan los suyos.`,`例えば${wikiLink("skills","ストームガスト","wizard-storm_gust")}の強化を5回選ぶと、ボーナスが+5%から+15%になります。ほかのスキルのボーナスは変わりません。`))) + "</div>");

  function skillCard(id,job,mastery) {
    const skill = data.skill(id,job.id);
    let description = skill.desc;
    if (extensions.groundHitRadius(id,1,0) === 1) {
      if (id === "meteor_storm") description = t("召喚隕石連續轟擊，有機會使敵人暈眩。","Call down repeated meteor strikes that may stun enemies.", "Invoca meteoros em sequência que podem atordoar os inimigos.","Invoca impactos de meteoro repetidos que pueden aturdir.","隕石を連続で落とし、敵をスタンさせることがあります。");
      description += " " + t("遠征中每一擊都會命中當下在施放範圍內的所有敵人。","In expeditions, each hit strikes all enemies currently inside the cast area.",
        "Nas expedições, cada golpe acerta todos os inimigos que estiverem na área naquele momento.","En las expediciones, cada impacto golpea a todos los enemigos que estén dentro del área.","遠征では、1発ごとに範囲内のすべての敵に当たります。");
    }
    if (hitNotes.has(id)) description += " " + hitNotes.get(id);
    const talent = mastery ?? skill.talent;
    const source = mastery ? job.next : job.name;
    const info = [source,skill.type,skill.scaling].filter(Boolean);
    const recipe = skill.recipe;
    const gems = recipe ? [recipe.dmg && t("紅寶石","Ruby", "Rubi","Rubí","ルビー"),...recipe.utils.map(data.utility)].filter(Boolean) : [];
    return `<div class="wk-skill${mastery?" wk-advanced":""}" data-sk="${id}" data-wk-key="${job.key}-${id}" data-wk-entry="${skill.name}">
      <div class="wk-skill-head">${image(icon(skill.icon))}<div><b>${skill.name}</b><small>${info.join(" · ")}</small></div></div>
      <div class="wk-tags">${skill.tags.map(tag=>`<span class="wk-tag">${tag}</span>`).join("")}</div>
      <div class="wk-skill-desc">${description}</div>${skill.targets}
      ${factors.has(id)?`<div class="wk-skill-tgt">${wikiLink("news",factorTitle+" · "+factors.get(id),"factor-"+id)}</div>`:""}
      ${talent ? `<div class="wk-skill-tgt">${wikiLink("talents",data.branch(job.id,talent.branch) + " · " +
        t(`第 ${talent.row+1} 層天賦`,`Talent row ${talent.row+1}`, `Linha de talento ${talent.row+1}`,`Fila de talentos ${talent.row+1}`,`天賦 ${talent.row+1}段目`),job.key+":"+(mastery?id+".mastery":talent.id))}${mastery ? " · "+data.mastery(id) : ""}</div>` : ""}
      ${gems.length ? `<small>${t("技能寶石","Jewels", "Gemas","Gemas","宝石")} · ${gems.join(" / ")}</small>`:""}</div>`;
  }
  add("skills",t("技能圖鑑","Skill library", "Guia de habilidades","Biblioteca de habilidades","スキル図鑑"),t("技能效果、天賦與寶石配方","Effects, talents and jewel recipes", "Efeitos, talentos e receitas de gemas","Efectos, talentos y recetas de gemas","効果、天賦、宝石の製作法"),"npc_jeweler","geffen_dungeon",()=>
    p(t("點選職業查看技能。二轉後仍能使用一轉技能。進階技能需先選專精，在紫色節點投入至少 1 點才會進入遠征升級卡池。退回最後 1 點後，新遠征不再抽到該招，續玩仍保留當局已取得的技能與強化。",
      "Select a job to browse its skills. Second jobs keep first-job skills. Invest at least one point in a purple specialization node to add its advanced skill to the expedition pool. Refunding the last point removes it from new runs. Resuming preserves acquired skills and upgrades.",
        "Selecione uma classe para ver as habilidades. A segunda classe mantém as da primeira. Invista pelo menos 1 ponto em um talento roxo de especialização para liberar a habilidade avançada nas expedições. Retirar o último ponto remove a habilidade das novas partidas. Ao continuar uma partida, você mantém as habilidades e melhorias já obtidas.","Elige una clase para ver sus habilidades. Las segundas clases conservan las de la primera. Invierte al menos un punto en un nodo morado para añadir su habilidad avanzada a la expedición. Si recuperas el último punto, deja de salir en partidas nuevas. Al continuar una partida se conservan habilidades y mejoras.","職業を選ぶとスキルを確認できます。二次職は一次職のスキルを引き継ぎます。紫の専門ノードに1ポイント以上振ると、その上位スキルが遠征の候補に入ります。最後のポイントを戻すと新しい遠征から外れます。再開時は習得済みのスキルと強化が残ります。")) +
    `<div class="wk-links">${wikiLink("more",sealTitle,"skill-seals")}${wikiLink("news",factorTitle,"skill-damage")}${wikiLink("damage",upgradeTitle,"skill-upgrades")}${links("jobs","talents","jewels","deity")}</div>`);
  jobPanes("skills",job=>{
    const list = cards=>`<div class="wk-skill-list">${cards.join("")}</div>`;
    const advanced = job.advanced.length ? box(job.next,list(job.advanced.map(s=>skillCard(s.id,job,s)))) : "";
    const inherited = job.baseId ? wikiLink("skills",job.base,job.baseId+"-"+job.inherited[0]) : "";
    return advanced + box(job.name,list(job.skills.map(id=>skillCard(id,job))) + inherited);
  });
  const renderSkills = pages.get("skills").render;
  pages.get("skills").render = indexing=>renderSkills(indexing) + data.skillRules();

  // Read the same pool a drop rolls from, so this page cannot drift from it.
  const secondJobTier = 4;
  const plainArmor = data.gear.find(g=>g.slot==="armor" && !g.jobs);
  const secondJobStage = stages.find(s=>s.tier>=secondJobTier);
  add("affixes",t("技能詞綴","Skill affixes", "Afixos de habilidade","Afijos de habilidad","スキル接辞"),t("各職業的防具、武器洗得到哪些技能","What each job can roll on armor and weapons", "O que cada classe obtém em armaduras e armas","Qué puede salir en armaduras y armas para cada clase","職業ごとに防具・武器へ付くスキル"),"npc_librarian","geffen_dungeon",()=>
    article(t("防具沒有部位限定","Armor has no slot-only skills", "Armaduras não têm habilidades exclusivas","Las armaduras no tienen habilidades por ranura","防具に部位限定スキルはなし"),
      t("頭飾、護甲、披肩、鞋子和飾品的技能池完全相同。職業限定防具也沒有專屬技能。技能詞綴只出現在傳說與聖物品質，每件一條。",
        "Headgear, armor, garments, shoes and accessories share one skill pool. Job-restricted armor has no exclusive skills. Only Legendary and Relic pieces roll the line, one per piece.",
          "Chapéus, armaduras, capas, sapatos e acessórios usam o mesmo conjunto de habilidades. Armaduras restritas a uma classe não têm habilidades exclusivas. Só peças lendárias e relíquias têm essa linha, uma por peça.","Tocados, armaduras, capas, calzado y accesorios comparten las mismas habilidades. Las armaduras exclusivas de una clase no tienen habilidades propias. La línea solo sale en piezas legendarias y reliquias, una por pieza.","頭装備・鎧・肩装備・靴・アクセサリーのスキル候補はすべて同じです。職業限定の防具にも専用スキルはありません。スキル接辞はレジェンドとレリックだけに、1つずつ付きます。"),
      t("看的是撿到裝備的角色職業，之後換誰穿都不會改變。如果掉到該職業不能穿的裝備，改從能穿它的職業技能裡抽。",
        "The job of the character who got the drop decides the pool. It does not change when someone else wears the piece. If that job cannot wear it, the skill comes from the jobs that can.",
          "A classe do personagem que recebeu o saque define o conjunto. Ele não muda se outra classe usar a peça. Se essa classe não puder usá-la, a habilidade vem das classes que podem.","Decide la clase del personaje que consiguió la pieza. No cambia si luego la usa otra. Si esa clase no puede llevarla, la habilidad sale de las clases que sí pueden.","装備を拾ったキャラクターの職業で決まり、後で誰が着ても変わりません。その職業が装備できない品なら、装備できる職業のスキルから選ばれます。"),
      t(`第 1～3 階只抽一轉技能。第 ${secondJobTier} 階起（從${wikiLink("stages",secondJobStage.name,secondJobStage.id)}開始）加入二轉技能。進階二轉技能不會出現。`,
        `Tiers 1–3 roll first-job skills only. Tier ${secondJobTier} and up (from ${wikiLink("stages",secondJobStage.name,secondJobStage.id)}) add second-job skills. Advanced skills never roll.`,
          `As categorias 1 a 3 só dão habilidades da primeira classe. A partir da categoria ${secondJobTier} (desde ${wikiLink("stages",secondJobStage.name,secondJobStage.id)}) entram as da segunda. Habilidades avançadas nunca aparecem.`,`Los tiers 1–3 solo dan habilidades de primera clase. Desde el tier ${secondJobTier} (a partir de ${wikiLink("stages",secondJobStage.name,secondJobStage.id)}) entran las de segunda. Las avanzadas nunca salen.`,`ティア1～3は一次職スキルだけです。ティア${secondJobTier}以上（${wikiLink("stages",secondJobStage.name,secondJobStage.id)}から）は二次職スキルも加わります。上位二次職スキルは出ません。`),
      t("普通攻擊傷害和每一招的機率相同。池子裡有 N 招時，指定某一招的機率是 1/(N+1)。",
        "Basic attack damage is as likely as each skill. With N skills in the pool, any one of them is a 1 in N+1 roll.",
          "O dano do ataque básico tem a mesma chance que cada habilidade. Com N habilidades no conjunto, a chance de uma específica é de 1 em N+1.","El daño de ataque básico es tan probable como cada habilidad. Con N habilidades posibles, cada una tiene una probabilidad de 1 entre N+1.","通常攻撃ダメージの確率は各スキルと同じです。候補がN種なら、特定のスキルが出る確率は1/(N+1)です。")) +
    p(t("下方依職業列出。武器和盾牌欄表示該技能能出現在哪些裝備上。",
      "Pick a job below. The weapon and shield columns show which pieces can roll each skill.",
        "Escolha uma classe abaixo. As colunas de arma e escudo mostram quais peças podem ter cada habilidade.","Elige una clase abajo. Las columnas de arma y escudo muestran en qué piezas puede salir cada habilidad.","下に職業別の一覧があります。武器と盾の欄は、そのスキルが付く装備を示します。")) +
    links("equip","gear","quality"));
  jobPanes("affixes",job=>{
    const lineage = [job.baseId,job.id].filter(Boolean);
    const usable = data.gear.filter(g=>!g.jobs || g.jobs.some(id=>lineage.includes(id)));
    const early = data.affixPool(plainArmor.id,job.id,1), all = data.affixPool(plainArmor.id,job.id,secondJobTier);
    const weapons = usable.filter(g=>g.slot==="weapon");
    const byType = new Map();
    for (const g of weapons) {
      if (!byType.has(g.wtype)) byType.set(g.wtype,new Set());
      for (const id of data.affixPool(g.id,job.id,secondJobTier)) byType.get(g.wtype).add(id);
    }
    const shield = weapons.some(g=>!g.twoHanded) && data.gear.find(g=>g.slot==="shield");
    const shieldPool = shield ? new Set(data.affixPool(shield.id,job.id,secondJobTier)) : null;
    const rows = all.map(id=>{
      const name = data.skill(id).name;
      const types = [...byType].filter(([,pool])=>pool.has(id)).map(([type])=>data.weaponName(type));
      const where = types.length===byType.size ? t("全部武器","All weapons", "Todas as armas","Todas las armas","すべての武器") : types.join(" / ") || "—";
      const owner = job.skills.includes(id) || !job.baseId ? job.key : job.baseId;
      return `<tr data-wk-entry="${name}" data-wk-key="${job.key}-${id}"><td>${wikiLink("skills",name,owner+"-"+id)}</td>
        <td>T${early.includes(id) ? 1 : secondJobTier}+</td><td>${where}</td>${shieldPool ? `<td>${shieldPool.has(id) ? "✓" : "✗"}</td>` : ""}</tr>`;
    });
    return box(job.name,
      p(t(`第 1～3 階：${early.length} 招。第 ${secondJobTier} 階起：${all.length} 招。`,`Tiers 1–3: ${early.length} skills. Tier ${secondJobTier}+: ${all.length} skills.`,
        `Categorias 1 a 3: ${early.length} habilidades. Categoria ${secondJobTier}+: ${all.length} habilidades.`,`Tiers 1–3: ${early.length} habilidades. Tier ${secondJobTier}+: ${all.length} habilidades.`,`ティア1～3：${early.length}種。ティア${secondJobTier}以上：${all.length}種。`)) +
      `<div class="wk-table-wrap"><table class="wk-table"><thead><tr><th>${t("技能","Skill", "Habilidade","Habilidad","スキル")}</th><th>${t("階級","Tier", "Categoria","Tier","ティア")}</th><th>${t("武器","Weapons","Armas","Armas","武器")}</th>${shieldPool ? `<th>${t("盾牌","Shield","Escudo","Escudo","盾")}</th>` : ""}</tr></thead>
      <tbody>${rows.join("")}</tbody></table></div>`);
  });
  appendGuide("gear",()=>links("affixes"));
  appendGuide("equip",()=>links("affixes"));

  // Keep plain text in the index. Only build a tree's icons and rows when
  // its tab opens. The two performer routes share a job ID, but not every node.
  const talentRows = job => job.nodes ??= data.talents(job.id,job.advanced).map(node=>{
    const label = [node.advanced ? job.next : job.name, node.tree,
      t(`第 ${node.row} 層`,`Row ${node.row}`, `Linha ${node.row}`,`Fila ${node.row}`,`${node.row}段目`),node.path].filter(Boolean).join(" · ");
    const conditions = [
      node.advanced && t("進階二轉","Advanced job", "Classe avançada","Clase avanzada","上位職"),
      node.required && t(`前幾層累計 ${node.required} 點`,`${node.required} points in earlier rows`, `${node.required} pontos nas linhas anteriores`,`${node.required} puntos en filas anteriores`,`前の段で${node.required}ポイント`),
      node.parents.length && t("先點滿 ","Max first ", "Eleve ao máximo primeiro: ","Antes, completa ","最大まで上げる：") + node.parents.join(" / "),
      node.weapons?.join(" / "),node.shield && t("需盾牌","Requires shield", "Exige escudo","Requiere escudo","盾が必要"),
    ].filter(Boolean).join(" · ");
    const first = "Lv 1 · "+node.first;
    const last = node.last && `Lv ${node.rank} · ${node.last}`;
    return {...node,key:job.key+":"+node.id,label,conditions,first,last};
  });
  add("talents",t("天賦圖鑑","Talent library", "Guia de talentos","Biblioteca de talentos","天賦図鑑"),t("分支、前置與滿級效果","Paths, requirements and max ranks", "Caminhos, requisitos e níveis máximos","Rutas, requisitos y rangos máximos","ルート、条件、最大ランク"),"npc_minister","payon",()=>
    p(t("選擇職業查看各分支。先點滿列出的前置天賦，同分支較早層的點數達標後即可向下學習。同一技能的分歧路線只能擇一。武器或盾牌限定的效果，需裝備對應部位才會生效。",
      "Choose a job to see each branch. Max the prerequisites and invest enough points in earlier rows. Paths for the same skill are mutually exclusive. Weapon and shield effects require the matching equipment.",
        "Escolha uma classe para ver as ramificações. Maximize os pré-requisitos e invista os pontos necessários nas linhas anteriores. Caminhos da mesma habilidade são mutuamente exclusivos. Efeitos de arma e escudo exigem o equipamento correspondente.","Elige una clase para ver cada rama. Completa los requisitos e invierte suficientes puntos en las filas anteriores. Las rutas de una misma habilidad se excluyen. Los efectos de arma y escudo requieren ese equipo.","職業を選ぶと各分岐を確認できます。前提を最大にし、前の段に必要なポイントを振ってください。同じスキルのルートは1つしか選べません。武器と盾の効果には対応する装備が必要です。")) +
    links("progress","skills","jobs"));
  jobPanes("talents",job=>{
    const nodes = talentRows(job);
    return [...new Set(nodes.map(node=>node.branch))].map(branch=>{
      const rows = nodes.filter(node=>node.branch===branch);
      return box(rows[0].tree, rows.map(node=>
        `<div class="wk-talent${node.advanced ? " wk-advanced" : ""}" data-wk-key="${node.key}" data-wk-entry>
          <span>${image(icon(node.icon))}</span><div><b>${node.name}</b><small>${node.label}</small>
          ${node.conditions ? `<small class="wk-requires">${node.conditions}</small>` : ""}
          <div>${node.first}</div>${node.last ? `<div>${node.last}</div>` : ""}</div></div>`).join(""));
    }).join("");
  },true);
  pages.get("talents").searchEntries = ()=>routes.flatMap(job=>talentRows(job).map(node=>({
    title:node.name, body:[node.label,node.conditions,node.first,node.last].filter(Boolean).join(" "), target:node.key,
  })));

  add("online",t("組隊遠征","Party expeditions", "Expedições em grupo","Expediciones en grupo","パーティ遠征"),t("邀請、快速組隊與分配","Invites, matchmaking and loot", "Convites, busca de grupo e saque","Invitaciones, emparejamiento y botín","招待、マッチング、ドロップ"),"npc_knight","byalan",()=>
    article(t("從南門出發","Depart from the South Gate", "Partida pelo Portão Sul","Salir desde la Puerta Sur","南門から出発"),
      t(`點玩家名字選「邀請組隊」，對方需在 60 秒內接受。也能向遠征隊長開房，分享邀請連結或房號。一般遠征最多 ${PARTY_LIMIT} 人，大型遠征最多 ${RAID_LIMIT} 人；隊伍超過 ${PARTY_LIMIT} 人時只能選大型遠征。隊長選關卡、難度、選卡時間與 1／2／3 倍速。每位隊員都要符合門檻並按準備，更換設定後要重新準備。`,
        `Select a player and invite them within the South Gate. Invitations last 60 seconds. Or create a room at the Captain and share its link or code. Ordinary expeditions take up to ${PARTY_LIMIT} players and large ones up to ${RAID_LIMIT}. A party of more than ${PARTY_LIMIT} can only pick a large expedition. The leader sets map, difficulty, pick timer and speed. Everyone must qualify and ready up again after changes.`,
          `Selecione um jogador no Portão Sul para convidá-lo. O convite vale por 60 segundos. Outra opção é criar uma sala com o capitão e compartilhar o link ou código. Expedições comuns aceitam até ${PARTY_LIMIT} jogadores e as grandes, até ${RAID_LIMIT}. Grupos com mais de ${PARTY_LIMIT} só podem escolher uma grande expedição. O líder escolhe mapa, dificuldade, tempo de escolha e velocidade. Após mudanças, todos precisam cumprir os requisitos e confirmar de novo.`,`Elige a un jugador en la Puerta Sur e invítalo. Las invitaciones duran 60 segundos. También puedes crear una sala con el Capitán y compartir su enlace o código. Hasta ${PARTY_LIMIT} jugadores. El líder fija mapa, dificultad, tiempo de elección y velocidad. Todos deben cumplir los requisitos y volver a prepararse tras cada cambio.`,`南門でプレイヤーを選んで招待します。招待は60秒間有効です。遠征隊長で部屋を作り、リンクかコードを共有することもできます。最大${PARTY_LIMIT}人です。リーダーがマップ、難易度、選択時間、速度を決めます。変更後は全員が条件を満たし、準備し直す必要があります。`),
      t(`「快速組隊」選地圖即可，一般難度、固定 ${QUICK_PARTY_PACE} 倍速。滿員立即出發，兩人一起等待 ${QUICK_PARTY_WAIT/1000} 秒也會出發。可在關卡圖鑑篩選支援的地圖。`,
        `Quick party matches a map at Normal difficulty and ${QUICK_PARTY_PACE}×. Depart when full or after two players wait ${QUICK_PARTY_WAIT/1000} seconds together. Filter the atlas for eligible maps.`,
          `O grupo rápido reúne jogadores no mesmo mapa, em dificuldade normal e velocidade ${QUICK_PARTY_PACE}×. A partida começa com o grupo completo ou após 2 pessoas esperarem ${QUICK_PARTY_WAIT/1000} segundos juntas. Filtre o atlas para ver os mapas disponíveis.`,`El grupo rápido busca un mapa en Normal a ${QUICK_PARTY_PACE}×. Sale al completarse o cuando dos jugadores esperan juntos ${QUICK_PARTY_WAIT/1000} segundos. Filtra el atlas para ver los mapas disponibles.`,`クイックパーティはノーマル、${QUICK_PARTY_PACE}倍速でマップごとに仲間を探します。満員になるか、2人が一緒に${QUICK_PARTY_WAIT/1000}秒待つと出発します。対象マップは図鑑で絞り込めます。`)) +
    article(t("掉落與選卡","Loot and choices", "Saque e escolhas","Botín y elecciones","ドロップと選択"),
      t("裝備、卡片與 T3 以上頭目掉落的寶石每人各得一份。只要有人還沒有對應寵物，全隊就有一次掉蛋判定。撿起蛋後，尚未擁有的隊員都能在結算時孵化。",
        "Each member gets a copy of all gear and cards, plus any jewels dropped by T3+ bosses. If anyone needs the pet, the party rolls once for its egg. Pick it up and everyone missing that pet hatches it at the end.",
          "Cada integrante recebe todos os equipamentos e cartas, além das gemas dos chefes T3 ou superiores. Se alguém precisar da mascote, o grupo tem uma chance de obter o ovo. Recolha-o para que todos que ainda não a tenham recebam a mascote no fim da partida.","Cada miembro recibe una copia de todo el equipo y las cartas, y de las gemas de jefes T3+. Si a alguien le falta la mascota, el grupo tira una vez por su huevo. Recógelo y nacerá al final para todos los que no la tengan.","全員が装備とカードをそれぞれ受け取り、T3以上のボスの宝石も同じです。ペットを持っていない人がいれば、パーティで1回卵を判定します。拾うと、持っていない全員が最後に孵化させます。"),
      t("肉類回復全隊共享。每人選自己的升級卡與寶箱。開啟累積升級時，由隊長按「升級」一起選，先處理寶箱。",
        "Meat heals the party. Choose your own upgrades and chests. With banked upgrades, the leader opens the choices for everyone, chests first.",
          "A carne cura o grupo. Escolha suas melhorias e baús. Com melhorias acumuladas, o líder abre as escolhas para todos, começando pelos baús.","La carne cura al grupo. Cada uno elige sus mejoras y cofres. Con mejoras acumuladas, el líder abre las elecciones para todos, primero los cofres.","肉はパーティ全員を回復します。強化と宝箱は各自で選びます。強化をためている場合はリーダーが全員の選択を開き、宝箱が先になります。"),
      t("治癒術本體共享，光耀之堂要站在範圍內。藥水投擲會找附近生命比例最低且不超過 80% 的存活角色，包含施放者。","Heal is shared. Stand in Sanctuary to recover. Potion Pitcher targets the lowest nearby living ally at or below 80% HP, including the caster.",
        "A Cura é compartilhada. Fique no Santuário para recuperar HP. Arremessar Poção prioriza o aliado vivo próximo com menos HP, até 80% do total, incluindo quem lançou a habilidade.","Curar se comparte. Quédate en Santuario para recuperarte. Lanzar poción apunta al aliado vivo cercano con menos HP, si tiene 80% o menos, incluido quien la lanza.","ヒールは共有されます。サンクチュアリの中に立つと回復します。ポーションピッチャーは、使用者も含めて近くにいるHP80%以下の仲間のうち最も低い人を回復します。")) +
    links("stages","run","friends","pvp"));

  add("friends",t("好友與聊天","Friends & chat", "Amigos e chat","Amigos y chat","フレンドとチャット"),t("玩家 ID、密語與私人廣場","Player IDs, whispers and P2P", "IDs, mensagens privadas e P2P","ID de jugador, susurros y P2P","プレイヤーID、ささやき、P2P"),"npc_kafra","payon",()=>
    article(t("建立好友名單","Add a friend", "Adicionar amigo","Añadir un amigo","フレンドを追加"),
      t("登入後從選角、廣場或南門打開「好友」，設定玩家 ID。用對方完整 ID 邀請，也能點南門玩家加入好友或查看裝備、狀態與天賦。同帳號共用好友與玩家名稱，名稱可以重複。",
        "Sign in and open Friends at character selection, in the plaza or at the gate. Set your player ID and invite by exact ID. Select players at the gate to inspect gear, stats and talents. Names may repeat. Characters share your friends and display name.",
          "Entre e abra Amigos na seleção de personagens, na praça ou no portão. Defina seu ID e convide pelo ID exato. Selecione jogadores no portão para ver equipamentos, atributos e talentos. Nomes podem se repetir. Seus personagens compartilham os amigos e o nome de exibição.","Inicia sesión y abre Amigos en la selección de personaje, la plaza o la puerta. Crea tu ID e invita por ID exacto. En la puerta, elige a un jugador para ver su equipo, atributos y talentos. Los nombres pueden repetirse. Tus personajes comparten amigos y nombre visible.","ログインし、キャラクター選択、広場、南門でフレンドを開きます。プレイヤーIDを決め、正確なIDで招待してください。南門でプレイヤーを選ぶと装備、ステータス、天賦を見られます。名前は重複することがあります。フレンドと表示名はキャラクター間で共有します。")) +
    article(t("聊天頻道與紀錄","Channels and history", "Canais e histórico","Canales e historial","チャンネルと履歴"),
      t("南門有公開聊天與聊天室，可建立公開房或密碼房。遠征中切換南門和隊伍頻道，傳送前先確認收件人。",
        "Use public chat or create an open or password-protected room at the gate. During expeditions check whether you are sending to the gate or the party.",
          "Use o chat público ou crie uma sala aberta ou com senha no portão. Nas expedições, confira se está escrevendo para o portão ou para o grupo.","Usa el chat público o crea una sala abierta o con contraseña en la puerta. En expedición, comprueba si escribes a la puerta o al grupo.","南門では公開チャットのほか、公開かパスワード付きの部屋を作れます。遠征中は送信先が南門かパーティかを確認してください。"),
      t("好友與公會成員共用密語視窗。在有開放聊天紀錄的站台，公會聊天與每段密語各保留最近 100 則，伺服器管理員可讀取。公會只顯示入會後訊息。南門點人或 /w 的臨時密語不存入這些紀錄。",
        "Friends and guildmates share a whisper panel. Sites with history keep up to 100 messages per conversation or guild, readable by the server administrator. Members see guild messages since joining. Temporary gate whispers and /w stay out of this history.",
          "Amigos e membros do clã usam o mesmo painel de mensagens privadas. Sites com histórico guardam até 100 mensagens por conversa ou clã, acessíveis à administração do servidor. Membros veem mensagens do clã desde a entrada. Mensagens privadas temporárias do portão e o comando /w não entram nesse histórico.","Amigos y miembros del gremio comparten el panel de susurros. Los sitios con historial guardan hasta 100 mensajes por conversación o gremio, legibles por el administrador del servidor. Los miembros ven los mensajes del gremio desde que entraron. Los susurros temporales de la puerta y /w no se guardan.","フレンドとギルドメンバーは同じささやき画面を使います。履歴対応サイトでは会話かギルドごとに最大100件を保存し、サーバー管理者も読めます。ギルドの発言は加入後のものだけ見られます。南門の一時的なささやきと /w は履歴に残りません。")) +
    article(t("P2P 私人廣場","Private P2P plaza", "Praça privada P2P","Plaza privada P2P","プライベートP2P広場"),
      t("從首頁開啟私人廣場，房主與每位朋友私下交換邀請碼和回應碼，兩分鐘內完成連線。最多八人含房主，房主要保持分頁開啟。","From the title screen, privately exchange invite and response codes with each guest within two minutes. The host must keep the tab open. Up to eight players including the host.",
        "Na tela inicial, troque os códigos de convite e resposta em particular com cada visitante em até 2 minutos. O anfitrião precisa manter a aba aberta. Até 8 jogadores, incluindo o anfitrião.","Desde la pantalla de título, intercambia en privado los códigos de invitación y respuesta con cada invitado en dos minutos. El anfitrión debe mantener la pestaña abierta. Hasta ocho jugadores, contando al anfitrión.","タイトル画面から、参加者ごとに招待コードと返信コードを2分以内に非公開で交換します。ホストはタブを開いたままにしてください。ホストを含めて最大8人です。")) + links("guild","online","saves"));

  const artifactTitle = t("公會神器與材料寶箱","Guild artifacts and material chests","Artefatos e baús de materiais","Artefactos y cofres de materiales","ギルド神器と素材の宝箱");
  const combatLinks = () => `<div class="wk-links">${wikiLink("news",factorTitle,"skill-damage")}${wikiLink("news",stunTitle,"stun")}${wikiLink("guild",artifactTitle,"artifacts")}</div>`;
  add("pvp",t("PvP 送怪戰與 PK 場","PvP survival & PK arena","Sobrevivência PvP e arena PK","Supervivencia PvP y arena PK","PvPサバイバルとPKアリーナ"),t("1v1、2v2 角色裝備戰","1v1 & 2v2 with character gear", "1×1 e 2×2 com equipamento próprio","1v1 y 2v2 con tu personaje y equipo","自分の装備で1v1と2v2"),"orc_hero","orc_village",()=>
    `<div data-wk-key="pk">` + box(t("PK 場","PK Arena","Arena PK","Arena PK","PKアリーナ"),
      p(t(`在南門找「PK 場管理員」。可單人或組成 2～${PK_TEAM_CAP} 人小隊，隊長設為隊伍目標後全員按準備。每場最多 ${PK_CAP} 人。帶自己的裝備、卡片、寶石、天賦與寵物，選滿技能並完成 ${PK_PICKS} 次強化後進場。點玩家鎖定，按 Tab 切換目標。`,
        `Talk to the PK Arena Manager at the South Gate. Enter solo or in a team of 2–${PK_TEAM_CAP}. The leader sets the destination and everyone readies up. Rooms hold ${PK_CAP}. Bring your gear, cards, jewels, talents and pet. Fill your skills and choose ${PK_PICKS} upgrades. Click to lock on and use Tab to switch targets.`,
        `Fale com o gerente da Arena PK no Portão Sul. Entre só ou em equipe de 2 a ${PK_TEAM_CAP}. O líder define o destino e todos confirmam. Até ${PK_CAP} por sala. Leve equipamentos, cartas, gemas, talentos e mascote. Escolha as habilidades e ${PK_PICKS} melhorias. Clique para mirar e use Tab para trocar de alvo.`,
        `Habla con el encargado de la Arena PK en la Puerta Sur. Entra solo o en un equipo de 2 a ${PK_TEAM_CAP}. El líder fija el destino y todos confirman. Máximo ${PK_CAP} por sala. Lleva tu equipo, cartas, gemas, talentos y mascota. Elige las habilidades y ${PK_PICKS} mejoras. Haz clic para fijar el objetivo y usa Tab para cambiarlo.`,
        `南門のPKアリーナ管理人からソロか2～${PK_TEAM_CAP}人で参加。リーダーが行き先を決め全員が準備します。1室${PK_CAP}人まで。自分の装備・カード・宝石・天賦・ペットが有効です。スキルを選び${PK_PICKS}回強化して入場。クリックでロックしTabで対象を切り替えます。`)) +
      p(t("公開場預設每天 20:30–23:00（台灣時間）開放，依隊內最高 GS 分級。填相同房號可全天約戰，不限 GS。",
        "Public rooms default to 20:30–23:00 daily in Taiwan, grouped by the highest GS on the team. Use the same room code at any hour to play without GS limits.",
        "Salas públicas abrem por padrão das 20:30 às 23:00 em Taiwan, pela maior GS da equipe. Use o mesmo código a qualquer hora sem limite de GS.",
        "Las salas públicas abren por defecto de 20:30 a 23:00 en Taiwán, según el mayor GS del equipo. Usen el mismo código a cualquier hora sin límite de GS.",
        "公開戦は通常毎日20:30～23:00（台湾時間）。チーム最高GSで振り分けます。同じ部屋番号なら終日GS制限なしで対戦できます。")) +
      p(`GS &lt; ${PK_LEVELS[0]} · GS ${PK_LEVELS[0]}–${PK_LEVELS[1]-1} · GS ≥ ${PK_LEVELS[1]}`) + combatLinks()) + "</div>" +
    article(t("快速對戰與指定邀戰","Quick match and challenges", "Partidas rápidas e desafios","Partida rápida y retos","クイックマッチと指名対戦"),
      t("南門按「快速對戰」。1v1 單人排隊，2v2 可單排或由隊長帶雙人隊排隊。也可開私人對戰房，或點南門玩家「邀請對戰」。指定 2v2 需要雙方各有兩人，由隊長發起。",
        "Use Quick Match at the gate. Queue alone for 1v1, alone or as a pair for 2v2. Create a private room or challenge a player directly. For a direct 2v2 challenge both sides need a two-player party and a leader invites.",
          "Use Partida rápida no portão. Entre sem grupo no 1×1 ou a sós ou em dupla no 2×2. Crie uma sala privada ou desafie um jogador. No desafio direto 2×2, os dois lados precisam de uma dupla e um líder envia o convite.","Usa Partida rápida en la puerta. En 1v1 vas solo, en 2v2 solo o en pareja. Crea una sala privada o reta a un jugador. En un reto 2v2, ambos lados necesitan un grupo de dos y reta el líder.","南門のクイックマッチを使います。1v1は1人、2v2は1人か2人で待機します。プライベートルームを作るか、プレイヤーを指名もできます。2v2の指名は両者とも2人パーティで、リーダーが招待します。"),
      t("帶入開戰時的角色等級、天賦、裝備、卡片、寶石與寵物。開戰後改裝留待下一場生效。","Your character level, talents, gear, cards, jewels and pet are fixed at launch. Later changes apply next match.",
        "Nível, talentos, equipamentos, cartas, gemas e mascote ficam fixos ao iniciar. Mudanças posteriores valem na próxima partida.","Nivel, talentos, equipo, cartas, gemas y mascota quedan fijados al empezar. Los cambios posteriores valen para el siguiente combate.","レベル、天賦、装備、カード、宝石、ペットは開始時に固定されます。その後の変更は次の対戦から反映されます。")) +
    article(t("送怪與勝負","Sending monsters and winning", "Envio de monstros e vitória","Enviar monstruos y ganar","モンスターの送り込みと勝敗"),
      t(`${stage(PVP_TRIP.stage).name} · ${PVP_TRIP.diff.pace}× · ${PVP_SECONDS/60} 分鐘。每次擊殺後 ${PVP_DELAY_MS/1000} 秒，同種怪物會送至對方場地。每次轉送 HP ×${PVP_FORWARD_HP}、攻擊 ×${PVP_FORWARD_DAMAGE}，來回累乘。轉送怪提供正常經驗的一半。`,
        `${stage(PVP_TRIP.stage).name} · ${PVP_TRIP.diff.pace}× · ${PVP_SECONDS/60} minutes. A kill sends that monster to the other side after ${PVP_DELAY_MS/1000}s. Each trip compounds HP ×${PVP_FORWARD_HP} and attack ×${PVP_FORWARD_DAMAGE}. Sent monsters give half EXP.`,
          `${stage(PVP_TRIP.stage).name} · ${PVP_TRIP.diff.pace}× · ${PVP_SECONDS/60} minutos. Cada monstro abatido vai para o outro lado após ${PVP_DELAY_MS/1000} s. A cada envio, o HP é multiplicado por ${PVP_FORWARD_HP} e o ataque por ${PVP_FORWARD_DAMAGE}. Monstros enviados dão metade da EXP.`,`${stage(PVP_TRIP.stage).name} · ${PVP_TRIP.diff.pace}× · ${PVP_SECONDS/60} minutos. Cada monstruo que matas pasa al otro lado a los ${PVP_DELAY_MS/1000} s. Cada viaje multiplica HP ×${PVP_FORWARD_HP} y ataque ×${PVP_FORWARD_DAMAGE}. Los enviados dan la mitad de EXP.`,`${stage(PVP_TRIP.stage).name} · ${PVP_TRIP.diff.pace}倍速 · ${PVP_SECONDS/60}分。倒したモンスターは${PVP_DELAY_MS/1000}秒後に相手側へ移ります。移るたびにHP×${PVP_FORWARD_HP}、攻撃×${PVP_FORWARD_DAMAGE}が重なります。送られたモンスターの経験値は半分です。`),
      t(`每 ${PVP_CHEST_SECONDS} 秒每隊多一個局內寶箱。陣亡不能復活，全滅提早結束。時間到先比生還人數，再比擊殺數，仍相同則平手。經驗和寶箱只在當場有效，沒有永久掉落。`,
        `Each team gets an extra chest every ${PVP_CHEST_SECONDS}s. No revives. A wipe ends the match. At time compare survivors, then kills, otherwise draw. EXP and chests apply only in this match. No permanent loot.`,
          `Cada equipe recebe um baú extra a cada ${PVP_CHEST_SECONDS} s. Não há ressurreição. A partida acaba se uma equipe for eliminada. Ao fim do tempo, comparam-se sobreviventes e depois abates. Se forem iguais, há empate. EXP e baús só valem nesta partida. Não há saque permanente.`,`Cada equipo recibe un cofre extra cada ${PVP_CHEST_SECONDS} s. No se puede revivir y la partida acaba si cae todo un equipo. Al agotarse el tiempo cuentan los supervivientes y luego las bajas; si no, es empate. EXP y cofres solo valen en esa partida. No hay botín permanente.`,`${PVP_CHEST_SECONDS}秒ごとに各チームへ宝箱が1個増えます。復活はなく、全滅すると終了します。時間切れなら生存人数、次に撃破数で決め、同じなら引き分けです。経験値と宝箱はその対戦だけで使い、永続ドロップはありません。`)) + links("online","war"));

  add("guild",t("公會","Guilds", "Clãs","Gremios","ギルド"),t("創會、申請入會、等級與研發","Joining, levels and research", "Entrada, níveis e pesquisa","Unirse, niveles e investigación","加入、レベル、研究"),"npc_minister","prt_castle",()=>
    article(t("加入或建立公會","Join or create", "Entrar ou criar","Unirse o crear","加入と作成"),
      t("登入並設定玩家 ID，從選角、廣場或南門開啟「公會」（Alt+G）。手機版廣場可從好友進入。同帳號共用一席。「加入公會」可依等級或最新成立排序，查看名額後直接申請，也能輸入完整公會名。",
        "Sign in, set your ID and open Guild (Alt+G) at character selection, plaza or gate. On mobile use Friends in the plaza. All characters share one seat. Sort by level or newest and apply from the list or by exact name.",
          "Entre na conta, defina seu ID e abra Clã (Alt+G) na seleção de personagens, na praça ou no portão. No celular, abra Amigos na praça. Seus personagens ocupam uma vaga. Ordene por nível ou criação e solicite entrada pela lista ou pelo nome exato.","Inicia sesión, crea tu ID y abre Gremio (Alt+G) en la selección de personaje, la plaza o la puerta. En el móvil, usa Amigos en la plaza. Todos tus personajes comparten una plaza. Ordena por nivel o recientes y solicita desde la lista o por nombre exacto.","ログインしてIDを決め、キャラクター選択、広場、南門でギルド（Alt+G）を開きます。スマホでは広場のフレンドから開けます。全キャラクターで1人分の枠を共有します。レベル順か新着順で並べ、一覧か正確な名前で申請してください。"),
      t("在南門完成「創會教學」領取華麗金屬。選會徽、輸入 2–16 字的公會名並確認，消耗一枚。具招募權限的會員可從好友、南門或成員分頁用玩家 ID 邀請。",
        "Complete the gate tutorial for an Emperium. Choose an emblem and a 2–16 character name and spend one Emperium. Recruiters can invite from Friends, the gate or by player ID in Members.",
          "Conclua o tutorial do portão para ganhar um Emperium. Escolha um emblema e um nome de 2 a 16 caracteres e gaste um Emperium. Recrutadores podem convidar pela lista de amigos, pelo portão ou por ID em Membros.","Completa el tutorial de la puerta para obtener un Emperium. Elige un emblema y un nombre de 2 a 16 caracteres y gasta un Emperium. Quien pueda reclutar invita desde Amigos, la puerta o por ID en Miembros.","南門のチュートリアルを終えるとエンペリウムがもらえます。エンブレムと2～16文字の名前を決め、エンペリウムを1個使います。勧誘権限のある人は、フレンド、南門、メンバー画面のIDから招待できます。")) +
    article(t("成員名單與招募","Members and recruitment", "Membros e recrutamento","Miembros y reclutamiento","メンバーと勧誘"),
      t("離線會員會顯示最後上線時間（台灣時間）。點選成員列可查看玩家 ID、最後遊玩的角色與管理選項。有招募權限的會員可在審核入會申請時查看裝備，並密語線上的申請人。",
        "Offline members show their last online time in Taiwan time when available. Expand a row for the player ID, last character and management options. Recruiters can inspect applicants’ gear and whisper to online applicants.",
          "Quando disponível, o último acesso de quem está offline aparece no horário de Taiwan. Expanda a linha para ver o ID, o último personagem e as opções de gestão. Recrutadores podem inspecionar candidatos e enviar mensagens privadas aos que estão online.","De los miembros desconectados se muestra la última conexión en hora de Taiwán, si está disponible. Despliega una fila para ver ID, último personaje y opciones. Quien recluta puede ver el equipo de los solicitantes y susurrarles si están conectados.","オフラインのメンバーは、分かる場合に最終接続を台湾時間で表示します。行を開くとプレイヤーID、最後のキャラクター、管理項目を確認できます。勧誘担当は申請者の装備を見られ、オンラインならささやけます。")) +
    article(t("公會改名","Renaming a guild", "Renomear o clã","Cambiar el nombre del gremio","ギルド名の変更"),
      t("只有會長能從「公會 → 情報 → 公會改名」免費改名。新名稱限 2～16 字。首次可立即改名，之後每次須間隔 5 天，移交會長不會重置。",
        "Only the leader can rename a guild, free of charge, under Guild → Info → Rename. Use 2–16 characters. The first change is immediate. Later changes require a five-day wait, even if leadership changes.",
          "Só o líder pode mudar o nome, de graça, em Clã → Informações → Renomear. Use de 2 a 16 caracteres. A primeira troca é imediata. Depois, aguarde 5 dias entre trocas, mesmo se o líder mudar.","Solo el líder puede cambiar el nombre, gratis, en Gremio → Información → Cambiar nombre. Usa de 2 a 16 caracteres. El primer cambio es inmediato. Los siguientes requieren cinco días de espera, aunque cambie el líder.","ギルド名はマスターだけが「ギルド → 情報 → 名前変更」で無料で変えられます。2～16文字です。1回目はすぐに変わり、2回目以降はマスターが代わっても5日待つ必要があります。"),
      t("成員、等級、研發、戰功、會徽與聊天紀錄都會保留。舊名稱會釋出，已結算的公會戰仍顯示當時的名稱。",
        "Members, level, research, merit, emblem and chat history carry over. The former name becomes available again. Completed sieges keep the name used at the time.",
          "Membros, nível, pesquisa, mérito, emblema e histórico do chat são preservados. O nome antigo volta a ficar disponível. Cercos concluídos mantêm o nome usado na época.","Se conservan miembros, nivel, investigación, mérito, emblema e historial. El nombre anterior queda libre. Los asedios terminados conservan el nombre de entonces.","メンバー、レベル、研究、戦功、エンブレム、チャット履歴は残ります。以前の名前は再び使えるようになります。終わった攻城戦は当時の名前のままです。")) +
    article(t("公會經驗與會徽","Guild EXP and emblems", "EXP e emblemas do clã","EXP del gremio y emblemas","ギルド経験値とエンブレム"),
      t("情報分頁每日簽到 +5，台灣時間午夜重置。通關遠征並同步雲端後每場 +1，每帳號每天最多五場。公會戰每次攻佔 +10，擊殺敵方玩家 +1。等級旁的「！」可查今日額度。",
        "Check in for +5 daily, resetting at midnight in Taiwan. Cloud-synced clears award +1 up to five per account per day. Siege captures give +10 and enemy kills +1. Check the ! by guild level for your quota.",
          "Registre presença para ganhar +5 por dia. A contagem reinicia à meia-noite em Taiwan. Vitórias sincronizadas com a nuvem dão +1, até 5 por conta ao dia. Conquistas em cercos dão +10 e abates de inimigos, +1. Confira sua cota no ! ao lado do nível do clã.","Registra tu asistencia para +5 al día; se reinicia a medianoche en Taiwán. Las victorias sincronizadas dan +1, hasta cinco por cuenta y día. En el asedio, cada captura da +10 y cada baja +1. Mira el ! junto al nivel para ver tu cuota.","毎日の出席で+5、台湾時間の0時にリセットされます。クラウド同期済みのクリアは+1で、アカウントごとに1日5回までです。攻城戦の占領は+10、敵の撃破は+1です。残り回数はギルドレベル横の「!」で確認できます。"),
      t("升到 Lv.2 至 Lv.6 依序需要 50、100、200、400、800 EXP。Lv.2 起會長能上傳 5 MB 以內的 PNG、JPG、WebP 或 BMP，裁切為 64 × 64 後送審，通過前保留原圖。",
        "Levels 2–6 cost 50, 100, 200, 400 and 800 EXP. From level 2 the leader can crop a PNG, JPG, WebP or BMP of up to 5 MB to 64 × 64 for review. The old emblem remains until approval.",
          "Os níveis 2 a 6 custam 50, 100, 200, 400 e 800 de EXP. A partir do nível 2, o líder pode recortar um PNG, JPG, WebP ou BMP de até 5 MB para 64 × 64 e enviar para análise. O emblema antigo fica até a aprovação.","Los niveles 2 a 6 cuestan 50, 100, 200, 400 y 800 EXP. Desde el nivel 2, el líder puede recortar un PNG, JPG, WebP o BMP de hasta 5 MB a 64 × 64 y enviarlo a revisión. El emblema anterior se mantiene hasta la aprobación.","レベル2～6には50、100、200、400、800の経験値が必要です。レベル2からマスターは5 MBまでのPNG、JPG、WebP、BMPを64 × 64に切り抜いて審査に出せます。承認されるまで前のエンブレムが残ります。")) +
    `<div data-wk-key="artifacts">` + box(artifactTitle,
      p(t("會長在「公會 → 寶箱」用 25 戰功開 1 箱，250 戰功開 10 箱。每箱一件材料，全會共用。連續 9 箱沒抽中魔法鐵鏈，第 10 箱必得。抽中就重新計算，十連也逐箱計算。",
        "In Guild → Chests, the leader spends 25 merit for one chest or 250 for ten. Each gives one shared material. After nine misses, the tenth guarantees a Magic Chain. Finding one resets the guild’s count, even within a ten-pack.",
        "Em Clã → Baús, o líder gasta 25 de mérito por baú ou 250 por dez. Cada um dá um material compartilhado. Após nove sem Corrente Mágica, o décimo garante uma. Cada corrente zera a contagem do clã, mesmo em pacotes de dez.",
        "En Gremio → Cofres, el líder gasta 25 de mérito por cofre o 250 por diez. Cada uno da un material compartido. Tras nueve sin Cadena mágica, el décimo garantiza una. Cada cadena reinicia la cuenta del gremio, incluso en lotes de diez.",
        "会長はギルドの宝箱で戦功25で1箱、250で10箱を開けます。1箱に共有素材1つ。魔法の鎖が9回連続で出ないと10箱目に確定。10連でも1箱ずつ数え、出るとギルドのカウントがリセットされます。")) +
      p(t("每件需要神聖岩石碎片 20、福金之魂 7、霧尼之魂 7、魔法鐵鏈 5。太陽神頭盔另需太陽神的象徵 1。會長可重複鍛造。",
        "Each copy costs 20 Sacred Rock Fragments, 7 Huginn Souls, 7 Muninn Souls and 5 Magic Chains. The helm also needs a Symbol of the Sun God. The leader can forge multiple copies.",
        "Cada peça custa 20 Fragmentos de Rocha Sagrada, 7 Almas de Huginn, 7 de Muninn e 5 Correntes Mágicas. O elmo também exige um Símbolo do Deus Sol. O líder pode forjar várias cópias.",
        "Cada pieza cuesta 20 fragmentos de roca sagrada, 7 almas de Huginn, 7 de Muninn y 5 cadenas mágicas. El casco requiere además un símbolo del dios del sol. El líder puede forjar varias copias.",
        "1個につき神聖な岩の欠片20、フギンの魂7、ムニンの魂7、魔法の鎖5が必要です。兜には太陽神の象徴も1つ必要です。会長は複数個作れます。")) +
      newsTable([uiText("神器"),t("租用效果","Rental bonus","Bônus do aluguel","Efecto del alquiler","レンタル効果")],[
        [uiText("雷神之錘"),uiText("傷害")+" +10%"],
        [uiText("雷神腰帶"),"STR / INT / DEX +15"],
        [uiText("史雷普尼爾之靴"),t("移動速度與最大 HP","Speed and max HP","Velocidade e HP máximo","Velocidad y HP máx.","移動速度と最大HP")+" +12%"],
        [uiText("女神頸鍊"),"STR / AGI / VIT / INT / DEX / LUK +8"],
        [uiText("太陽神頭盔"),t("減傷 10%。取代頭上與頭中外觀，保留原裝備能力。","10% damage reduction. Replaces upper and middle headgear looks, keeping their stats.","Redução de dano de 10%. Substitui a aparência superior e central sem alterar atributos.","Reducción de daño del 10%. Sustituye la apariencia superior y media y mantiene los atributos.","被ダメージ10%減。上段・中段は外見のみ変わり、能力は維持します。")],
      ]) +
      p(t("從「神器租借」免費借用，每位會員同時限一件，借期 2 小時，離線照常計時。一般單人與組隊遠征、公會戰、PK 場有加成，公平 PvP 只顯示外觀。到期、歸還或會長收回時，加成立即結束。",
        "Borrow one artifact per member for free for two hours, including offline time. Bonuses apply in regular solo and party expeditions, sieges and PK. Fair PvP shows the appearance only. Bonuses end on expiry, return or recall.",
        "Cada membro pode alugar uma peça grátis por duas horas, mesmo offline. Bônus valem nas expedições normais solo ou em grupo, cercos e arena PK. No PvP justo só aparece o visual. O bônus acaba ao expirar, devolver ou recolher.",
        "Cada miembro puede tomar una pieza gratis durante dos horas, incluso sin conexión. Hay bonos en expediciones normales individuales y de grupo, asedios y arena PK. En PvP equitativo solo se ve el aspecto. Terminan al vencer, devolver o recuperar la pieza.",
        "会員1人につき同時に1個を無料で2時間借りられ、オフラインでも時間が進みます。通常のソロ・パーティ遠征、攻城戦、PKアリーナで有効。公平PvPは外見のみです。期限切れ・返却・回収で効果が終了します。"))) + "</div>" +
    article(t("研發與權限","Research and permissions", "Pesquisa e permissões","Investigación y permisos","研究と権限"),
      t("Lv.3 起每級 1 點，滿級共 4 點。只限會長研發，每次用 1 點且無法退點。擴編每級加一席，從 12 人增至最多 16 人。水晶生命讓華麗金屬 HP +10%，水晶回復將預設每次回血由 1% 提到 2%。",
        "One point per level from Lv.3, four in total. Only the leader can spend points. Research costs one point per rank and is permanent. Expansion adds one seat from 12 to 16. Crystal HP adds 10% and Recovery raises default healing from 1% to 2%.",
          "A partir do nível 3, o clã recebe 1 ponto por nível, até 4. Só o líder gasta os pontos. Cada nível de pesquisa custa 1 ponto e é permanente. A expansão acrescenta 1 vaga por nível, de 12 a 16. Vida do cristal adiciona 10% e Recuperação eleva a cura padrão de 1% para 2%.","Un punto por nivel desde Lv.3, cuatro en total. Solo el líder puede gastarlos. Cada rango cuesta un punto y es permanente. Expansión sube las plazas de 12 a 16. HP del cristal suma 10% y Recuperación sube la curación base del 1% al 2%.","Lv.3からレベルごとに1ポイント、合計4ポイントです。使えるのはマスターだけです。研究は1ランク1ポイントで、元に戻せません。定員拡張は12人から16人まで1人ずつ増えます。金属HPは10%増え、回復は基本の1%から2%に上がります。"),
      t("研發「緊急呼叫」後，會長或在「職位」獲授權施放公會技能的會員，可從戰況立即復活場內陣亡會員。每場全會共用一次。","After researching Emergency Call, the leader or an authorized rank can revive fallen members in battle from Status once per siege for the whole guild.",
        "Após pesquisar Chamado de Emergência, o líder ou alguém com permissão pode reviver membros caídos pelo painel de estado. O clã inteiro pode usar esse recurso uma vez por cerco.","Tras investigar Llamada de emergencia, el líder o un rango autorizado puede revivir en combate a los miembros caídos desde Situación, una vez por asedio para todo el gremio.","緊急招集を研究すると、マスターか権限のある役職が、戦闘中の「戦況」から倒れたメンバーを復活させられます。攻城戦ごとにギルド全体で1回です。")) + links("war","friends"));
  add("war",t("普隆德拉公會戰","Prontera siege", "Cerco de Prontera","Asedio de Prontera","プロンテラ攻城戦"),t("攻城配置、華麗金屬與戰功","Loadouts, Emperium and merit", "Configurações, Emperium e mérito","Configuración, Emperium y mérito","出撃設定、エンペリウム、戦功"),"orc_hero","prt_castle",()=>
    article(t("戰前準備","Preparation", "Preparação","Preparación","準備"),
      t("按「公會 → 情報 → 公會戰」。預設每個整點開新場，每場 60 分鐘。先看「戰況」確認時段、場次與規則。下列為預設值，開戰時間、血量、傷害及計分依站台設定。",
        "Open Guild → Info → Siege. By default a 60-minute round begins every hour. Check Status for the schedule and current rules. Timing, HP, damage and scoring can differ from the defaults below.",
          "Abra Clã → Informações → Cerco. Por padrão, uma rodada de 60 minutos começa a cada hora. Confira horários e regras no painel de estado. Tempo, HP, dano e pontuação podem diferir dos padrões abaixo.","Abre Gremio → Información → Asedio. Por defecto empieza una ronda de 60 minutos cada hora. Mira en Situación el horario y las reglas vigentes. Horarios, HP, daño y puntuación pueden diferir de los valores de abajo.","「ギルド → 情報 → 攻城戦」を開きます。初期設定では60分の戦いが毎時始まります。日程と現在のルールは「戦況」で確認してください。時間、HP、ダメージ、得点は下の初期値と異なることがあります。"),
      t("素質點數依出戰角色等級計算，與場內等級無關。預設帶入角色目前的六圍，可自由重配並存入五格紀錄，不會改動角色。點數不足時無法載入該配置。",
        "Your character level determines the stat budget independently of battlefield levels. Start with your current stats, redistribute points and save up to five presets without changing your character. Loading a preset requires enough points.",
        "Os pontos de atributo dependem do nível do personagem, sem contar os níveis da batalha. Redistribua seus atributos atuais e salve até cinco configurações sem alterar o personagem. É preciso ter pontos suficientes para carregar uma configuração.",
        "Los puntos de atributo dependen del nivel de tu personaje, sin contar los niveles de batalla. Redistribuye tus atributos actuales y guarda hasta cinco configuraciones sin cambiar tu personaje. Para cargar una configuración necesitas suficientes puntos.",
        "ステータスポイントは出撃キャラのレベルで決まり、戦場レベルの影響を受けません。現在の能力値から自由に振り直し、5件まで保存できます。元のキャラには影響しません。ポイントが不足する記録は読み込めません。"),
      t("依序設定職業天賦、出戰技能、制式裝備與卡片。可重新帶入角色天賦，攻城配點獨立保存。同公會可組 2–3 人隊伍，每人都要按「組隊進場」。",
        "Set talents, skills, issued gear and cards. Import your character talents or adjust the separate siege build. Each member must confirm party entry. Form a party of 2–3 guildmates.",
          "Escolha talentos, habilidades, equipamentos fornecidos e cartas. Importe talentos do personagem ou ajuste a configuração separada do cerco. Forme um grupo com 2 ou 3 membros do clã. Todos precisam confirmar a entrada.","Elige talentos, habilidades, equipo asignado y cartas. Puedes importar los talentos de tu personaje o ajustar la configuración propia del asedio. Cada miembro debe confirmar la entrada en grupo. Forma un grupo de 2 o 3 miembros del gremio.","天賦、スキル、支給装備、カードを決めます。キャラクターの天賦を取り込むことも、攻城戦用に別に調整することもできます。パーティ入場は全員の確認が必要です。同じギルドの2～3人で組んでください。")) +
    article(t("天賦與制式裝備","Talents and issued gear", "Talentos e equipamentos fornecidos","Talentos y equipo asignado","天賦と支給装備"),
      t("一轉有 50 點天賦和 4 個技能欄。二轉開放第 5 欄，另有一條專精與 50 點。進階二轉與覺醒後的兩條專精共用 100 點。天賦指定的開局技能優先占格，進場後只能強化已攜帶的技能。",
        "First jobs get 50 talent points and four skill slots. Second jobs add a fifth slot and a 50-point specialization. Advanced jobs and awakened second jobs share 100 points across two specializations. Talent-granted starters take priority. Only equipped skills can be upgraded in battle.",
          "A primeira classe tem 50 pontos de talento e 4 espaços de habilidade. A segunda acrescenta um 5º espaço e uma especialização de 50 pontos. Classes avançadas e segundas classes despertas dividem 100 pontos entre duas especializações. Habilidades iniciais dos talentos têm prioridade. Só habilidades equipadas podem melhorar em batalha.","Las primeras clases tienen 50 puntos de talento y cuatro ranuras. Las segundas añaden una quinta y una especialización de 50 puntos. Las avanzadas y las segundas clases despertadas reparten 100 puntos entre dos. Las habilidades iniciales por talentos tienen prioridad. En combate solo se mejoran las habilidades equipadas.","一次職は天賦50ポイントとスキル枠4つです。二次職は5つ目の枠と50ポイントの専門が加わります。上位職と覚醒した二次職は2つの専門で100ポイントを共有します。天賦による開始スキルが優先されます。戦闘中は持ち込んだスキルだけを強化できます。"),
      t("制式武器各有 4 孔，其他部位各 2 孔。同一張卡全身只能插一次，無須持有，也不消耗庫存。背包裝備的數值、詞綴與精煉不會帶入。",
        "Each issued weapon has four sockets. Other pieces have two each. Equip each card only once. Cards need no inventory copy and consume none. Your inventory gear stats, affixes and refines stay outside.",
          "Cada arma fornecida tem 4 encaixes. Outras peças têm 2. Use cada carta uma única vez. Não é preciso ter a carta no inventário e nenhuma é consumida. Atributos, bônus e refinos do equipamento do inventário não entram no cerco.","Cada arma asignada tiene cuatro ranuras y las demás piezas, dos. Cada carta se equipa una sola vez. No necesitas tenerlas ni se gastan. Los atributos, afijos y refines de tu equipo propio no entran.","支給武器のスロットは4つ、ほかは2つです。同じカードは1枚だけ装着できます。カードを持っている必要はなく、消費もしません。自分の装備の能力、追加効果、精錬は持ち込めません。")) +
    article(t("技能判定與冷卻","Skill hits and cooldowns", "Golpes e recargas","Golpes y enfriamientos","命中とクールタイム"),
      t("公會戰由伺服器判定傷害和冷卻。多段攻擊與持續傷害會在施放時合併結算。斷線、離場換裝或復活後，仍要等剩餘冷卻時間結束才能再次施放。",
        "The server resolves siege damage and cooldowns. Multi-hit attacks and damage over time resolve together on cast. Disconnecting, leaving to change equipment or reviving keeps the remaining cooldown.",
          "O servidor calcula o dano e a recarga do cerco. Ataques múltiplos e dano contínuo são calculados de uma vez ao lançar a habilidade. Desconectar, sair para trocar de equipamento ou reviver preserva a recarga restante.","El servidor calcula el daño y los enfriamientos. Los golpes múltiples y el daño continuo se resuelven juntos al lanzar. Desconectarte, salir a cambiar equipo o revivir conserva el enfriamiento restante.","攻城戦のダメージとクールタイムはサーバーが計算します。多段攻撃と継続ダメージは発動時にまとめて処理します。切断、装備変更の退場、復活をしても残りクールタイムは変わりません。")) +
    combatLinks() +
    article(t("戰場等級與補箱","Battle level and catch-up chests", "Nível de batalha e baús de recuperação","Nivel de batalla y cofres de recuperación","戦場レベルと追いつき宝箱"),
      t("撿取經驗寶石會提高戰場共用等級。中途進場可補選，個人額外經驗最多再升 5 級。選卡、開箱和選神祇時戰鬥會繼續。",
        "Gather EXP gems to raise the shared battle level. Late arrivals catch up. Personal bonuses grant up to five more levels. Battle continues during card, chest and deity choices.",
          "Colete gemas de EXP para aumentar o nível compartilhado. Quem chega depois acompanha o nível do grupo. Bônus pessoais dão até 5 níveis extras. A batalha continua enquanto você escolhe cartas, baús e divindades.","Recoge gemas de EXP para subir el nivel compartido. Quien llega tarde se pone al día. Los bonos personales dan hasta cinco niveles más. El combate sigue mientras eliges cartas, cofres y deidad.","経験値の宝石を集めると共有の戦場レベルが上がります。遅れて来た人も追いつけます。個人ボーナスで最大5レベル上乗せされます。カード、宝箱、神の選択中も戦闘は続きます。"),
      t("共用等級每 5 級保底 1 箱，未達保底會免費補足，還可付費多開 2 箱。例如戰場 Lv 20 時保底 4 箱，最多 6 箱。",
        "Every five shared levels guarantee one chest. Missing chests are free. Pay to open up to two more. At battle level 20, four chests are guaranteed and six are possible.",
          "A cada 5 níveis compartilhados, você garante um baú. Os baús que faltarem são grátis. Pague para abrir até 2 extras. No nível 20, são 4 garantidos e até 6 no total.","Cada cinco niveles compartidos garantizan un cofre. Los que te falten son gratis. Puedes pagar para abrir hasta dos más. Con nivel 20 hay cuatro garantizados y seis como máximo.","共有レベル5ごとに宝箱が1個保証され、足りない分は無料です。さらに2個まで有料で開けられます。戦場レベル20では4個が保証され、最大6個です。")) +
    article(t("攻守交替","Capturing the Emperium", "Conquista do Emperium","Capturar el Emperium","エンペリウムの占領"),
      t("守方優先進場 5 秒。攻方擊破華麗金屬後，最後一擊的公會接手防守。5 秒後回到準備畫面，金屬滿血重生並有 30 秒保護。基礎生命 182,000，連續 10 秒未受傷後每 3 秒回復 1%。",
        "Defenders enter five seconds early. The guild landing the final hit defends next. After five seconds players return to preparation. The Emperium respawns with full HP and 30 seconds of protection. Base HP is 182,000. After ten seconds without damage, it heals 1% every three seconds.",
          "Defensores entram 5 segundos antes. O clã que der o último golpe passa a defender. Após 5 segundos, os jogadores voltam à preparação. O Emperium reaparece com HP cheio e 30 segundos de proteção. O HP base é 182.000. Após 10 segundos sem sofrer dano, recupera 1% a cada 3 segundos.","Los defensores entran cinco segundos antes. El gremio que da el último golpe pasa a defender. Cinco segundos después, todos vuelven a la preparación. El Emperium reaparece con todo el HP y 30 segundos de protección. Su HP base es 182.000. Tras diez segundos sin daño, recupera 1% cada tres segundos.","防衛側は5秒早く入場します。最後の一撃を与えたギルドが次の防衛側です。5秒後に全員が準備に戻ります。エンペリウムは満タンで復活し、30秒間守られます。基本HPは182,000です。10秒間ダメージがないと3秒ごとに1%回復します。"),
      t("同公會免傷。陣亡首次等 7 秒，每次增加 3 秒，最多 30 秒。華麗金屬被擊破時，所有人的陣亡次數歸零，當下的復活倒數也會取消。整隊入場前須等全員復活。","Guildmates cannot hurt each other. Respawn takes seven seconds, then three more per death up to 30. When the Emperium breaks, everyone’s death count resets and any current respawn timers end. A party must wait for everyone to revive.",
        "Membros do mesmo clã não podem se ferir. O tempo para reviver começa em 7 segundos e aumenta 3 por morte, até 30. Quando o Emperium é destruído, a contagem de mortes de todos volta a zero e a espera para reviver é cancelada. O grupo precisa esperar todos reviverem.","Los miembros del gremio no se hacen daño. Revivir tarda siete segundos, más tres por cada muerte hasta 30. Al romperse el Emperium, se reinicia el contador de muertes de todos y se cancela cualquier espera para revivir. Un grupo debe esperar a que todos revivan.","同じギルドの仲間は傷つけられません。復活は7秒で、倒れるたびに3秒増え、最大30秒です。エンペリウムが破壊されると、全員の死亡回数がリセットされ、その時点の復活待ちも解除されます。パーティは全員の復活を待つ必要があります。")) +
    article(t("排名與戰功分開計算","Ranking and merit", "Classificação e mérito","Clasificación y mérito","順位と戦功"),
      t("每次攻佔得 1 分，原城主開場加 1 分，結束時守方加 5 分。總分最高者成為城主。同分依序看原城主、擊殺數、先達成者。最後守方與結算城主可能不同。",
        "Each capture scores one point. By default the opening owner gains one point and the final defender gains five. Highest score wins. Break ties by opening owner, then kills, then earliest achievement. The final defender may differ from the winner.",
          "Cada conquista vale 1 ponto. Por padrão, o dono inicial ganha 1 ponto e o defensor final, 5. Vence a maior pontuação. O desempate prioriza o dono inicial, depois os abates e por fim quem atingiu o resultado primeiro. O defensor final pode ser diferente do vencedor.","Cada captura vale un punto. Por defecto, el dueño inicial gana un punto y el defensor final cinco. Gana la mayor puntuación. En empate: dueño inicial, bajas y quien llegó primero. El defensor final puede no ser el ganador.","占領1回で1点です。初期設定では開始時の城主に1点、最後の防衛側に5点が入ります。最高得点の勝ちです。同点なら開始時の城主、撃破数、先に到達した順です。最後の防衛側が勝者とは限りません。"),
      t("正常結算後，每次攻佔 +5 戰功、每次擊殺 +1，結算城主另得 100。開場與守城加分只影響排名。戰功跨場累積，全公會共用，取消的場次不計。「戰況」顯示本場戰功，公會情報頁可查餘額。",
        "On settlement each capture earns five merit, each kill one and the winning guild another 100. Opening and defense bonuses affect ranking only. Guild merit carries over. Cancelled matches earn none. Check Status for this round and Guild Info for your balance.",
          "Ao final, cada conquista dá 5 de mérito, cada abate dá 1 e o clã vencedor ganha mais 100. Os bônus de posse inicial e defesa só afetam a classificação. O mérito fica no clã. Partidas canceladas não dão mérito. Consulte o painel de estado para a rodada e as informações do clã para o saldo.","Al terminar, cada captura da cinco de mérito, cada baja uno y el gremio ganador otros 100. Los bonos de inicio y defensa solo afectan a la clasificación. El mérito se acumula. Las partidas canceladas no dan nada. Mira esta ronda en Situación y tu saldo en la información del gremio.","終了時に占領1回で5、撃破1回で1、勝利ギルドにはさらに100の戦功が入ります。開始時と防衛のボーナスは順位だけに影響します。戦功は累積します。中止された戦いでは入りません。今回の分は「戦況」、残高はギルド情報で確認してください。")) + links("guild","pvp"));

  return {sections:[...pages.values()],groups,translate:tr};
}
