# Nine Men's Morris 專案規則

本專案沿用上層共用規範 `../webapp-kit/AGENTS.md`（備援快照見 `docs/WEBAPP-RULES.md`）與二人對戰棋類共通規範 `../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md`。

## 專案定位與例外

- **產品名稱**：`nine-mens-morris`（繁中「九子直棋」、英文「Nine Men's Morris」），MIT 授權，單一輕量純 JS 版（24-bit Bitboard + Zobrist TT + PVS，無須 `*-master`）。
- **裝置定位**：一般全裝置，手機直向（390×844）與桌機雙欄（1280×800）皆 0px 水平溢出。
- **核心規則與變體**：
  - 24 交叉點、雙方各 9 子、三階段（佈子 → 沿線移動 → 剩 3 子飛子）。
  - 變體開關收於 `☰ 模式` 與 `↺ 新一局`：**剩 3 子飛子**（預設開啟，可關閉）與 **無吃子和局門檻**（預設 50 半步，可切換 50 回合／100 半步），並全鏈路同步編入盤面碼（NMM-FEN）、文字棋譜、分享連結、P2P 開房與差分驗證。
  - 成三吃子依正統規則：優先移除對手未成三棋子；僅當對手全員皆在三連線內時可任選；雙三連線單次仍吃 1 子。
- **憲法 10 項完整實作**：名局打譜、擺殘局、存／讀棋譜含手動貼上匯入、二人電腦輔助（關閉／雙方／僅白方／僅黑方，含線上 P2P 同意）、`opponentLevel` 依對手實力算勝率、可捲動互動棋譜、`↶ 悔棋 │ ↷ 前進 │ ⇅ 換手`＋獨立分享鍵（R053 `navigator.share` + 乾淨網址降級＋1.8s Toast）＋QR、P2P 4 碼開房＋最多 8 人觀戰、L1–L6 單調分級校準。
- **知識庫與收尾**：開工必先讀四層 `docs/KNOWLEDGE.md` 第一、二層（絕不擅改真人原話與憲法），說「`收尾`」依共用庫 SOP 執行。

## 常用指令

```powershell
node tools/icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/audit-differential.mjs tests/audit-invariants.mjs tests/audit-tactics.mjs tests/audit-p2p.mjs
node tools/audit-mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs 4205 --lan 192.168.1.25
```
