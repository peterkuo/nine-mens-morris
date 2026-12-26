# 產品評審團審查意見：`nine-mens-morris`

> 修繕進度：已於 v003 完成 Top 3 與關鍵 Bug 修繕
> 審閱日期：2026-12-26｜審閱模式：多觀點產品評審團（唯讀審閱，未修改任何程式碼）
> 綜合評分：**79 / 100**（🟡 75-89 堪用待打磨）｜美學 82 · 介面合理性 72 · 極簡 76 · 傳播 78 · 護城河 86
> 一句總評：24-bit Bitboard 引擎與測試護城河堪稱頂規，但前台讓低頻選單擠爆手機首屏、且 P2P 還藏著悔棋與中途觀戰必卡死的序號漏洞。

---

## 1. 一句總評與五維短評

> **總評（79/100｜🟡 75-89 堪用待打磨）**：引擎與測試護城河寫到頂級水準，但前台把低頻控件硬塞上主屏、P2P 還藏著悔棋與中途觀戰必死的序號鎖死 Bug，差臨門一腳才算真正精品。

| 維度 | 分數 | 一句短評 |
| --- | :---: | --- |
| 🎨 美學質感 | 82 | 無印暖紙色調與手工 SVG 棋子極耐看，但手機頂列折行壓縮棋盤，且 `#pvpRoomBadge` 偷渡了 `👁` emoji。 |
| 🖐️ 介面合理性 | 72 | 棋盤 26px 熱區與鍵盤可及性佳，但 P2P 悔棋／觀戰序號必卡死、誤點受保護敵子會靜默退回整步，且多處彈窗按鈕未達 44px。 |
| ✂️ 極簡克制 | 76 | 首屏 1 秒直玩免遮罩很克制，但 `#language` 霸佔頂列、`#evalProfileSelect` 閒置常駐、`#ioDialog` 塞滿 6 卡＋匯入表單。 |
| 🚀 傳播分享 | 78 | 有 `#quickShareBtn`、R053 `#nativeShareBtn` 與房間／局面 QR，但「分享 App」與「分享局面」混在同一密集彈窗且 QR 帶有冗餘參數。 |
| 💎 差異化護城河 | 86 | 24-bit Bitboard＋D4×Z2 對稱＋L1–L6 嚴格單調校準＋零伺服器 P2P 遠勝市面雜牌九子直棋，可惜強大棋理未轉譯成前台教學亮點。 |

---

## 2. 七問直擊

### 2.1 賣點是什麼？（誰在什麼情境下最受益？）
- **核心賣點**：目前唯一把「100% 離線輕量（無 WASM 重載）」與「完整 WMD 規則＋人類天花板 AI＋經典研究庫＋免伺服器 P2P 好友開房」合體的九子直棋工具。
- **最受益對象與情境**：
  1. 想在通勤或無網路環境下練棋、從新手（L1–L2）打到高手級（L6）的單機玩家；
  2. 想現場研究「風車連殺／雙三陷阱／三子飛子」或掃 QR Code 跟朋友即時對戰的桌遊愛好者。
- **目前模糊點**：對外只露出冷冰冰的 `Lv.1–Lv.6` 與「Bitboard 引擎」工程詞彙，玩家點開當下看不出它跟普通免費棋類小遊戲差在哪（例如「零失誤防守、支援雙規則變體、內建經典戰術題庫」）。

### 2.2 功能有達到宣稱嗎？（功能核實）
比對 `README.md`、`docs/HANDOFF.md` 與實際程式碼（`app.js`、`engine.js`、`ai.js`、`pvp.js`、`classics.js`），**AI 棋力、Bitboard 規則與 8 局經典題庫貨真價實，但 P2P 與局部 UI 狀態存在 5 個實質漏洞**：

1. **【致命 Bug】P2P 同意悔棋後，下一步棋會被對方永久拒收（`pvp.js` + `app.js`）**：
   - `pvp.js` 的 `createProtocolGuard` 以 `seenSeqs`（`Set`）防重放；但 `app.js` 在收到 `ack-undo` 時（第 1195、1675 行）只呼叫 `pvpGuard.setSeq(lastSeq - 1)` 退回序號、**沒有從 `seenSeqs` 移除已撤回的序號**。結果悔棋成功後，下一手送出相同的 `seq` 會直接觸發 `validatePacket` 的 `duplicate` 攔截，雙方棋盤永久脫鉤卡死。
2. **【致命 Bug】P2P 中途加入的觀戰者永遠看不到後續著法（`app.js:1265`）**：
   - 房主對新觀戰者送出的 `hello` 封包只帶 `fen`，**漏傳當前的 `seq`**；觀戰端在 `handlePvpMessage` 收到 `hello` 後執行 `pvpGuard.reset(msg.matchId)` 將 `lastSeq` 歸零。之後第 15 手棋抵達時因 `15 !== 0 + 1` 被判定 `out_of_order` 全部丟棄——除非觀戰者在第一手前就進房，否則畫面完全不動。
3. **【狀態 Bug】從 `☰ 模式` 切入 P2P 房間管理面板，房間資訊與下拉值空白（`app.js:1525-1530`）**：
   - 點擊頂列 `#pvpRulesBtn` 會同步填入 `#pvpActiveInfo`、`#pvpMidUndo`、`#pvpMidAssist`；但從 `☰ 模式` 裡的 `#pvpBtn` 打開 `#pvpDialog` 時卻漏寫這三行同步，導致房號顯示空白、規則下拉重設成預設值。
4. **【狀態 Bug】`localStorage` 沒存 `mode`，重整把「同機雙人」洗回單人打電腦，且輪到 AI 時不會自動續走**：
   - `saveLocal()` 未記錄 `mode === 'local'`；若單人模式在輪到 AI 思考時（或黑方先行）重新整理頁面，`Boot` 只呼叫 `renderAll()` 而不觸發 `scheduleAiMove()`，棋盤直接鎖死等待使用者發現右上角那顆小小的 `#resumeAiBtn`。
5. **【防呆漏洞】`#newGameDialog` 取消前提前污染全域狀態 ＋ `site.js` 更新提示缺 fallback**：
   - 在 `#newGameDialog` 點擊 `#optSideWhite` / `#optSideBlack`（`app.js:1395`）或規則切換後按右上角 `×` 取消，全域 `humanSide` 與 `rules` 已被改寫，直接破壞進行中的這盤棋。
   - `site.js:22` 與 `versions.js:20` 直接讀取 `messages[document.documentElement.lang][key]`，若遇未收錄語系碼會拋出 `TypeError` 觸發全域錯誤逃生列。

### 2.3 操作方式、任務流程與介面配置合理且最佳化了嗎？
- **打開 → 落子 → 成三吃子 → 結果 → 分享／重來 全流程檢視**：
  1. **成三吃子失敗沒有「成三保護」提示（`app.js:879-888`）**：九子直棋新手最常疑惑「為何不能吃對手那顆連成三的棋子」。目前 `pendingCapture` 階段誤點受保護的敵子或空白處，程式會**一聲不響直接取消整步成三移動**把棋子彈回原處，完全沒有 `showToast` 解釋規則。
  2. **手機端（390×844）頂列折行，導致主控制區被擠出首屏**：
     - `.top-controls` 在 `≤860px` 設為 `flex-wrap: wrap; width: 100%`，因為塞了 `#levelSelect`、`#language`、`#quickShareBtn`、`#help` 四個元件，`.topbar` 吃掉近 `96px` 高度；加上下雙手棋盤托盤、棋盤、`status-bar` 與 3 排 `#playBar`（`148px`），總高超過 `880px`，`#end-slot`（`↺ 新一局`／`☰ 模式`）和 `#moveLog` 直接掉出 844px 首屏可視區外。
  3. **多處互動按鈕未達 `44×44px` 觸控底線**：
     - 雖然 `#playBar` 與 `.seg-btn` 有套 `min-height: var(--tap-min)`，但擺殘局區 `.setup-actions button`（`#setupClearBtn`、`#setupShareBtn`、`#setupCancelBtn`）、匯入區 `.import-grid button`（`#importToStudyBtn`、`#importToSetupBtn`）、P2P 房內 `#pvpActiveDrawBtn`／`#pvpActiveRematchBtn`／`#pvpLeaveBtn` 與 `.move-chip` 都沒設 `min-height: 44px`，手機拇指極易誤觸。
  4. **P2P 斷線／悔棋等待缺乏引導**：
     - 按下 `#undoBtn` 送出 `req-undo` 後沒有鎖定按鈕或顯示「等待對方同意中」，可連點洗頻；對方斷線也只閃過 1.8 秒 Toast，房間卻維持 `online` 死局，沒有提供「一鍵改由 AI 接手繼續下」的救援按鈕（明明 `#pvpLeaveBtn` 會重開新局，不能無縫接續殘局）。
  5. **擺殘局 `#setupBar` 缺「和局門檻」控制**：
     - 可切換 `#setupFlyBtn`（飛子），卻無法設定 `drawLimit`（50 / 100 步）；且 `#setupWHand` / `#setupBHand` 綁定 `change` 而非 `input`，手機打完數字不失焦直接按「開始」容易漏讀或卡驗證。

### 2.4 KISS 了嗎？最簡了嗎？
- **優點**：開局零教學彈窗、零登入牆，1 秒內可點交叉點落子，保留象棋母版所有核心功能。
- **過度暴露的低頻與冗餘設計**：
  1. **`#language` 不該佔據主頁頂列**：語言偏好通常設定一次就不再動（且預設已自動偵測瀏覽器語系），放在 `.top-controls` 跟 `#levelSelect` 搶空間，是手機首屏折行的元兇。應移進 `？` 的 `.prefs-box`（音效開關旁）。
  2. **`#evalProfileSelect`（Fast / Deep / Max）閒置時常駐主面板**：多數對局根本沒開啟 `◎ 評估`，這顆下拉卻長期佔據 `#playBar` 第二列一半版面；反而在 `#studyBar` 的 `#studyEvalBtn` 旁卻完全調不到它。應只在 `evalOn === true` 時展開（或收進 `#evalSummary` 列與 `？` 設定）。
  3. **規則變體在兩個彈窗重複出現**：`3-stone flying` 與 `No-capture draw` 在 `#newGameDialog` 和 `#gameDialog` 各寫一組相同開關；而 `#ioDialog` 同時塞了 6 張匯出卡＋房間區＋貼上文字區＋3 顆匯入鈕，概念過載。
  4. **工程師／西洋棋腔調殘留**：`50 plies` / `50 turns (100)` / `No-cap 0/50`、`Board code`、`NMM-FEN` 等術語對一般桌遊玩家偏生硬（直覺講「無吃子滿 50 步／100 步和局」、「複製局面碼」更白話）。

### 2.5 有更好的做法嗎？（結構升級建議）
1. **重組 `#playBar` 視覺主次與手機單屏收斂**：
   - 頂列移除 `#language`（收進 `？`）後恢復單行 48px；將 `#playBar` 在 `evalOn === false` 時隱藏 `#evalProfileSelect`，讓 `◎ 評估`、`↺ 新一局`、`☰ 模式` 視覺層級拉開（例如 `↺ 新一局` 或 `☰ 模式` 採柔強調區隔，高頻 `↶ 悔棋` 靠近拇指區）。
2. **將 `#ioDialog` 拆清「分享戰局」與「棋譜存讀」心智模型**：
   - 頂端保留 1 個最明確的主分享行動（依情境自動切換：**P2P 房中→邀請進房連結＋QR；一般對局→分享目前局面＋挑戰好友；純推薦→乾淨 App 連結**），把冷門的 `.txt` 下載、單行局面碼、貼上匯入摺進 `<details>`「進階：棋譜匯出與貼上匯入」，並拿掉 `buildShareUrl()` 裡冗餘的 `fly=` 與 `draw=` hash 參數，讓 QR 碼更疏朗好掃。
3. **把底層 Bitboard 棋理轉譯為前台「一句話戰術標籤」**：
   - 當開啟 `◎ 評估` 或走完關鍵手時，善用 `engine.js` 已算出的「中環十字（d6/f4/d2/b4）控制」、「雙三聽牌」、「風車威脅」在 `#evalSummary` 補一句人話短評，直接把技術護城河變成玩家看得到的爽感。

---

## 3. 六大評審犀利點評

- **🎨 美學與視覺總監**：暖紙底色 `#f4f1e8` 配森林綠 `#38574a` 與 SVG 棋盤立體高光很有無印日用品氣質，但 `app.js:631` 的 `#pvpRoomBadge` 竟偷塞了 `👁` emoji，且 `#playBar` 七顆鈕全長一個樣，毫無主次焦點。
- **🖐️ 互動／流程與介面合理性審查員**：`pvp.js` 的 `seenSeqs` 忘了在悔棋時清掉序號、觀戰 `hello` 忘了帶 `seq`，兩條都能在實戰中直接讓對戰卡死；另外成三時點到對方已成三的棋子卻靜默取消自己整步棋，新手絕對以為網頁當掉了。
- **✂️ 80/20 減法極簡師**：`#language` 這種一年改不到一次的選項居然跟難度選單並排坐在首屏黃金位，還害手機頂列折成兩行；`#evalProfileSelect` 沒開評估也在主區罰站，完全違背 80/20 原則。
- **🚀 病毒傳播與分享顧問**：有做 R053 `#quickShareBtn` 和 `#nativeShareBtn` 值得肯定，但點開 `#ioDialog` 瞬間跳出六張功能卡片加匯入框，「分享此 App」和「複製局面連結」各自為政，朋友收到連結只覺得這介面是給棋手用的工程工具。
- **😈 魔鬼代言人**：你們自己寫了 30 個自動測試和突變測試全過，結果 `pvpGuard` 悔棋重放與觀戰中途進房兩個真實流程卻沒覆蓋到，證明「測過的單元很強，串起來的場景還會漏風」。
- **🎯 領域／目標族群專家**：收錄「風車連殺」、「鐵桶困斃」、「全員成三破陣」這 8 局經典題庫非常懂九子直棋精髓，只可惜 `50 plies / 100` 的術語和缺少「為何不能吃這顆子」的棋盤提示，會在最後一哩把入門玩家擋在門外。

> ⚡ **評審衝突標記**：**✂️ 極簡師** 主張把 `#ioDialog` 的匯入框與 PGN/FEN 選項全數摺疊隱藏；**🎯 領域專家** 與 **棋類憲法** 則提醒核心進階棋友常需快速貼上棋譜復盤。**折衷解**：主彈窗上方保留簡潔「分享／QR」兩件事，下方「匯入與文字棋譜」維持同彈窗單一 `<details>` 折疊（記住展開狀態），既保極簡又一鍵可達。

---

## 4. 🏆 Top 3 最該改的高槓桿升級建議

1. **【修 Bug＋止血】修復 P2P 悔棋重放卡死、觀戰中途進房斷線與取消開局突變**
   - **改哪裡**：`pvp.js`（新增 `unseeSeq(seq)` 或重設 `seenSeqs` 邊界）、`app.js:1195, 1675`（`ack-undo` 同步移除該 `seq`）、`app.js:1265`（觀戰 `hello` 夾帶 `seq: pvpGuard.getLastSeq()` 並於接收端同步）、`app.js:1525`（`#pvpBtn` 同步房間資訊）、`app.js:1395`（`#newGameDialog` 改用暫存變數，按 `#newGameBtn` 才套用 `humanSide`）。
   - **為什麼爽**：直接消除實機 P2P 對戰中最致命的三顆未爆彈，讓 4 碼開房與觀戰體驗從「測試過關」變成「真人可放心打完一整盤」。

2. **【80/20 減法＋手機一屏看完】將 `#language` 移入 `？` 偏好設定、開關式收折 `#evalProfileSelect`，並移除 `👁` emoji**
   - **改哪裡**：`index.html`（將 `#language` 從 `.top-controls` 移入 `#helpDialog .prefs-box`；將 `#resumeAiBtn`／`#backToStudyBtn` 預設字中的 `▶`／`↩` 與 `app.js:631` 的 `👁` 改為純文字或線條 SVG）、`style.css` & `app.js`（當 `evalOn === false` 時隱藏 `#evalProfileSelect` 並讓 `#evalBtn` 撐滿或與 `#end-slot` 緊湊排列；補齊 `.setup-actions button`、`.import-grid button`、`#pvpActiveDrawBtn` 等 `min-height: 44px`）。
   - **為什麼爽**：`390×844` 手機頂列瞬間縮回單行、棋盤與所有主操作鍵輕鬆進一屏不捲動，且全面真正落實 `≥44×44px` 觸控契約。

3. **【新手防呆＋規則白話化】補上「成三保護」點擊提示，並重整 `#ioDialog` 與規則文案**
   - **改哪裡**：`app.js:885`（當 `pendingCapture` 期間點擊非可吃敵子時，若該子屬於對手已成三棋子，保留 `pendingCapture` 並 `showToast` 提示「該子在三連線中受保護，請選其他敵子」，不直接退回整步棋）、`app.js:230`（`buildShareUrl` 移除 `#fen` 已包含的 `fly`/`draw` 冗餘參數讓 QR 變簡潔）、`#ioDialog`（將進階匯入與 `.txt`／局面碼收進 `<details>`，文案把 `50 plies`／`Board code` 改為「50 步／100 步」、「單行局面碼」）。
   - **為什麼爽**：新手不再被「棋子突然彈回」嚇到，掃 QR 成功率提高，分享彈窗一眼看懂該按哪裡。

---

## 5. 💎 最值得保留、千萬別改壞的原亮點

- **24-bit Bitboard＋D4×Z2 對稱引擎與嚴格 L1–L6 校準（`engine.js`、`ai.js`）**：無 GC 位元盤搜尋＋固定節點決定性校準＋`opponentLevel` 動態勝率模型，410KB 單檔即達人類天花板，是本案真正的靈魂底座。
- **100% 離線架構與安全防禦底座（`download.js`、`app.js`）**：`schemaVersion: 1` 容錯儲存、全域 `#errorEscape` 逃生列、`prefers-reduced-motion`、棋盤交叉點完整鍵盤焦點操作，以及字面 `localStorage` 呼叫隔離封存歷史版。
- **8 局精選直棋經典題庫與「猜著／接手玩」（`classics.js`）**：從中環十字爭奪、雙三陷阱到風車連殺與全員成三破陣，每題附帶清楚戰術解說與「猜著模式」，直接把冷門古棋變得極有研究樂趣。

---

## 6. 📋 給開發窗口的討論起手式（精準改版指令）

> 請針對 `nine-mens-morris` 安排一輪 **v003 體驗與 P2P 實戰修補**：
> 1. **先修 P2P 與狀態必現 Bug（P0）**：在 `pvp.js` 的 `createProtocolGuard` 補上 `rollbackSeq(n)`（同步清理 `seenSeqs` 中 `> n` 的序號），並在 `app.js` 觀戰 `hello` 補傳 `seq` 讓中途觀戰者接續收著法；同時修復 `#pvpBtn` 開啟對話框未同步房間資訊、`#newGameDialog` 取消前誤改 `humanSide`/`rules`，以及 `localStorage` 漏存 `mode` 與重整輪到 AI 未自動接續的問題（並為 `site.js`/`versions.js` 語系查詢補上 `messages.en` fallback）。
> 2. **手機首屏與 80/20 減法（P1）**：將 `#language` 從頂列移進 `#helpDialog` 的 `.prefs-box` 讓手機 `.topbar` 單行不折行；`evalOn === false` 時隱藏 `#evalProfileSelect`；補齊 `#setupBar`／`.import-grid`／`#pvpActivePanel` 所有按鈕 `min-height: 44px`；並將 `#pvpRoomBadge` 的 `👁` emoji 換為純文字／SVG。
> 3. **規則提示與分享減壓（P1）**：成三吃子誤點受保護敵子時改以 `showToast` 說明且不取消該步移動；移除 `buildShareUrl()` 的冗餘 `fly`/`draw` hash 參數；將 `#ioDialog` 進階匯出／匯入摺疊並把 `50 plies` 改為更直覺的桌遊用語；新增 P2P 悔棋＋中途觀戰整合測試進 `tests/audit-p2p.mjs`。
> 請先確認以上改版範圍與優先序，再依規範取得專案鎖動手實作。
