# CLAUDE.md

- **開始工作前先讀 `交接_開發進度.md`**（目前進度、SU 的工作方式與下一步）和 `ARCHITECTURE.md`（網站實際怎麼運作、程式位置）。結束前更新交接；改了運作方式就同步更新 ARCHITECTURE。
- 這是純粹的學習資料站（課輔社群的教材、研討時間表、數學筆記）。讀者是用手機的學生；工具主要是 SU 自己在用。
- **版面原則（SU 指定）**：不要過度使用卡片。資訊層級靠間距（組內 4–8px、組間 28–40px）、顏色（muted 說明文字、accent 標示「現在」）、字級與字重建立；只有在同一組內才用極淡分隔線。按鈕、連結以文字按鈕為主，點擊範圍靠 padding 撐到 40px 以上。
- 文件分工（SU，2026-12-22；README 於同日改成完整說明）：`README.md`＝專案說明（結構、分工、怎麼使用，給人看的完整說明）；`ARCHITECTURE.md`＝程式實際怎麼運作、每個欄位的完整規則與逐步操作；`DESIGN.md`＝設計決定與理由、SU 的原話，不重複寫 CSS 數值；`交接_開發進度.md`＝進度。**現況以 ARCHITECTURE.md 為準**；發現文件跟程式對不上，先告訴 SU，不要自行改方向。
- **介面要簡單易懂（SU，2026-11-30）**：做或改介面前先載入合適的 UI skill（至少 `frontend-design`）；畫面上只放使用者需要的話，用使用者的詞（「開學日」「備份課表」），不放給開發者看的說明（實作方式、標準答案、檔案格式、字型授權）。
- commit 時 `scripts/hooks/pre-commit` 會跑 pytest；測試沒過 SU 就 commit 不了，所以交付前一定要全過。
- 改動流程：改程式前先寫測試（tdd skill），`.venv\Scripts\python -m pytest tests` 全過才交付（Python 一律用專案的 `.venv`；`tools/` 只用標準函式庫）；介面改動用 Playwright 以 iPhone 尺寸、淺色與深色截圖自查。
- 雲端環境連不到 jsdelivr 與 Google Fonts 時：先 `node tests/cdn-mirror/build.mjs`，瀏覽器測試再加 `BAMBOOK_TEST_MIRROR=tests/cdn-mirror/mirror.cjs`（絕對路徑）。
- 產生的檔案（`site-manifest.json`、`a/`、`c/`、`index.html` 的搜尋描述）不要手改，由 commit hook 產生。
- 改 `site.css` 時直接改原本那一條規則，不在檔案後面再加一條覆蓋（3.3 已合併成每個選擇器只寫一次，依頁面分段）。純整理樣式的改動，用 `tests/screenshots.mjs` 改動前後各拍一次（真實資料與 `BAMBOOK_SHOTS_FIXTURE=1` 假網站），compare 要逐像素相同。
- **新增的文字與設定要能從 JSON 改，不寫死在程式裡**（SU，2026-12-22）：網站文字放 `site.json`、課程設定放 `course.json`、連結放 `links.json`、研討與附件放各學期的 `schedule.json`（附件的組名、名稱、檔名不寫死，每一屆都不一樣）；欄位與檔名規則只寫在 `tools/content_rules.py`，build-index 與 validate 共用。新欄位要同時加進 `content_rules.py` 的欄位表、`templates/` 範例與 ARCHITECTURE 6 的「想做什麼 → 改哪個檔案」表。
- 教科書與簡報照放；權利人通知時再取下。解答只要網頁上時間到之前沒有按鈕即可，不做真正的鎖定。
- commit／push：SU 平常用 GitHub Desktop；**SU 明確要求時 Claude 才 commit、push**（2026-11-30 起），每次要求只算那一次。commit 訊息不加 `Co-Authored-By: Claude` 或任何把 Claude 列為作者的行（SU，2026-12-15）。
- 不另開待辦 txt 或其他說明檔（SU，2026-11-30）：給 SU 的實測清單寫在交付的回覆裡；運作方式與操作步驟寫進 ARCHITECTURE.md，給 Claude 的規則寫進本檔，設計決定寫進 DESIGN.md，進度寫進 `交接_開發進度.md`。
- 每階段交付：改了什麼、測試結果、截圖、SU 的手機實測清單；結束後跑 retro，把 SU 的修改意見寫回本檔或 DESIGN.md。
