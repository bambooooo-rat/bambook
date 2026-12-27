# Bambook

課輔社群的學習資料站：課本、投影片、講義與小考、研討時間表、數學筆記文章，以及幾個打開就能用的互動工具。讀者主要是用手機的學生。

- 網址：<https://bambooooo-rat.github.io/bambook/>
- 純靜態網站，放在 GitHub Pages（repo `bambooooo-rat/bambook` 的 `main` 分支）。沒有後端、沒有資料庫，瀏覽器直接讀 repo 裡的檔案。
- **改網站內容只動資料夾和 JSON，不用改程式。** 寫錯時 commit 會被擋下，並用中文說明是哪個檔案第幾行、怎麼改。

---

## 1. 專案結構

標記：**〔內容〕** 平常會新增或修改的；**〔程式〕** 網站本身，改內容時不用動；**〔產生〕** 腳本自動產生，不要手改；**〔本機〕** 只在自己電腦上，不進 git。

```text
bambook/
├─ site.json                 〔內容〕網站介紹、版權、Email、使用聲明、各頁說明、首頁篇數等
├─ materials/                〔內容〕教材，一個資料夾＝一門課
│  └─ 微積分乙/
│     ├─ course.json         課程設定（選填）：顯示名稱、介紹、排序、封存
│     ├─ textbook/           課本 PDF（各學期共用）
│     ├─ slide/<分類>/       投影片 PDF，依子資料夾分組（各學期共用）
│     ├─ practice/           歷屆試題 PDF；answer/ 放詳解；links.json 放練習連結
│     └─ 1151/               一個學期一個資料夾（115 學年上學期）
│        ├─ schedule.json    這學期的研討時間表
│        └─ handout/         這學期的講義、小考等 PDF
├─ content/<分類>/           〔內容〕文章（Markdown），分類資料夾就是文章的分組
├─ content/_drafts/          〔本機〕草稿，不進 git、不上網站
├─ media/                    〔內容〕文章用的圖片、工具用的範例檔
├─ entries/tools/<id>/       〔內容＋程式〕獨立工具頁，每個至少 index.html＋meta.json
├─ scratch/                  〔內容〕臨時網頁，不列在網站上，知道網址才看得到
├─ templates/                〔內容〕複製用的範例：course.json、links.json、schedule.json、site.json、meta.json、文章
│
├─ index.html                〔程式〕網站唯一的 HTML（頁首、內容區、頁尾）
├─ assets/
│  ├─ js/site.js             〔程式〕畫面：路由、首頁、課程頁、文章、工具清單、深淺色
│  ├─ js/schedule.js         〔程式〕研討時間的計算（台灣時間、目前學期、近期研討）
│  ├─ css/site.css           〔程式〕主站樣式，依頁面分段
│  ├─ css/tokens.css         〔程式〕顏色、間距、字級（主站與工具頁共用）
│  └─ css/fonts.css、icons/、og/
├─ tools/
│  ├─ build-index.py         〔程式〕掃描內容，產生 site-manifest.json、a/、c/
│  ├─ validate-content.py    〔程式〕檢查內容，有錯就擋 commit
│  └─ content_rules.py       〔程式〕上面兩支共用的規則（欄位、檔名、學期名稱）
├─ scripts/hooks/pre-commit  〔程式〕commit 時自動建索引、檢查、跑測試
├─ tests/                    〔程式〕pytest、瀏覽器測試、截圖比對、測試用假網站
├─ .github/workflows/        〔程式〕push 後在 GitHub 上再檢查一次
├─ 發布.bat                   〔程式〕不開 GitHub Desktop 時，雙擊就能檢查並發布
│
├─ site-manifest.json        〔產生〕網站索引：所有課程檔案、文章、工具、網站文字
├─ a/<代號>/                 〔產生〕文章短網址（分享到 LINE 時有預覽）
├─ c/<課程>/                 〔產生〕課程短網址
│
├─ README.md                 這份：專案說明、結構、分工、怎麼使用
├─ ARCHITECTURE.md           程式實際怎麼運作、每個欄位的完整規則
├─ DESIGN.md                 版面為什麼長這樣、SU 每一輪的意見
├─ CLAUDE.md                 給 Claude 的工作規則
└─ 交接_開發進度.md           〔本機〕開發進度，不 commit
```

---

## 2. 分工

### 2.1 網站怎麼把內容變成畫面

```text
你放的檔案（materials/、content/、entries/、site.json）
        │  commit 時自動執行 tools/build-index.py
        ▼
site-manifest.json（索引）＋ a/、c/（短網址頁）
        │  學生打開網站
        ▼
index.html ＋ assets/js/site.js 讀索引，畫出首頁、課程頁、文章、工具清單
```

GitHub Pages 不能讓瀏覽器列出資料夾裡有什麼檔案，所以要先由腳本整理成一份索引。研討時間表（`schedule.json`）和文章內容是打開頁面時才讀的。

### 2.2 誰負責什麼

| 部分 | 負責的事 | 平常要動嗎 |
|---|---|---|
| `materials/`、`content/`、`site.json` | 網站上的所有內容與文字 | **要**，這是日常工作 |
| `templates/` | 新增 JSON 或文章時複製的範例 | 只複製，不用改 |
| `entries/tools/` | 每個工具自己的網頁與資料 | 新增或更新工具時 |
| `tools/build-index.py` | 把內容整理成索引、產生短網址頁、把網站介紹寫進搜尋描述 | 不用，commit 時自動跑 |
| `tools/validate-content.py` | 檢查 JSON 寫法、欄位、日期時間、檔名、連結；有 ERROR 就擋 commit | 不用，commit 時自動跑 |
| `scripts/hooks/pre-commit` | commit 時依序：建索引 → 檢查 → 測試 → 把產生的檔案放進同一個 commit | 新電腦設定一次 |
| `index.html`、`assets/` | 網站的版面與畫面 | 改設計時才動 |
| `tests/` | 確認改程式後網站還是正常 | 改程式時 |
| `.github/workflows/check.yml` | push 後在 GitHub 上再檢查一次（不會擋發布） | 不用 |
| `site-manifest.json`、`a/`、`c/` | 產生的檔案 | **不要手改** |

### 2.3 文件分工

| 文件 | 寫什麼 |
|---|---|
| `README.md` | 專案是什麼、結構、分工、怎麼使用（這份） |
| `ARCHITECTURE.md` | 程式實際怎麼運作：每個 JSON 欄位的完整規則、驗證項目、函式、樣式分段、測試細節、已知問題。**現況以它為準** |
| `DESIGN.md` | 設計決定與理由、SU 的原話 |
| `CLAUDE.md` | Claude 每次都要遵守的規則 |
| `交接_開發進度.md` | 目前做到哪裡（只在本機） |

---

## 3. 第一次使用（每台電腦一次）

1. 安裝 [GitHub Desktop](https://desktop.github.com/)，把 repo clone 下來。
2. 安裝 Python 3（3.9 以上），在 bambook 資料夾開 PowerShell 建立專案自己的 Python 環境：
   ```powershell
   py -m venv .venv
   ```
   ```powershell
   .venv\Scripts\python -m pip install pytest
   ```
3. 啟用 commit 時的自動檢查：
   ```powershell
   git config core.hooksPath scripts/hooks
   ```
4. （選擇性）要跑瀏覽器測試的話，裝 Node，然後在 `tests` 資料夾：
   ```powershell
   npm ci
   ```
   ```powershell
   npx playwright install chromium
   ```

---

## 4. 日常使用：想做什麼 → 改哪個檔案

| 想做什麼 | 改哪裡 |
|---|---|
| 新增一門課 | 新資料夾 `materials/<課名>/`，可放 `course.json` |
| 開新學期 | 新資料夾 `materials/<課名>/<學期>/`，放 `schedule.json` 與 `handout/` |
| 新增一次研討 | `materials/<課名>/<學期>/schedule.json` |
| 上傳講義、小考、模擬考 | PDF 放 `materials/<課名>/<學期>/handout/`，再寫進那次研討的 `files`（4.2） |
| 課本、投影片、考古題 | `materials/<課名>/textbook/`、`slide/<分類>/`、`practice/` |
| 練習與資源的連結 | `materials/<課名>/practice/links.json` |
| 課程的顯示名稱、介紹、排序 | `materials/<課名>/course.json` |
| 封存不再開的課 | `course.json` 加 `"archived": true` |
| 網站介紹、版權、Email、使用聲明、各頁說明 | `site.json` |
| 首頁文章篇數、近期研討天數、延伸文章篇數、頁尾項數 | `site.json` 的數字欄位 |
| 寫文章 | `content/<分類>/YYYY-MM-DD-代號.md` |
| 先寫草稿不公開 | `content/_drafts/` |
| 文章或工具只給知道網址的人 | `visibility: unlisted` |
| 新增工具 | `entries/tools/<id>/` 的 `index.html` 與 `meta.json` |
| 臨時網頁 | `scratch/` |

每種 JSON 在 `templates/` 都有範例，複製過去再改。每個欄位的完整規則在 `ARCHITECTURE.md` 第 3 節，逐步操作在第 6 節。

### 4.1 開新學期與新增研討

1. 學期資料夾名稱是 4 位數：前 3 碼學年，最後 1 碼 `1`＝上學期、`2`＝下學期。例如 `materials/微積分乙/1152/`。
2. 複製 `templates/schedule.json` 成 `1152/schedule.json`。每個主題一筆，主題裡的 `sessions` 是每一次研討：
   ```json
   [
     {
       "topic": "積分技巧",
       "description": "分部積分、三角代換",
       "sessions": [
         {
           "date": "2027-03-03", "time": "18:30–20:30", "location": "科工學院 三樓 研討六", "label": "進度",
           "files": [
             { "group": "Handout", "name": "填空", "file": "handout/handout1_填空.pdf" },
             { "group": "Handout", "name": "解答", "file": "handout/handout1_解答.pdf" }
           ]
         },
         {
           "date": "2027-03-10", "time": "18:30–20:30", "location": "科工學院 三樓 研討六", "label": "測驗",
           "files": [
             { "group": "Quiz", "name": "題目", "file": "handout/quiz1_題目.pdf", "open": "start" },
             { "group": "Quiz", "name": "解答", "file": "handout/quiz1_解答.pdf", "open": "end" }
           ]
         }
       ]
     }
   ]
   ```
   - `date` 只寫日期 `YYYY-MM-DD`，時刻寫在 `time`：`HH:MM–HH:MM`（24 小時制）。兩個都要寫，一律是台灣時間。
   - `label` 是類型字樣（「進度」「測驗」「模擬考」…），自己取；沒寫顯示「研討」。
   - `files` 是這次研討的附件，見 4.2。
3. 課本、投影片、練習資源各學期共用，不用搬。舊學期的資料夾不用動。
4. 網站會自動把「目前學期」（最早一場還沒結束的研討所在的學期）展開，其他學期各收成一列；這學期全部結束後也會自動收成一列。首頁顯示最近的研討。

### 4.2 上傳附件（講義、小考、模擬考…）

PDF 放進 `materials/<課名>/<學期>/handout/`，檔名不限，再到 `schedule.json` 那次研討的 `files` 各加一項：

| 欄位 | 寫什麼 |
|---|---|
| `group` | 組名，畫面左邊的小標（英文會顯示成大寫），自己取：`Handout`、`Quiz`、`Mock Exam`… 同名的排成一組 |
| `name` | 連結上的字，自己取：「講義」「填空」「題目」「解答」… 含「解答」的用打勾圖示 |
| `file` | PDF 路徑，從學期資料夾算起；檔名、子資料夾不限 |
| `open` | 選填：`"start"`＝研討開始才開放，`"end"`＝研討結束才開放；不寫就一直開放 |

- 小考記得寫 `open`（題目 `"start"`、解答 `"end"`），不寫的話上傳後就看得到。
- 還沒放上的檔案可以先寫，網頁會顯示「尚未放上」。
- 只能用同一學期資料夾裡的檔案，所以每學期都可以從 `handout1` 開始。
- 時間到之前只是網頁上沒有按鈕，檔案本身從 push 起就是公開的。

### 4.3 新增或封存課程

- **新增**：建立 `materials/<課名>/`，需要的話複製 `templates/course.json` 進去改 `intro`、`order`。資料夾名稱會用在網址上，之後不要改名；只想改顯示的名字就寫 `course.json` 的 `title`。網站介紹裡的 `{courses}` 會自動變成目前開的課，不用改文字。
- **封存**：`course.json` 加 `"archived": true`。課程從首頁、選單、頁尾消失，移到教材頁最下面「以前的課程」，原本的網址照常可用。刪掉這行就恢復。

### 4.4 寫文章

1. 複製 `templates/article.template.md` 到 `content/<分類>/YYYY-MM-DD-英文代號.md`。
2. 改最上面的 `title`、`date`、`tags`、`summary`。`tags` 寫上課程名稱（例如 `微積分乙`），文章就會出現在那門課的「延伸文章」。正文不要再寫 `#` 標題，小節從 `##` 開始。
3. 圖片放 `media/`，文章裡寫 `![說明](../../media/檔名.png)`。數學式用 `$…$`、`$$…$$`。
4. commit 後分享網址是 `https://bambooooo-rat.github.io/bambook/a/<代號>/`。
5. 只給知道網址的人看：加 `visibility: unlisted`。還在寫的草稿放 `content/_drafts/`，不會上網站。

### 4.5 改網站文字

全部在根目錄的 `site.json`：

| 欄位 | 出現在哪裡 |
|---|---|
| `intro` | 首頁沒有研討時的介紹、頁尾介紹、搜尋引擎描述 |
| `copyright`、`email` | 頁尾 |
| `disclaimer` | 頁尾「使用聲明」，一個字串一段 |
| `materials_intro`、`articles_intro`、`tools_intro` | 教材、文章、其他工具頁標題下的說明 |
| `archived_heading` | 教材頁最下面封存課程那一區的標題 |
| `home_articles`、`recent_days_before`、`recent_days_after`、`course_articles`、`footer_items` | 首頁文章篇數、近期研討的天數範圍、課程頁延伸文章篇數、頁尾每欄項數 |

文字裡可以寫 `{courses}`（自動換成目前開的課，例如「工程數學與微積分乙」）和 `{email}`（變成信箱連結）。

### 4.6 新增工具

1. 建立 `entries/tools/<英文-id>/`，放完整的 `index.html`。
2. 複製 `templates/meta.json` 成同資料夾的 `meta.json`，改 `title`、`summary`、`date`、`tags`。
3. 工具會出現在「其他工具」與頁尾。網址是 `https://bambooooo-rat.github.io/bambook/entries/tools/<id>/`。

---

## 5. 預覽

在 bambook 資料夾開 PowerShell 啟動本機網站：

```powershell
.venv\Scripts\python -m http.server 8001 --bind 127.0.0.1
```

瀏覽器開 <http://127.0.0.1:8001/>。加了新檔案、新文章、改了 JSON，另開一個視窗先建索引，再重新整理：

```powershell
.venv\Scripts\python tools\build-index.py
```

- 想看某個時間點的網站，在 `#` 前面加 `?now=`，例如 `http://127.0.0.1:8001/?now=2027-03-03T19:00#materials=微積分乙`。
- 想預覽草稿：`build-index.py` 後面加 `--drafts`。commit 時會自動重建回沒有草稿的版本。
- 預覽時 `site-manifest.json`、`a/`、`c/` 會跟著變，這是正常的，commit 時一起送出。

---

## 6. 發布

1. 打開 GitHub Desktop，確認左邊列出的檔案都是這次要送出的。
2. 寫 Summary，按 **Commit to main**。commit 時會自動建索引、檢查內容、跑測試（約 20 秒）：
   - 成功：產生的檔案自動加進同一個 commit。
   - 失敗：視窗裡找 `ERROR` 那一行，照它說的改好再 commit。例如：
     ```text
     ERROR  materials/微積分乙/1152/schedule.json（第 12 行）：沒有「lable」這個欄位。是不是要寫「label」？
     ```
3. 按 **Push origin**，約 1 分鐘後網站更新。

不開 GitHub Desktop 時，雙擊 `發布.bat`：它會檢查內容、列出這次要送出的所有檔案，輸入 `Y` 才 commit 並 push。

也可以先自己檢查一次：

```powershell
.venv\Scripts\python tools\validate-content.py
```

`WARN` 不會擋 commit，只是提醒（例如 schedule 寫了講義但 PDF 還沒放上）。

---

## 7. 測試

```powershell
.venv\Scripts\python -m pytest tests
```

commit 時會自動跑，沒過就不能 commit。改程式時另外跑瀏覽器測試（需要第 3 節的 Playwright）：

```powershell
node tests/test_site_routes.mjs
```
```powershell
node tests/smoke_real_site.mjs
```

前者用 `tests/fixtures/site/` 的假網站檢查各種畫面與時間點，後者用真實資料確認每一頁、每個 PDF 都打得開。只整理樣式、畫面不該改變時，用 `tests/screenshots.mjs` 改動前後各拍一次再比較。細節在 `ARCHITECTURE.md` 第 7 節。

---

## 8. 注意事項

- 所有放進 repo 的檔案都是公開的，包括 `scratch/`。不要放不想公開的個人資料。
- 單一檔案不能超過 100MB（GitHub 的限制），檢查會擋下。
- 課程資料夾、文章代號、PDF 改名或搬家後，舊的分享連結會失效。
- 不要手改 `site-manifest.json`、`a/`、`c/`。
- 教科書與簡報照放；權利人通知時再取下。
