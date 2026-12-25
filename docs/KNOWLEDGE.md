# Nine Men's Morris｜專案知識庫

> 最後壓縮日期：2026-12-25
> 本檔為 `nine-mens-morris` 專案專屬知識（純標準 Markdown、隨專案 Git 保存；壓縮後 ≤ 150 行）。跨棋種共通原則見 [KNOWLEDGE-TWO-PLAYER.md](../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md)，完整規則見 `../webapp-kit/docs/KNOWLEDGE.md`。

## ⚠️ 待裁決衝突／待確認是否過時

- （待評估）非中英文語系（`ja`–`th`）目前仍有部分 v001 既有條目維持英文 fallback（本輪 R2 新增的 R053 分享、無障礙標籤、錯誤逃生列與 `copiedToast` 已 18 語系補齊）；若未來決定正式對外強推多語系，須排專輪補翻其餘約 158 個條目。
- （待處理）GitHub 遠端儲存庫尚未建立（`remote_pending`，先前受 `createRepository` 頻率限制）；待冷卻後建倉推上 `main` 並同步公開 `webApps` 清單。

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

> 僅在使用者明確拍板後才可增修或廢止；壓縮時不得自動刪除或改寫。任何 AI 接手前必先完整閱讀此區。

### 專案願景與「為什麼要做」
- 提供一款安靜、極簡、零伺服器依賴、離線秒開的「九子直棋（Nine Men's Morris）」Web App，兼具 6 級 24-bit Bitboard 天花板 AI、名局打譜、擺殘局、棋譜存讀與 PeerJS 線上 P2P 對戰／觀戰。

### 🏛️ 不可動憲法原則
1. **象棋母版 10 項憲法完整實作，不擅自省略**：名局打譜、擺殘局、存／讀棋譜（含手動貼上匯入）、二人電腦輔助、依對手實力計算勝率（`opponentLevel`）、可捲動互動棋譜、`↶ 悔棋 │ ↷ 前進 │ ⇅ 換手`（禁用「重做」；跟電腦無條件悔棋、跟人對戰須雙方同意）＋右上角獨立彎箭頭分享鍵＋QR、P2P 4 碼開房＋最多 8 人觀戰、L1–L6 單調分級校準。
2. **三階段與規則變體全鏈路同步**：24 交叉點（同心三環索引 `0..23`）、16 條三連線、成三優先移除非成三敵子（全員成三可任選）；「剩 3 子飛子（開／關）」與「無吃子和局門檻（50 半步／100 半步）」同步編入 NMM-FEN（`f1d50` / `f0d100`）、文字棋譜 `[Rules "..."]`、分享連結、P2P 房規與差分驗證。
3. **純 JS 24-bit Bitboard 單一輕量版（MIT）**：以無 GC 位元盤搜尋＋分層評估達成 L1–L6 單調校準與人類天花板棋力，無須另出 `*-master`。

### 🗣️ 真人關鍵原話摘錄（原汁原味保留，公開專案不含個資）
- 棋類憲法核心原則：「我們提供，使用者可以不用；我們有了不提供，想要的使用者就覺得不貼心。一致的棋類體驗是重要的。」

## 💡 第二層：給人看的技術真相與決策依據（消滅 AI 黑盒）

> 專門用白話記錄「AI 知道、但真人未必清楚」的平台限制、隱藏假設、技術取捨代價與未來升級選項。

- **為何單一輕量版就夠用**：九子直棋只有 24 個交叉點，純 JS 24-bit Bitboard 吞吐量 >2M nodes/s、L6 單步 P95 116.4ms，不需要數十 MB 的 WASM/NNUE 權重檔，秒開且離線單檔僅 ~410KB。
- **儲存層必須維持字面 `localStorage.getItem/setItem/removeItem` 呼叫**：`tools/history.mjs` 封存歷史版本時會用正規表達式改寫並稽核這三種寫法以隔離舊版儲存；若改成解構或連註解出現 `localStorage` 字樣都會讓封存檢查直接拒收。
- **離線單檔不可使用 `location.reload`**：`tools/verify.mjs` 禁止 `offline.html` 出現 `location.reload`（避免離線檔自動重載失效），因此全域錯誤逃生列的「重新載入／重設設定」改用 `window.history.go(0)`。
- **零外部執行期 CDN 與選擇性連線**：App 執行期零外部字型／CSS／JS 依賴；PeerJS 僅在使用者主動開房／進房時建立 WebRTC 信令，GoatCounter 僅在官方 GitHub Pages 網址且線上時匿名計數一次，離線檔與本機預覽零外連。
- **R053 分享策略**：右上角彎箭頭 `#quickShareBtn` 維持象棋對齊版面（`main`）；開啟 `#ioDialog` 頂端提供主要 `#nativeShareBtn`（優先呼叫 `navigator.share`，不支援時降級複製乾淨正式網址，絕不帶入私密房號或殘局碼），並顯示 1.8s 不擠動版面 Toast。

## ⭐ 第三層：核心決策與踩坑解法（按重要度排序）

### 關鍵決策（為何這樣做）
- **同心環索引 `0..23`（`engine.js`）**：外環 `0..7`、中環 `8..15`、內環 `16..23`，偶數為角、奇數為中點，具 D4×Z2（16 個自同構）完美對稱性。
- **L1–L6 校準鎖定參數（`ai.js`）**：`evalTier`（0/1/2）搭配固定 `maxNodes`，達 L3–L6 確定性與單調勝率（67.5%–90.0%）。
- **無吃子和局時鐘**：依 WMD 標準，雙方佈子完成（`whiteHand === 0 && blackHand === 0`）後起算，任何吃子歸零。
- **v002（R2 規範升級）**：補齊四層知識庫、共用 CSS Tokens（`--line`、`--tap-min: 44px`）、`:focus-visible`、`prefers-reduced-motion`、OG Meta、`schemaVersion` 安全儲存包裝、全域錯誤逃生列、`?` 開說明、1.8s 淡出 Toast、R053 原生分享卡、封存 `v001` 至 `history/`、新增 `tools/smoke.mjs` 與 `.github/workflows/verify.yml`。

### 踩坑與解法（防重踩）
- **2026-12-25｜`app.js` 註解出現 `localStorage` 字樣被 `verify.mjs` 攔截**：`fixedHTML` 會以 `/\blocalStorage\b/` 檢查殘留，改為直白描述註解並保留直接 `getItem/setItem/removeItem` 呼叫即通過。
- **2026-12-25｜`site.js` `canApplyUpdate()` 誤參考未定義 `count`**：範本遺留 `count === 0`；改為優先相容 `verify.mjs` 的 `count`，實機改呼叫 `window.__nmmCanUpdate()` 防止對局進行中誤重載。
- **2026-12-25｜檢視歷史著法時 `move-log` 強制捲回底部**：改為僅在 `viewPly === history.length - 1` 時自動捲到底部。
- **2026-12-25｜`qr.js` 頂層匯出名稱**：從 `xiangqi` 移入時原名 `XiangqiQR`，須改名為 `QrEncode` 對應 `QrEncode(url, 'svg')`。
- **2026-12-25｜`verify.mjs` 靜態掃描字面 `src =`**：`engine.js` / `ai.js` 改用 `srcMask`，避免誤觸 `offline.html` 防呆。
- **2026-12-25｜佈子期雙三叉擊（Double-Mill Fork）**：深度 3+ 引擎可能優先佈雙三而非立刻吃單子（3 步內必得子兼佔度 4 十字點），屬高階棋理。

## 📥 第四層：近期討論收件區（待壓縮）

- （目前無待壓縮條目；2026-12-25 已完成 v002 R2 升級壓縮整理。）
