# 新增自己的時裝

時裝是一個 MOD，放在 [`extensions/costumes/`](../ro-survivors-frontend-2026-12-02/extensions/costumes/index.js)。玩家找南門的時裝設計師更換，其他玩家也看得到。她站在南門活動範圍的左下角，目前沒有任何指引。時裝只換外觀，不改能力值、性別、髮型、染色與裝備。

新增一套時裝不需要寫程式，只要畫圖，再執行一個指令。

## 事前準備

```bash
npm ci
```

```bash
brew install webp
```

## 三個步驟

1. 建立範本。`red-hood` 換成你的時裝代號，只能用小寫英文、數字、`-` 和 `_`，並以英文字母開頭。

   ```bash
   npm run costumes -- new red-hood
   ```

   指令會在 `costume-designs/red-hood/` 放好薄荷貓的 `idle.png`、`walk.png`、`attack.png` 和設定檔 `design.json`。

2. 用任何繪圖軟體改這些 PNG，再到 `design.json` 改名稱。背景請保持透明，圖片大小不要變。

3. 打包。

   ```bash
   npm run costumes -- build red-hood
   ```

   執行 `python3 serve_local.py` 開啟遊戲，找時裝設計師就能看到新時裝。改圖後重跑步驟 3 即可。

要移除時執行 `npm run costumes -- remove red-hood`。`costume-designs/` 裡的原圖會保留。已經穿著的角色會恢復原本外觀。

## 圖片怎麼排

每個動作一張 PNG，切成一樣大的格子。橫向是連續動作，由左到右播放。直向是角色面對的方向：

| 列 | 8 列的圖 | 5 列的圖 |
| --- | --- | --- |
| 1 | 正面 | 正面 |
| 2 | 左前 | 左前 |
| 3 | 左 | 左 |
| 4 | 左後 | 左後 |
| 5 | 背面 | 背面 |
| 6 | 右後 | 自動左右翻轉 |
| 7 | 右 | 自動左右翻轉 |
| 8 | 右前 | 自動左右翻轉 |

只畫 1 列也可以，所有方向會用同一排圖。各列的張數可以不同，右邊多出來的格子留空即可。

| 檔名 | 用途 | 沒有這張圖時 |
| --- | --- | --- |
| `idle.png` | 站立 | 必須提供 |
| `walk.png` | 走路 | 用站立 |
| `ready.png` | 戰鬥中站立 | 用站立 |
| `attack.png`、`attack2.png`、`attack3.png` | 攻擊，依武器選用 | 用前一種攻擊，都沒有時用戰鬥站立 |
| `cast.png` | 施法 | 用攻擊 |
| `sit.png`、`hurt.png`、`pickup.png`、`freeze.png` | 坐下、受傷、撿取、冰凍 | 用站立的第一格 |
| `dead.png` | 倒下 | 用受傷 |
| `aura.png` | 身後的循環特效 | 不顯示 |
| `hit.png`、`hit2.png`、`hit3.png` | 普通攻擊時的特效，輪流播放 | 不顯示 |
| `skill.png` | 使用技能時的特效 | 用 `hit.png` |
| `aura-front.png` | 身前的循環特效，和 `aura.png` 同步播放 | 不顯示 |
| `arrow.png` | 飛行中的箭，箭頭朝右，只能有 1 列 | 用原本的箭 |
| `arrow-launch.png` | 射出箭矢時的特效，只能有 1 列 | 不顯示 |
| `arrow-hit.png` | 箭矢命中敵人時的特效，只能有 1 列 | 不顯示 |
| `enemy-hit.png` | 其他攻擊命中敵人時的特效，只能有 1 列 | 不顯示 |
| `ground.png` | 攻擊時腳下的法陣，1 張俯視圖，不分格 | 不顯示 |
| `portrait.png` | 頭像，固定 96 × 96 | 從站立正面裁切 |

箭矢、命中和法陣只有自己在戰鬥中看得到，其他玩家看得到造型、循環特效和攻擊特效。箭的飛行、傷害和命中判定都不變。同時顯示的數量有上限，畫面太忙時會改用原本的箭。關閉「顯示時裝特效」就不會出現。

## `design.json`

```json
{
  "name": { "zh-TW": "小紅帽", "en": "Red Hood" },
  "gender": "any",
  "cell": [320, 360],
  "feet": [160, 300],
  "scale": 2,
  "speed": { "idle": 175, "walk": 75, "attack": 100 }
}
```

| 欄位 | 說明 |
| --- | --- |
| `name` | 顯示名稱。可只寫一個字串，或依 `zh-TW`、`en`、`es`、`pt-BR`、`ja` 分別填寫。 |
| `gender` | `f` 限女性角色，`m` 限男性角色，`any` 不限。 |
| `cell` | 每一格的寬和高，單位是像素。 |
| `feet` | 腳底中心在格子裡的位置，從左上角算起。所有動作共用，角色才不會跳動。 |
| `scale` | `1` 是和原版角色相同的像素大小。`2` 的圖片是兩倍精細，檔案也較大。 |
| `speed` | 每格停留的毫秒數，30 至 2000。省略時用預設值。特效用 `aura` 和 `hit`，其他特效用自己的檔名，例如 `hit2`、`skill`、`arrow`。 |
| `aura`、`hit` | 選填。特效的格子大小不同時，可在這裡另寫 `cell`、`feet`、`scale`。 |
| `arrow`、`arrow-launch`、`arrow-hit`、`enemy-hit` | 選填。同上，四種的 `scale` 必須相同。箭的 `feet` 是旋轉中心，命中特效的 `feet` 是對準敵人的位置。 |
| `ground` | 選填。法陣張開後的寬度，例如 `{ "hit2": 176, "skill": 202 }`，0 至 1000。沒寫到的攻擊不顯示法陣。 |

`scale` 為 1 時，原版角色大約高 90 像素。打包後的一張圖最大 4096 × 4096，建議整套不超過 4 MB。

## 發布前

- 只使用自己畫的，或已取得作者同意的圖片。
- 執行 `npm run test:costumes`，確認圖片、清單和畫面都正常。
- 一起提交 `costume-designs/<代號>/`（原圖太大時可以不提交）、`extensions/costumes/art/<代號>/` 和 `catalog.js`。
- 新增時裝不需要更新伺服器。連線時只傳送時裝代號，還沒更新遊戲的玩家會看到原本的外觀。已經發布的代號請不要改名。

## 其他

- 時裝設計師的位置與外觀在 [`index.js`](../ro-survivors-frontend-2026-12-02/extensions/costumes/index.js) 的 `DESIGNER`，改 `x`、`y` 就能換地方。
- 網址加上 `?nomod=costumes` 可暫時停用這個 MOD，設計師也會消失，存檔裡的選擇會保留。若要完全移除，從 `extensions/local.js` 刪除匯入和清單項目，再刪除 `extensions/costumes/`。
- 圖片在第一次看到該時裝時才下載，之後離線也能使用。下載失敗時顯示原本的外觀。
- `npm run costumes -- import <cosmetics-mod.js> <代號>` 可轉換和薄荷貓相同格式的圖包。工具只讀取圖片資料，不會執行檔案內的程式碼。
- 薄荷貓和哥德玫瑰的圖片經作者同意使用。
