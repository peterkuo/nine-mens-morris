# 專案交接（Nine Men's Morris｜九子直棋）

## 目標與使用情境
- 建立獨立靜態二人對戰棋類 Web App `nine-mens-morris`（九子直棋），完全對齊 `xiangqi` 介面與 `TWO-PLAYER-GAME-SPEC.md` 棋類實作憲法 10 項核對清單，純 JS 24-bit Bitboard 引擎即達人類天花板（單一輕量版，MIT）。

## 使用者已確認的偏好、專案例外及原因
- **規則變體全收進 `☰ 模式`（與 `↺ 新一局`）**：
  - 剩 3 子飛子：預設開啟，支援關閉（無飛子變體）。
  - 無吃子和局門檻：預設 50 半步（50 plies），支援切換 50 完整回合（100 plies）。
- **版號**：首次本機預覽直接採 `v001`（不標 Beta）。
- **無任何憲法省略項目**：10 項清單 100% 完整交付。

## 檔案分工、資料保存、版本與快取機制
- `engine.js`：24-bit Bitboard 規則引擎（24 交叉點、16 三連線、三階段、成三吃子保護與全員成三特例、困斃／不足 3 子／三次重複／50 或 100 半步和局、NMM-FEN 與文字棋譜匯出／貼上匯入、D4／Auto16 對稱轉換）。
- `ai.js`：迭代加深 PVS + 64-bit Zobrist 置換表 + 殺手／歷史／吃子排序 + 分層評估（`evalTier` 0/1/2）+ `opponentLevel` 預期勝率模型。
- `classics.js`：8 局經典開局、雙三陷阱、風車雙成三（Windmill）、困斃絕殺、三子飛子、無飛子變體與成三保護題庫。
- `pvp.js`：零伺服器 PeerJS WebRTC P2P 4 碼開房、最多 8 人觀戰、規則同步與 `createProtocolGuard` 序號／重放防護。
- `app.js` / `index.html` / `style.css` / `locales.js` / `qr.js`：完整 UI、18 語系、SVG 24 點棋盤與手邊待放子盤、#ioDialog 貼上匯入與 QR `<svg>`。
- `localStorage` 鍵前綴 `nmm:`，相容 `tools/history.mjs` 歷史封存隔離。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生完整單檔 `offline.html`（內嵌 MIT `LICENSE`、無外部資源），已通過 `tools/verify.mjs` 18/18 測試。
- 零外部圖檔與字型；`icons/app-{180,192,512}.png` 由 `tools/icons.mjs` 原創生成；`qr.js` 採 `@paulmillr/qr` MIT 授權。

## 本次更新的通用偏好與範本同步狀態
- 2026-12-25 依據最新 `webapp-kit` 範本建立 `.webapp-kit` 與 `docs/WEBAPP-RULES.md` 快照。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- **本機 Local 清單（`@catalog`）**：待補登（本次嘗試登記時 `@catalog` 鎖由並行發布佇列佔用逾時，待佇列清空後執行 `node tools/catalog.mjs --add nine-mens-morris "九子直棋"`）。
- **GitHub 公開目錄（`webApps`）**：待同步（須待 `peterkuo/nine-mens-morris` 建倉與 Pages 上線後執行 `node ..\webapp-kit\tools\publish-app.mjs nine-mens-morris --sync`）。

## 本機預覽、測試、建置及發布指令
- 區網預覽（執行中）：`http://192.168.1.25:4205`（`node tools/preview.mjs 4205 --lan 192.168.1.25`）
- 測試：`node --test tools/verify.mjs tests/audit-differential.mjs tests/audit-invariants.mjs tests/audit-tactics.mjs tests/audit-p2p.mjs`
- 突變：`node tools/audit-mutation.mjs`
- 校準：`node tools/calibrate-levels.mjs`
- **待冷卻後一鍵續跑遠端建倉與發布**：
  ```powershell
  cd C:\projects\webApp\nine-mens-morris
  gh repo create peterkuo/nine-mens-morris --public --source=. --remote=origin --push --description "Nine Men's Morris — calm, minimal offline board game with 6-level 24-bit Bitboard AI, move evaluation, classic study library, endgame setup, and P2P online rooms" --homepage "https://peterkuo.github.io/nine-mens-morris/"
  gh api -X POST repos/peterkuo/nine-mens-morris/pages -f source[branch]=main -f source[path]=/
  cd C:\projects\webApp\webapp-kit
  node tools/catalog.mjs --add nine-mens-morris "九子直棋"
  node tools/publish-app.mjs nine-mens-morris --sync
  ```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- **本機 Git**：已初始化 `main` 分支並提交 `v001`（首筆提交 `9079fdb`，工作區乾淨）。
- **遠端 GitHub 儲存庫**：尚未建立（受 GitHub 帳號層級 `createRepository` 短期建倉頻率限制暫時受阻：`You have created too many repositories, too quickly. Please try again later.`）。
- **預定正式網址**：`https://peterkuo.github.io/nine-mens-morris/`（Pages 來源：`main` 根目錄 `/`）。

## 已測項目與結果、實機待測項目
- **6 道品質驗收**：全數 PASS（詳見 `AUDIT_REPORT.md`）：
  1. 獨立 Reference Model 差分：2,000 局全階段覆蓋 0 差異。
  2. 不變量與對稱性：盤面守恆、FEN/棋譜往返、D4 (8) 與 Auto16 (16) 全數通過。
  3. 戰術回歸與 `opponentLevel`：一步成三／必防／困斃／風車／確定性全數通過。
  4. 隔離環境定向突變：**12/12 (100.0% KILLED)**。
  5. P2P 故障注入：重複／亂序／舊局重放／非法封包與輔助權限全數通過。
  6. `verify.mjs` 18/18 PASS ＋ 實機瀏覽器雙視窗 E2E（Desktop `1280×800` 與 Mobile `390×844`）：0 錯誤、0px 溢出、QR `<svg>` 210×210px 實機渲染、打譜／擺殘局／貼上匯入／◎ 評估全數通過。
- **L1–L6 分級校準（`tools/calibrate-levels.mjs`）**：全綠燈通過（L2vL1 90.0%、L3vL2 75.0%、L4vL3 67.5%、L5vL4 70.0%、L6vL5 67.5%；L3–L6 戰術 5/5；L4–L6 100% 確定性；L1–L5 P95 ≤ 9.6ms、L6 P95 = 116.4ms）。
- **實機待測**：待使用者於區網手機／桌機試玩並確認是否「發布」（Git + GH Pages + `webApps` 公開清單文案確認）。

## 已知限制與下一步
- 等待使用者於 `http://192.168.1.25:4205` 試玩回饋；若確認「發布」，再進行初始化 Git、提交、推上 GitHub Pages 與確認 `webApps` 總覽一行介紹。
