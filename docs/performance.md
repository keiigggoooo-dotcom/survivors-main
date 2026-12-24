# 戰鬥效能

這份文件說明引擎中為效能而改寫的部分、必須維持的行為，以及如何重測。怪物碰撞的 Rust 核心另見 [rust-collision.md](rust-collision.md)。

## 怪物尋路

[standalone-flow-field.js](../ro-survivors-frontend-2026-12-02/standalone-flow-field.js) 計算每一格到玩家的步數，怪物沿著遞減的方向前進。原本玩家每換一格就搜尋整張地圖。現在有人詢問某一格時才往外搜尋，得到答案就停，下一次詢問從停下的地方繼續。

每一步（包含樓梯連結）的成本都是 1，所以先得到的步數就是最終步數，提早停止不影響結果。維護時請注意：

- 讀取 `walk.dist` 會先把搜尋做完，舊程式可以照常使用。只問單一格時請用 `walk.flow.at(cell)`。
- 直接讀 `walk.flow.steps` 之前，要先對該格呼叫 `at()`。
- 改變傳送連結前要先 `complete()`，讓舊連結的搜尋結束。
- 自行填寫整張步數表的程式（金字塔的隊伍尋路）要先呼叫 `abandon()`。

這裡沒有使用 Rust。提早停止已省下大部分工作，用 WASM 仍要在兩邊交換整張表。

## Sprite 批次

[standalone-instance-buffer.js](../ro-survivors-frontend-2026-12-02/standalone-instance-buffer.js) 把一個 sprite 的位置、矩形、UV、顏色與前後偏移排在一起，每個批次每幀上傳一次，而且只傳用到的部分。原本五個欄位各有一個緩衝區，每幀連同空位整個上傳。

引擎的 `push` 直接以固定間距寫入（人物 16 個、陰影 9 個 float）。修改 `SPRITE_LAYOUT` 或 `DECAL_LAYOUT` 時，`push` 與 shader 要一起改。

## Shader

- three.js 會把「透明加雙面」的材質畫兩次，每次都重新查詢 shader。加法混合且不寫入深度的材質，以及人物批次，兩面的順序不影響畫面，因此只畫一次。條件寫在 `twoSidedPasses`。
- 技能特效的 shader 在背景編譯，完成前先不畫該特效，避免整個畫面停住。最多等 100 ms（`EFFECT_WAIT`），超過就直接繪製，因為瀏覽器可能很晚才回報編譯完成，而多數特效不到半秒就結束。人物、地圖與警告範圍等常駐物件不受影響。
- shader 連結成功時不再讀取三份編譯紀錄，每次讀取都要等待 GPU 程序。連結失敗時仍會輸出完整錯誤。

## 修改後的檢查

```sh
node --test tests/standalone-flow-field.test.mjs tests/standalone-instance-buffer.test.mjs tests/pyramid-party-flow.test.mjs
npm run test:collision
npm run test:startup
npm run test:browser
```

尋路或戰鬥邏輯的修改，要以相同種子比較 `game.stateHash()`，前後必須相同，否則重播與連線會不一致。比較畫面時，請固定 `performance.now`、`Date.now` 與 `Math.random`，否則同一版本跑兩次也會有數百到數千個像素不同。

## 量測結果

2026-12-25 在 Apple M5 與 Chrome（ANGLE Metal）上，以 `96ea2200` 為基準。新舊兩版同時開啟，每 40 幀輪流執行，相同種子，每段的狀態雜湊都相同。比值為成對各段「新 ÷ 舊」的中位數，括號內為四分位。

| 場景 | 邏輯耗時比值 | 繪製耗時比值 |
| --- | ---: | ---: |
| 巫師，普隆德拉，一般數量怪物 | 0.34（0.34–0.74） | 0.54（0.52–0.57） |
| 巫師，300 隻怪物加 200 個掉落物 | 0.73（0.73–0.87） | 0.85（0.81–0.87） |
| 騎士，普隆德拉，一般數量怪物 | 0.32（0.30–0.51） | 未取得可靠數據 |

量測時電腦同時有其他工作，巫師兩列各只有 200 幀，因此請看比值，不要引用絕對毫秒數。繪製只含主執行緒送出指令的時間，不含 GPU 著色。最慢 1% 幀的樣本太少，無法下結論。

擁擠場景每幀的 `bufferSubData` 從 118 次降到 25 次，上傳量從 162 KB 降到 61 KB。這兩項是計數，不受電腦負載影響。
