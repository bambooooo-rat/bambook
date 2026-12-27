// 瀏覽器測試（Playwright）：短網址、首頁焦點研討、課程時間軸、小考開放時間、手機排版、深色模式。
// 用 tests/fixtures/site/ 的假網站（假課程、假 schedule、假文章），不依賴真實資料，換學期也不用改。
// 網站程式（index.html、assets/）用的是 repo 裡現在的版本。
//   node tests/test_site_routes.mjs
// 第一次要先在 tests 資料夾安裝 Playwright（見 ARCHITECTURE.md 7.3）。
import { createRequire } from "module";
import { fileURLToPath } from "url";
import { startServer } from "./lib/serve.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
// BAMBOOK_SITE_ROOT：改用另一份網站程式（例如改動前的副本）跑同一組測試
const ROOT = process.env.BAMBOOK_SITE_ROOT || fileURLToPath(new URL("..", import.meta.url));
const FIXTURE = fileURLToPath(new URL("./fixtures/site/", import.meta.url));

const server = await startServer({ root: ROOT, overlay: FIXTURE });
const base = server.url;
const browser = await chromium.launch();
// 測試用的瀏覽器時區設在台灣；另外有一項在洛杉磯時區跑，確認結果一樣
const newPage = async (options = {}) => {
  const page = await browser.newPage({ timezoneId: "Asia/Taipei", reducedMotion: "reduce", ...options });
  if (process.env.BAMBOOK_TEST_MIRROR) await require(process.env.BAMBOOK_TEST_MIRROR)(page);
  return page;
};
const page = await newPage();
let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + detail}`);
  if (!ok) failed++;
};
const at = (when, hash = "") => base + "?now=" + encodeURIComponent(when) + hash;
const course = "#materials=" + encodeURIComponent("測試課程");

try {
  // 1. 舊網址自動換成短網址
  await page.goto(base + "#article=" + encodeURIComponent("測試/2026-09-26-sample-article.md"));
  await page.waitForSelector(".article-body h2");
  check("舊網址換成短網址", decodeURIComponent(page.url()).endsWith("#article=sample-article"), page.url());

  // 2. 小節代號用標題文字或 {#代號}
  const ids = await page.$$eval(".article-body h2[id]", hs => hs.map(h => h.id));
  check("小節代號", JSON.stringify(ids) === JSON.stringify(["第一節", "second"]), ids.join(","));

  // 3. 每個 h2 都有 # 分享按鈕，文章有複製連結按鈕
  check("h2 有分享按鈕", await page.$$eval(".article-body h2 .heading-link", b => b.length) === ids.length);
  check("文章有複製連結按鈕", !!(await page.$("[data-copy-link]")));

  // 4. 短網址頁面轉進文章，並帶著小節
  await page.goto(base + "a/sample-article/#second");
  await page.waitForSelector(".article-body h2");
  check("短網址頁面轉進文章並帶小節", decodeURIComponent(page.url()).includes("#article=sample-article&sec=second"), page.url());

  // 5. 課程短網址
  await page.goto(base + "c/" + encodeURIComponent("測試課程") + "/");
  await page.waitForSelector(".course-view");
  check("課程短網址轉進課程頁", decodeURIComponent(page.url()).endsWith("#materials=測試課程"), page.url());

  // 6. 站內文章連結都用短網址
  await page.goto(base + "#articles");
  await page.waitForSelector("a.row");
  const hrefs = await page.$$eval("a[href^='#article=']", as => as.map(a => a.getAttribute("href")));
  check("站內文章連結都是短網址", hrefs.length > 0 && hrefs.every(h => !h.includes("%2F") && !h.endsWith(".md")), hrefs.slice(0, 3).join(" "));

  // 7. 首頁焦點：進行中的研討放最上面，其他近期研討列在下面（不重複焦點）
  await page.goto(at("2027-02-24T19:00"));
  await page.waitForSelector("#hero-slot:not(.is-loading)");
  const heroOf = p => p.$eval("#hero-slot", h => ({ eyebrow: h.querySelector(".hero-eyebrow")?.textContent || "", topic: h.querySelector(".hero-topic")?.textContent || "", when: h.querySelector(".hero-when")?.textContent || "" }));
  const hero = await heroOf(page);
  check("焦點是進行中的研討", hero.eyebrow === "進行中・到 20:30" && hero.topic === "主題一", JSON.stringify(hero));
  const others = await page.$$eval("#week-slot .week-item .date-col b", bs => bs.map(b => b.textContent));
  check("其他近期研討不重複焦點", JSON.stringify(others) === JSON.stringify(["3/3"]), JSON.stringify(others));

  // 8. 研討剛結束：焦點換成下一場，剛結束的（拿解答用）留在下面
  await page.goto(at("2027-02-25T12:00"));
  await page.waitForSelector("#hero-slot:not(.is-loading)");
  const next = await page.$eval("#hero-slot", h => h.querySelector(".hero-eyebrow").textContent + "|" + h.querySelector(".hero-topic").textContent);
  check("焦點換成下一場", next === "下一場研討・還有 6 天|主題二", next);
  check("剛結束的留在下面", (await page.$$eval("#week-slot .week-item.is-past", x => x.length)) === 1);
  const courseRows = await page.$$eval("#home-courses .plain-row", rows => rows.map(r => r.textContent));
  check("課程列寫下次研討或哪個學期已結束", JSON.stringify(courseRows) === JSON.stringify(["已結束課程115-1 研討已結束", "測試課程下次：3/3 週三・主題二"]), JSON.stringify(courseRows));

  // 9. 完全沒有研討時：焦點顯示網站名稱，其他近期研討隱藏
  await page.goto(at("2027-06-01T12:00"));
  await page.waitForSelector("#hero-slot:not(.is-loading)");
  check("沒有研討時顯示網站名稱", await page.$eval("#hero-slot", h => !!h.querySelector(".hero-title")));
  check("沒有研討時隱藏其他近期研討", await page.$eval("#week-slot", el => el.hidden));

  // 10. 課程頁時間軸：只露出目前與下一次；之前的收在「已結束」、之後的收在「之後」
  await page.goto(at("2027-02-25T12:00", course));
  await page.waitForSelector(".tl-session.is-next");
  const shown = await page.$$eval(".tl-wrap > .tl .tl-session .tl-head b", bs => bs.map(b => b.textContent));
  check("只露出目前與下一次", JSON.stringify(shown) === JSON.stringify(["3/3 週三", "3/10 週三"]), JSON.stringify(shown));
  check("之前的收在「已結束」", (await page.$eval(".tl-fold.is-before .tl-fold-label", t => t.firstChild.textContent)) === "2 次研討");
  check("之後的收在「之後」", (await page.$eval(".tl-fold.is-after .tl-fold-label", t => t.firstChild.textContent)) === "2 次研討");
  check("目前主題用 accent", (await page.$eval(".tl-wrap > .tl .tl-topic", t => t.classList.contains("is-current") && t.querySelector(".tl-topic-name").textContent)) === "主題二");
  check("同主題連續的研討只寫一次主題", (await page.$$eval(".tl-wrap > .tl .tl-topic", t => t.length)) === 1);
  check("主題說明只寫在目前那一次", JSON.stringify(await page.$$eval(".tl-desc", d => d.map(x => x.textContent))) === JSON.stringify(["主題二的說明"]));
  check("講義用 PDF 連結樣式", (await page.$$eval(".tl-wrap > .tl .file-links a.resource-document-link svg", a => a.length)) >= 2);
  const groups = await page.$$eval(".tl-session.is-next .file-group", gs => gs.map(g => g.querySelector(".file-group-label").textContent + ":" + [...g.querySelectorAll("a")].map(a => a.textContent).join("/")));
  check("Handout 成一組、分填空與解答", JSON.stringify(groups) === JSON.stringify(["Handout:填空/解答"]), JSON.stringify(groups));

  // 11. 研討當晚：小考題目在開始時出現、解答在下課那一分鐘出現
  const quizRow = () => page.$$eval(".tl-session", rows => {
    const r = rows.find(x => x.querySelector(".tl-head b").textContent.startsWith("2/24"));
    return { links: [...r.querySelectorAll(".file-links a")].map(a => a.textContent).join("/"), pending: [...r.querySelectorAll(".file-pending")].map(p => p.textContent).join("/") };
  });
  const quizAt = async when => { await page.goto(at(when, course)); await page.waitForSelector(".tl-session.is-next"); return quizRow(); };
  check("開始前一分鐘：題目、解答都是灰字", JSON.stringify(await quizAt("2027-02-24T18:29")) === JSON.stringify({ links: "", pending: "題目18:30後/解答20:30後" }));
  check("開始那一分鐘：題目可下載", JSON.stringify(await quizAt("2027-02-24T18:30")) === JSON.stringify({ links: "題目", pending: "解答20:30後" }));
  const liveShown = await page.$$eval(".tl-wrap > .tl .tl-session .tl-head b", bs => bs.map(b => b.textContent));
  check("進行中那次與下一次露出", JSON.stringify(liveShown) === JSON.stringify(["2/24 週三", "3/3 週三"]), JSON.stringify(liveShown));
  check("下課那一分鐘：解答可下載", JSON.stringify(await quizAt("2027-02-24T20:30")) === JSON.stringify({ links: "題目/解答", pending: "" }));

  // 12. 點「已結束」會展開；小考檔案還沒放上
  await page.goto(at("2027-02-25T12:00", course));
  await page.waitForSelector(".tl-fold summary");
  await page.click(".tl-fold.is-before summary");
  await page.waitForTimeout(400);
  check("點「已結束」會列出之前的研討", await page.$eval(".tl-fold.is-before", d => d.open && d.querySelectorAll(".tl-session").length === 2));
  await page.goto(at("2027-03-20T12:00", course));
  await page.waitForSelector(".tl-session.is-next");
  check("小考檔案還沒放上", (await page.$eval(".tl-session.is-next", r => r.querySelector(".file-locked")?.textContent)) === "尚未放上");

  // 12b. 手機寬度：小考「題目／解答」換行時，第二行對齊第一個項目，不會跑到 QUIZ 標籤底下
  const phone = await newPage({ viewport: { width: 375, height: 812 } });
  await phone.goto(at("2027-03-09T12:00", course));
  await phone.waitForSelector(".tl-session.is-next .file-group");
  const misaligned = await phone.$$eval(".file-group", gs => gs.flatMap(g => {
    const label = g.querySelector(".file-group-label").getBoundingClientRect();
    return [...g.querySelectorAll(".file-group-items > *")]
      .filter(it => it.getBoundingClientRect().left < label.right)
      .map(it => it.textContent);
  }));
  const unwrapped = await phone.$$eval(".file-group", gs => gs.filter(g => !g.querySelector(".file-group-items")).length);
  check("手機上檔案連結換行仍對齊", !misaligned.length && !unwrapped, JSON.stringify({ misaligned, unwrapped }));
  await phone.close();

  // 12c. 其他學期：目前學期的時間軸下方，每學期一列；點開列出那學期的研討，講義是那學期自己的檔案
  await page.goto(at("2027-02-25T12:00", course));
  await page.waitForSelector(".tl-session.is-next");
  const semesterRows = await page.$$eval(".semester-list > .is-semester > summary", rows => rows.map(r => r.textContent.replace(/\s+/g, " ").trim()));
  check("其他學期收成一列", JSON.stringify(semesterRows) === JSON.stringify(["115-1 2 次研討9/9 – 9/16"]), JSON.stringify(semesterRows));
  check("其他學期那一列的說明", (await page.$eval(".semester-list summary", s => s.getAttribute("aria-label"))) === "115-1｜2 次研討 9/9 – 9/16");
  await page.click(".semester-list summary");
  await page.waitForTimeout(400);
  const oldFiles = await page.$$eval(".semester-list .is-semester[open] .file-links a", as => as.map(a => decodeURIComponent(a.getAttribute("href"))));
  check("點開其他學期列出那學期的研討與檔案", (await page.$$eval(".semester-list .tl-session", r => r.length)) === 2
    && oldFiles.length === 2 && oldFiles.every(href => href.includes("/1151/handout/")), JSON.stringify(oldFiles));
  check("目前學期的講義是這學期的檔案", (await page.$$eval(".tl-wrap:not(.semester-list) .file-links a", as => as.map(a => decodeURIComponent(a.getAttribute("href")))))
    .every(href => href.includes("/1152/handout/")));
  check("其他學期展開後沒有第二層收合", (await page.$$eval(".semester-list details details", d => d.length)) === 0);
  const endedCourse = "#materials=" + encodeURIComponent("已結束課程");
  await page.goto(at("2026-09-05T12:00", endedCourse));
  await page.waitForSelector(".tl-session.is-next");
  check("只有一個學期、還沒結束時不顯示其他學期", !(await page.$(".semester-list")));

  // 12d. 整個學期都結束：跟以前的學期一樣收成一列，不再露出最後幾次
  const semesterRowsNow = () => page.$$eval(".semester-list > .is-semester > summary .tl-fold-name", names => names.map(n => n.textContent));
  await page.goto(at("2026-09-16T20:30", endedCourse));
  await page.waitForSelector(".tl-session.is-next");
  check("最後一次下課前仍展開", !(await page.$(".semester-list")));
  await page.goto(at("2026-09-16T20:31", endedCourse));
  await page.waitForSelector(".semester-list");
  check("學期全部結束後收成一列", JSON.stringify(await semesterRowsNow()) === JSON.stringify(["115-1"])
    && (await page.$$eval(".tl-wrap:not(.semester-list)", w => w.length)) === 0 && (await page.$$eval(".semester-list details[open]", d => d.length)) === 0);
  await page.goto(at("2027-06-01T12:00", course));
  await page.waitForSelector(".semester-list");
  check("全部結束時每學期一列、新的在上面", JSON.stringify(await semesterRowsNow()) === JSON.stringify(["115-2", "115-1"]));

  // 12e. 封存的課程：不出現在首頁、選單、頁尾，教材頁最下面才有，網址仍可用
  await page.goto(at("2027-02-25T12:00"));
  await page.waitForSelector("#hero-slot:not(.is-loading)");
  const everywhere = await page.evaluate(() => [...document.querySelectorAll("#home-courses, [data-material-menu], [data-footer-sitemap]")].map(el => el.textContent).join("|"));
  check("封存的課程不在首頁、選單、頁尾", !everywhere.includes("封存課程") && everywhere.includes("測試課程"), everywhere);
  await page.goto(base + "#materials");
  await page.waitForSelector(".row-list");
  const materialsPage = await page.evaluate(() => ({
    listed: [...document.querySelectorAll(".page-heading + .row-list .row-title")].map(t => t.textContent),
    archived: [...document.querySelectorAll(".archived-courses .row-title")].map(t => t.textContent),
    heading: document.querySelector(".archived-courses h2")?.textContent,
    intro: document.querySelector(".page-heading p:not(.eyebrow)")?.textContent,
    descs: [...document.querySelectorAll(".row-desc")].map(d => d.textContent),
  }));
  check("封存的課程在教材頁最下面", JSON.stringify(materialsPage) === JSON.stringify({
    listed: ["已結束課程", "測試課程"], archived: ["封存課程"], heading: "以前的課程", intro: "測試教材說明。",
    descs: ["測試課程的介紹。", "封存課程的介紹。"],
  }), JSON.stringify(materialsPage));
  await page.goto(at("2027-02-25T12:00", "#materials=" + encodeURIComponent("封存課程")));
  await page.waitForSelector(".tl-wrap");
  check("封存的課程網址仍可用", (await page.$eval(".course-heading h1", h => h.textContent)) === "封存課程");

  // 12e. 不列出（unlisted）的文章與工具：不在清單，但網址可以打開
  await page.goto(base + "#articles");
  await page.waitForSelector("a.row");
  check("不列出的文章不在文章清單", !(await page.evaluate(() => document.body.innerText.includes("不列出的文章"))));
  await page.goto(base + "#article=hidden-article");
  await page.waitForSelector(".article-body");
  check("不列出的文章網址可以打開", (await page.$eval(".article-header h1", h => h.textContent)) === "不列出的文章");
  check("文章標題、日期、tags 來自索引", (await page.$eval(".tag-list", t => t.textContent)) === "測試課程");
  await page.goto(base + "#tools");
  await page.waitForSelector(".row-list");
  check("不列出的工具不在工具清單", !(await page.evaluate(() => document.body.innerText.includes("不列出的工具"))));
  check("工具頁說明來自 site.json", (await page.$eval(".page-heading p:not(.eyebrow)", p => p.textContent)) === "測試工具說明。");

  // 12f. 網站文字來自 site.json：{courses} 換成課程名稱、{email} 換成信箱連結
  const footer = await page.evaluate(() => ({
    about: document.querySelector(".footer-about").textContent,
    copyright: document.querySelector("[data-site-text=copyright]").textContent,
    email: document.querySelector("[data-site-email]").getAttribute("href"),
    disclaimer: [...document.querySelectorAll(".legal-disclaimer p")].map(p => p.innerHTML),
  }));
  check("頁尾文字來自 site.json", JSON.stringify(footer) === JSON.stringify({
    about: "已結束課程與測試課程的測試網站。", copyright: "© 測試", email: "mailto:test@example.com",
    disclaimer: ["測試聲明，給已結束課程與測試課程。", '有問題寫信到 <a href="mailto:test@example.com">test@example.com</a>。'],
  }), JSON.stringify(footer));
  await page.goto(at("2027-06-01T12:00"));
  await page.waitForSelector("#hero-slot:not(.is-loading)");
  check("沒有研討時首頁顯示網站介紹", (await page.$eval(".hero-intro", p => p.textContent)) === "已結束課程與測試課程的測試網站。");

  // 13. 沒手動選過時，深淺色跟隨系統
  const darkPage = await newPage({ colorScheme: "dark" });
  await darkPage.goto(base);
  check("深色跟隨系統", await darkPage.evaluate(() => document.documentElement.dataset.theme) === "dark");
  await darkPage.close();

  // 14. 研討時間一律是台灣時間：電腦設在洛杉磯，在同一個時刻（台灣 2/24 19:00 = UTC 11:00）看到一樣的內容
  const abroad = await newPage({ timezoneId: "America/Los_Angeles" });
  await abroad.goto(at("2027-02-24T11:00:00Z"));
  await abroad.waitForSelector("#hero-slot:not(.is-loading)");
  const heroAbroad = await heroOf(abroad);
  check("在其他時區看到的研討時間一樣", JSON.stringify(heroAbroad) === JSON.stringify(hero), JSON.stringify(heroAbroad));
  await abroad.close();
} catch (error) {
  console.log("FAIL  測試中斷：" + (error?.stack || error));
  failed++;
} finally {
  await browser.close();
  await server.close();
}
console.log(failed ? `\n${failed} 項失敗` : "\n全部通過");
process.exit(failed ? 1 : 0);
