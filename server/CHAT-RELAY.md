# 南門聊天轉送

既有德國 Supabase 的南門頻道仍是所有南門玩家的發話來源，新舊版在南門互聊不變。此程序以旁聽者訂閱原頻道，只轉送公開聊天到 `<room>:chat-v1`，不發布 Presence，不會增加人物或在線人數。移動、外觀、表情、密語及 Oracle 隊伍聊天不會被轉送。

新版戰鬥端只訂閱聊天頻道，並可在該頻道送出經暫時身分金鑰簽署的公開發話。轉送程序驗證及限制頻率後再發布供新版南門及戰鬥端顯示。依使用者選擇，不設傳聲員、不注入舊頻道，因此舊版南門看不到出團發話。舊版南門的訊息仍可被新版接收。這些是訪客身分，不代表帳號認證或角色所有權證明。

隊伍與南門預設使用不同路由、草稿及狀態，戰鬥預設隊伍頻道。公開聊天最近 80 則在同一分頁記憶體中保留，往返南門與戰鬥時可銜接；私密隊伍聊天不會進入南門歷史。不提供斷線期間的歷史補送。

## 部署

使用現有德國 VPS，以獨立 Compose project 執行，不需新主機或公開連接埠，也不重啟 Supabase、南門或 Oracle。容器只向 Supabase 建立外連，記憶體上限 256 MB、檔案系統唯讀、日誌輪替。

私密 P-256 簽章金鑰放在版本庫及建置內容以外，擁有者為容器 UID 1000，權限 0600；以唯讀掛載提供。啟動會拒絕其他使用者可讀的私鑰。前端 `standalone-town-config.json` 只放 `chatRelay.enabled` 與四個公開 JWK 欄位 `kty`、`crv`、`x`、`y`。不放私鑰或 Supabase service role key。

```sh
CHAT_RELAY_KEY_PATH=/opt/ro-town-chat/secrets/signing-key.json \
  docker compose -p ro-town-chat -f server/chat-relay.compose.yml up -d --build
```

金鑰必須跨重啟保留；不要在每次部署重新生成，否則既有前端不能驗證訊息。更換金鑰需要安排前端公開金鑰的協調更新。可用 `node server/town-chat-relay.mjs --generate-key /secure/path/signing-key.json` 生成新檔；只會輸出公開部分，且拒絕覆寫既有檔案。

健康檢查讀取容器內 `/tmp/town-chat-relay-health.json`，核對來源與聊天頻道連線及最近成功送出的心跳。程序意外結束會自動重啟，Realtime 客戶端負責網路重連。日誌只記錄啟動及錯誤類別，不記錄聊天內容或私鑰。

## 測試

`node --test tests/standalone-town-chat-relay.test.mjs` 驗證來源限制、簽章、防偽、去重、僅轉文字、不發布人物及斷線恢復。`node tests/standalone-party-browser.mjs --direct-invites` 使用隔離的傳輸、舊版協定發話者、新版南門觀察者及三名戰鬥玩家，驗證公開／隊伍路由、草稿隔離、舊版相容範圍、角色離場、沒有移動封包、轉送重啟及回城紀錄。

實際服務測試使用獨立測試房間及暫時轉送程序，避免將驗收訊息送給正常南門玩家。`CHAT_RELAY_SOURCE_ROOM` 可指定隔離來源，聊天頻道會隨之衍生；簽章綁定來源，不能跨房間重放。
