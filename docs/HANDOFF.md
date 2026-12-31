# 專案交接（Nine Men's Morris｜九子直棋）

## 目標與使用情境
- 獨立靜態二人對戰棋類 Web App `nine-mens-morris`（九子直棋），完全對齊 `xiangqi` 介面與 `TWO-PLAYER-GAME-SPEC.md` 棋類實作憲法 10 項核對清單，純 JS 24-bit Bitboard 引擎即達人類天花板（單一輕量版，MIT）。
- **目前版本**：`v003`（前版 `v001` 已封存至 `history/v001.html`，來源 commit `e9e497aa4b3d024e3dec77ee6294570bdfecb825`）。

## 使用者已確認的偏好、專案例外及原因
- **規則變體全收進 `☰ 模式`（與 `↺ 新一局`）**：剩 3 子飛子（預設開／可關）、無吃子和局門檻（預設 50 半步／可切換 100 半步）。
- **無任何憲法省略項目**：10 項清單 100% 完整交付。
- **本輪（2026-12-25 R2 升級與打磨）**：依 `webapp-kit` `d6540e5` 完成四層知識庫、防禦性前端、Design Tokens、WCAG AA／`≥44×44px` 觸控區、`prefers-reduced-motion`、OG Meta、R053 分享、封存 `v001`、`tools/smoke.mjs` 與 GitHub Actions CI（`.github/workflows/verify.yml`）。

## 檔案分工、資料保存、版本與快取機制
- `engine.js`：24-bit Bitboard 規則引擎（NMM-FEN、文字棋譜匯出／貼上匯入、D4／Auto16 對稱）。
- `ai.js`：迭代加深 PVS + 64-bit Zobrist 置換表 + `evalTier`（0/1/2）+ `opponentLevel` 勝率模型。
- `classics.js`：8 局經典開局、雙三陷阱、風車雙成三、困斃、飛子與成三保護題庫。
- `pvp.js`：零伺服器 PeerJS WebRTC P2P 4 碼開房、最多 8 人觀戰、`createProtocolGuard` 重放防護。
- `app.js` / `index.html` / `style.css` / `locales.js` / `qr.js`：UI、18 語系（R2 新增條目與 `copiedToast` 已全 18 語系補齊）、SVG 24 點棋盤（支援鍵盤 `tabindex`/`Enter`/`Space`）、`#ioDialog` 頂端 R053 原生分享卡、`#errorEscape` 全域錯誤逃生列。
- `localStorage` 鍵前綴 `nmm:`，含 `schemaVersion: 1` 安全 `try/catch` 包裝；讀寫維持字面 `getItem/setItem/removeItem` 以相容 `tools/history.mjs` 封存隔離。
- `site.js`：修復 `canApplyUpdate()` 呼叫未定義 `count` 問題，改接 `window.__nmmCanUpdate()` 並相容 `verify.mjs` 單元測試。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生 `offline.html`（`v002`、內嵌 MIT `LICENSE`、含 OG Meta、零外部 CDN），`history/v001.html` 已通過 CSP 與離線隔離檢查。
- 零外部圖檔與字型；`icons/app-{180,192,512}.png` 由 `tools/icons.mjs` 原創生成；`qr.js` 採 `@paulmillr/qr` MIT 授權。

## 本次更新的通用偏好與範本同步狀態
- **2026-12-25 R2 對齊 `webapp-kit` `d6540e5`**：
  - 四層 `docs/KNOWLEDGE.md`（≤ 150 行）。
  - 共用 CSS Design Tokens（`--bg`、`--surface`、`--ink`、`--accent`、`--line`、`--radius`、`--tap-min: 44px`）、`:focus-visible`、觸控目標 ≥ 44×44px、WCAG AA 對比加強（`--muted: #59544b`、座標字 `#514434`）、`prefers-reduced-motion: reduce`。
  - 統一微互動契約：Toast 1.8s 淡出不擠版面、`Esc` 關彈窗／點背景關閉、`?` 開說明、`Ctrl/⌘+S` 下載離線單檔。
  - Open Graph（`og:type`、`og:title`、`og:description`）。
  - R053 分享：主頁頂列 `#quickShareBtn`（`main`）開啟 `#ioDialog`，頂端 `#nativeShareBtn` 優先 `navigator.share`、降級複製乾淨正式網址（不含私密參數）＋ 1.8s Toast。
  - CI：新增 `.github/workflows/verify.yml` 與 `tools/smoke.mjs`（CI 執行 `verify.mjs`＋4 份 `audit-*.mjs`＋`smoke.mjs`）。
  - UI 打磨：修復檢視歷史著法時 `move-log` 強制捲回底部問題、強化 `status-bar` `min-height` 防抖、強化 `board-wrap` 暖陰影與按鍵回饋、棋盤交叉點支援鍵盤操作。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- **未修改 `webApps` 公開清單**（本輪由協調者統一批次同步，避免衝突）。

## 本機預覽、測試、建置及發布指令
- 預覽：`node tools/preview.mjs`
- 單元／靜態／差分／不變量／戰術／P2P 測試：`node --test tools/verify.mjs tests/audit-differential.mjs tests/audit-invariants.mjs tests/audit-tactics.mjs tests/audit-p2p.mjs`
- 突變測試：`node tools/audit-mutation.mjs`
- 分級校準：`node tools/calibrate-levels.mjs`
- 封存舊版：已透過 `tools/history.mjs` 的 `archiveRelease` 封存 `v001`；後續有 `origin/main` 後可用 CLI 補封存。

## GitHub 儲存庫、分支、Pages 來源、正式網址
- **本機 Git**：`main` 分支已推進至 `v002`（詳見最新 commit）。
- **遠端 GitHub 儲存庫**：`remote_pending`（尚無 `origin` 遠端，先前記錄受 GitHub `createRepository` 頻率限制，待冷卻後建倉推上 `main` 並開啟 Pages）。
- **預定正式網址**：`https://peterkuo.github.io/nine-mens-morris/`

## 已測項目與結果、實機待測項目
- **Static + 規則／差分／不變量／戰術／P2P 測試（v002）**：**30/30 PASS**（2.46s；含 `archive index is complete` 驗證 `history/v001.html` 與 `archive builder refuses networked...` 驗證 `v002`）。
- **無頭 Edge CDP 煙霧測試（v002，已清理暫存腳本）**：**22/22 PASS**
  - Desktop `1280×800` 與 Mobile `390×844`：0 `console.error` / `pageerror` / HTTP≥400、0px 水平溢位、`v002` 正確顯示、OG Meta 齊備、主要按鍵與分享鍵皆 ≥ 44×44px。
  - 核心互動（落子＋AI 回應）、`schemaVersion: 1` 重整還原、損毀 JSON 安全降級不白屏。
  - R053 分享彈窗＋`#nativeShareBtn` Toast 顯示與 1.8s 自動淡出、QR `<svg>` 渲染、`?` 開說明、`history/v001.html` 列表載入、全域錯誤逃生列顯示。
  - 離線單檔 `file:///.../offline.html`（`390×844`）：`v002`、0 錯誤、0px 水平溢位、棋盤與 QR 渲染正常。
- **既有 v001 未異動核心驗證沿用**：突變測試 12/12 KILLED、L1–L6 分級校準全通過（本輪未動 `engine.js` / `ai.js`）。
- **待實機／待發布確認**：待遠端建倉（`remote_pending`）後於實機驗證 GitHub Pages、GitHub Actions CI 首跑與 `navigator.share` 原生選單。

## 已知限制與下一步
- 尚無 `origin` 遠端（`remote_pending`），本機已完成 `v002` 提交；待遠端建倉並推送 `main` 後由協調者同步 `webApps` 公開清單。
- 非中英文語系（`ja`–`th`）仍有 v001 既有英文 fallback 條目，可於後續專輪補翻。

## 補推與公開上架紀錄（2026-12-26）
- **GitHub 儲存庫**：[peterkuo/nine-mens-morris](https://github.com/peterkuo/nine-mens-morris)（public，`main`）
- **正式網址 / Pages**：[https://peterkuo.github.io/nine-mens-morris/](https://peterkuo.github.io/nine-mens-morris/)（`main` / `/` 已啟用）
- **交付版本**：`v002`（程式提交 `30e28eb55bfe1504de1b17f367d684215013893c`，純交接紀錄不升版）
- **公開目錄佇列**：已投遞進 `webapp-kit` `directory-queue`，待全批補推完成後合批同步至 `webApps`。

## v003 評審修繕摘要（2026-12-26｜依 `docs/REVIEW.md`）
- **P2P 協議與狀態修復**：
  - `pvp.js` 的 `createProtocolGuard` 新增 `rollbackSeq(n)`（退回 `lastSeq` 並清理 `seenSeqs` 中 `> n` 序號），解決雙人同意悔棋後下一步被 `duplicate` 永久拒收問題；P2P 悔棋請求期間鎖定 `#undoBtn` 防連點並支援拒絕解鎖。
  - `app.js` 房主對中途觀戰者送出 `hello` 補傳 `seq: pvpGuard.getLastSeq()`，觀戰端接收後同步 `setSeq`，解決中途觀戰者後續著法全部 `out_of_order` 遺失問題。
  - 統一 `syncPvpActivePanel()` 修復從 `☰ 模式` 進房管理面板資訊空白；`#newGameDialog` 改用暫存草稿狀態避免取消開局污染進行中棋局；`saveLocal`/`loadLocal` 補存與還原 `mode`（含同機雙人）與 `pvpRules`，且重整後輪到 AI 自動續走；`site.js`/`versions.js` 語系查詢補上 `messages.en` 安全 fallback。
- **手機首屏收斂與 80/20 減法**：
  - 將 `#language` 移入 `#helpDialog .prefs-box`，手機端 `.topbar` 收斂回單行不折行；`#evalProfileSelect` 預設隱藏、僅於開啟 `◎ 評估` 時展開；移除 `#pvpRoomBadge` 的 `👁` emoji 與按鈕多餘箭頭符號；補齊擺殘局／匯入／P2P 房內所有按鈕 `min-height: 44px`；`#setupWHand`/`#setupBHand` 改即時監聽 `input`＋`change`。
- **新手防呆與分享減壓**：
  - 成三吃子誤點受保護敵子時保留 `pendingCapture` 並以 Top Layer Toast 提示成三保護規則；`buildShareUrl()` 移除冗餘 `fly`/`draw` hash 參數讓 QR 更簡潔；`#ioDialog` 進階棋譜匯出與貼上匯入摺疊進 `<details>`，規則文案白話化並同步補齊全部 18 語系。
- **驗收結果（v003）**：
  - `node tools/offline.mjs` 重建離線單檔通過。
  - `node --test tools/verify.mjs tests/audit-differential.mjs tests/audit-invariants.mjs tests/audit-tactics.mjs tests/audit-p2p.mjs`：**32/32 PASS**（新增 P2P 悔棋重放與中途觀戰序號同步整合測試）。
  - `stability-lint nine-mens-morris`：**0 error(s), 0 warn(s)**；`stability-smoke nine-mens-morris`：**5/5 gates PASS**。

## v004 對齊 TWO-PLAYER-GAME-SPEC v2 + R163 護眼配色（2026-12-27）
- **版號與預設難度**：升至 `v004`；依 R106 將預設難度調為新手友善 Lv.2（`config.js`）。
- **R163 護眼背景與功能區配色**：於「？」偏好設定新增 6 組校準預設色票（暖米白／羊皮紙／豆沙綠／霧藍冷灰／書房深茶木／深夜炭墨）與自訂 `<input type="color">`（依相對亮度自動推導 `--surface`/`--btn`/`--line`/`--ink`/`--danger` 高對比，深色模式棋盤僅微降亮度濾鏡防刺眼），持久化於 `nmm:theme`，並補齊全部 18 語系翻譯。
- **手機 `390×844` 5 層 Flex 硬閘門**：手機直向重排為 `.topbar`（44px）→ `.status-bar` → `.board-stage`（`flex: 0 0 auto`）→ `#moveLog`（唯一 `flex: 1 1 auto`）→ `#playBar`（貼底、6 顆按鈕全 44px）。
- **v2 體驗與 R117/R099**：
  - 新增 `#evalBar` 細長勝率條（桌機 12px 垂直／手機 4px 水平，實測開關 0px 擠移）＋ `#evalPulse` 思考脈衝點；`#evalProfileSelect` 移出 `#playBar` 收進 `#evalSummary` 標題列。
  - 猜招升級：防洩題自動暫停評估箭頭、分級提示、`看正解` 揭曉閉環、±3% 好手同認、不灌水首答命中率、不破梗 `#challenge=...` 分享挑戰題連結。
  - 賽後 3 大關鍵失誤覆盤（手動背景掃描進度條＋SVG 勝率曲線＋點擊重練）與 `nmm:mistakes:v1` 本機錯題本分頁（`#studyDialog`）。
  - 移動／飛子階段支援 Pointer 拖曳（上偏 30px 避免拇指遮擋，`touch-action: none`），保留點擊兩下模式。
  - 進行中開新局、認輸、清空擺陣、清空錯題本、切換規則皆加 3 秒兩段確認（R099）；修復 `app.js` `i18n-raw-key-fallback` 警告。
- **驗收結果（v004）**：
  - `node tools/offline.mjs` 重建離線單檔通過。
  - `node --test tools/verify.mjs tests/audit-differential.mjs tests/audit-invariants.mjs tests/audit-tactics.mjs tests/audit-p2p.mjs`：**32/32 PASS**。
  - `stability-lint nine-mens-morris`：**0 error(s), 0 warn(s)**。
  - `stability-smoke nine-mens-morris`：**8/8 gates PASS**。
  - 無頭 Edge v2 驗證：手機 `.topbar=44px`、按鈕全 `44px`、`overflow=false`、`overlap=false`、`evalShift=(0,0)px`、6 色票與自訂深色推導正常、桌機棋盤 `578×578`、0 錯誤。

## v005 回歸檢查

切桌時撤銷單人 AI，防止舊局干預新局。R252 檢查局面與控制權，保留正常單人回合。

## 2026-12-29 · wave5 NINE-MENS-MORRIS-P2-001、NINE-MENS-MORRIS-P2-002

已修正「同機未確認就回退、猜著狀態仍可看到正解」。Chrome 本機與離線版回測及專案驗證 18 項通過，靜態檢查無新增項目。v006 僅本機預覽，未提交、未發布。

## T5 靜態回測 · v006

已處理 hardware-missing-pagehide、lifecycle-audio、moreapps-id-nonstandard。Chrome 網頁與離線版、專案測試 18 項及 strict 通過。沿用本機候選，未提交、未發布。
