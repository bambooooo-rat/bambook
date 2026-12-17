# CLAUDE.md

- **開始工作前先讀 `交接_開發進度.md`**：目前進度、程式位置、SU 的工作方式與下一步。結束前更新它。
- 這是純粹的學習資料站（課輔社群的教材、研討時間表、數學筆記）。讀者是用手機的學生；工具主要是 SU 自己在用。
- **版面原則（SU 指定）**：不要過度使用卡片。資訊層級靠間距（組內 4–8px、組間 28–40px）、顏色（muted 說明文字、accent 標示「現在」）、字級與字重建立；只有在同一組內才用極淡分隔線。按鈕、連結以文字按鈕為主，點擊範圍靠 padding 撐到 40px 以上。
- 使用說明與內容規則：`README.md`。版面決定：`DESIGN.md`。文件跟程式對不上時（SU 指定，2026-11-30）：**UI 設計以 DESIGN.md 為準，程式邏輯以 README.md 為準**，改程式去配合文件。
- **介面要簡單易懂（SU，2026-11-30）**：做或改介面前先載入合適的 UI skill（至少 `frontend-design`）；畫面上只放使用者需要的話，用使用者的詞（「開學日」「備份課表」），不放給開發者看的說明（實作方式、標準答案、檔案格式、字型授權）。
- commit 時 `scripts/hooks/pre-commit` 會跑 pytest；測試沒過 SU 就 commit 不了，所以交付前一定要全過。
- 改動流程：改程式前先寫測試（tdd skill），`.venv\Scripts\python -m pytest tests` 全過才交付（Python 一律用專案的 `.venv`；`tools/` 只用標準函式庫）；介面改動用 Playwright 以 iPhone 尺寸、淺色與深色截圖自查。
- 雲端環境連不到 jsdelivr 與 Google Fonts 時：先 `node tests/cdn-mirror/build.mjs`，瀏覽器測試再加 `BAMBOOK_TEST_MIRROR=tests/cdn-mirror/mirror.cjs`（絕對路徑）。
- 產生的檔案（`site-manifest.json`、`a/`、`c/`）不要手改，由 commit hook 產生。
- 教科書與簡報照放；權利人通知時再取下。解答只要網頁上時間到之前沒有按鈕即可，不做真正的鎖定。
- commit／push：SU 平常用 GitHub Desktop；**SU 明確要求時 Claude 才 commit、push**（2026-11-30 起），每次要求只算那一次。commit 訊息不加 `Co-Authored-By: Claude` 或任何把 Claude 列為作者的行（SU，2026-12-15）。
- 不另開待辦 txt、交接以外的說明檔（SU，2026-11-30）：給 SU 的實測清單寫在交付的回覆裡；長期有用的使用說明寫進 README.md，給 Claude 的規則寫進本檔，版面決定寫進 DESIGN.md，進度寫進 `交接_開發進度.md`。
- 每階段交付：改了什麼、測試結果、截圖、SU 的手機實測清單；結束後跑 retro，把 SU 的修改意見寫回本檔或 DESIGN.md。
