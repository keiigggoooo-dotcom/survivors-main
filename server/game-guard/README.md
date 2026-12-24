# RO Survivors guard

Only the shared API site's game requests should reach this container. No admin key, game database password or JWT signing key is required.

1. Apply `server/game-security.sql` after the cloud protection and friends migrations. Verify with `tests/game-security.sql` in a disposable database. The private schema, invitation trigger and save trigger are game-specific. Existing RLS, lease and revision checks remain in effect.
2. Provision a managed Turnstile widget for the HTTPS hosts listed in `guard.mjs`. Set the public `turnstileSiteKey` in the game configuration. Keep `TURNSTILE_SECRET` in a mode 0600 `turnstile.env` on the server, outside the checkout. Keep the shared Auth CAPTCHA and password settings unchanged.
3. Set `GAME_KEY` to the game's public key and run `docker compose -p ro-game-guard up -d` here. The listener has no published port. Caddy must overwrite the client IP header using a trusted address. Adapt the upstream name and network if needed.
4. Publish the matching game client before enabling the routes. Insert `routes.caddy` inside the Supabase API host before the fallback, replacing `__RO_PUBLISHABLE_KEY__` with that public key. Validate the full configuration before reloading. Keep unrelated clients on a different key. OPTIONS, WebSockets and unrelated requests keep their existing routes. To roll back, remove that block and reload Caddy before stopping the guard. If needed, disable only `ro_asset_check` and `ro_new_invite` on the two game tables. Keep saves and backups intact.

## Optional emblem administration site

Set `RO_ADMIN_ORIGIN` to the exact HTTPS origin of the [standalone reviewer site](../../admin/README.md) before updating the guard container. Leave it unset to keep the existing game-only origin list. This extra origin may use the password and refresh grants at `/auth/v1/token`. Signup, email delivery and password changes remain limited to the existing game origins. The account database checks the reviewer role on every dashboard query and decision.

## Behaviour and limits

* The game enforces at least eight Unicode code points and at most 72 UTF-8 bytes for passwords. Existing users with shorter passwords can use recovery. The shared identity service still accepts the other app's own account flows. A public key selects routing and never proves ownership. Supabase verifies sessions, permissions and ownership.
* Signup, resend and recovery or password-change email require a single-use proof for the expected action and host. The browser loads the widget only on demand. For local development use an isolated test backend and widget, never a production secret.
* Limits use bounded in-memory windows by IP network and hashed email or bearer token. A restart clears the windows. The database separately limits invitations per player. It only charges a new invitation, not a refresh or duplicate. The save path checks headers before Kong receives the original body.
* Save format, size, account ownership, play lease, revision checks and archival remain mandatory. The trigger checks numeric game rules in a separate exception block. Outliers are recorded as warnings and the original payload is backed up. A warning cannot authorize an overwrite. Invitation quotas still reject excess invitations.
* A confirmed whole-save import uses `ro_cloud_replace` and archives the prior cloud revision. Keep the SQL registry in sync with releases for accurate diagnostics. Backup success does not certify a character's eligibility for multiplayer play or trading.

## 遊戲驗證信

只有遊戲的 `signup`、`resend` 與 `otp` 經過這些檢查。登入、驗證已收到的代碼、更新密碼與存檔不會查詢 DNS 或消耗寄信額度。保留既有的 Caddy 分流與可信任的來源 IP 標頭。共用 Auth 的設定無須變動。

- 每個信箱至少間隔 60 秒，任一小時最多 3 封，任一 24 小時最多 10 封。三種寄信用途合計。只為計數合併 Gmail 的點號、加號標籤及 googlemail.com 別名，送往 Auth 的信箱不變。計數以雜湊為鍵，暫存於單一 guard 程序。重啟會清空記憶體，Auth 原有的冷卻仍有效。
- 保留原有每個來源 10 分鐘 24 次、每信箱 15 分鐘 5 次的請求保護。單一 IPv4 或 IPv6 /64 一小時內已寄 20 封時，後續請求須另外通過同一主機的 `confirm_<action>` Turnstile。處理中的請求會先預留名額。首次回應 `mail_challenge_required` 時尚未兌換原始憑證。舊版前端會顯示限流提示。
- 通過驗證後才查詢網域。若沒有 MX，檢查 A 或 AAAA。明確拒收的 null MX、無此網域及缺少收信路徑會被拒絕。伺服器查詢逾時則提示稍後重試。正向快取 1 小時、負向 5 分鐘、暫時失敗 5 秒，上限 1,024 個網域，同一網域共用一次查詢，同時最多查 8 個。DNS 無法確認個別信箱是否存在。
- 使用獨立遊戲寄信服務的主機須保留 `RO_SEPARATE_MAIL_AUTH=true` 與現有私有網路。只有寄信請求使用 `ro-mail-auth:9999`，錯誤不會改送到共用 Auth。更新時只替換 guard，不要以單一基礎 Compose 檔覆寫原本的寄信設定。一般獨立安裝預設仍走原有 Kong。

可執行 `node --test tests/game-guard.test.mjs` 和 `node tests/cloud-save-browser.mjs`，測試使用模擬的 DNS、驗證與寄信回應，不會寄出驗證信。

### 查詢寄信攔截統計

在遊戲防護服務的主機上，從部署目錄執行 [mail-stats.py](mail-stats.py)。只需 Python 3 和讀取該 Docker 容器日誌的權限。

```sh
./mail-stats.py --today
./mail-stats.py --hours 1
./mail-stats.py
```

預設查最近 24 小時，`--today` 從台灣時間日界起算。只統計已結束的分鐘，最新一分鐘可能還在記憶體中。數字代表被拒絕的寄信請求次數，同一人多次提交會分別計算。前端自行改正的信箱不會送往伺服器。

| 類別 | 計入的請求 |
| --- | --- |
| 無效網域 | 網域格式不合法、網域不存在或明確無法收信 |
| 寄信限流 | 寄信冷卻、信箱或來源超額、上游寄信服務回傳 429。單純要求額外驗證不列入 |
| Turnstile 驗證失敗 | 未附憑證、驗證未通過、驗證服務無法使用或逾時 |
| DNS 查詢異常 | 查詢暫時失敗、逾時或已達併發上限 |

遊戲防護服務只在有攔截時寫入 `ro_mail_blocks`，每分鐘合併為一行 UTC 時間與四個計數，正常停止時也會寫出尚未送出的統計。不記錄信箱、網域、IP、識別碼或驗證內容。不新增常駐程序或資料庫寫入。Docker 的 `local` 日誌每檔上限 2 MiB，含現用檔最多 2 檔。查詢只涵蓋現有容器保留的紀錄，超出輪替範圍或啟用前的資料無法回溯。

## 存檔警告與拒絕紀錄

先套用新版 [game-security.sql](../game-security.sql)，再執行 [save-rejections.sql](../save-rejections.sql)。若重新套用遊戲驗證函式，請再次套用這個遷移。玩家在線時也能套用，期間存檔會短暫等待。若出現 `lock timeout`，該檔案的變更已全部退回，重新執行即可。遷移會把原先執行存檔寫入的函式移到非公開的 `ro_guard`，遊戲仍呼叫同名的公開函式。管理員可在資料庫主機執行 [list-save-rejections.sh](list-save-rejections.sh)。

這些檔案都會記下已套用的版本。重新套用 `game-security.sql` 會清除 `save-rejections.sql` 和 [account-deletion.sql](../account-deletion.sql) 的版本，三個都套用後才能發布主專案網站。可在專案根目錄執行 `node scripts/database-schema.mjs check` 確認，詳見[發布前更新帳號資料庫](../../docs/ci-publication.md#發布前更新帳號資料庫)。

```sh
./list-save-rejections.sh
./list-save-rejections.sh player_id
```

- 查詢依台北時間顯示最近 50 筆，可指定玩家 ID 或帳號 UUID。每個帳號保留最近 100 筆，帳號刪除時一併清除。玩家尚未設定 ID 時，以帳號 UUID 識別。
- `warning` 代表已備份，原始遊戲數值不變。等級、資產變動、物品目錄、重複裝備 UID、精煉與掉落等檢查只記錄警告。每次寫入記錄第一個觸發的規則，最多列出 10 件相關裝備。
- `rejected` 代表寫入被拒絕。格式、大小、必要欄位類型和角色欄位衝突仍會阻擋寫入。政策變更前的紀錄保留為拒絕，沒有追溯改寫。權限失效、版本衝突及正常寫入不會產生警告。
- `reason` 是原始驗證錯誤。`equipment` 最多列出 10 件可定位的異常裝備，包含來源、從 1 開始的位置、可辨識的裝備 UID、物品 ID 和異常欄位。若同一 UID 改變物品，另列原本的物品 ID。數值異常時可見對應數值或超限的欄位長度。只涉及整體數量、角色等級等問題時，裝備欄可為空。驗證失敗本身不能證明玩家作弊。
- 紀錄不含整份存檔、Email 或認證資料，沒有提供遊戲端查詢 API。只有受信任的資料庫管理員可用唯讀查詢查看。結構錯誤會先回滾存檔寫入，PostgREST 的 POST 呼叫會記錄拒絕並回傳 HTTP 422。直接以 SQL 呼叫時會拋出例外。
- 在獨立測試資料庫執行 [save-rejections.sql 測試](../../tests/save-rejections.sql) 和 [game-security.sql 測試](../../tests/game-security.sql)。測試會建立暫時玩家，請勿在正式站執行。
