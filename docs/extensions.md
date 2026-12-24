# 本機 MOD 與插件開發

遊戲目錄為 `ro-survivors-frontend-2026-12-02/`。擴充功能使用瀏覽器原生 ES 模組，開發時直接執行 `python3 serve_local.py`。不需要重編譯遊戲主程式。只匯入自己信任的程式碼，插件和遊戲享有相同的網頁權限，可以讀寫這個來源的存檔。這個介面沒有提供沙箱或遠端安裝。

## 試跑範例

1. 在遊戲目錄的 [extensions/local.js](../ro-survivors-frontend-2026-12-02/extensions/local.js) 加入範例的匯入，並更新 `mods` 陣列。保留後面的停用設定與 `localExtensions` 匯出。
2. 用本機伺服器開啟遊戲，建議使用獨立的瀏覽器設定檔測試。若舊頁面已由 Service Worker 接管，可關閉舊分頁後重新進入，或使用新的本機連接埠。
3. 以單人模式進入普隆德拉原野。第一波怪物池會多出「觀察用果凍」，沿用現有圖集與掉落。左下角顯示擊倒數，離場後自動清除。
4. 移除範例的匯入與清單項目即可停用範例。測試中途存檔時，續玩前應保留相同的模組及素材，遊戲不會把模組原始碼寫入角色存檔。

```js
import { fieldStudy } from "./examples/field-study.js";
const mods = [p2p, fullarea, costumes, guide, pkArena, fieldStudy];
```

完整實作見 [field-study.js](../ro-survivors-frontend-2026-12-02/extensions/examples/field-study.js)。預設註冊 `p2p`、`fullarea`、`costumes`、`guide` 與 `pk-arena`。網址參數 `?nomod=p2p&nomod=field-study` 可暫時略過指定 ID 的註冊，`?nop2p=1` 也可單獨停用私人廣場。靜態匯入仍會執行，因此模組頂層應避免副作用。若要完全移除程式碼，請同時刪除匯入及清單項目，再移除模組目錄。

建議每個 MOD 使用自己的 `extensions/<id>/` 目錄，入口只需匯出含有 `id`、`apiVersion` 與 `hooks` 的物件。重型功能可等玩家操作後再以相對路徑動態匯入。離線清單會自動包含目錄中的 JS、CSS、JSON。請避免從查詢參數讀取模組路徑或執行遠端程式碼。

### 地面技能全範圍命中

`fullarea` 讓暴風雪、怒雷強擊、隕石術、崩裂術、雷爆術、箭矢暴雨、火炎花與尋找礦石的每一擊都命中當下在施放範圍內的敵人。特效與擊退來源沿用隨機落點，單次傷害與攻擊次數維持原值。敵人留在範圍內會受到更多次傷害。網址加上 `?nomod=fullarea` 即可恢復原先的落點判定。

### 時裝

`costumes` 在南門左下角加入一位時裝設計師，角色可以換上全身時裝，其他玩家也看得到。新增自己的時裝只需要圖片，做法見[新增自己的時裝](costumes.md)。網址加上 `?nomod=costumes` 即可停用。

### 問圖書館員

`guide` 在 Wiki 加入「問圖書館員」一頁，只在繁體中文介面顯示。Wiki 首頁與搜尋結果也有入口。AI 依 Wiki 與目前角色進度回答，每段附上按鈕，直接翻到對應條目，按「返回」回到對話。只有登入的註冊玩家可以發問，頁面會顯示當天剩餘題數。回答來自獨立的問答服務，架設與更新方式見 [server/GAME-GUIDE.md](../server/GAME-GUIDE.md)。網址加上 `?nomod=guide` 即可停用。

### 單人倍速戰鬥的省效能更新

[standalone-battle-pace.js](../ro-survivors-frontend-2026-12-02/standalone-battle-pace.js) 直接整合在引擎，不屬於上方清單。單人戰鬥的一張畫面需要計算兩次以上時，移動、碰撞、傷害與掉落照樣逐次計算，怪物貼圖、特效、鏡頭與天氣只在最後更新一次。觸控裝置在 2×、3× 持續跑不順時，會依序限制為 30 張 1 倍、30 張 0.75 倍、20 張 0.6 倍解析度，等級保留到分頁關閉。切回 1× 或離開戰鬥即恢復玩家設定，存檔的設定不變。組隊、公會戰、世界王與 PvP 不啟用。網址加上 `?nomod=mobile-speed` 可停用並比較。

## API 第 1 版

| 欄位 | 約定 |
| --- | --- |
| `id`、`apiVersion` | 必填。ID 以小寫英文字母起頭，可含小寫字母、數字、底線、連字號，版本為數字 `1`。 |
| `requires` | 依賴的模組 ID 陣列。系統先安裝依賴，再依清單順序處理其餘項目。 |
| `groundCoverage` | 地面連擊技能 ID 對應的施放半徑比例，每個 ID 只能註冊一次。`1` 涵蓋整個施放範圍，`0.5` 取一半半徑，最小為原落點半徑。`0` 或未指定時沿用原落點判定。 |
| `monsters` | 每筆有唯一的 `id`、`name`、`level`、`hp`、`speed`、`damage`、`exp`、`radius`。預設以 ID 查圖集，亦可用 `sprite` 指定既有素材。 |
| `translations` | 依語言分組的原文字串與譯文。相同語言的擴充鍵不可重複。未命中時沿用遊戲原有翻譯。 |
| `gearSources` | 以自己的怪物 ID 對應已註冊的掉落來源，複製裝備掉落，不複製卡片。跨模組使用時宣告 `requires`。 |
| `gearExtras` | 以怪物 ID 對應額外的 `[{ id, rate }]`，追加至 `gearSources` 複製的裝備清單。來源怪物的掉落維持不變。 |
| `gearDrops` | 以自己的怪物 ID 對應 `[{ id, rate }]`，使用遊戲既有裝備 ID 與掉落率單位。同一怪物只能選擇一種裝備來源。明列和複製的掉落都會核對遊戲的裝備定義，僅有物品圖示的 ID 無法註冊。 |
| `soloWaves` | 每筆含 `stage`、從 0 起算的 `wave` 與自己的普怪 `monster`。只為這次一般單人遠征複製並擴充怪物池。組隊、回放、無盡之塔、競技場、季節活動及劇情專用關卡沿用原有波次。古城首次救援與劇情續玩也沿用原波次，通關後的一般遠征才會套用 MOD。 |
| `townNpcs` | 南門的 NPC，每筆含唯一的 `id`、圖集 `sheet`、`name`、`action`（交談提示）、`southGate`（`{ x, y, dir }`）及 `open(context)`。`name` 與 `action` 寫繁體中文，其他語言的譯文放在介面文字表（`standalone-ui-*.js`）。選填的非同步函式 `available()` 回傳 `false` 時，這次進南門不會出現這個 NPC。座標以城門中線與出生列為原點，單位為格。`context` 見[自訂戰鬥場景](#自訂戰鬥場景)。 |
| `partyTrips` | 南門隊伍的目的地，每筆含 `stage`、`name`、回傳純文字說明的 `summary(trip)` 與 `enter(context)`。`stage` 也要加入 `standalone-party-protocol.js` 的 `validatePartyTrip`、`partyHuntTrip` 與戰鬥服務的 `grounds`，由服務替全隊保留位置並發票券。`context` 另含這位隊員的 `ticket`，見[自訂戰鬥場景](#自訂戰鬥場景)。 |
| `composeLook` | 選用的非同步函式，讓 MOD 畫出整個角色，見下方「自訂角色外觀」。 |
| `hooks` | 使用下表的生命週期函式。掛鉤的回傳值可為同步清理函式。 |

| 掛鉤 | 可讀資料與時機 |
| --- | --- |
| `ready` | 首頁就緒後收到 `language`，頁面結束時清理。 |
| `town` | 地圖就緒後收到 `map`、`language`、`say(es, en, zh, pt, ja)`、`addNpc(npc)`、`openStylist(opener, title)` 與 `announce(title, detail)`。`announce` 在南門顯示公告條並寫入自己的聊天列，其他玩家看不到，在噴泉廣場沒有作用。噴泉廣場為 `prontera_plaza`，南門為 `prt_fild08`。一般角色在噴泉廣場另有選用的 `usePlaza`。 |
| `battle` | 戰鬥建立後收到 `stage`、`job`、`party`、`resumed`、`language` 與 `stats()`。一般戰鬥讀檔與無盡之塔續玩都會將 `resumed` 設為真。呼叫 `stats()` 取得當下的 `time`、`kills`、`level` 快照。 |
| `stylist` | 開啟造型師視窗時收到 `opener`（造型師本人為 `stylist`，其他為 `openStylist` 傳入的代號）、`panel`（視窗元素）、`draft`（尚未套用的外觀，可以修改）、`say(es, en, zh, pt, ja)`、`changed()` 與 `useTab(tab)`。修改 `draft` 後呼叫 `changed()`。`tab` 提供 `refresh()`、`note()` 與 `showsCustomLook()`。目前存檔只保留 `costume` 與 `costumeFx` 兩個擴充欄位。關閉視窗時清理。 |
| `wiki` | 開啟 Wiki 時收到 `language`、`addPage(page)`、`character()` 與 `account()`。關閉 Wiki 時清理。 |

`addNpc({ id, sheet, name, action, x, y, dir, open })` 在目前的廣場加入一位 NPC。`sheet` 為圖集清單中的 ID，`x`、`y` 為碰撞地圖的格數，從左上角算起。位置不能站立時，會改用最近的可站立格。玩家靠近並對話時執行 `open()`，離開廣場時自動移除。`openStylist(opener, title)` 以指定的標題開啟造型師視窗，讓 MOD 沿用預覽、復原與套用按鈕。

`character()` 回傳目前角色的進度快照，每次呼叫都重新讀取存檔。內容包含職業、等級、GS、素質、戰績、裝備、卡片與材料庫存、天賦、寵物及各關卡的解鎖條件，名稱使用目前語言。不含角色名稱、ID、聊天與帳號。沒有角色時為 `null`。

`addPage({ id, icon, name, sub, searchLabel, mount })` 在 Wiki 目錄與首頁加入一頁。`icon` 是一個表情符號，`searchLabel(query)` 為選用，回傳搜尋結果上方的入口文字。翻到該頁時執行 `mount(root, { open, question })`，由 MOD 自行填入 `root`，離開時執行它回傳的清理函式。`open(section, { target, entry })` 翻到指定章節，`target` 是條目的 `data-wk-key`，`entry` 是條目名稱，兩者皆為選用，找不到時停在章節開頭。`question` 是玩家從搜尋帶來的文字。這一頁不列入搜尋索引。

`account()` 回傳登入狀態。訪客為 `null`，其他人架設的分站為 `{ officialSite }`，其餘為 `{ token() }`。`token()` 非同步取得登入憑證，等同帳號本身，只能傳給遊戲自己的伺服器，不可記錄或保存。

除 `stylist` 的 `draft` 外，掛鉤參數與戰鬥快照皆為唯讀。離開場景時依註冊的反向順序執行清理函式，適合移除 DOM、監聽器及計時器。若掛鉤要啟動非同步工作，請同步回傳可取消該工作的清理函式。掛鉤拋出的例外與被拒絕的 Promise 會寫到主控台，其他掛鉤繼續運作。模組載入與註冊階段則會直接回報缺少依賴、循環、版本與名稱衝突等錯誤，發布前需排除。

[內建清單](../ro-survivors-frontend-2026-12-02/extensions/builtins.js) 管理金字塔、獸人村、迷宮森林、吉芬地下密穴及螞蟻地獄的擴充資料。吉芬的掉落依賴迷宮森林，提供跨模組範例。引擎的兩個既有建置檔仍負責串接遊戲狀態與繪圖，不需要為上述擴充點修改它們。

## 季節關卡

一個季節活動是一個物件，放在 `extensions/<id>/index.js`，再加入 [standalone-festivals.js](../ro-survivors-frontend-2026-12-02/standalone-festivals.js) 的 `FESTIVALS`。引擎從這份清單讀取關卡、NPC、轉蛋、招式與天空，新增活動不需要修改引擎。完整範例見[天津跨年祭](new-year-festival.md)。燈籠節與薑餅城雪夜祭早於這個介面，沿用各自的程式碼。

| 欄位 | 約定 |
| --- | --- |
| `id`、`stage` | 活動代號與關卡代號。存檔以選關清單的索引記錄進度，新活動一律加在 `FESTIVALS` 最後。 |
| `map`、`mapName`、`script`、`entry` | 地圖、關卡腳本（波次、頭目、選填的稀有頭目 `rare`、`season: true`）與選關清單的項目。角色經驗照一般關卡給：依同等級關卡設定 `jobCap`、`jobExp` 與 `mobExp`。 |
| `traits` | 怪物的種族、屬性、體型。怪物本身、譯文與裝備掉落由同一個 MOD 的 `monsters`、`translations`、`gearDrops` 註冊。 |
| `npc` | 噴泉廣場的位置與圖集。南門的位置加在 `standalone-town-services.js` 的 `TOWN_PLAZA_LAYOUT`。 |
| `balls`、`ballBosses`、`cosmetics` | 轉蛋。編號接續前一個活動，`standalone-party-protocol.js` 的 `FESTIVAL_BALLS` 也要加上。`ballCards` 選填，沒有時只開出造型。 |
| `pets` | 選填，`[{ id, egg, petName, scale, bonuses, hint }]`。`id` 是掉蛋的頭目，圖集是 `<id>_pet`，`bonuses` 為 `[能力, 數值]`。蛋只在本關由該頭目掉落。新增後執行 `npm run build:pk-arena`。 |
| `charm`、`panel` | 保證稀有頭目出現的道具與 NPC 視窗。沒有稀有頭目時省略 `charm`，並設定 `panel.noIncense: true`。`panel.theme` 對應 CSS 的 `[data-festival]`。 |
| `ritual` | 有稀有頭目時才需要，登場的演出與公告。 |
| `moves(kit)` | 回傳 `{ moves, phases }`。`kit` 是引擎的招式：`skill`、`scatter`、`grid`、`leap`、`repeat`、`nova`、`cone`、`quadrants`、`zigzag`、`rhythm`、`safeCentre`、`charge`、`summon`、`rings`、`fallenLines`、`vortex`、`fireballs`、`teleport`、`presents`、`sticky`。 |
| `sky(atmosphere, kit)` | 選填，調整這張地圖的天氣。可設定 `table`、`phase()`、`battleClock(time)` 與 `drawSky(dt, width, height)`。`kit` 提供 `graphics()`、`play()` 與 `weatherFx()`。 |
| `cues` | 選填，`[{ at, run({ game, announce, text, play }) }]`。戰鬥時間經過 `at` 秒時執行一次，續玩不會重播。 |
| `wiki` | Wiki 的 `npc`、`stage`、`festival` 三段文字，依序為繁中、英、葡、西、日。 |
| `itemNames`、`ballSource`、`fragmentSource` | 物品名稱與來源說明。 |

關卡代號也要加入 `PARTY_STAGES` 才能組隊，封面圖放在 `assets/stages/<stage>.jpg`。

## 自訂戰鬥場景

`townNpcs` 的 `open(context)` 在玩家與 NPC 交談時執行。`context` 提供：

| 欄位 | 內容 |
| --- | --- |
| `language`、`character()` | 目前語言，以及目前角色的 `id`、`name`、`look`、`gearScore`（裝備分數）。 |
| `solo(title, launch)` | 玩家在隊伍中時提示先離隊，否則呼叫 `launch`。 |
| `party()` | 南門隊伍的 `leader`（自己是不是隊長）、`members`（人數）、`trip` 與 `setTrip(trip)`。沒有隊伍或隊伍是 PVP 房間時為 `null`。`setTrip` 只有隊長能用，無法送出時回傳 `false`。 |
| `showDialog(title, html, buttons)` | 遊戲的對話視窗。`html` 會直接插入頁面，請勿放入玩家輸入的文字。 |
| `launchScene({ map, bgm, mood, areas, target, loading, title, mount })` | 以目前角色的裝備、卡片、天賦與寵物開啟一場戰鬥。`map` 為 `assets/manifest.json` 中的地圖，`target` 為替身敵人的怪物 ID。內建的 `mod_player` 是中型、無屬性的人形。`mood` 與 `areas` 選填，和關卡腳本相同：場地燈光（例如 `"hall"`），以及小地圖的分區與名稱。無法開啟時回傳 `false`。 |

這種戰鬥沒有波次、經驗、掉落與中途存檔，角色存檔不會改變。`mount(game, native)` 在戰鬥建立後執行，回傳的場景物件會成為 `game.modScene`，引擎依下列名稱呼叫，`quit` 以外皆可省略：

| 場景成員 | 時機 |
| --- | --- |
| `start()` | 地圖載入完成後一次。 |
| `update(dt)` | 每張畫面一次，`dt` 為秒。選卡片時也會執行。 |
| `follow(enemy, dt, ms)` | 每次模擬更新時，對每個敵人執行一次。回傳真值代表位置由場景決定，略過怪物行動。 |
| `pick(clientX, clientY)` | 滑鼠點擊或輕觸。回傳真值時，這次點擊不會讓角色走路。 |
| `drawMinimap(context, project, scale)` | 在地圖的小地圖圖片上繪製標記。圖片不適合這一區時，也可以先畫出地形再畫標記。`project(x, y)` 將地圖座標換成畫布座標。 |
| `quit()`、`quitLabel` | 暫停選單的離開按鈕。 |
| `destroy()` | 離開戰鬥時。移除自己的 DOM、監聽器與連線。 |

`native` 是引擎能力的轉接：建立與移動其他玩家的角色（`avatar`、`place`）、傷害數字（`number`、`healed`、`miss`）、施法演出（`cast`、`react`）、技能卡（`skill`、`close`）、隨行隊伍的聊天（`partyChat`，沒有隊伍時為 `null`）、音效與公告，角色的裝備、能力值、天賦與寵物清單（`kit`，供服務端驗證）、技能選擇格（`skillTiles`），以及結束戰鬥回到南門的 `exit(message)`。`launchScene` 的 `startSkills: false` 會略過天賦贈送的起始技能，由模組自己給。完整用法見 [arena.js](../ro-survivors-frontend-2026-12-02/extensions/pk-arena/arena.js)。

### PK 場

[pk-arena](../ro-survivors-frontend-2026-12-02/extensions/pk-arena/index.js) 使用上述介面提供多人混戰，規則、數值與連線架構見 [PK 場設計](pk-arena-design.md)。它需要戰鬥服務的 `/pk-arena`，服務未提供時報名視窗會顯示尚未開放。`?nomod=pk-arena` 可暫時停用。執行 `npm run test:pk-arena` 驗證。

### 自訂角色外觀

載入任何玩家角色時，引擎會依序呼叫 `composeLook({ look, Sheet, assets, Container, Sprite, Texture })`，採用第一個有結果的 MOD。回傳 `null`、發生錯誤或下載失敗時，顯示原本的角色。其他玩家的 `look.costume` 只檢查格式，MOD 必須自行確認是否認得該代號。

結果為 `{ body, custom }`。`body` 是 `new Sheet(canvas, { frames, scale, actions })`，`custom` 提供：

| 欄位 | 約定 |
| --- | --- |
| `pose(action, dir, index, now)` | 必填。回傳 `{ layers, count, delay }`。每層為 `{ role, sheet, frame, x, y, alpha }`，`role` 可用 `customBack`、`body`、`customFront`。加上 `effect: true` 的圖層不計入角色大小。 |
| `overlay(sprite, now)` | 選用。回傳 `role` 為 `customTop` 的一層，或 `null`。這層不影響角色的點選範圍。 |
| `cue(sprite, kind, now)` | 選用。角色攻擊時 `kind` 為 `attack`，施法時為 `cast`。圖片由所有角色共用，個別狀態請以 `sprite` 區分。 |
| `battle` | 選用。替換自己在戰鬥中的箭矢與命中畫面，見下表。其他玩家的畫面不會呼叫。 |
| `portrait` | 選用。戰鬥頭像的 canvas。 |
| `ownWalkSpeed` | 選用。設為 `true` 時走路動畫使用圖片自己的速度。 |

`battle` 的函式都是選用。`game` 是進行中的戰鬥，只能用來加入特效，不可更改戰鬥數值。

| 函式 | 時機 |
| --- | --- |
| `shot(game, fx, { parts, arrows })` | 箭矢技能建立特效時。`parts` 是原本的模型。每支箭有 `at(t)`（0 至 1 的位置）、`delay` 與 `ms`。 |
| `arrowView(game, { from, duration, many })` | 引擎自己移動的箭，例如二連矢與箭雨散射。回傳含 `update(ms)` 的 Container，或以 `null` 沿用原本的箭。箭頭朝右。 |
| `projectile(game, shot)` | 投射物加入戰鬥前，例如弓的普通攻擊。可以替換 `view`。 |
| `release(game, skill)` | 普通攻擊或技能成功施放後。 |
| `hit(game, enemy, damage, hit)` | 傷害成立後。 |

圖片放在 `extensions/<id>/art/`，網址加上版本參數。這個目錄的圖片在首次顯示時下載並保留供離線使用，不會列入首次安裝清單。

## 私人廣場連線

[P2P MOD 入口](../ro-survivors-frontend-2026-12-02/extensions/p2p/index.js) 在 `ready` 加入首頁按鈕，按下後才載入介面和通訊程式。它使用現有的組隊驗證規則、玩家選單、遠征隊長及戰鬥引擎。操作步驟見 [P2P 私人廣場](../README.md#p2p-私人廣場)。

- `town` 掛鉤可在遊戲建立廣場連線前，同步呼叫一次 `usePlaza(Network)`。只在已有私人連線時註冊。每次進場只允許一個連線模組，依註冊順序生效。南門不提供此介面。
- 遊戲建立 `new Network(presence, on, lobbyId)`。透過 `presence()` 取得名稱、外觀、座標和朝向。連線物件提供 `online`、`send(action)`、`close()`。在建構完成後再通知 `on.welcome` 等事件。離場會呼叫 `close()`，房間本身可保留到玩家結束房間或關閉分頁。
- `usePlaza` 回傳 `blocked(trip)` 及 `start(client, room)`。先檢查地圖、難度、進度及單人存檔，再由隊員確認行程。戰鬥只接受合作遠征，透過 `client.createRunLink` 傳送同步資料。結束時返回噴泉廣場，不寫入南門的重連資料。
- [client.js](../ro-survivors-frontend-2026-12-02/extensions/p2p/client.js) 只轉送允許的動作及欄位。[room.js](../ro-survivors-frontend-2026-12-02/extensions/p2p/room.js) 由房主分配連線身分，處理組隊、出發確認與戰鬥轉送。連線中斷即釋放席位。玩家仍須信任房主，尤其是戰鬥狀態與掉落判定。
- [signal.js](../ro-survivors-frontend-2026-12-02/extensions/p2p/signal.js) 只接受 `RO3-` 直連碼，使用有限長度的 WebRTC 欄位重建資料通道。只允許 `host` 和 `srflx` 兩種 UDP 候選位址。校驗碼協助發現複製錯誤，請透過已確認對方身分的私訊交換。介面會顯示 IP 隱私提醒，玩家按「產生邀請碼」或「產生回應碼」後，瀏覽器才會建立 WebRTC 連線並使用 Google STUN。
- [transport.js](../ro-survivors-frontend-2026-12-02/extensions/p2p/transport.js) 限制訊息長度、頻率與佇列大小。[panel.js](../ro-survivors-frontend-2026-12-02/extensions/p2p/panel.js) 追蹤建立中和已連線的通道。取消、逾時、離開及結束房間時會關閉相對應的通道與連線。

執行 `npm run test:p2p` 驗證訊息過濾、邀請碼、席位、出發授權、通道清理與雙瀏覽器流程。瀏覽器測試使用本機 ICE，阻擋外部請求。跨網路直連須在實際的 NAT 環境另行驗證。執行 `npm run test:party` 可檢查原有南門組隊。

## 載入錯誤與重試

- 遊戲會先載入內建內容，再一次驗證整份本機清單。若匯入失敗、缺少依賴、名稱衝突，或圖集、波次、裝備 ID 無效，該次開啟會停用整份本機清單，避免混用不完整的規則。首頁會顯示錯誤原因，仍可使用內建內容。修正後按提示旁的重新整理按鈕即可重試。
- 若存檔曾使用 MOD，請先恢復當時的模組再續玩。停用清單不會刪除舊存檔、清除快取或回復第三方程式碼自行執行的操作。
- 從噴泉廣場出發時，若戰鬥素材包和原檔都無法讀取，可直接重試，或按返回按鈕或 Esc 回到廣場。重試會重新下載解碼失敗的圖集。無盡之塔會先讀取原本的角色配置，地圖、碰撞資料及必要圖集通過檢查後才消耗一次續玩機會。
- 南門入口模組下載失敗後，重新進入南門就會以新的網址重試。載入成功後會共用該模組。
- 離線版本更新需要完整的首頁腳本、素材清單、索引與啟動包。任何一項未能下載、驗證或寫入，現有的 Service Worker 會繼續服務。網頁連線正常時仍可使用原始素材回退。

## 載入與驗證

- 一般遊玩不需要額外工具。重新建置素材前執行 `npm ci`，並安裝提供 `cwebp` 的 WebP 工具（本次使用 1.6.0）。修改靜態匯入、素材或 `assets/manifest.json` 後執行 `npm run build:startup`，一併提交 `index.html` 的模組提示、索引、`assets/packs/` 與 `assets/parade/` 的變更。新增繪圖引擎用的圖示時也要更新 `battleIcons`。這是主專案的做法。Fork 只想換素材時，改用 [`custom-assets/`](custom-assets.md)，不需要工具，也不要提交重新建置的圖包，以免 Auto Sync 衝突。
- 首頁巡遊只讀取顯示方向的步行影格，個人頭像只需單格。南門模組於進入時載入。廣場仍會載入場景、角色、NPC 等當下需要的素材。
- 有本機角色時，首頁可操作後會背景讀取選角站姿包。選角只使用正面影格與原本的調色盤，只有選中的角色會按需讀取行走或戰鬥準備動作。動作下載失敗時保留站姿。若站姿包無法使用，會回退到原本的角色部件載入器。角色存檔不儲存圖片。
- 建置時 `scripts/build-character-previews.mjs` 以 `pngjs` 讀取原始部件，透過 `poseGroup` 將選角動作分組。新增部件路徑格式時請檢查分組規則，執行 `npm run build:startup` 和 `node --test tests/character-previews.test.mjs`，驗證素材清單都有對應預覽。
- 噴泉廣場或南門就緒後，兩個背景工作會優先讀取含蟻后的頭像包與特殊副本獎品包，接著分批讀取其餘頭像、物品圖示與卡片縮圖。頭像沿用待機第一格，物品沿用原始 PNG，卡片縮為 96 × 128，完整卡圖另存。離開廣場會暫停排程，已取得的圖包可繼續沿用。
- 遠征選單不會預抓戰鬥包或關卡地圖。確認出發才載入目標地圖、完整怪物動畫與戰鬥特效，並重用物品圖示。直接恢復戰鬥也會按需取得圖示。音效首次使用時才解碼。若地圖列出的環境音檔全部缺少，建置時會將地圖列入 `silentMaps`，略過無效下載。
- 部署時會比對 `manifestHash`，舊索引無法通過檢查。圖包本體為 gzip，靜態伺服器應按原始二進位提供。載入器先比對 SHA-256 再解壓，單包失敗時仍可按需取用原檔。廣場與普隆德拉原野使用壓縮圖包，當 WebP 比 PNG 更大時保留原圖。地形、碰撞資料與戰鬥動畫維持原檔。
- 首次安裝 Service Worker 時會驗證並重用 HTTP 快取，補齊首頁所需的腳本、索引及啟動包。未使用過的戰鬥包、地圖與音效仍需連線取得。
- 使用 `npm run check:light` 驗證部署引用與離線清單。
- 執行 `npm ci`、`npx playwright install chromium` 後，可用 `npm test` 跑單元測試。`npm run test:startup` 量測新瀏覽器環境從導覽到兩個首頁按鈕啟用為止的同源回應，並在獨立環境載入範例 MOD。另測原生音效解碼、503 復原及使用離線快取時的 MOD 設定錯誤。這些驗證使用獨立的瀏覽器環境，不改遊戲檔案。執行 `npm run test:browser` 可再驗證實際戰鬥、存檔與離線重開。
- 以 `RO_STARTUP_RUNS=3 RO_STARTUP_MBPS=20 npm run test:startup` 重複量測。報告在 `test-results/startup.json`，單位為毫秒與位元組。量測階段預設停用 Service Worker，使用 Resource Timing 的 `encodedBodySize`，不含 HTTP 標頭及背景安裝流量。時間受機器負載影響，CI 只對資料量、請求數和載入階段設限。

設定 `RO_STARTUP_WORKER=1` 可同時驗證首次安裝和接管。舊版的數據與量測條件見[冷啟動驗收](verification/startup.md)。
