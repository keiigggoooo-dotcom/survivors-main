# 大型完整存檔的雙軌傳輸

> 本文適用於尚未分開儲存背包與倉庫的舊版站台。新版請依[升級順序](cloud-save.md#背包增量同步與資料庫儲存)執行。套用 `cloud-bag.sql` 後請勿再執行本文的獨立遷移，避免覆蓋新版寫入流程。

這是[關卡進度同步](cloud-run-sync.md)之後的選用更新。兩條路徑共用同一個存檔、版本與歷史，玩家無須轉檔。安裝只新增私有開關和函式，並在取得遊玩權限時告知支援狀態。它不掃描、改寫或搬移存檔資料列。

## 何時切換

| 請求 | 傳輸方式 |
| --- | --- |
| 遊玩權限回傳 `full_text: 1`，有既有版本、v1 存檔與上傳識別碼，且完整自動上傳的 UTF-8 請求本文至少 256 KiB | 同一個 `ro_cloud_commit` 網址，以 `text/plain` 傳送原本的 JSON 本文 |
| 首次建檔、小檔、關卡簡化更新、手動備份、匯入、還原、舊客戶端或未取得支援宣告 | 沿用原本的 JSON 請求 |

主站與官方登入分站都使用這項判斷。新入口是 PostgREST 單一未命名文字參數，避免在擷取具名參數時展開整份大型 JSON。傳輸量沒有縮小。資料庫先檢查請求，再交由原五參數函式檢查帳號、遊玩權限、版本、容量、資產與歷史規則。容量限制仍是 16 MiB。

伺服器在寫入前明確回傳 `{"retry_json":true}`、HTTP 415 或 404 且代碼為 `PGRST202` 時，客戶端才以相同本文、版本與上傳識別碼改送一次 JSON。逾時、回覆遺失、內容不明、版本衝突、被鎖定及拒絕都不會在傳輸層立即重送。既有同步流程仍負責核對進度與收據。

## 安裝與驗證

1. 完整備份資料庫、角色與設定。在隔離環境實際還原，確認 `public.ro_cloud_saves` 完整存檔與 `ro_guard.ro_cloud_saves` 實體資料、版本、時間、歷史、遊玩權限和換機紀錄均與快照相符。
2. 執行 `node --test tests/cloud-full-transport.test.mjs tests/cloud-run-sync.test.mjs`，確認 PostgreSQL 測試未跳過。另執行 `npm run test:saves`、`npm run test:official-login`。測試用 SQL 僅適用於隔離資料庫。
3. 先在還原副本演練安裝和回退。使用資料庫擁有者在 `cloud-run-sync.sql` 之後套用 [cloud-full-transport.sql](../server/cloud-full-transport.sql)。日後若重新安裝前置腳本，請按原順序重套此檔。首次安裝預設關閉，重套會保留比例。確認 PostgREST 已重載結構、一般 JSON 請求正常且匿名角色無權執行。
4. 部署前端，先小比例開啟，確認後再擴大。下例依遊玩權限識別碼選出約一成，同一把識別碼在固定比例下結果相同。新客戶端在取得或續期權限後採用新設定。設為 100 表示所有符合條件的上傳均可使用。

```sql
update ro_guard.full_transport set rollout=10 where singleton;
```

監測兩種呼叫的錯誤、記憶體、暫存寫入、回應時間及存檔異常。若已啟用 `pg_stat_statements`，比對相同時間區間內 `ro_cloud_commit` 的 PostgREST 呼叫增量，原路徑有 `json_to_record`，文字路徑沒有。舊版與小檔仍持續產生原路徑呼叫。

## 停用與回退

```sql
update ro_guard.full_transport set rollout=0 where singleton;
```

已開始的寫入可完成。保留文字入口讓尚未續期的分頁取得安全回退回應。這個開關不會關閉關卡同步。若要移除入口，先停用、等候在途請求完成且舊分頁不再使用，備份最新狀態，再套用 [cloud-full-transport-rollback.sql](../server/cloud-full-transport-rollback.sql)。這只移除額外入口和開關，保留最新存檔與歷史。回退程式時請勿用部署前的備份覆蓋新進度。
