// 截圖比對（只在同一台電腦上比，不放進 CI）：改程式前後各拍一次，逐像素比較，確認畫面沒變。
//
//   node tests/screenshots.mjs capture <輸出資料夾> [網站資料夾]
//     網站資料夾預設是 repo 本身；可以指定一份改動前的副本（例如 git worktree）。
//   node tests/screenshots.mjs compare <改動前的資料夾> <改動後的資料夾>
//     每張圖逐像素比較，列出不一樣的圖與差異範圍；全部一樣時結束碼 0。
//   BAMBOOK_SHOTS_FIXTURE=1：改拍 tests/fixtures/site 的假網站（兩個學期、封存的課），時間換成假網站的研討。
//
// 每張圖旁邊另存 <名稱>.styles.json：每個元素（含 ::before、::after）最後算出來的全部樣式的雜湊。
// 合併 CSS 這類「畫面應該完全不變」的改動，compare 也會比這個，抓得到截圖看不到的差異（例如沒展開的內容）。
// 課程頁另外拍一張把所有收合都打開的（<名稱>-open）。
//
// 拍的組合：手機（iPhone 13）／桌面 × 淺色／深色 × 研討前／中／後，頁面是首頁、教材、每個課程頁；
// 文章列表、第一篇文章、工具列表跟時間無關，只在「研討中」拍一次。用的是真實資料，所以兩次要用同一份資料拍。
import { createRequire } from "module";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join, resolve } from "path";
import { fileURLToPath } from "url";
import { startServer } from "./lib/serve.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const [mode, first, second] = process.argv.slice(2);

const VIEWPORTS = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 800 } },
};
const SCHEMES = ["light", "dark"];
// 微積分乙 2026-11-25 18:30–20:30 那次的前、中、後
const FIXTURE = Boolean(process.env.BAMBOOK_SHOTS_FIXTURE);
const TIMES = FIXTURE
  // 假網站：測試課程 2/24 18:30–20:30 那次的前、中、後
  ? { before: "2027-02-24T18:00", during: "2027-02-24T19:00", after: "2027-02-24T20:31" }
  : { before: "2026-11-25T18:00", during: "2026-11-25T19:00", after: "2026-11-25T20:31" };

// 每個元素（含 ::before、::after）全部計算後樣式的 FNV 雜湊，鍵是元素在樹裡的位置
function styleFingerprint() {
  const hash = text => { let x = 2166136261; for (let i = 0; i < text.length; i++) { x ^= text.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36); };
  const out = {};
  const walk = (el, path) => {
    for (const pseudo of ["", "::before", "::after"]) {
      const cs = getComputedStyle(el, pseudo || null);
      // 屬性名稱排序：自訂屬性（--x）的列出順序每次載入可能不同
      let text = "";
      for (const name of [...cs].sort()) text += name + ":" + cs.getPropertyValue(name) + ";";
      out[path + pseudo] = hash(text);
    }
    [...el.children].forEach((child, i) => {
      const cls = typeof child.className === "string" && child.className.trim() ? "." + child.className.trim().split(/\s+/).join(".") : "";
      walk(child, `${path}>${child.tagName.toLowerCase()}${cls}:${i}`);
    });
  };
  walk(document.documentElement, "html");
  return out;
}

async function capture(outDir, siteDir) {
  const root = siteDir ? resolve(siteDir) : fileURLToPath(new URL("..", import.meta.url));
  const overlay = FIXTURE ? join(root, "tests", "fixtures", "site") : undefined;
  const manifest = JSON.parse(readFileSync(join(overlay || root, "site-manifest.json"), "utf8"));
  const courses = Object.keys(manifest.materials || {});
  const timed = [["home", ""], ["materials", "#materials"], ...courses.map((name, i) => [`course${i + 1}`, "#materials=" + encodeURIComponent(name)])];
  const untimed = [["articles", "#articles"], ["article", "#article=" + encodeURIComponent(manifest.articles?.[0]?.slug || "")], ["tools", "#tools"]];
  mkdirSync(outDir, { recursive: true });
  const server = await startServer({ root, overlay: overlay && overlay + "/" });
  const browser = await chromium.launch();
  let count = 0;
  // 裝置 × 深淺色四種組合各開一個獨立的 context，同時拍
  await Promise.all(Object.entries(VIEWPORTS).flatMap(([device, deviceOptions]) => SCHEMES.map(async scheme => {
      const context = await browser.newContext({ ...deviceOptions, colorScheme: scheme, timezoneId: "Asia/Taipei", reducedMotion: "reduce", locale: "zh-TW" });
      const page = await context.newPage();
      if (process.env.BAMBOOK_TEST_MIRROR) await require(process.env.BAMBOOK_TEST_MIRROR)(page);
      const shots = [
        ...Object.entries(TIMES).flatMap(([when, time]) => timed.map(([name, hash]) => [`${name}-${when}`, time, hash])),
        ...untimed.map(([name, hash]) => [name, TIMES.during, hash]),
      ];
      for (const [name, time, hash] of shots) {
        await page.goto("about:blank");
        await page.goto(`${server.url}?now=${encodeURIComponent(time)}${hash}`, { waitUntil: "load" });
        await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
        await page.waitForFunction(() => !document.querySelector(".is-loading") && !/正在載入/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        const shoot = async suffix => {
          const file = join(outDir, `${device}-${scheme}-${name}${suffix}`);
          await page.screenshot({ path: file + ".png", fullPage: true, animations: "disabled", caret: "hide" });
          writeFileSync(file + ".styles.json", JSON.stringify(await page.evaluate(styleFingerprint)));
          count++;
        };
        await shoot("");
        if (name.startsWith("course")) {
          await page.evaluate(() => document.querySelectorAll("details").forEach(d => { d.open = true; }));
          await page.waitForTimeout(300);
          await shoot("-open");
        }
      }
      await context.close();
  })));
  await browser.close();
  await server.close();
  console.log(`拍了 ${count} 張，存在 ${resolve(outDir)}`);
}

async function compare(beforeDir, afterDir) {
  const before = readdirSync(beforeDir).filter(f => f.endsWith(".png")).sort();
  const after = new Set(readdirSync(afterDir).filter(f => f.endsWith(".png")));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const problems = [];
  for (const name of before) {
    if (!after.has(name)) { problems.push(`${name}：改動後沒有這張`); continue; }
    after.delete(name);
    const a = readFileSync(join(beforeDir, name)), b = readFileSync(join(afterDir, name));
    if (a.equals(b)) continue;
    const diff = await page.evaluate(async ([x, y]) => {
      const load = async b64 => {
        const bitmap = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        return { w: bitmap.width, h: bitmap.height, data: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data };
      };
      const [p, q] = [await load(x), await load(y)];
      if (p.w !== q.w || p.h !== q.h) return { size: `${p.w}×${p.h} → ${q.w}×${q.h}` };
      let count = 0, minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
      for (let i = 0; i < p.data.length; i += 4) {
        if (p.data[i] !== q.data[i] || p.data[i + 1] !== q.data[i + 1] || p.data[i + 2] !== q.data[i + 2] || p.data[i + 3] !== q.data[i + 3]) {
          const px = (i / 4) % p.w, py = Math.floor(i / 4 / p.w);
          count++; minX = Math.min(minX, px); minY = Math.min(minY, py); maxX = Math.max(maxX, px); maxY = Math.max(maxY, py);
        }
      }
      return count ? { count, box: `x ${minX}–${maxX}, y ${minY}–${maxY}` } : null;
    }, [a.toString("base64"), b.toString("base64")]);
    if (diff) problems.push(`${name}：${diff.size ? "尺寸不同 " + diff.size : `${diff.count} 個像素不同（${diff.box}）`}`);
  }
  for (const name of after) problems.push(`${name}：改動前沒有這張`);
  for (const name of readdirSync(beforeDir).filter(f => f.endsWith(".styles.json")).sort()) {
    let b;
    try { b = JSON.parse(readFileSync(join(afterDir, name), "utf8")); } catch { problems.push(`${name}：改動後沒有樣式紀錄`); continue; }
    const a = JSON.parse(readFileSync(join(beforeDir, name), "utf8"));
    const changed = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key => a[key] !== b[key]);
    if (changed.length) problems.push(`${name}：${changed.length} 個元素的樣式不同，例如\n        ${changed.slice(0, 5).join("\n        ")}`);
  }
  await browser.close();
  console.log(problems.length ? problems.join("\n") + `\n\n${problems.length} 項不一樣` : `${before.length} 張逐像素相同，每個元素的樣式也相同`);
  process.exit(problems.length ? 1 : 0);
}

if (mode === "capture" && first) await capture(first, second);
else if (mode === "compare" && first && second) await compare(first, second);
else {
  console.log("用法：node tests/screenshots.mjs capture <輸出資料夾> [網站資料夾]\n      node tests/screenshots.mjs compare <改動前> <改動後>");
  process.exit(2);
}
