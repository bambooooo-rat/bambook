// 學期曆頁面：表單 ↔ 課表資料（存在這個瀏覽器）、即時 SVG 預覽、下載 PDF、匯入／匯出 JSON。
// 版面座標全部來自 layout.js；SVG 預覽與 PDF 用同一份座標，所以兩者長得一樣。
import { buildLayout, mondayOf, PAGE_W, PAGE_H, LINE_GRAY, LINE_WIDTH } from "./layout.js";

const FONT_URL = "fonts/jf-openhuninn-2.1.ttf";
const FONT_FAMILY = "SemesterCalendarFont";
const STORAGE_KEY = "bambook-semester-calendar";
const DAY_NAMES = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"];

const $ = id => document.getElementById(id);
const els = {
  code: $("semester-code"), start: $("start-date"), weeks: $("weeks"), days: $("days"),
  hint: $("monday-hint"), preview: $("preview"), status: $("status"),
  pdf: $("download-pdf"), exportJson: $("export-json"), importJson: $("import-json"), importFile: $("import-file"),
};

let fontBytes = null;
let measure = null;

// ---------------------------------------------------------------------------
// 資料
// ---------------------------------------------------------------------------
function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function emptyData() {
  return { semester_code: "", start_date: isoDate(new Date()), weeks: 16, columns: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] } };
}

// 匯入或讀回的資料先整理成固定格式；格式不對回傳 null
function normalise(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!mondayOf(raw.start_date)) return null;
  const weeks = parseInt(raw.weeks, 10);
  if (!(weeks >= 1)) return null;
  const columns = {};
  for (let wd = 1; wd <= 7; wd++) {
    const list = raw.columns && raw.columns[String(wd)];
    columns[String(wd)] = Array.isArray(list) ? list.map(c => String(c).trim()).filter(Boolean) : [];
  }
  return { semester_code: String(raw.semester_code || "").trim(), start_date: raw.start_date, weeks, columns };
}

function load() {
  try {
    const saved = normalise(JSON.parse(localStorage.getItem(STORAGE_KEY)));
    if (saved) return saved;
  } catch (error) {}
  return emptyData();
}

function save(data) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (error) {}
}

function readForm() {
  const columns = {};
  els.days.querySelectorAll("textarea").forEach((ta, i) => {
    columns[String(i + 1)] = ta.value.split("\n").map(s => s.trim()).filter(Boolean);
  });
  return { semester_code: els.code.value.trim(), start_date: els.start.value, weeks: parseInt(els.weeks.value, 10), columns };
}

function fillForm(data) {
  els.code.value = data.semester_code;
  els.start.value = data.start_date;
  els.weeks.value = data.weeks;
  els.days.querySelectorAll("textarea").forEach((ta, i) => { ta.value = (data.columns[String(i + 1)] || []).join("\n"); });
}

// ---------------------------------------------------------------------------
// 畫面
// ---------------------------------------------------------------------------
function buildDayEditors() {
  els.days.innerHTML = DAY_NAMES.map((name, i) =>
    `<label>${name}<textarea data-weekday="${i + 1}" rows="4" spellcheck="false" placeholder="一行一門課"></textarea></label>`).join("");
}

function setStatus(message, isError = false) {
  els.status.textContent = message;
  els.status.classList.toggle("is-error", isError);
}

function showMonday(data) {
  const monday = mondayOf(data.start_date);
  // 開學日可以是第一週的任何一天，學期曆從那一週的星期一開始畫
  els.hint.textContent = monday ? `從 ${monday.getUTCMonth() + 1}/${monday.getUTCDate()}（週一）那週開始` : "選開學那週的任何一天";
}

const escapeXML = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const rgb255 = c => `rgb(${c.map(v => Math.round(v * 255)).join(",")})`;
const f2 = v => Math.round(v * 100) / 100;

// 文字的對齊點 → 左緣 x（PDF 與 SVG 都從左緣畫，兩邊才會一致）
function leftX(t) {
  const w = measure(t.text, t.size);
  return t.align === "center" ? t.x - w / 2 : t.align === "right" ? t.x - w : t.x;
}

function renderSVG(layout) {
  const path = layout.lines.map(([x1, y1, x2, y2]) => `M${f2(x1)} ${f2(y1)}L${f2(x2)} ${f2(y2)}`).join("");
  const texts = layout.texts.map(t =>
    `<text x="${f2(leftX(t))}" y="${f2(t.y)}" font-size="${f2(t.size)}" fill="${rgb255(t.color)}">${escapeXML(t.text)}</text>`).join("");
  return `<svg viewBox="0 0 ${f2(PAGE_W)} ${f2(PAGE_H)}" role="img" aria-label="學期曆預覽" font-family="${FONT_FAMILY}">`
    + `<rect width="100%" height="100%" fill="#fff"/>`
    + `<path d="${path}" stroke="${rgb255(LINE_GRAY)}" stroke-width="${LINE_WIDTH}" fill="none"/>${texts}</svg>`;
}

function update() {
  const data = readForm();
  showMonday(data);
  const valid = normalise(data);
  if (valid) save(valid);
  if (!measure) return;
  if (!valid) {
    els.preview.innerHTML = `<div class="paper-empty">${mondayOf(data.start_date) ? "週數至少要 1 週" : "選好開學日就會出現預覽"}</div>`;
    els.pdf.disabled = true;
    return;
  }
  els.preview.innerHTML = renderSVG(buildLayout(valid, measure));
  els.pdf.disabled = false;
}

// ---------------------------------------------------------------------------
// 字型、PDF、檔案
// ---------------------------------------------------------------------------
async function loadFont() {
  const response = await fetch(FONT_URL);
  if (!response.ok) throw new Error(`font ${FONT_URL}: HTTP ${response.status}`); // 只寫進 console，畫面上顯示的是通用提示
  fontBytes = new Uint8Array(await response.arrayBuffer());
  const face = window.fontkit.create(fontBytes);
  const cache = new Map();
  // 跟 reportlab 一樣：每個字的前進寬度加總，不做字距調整；缺字用 .notdef 的寬度
  const charWidth = ch => {
    if (!cache.has(ch)) cache.set(ch, (face.glyphForCodePoint(ch.codePointAt(0)).advanceWidth * 1000) / face.unitsPerEm);
    return cache.get(ch);
  };
  measure = (text, size) => {
    let total = 0;
    for (const ch of text) total += charWidth(ch);
    return (total * size) / 1000;
  };
  const fontFace = new FontFace(FONT_FAMILY, fontBytes);
  document.fonts.add(await fontFace.load());
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function makePDF(data) {
  const { PDFDocument, rgb } = window.PDFLib;
  const layout = buildLayout(data, measure);
  const doc = await PDFDocument.create();
  doc.registerFontkit(window.fontkit);
  // 嵌入整套字型：pdf-lib 1.17.1＋fontkit 1.1.1 對這套字型做子集時會漏字（數字 2–9、英文字母畫不出來，
  // 2026-11-30 用 pdf.js 轉圖確認過），PDF 會大一些，但每個字都正確。
  const font = await doc.embedFont(fontBytes, { subset: false });
  doc.setTitle(data.semester_code ? `${data.semester_code} 學期曆` : "學期曆");
  const page = doc.addPage([PAGE_W, PAGE_H]);
  const lineColor = rgb(...LINE_GRAY);
  for (const [x1, y1, x2, y2] of layout.lines) {
    page.drawLine({ start: { x: x1, y: PAGE_H - y1 }, end: { x: x2, y: PAGE_H - y2 }, thickness: LINE_WIDTH, color: lineColor });
  }
  for (const t of layout.texts) {
    page.drawText(t.text, { x: leftX(t), y: PAGE_H - t.y, size: t.size, font, color: rgb(...t.color) });
  }
  return doc.save();
}

async function onDownloadPDF() {
  const data = normalise(readForm());
  if (!data) return;
  els.pdf.disabled = true;
  setStatus("正在產生 PDF…");
  try {
    const bytes = await makePDF(data);
    downloadBlob(new Blob([bytes], { type: "application/pdf" }), `${data.semester_code || ""}學期曆.pdf`);
    setStatus("PDF 已下載");
  } catch (error) {
    setStatus("PDF 沒有產生出來，請重新整理頁面再試一次。", true);
  } finally {
    els.pdf.disabled = false;
  }
}

function onExport() {
  const data = normalise(readForm());
  if (!data) return setStatus("先選好開學日和週數，才能備份。", true);
  // 備份檔跟 semister-schedule 的 schedule_data.json 同一種格式，兩邊可以互相讀
  downloadBlob(new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" }), `${data.semester_code || ""}學期曆備份.json`);
  setStatus("課表已備份");
}

async function onImport() {
  const file = els.importFile.files[0];
  els.importFile.value = "";
  if (!file) return;
  try {
    const data = normalise(JSON.parse(await file.text()));
    if (!data) throw new Error("格式不對");
    fillForm(data);
    update();
    setStatus("已讀入備份");
  } catch (error) {
    setStatus(`${file.name} 不是學期曆的備份檔，請選「備份課表」存下的檔案。`, true);
  }
}

// ---------------------------------------------------------------------------
buildDayEditors();
fillForm(load());
showMonday(readForm());
document.querySelector("main").addEventListener("input", update);
els.pdf.addEventListener("click", onDownloadPDF);
els.exportJson.addEventListener("click", onExport);
els.importJson.addEventListener("click", () => els.importFile.click());
els.importFile.addEventListener("change", onImport);

loadFont().then(update).catch(error => {
  console.error(error);
  els.preview.innerHTML = `<div class="paper-empty">預覽沒有載入，請重新整理頁面。</div>`;
});
