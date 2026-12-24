# 圖書館員問答服務

註冊玩家在 Wiki 的「問圖書館員」一頁發問，AI 依遊戲 Wiki 與目前角色進度回答，每段附上可以直接翻到 Wiki 條目的按鈕。

| 部分 | 位置 |
| --- | --- |
| Wiki 裡的頁面 | MOD：`ro-survivors-frontend-2026-12-02/extensions/guide/` |
| 問答服務 | `server/guide-server.mjs`、`guide-rag.mjs`（檢索與拒答）、`guide-lists.mjs`（掉落清單，不經模型）、`guide-model.mjs`（呼叫模型與審核）、`guide-account.mjs`（確認登入） |
| 知識庫 | `server/guide-corpus.json`，由 `scripts/build-guide-corpus.mjs` 從 Wiki 產生 |

## Wiki 改版後更新知識庫

```sh
npm run guide:corpus -- --check
```

這個指令比對目前的 Wiki 與已提交的知識庫，內容不同時會失敗。更新方式：

1. 執行 `npm run guide:corpus`，提交 `server/guide-corpus.json`。
2. 依下方步驟部署新的問答服務。只更新遊戲網站不會改變 AI 的知識。

知識庫保留每個條目的章節、代號與名稱，回答才能連回原處。條目改名或移除而服務尚未更新時，按鈕會停在該章節開頭。英文名稱只用來搜尋。Wiki 的試算器帶有範例數字，不列入知識庫。

除了 Wiki 的文字，`scripts/guide-data.mjs` 也從遊戲本身讀出 Wiki 沒印出來的資料，隨同一個指令更新：

- 每個條目補上數值：魔物的基礎能力、經驗與掉落率，裝備的固有加成、可用職業、卡片孔、基礎能力與掉落率，技能的冷卻與每擊基礎傷害，天賦每一級的效果。
- 對照表：弱點、屬性、種族、體型、相剋、加某種效果的裝備／卡片／寵物、各職業可用武器、排行、出怪時程、關卡掉落率、品質機率。這些條目帶有 `words`，由 `guide-lists.mjs` 的 `tables()` 依問題挑選。
- 頭目招式：`scripts/guide-bosses.mjs` 把每隻頭目的每一招在空場地施放一次，記下警示區的形狀、預警時間、傷害倍率、附帶效果與召喚，再加上血量階段。量不出效果的招式只寫名稱與冷卻。
- 各職業推薦：以遊戲自己的裝備分數（GS）排出每個部位的裝備與卡片。問「我該穿什麼」時依存檔的職業挑選。
- 關卡弱點與打法、每一級所需經驗、遊戲選項與按鍵、主線劇情（取自 `docs/story-outline.md`）、坦克說明、遊戲會顯示的訊息，以及南門信件。
- 掉落與組隊規則：掉卡率、掉裝率、寵物蛋、滑桿與大型遠征倍率、組隊人數對怪物與經驗的影響，以及每一關會掉的裝備、卡片與寵物蛋。
- 公會戰：`scripts/guide-war.mjs` 讀出計分、傷害換算、升級、各職業技能與每個部位的卡片。技能逐招用公會戰自己的戰鬥程式施放一次來量測。尚未開放的公會技能不寫內容。
- NPC：兩個廣場每位 NPC 的用途與位置，從玩家抵達的地方算起。
- 魔物外觀：`scripts/guide-looks.json` 記錄每隻魔物的顏色與外形，看圖人工填寫，讓「綠色的龍的裝備」也找得到。新增魔物時請補一行；漏填不會讓建置失敗，但用外觀就問不到牠。
- 模式與更新日誌：PK 場、公會戰制式裝備、哥布靈營地防衛戰，以及每一版更新內容。更新日誌帶有 `history`，只有問到更新或版本時才會使用，以免舊規則混進答案。

掉落率以難度滑桿最低計算。管理員可調整的 PvP 數值標為預設值。遊戲打包後的內部名稱改變時，這個腳本會直接失敗，需要一併更新。

## 本機試跑

不需要模型金鑰與登入，此模式直接列出找到的條目：

```sh
GUIDE_REQUIRE_MODEL=0 GUIDE_REQUIRE_ACCOUNT=0 npm run guide:server
```

另開一個終端機：

```sh
python3 serve_local.py --guide-server http://127.0.0.1:8789/
```

要使用真正的模型，設定 `GUIDE_MODEL_ENDPOINT`、`GUIDE_MODEL` 與 `GUIDE_MODEL_API_KEY_FILE`，並拿掉 `GUIDE_REQUIRE_MODEL=0`。

「哪裡可以打拳刃」「烏龜島掉什麼」這類問題由 `guide-lists.mjs` 直接依 Wiki 列出全部物品與地點，不呼叫模型，但仍計入每日題數。玩家的其他叫法（披風、掉寶率）加在 `guide-lists.mjs` 的 `names` 與 `guide-rag.mjs` 的 `said`。請求建議的問題會附上該職業全部技能與天賦，模型可依 Wiki 的事實提出建議。

Wiki 新增要點擊才顯示的內容時，要讓 `scripts/build-guide-corpus.mjs` 也逐一打開，否則知識庫會漏收。

`npm run test:guide` 執行檢索、API、模型流程與瀏覽器測試。模型回覆由測試提供，因此不能證明正式模型的回答品質。

## 回答流程

1. 拒絕程式碼、作弊、無關主題與提示詞注入。
   - 追問（例如「那它的弱點呢」「不是這隻」）先由模型依最近的提問改寫成完整問題，頁面會顯示改寫結果。伺服器不保留對話。
   - 「龍王」這類不是正式名稱的說法，依魔物的種族、外形與頭目級別對應，並在回答開頭說明當成哪一隻。玩家說「不是某某」時排除該名稱。
   - 規則認不出、問題裡也沒有正式名稱時，先由模型對照魔物清單（級別、種族、外形、出沒地點）判斷玩家說的是哪一隻，再去找資料。只能選清單內的名稱。
2. 從知識庫找出相關條目（一般最多 12 段，另加對照表或整個職業的技能與天賦，送給模型的總量不超過 24,000 字元）。問到自己的角色時，加上進度摘要。
3. 模型依這些條目寫成最多 4 個區塊（小標、說明、重點列表），每個區塊都要引用條目原文。引用以編號指定，伺服器核對編號後才接受。
4. 第二次模型請求檢查每項事實。未通過時修正一次，仍未通過就回覆資料不足，並列出可能相關的條目。

一題通常呼叫模型 2 次，最多 4 次，共用 18 秒。每個 IP 每分鐘最多 30 個請求，同時最多處理 4 題。

## 誰可以問、可以問幾題

只有登入的註冊玩家可以發問，訪客與匿名帳號會被拒絕。瀏覽器把登入憑證放在請求內容的 `session`，服務每次都向 `GUIDE_ACCOUNT_URL` 查驗，不儲存也不交給模型。`GUIDE_ACCOUNT_KEY` 是遊戲公開的 `sb_publishable_` 金鑰。其他人架設的分站拿不到登入憑證，頁面會改為顯示正式站連結。

| 設定 | 預設 | 用途 |
| --- | --- | --- |
| `GUIDE_ACCOUNT_DAILY_LIMIT` | 15 | 每個帳號每日題數 |
| `GUIDE_DAILY_MODEL_LIMIT` | 1000 | 全站每日題數，不能取代供應商帳號的預算上限 |

- 台灣時間午夜換日。
- 沒有用到模型就拒答或查無資料的問題不計算。
- 服務出錯沒有回答時，退回玩家的題數，全站題數照算。
- 題數只存在記憶體，重新部署或重啟後會重新計算。

瀏覽器只送出問題、這段對話最近 3 題的提問與所引用的條目名稱，以及 [progress.js](../ro-survivors-frontend-2026-12-02/extensions/guide/progress.js) 列出的進度欄位，另附登入憑證供查驗，不含角色名稱、角色 ID 與聊天。服務不儲存問題與存檔，反向代理也不要記錄請求內容。

## 部署

正式網址為 `https://supabase.xaidating.com/game-guide/`，由聊天主機的 Caddy 轉送到只在內部網路的容器。遊戲端的網址寫在 `extensions/guide/guide-config.json`，把 `enabled` 改為 `false` 可暫停問答。

主機上的設定在 `/opt/ro-game-guide/guide.env`，欄位見 [.env.example](.env.example)。模型金鑰放在 `/opt/ro-game-guide/secrets/model-api-key`，擁有者 UID 1000、權限 0400。每版的來源放在 `/opt/ro-game-guide/releases/<版本>/`。

1. 將要部署的提交放到新的版本目錄，並把 `guide.env` 的 `GUIDE_VERSION` 改成該版本。
2. 先以同一個映像檔啟動獨立的候選容器，設定 `GUIDE_REQUIRE_ACCOUNT=0` 並只綁定 127.0.0.1，用 `npm run test:guide:live -- <候選網址>` 問 29 題真實問題，並讀過每一則回答。
3. 切換正式容器：

   ```sh
   docker compose -p ro-game-guide --env-file /opt/ro-game-guide/guide.env -f server/guide.proxy.compose.yml up -d --build --wait
   ```

4. 確認 `/game-guide/health` 的 `release`、`version`（知識庫指紋）與 `passages` 是新版，再從遊戲網址發問一次。

先更新服務，再發布遊戲網站。需要回復時，用上一版的目錄與 `GUIDE_VERSION` 重新執行同一指令。

首次架設時，先建立 `GUIDE_PROXY_NETWORK` 指定的 Docker 網路並讓 Caddy 加入，再依 [Caddyfile.guide.example](Caddyfile.guide.example) 加入路徑並 reload。容器信任 Caddy 覆寫的 `X-Ro-Client-IP`，因此不可另外對外開放連接埠。
