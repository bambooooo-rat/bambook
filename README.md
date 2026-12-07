# Bambook

GitHub Pages 用的純靜態教材、文章、工具與作品索引網站。目標是讓網站核心穩定，日後主要只新增內容檔案，而不修改主程式。

## 邊界規則

通常不需要修改：

- `index.html`
- `assets/css/`
- `assets/js/`

日常新增或整理內容時，主要修改：

- `content/`：Markdown 文章與首頁說明。
- `materials/`：教材 PDF、講義、投影片與練習資源。
- `entries/`：工具、作品、展示頁等獨立靜態頁面（唯一的工具/作品入口，取代舊的 `other/`）。
- `templates/`：新增內容時可複製的模板，也包含一份 `markdown-showcase.md` 語法展示（不會被索引）。
- `tools/`：產生索引與驗證內容的腳本。

## 新增文章

文章主標題以檔名為準，front matter 只描述文章。

建議依主題／科目分類，資料夾名稱盡量跟 `materials/` 底下的科目名稱一致，例如：

```text
content/
  微積分乙/
    2026-07-19-函數與公式.md
  工程數學/
    2026-08-01-拉普拉斯轉換筆記.md
  預備知識/
    ...
  其他/
    ...
```

可從 `templates/article.template.md` 複製。

圖片：多篇文章共用的放 `media/`，用 `![說明](media/檔名.png)`；只給一篇用的可以放在文章旁邊，用 `![說明](檔名.png)`。

`content/` 根目錄下只保留一個 Markdown 檔，作為首頁說明文字。

### 讓文章出現在教材頁的「延伸文章」區塊

在文章的 front matter `tags` 裡加上一個跟科目資料夾（`materials/` 底下的名稱）完全相同的標籤，例如 `tags: 函數, 公式, 微積分乙`，這篇文章就會自動出現在「微積分乙」教材頁的延伸文章區塊。一篇文章可以同時掛多個科目 tag，不用擔心只能歸類到一個地方。

### 新增課業輔導社群的研討時間表

在 `materials/<科目資料夾>/` 底下新增 `schedule.json`，內容是一個陣列，**每筆是一個主題**，主題底下的 `sessions` 列出這個主題實際的每一次研討（目前的步調是一個主題佔兩週：一週進度、一週測驗），可從 `templates/schedule.template.json` 複製：

```json
[
  {
    "topic": "一階常微分方程總複習",
    "description": "複習可分離、線性、正合方程的判別與解法，並帶大家過一遍上學期段考常考的題型。",
    "sessions": [
      { "date": "2026-09-05 19:00", "time": "19:00–21:00", "location": "師大博愛樓 301 教室", "handout": "handout1" },
      { "date": "2026-09-12 19:00", "time": "19:00–21:00", "location": "師大博愛樓 301 教室", "quiz": "quiz1" }
    ]
  }
]
```

主題本身的欄位：

- `topic`：主題（短標題）。
- `description`：研討內容說明（選填），顯示在主題標題正下方。
- `sessions`：這個主題的每一次研討，順序不拘（會自動依日期排序）。只有一次研討的主題就只放一筆。

`sessions` 裡每一次研討的欄位：

- `date`：一律使用 `YYYY-MM-DD HH:MM` 這種固定格式，用來排序、判斷這次研討是否已結束。
- `time`：給人看的顯示用時段字串（例如 `19:00–21:00`），**格式必須是 `HH:MM` + 分隔符號（`-`／`–`／`—`／`~`）+ `HH:MM`**——quiz 解答要等這個時段的結束時間過後才會開放下載，格式不對會直接退回當天 21:00 當作保底的結束時間。
- `location`：地點。
- `handout`：這次發的講義（選填）。填入該講義檔名去掉「_填空」「_解答」後的字串（例如 `handout/handout1_填空.pdf` 對應 `"handout1"`），這一列就會顯示講義的填空／解答下載連結。
- `quiz`：這次的小考（選填）。填入該小考檔名去掉「_題目」「_解答」後的字串（例如 `handout/quiz1_題目.pdf` 對應 `"quiz1"`）。小考題目／解答檔案跟講義放在同一個 `handout/` 資料夾裡即可，檔名開頭要是 `quiz`（例如 `quiz1_題目.pdf`、`quiz1_解答.pdf`）。兩個按鈕都有時間限制：**題目要等這次研討的 `date` 開始時間到了才會顯示**，**解答要等這次研討的 `time` 結束時間過後才會顯示**。就算檔案已經放在資料夾裡，時間到之前網頁上也不會出現對應的連結，避免學生在研討前先拿到題目、或在研討當場就先把答案抄走。
- `label`：這次研討前面的小標籤（選填）。不填時自動判斷：有 `quiz` 標「測驗」、有 `handout` 標「進度」、都沒有標「研討」。

網頁上的呈現：首頁最上面是進行中或下一場研討（最大的字），下面列出其他 7 天內要開始、3 天內剛結束的研討；課程頁是時間軸，一次研討一個點、主題標在左側；平常只露出目前與下一次，之前的收在「已結束」、之後的收在「之後」。時間還沒到的小考顯示灰字「小考解答・12/9 20:30 開放」；`schedule.json` 有寫但檔案還沒放上時顯示「小考檔案尚未放上」。

檔案都只在實際存在時才會出現連結，還沒放上來的（例如之後才會有的 quiz）先寫進 `schedule.json` 也沒關係，檔案放進資料夾、重新執行 `python tools/build-index.py` 後就會自動出現。

教材頁預設只顯示目前的主題這一站，看起來就是地鐵路線圖式完整期程（一直線搭配圓點）目前露出的一小段；點選它，過去的主題會向上展開、未來的主題會向下展開，成為完整期程的時間軸，過去、目前、未來的主題以不同顏色的圓點與文字區分，主題裡最近的下一次研討也會另外標亮。主題要等裡面每一次研討都結束才算結束（例如進度週過了、測驗週還沒到，仍然算進行中）；若所有主題都已結束，預設改顯示最近一個已結束的主題。

舊格式（沒有 `sessions`、把 `date`／`time`／`location`／`handout`／`quiz` 直接寫在主題本身）仍然可以用，會被當成只有一次研討的主題顯示。

## 新增工具或作品

統一使用 `entries/`：

```text
entries/
  tools/
    markdown-preview/
      index.html
      meta.json
      thumbnail.jpg
  works/
    example-work/
      index.html
      meta.json
      thumbnail.jpg
```

每個 entry 至少需要：

- `index.html`
- `meta.json`

可從 `templates/entry.meta.template.json` 複製。

### 參數等化器（`entries/tools/spectrumAnalysis/`）

給學工程數學傅立葉轉換的同學，用聽覺建立頻率的直覺：訊號產生器（正弦波、拍頻、方波／鋸齒波的諧波疊加、噪音、掃頻）、範例錄音或自己的檔案，經過五段等化器，同時看時域波形與頻譜。

- 計算（頻率刻度、傅立葉級數係數、Δf = 取樣率 ÷ N、頻段名稱、預設音色）在 `eq.js`；聲音與畫面在 `app.js`（Web Audio，沒有外部套件）。測試：`tests/test_eq.py`。
- 範例錄音清單是 `samples.json`（`zh`、`en`、`path`、`rms`；`rms` 用來讓每段錄音一樣大聲，可省略），檔案放在 `media/spectrum-samples/`。只放有授權可公開的音源（現在是 EBU SQAM 測試音源與 `sample.py` 合成的鋼琴）；2026-11-30 移除了三首商業錄音，測試會擋住它們被加回來。

### 積分應用立體教具（`entries/tools/integral-applications/`）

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

### GeoMaster（`entries/tools/geomaster/`）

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

### 成績追蹤（`entries/tools/grades/`）

資料放在同一個資料夾：`courses.json`（每門課的 `course_code`、`name`、`semester`（例如 `"1141"`，第 4 碼 3 是暑期）、`credits`、`grade`、`teacher`）與 `program.json`（各學程的類別、應修學分與比對規則）。

- **還沒出成績的課，`grade` 寫 `"未定"`**（舊寫法 `"未登"` 也可以）：算修習中，不算已取得學分、不算 GPA。
- 未通過：`E`、`E*`、`F`、`X`、`Q`、`W`、`D*`；不計 GPA 但算通過：`P`、`採`、0 學分的課。
- 學程查核：課程依 `courses.json` 的順序，放進該學程第一個還沒滿的符合類別；已滿的類別標「超額」。規則在 `grades.js`（只算、不畫），畫面在 `app.js`。
- 測試：`tests/test_grades.py` 用 Node 跑 `grades.js`（虛構課程），並檢查頁面沒有英文或開發者用語。

### 學期曆（`entries/tools/semester-calendar/`）

輸入每週的課，在瀏覽器裡產生 A4 橫向的學期曆 PDF；課表只存在使用者自己的瀏覽器。頁面上的「備份課表」「讀入備份」存的是跟 Python 版 `schedule_data.json` 同格式的 JSON，兩邊可以互相讀。頁面上不放給開發者看的說明（見 DESIGN.md）。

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

## 發布（commit 時自動建索引）

GitHub Pages 不能讓瀏覽器即時掃描資料夾，所以網站讀的是 `site-manifest.json` 這個索引，另外每篇文章、每門課程都有一個短網址頁面（`a/<代號>/`、`c/<課程>/`）。這些都由 `tools/build-index.py` 產生，**不需要手動執行**：

- **第一次設定（只要一次）**：在 bambook 資料夾開 PowerShell 執行
  ```powershell
  git config core.hooksPath scripts/hooks
  ```
  之後用 GitHub Desktop 按 Commit 時，`scripts/hooks/pre-commit` 會自動建索引、產生短網址頁面、驗證內容、跑測試（`tests/`），並把產生的檔案加進同一個 commit。驗證有 ERROR 或測試沒過時會擋下 commit，GitHub Desktop 會顯示原因。hook 優先用專案的 `.venv`；沒有 `.venv`、PATH 上的 python 又沒裝 pytest 時，只跳過測試，不擋 commit。
- **不開 GitHub Desktop 時**：雙擊 `發布.bat`，輸入這次改了什麼，會自動建索引、驗證、commit、push。
- 真的需要跳過檢查：`git commit --no-verify`。

## 短網址與分享

- 文章：`https://bambooooo-rat.github.io/bambook/a/<代號>/`。代號預設是檔名去掉開頭日期（`2026-09-26-epsilon-delta-definition.md` → `epsilon-delta-definition`），也可以在 front matter 寫 `slug: 代號` 指定。兩篇撞名時會自動加上科目資料夾名稱，驗證時會提醒。
- 小節：`…/a/<代號>/#<小節代號>`。小節代號預設是標題文字；想要固定的短代號，在標題後面寫 `{#代號}`，例如 `## ε-δ 定義 {#def}`。
- 課程：`…/c/微積分乙/`。
- 文章頁標題下方有「複製這篇文章的連結」，每個小節標題旁的「#」可以複製該小節的連結。
- 貼到 LINE、IG 時的預覽：標題加摘要（front matter 的 `summary`，沒有就用第一段），圖片是 `assets/og/bambook.png`。預覽只放不會過期的內容，不放研討日期。
- 舊網址（`#article=content%2F…md`）會自動換成短網址。

## 驗證內容

commit 時會自動跑，也可以手動：

```powershell
python tools/validate-content.py
```

會檢查：單檔超過 90MB 警告、超過 100MB 錯誤（GitHub 會拒收）、網站總量超過 850MB 警告；`schedule.json` 的日期與時段格式、引用的講義與小考檔案是否存在；文章短網址撞名。

## 測試

```powershell
.venv\Scripts\python -m pytest tests
```

commit 時 hook 也會自動跑一次（見「發布」）。其中 `test_pre_commit_hook.py` 檢查 hook 本身：用 `.venv`、測試沒過會擋下 commit。 `test_unused_code.py` 檢查 `site.css` 的每個 class、`site.js` 的每個函式與圖示都有地方用到：改版拿掉舊畫面後，它會列出跟著要刪的樣式。

瀏覽器端的測試（需要 Node 與 Playwright）：先 `.venv\Scripts\python -m http.server 8001`，再 `node tests/test_site_routes.mjs http://127.0.0.1:8001/`。第一次在新電腦要先在 bambook 資料夾裝 Playwright（`node_modules/` 已在 .gitignore，`--no-save` 不會產生 `package.json`）：

```powershell
npm install --no-save playwright
npx playwright install chromium
```

瀏覽器測試涵蓋短網址、首頁焦點研討、課程時間軸的收合、小考開放時間、深淺色跟隨系統。

想看某個時間點的網站長什麼樣子（例如檢查小考解答何時出現），在網址的 `#` 前面加 `?now=`：`http://127.0.0.1:8001/?now=2026-12-09T20:31#materials=微積分乙`。只影響你自己的瀏覽器，不會改到網站。

## 本機預覽

```powershell
python -m http.server 8001
```

再開啟 `http://localhost:8001/`。
