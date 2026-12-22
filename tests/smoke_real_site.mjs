// 真實資料的冒煙測試（Playwright）：首頁、教材、每個課程頁、文章列表、每篇文章、工具列表、每個工具頁
// 都打得開，沒有 console 錯誤、沒有執行錯誤、站內檔案沒有 404。不檢查內容細節（那是 test_site_routes.mjs 的事）。
//   node tests/smoke_real_site.mjs
import { createRequire } from "module";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { startServer } from "./lib/serve.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(readFileSync(new URL("../site-manifest.json", import.meta.url), "utf8"));

const server = await startServer({ root: ROOT });
const browser = await chromium.launch();
const context = await browser.newContext({ timezoneId: "Asia/Taipei", reducedMotion: "reduce" });
let failed = 0;

const pages = [
  ["首頁", "", "#hero-slot:not(.is-loading)"],
  ["教材", "#materials", ".row-list"],
  ...Object.keys(manifest.materials || {}).map(name => [`課程：${name}`, "#materials=" + encodeURIComponent(name), ".course-view"]),
  ["文章列表", "#articles", "a.row"],
  ...(manifest.articles || []).map(a => [`文章：${a.title}`, "#article=" + encodeURIComponent(a.slug), ".article-body"]),
  ["工具列表", "#tools", ".row-list"],
  ...(manifest.entries || []).map(e => [`工具：${e.title}`, String(e.path || "").replace(/^\/+/, ""), "body"]),
];

for (const [name, path, ready] of pages) {
  const page = await context.newPage();
  if (process.env.BAMBOOK_TEST_MIRROR) await require(process.env.BAMBOOK_TEST_MIRROR)(page);
  const problems = [];
  page.on("console", message => { if (message.type() === "error") problems.push("console：" + message.text()); });
  page.on("pageerror", error => problems.push("執行錯誤：" + error.message));
  page.on("response", response => {
    if (response.url().startsWith(server.url) && response.status() >= 400) problems.push(`${response.status()}：${decodeURIComponent(response.url().slice(server.url.length))}`);
  });
  try {
    await page.goto(server.url + path, { waitUntil: "load" });
    await page.waitForSelector(ready, { timeout: 15000 });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  } catch (error) {
    problems.push("打不開：" + error.message.split("\n")[0]);
  }
  console.log(`${problems.length ? "FAIL" : "PASS"}  ${name}${problems.length ? "\n        " + problems.join("\n        ") : ""}`);
  if (problems.length) failed++;
  await page.close();
}

// 每個講義、小考、課本、投影片、練習檔案與站內練習連結都打得開（站內的 404 也算失敗）
const files = Object.values(manifest.materials || {}).flatMap(course => [
  ...(course.semesters || []).flatMap(semester => [
    semester.schedule,
    ...(semester.handouts || []).flatMap(h => [h.blank, h.sol]),
    ...(semester.quizzes || []).flatMap(q => [q.problem, q.solution]),
  ]),
  ...(course.textbooks || []).map(t => t.path),
  ...(course.slides || []).flatMap(g => g.files.map(f => f.path)),
  ...["exams", "midterm_answers", "final_answers", "other_answers"].flatMap(k => (course.practice?.[k] || []).map(f => f.path)),
  ...(course.practice?.links || []).map(l => l.url).filter(url => !/^[a-z][a-z0-9+.-]*:/i.test(url)),
]).filter(Boolean);
const broken = [];
for (const path of files) {
  const response = await fetch(server.url + path.split("/").map(encodeURIComponent).join("/"), { method: "HEAD" });
  if (!response.ok) broken.push(`${response.status}：${path}`);
}
console.log(`${broken.length ? "FAIL" : "PASS"}  ${files.length} 個檔案與站內連結都打得開${broken.length ? "\n        " + broken.join("\n        ") : ""}`);
if (broken.length) failed++;

await browser.close();
await server.close();
console.log(failed ? `\n${failed} 項有問題` : `\n${pages.length} 頁與 ${files.length} 個檔案全部正常`);
process.exit(failed ? 1 : 0);
