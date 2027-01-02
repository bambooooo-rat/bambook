# ARCHITECTURE.md：bambook 目前怎麼運作

這份文件寫的是 bambook **實際的運作方式**與**操作手冊**（2026-12-22 讀程式碼寫成，第 3.0 階段後更新）。**現況以這份為準**：其他文件跟程式對不上時，以程式為準更新這份，不一致之處列在最後的「已知問題」。

- 給誰看：SU 自己（半年後回來、忘了細節也能照著做），以及接手的 Claude。
- 文件分工：
  - `ARCHITECTURE.md`（這份）：實際運作、操作手冊、各工具怎麼維護。
  - `README.md`：專案說明——結構、分工、第一次設定、日常怎麼使用（想做什麼→改哪個檔案）、預覽、發布、測試。欄位的完整規則與程式細節在這份。
  - `DESIGN.md`：設計決定與理由、SU 的原話；不寫 CSS 數值（數值看 `site.css`）。
  - `交接_開發進度.md`：開發進度（不會 commit）。
  - `CLAUDE.md`：給 Claude 的規則。
- 引用寫成「檔案:行號」，行號是寫這份時的版本，之後改過程式可能會偏移幾行，用函式名稱搜尋最準。

---

## 1. 總覽

bambook 是 SU 的**純靜態學習資料站**：課輔社群（師大微積分乙、工程數學）的課本、投影片、講義與小考 PDF、研討時間表、數學筆記文章，以及幾個獨立的互動工具。讀者主要是**用手機的學生**；工具頁（成績追蹤、學期曆等）主要是 SU 自己在用。

- 網址：<https://bambooooo-rat.github.io/bambook/>（GitHub Pages，repo `bambooooo-rat/bambook`，`main` 分支根目錄；有 `.nojekyll`，GitHub 不會用 Jekyll 處理）。
- 沒有後端、沒有建置工具鏈（沒有 npm、沒有打包）。瀏覽器直接讀 repo 裡的檔案。
- 因為 GitHub Pages 不能讓瀏覽器列出資料夾內容，所以 commit 時用 Python 腳本掃描資料夾，產生一份索引 `site-manifest.json`；網頁讀索引再畫出畫面。
- 單頁應用（SPA）：所有主站頁面都是同一個 `index.html`，用網址 `#` 後面的部分決定畫哪一頁。
- 外部套件都從 CDN 載入、固定版本：markdown-it 與外掛、DOMPurify、KaTeX 0.17.0（jsdelivr），字型 Noto Sans／Noto Sans TC／Noto Sans Mono（Google Fonts）。

### 資料流

```mermaid
flowchart LR
  subgraph 內容檔["內容檔（SU 手動放）"]
    M["materials/&lt;課程&gt;/<br>course.json、textbook/ slide/ practice/<br>&lt;學期&gt;/schedule.json、handout/*.pdf"]
    SJ["site.json<br>（網站文字與數字）"]
    C["content/&lt;分類&gt;/*.md<br>（文章）"]
    E["entries/tools/&lt;id&gt;/<br>index.html + meta.json"]
  end

  subgraph 建置["建置腳本（commit 時 pre-commit hook 自動跑）"]
    B["tools/build-index.py"]
    V["tools/validate-content.py"]
    T["pytest tests/"]
  end

  subgraph 產生檔["產生的檔案（不要手改）"]
    J["site-manifest.json"]
    A["a/&lt;slug&gt;/index.html<br>c/&lt;課程&gt;/index.html<br>（短網址＋連結預覽）"]
  end

  subgraph 前端["瀏覽器"]
    I["index.html"]
    S["assets/js/site.js<br>route() → render*()"]
    P["畫面：首頁／課程頁／文章／工具清單"]
  end

  M --> B
  SJ --> B
  C --> B
  E --> B
  B --> J
  B --> A
  B -- "搜尋描述" --> I
  M --> V
  C --> V
  E --> V
  V -.ERROR 擋 commit.-> T
  I --> S
  J -- fetch --> S
  M -- "fetch schedule.json" --> S
  C -- "fetch 文章 .md" --> S
  S --> P
  A -- "轉址到 #article= / #materials=" --> I
```

重點：`site-manifest.json` 存**檔案清單與路徑**，加上 `site.json` 的網站文字與數字（`{courses}` 已換成課程名稱）。研討時間表 `schedule.json` 與文章 `.md` 的內容是瀏覽器在需要時才另外 fetch 的（所以改 `schedule.json` 的內容，即使不重建索引，網頁也會看到；但新增 PDF 一定要重建索引）。

---

## 2. 目錄樹

標記：**〔手寫〕** 手寫的程式或設定；**〔內容〕** SU 日常新增的內容；**〔產生〕** 腳本產生，不要手改；**〔本機〕** 不進 git。

```text
bambook/
├─ index.html                 〔手寫〕主站唯一的 HTML：頁首、<main id="app">、頁尾的空位（文字由 site.json 填）；搜尋描述由 build-index 寫入
├─ site.json                  〔內容〕網站介紹、版權、Email、使用聲明、各頁說明、首頁篇數等（6.7）
├─ site-manifest.json         〔產生〕build-index.py 產生的索引：網站文字、課程檔案、文章、工具
├─ a/<slug>/index.html        〔產生〕文章短網址頁（帶 og: 預覽、轉址），旁邊有 .generated 標記檔
├─ c/<課程>/index.html        〔產生〕課程短網址頁，同上
├─ assets/
│  ├─ js/site.js              〔手寫〕主站前端：路由、畫面、Markdown、主題
│  ├─ js/schedule.js          〔手寫〕研討時間的計算（台灣時間、純函式），site.js 匯入
│  ├─ css/site.css            〔手寫〕主站樣式（約 930 行，依頁面分段；同一個元素的樣式只寫在一處，3.3）
│  ├─ css/tokens.css          〔手寫〕顏色、間距、字級等共用變數（主站與工具頁共用）
│  ├─ css/fonts.css           〔手寫〕載入 Google Fonts
│  ├─ icons/bambook.svg       〔手寫〕網站圖示（favicon）
│  └─ og/bambook.png          〔手寫〕貼到 LINE／IG 時的預覽圖（1200×630）
├─ materials/<課程>/          〔內容〕一個資料夾＝一門課（目前：微積分乙、工程數學）
│  ├─ course.json             選填：顯示名稱、介紹、排序、封存（3.1）
│  ├─ textbook/*.pdf          課本，檔名「書名 - 作者 - 版本.pdf」（各學期共用）
│  ├─ slide/<分類>/*.pdf      投影片，依子資料夾分組（各學期共用）
│  ├─ practice/*.pdf          歷屆試題；practice/answer/*.pdf 詳解（檔名含「期中」「期末」自動分組）
│  ├─ practice/links.json     練習與資源的連結 [{title, url}]
│  ├─ <學期>/                 例如 1151（115 學年上學期）、1142（114 學年下學期）
│  │  ├─ schedule.json        這學期的研討時間表
│  │  └─ handout/             這學期的講義、小考等 PDF（檔名與子資料夾不限，由 schedule.json 的 files 指定）
│  └─ *.pdf（根目錄）         目前放課綱 PDF，網站不會讀到（不在索引裡）
├─ content/<分類>/*.md        〔內容〕文章（目前：微積分、預備知識）
├─ content/_drafts/           〔本機〕草稿，不進 git、不進索引（6.5）
├─ media/                     〔內容〕文章共用圖片；media/spectrum-samples/ 是參數等化器的範例錄音
├─ entries/
│  ├─ README.md               entries 的簡短說明
│  └─ tools/<id>/             〔內容／手寫〕獨立工具頁，每個至少 index.html + meta.json
│     ├─ cs2commands/         CS2 主控台指令查詢
│     ├─ geomaster/           GeoGuessr 特徵地圖（build_data.py 產生 static/data/）
│     ├─ grades/              成績追蹤（courses.json、program.json、grades.js、app.js）
│     ├─ integral-applications/ 積分應用立體教具（KaTeX＋latex-input.js）
│     ├─ semester-calendar/   學期曆 PDF 產生器（layout.js、app.js、fonts/）
│     ├─ spectrumAnalysis/    參數等化器（eq.js、app.js、samples.json）
│     └─ truefalse-board/     是非題研討板（Firebase）
├─ scratch/                   〔內容〕SU 的臨時網頁（自帶圖片的單一 HTML），不進索引、驗證略過
├─ templates/                 〔手寫〕複製用的範例：course.json、links.json、schedule.json、site.json、meta.json（工具）、article.template.md、Markdown 語法展示
├─ tools/
│  ├─ content_rules.py        〔手寫〕兩支腳本共用的規則：欄位、檔名、學期資料夾、日期時間格式、visibility、JSON 錯誤翻譯
│  ├─ build-index.py          〔手寫〕產生 site-manifest.json、a/、c/，並把網站介紹寫進 index.html 的搜尋描述
│  └─ validate-content.py     〔手寫〕驗證內容，中文訊息寫出檔案、行號、原因、怎麼改（4.2）
├─ scripts/
│  ├─ hooks/pre-commit        〔手寫〕commit 時跑：建索引 → 驗證 → pytest → 把產生檔加進 commit
│  └─ audit_static_site.py    〔手寫〕舊的一次性整理腳本（管理 .gitignore 區塊、輸出 reports/），日常流程沒用到
├─ tests/                     〔手寫〕pytest 測試、Node 輔助腳本、Playwright 瀏覽器測試與截圖比對（見 7）
│  ├─ package.json            Playwright 固定版本（package-lock.json 一起 commit；node_modules/ 不進 git）
│  ├─ lib/serve.mjs           瀏覽器測試用的本機伺服器
│  └─ fixtures/site/          瀏覽器測試用的假網站（兩個學期的課、封存的課、不列出的文章與工具、site.json）
├─ .github/workflows/check.yml 〔手寫〕push 後在 GitHub 上跑的檢查（7.4）
├─ 發布.bat                   〔手寫〕不開 GitHub Desktop 時用：建索引、驗證、列出要送出的檔案，輸入 Y 才 commit、push
├─ .claude/launch.json        〔手寫〕Claude 內建瀏覽器預覽用（.venv 的 http.server 8001）
├─ .gitattributes             hook 一律 LF、.bat 一律 CRLF
├─ .gitignore                 含 交接*.md、待辦*.txt、content/_drafts/、node_modules/、.venv/、tests/cdn-mirror/vendor/
├─ .venv/                     〔本機〕專案的 Python（3.14、pytest）
├─ README.md                  專案說明：結構、分工、怎麼使用
├─ CLAUDE.md DESIGN.md ARCHITECTURE.md
└─ 交接_開發進度.md           〔本機〕不 commit（.gitignore 有 交接*.md）
```

---

## 3. 資料模型

### 3.1 課程

**一個 `materials/` 底下的資料夾就是一門課**。資料夾名稱是課程的「代號」：網址（`#materials=微積分乙`、`c/微積分乙/`）用它，之後不要改名。`build_materials()`（`tools/build-index.py`）掃描每個課程資料夾，在索引裡產生：

```json
"微積分乙": {
  "title": "微積分乙", "intro": "微積分乙的課本、講義、投影片與練習資源。", "order": null, "archived": false,
  "syllabus": null,
  "semesters": [{
    "id": "1151", "label": "115-1", "schedule": "materials/微積分乙/1151/schedule.json",
    "files": ["handout/handout0_填空.pdf", "handout/handout0_解答.pdf", "…"], "resources": 10
  }],
  "textbooks": [{ "title": "Single Variable Calculus …", "author": "Stewart", "version": "9e", "path": "materials/微積分乙/textbook/….pdf" }],
  "slides": [{ "category": "師大工教112學年上課簡報", "files": [{ "name": "Chapter 1 Functions", "path": "…" }] }],
  "practice": { "links": [{ "title": "…", "url": "…" }], "exams": [], "midterm_answers": [], "final_answers": [], "other_answers": [] }
}
```

**`course.json`**（選填，範例 `templates/course.json`）：

| 欄位 | 作用 |
|---|---|
| `title` | 畫面上顯示的名稱（預設是資料夾名稱）。網址仍用資料夾名稱。 |
| `intro` | 教材頁那門課下面的一句說明、課程短網址的連結預覽描述。 |
| `order` | 數字，小的排前面；沒寫的排在後面、依名稱排序。首頁、選單、頁尾、教材頁都照這個順序。 |
| `archived` | `true`＝封存：不出現在首頁、選單、頁尾與 `{courses}`；教材頁最下面「以前的課程」才有；網址照常可用。 |

**學期資料夾**：名稱是 4 位數字，前 3 碼學年、最後 1 碼 1（上）或 2（下），例如 `1151`＝115-1。其他名稱的資料夾 validate 會報 ERROR（`textbook`、`slide`、`practice` 除外）。

| 欄位 | 從哪裡來 | 規則 |
|---|---|---|
| `semesters` | `<學期>/` | 依學期代號小到大。每學期的 `schedule`、`files` 只看**自己資料夾**，所以 115-1 和 115-2 都可以有 `handout1`。 |
| `semesters[].files` | `<學期>/` 裡所有 PDF（含子資料夾） | 路徑從學期資料夾算起。網頁用它判斷 schedule.json 寫的檔案放上了沒。 |
| `semesters[].resources` | `<學期>/schedule.json` | 教材頁「N 份研討資料」的數字：每次研討的每一組（`group`）算一份，檔案都還沒放上的不算（`count_resources()`）。 |
| `textbooks` | `textbook/*.pdf` | 檔名以「 - 」切成 書名／作者／版本。 |
| `slides` | `slide/<分類>/*.pdf` | 子資料夾名稱是分類；直接放在 `slide/` 下的 PDF 不會被讀到。 |
| `practice.exams` | `practice/*.pdf` | 試題。 |
| `practice.*_answers` | `practice/answer/*.pdf` | 檔名含「期中」→ 期中詳解、含「期末」→ 期末詳解、其他 → 其他詳解。 |
| `practice.links` | `practice/links.json` | `[{ "title": "…", "url": "…" }]`；`url` 可以是 `https://…` 或站內路徑（例如 `entries/tools/spectrumAnalysis/`，validate 會檢查站內路徑存在、大小寫一致）。舊的 `links.txt` 已不支援，留著會報 ERROR。 |
| `syllabus` | `syllabus.json`（檔名大小寫不拘） | 選填，陣列 `{date, title, items[]}`，顯示成「課程進度」。目前沒有課程使用。 |

所有 PDF 都依檔名排序（不分大小寫）。課程根目錄的 PDF（例如 `工教系工數課綱.pdf`）不會出現在網站上。

### 3.2 研討（schedule.json）

`materials/<課程>/<學期>/schedule.json` 是陣列，**每筆是一個主題**，主題裡的 `sessions` 是每一次研討。範例（`materials/微積分乙/1151/schedule.json` 節錄）：

```json
[
  {
    "topic": "黎曼和與積分",
    "description": "黎曼和、定積分的定義、定積分的性質、微積分基本定理、羅必達法則",
    "sessions": [
      {
        "date": "2026-11-04", "time": "18:30–20:30", "location": "科工學院 三樓 研討六", "label": "進度",
        "files": [
          { "group": "Handout", "name": "填空", "file": "handout/handout4_填空.pdf" },
          { "group": "Handout", "name": "解答", "file": "handout/handout4_解答.pdf" }
        ]
      },
      {
        "date": "2026-11-11", "time": "18:30–20:30", "location": "科工學院 三樓 研討六", "label": "測驗",
        "files": [
          { "group": "Quiz", "name": "題目", "file": "handout/quiz4_題目.pdf", "open": "start" },
          { "group": "Quiz", "name": "解答", "file": "handout/quiz4_解答.pdf", "open": "end" }
        ]
      }
    ]
  }
]
```

| 層級 | 欄位 | 必填 | 用途 |
|---|---|---|---|
| 主題 | `topic` | 是 | 主題名稱（時間軸左側、首頁焦點的大字）。 |
| 主題 | `description` | 否 | 只在時間軸「目前」那一次下面顯示。 |
| 主題 | `sessions` | 否 | 每次研討。沒有 `sessions` 時，主題本身被當成一次研討（舊格式，`topicSessions()`）。 |
| 研討 | `date` | 是 | `YYYY-MM-DD`，只寫日期。 |
| 研討 | `time` | 是 | `HH:MM` + `-`／`–`／`—`／`~` + `HH:MM`，24 小時制，結束要比開始晚。開始與結束時間都從這裡算。 |
| 研討 | `location` | 否 | 地點。 |
| 研討 | `label` | 否 | 類型字樣（「進度」「測驗」「模擬考」…），照寫顯示；沒寫顯示「研討」。 |
| 研討 | `files` | 否 | 這次研討的附件，見 3.3。 |

`date` 或 `time` 缺漏、格式不對：驗證報 ERROR、網頁略過這次研討。欄位名稱打錯（例如 `"lable"`、`"Date"`）validate 會報 ERROR，並提示最接近的正確名稱。2026-12-27 拿掉的 `handout`、`quiz` 欄位也會報 ERROR，並提示改寫 `files`。

**`normaliseSessions()`（`schedule.js`）把 schedule 攤平成「一次研討一筆」**；`courseSessions()` 把一門課每個學期的研討合在一起，每筆多帶 `courseTitle`、`semester`、`semesterLabel`。每筆欄位：

```js
{
  course, topicIndex, topic, description, time, location, kind,
  start, end,           // Date 物件
  started, ended,       // start <= 現在；end < 現在
  files: [{ group, name, answer, path, missing, opensAt }],  // answer：name 含「解答」；missing：索引裡沒有這個檔案
  now                   // 計算用的「現在」
}
```

結果依 `start` 排序。

#### 日期怎麼讀

- **研討時間一律是台灣時間（+08:00）**，跟看網頁的電腦設在哪個時區無關（3.1 起）。計算都在 `assets/js/schedule.js`。
- `sessionTimes(date, time)`：`date` 加上 `time` 的前半是開始、後半是結束。缺漏、格式不對、日期或時刻不存在、結束不比開始晚，都回傳 `null`，這次研討被丟掉（validate 會先擋下）。
- 「現在」來自 site.js 的 `now()`（`site.js:630`）：網址有 `?now=…` 就交給 `parseNow()`（`schedule.js:51`）解讀，否則用真實時間。`?now=` 沒寫時區時當台灣時間（`2026-12-09T19:00`、`2026-12-09 19:00`、`2026-12-09`），寫了 `Z` 或 `+08:00` 就照寫的。

#### topicIndex

`topicIndex` 就是主題在 `schedule.json` 陣列裡的位置（從 0 開始，`site.js:690`）。用途：

- `groupRuns()`（`site.js:617`）：時間軸上**連續、topicIndex 相同**的研討併成一段，主題名稱只寫一次。
- 「目前」主題 = 第一個還沒結束那次研討的 topicIndex；時間軸上那一段的主題名稱用 accent 色（`site.js:597`、`site.js:602`）。

注意：如果兩個主題的研討日期交錯，同一個主題會被拆成兩段，左側主題名稱會出現兩次。

#### 類型字樣（kind）

照 `label` 寫的顯示，沒寫是「研討」。程式不從附件推測類型。

### 3.3 研討的附件（files）

每次研討用 `files` 直接列出 PDF；每一屆的檔案不同，所以組名、名稱、檔名都不寫死在程式裡（SU，2026-12-27）。每一項：

| 欄位 | 寫什麼 |
|---|---|
| `group` | 組名，畫面左邊的小標（英文會顯示成大寫），自己取：`Handout`、`Quiz`、`Mock Exam`… 同名的排成一組 |
| `name` | 連結上的字，自己取：「講義」「填空」「題目」「解答」… 含「解答」的用打勾圖示 |
| `file` | PDF 路徑，從學期資料夾算起；檔名、子資料夾不限 |
| `open` | 選填：`"start"`＝研討開始才開放，`"end"`＝研討結束才開放；不寫就一直開放 |

- 只能用**同一學期**資料夾裡的 PDF；`..`、`/` 開頭、完整網址都會報 ERROR。
- 開放時間只看 `open`，跟檔名無關。小考要自己寫 `"start"`／`"end"`；檔名是 `quiz` 開頭卻沒寫 `open` 時，validate 會 WARN，免得答案提早露出。
- 欄位表在 `content_rules.FILE_FIELDS`、`OPEN_TIMES`。

`schedule.js` 的 `sessionFiles()` 接上路徑與開放時間，`site.js` 的 `sessionFileLinks()` 依 `group` 第一次出現的順序分組，每組：

1. 有 `opensAt` 而且還沒到：畫成不能點的灰字 `<span class="file-pending">`，例如「解答 20:30後」（滑過顯示「20:30 開放」）。
2. 已開放：畫成 PDF 連結（`ICONS.pdfBlank`，或 `answer` 時 `ICONS.pdfAnswer`）。
3. 還沒放上的檔案不畫；整組都還沒放上時顯示「尚未放上」（課程頁上已結束的研討用 CSS 把它藏起來）。
4. 沒有 `files` 就整塊不畫。

注意這是**畫面上的時間限制**，不是真的鎖：PDF 從 commit 那一刻起就是公開檔案，路徑也寫在 `site-manifest.json` 裡（CLAUDE.md 接受這個做法）。

### 3.4 文章

`content/<分類>/<YYYY-MM-DD>-<代號>.md`。分類資料夾名稱就是文章索引的分組名稱（目前 `微積分`、`預備知識`）。範例（`content/微積分/2026-09-26-epsilon-delta-definition.md`）：

```markdown
---
title: ε-δ極限定義
date: 2026-09-26
tags: 極限, 微積分乙
summary: 「x 趨近於 2」到底有多接近？……
---

正文從這裡開始……

![排隊逼近目標的示意圖](../../media/epsilon-delta-queue.png)
```

front matter 是簡化版：一行一個 `key: value`，不支援 YAML 的清單或多行。只有 Python（`content_rules.parse_front_matter`）解析它；網頁上的標題、日期、tags 來自索引，site.js 只把 front matter 去掉（`stripFrontMatter`）。

| 欄位 | 實際作用 |
|---|---|
| `title` | 文章標題。沒有時用正文第一個 `# 標題`，再沒有用檔名（`build-index.py:260`）。模板已經有 `title`，正文不要再寫 `#` 標題。 |
| `date` | 排序與顯示日期（`YYYY-MM-DD`）。 |
| `tags` | 用 `,`、`，`、`、` 分隔。tag 跟課程的資料夾名稱或 `title` 相同時，文章出現在該課程頁的「延伸文章」（篇數是 `site.json` 的 `course_articles`）。 |
| `summary` | 文章列表的說明、連結預覽的描述、文章頁標題下的摘要。沒有時，連結預覽改用正文第一段（`plain_summary()`，`build-index.py:237`）。 |
| `slug` | 自訂短網址代號。預設是檔名去掉開頭日期（`article_slug()`，`build-index.py:232`）。撞名時自動加上分類資料夾名稱（`build-index.py:292`），驗證會提醒。 |
| `visibility` | `public`（預設）或 `unlisted`：不出現在文章列表、首頁、課程頁、頁尾，但短網址與直接連結照常可用。寫 `private` 會報 ERROR（公開 repo 做不到私密；要不公開就放 `content/_drafts/`）。 |
| `status` | 程式不讀。其他欄位名稱 validate 會報 ERROR 並提示最接近的名稱。 |

索引裡每篇文章：`{path, slug, title, date, tags, summary, excerpt, visibility}`，依 `date` 新到舊。`content/` 根目錄的 `.md` 不算文章，validate 會提醒。`content/_drafts/` 不進索引（`build-index.py --drafts` 才收，只給本機預覽）。

圖片路徑：相對於文章檔案（例如 `../../media/x.png`），或以 `media/`、`content/`、`materials/`、`entries/`、`assets/` 開頭的站內路徑都可以（`site.js:1345`–`1502`）。

### 3.5 工具（entries）

`entries/<類型>/<id>/`，目前只有 `tools/`。每個至少要 `index.html` 和 `meta.json`。範例（`entries/tools/spectrumAnalysis/meta.json`）：

```json
{
  "title": "參數等化器",
  "type": "tool",
  "date": "2026-06-26",
  "status": "active",
  "visibility": "public",
  "summary": "聽聽看每個頻率是什麼聲音……",
  "tags": ["工程數學", "傅立葉", "音訊", "EQ"],
  "icon": "≈",
  "order": 40
}
```

`build_entries()`（`build-index.py:331`）實際用到的欄位：

| 欄位 | 作用 |
|---|---|
| `title` | 工具清單的標題；沒有時用 `index.html` 的 `<title>`。 |
| `summary`（或 `description`） | 工具清單的說明。 |
| `tags` | 工具清單的標籤。 |
| `visibility` | `"unlisted"`：不出現在工具清單與頁尾，網址照常可用。`"private"` 會報 ERROR。 |
| `order` | 數字。有 `order` 的依數字小到大排最前面；其他的依 `date` 新到舊。 |
| `date` | 排序用。 |
| `url` | 覆寫連結網址（預設是資料夾路徑）。 |
| `type`、`status`、`thumbnail`、`action`、`icon` | 寫進索引，但目前畫面沒有用到。 |

主站只讀 `meta.json`，不管工具頁內部怎麼寫。工具頁各自引用 `../../../assets/css/tokens.css`、`fonts.css` 共用顏色與字型。各工具自己的資料、更新方式與測試在 6.11。

---

## 4. 建置流程

### 4.1 `tools/build-index.py`

- **輸入**：`site.json`、`materials/`（含 course.json、links.json）、`content/`、`entries/` 的檔案清單與內容。不讀 `scratch/`、`media/`、`content/_drafts/`。規則（欄位、檔名、學期名稱、visibility）在 `tools/content_rules.py`，validate 用同一份。
- **輸出**：
  - `site-manifest.json`：`{schema: 2, site, materials, articles, entries}`，先寫 `.tmp` 再換名，不會寫到一半。`site` 是 `site.json` 的內容：`{courses}` 已換成「工程數學與微積分乙」（不含封存的課，依課程順序，三門以上寫成「A、B與C」），`{email}` 留給網頁換成連結，數字沒寫的用預設值（4／3／7／6／4）。
  - `index.html` 的 `<meta name="description">`：寫入網站介紹（純文字）。只改那一行，換行字元不動。
  - `a/<slug>/index.html`：每篇文章一頁（含 unlisted）；`c/<課程>/index.html`：每門課一頁（含封存的；預覽描述用 course.json 的 `intro`）。內容是 `og:` 預覽（標題、摘要、`assets/og/bambook.png`）＋轉址到 `../../#article=<slug>` 或 `../../#materials=<課程>`；網址 `#` 後面的小節代號會變成 `&sec=`。
  - 每個產生的資料夾放一個 `.generated` 標記檔；重建時只刪除**有標記**而且已經不需要的舊頁面，手動放的資料夾不會被刪。
  - 內容沒變的頁面不會重寫（避免 git 出現假變動）。
- 網站網址寫在 `content_rules.SITE_URL`，可用環境變數 `BAMBOOK_SITE_URL` 覆寫；換網域時要改。
- 手動執行：`.venv\Scripts\python tools\build-index.py`。加 `--drafts` 會把 `content/_drafts/` 也收進索引，只給本機預覽；這個狀態下不要 commit（hook 一律不帶這個參數，commit 時會重建成沒有草稿的版本）。

### 4.2 `tools/validate-content.py`

每則訊息一行：`ERROR  檔案（第 N 行）：原因。怎麼改`，最後印「檢查完成：N 個 ERROR、M 個 WARN」。有 ERROR 時結束碼 1，commit 被擋。例如：

```text
ERROR  materials/微積分乙/1151/schedule.json（第 12 行）：沒有「lable」這個欄位。是不是要寫「label」？
ERROR  site.json（第 8 行）：少了逗號。上一行的結尾要加「,」
```

| 檢查 | 等級 |
|---|---|
| JSON 語法錯（site.json、course.json、links.json、schedule.json、meta.json），訊息翻成中文並指出行號 | ERROR |
| 欄位名稱打錯（提示最接近的正確名稱）、型別不對（例如 `archived` 寫成 `"true"`、數字寫成文字） | ERROR |
| `date` 或 `time` 沒寫、`date` 不是 `YYYY-MM-DD`（還寫著時刻也算）、`time` 不是 `HH:MM–HH:MM` 或結束不比開始晚 | ERROR |
| 學期資料夾名稱不對（不是 `1151` 這種 4 位數） | ERROR |
| 附件（`files`）少了 `group`／`name`／`file`、`open` 不是 `start`／`end`、路徑寫法不對或不是 PDF；還在用 `handout`／`quiz` 欄位 | ERROR |
| 附件的 `file` 跟實際檔名只差大小寫；站內連結大小寫不一致 | ERROR |
| `links.json` 的站內連結指到不存在的路徑 | ERROR |
| 還有 `links.txt`、還有舊位置的 `materials/<課程>/schedule.json` 或 `handout/` | ERROR |
| `visibility: private` 或其他不認得的值 | ERROR |
| `entries/<類型>/<id>/` 沒有 `meta.json` 或 `index.html` | ERROR |
| 單檔 > 100MB | ERROR |
| schedule 寫了附件，但這學期資料夾裡還沒有那個 PDF | WARN |
| 學期資料夾裡有 PDF，但 schedule 沒有任何研討用到它 | WARN |
| 檔名是 `quiz` 開頭的附件沒寫 `open` | WARN |
| meta.json 缺 `title` 或 `summary`；`content/` 最上層有 `.md`；文章短網址撞名 | WARN |
| 單檔 > 90MB；全站 > 850MB（略過 `.git`、`node_modules`、`scratch` 等） | WARN |

### 4.3 `scripts/hooks/pre-commit`

前提：這台電腦設定過 `git config core.hooksPath scripts/hooks`（SU 的電腦已設定）。GitHub Desktop 按 Commit 時也會跑。

1. 找 Python 3.9 以上：`.venv/Scripts/python.exe` → `.venv/bin/python` → PATH 上的 `python`／`py`／`python3`（`pre-commit:10`）。找不到就擋 commit。
2. `build-index.py`，失敗就擋（`:27`）。
3. `validate-content.py`，有 ERROR 就擋（`:28`）。
4. 有 pytest 就跑 `pytest tests -q`，沒過就擋；沒有 pytest 只印提醒、不擋（`:31`–`35`）。
5. `git add site-manifest.json index.html`、`git add -A a c`，把產生的檔案（含搜尋描述）放進**同一個** commit。

整個 hook 在 SU 的電腦上約 20 秒（pytest 本身約 17 秒）。

### 4.4 `發布.bat`

雙擊 → build-index → validate → 沒有變動就結束 → **列出這次會送出的每一個檔案**（`git status --short -uall`，中文檔名直接顯示）→ 問「確定全部送出嗎？」，輸入 `Y` 才繼續，其他任何鍵取消（什麼都不 commit）→ 輸入 commit 訊息（空白用「更新內容」）→ `git add -A` → `git commit`（hook 會再跑一次建索引、驗證、pytest）→ `git push`。它用 `git add -A`：列出來的檔案會全部送出，不想送的要先移走再執行。

### 4.5 什麼時候要跑、忘了跑會怎樣

| 改了什麼 | 要重建索引嗎 | 忘了會怎樣 |
|---|---|---|
| 新增／改名／刪除 PDF（課本、投影片、講義、小考、試題） | **要** | 網頁看不到新檔案；刪掉的檔案連結變成 404 |
| 新增文章、改文章的 `title`／`tags`／`summary`／`slug`／`date` | **要** | 文章不出現、標題或 tag 是舊的、短網址頁不存在 |
| 只改文章正文 | 不用（瀏覽器直接讀 .md） | 連結預覽的摘要（沒寫 summary 時）會是舊的 |
| 改 `schedule.json` 的內容 | 不用（瀏覽器直接讀） | 只有教材頁「N 份研討資料」的數字會是舊的 |
| 新增學期資料夾或 `schedule.json` | **要** | 課程頁沒有這學期，首頁不會出現這學期的研討 |
| 新增課程資料夾、改 `course.json`、改 `links.json` | **要** | 課程不出現、名稱／介紹／排序／封存／連結是舊的，`c/<課程>/` 不存在 |
| 改 `site.json` | **要** | 頁尾、首頁介紹、各頁說明、搜尋描述是舊的 |
| 新增工具、改 meta.json | **要** | 工具清單沒有它／是舊的 |
| 改 `site.js`、`site.css`、`index.html` | 不用（但 commit 時 pytest 會檢查沒人用的樣式） | — |

用 GitHub Desktop commit 時 hook 會自動跑，所以**正常流程不需要手動跑任何腳本**。只有在「本機預覽想看到新檔案」時，才需要手動跑一次 build-index。用 `--no-verify` 跳過 hook 時，產生的檔案就不會更新。

---

## 5. 網頁結構與渲染

### 5.1 路由與網址

`route()`（`site.js:346`）讀 `#` 後面的部分（先 `decodeURIComponent`），用第一個 `=` 切開：

| 網址 | 畫面 | 函式 |
|---|---|---|
| `#`、`#home`、其他不認得的 | 首頁 | `renderHome()` `:386` |
| `#materials` | 教材總覽 | `renderMaterialsIndex()` `:514` |
| `#materials=微積分乙` | 課程頁 | `renderCourse()` `:533` |
| `#articles` | 文章總覽（分批載入） | `renderArticlesPage()` `:855` |
| `#articles=tag:極限` | 某個標籤的文章 | 同上 |
| `#article=<slug>` | 文章頁 | 同上 → `loadArticle()` `:810` |
| `#article=<slug>&sec=<小節>` | 文章頁並捲到小節 | 同上 → `scrollToSection()` `:1291` |
| `#article=微積分%2F2026-…md` | 舊網址，自動換成短網址 | `findArticle()` `:912` |
| `#tools` | 其他工具清單 | `renderTools()` `:1170` |

對外分享用的短網址（`build-index.py` 產生）：`/a/<slug>/`、`/a/<slug>/#<小節>`、`/c/<課程>/`。工具頁網址就是資料夾：`/entries/tools/<id>/`。

在任何網址的 `#` **前面**加 `?now=2026-12-09T19:00`，就能看網站在那個時間點的樣子（只影響研討相關畫面）。

### 5.2 `assets/js/site.js` 主要函式

啟動：`DOMContentLoaded` → `initialise()`（`:80`）→ `bindEvents()`（`:88`，hashchange、點擊、主題）→ `loadSiteManifest()`（`:285`，讀索引存進 `state`）→ `buildMaterialMenu()`（`:236`，頁首「教材」選單）→ `buildFooterSitemap()`（頁尾三欄網站地圖，每欄項數是 `site.json` 的 `footer_items`）→ `fillSiteFooter()`（頁尾介紹、版權、Email、使用聲明，來自索引的 `site`）→ `route()`。封存的課與 unlisted 的文章、工具不會出現在選單、頁尾、清單。

換頁：點站內連結時 `markForwardClick()`（`:315`）做記號 → `handleHashChange()`（`:323`）→ `navigate()`（`:333`）用 `document.startViewTransition` 包住 `route()`；上一頁／下一頁直接 `route()`，不做動畫。

**首頁**

```
renderHome()                 先畫骨架（焦點區先隱藏）、課程（不含封存）、最新文章（篇數 home_articles）
 └ fillHomeSchedules() :416  等 loadAllSchedules() 讀完再填：
    ├ focusSession()         焦點研討（schedule.js）
    │  └ heroHTML() :444 ── relativeWhen()（schedule.js）、kindLabel() :654、sessionFileLinks() :663
    ├ recentSessions()       其他近期研討（schedule.js，扣掉焦點那場）
    │  └ weekItem() :454 ── sessionFileLinks()
    └ 課程清單的「下次：日期・主題」／「114-2 研討已結束」（最後一個有研討的學期）
```

**課程頁**

```
renderCourse()               麵包屑、課程分頁、課本、投影片、練習與資源、延伸文章
 ├ renderCourseTimeline()    等 loadAllSchedules() 後畫「研討與講義」
 │  ├ currentSemester()      目前學期（schedule.js）：最早一場還沒結束的研討所在的學期；都結束了就是最後一個有研討的學期
 │  ├ timelineHTML()         目前學期的時間軸（研討全部結束時不畫）
 │  │  ├ timelineWindow()、groupRuns()（schedule.js）
 │  │  └ topicRunHTML() ── kindLabel()、sessionFileLinks()
 │  └ otherSemestersHTML()   其他學期，新到舊，每學期一列「115-1  2 次研討 9/9 – 9/16 ›」，點開是那學期全部研討與檔案（只有一層收合；只有一個學期時不畫）
 └ renderSyllabus()          有 syllabus.json 才畫
```

**研討資料（首頁與課程頁共用）**

計算（3.1 起）在 `assets/js/schedule.js`：純函式、不碰畫面、不讀網址，「現在」一律由參數傳入，所以能用 Node 直接測（`tests/test_schedule.py`）。site.js 用 `import { … } from "./schedule.js"` 取用，只負責畫面。

```
site.js  loadAllSchedules()   每門課（含封存）每個學期 fetch schedule.json（同一次瀏覽只讀一次，存在 state.schedulesPromise）
          └ courseSessions(name, title, semesters, now())   ← schedule.js，每學期呼叫 normaliseSessions
             ├ topicSessions()       新舊格式
             ├ sessionTimes()
             └ sessionFiles()
schedule.js 其他：parseNow、isLive、focusSession、recentSessions、timelineWindow、groupRuns、fileIsOpen、fileOpenLabel、
            relativeWhen、shortDate／weekday／clockTime、semesterLabel、currentSemester、semesterGroups、semesterSummary
```

**文章**：`renderArticlesPage()` → `loadArticle()` → `renderMarkdown()`（`:1303`，先把數學式藏起來再交給 markdown-it）→ `DOMPurify.sanitize` → `hydrateMarkdownBody()`（`:1330`，修正圖片路徑、KaTeX、圖片直橫分類、註腳）→ `buildArticleTocForPage()`（`:1092`，小節代號與右側目錄）→ `bindShareLinks()`（`:1254`，複製連結按鈕與每個 h2／h3 旁的「#」）。

**其他**：`renderTools()`／`toolCards()`／`normaliseEntryCard()`（`:1170`–`1208`）；主題 `storedTheme()`／`applyTheme()`／`bindThemeToggle()`（`:199`–`228`）；`<details>` 開合動畫 `toggleAnimatedDetails()`（`:160`，用於 `.resource-details`、`.tl-fold`、`.sidebar-month-group`）；`assetURL()`（`:1229`）把站內路徑轉成以網站根目錄為準的完整網址。

### 5.3 焦點研討與時間軸的折疊邏輯

以下的「現在」都是 `now()`（可以用 `?now=` 改）。每次研討的狀態：

- `started` = 開始時間 ≤ 現在
- `ended` = 結束時間 < 現在
- 進行中 = `started && !ended`

**首頁焦點**（`focusSession()`，`schedule.js:124`）：把所有課程的研討依開始時間排好，取**第一場進行中的**；沒有的話取**第一場還沒開始的**（不限幾天後）；都沒有就顯示「Bambook」＋網站介紹（`site.json` 的 `intro`）。跨所有課程、所有學期。

- 上方小字（`relativeWhen()`）：進行中 →「進行中・到 20:30」（前面有圓點）；否則「下一場研討・今天 18:30」「明天 18:30」「還有 N 天」（N 用日曆天計算）。

**首頁其他近期研討**（`recentSessions()`）：結束時間在 `recent_days_before`（3）天內（含未來）而且開始時間在 `recent_days_after`（7）天內的研討（兩個數字在 `site.json`），扣掉焦點那場。已結束的整列變淡。沒有就整區隱藏。

**課程頁時間軸**（畫面 `timelineHTML()`；露出範圍 `timelineWindow()`）。只畫**目前學期**，其他學期各收成一列（5.2）；研討全部結束時不畫時間軸，每個學期都是一列：

1. `next` = 第一場還沒結束的研討（可能是進行中的）。
2. 露出的範圍：`next` 與它的下一場（共 2 場）。
3. 露出範圍之前的 → 收在最上面「已結束｜N 次研討 9/9 – 11/25 ›」（`.tl-fold.is-before`）。
4. 露出範圍之後的 → 收在最下面「之後｜N 次研討 …」（`.tl-fold.is-after`）。
5. 「目前」的標示：`next` 那一場圓點與日期用 accent、圓點有光暈、`aria-current="step"`；它所屬主題的名稱用 accent；主題說明只寫在 `next` 那一場；進行中的另外標「進行中」。
6. 已結束的研討不顯示時段與地點；圓點實心淡灰。

例子（微積分乙，`?now=2026-11-26T12:00`）：11/25 已結束，`next` 是 12/2 → 露出 12/2、12/9；已結束收 8 次；之後沒有。`?now=2026-11-25T19:00`：11/25 進行中 → 露出 11/25、12/2；之後收 1 次（12/9）。

### 5.4 `assets/css/site.css` 的組織

讀取順序（`index.html` 的 `<head>`）：`fonts.css` → `tokens.css` → `site.css` → KaTeX CSS。

| 區段 | 行號 | 內容 |
|---|---|---|
| 主站變數 | `:4` | 版面格線（`--page-max` 1240px、4／8／12 欄）、區塊間距 |
| 深色模式 | `:30` | `html[data-theme="dark"]` 覆寫顏色變數。**判斷在 `index.html` 的 `<head>`**：記住的選擇優先，沒選過就跟隨系統；之後系統切換由 `bindThemeToggle()` 跟著變；記在 `localStorage` 的 `bambook-theme` |
| 減少動態效果 | `:57` | `prefers-reduced-motion` 時把動畫縮到幾乎 0 |
| 共用元件 | `:96`–`770` | 焦點框、頁首與選單（選中的項目只用文字色）、頁面標題、`.row-list`、資源區塊與區塊小標、文章頁、說明與空狀態、頁尾與使用聲明、文章總覽、窄螢幕 |
| 分享連結 | `:771` | 小節旁的「#」、複製連結的提示 |
| 換頁 | `:786` | View Transitions 0.12 秒 |
| 首頁與課程頁共用 | `:791` | 日期欄、類型標記、講義與小考的檔案連結（`.file-links`、`.file-group*`、`.file-pending`、`.file-locked`） |
| 首頁 | `:818` | 焦點研討（`.home-hero`）、其他近期研討（`.week-*`）、課程與最新文章（`.plain-*`） |
| 教材頁 | `:859` | 封存的課程 |
| 課程頁 | `:863` | 標題、課程分頁、延伸文章、時間軸（`.tl-*`）、收合列（`.tl-fold`）、其他學期 |

3.3 起**同一個選擇器只定義一次**（原本第 2 階段到 3.2 一層蓋一層，例如 `.file-links`、`.week-item`、`.notice`、`.legal-disclaimer` 各寫兩次）。改樣式時找到那一條直接改，不要在檔案後面再加一條覆蓋。

響應式斷點（手機優先，大多是 `min-width`）：

| 寬度 | 作用 |
|---|---|
| ≤ 359px | 最小手機：頁首再收緊（`:761`） |
| ≤ 379px | 時間軸左側主題欄 4.5rem（`:892`） |
| 預設 | 時間軸左側主題欄 5.25rem（`:891`） |
| ≥ 640px | 8 欄格線、`.row-list` 2 欄、時間軸主題欄 9rem（`:47`、`:206`、`:893`） |
| ≤ 760px | 手機頁首：品牌、導覽、主題鈕同一列（`:750`） |
| ≥ 900px | 首頁清單 2 欄（`:840`） |
| ≤ 1099px | 文章頁不放左右側欄（`:735`） |
| ≥ 1024px | 12 欄格線、區塊間距加大、`.row-list` 3 欄（`:50`、`:207`） |

hover 效果都包在 `@media (hover: hover) and (pointer: fine)` 裡，觸控裝置不會黏住 hover 狀態。

### 5.5 圖示

- **介面圖示**：`site.js:48` 的 `ICONS` 物件，內嵌 [Tabler Icons](https://tabler.io/icons)（outline）的 SVG path，用 `tablerIcon(paths)` 包成 `<svg class="ui-icon">`。現有：`link`、`book`、`math`、`pdf`、`presentation`、`chevron`、`unfoldVertical`，以及自製的 `pdfBlank`（填空／題目）、`pdfAnswer`（解答）。
- **頁首的品牌圖示、太陽／月亮**：直接寫在 `index.html`。
- **網站圖示**：`assets/icons/bambook.svg`；**連結預覽圖**：`assets/og/bambook.png`。
- **新增介面圖示**：
  1. 到 Tabler Icons 找到圖示，複製 SVG 裡的 `<path …/>`（不要外層 `<svg>`）。
  2. 在 `ICONS` 加一行：`newName: tablerIcon('<path d="…"/>'),`。
  3. 在要用的地方寫 `${ICONS.newName}`。
  4. 一定要真的用到：`tests/test_unused_code.py` 會檢查每個圖示都有被使用，沒用到 commit 會被擋。

---

## 6. 日常操作手冊

共通前提：用 GitHub Desktop commit 時 hook 會自動建索引、驗證、跑測試，所以下面的步驟**都不需要手動跑腳本**，除非想先在本機預覽。**改內容只動資料夾和 JSON，不用改程式。** JSON 寫錯時 commit 會被擋，訊息會寫是哪個檔案第幾行、怎麼改。

**想做什麼 → 改哪個檔案**

| 想做什麼 | 改哪裡 | 細節 |
|---|---|---|
| 新增一門課 | 新資料夾 `materials/<課>/`，可加 `course.json` | 6.1 |
| 開新學期 | 新資料夾 `materials/<課>/<學期>/`，放 `schedule.json` 與 `handout/` | 6.2 |
| 新增一次研討 | `materials/<課>/<學期>/schedule.json` | 6.3 |
| 上傳講義、小考、模擬考等附件 | PDF 放 `materials/<課>/<學期>/handout/`，再寫進那次研討的 `files` | 6.4 |
| 附件的組名、連結文字、開放時間 | `schedule.json` 那次研討 `files` 的 `group`、`name`、`open` | 3.3 |
| 研討的類型字樣（進度、測驗、模擬考） | `schedule.json` 那次研討的 `label` | 3.2 |
| 課程的顯示名稱、介紹、排序 | `materials/<課>/course.json` 的 `title`、`intro`、`order` | 3.1 |
| 封存一門課（不再開課） | `materials/<課>/course.json` 加 `"archived": true` | 6.1 |
| 新增、修改練習與資源的連結 | `materials/<課>/practice/links.json` | 3.1 |
| 課本、投影片、考古題 | `materials/<課>/textbook/`、`slide/<分類>/`、`practice/` | 3.1 |
| 網站介紹、版權、Email、使用聲明 | `site.json` | 6.7 |
| 教材／文章／工具頁標題下的說明 | `site.json` 的 `materials_intro`、`articles_intro`、`tools_intro` | 6.7 |
| 首頁文章篇數、近期研討天數、課程頁延伸文章篇數、頁尾每欄項數 | `site.json` 的數字欄位 | 6.7 |
| 新增文章 | `content/<分類>/YYYY-MM-DD-代號.md` | 6.5 |
| 文章或工具不列出（知道網址才看得到） | front matter 或 meta.json 寫 `visibility: unlisted` | 6.5、6.6 |
| 先寫草稿、不公開 | `content/_drafts/` | 6.5 |
| 新增工具 | `entries/tools/<id>/` 的 `index.html` 與 `meta.json` | 6.6 |

每種 JSON 都有範例在 `templates/`，複製過去再改。

### 6.1 新增課程、封存課程

新增：
1. 在 `materials/` 下新增資料夾，名稱就是課程代號（例如 `materials/線性代數/`）。網址、文章 tag 都會用這個名稱，之後不要改名。
2. （選擇性）複製 `templates/course.json` 進去，改 `intro`、`order`；`title` 跟資料夾同名就刪掉。
3. 依需要建立 `textbook/`、`slide/<分類>/`、`practice/`（規則見 3.1）。資料夾裡至少要有一個檔案，git 才會記錄。
4. 有研討時照 6.2 開學期資料夾。
5. 想讓文章出現在課程頁：文章的 `tags` 加上「線性代數」。
6. 不用改網站介紹：`{courses}` 會自動變成「線性代數與微積分乙」這樣。
7. 預覽（6.8）→ commit。hook 會產生 `c/線性代數/`。

封存（這門課不再開，但資料要留著）：在 `course.json` 加 `"archived": true`。它會從首頁、選單、頁尾與網站介紹的 `{courses}` 消失，移到教材頁最下面「以前的課程」；原本的網址、分享出去的連結都還能用。要恢復就刪掉這一行。

### 6.2 開新學期

1. 在課程資料夾裡新增學期資料夾，例如 `materials/微積分乙/1152/`（115 學年下學期；最後一碼 1＝上、2＝下）。
2. 複製 `templates/schedule.json` 成 `materials/微積分乙/1152/schedule.json`，照 6.3 寫研討。
3. 講義、小考等 PDF 放 `materials/微積分乙/1152/handout/`（6.4）。編號可以從 1 重新開始，不會跟上學期的 `handout1` 混在一起。
4. 課本、投影片、練習資源不用搬，各學期共用。
5. commit。課程頁會自動把「目前學期」（最早一場還沒結束的研討所在的學期）展開，其他學期各收成一列；全部結束後，這學期也會自動收成一列。首頁照常顯示最近的研討。舊學期的資料夾不用動。

### 6.3 新增一次研討

1. 打開 `materials/<課程>/<學期>/schedule.json`。
2. 新主題：在陣列最後加一筆 `{ "topic": …, "description": …, "sessions": [ … ] }`。同一個主題的新研討：加在它的 `sessions` 裡。
3. 每次研討寫：
   ```json
   {
     "date": "2027-03-03", "time": "18:30–20:30", "location": "科工學院 三樓 研討六", "label": "進度",
     "files": [
       { "group": "Handout", "name": "填空", "file": "handout/handout7_填空.pdf" },
       { "group": "Handout", "name": "解答", "file": "handout/handout7_解答.pdf" }
     ]
   },
   {
     "date": "2027-03-10", "time": "18:30–20:30", "location": "科工學院 三樓 研討六", "label": "測驗",
     "files": [
       { "group": "Quiz", "name": "題目", "file": "handout/quiz7_題目.pdf", "open": "start" },
       { "group": "Quiz", "name": "解答", "file": "handout/quiz7_解答.pdf", "open": "end" }
     ]
   }
   ```
   - `date` 只寫日期 `YYYY-MM-DD`（補零）；時刻只寫在 `time`，`HH:MM–HH:MM`（24 小時制）。
   - `label` 是類型字樣，自己取；附件寫在 `files`（6.4），沒有附件就不寫。
   - 檔案還沒準備好也可以先寫（驗證只會 WARN），網頁會顯示「尚未放上」。
4. 注意 JSON 的逗號：每筆之間要逗號，最後一筆後面不能有（寫錯 commit 會被擋，訊息會指出第幾行）。
5. 用 `?now=` 預覽（6.8）→ commit。

### 6.4 上傳附件（講義、小考、模擬考…）

1. PDF 放進 `materials/<課程>/<學期>/`，習慣放在 `handout/`。檔名不限，但建議小考用 `quiz` 開頭，忘了寫開放時間時驗證會提醒。
2. 在 `schedule.json` 那次研討的 `files` 各加一項：

   | 欄位 | 寫什麼 |
   |---|---|
   | `group` | 組名，畫面左邊的小標（英文會顯示成大寫），自己取：`Handout`、`Quiz`、`Mock Exam`… 同名的排成一組 |
   | `name` | 連結上的字，自己取：「講義」「填空」「題目」「解答」… 含「解答」的用打勾圖示 |
   | `file` | PDF 路徑，從學期資料夾算起；檔名、子資料夾不限 |
   | `open` | 選填：`"start"`＝研討開始才開放，`"end"`＝研討結束才開放；不寫就一直開放 |

   只有一個檔案的講義寫一項就好：`{ "group": "Handout", "name": "講義", "file": "handout/handout1.pdf" }`。
3. 講義解答不寫 `open` 就是**上傳後就看得到**；要等下課才開放就加 `"open": "end"`。
4. 要換新版：直接用同檔名覆蓋。
5. 本機預覽要先跑一次 `.venv\Scripts\python tools\build-index.py`（不然新檔會顯示「尚未放上」）；commit 時 hook 會自動跑。
6. 提醒：檔案一 push 就能用網址直接下載，時間限制只是網頁上沒有按鈕。

### 6.5 新增文章、不列出的文章、草稿

1. 複製 `templates/article.template.md` 到 `content/<分類>/YYYY-MM-DD-英文代號.md`（例如 `content/微積分/2027-01-10-taylor-series.md`）。分類資料夾就是文章索引的分組。
2. front matter：
   - `title:` 改成文章標題。正文不要再寫 `#` 標題（小節從 `##` 開始）。
   - `date:` 寫發布日期。
   - `tags:` 用逗號分隔；要出現在課程頁，就加上跟 `materials/` 資料夾**完全相同**的課程名稱（例如 `微積分乙`）。
   - `summary:` 一句話，會用在列表和 LINE 預覽。
   - 想要短一點的網址可以加 `slug: 代號`。
   - 只想給知道網址的人看：加 `visibility: unlisted`。它不會出現在任何清單，但短網址可以打開。
3. 圖片：共用的放 `media/`，文章裡寫 `![說明](../../media/檔名.png)`（或 `media/檔名.png`）。
4. 小節想要固定的分享代號：`## 標題 {#代號}`。
5. 預覽：先跑 build-index，再開 `http://127.0.0.1:8001/#article=<代號>`。
6. commit。hook 會產生 `a/<代號>/`。分享網址是 `https://bambooooo-rat.github.io/bambook/a/<代號>/`。

草稿：放 `content/_drafts/`（檔名格式一樣）。這個資料夾不進 git、不進索引。想在本機看草稿：跑 `.venv\Scripts\python tools\build-index.py --drafts` 再開預覽；看完不用還原，commit 時 hook 會重建成沒有草稿的索引。寫好後搬到 `content/<分類>/` 再 commit。

### 6.6 新增工具

1. 建立 `entries/tools/<英文-id>/`，放 `index.html`（整個工具頁，自己包含所有 CSS／JS）。
2. 複製 `templates/meta.json`，改 `title`、`summary`、`date`、`tags`。要固定排序時加 `"order": 數字`；只給知道網址的人用，把 `visibility` 改成 `"unlisted"`。
3. 建議跟其他工具一致：
   - `<head>` 引用 `../../../assets/css/fonts.css` 與 `tokens.css`，`<link rel="icon" href="../../../assets/icons/bambook.svg">`。
   - 左上角加返回連結 `<a href="../../../#tools">← 其他工具</a>`。
   - 深淺色讀 `localStorage` 的 `bambook-theme`（沒有就跟隨系統）。
   - CDN 套件寫死版本號。
   - 頁面上不放給開發者看的說明（CLAUDE.md）。
4. 有計算邏輯就拆成獨立 JS 檔，在 `tests/` 加 pytest（參考 `tests/test_grades.py`：用 Node 執行 JS）。
5. 預覽 `http://127.0.0.1:8001/entries/tools/<id>/` → commit。工具會出現在 `#tools` 與頁尾「其他工具」。

### 6.7 改網站文字（site.json）

全部在根目錄的 `site.json`（範例 `templates/site.json`），commit 後生效：

| 欄位 | 出現在哪裡 |
|---|---|
| `intro` | 沒有研討時首頁大字下面的介紹、頁尾的網站介紹、搜尋引擎描述、課程沒寫 intro 時的連結預覽 |
| `copyright` | 頁尾版權 |
| `email` | 頁尾 Email 連結；其他文字裡寫 `{email}` 會變成這個連結 |
| `disclaimer` | 頁尾「使用聲明」，陣列，一個字串一段 |
| `materials_intro`、`articles_intro`、`tools_intro` | 教材、文章、其他工具頁標題下的一句說明 |
| `archived_heading` | 教材頁最下面封存課程那一區的標題 |
| `home_articles` | 首頁「最新文章」篇數（4） |
| `recent_days_before`、`recent_days_after` | 首頁「其他近期研討」：結束幾天內、幾天後開始的研討（3、7） |
| `course_articles` | 課程頁「延伸文章」最多幾篇（6） |
| `footer_items` | 頁尾網站地圖每欄最多幾項（4） |

文字裡可以寫 `{courses}`（自動換成目前開的課，例如「工程數學與微積分乙」）和 `{email}`；其他內容一律當純文字顯示（寫 HTML 也不會變成標籤）。瀏覽器分頁標題「Bambook」寫在 `index.html`。首頁上的課程、研討、文章都是自動產生的，不用手改。

### 6.8 本機預覽

1. 在 bambook 資料夾開 PowerShell，啟動本機伺服器：
   ```powershell
   .venv\Scripts\python -m http.server 8001 --bind 127.0.0.1
   ```
2. 加了新檔案、新文章時，另開一個視窗先建索引：
   ```powershell
   .venv\Scripts\python tools\build-index.py
   ```
3. 瀏覽器開 `http://127.0.0.1:8001/`。
4. 看某個時間點：`http://127.0.0.1:8001/?now=2026-12-09T20:31#materials=微積分乙`（`?now=` 一定要在 `#` 前面）。
5. 看手機版：瀏覽器開發者工具切到 iPhone 尺寸；深色模式按頁首右上的月亮。
6. 預覽時跑過 build-index 會改到 `site-manifest.json`、`a/`、`c/`，這是正常的，commit 時一起送出即可。

### 6.9 發布前的檢查與發布（GitHub Desktop）

1. （選擇性）先手動跑一次，早點看到問題：
   ```powershell
   .venv\Scripts\python tools\validate-content.py
   ```
   ```powershell
   .venv\Scripts\python -m pytest tests
   ```
2. 打開 GitHub Desktop，左邊確認變動的檔案是這次要的（不要把不想公開的東西勾進去）。
3. 寫 Summary，按 **Commit to main**。hook 會跑約 20 秒：
   - 成功：`site-manifest.json`、`a/`、`c/` 自動加進同一個 commit。
   - 失敗：GitHub Desktop 會跳出訊息，看裡面的 `ERROR` 或 `FAILED` 那一行，修好再 commit。
4. 按 **Push origin**。GitHub Pages 約 1 分鐘後更新。
5. 手機打開網站確認（必要時重新整理；索引是 `no-store` 讀取，不會被快取卡住）。

不開 GitHub Desktop 時：雙擊 `發布.bat`。它會建索引、驗證，列出這次會送出的每個檔案；看過沒問題輸入 `Y`，再輸入 commit 訊息，就會 commit（hook 跑測試）並 push。看到不想送出的檔案就按其他鍵取消，把檔案移走後再執行一次。

真的需要跳過檢查：`git commit --no-verify`（產生的檔案不會更新，之後要補一次正常 commit）。

### 6.10 在 `scratch/` 放臨時網頁

1. 把單一 HTML 檔（圖片、字型都內嵌在檔案裡）放進 `scratch/`，檔名用英數，例如 `scratch/1151dg.html`。
2. 不需要 meta.json、不會進索引、網站上沒有任何連結指向它；驗證與檔案大小檢查都會略過它。
3. commit、push 後網址是 `https://bambooooo-rat.github.io/bambook/scratch/<檔名>.html`，直接把網址給需要的人。
4. 注意：
   - 它是**公開的**，任何知道網址的人都能看；GitHub 上的 repo 也看得到原始檔。不要放不想公開的個人資料。
   - 檔案大小檢查略過 `scratch/`，所以超過 100MB 時驗證不會提醒，要等 push 被 GitHub 拒絕才知道；單一 HTML 內嵌圖片很容易變大，自己留意。
   - 不再需要時直接刪檔、commit。

### 6.11 各工具的資料與更新方式

工具的版面決定在 `DESIGN.md`「工具頁：…」各節。

#### 參數等化器（`entries/tools/spectrumAnalysis/`）

給學工程數學傅立葉轉換的同學，用聽覺建立頻率的直覺：訊號產生器（正弦波、拍頻、方波／鋸齒波的諧波疊加、噪音、掃頻）、範例錄音或自己的檔案，經過五段等化器，同時看時域波形與頻譜。

- 計算（頻率刻度、傅立葉級數係數、Δf = 取樣率 ÷ N、頻段名稱、預設音色）在 `eq.js`；聲音與畫面在 `app.js`（Web Audio，沒有外部套件）。測試：`tests/test_eq.py`。
- 範例錄音清單是 `samples.json`（`zh`、`en`、`path`、`rms`；`rms` 用來讓每段錄音一樣大聲，可省略），檔案放在 `media/spectrum-samples/`。只放有授權可公開的音源（現在是 EBU SQAM 測試音源與 `sample.py` 合成的鋼琴）；2026-11-30 移除了三首商業錄音，測試會擋住它們被加回來。

#### 積分應用立體教具（`entries/tools/integral-applications/`）

SU 自己設計的教具（面積、截面法、圓盤／圓環法、剝殼法、弧長、旋轉體表面積），原檔在 `X:\30_academics\NTNU\1151_課輔社群_微積分乙\教材\積分應用立體教具.html`。

- bambook 的 `index.html` 是原檔加上：`<!DOCTYPE html>`、網頁標題「積分應用立體教具 | Bambook」、bambook 圖示、左上角「← 其他工具」。
- 數學式用 KaTeX 排版（2026-11-30，SU 要求）：
  - 例題的式子寫成 LaTeX（`formula`）。
  - 精確值寫在 `exactTex`。
  - 說明文字（`note`、`tip`）裡的數學用 `$…$` 包起來。
  - 自訂函數直接用標準 LaTeX 輸入（2026-11-30，SU 要求）：
    - `latex-input.js` 把 LaTeX 換成 math.js 的式子，交給 math.js 計算。
    - 畫面上的式子框直接顯示輸入的 LaTeX。
    - 認得的寫法：`^`（沒有大括號只吃一個字元，`x^23` 是 x²·3）、`\frac`／`\dfrac`、`\sqrt{}`、`\sqrt[n]{}`、`\sin \cos \tan \sec \csc \cot`、`\arcsin \arccos \arctan`、`\ln`、`\log`（以 10 為底）、`\log_b`、`\exp`、`\pi`、`e`、`\cdot`、`\times`、`\left( \right)`、`|x|`、省略乘號。
    - `\sin 2x` 是 sin(2x)；`\sin x\cos x` 是兩個函數相乘。
    - 範圍與旋轉軸也用 LaTeX。
    - 舊的 math.js 寫法存檔（localStorage `i3d-custom`）不再讀，改存 `i3d-custom-tex`。
    - 寫法的測試在 `tests/test_integral_applications.py`，用 `tests/latex_input_check.cjs` 求值；要加新寫法，先在 `LATEX_CASES` 加一列。
  - 例題名稱在下拉選單裡，選單不能排版，維持一般文字。
  - 在 JS 字串裡反斜線要寫兩個（`\\frac`）。
  - 說明文字是單引號字串，導數撇號寫 `^{\\prime}`，不要寫 `'`。
- **之後要改，直接改 bambook 這份**。原檔還是舊的 Unicode 式子：如果在原檔改完再整份複製過來，KaTeX 會被蓋掉，`tests/test_integral_applications.py` 會失敗提醒（它也檢查返回連結與標題）。
- 外部套件：three.js r128、OrbitControls（three@0.128.0）、math.js 11.8.0、KaTeX 0.17.0（跟主站同版），都是固定版本。

#### GeoMaster（`entries/tools/geomaster/`）

選一個 GeoGuessr 特徵，看它在世界地圖上的分布；點國家看照片並連到 Plonk It；搜尋框也能用網域、電話區碼、路名反查國家。

- 原始資料是 `static/data.json`（約 5MB，不直接給網頁讀）。改了之後在 bambook 資料夾執行：
  ```powershell
  .venv\Scripts\python entries\tools\geomaster\build_data.py
  ```
  產生 `static/data/countries.json` 與 `static/data/features/<特徵>.json`（不要手改；測試會檢查跟 data.json 一致）。
- 新增特徵：在 `data.json` 加資料、在 `geo.js` 的 `FEATURES` 加一行（中文名、英文名、分組、種類），再重跑上面的指令。測試會檢查每個圖片特徵都有中英文名稱。
- 國家代號對照、地圖形狀對照（world-atlas 的國家 id）、小島圓點座標、地區分組都在 `build_data.py` 開頭。
- 地圖：d3-geo、d3-zoom、topojson-client 與 world-atlas（Natural Earth）都從 jsdelivr 載入、固定版本。照片直接連到 GeoHints，沒有另存。
- 測試：`tests/test_geomaster.py`（上色規則、反查、特徵名稱、資料拆分、舊檔已移除）。

#### 成績追蹤（`entries/tools/grades/`）

資料放在同一個資料夾：`courses.json`（每門課的 `course_code`、`name`、`semester`（例如 `"1141"`，第 4 碼 3 是暑期）、`credits`、`grade`、`teacher`）與 `program.json`（各學程的類別、應修學分與比對規則）。

- **還沒出成績的課，`grade` 寫 `"未定"`**（舊寫法 `"未登"` 也可以）：算修習中，不算已取得學分、不算 GPA。
- 未通過：`E`、`E*`、`F`、`X`、`Q`、`W`、`D*`；不計 GPA 但算通過：`P`、`採`、0 學分的課。
- 學程查核：課程依 `courses.json` 的順序，放進該學程第一個還沒滿的符合類別；已滿的類別標「超額」。規則在 `grades.js`（只算、不畫），畫面在 `app.js`。
- 還要修什麼（列在每個類別的最下面，muted）：
  - 必修的 `match_rule` 用 `"type": "required_courses"`，`courses` 逐門寫 `course_code`、`name`、`credits`（課名與學分照系上的課程架構表）。`courses.json` 裡還沒有的列「尚未修」，只有未通過紀錄的列「需重修」；修習中的不列。抵免（`exemptions`）的 `target` 算修過。學分加總要等於 `required_credits`，測試會檢查。
  - 其他類別還差學分時只列一列，例如「[AEU或AEC課程] 2 學分」：名稱是該類別的 `remaining_label`，沒寫就用「類別名稱＋課程」；學分是扣掉修習中之後還差的。
- 測試：`tests/test_grades.py` 用 Node 跑 `grades.js`（虛構課程），並檢查頁面沒有英文或開發者用語。

#### 學期曆（`entries/tools/semester-calendar/`）

輸入每週的課，在瀏覽器裡產生 A4 橫向的學期曆 PDF；課表只存在使用者自己的瀏覽器。頁面上的「備份課表」「讀入備份」存的是跟 Python 版 `schedule_data.json` 同格式的 JSON，兩邊可以互相讀。頁面上不放給開發者看的說明（見 DESIGN.md「工具頁：學期曆」）。

- 網址：`https://bambooooo-rat.github.io/bambook/entries/tools/semester-calendar/`（從頁尾「其他工具」進入）。
- 沿用 Python 版的課表：按頁面最下面的「讀入備份」，選 `X:\30_academics\師大課表\semister-schedule\schedule_data.json`。
- 換裝置或清除瀏覽資料前先按「備份課表」，不然課表會不見。
- 字型是粉圓，外觀跟 Python 版（文鼎）不同；線條與位置相同。

- 版面規則以 Python 版 `X:\30_academics\師大課表\semister-schedule\pdf_builder.py` 為標準答案（規則說明在那個檔案開頭）。`layout.js` 是它的逐行移植，只算座標；`app.js` 用同一份座標畫 SVG 預覽和 PDF（pdf-lib＋fontkit）。
- **改版面規則的順序**：先改 Python 版 → 在 semister-schedule 資料夾重新產生標準答案 → 改 `layout.js` → `.venv\Scripts\python -m pytest tests` 全過。產生標準答案：
  ```powershell
  .venv\Scripts\python.exe export_layout_fixture.py X:\web\bambook\entries\tools\semester-calendar\fonts\jf-openhuninn-2.1.ttf X:\web\bambook\tests\fixtures\semester-calendar.json
  ```
  `tests/fixtures/semester-calendar.json` 不要手改。`tests/test_semester_calendar.py` 用 Node 跑 `layout.js`，每條線、每段文字跟標準答案比對，誤差要小於 0.01pt（沒有 Node 時跳過）。
- 字型是 jf open 粉圓 2.1（SIL OFL 1.1，授權全文 `fonts/OFL.txt` 要跟字型放在一起）。PDF 嵌入整套字型（約 3MB）：pdf-lib 對這套字型做子集時會漏字。
- 測試案例只用虛構課名，頁面原始碼也不能內建真實課表（測試會檢查）。

---

## 7. 測試

### 7.1 怎麼跑

```powershell
.venv\Scripts\python -m pytest tests
```

需要：專案的 `.venv`（Python 3.14、pytest）；Node（v24，部分測試用 Node 執行工具頁的 JS，沒有 Node 時那些測試自動跳過）；`sh`（Git for Windows 內建，測 hook 用）。

**2027-01-02：167 passed（約 10–45 秒），沒有跳過。** 測試不會改到 repo 裡的檔案。

### 7.2 每個測試檔測什麼

| 檔案 | 項數 | 內容 |
|---|---|---|
| `tests/test_build.py` | 16 | 在暫存資料夾建假網站：短網址代號（去日期、front matter slug、中文、撞名加資料夾）、摘要擷取、短網址頁的內容與跳脫、預覽不含日期、舊頁清理但保留手動資料夾、沒變不重寫；validate：schedule 日期與時段 ERROR、舊格式可用、檔案大小、撞名提醒 |
| `tests/test_pre_commit_hook.py` | 4 | 在暫存 git repo 用假 python 跑 hook：優先用 `.venv`、順序是建索引 → 驗證 → pytest、測試失敗會擋、沒有 pytest 時跳過不擋、產生的檔案（含 index.html）加進同一個 commit |
| `tests/test_content_json.py` | 40 | 共用規則（學期名稱、欄位打錯的建議、JSON 錯誤翻譯）、研討的日期時間與附件（`files`）、學期與 course.json 排序封存、links.json、site.json 的 `{courses}` 與預設值、搜尋描述、unlisted／_drafts／private、validate 的中文訊息與行號、templates 範例合規、真實網站 0 ERROR |
| `tests/test_unused_code.py` | 3 | `site.css` 的每個 class、`site.js` 的每個頂層函式／const、每個 `ICONS` 都有人用（執行時才出現的 class 在檔案開頭白名單） |
| `tests/test_eq.py` | 11 | 參數等化器 `eq.js`：方波／鋸齒波的傅立葉係數、Δf、對數滑桿、頻率軸、預設音色、商業錄音已移除、頁面中文化、鍵盤可操作 |
| `tests/test_geomaster.py` | 12 | GeoMaster：上色規則、反查、中英名稱、資料拆分跟 data.json 一致、舊檔已移除 |
| `tests/test_grades.py` | 15 | 成績追蹤 `grades.js`：「未定」算修習中、學期統計、等第分布、學程查核與超額、還要修的課、頁面沒有英文與開發者用語、CDN 固定版本 |
| `tests/test_integral_applications.py` | 12 | 積分應用教具：列為公開工具、返回連結與標題、CDN 固定版本、六個主題、式子是 LaTeX、`latex-input.js` 的各種寫法（`LATEX_CASES`）與錯誤訊息 |
| `tests/test_stage3_cleanup.py` | 10 | 3.0：site.js 給學生看的字串沒有開發者用語、練習連結（links.json）沒有 404 的舊路徑、文章模板有 `title` 且正文沒有 `#` 標題、`發布.bat` 先列檔案再確認 |
| `tests/test_schedule.py` | 34 | 研討時間的計算 `schedule.js`：目前學期、其他學期分組與摘要、台灣時間解讀、`?now=`、開始與下課那一分鐘、日期或時段不對就略過、附件的組名與開放時間、焦點與近期研討、時間軸露出範圍、新舊格式、排序；在台北、UTC、洛杉磯、吉里巴斯四個時區跑結果一樣 |
| `tests/test_fixture_site.py` | 2 | 瀏覽器測試用的假網站：索引與短網址頁是最新的、沒有真實課程 |
| `tests/test_semester_calendar.py` | 8 | 學期曆 `layout.js` 跟 Python 版標準答案 `tests/fixtures/semester-calendar.json` 逐項比對（誤差 < 0.01pt）、字型、列為公開工具、沒有開發者用語、不內建真實課表 |

輔助檔：`tests/*_check.mjs`／`.cjs` 是給 pytest 呼叫的 Node 腳本；`tests/cdn-mirror/` 是連不到 CDN 的雲端環境用的鏡像（`build.mjs` 產生 `vendor/`，`mirror.cjs` 在 Playwright 裡攔截 CDN 請求）。

### 7.3 瀏覽器測試與截圖比對（Playwright）

**安裝（每台電腦一次）**，在 `tests` 資料夾：

```powershell
npm ci
```
```powershell
npx playwright install chromium
```

Playwright 的版本固定在 `tests/package.json`（1.66.1）與 `tests/package-lock.json`；`tests/node_modules/` 不進 git。Chromium 裝在 `%LOCALAPPDATA%\ms-playwright\`。

**三個腳本**（都在 bambook 資料夾執行，會自己開一個臨時的本機伺服器，不用先開 http.server）：

| 指令 | 內容 | 2026-12-22 結果 |
|---|---|---|
| `node tests/test_site_routes.mjs` | 50 項：短網址、小節代號、分享按鈕、`a/`、`c/` 轉址、首頁焦點與近期研討、課程時間軸收合、其他學期收成一列與點開、學期全部結束後收成一列、附件只用同一學期的檔案、封存的課只在教材頁最下面、unlisted 文章與工具不列出但網址可開、頁尾文字來自 site.json、小考開始與下課那一分鐘、手機上檔案連結對齊、深色跟隨系統、在洛杉磯時區看到一樣的研討時間 | 全部通過 |
| `node tests/smoke_real_site.mjs` | 真實資料：首頁、教材、每個課程頁、文章列表、每篇文章、工具列表、每個工具頁都打得開，沒有 console 錯誤、執行錯誤、站內 404；索引裡每個研討附件、課本、投影片、練習檔案與站內練習連結都打得開 | 44 頁與 110 個檔案全部正常（2026-12-27） |
| `node tests/screenshots.mjs capture <資料夾> [網站資料夾]`、`compare <前> <後>` | 手機（390 寬）／桌面 × 淺色／深色 × 研討前／中／後（2026-11-25 18:00／19:00／20:31）拍首頁、教材、每個課程頁（課程頁另拍一張全部收合都打開的），另拍文章列表、一篇文章、工具列表，共 84 張；每張旁邊存一份每個元素（含 `::before`、`::after`）算出來的樣式；compare 逐像素比較，也比較樣式。加 `BAMBOOK_SHOTS_FIXTURE=1` 改拍假網站（兩個學期、封存的課），108 張 | 3.2：只有首頁工程數學那一列（「114-2 研討已結束」）不同；頁尾介紹因 `{courses}` 依課程順序變成「工程數學與微積分乙」 |

- `test_site_routes.mjs` 用的是 `tests/fixtures/site/` 的**假網站**（`測試課程` 有 1151、1152 兩學期，`已結束課程`，封存的 `封存課程`，一般與 unlisted 的文章、工具，自己的 `site.json`），網站程式用 repo 現在的版本；**換學期不用改測試**。改了假網站內容後執行 `.venv\Scripts\python tests\fixtures\build_site.py` 重建它的索引（`test_fixture_site.py` 會檢查）。
- 設環境變數 `BAMBOOK_SITE_ROOT=<另一份網站資料夾>` 可以拿另一份程式（例如改動前的副本）跑同一組檢查，用來確認測試抓得到問題：3.0 的程式在「其他時區」那項會失敗。
- 截圖比對只在**同一台電腦**上有意義（字型與繪圖會因電腦而異），所以不放進 Actions。做法：改動前先 `capture` 一份（或把改動前的版本複製到別的資料夾再拍），改完再拍一份，然後 `compare`。兩次要用同一份真實資料。
- 連不到 CDN 的環境：加 `BAMBOOK_TEST_MIRROR=<tests/cdn-mirror/mirror.cjs 的絕對路徑>`。
- 這些瀏覽器測試**沒有接進 pre-commit**（太慢、要另外安裝）；由 GitHub Actions 在 push 後跑。

### 7.4 GitHub Actions（`.github/workflows/check.yml`）

每次 push（以及 pull request、手動觸發）在 GitHub 上依序跑：重建索引並確認 `site-manifest.json`、`a/`、`c/` 沒有差異（抓「直接在 GitHub 網頁改檔、沒重建索引」）→ `validate-content.py` → pytest → 安裝 Playwright → 瀏覽器測試（假網站）→ 冒煙測試（真實資料）。

- **不會擋住發布**：GitHub Pages 照常更新，Actions 失敗只會寄信通知、在 repo 的 Actions 分頁顯示紅色叉叉。看到紅叉時點進去看是哪一步失敗。
- 索引那一步失敗：在自己的電腦重新 commit 一次（hook 會重建），或執行 build-index 後 commit。

---

## 8. 已知問題與可改善之處

只列問題與方向，沒有實作。

### 8.1 文件與程式不一致

2026-12-22 找到 13 處，3.0 修掉文件那一側；剩下兩處要改程式的（`home_intro` 沒人用、文章 `visibility` 程式不讀）3.2 已修：首頁介紹改由 `site.json` 提供，`visibility` 支援 `unlisted`，`private` 報 ERROR。目前沒有已知的不一致。

### 8.2 寫死的值與重複

- （3.2 已修）網站介紹、頁尾、使用聲明、各頁說明、首頁篇數、近期研討天數、頁尾項數都改成 `site.json`；`{courses}` 自動依課程產生，新增課程不用改文字。
- （3.2 已修）檔名規則、欄位、front matter 解析、tag 分隔符原本在 build-index、validate、site.js 各寫一份，現在集中在 `tools/content_rules.py`；site.js 只用索引裡的資料。
- **網站網址**寫死在 `content_rules.SITE_URL`（可用環境變數覆寫）。
- **entries 規則不一致**：build-index 接受 `tool.json`、`index.htm`，validate 卻要求 `meta.json`、`index.html`，否則 ERROR。
- **時間常數**：時間軸露出 2 場，在 `schedule.js` 開頭。近期研討天數的預設值（3、7）也在那裡，`site.json` 有寫就用 `site.json`。
- 瀏覽器分頁標題「Bambook」與頁首品牌寫在 `index.html`。

### 8.3 脆弱處

- （3.3 已修）site.css 的覆蓋層：合併成每個選擇器只寫一次，依頁面分段；改動前後截圖逐像素相同、每個元素算出來的樣式相同（見 7.3）。
- （3.1 已修）瀏覽器測試跑不起來、依賴真實 schedule.json、時間邏輯沒有單元測試、研討時間跟著瀏覽器時區：見 7。
- 瀏覽器測試沒有接進 pre-commit（太慢、要 Playwright）；push 後由 GitHub Actions 跑，失敗只會通知、不會擋發布（7.4）。
- 首頁「最新文章」的說明：`loadSiteManifest()` 沒有保留索引裡的 `excerpt`（`site.js:293`–`301`），所以沒寫 `summary` 的文章在首頁沒有說明文字。現在每篇都有 summary，暫時看不出來。
- （3.0 已修）學生看得到的開發者用語：教材讀不到、沒有文章、工具清單說明、索引讀不到的錯誤訊息，都改成一般說法；`tests/test_stage3_cleanup.py` 會擋住 site.js 的字串再出現 `build-index`、`.py`、`資料夾`、`網站索引` 這類字。
- 小問題：`resourceSection(title, content)` 被呼叫時多傳了圖示參數，但函式不使用（`site.js:768`）；`scripts/audit_static_site.py` 是舊的一次性腳本，日常流程沒用到。

### 8.4 容易出錯的操作

- 小考的附件忘了寫 `open` → 題目、解答一上傳就看得到。檔名是 `quiz` 開頭時 validate 會 WARN；其他檔名（例如 `小考4.pdf`）不會提醒。
- 講義解答沒寫 `open` 就**沒有時間鎖**，上傳就公開。
- `date` 後面寫了時刻、`time` 寫成 `HH:MM–HH:MM` 以外的格式（例如 `晚上6:30`）→ validate 報 ERROR，commit 被擋。
- JSON 多了或少了逗號 → validate 報 ERROR，commit 被擋。訊息是中文、寫出檔案與行號，但 GitHub Desktop 的視窗要捲到 ERROR 那行。
- 改課程資料夾名稱 → 舊的 `c/<舊名>/` 會被刪掉、分享出去的課程連結失效。只想改顯示名稱就用 `course.json` 的 `title`。
- 搬動或改名 PDF（例如換學期資料夾）→ 舊的 PDF 網址失效。3.2 把講義搬進 `1151/`、`1142/`，之前分享出去的講義 PDF 直接連結已失效（SU 接受）。
- 用 `build-index.py --drafts` 預覽後，`site-manifest.json` 含草稿；只要經過 hook 就會重建回沒有草稿的版本，但用 `--no-verify` commit 的話草稿標題會被公開。
- 改文章檔名或 `slug` → 舊的 `a/<舊代號>/` 被刪掉，分享出去的文章連結失效。
- `scratch/` 的大檔案不會被驗證擋下；`scratch/` 是公開的。
- `發布.bat` 用 `git add -A`：3.0 起會先列出所有要送出的檔案、輸入 Y 才送，但列出來的仍是**全部**一起送，不想送的要先移走。
- 用 `--no-verify` 跳過 hook 後忘了補建索引。
