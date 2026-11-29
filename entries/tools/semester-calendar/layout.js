// 學期曆的版面計算：輸入課表，算出每一條線、每一段文字的座標。不畫圖、不依賴任何套件。
//
// 這是 X:\30_academics\師大課表\semister-schedule\pdf_builder.py（Python 標準答案）的逐行移植，
// 規則與理由寫在那個檔案的開頭；改這裡之前先改 Python 版，再用 export_layout_fixture.py
// 重新產生 tests/fixtures/semester-calendar.json，tests/test_semester_calendar.py 會逐項比對。
//
// 座標一律「從頁面頂端往下量」（單位 pt），跟 Python 版內部一致；畫 PDF 時才換成從底部往上量。
// 文字的 x 是對齊點：align = "left" 時是左緣、"center" 是中心、"right" 是右緣；y 是基線。

export const PAGE_W = 841.8897637795277; // A4 橫向
export const PAGE_H = 595.2755905511812;

const X_LEFT = 77.9;
const X_RIGHT = 787.1;
const MARGIN_BOTTOM = 28.4;
const GRID_TOP = 62.1;
const GRID_BOTTOM = PAGE_H - MARGIN_BOTTOM;

const TEXT_BLACK = [0, 0, 0];
const TEXT_GRAY = [0.667, 0.667, 0.667];
export const LINE_GRAY = [0.667, 0.667, 0.667];
export const LINE_WIDTH = 0.5;
const TICK_LEN = 11.34;

const TITLE_SIZE = 12;
const WEEKDAY_LABEL_SIZE = 12;
const COURSE_NAME_SIZE = 12;
const COURSE_NAME_MIN_SIZE = 7;
const WEEK_LABEL_SIZE = 10;
const DATE_NUM_SIZE = 8;

const WEEKDAY_LABELS = { 1: "週一", 2: "週二", 3: "週三", 4: "週四", 5: "週五", 6: "週六", 7: "週日" };
const WEEKEND_LABEL = "週末";

// 字寬：每個字的寬度（1/1000 em）加總，跟 reportlab 的 stringWidth 相同算法（不做字距調整）
export function widthMeasurer(widthsPer1000, defaultWidth) {
  return (text, size) => {
    let total = 0;
    for (const ch of text) total += widthsPer1000[ch] ?? defaultWidth;
    return (total * size) / 1000;
  };
}

// ---------------------------------------------------------------------------
// 日期（全部用 UTC 計算，避免時區讓日期差一天）
// ---------------------------------------------------------------------------
function parseISODate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 ? d : null;
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 86400000);
}

// 第一週的任一天 → 那一週的星期一（Date，UTC）；格式不對回傳 null
export function mondayOf(value) {
  const d = parseISODate(value);
  if (!d) return null;
  return addDays(d, -((d.getUTCDay() + 6) % 7));
}

function weekDates(startMonday, weekIndex) {
  const base = addDays(startMonday, weekIndex * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(base, i));
}

// ---------------------------------------------------------------------------
// 欄位分組
// ---------------------------------------------------------------------------
function makeGroup(kind, weekday, courses) {
  return { kind, weekday, courses, colCount: kind === "weekday" ? Math.max(1, courses.length) : 1, left: 0, right: 0 };
}

function buildGroups(columns) {
  const groups = [];
  for (let wd = 1; wd <= 5; wd++) groups.push(makeGroup("weekday", wd, [...(columns[String(wd)] || [])]));
  const sat = [...(columns["6"] || [])];
  const sun = [...(columns["7"] || [])];
  if (!sat.length && !sun.length) groups.push(makeGroup("weekend", null, []));
  else groups.push(makeGroup("weekday", 6, sat), makeGroup("weekday", 7, sun));
  return groups;
}

function layoutGroups(groups) {
  const totalCols = groups.reduce((n, g) => n + g.colCount, 0);
  const colWidth = (X_RIGHT - X_LEFT) / totalCols;
  let x = X_LEFT;
  for (const g of groups) {
    g.left = x;
    x += g.colCount * colWidth;
    g.right = x;
  }
  return colWidth;
}

const round3 = v => Math.round(v * 1000) / 1000;

function colBoundaries(groups, colWidth) {
  const all = new Set();
  const groupX = new Set();
  for (const g of groups) {
    groupX.add(round3(g.left));
    groupX.add(round3(g.right));
    for (let i = 0; i <= g.colCount; i++) all.add(round3(g.left + i * colWidth));
  }
  for (const x of groupX) all.add(x);
  return { allX: [...all].sort((a, b) => a - b), groupX };
}

// ---------------------------------------------------------------------------
// 月份分隔線（兩段式規則，見 pdf_builder.py 開頭）
// ---------------------------------------------------------------------------
function weekTransition(groups, weekIndex, startMonday) {
  const dates = weekDates(startMonday, weekIndex);
  for (const g of groups) {
    if (g.kind === "weekday") {
      if (dates[g.weekday - 1].getUTCDate() === 1) return ["split", g];
    } else {
      if (dates[5].getUTCDate() === 1) return ["split", g];
      if (dates[6].getUTCDate() === 1) return ["sunday", g];
    }
  }
  return [null, null];
}

function boundaryFullRanges(groups, k, weeks, startMonday) {
  const ranges = [];
  if (k < weeks) {
    const [kind, g] = weekTransition(groups, k, startMonday);
    if (kind === "split") ranges.push([g.left, X_RIGHT]);
  }
  if (k >= 1) {
    const [kind, g] = weekTransition(groups, k - 1, startMonday);
    // 用 g.left 不是 g.right：轉換那一欄本身已經在上一條線整條畫過（Python 版有完整說明）
    if (kind === "split") ranges.push([X_LEFT, g.left]);
    else if (kind === "sunday") ranges.push([X_LEFT, X_RIGHT]);
  }
  return ranges;
}

function mergeRanges(ranges) {
  if (!ranges.length) return [];
  const sorted = ranges.map(r => [...r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [sorted[0]];
  for (const [s, e] of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (s <= last[1] + 0.01) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
}

const xCovered = (x, ranges, eps = 0.01) => ranges.some(([s, e]) => s - eps <= x && x <= e + eps);

// ---------------------------------------------------------------------------
// 課名：自動縮小，還放不下就拆成兩行
// ---------------------------------------------------------------------------
function fitCourseText(text, maxWidth, measure) {
  if (!text) return null;
  const avail = Math.max(maxWidth - 6.0, 4.0);
  let s = COURSE_NAME_SIZE;
  while (s > COURSE_NAME_MIN_SIZE && measure(text, s) > avail) s -= 0.5;
  if (measure(text, s) <= avail) return [[text, s]];

  const chars = Array.from(text); // 用字元（code point）計算位置，跟 Python 的 len() 一致
  const mid = Math.floor(chars.length / 2) || 1;
  const join = arr => arr.join("");
  let line1;
  let line2;
  let idx = -1;
  if (chars.includes(" ")) {
    idx = chars.slice(0, Math.max(mid, 1)).lastIndexOf(" ");
    if (idx <= 0) idx = chars.indexOf(" ");
  }
  if (idx > 0) {
    line1 = join(chars.slice(0, idx)).trim();
    line2 = join(chars.slice(idx + 1)).trim();
  } else {
    line1 = join(chars.slice(0, mid));
    line2 = join(chars.slice(mid));
  }

  const twoLineCap = (GRID_TOP - 43.3) / 2.17;
  let s2 = Math.min(COURSE_NAME_SIZE, twoLineCap);
  while (s2 > COURSE_NAME_MIN_SIZE && (measure(line1, s2) > avail || measure(line2, s2) > avail)) s2 -= 0.5;
  return [[line1, s2], [line2, s2]];
}

// ---------------------------------------------------------------------------
// 主函式
// ---------------------------------------------------------------------------
// data 跟 Python 版 schedule_data.json 同一種格式：
//   { semester_code, start_date: "YYYY-MM-DD"（第一週任一天）, weeks, columns: { "1": [...], …, "7": [...] } }
export function buildLayout(data, measure) {
  const startMonday = mondayOf(data.start_date);
  if (!startMonday) throw new Error("第一週的日期格式要是 YYYY-MM-DD");
  const weeks = parseInt(data.weeks, 10) || 1;
  if (weeks < 1) throw new Error("週數必須至少為 1");
  const semesterCode = String(data.semester_code || "").trim();

  const groups = buildGroups(data.columns || {});
  const colWidth = layoutGroups(groups);
  const rowHeight = (GRID_BOTTOM - GRID_TOP) / weeks;
  const { allX, groupX } = colBoundaries(groups, colWidth);
  const yTops = Array.from({ length: weeks + 1 }, (_, k) => GRID_TOP + k * rowHeight);

  const lines = [];
  const texts = [];
  const text = (t, align, x, y, size, color) => texts.push({ text: t, align, x, y, size, color });

  // 表頭
  const last = groups[groups.length - 1];
  const lastLowered = last.kind === "weekend" || (last.kind === "weekday" && !last.courses.length);
  if (semesterCode) text(`${semesterCode} Schedule`, "right", PAGE_W - MARGIN_BOTTOM, 32.7 - 2.6, TITLE_SIZE, TEXT_BLACK);

  for (const g of groups) {
    const cx = (g.left + g.right) / 2;
    const label = g.kind === "weekday" ? WEEKDAY_LABELS[g.weekday] : WEEKEND_LABEL;
    const labelTop = g === last && lastLowered ? 55.3 - 2.6 : 39.5 - 2.6;
    text(label, "center", cx, labelTop, WEEKDAY_LABEL_SIZE, TEXT_BLACK);
    if (g.kind !== "weekday") continue;
    g.courses.forEach((course, i) => {
      const fitted = fitCourseText(course, colWidth, measure);
      if (!fitted) return;
      const colCx = g.left + (i + 0.5) * colWidth;
      const size = Math.min(...fitted.map(([, sz]) => sz));
      fitted.forEach(([t], j) => {
        const sz = fitted.length === 1 ? fitted[0][1] : size;
        text(t, "center", colCx, 43.3 + sz * 0.82 + j * sz * 1.15, sz, TEXT_GRAY);
      });
    });
  }

  // 週次標籤與日期
  for (let w = 0; w < weeks; w++) {
    const rowTop = yTops[w];
    const rowMid = (rowTop + yTops[w + 1]) / 2;
    text(`W${String(w + 1).padStart(2, "0")}`, "right", X_LEFT - 14.0, rowMid + WEEK_LABEL_SIZE * 0.35, WEEK_LABEL_SIZE, TEXT_GRAY);
    const dates = weekDates(startMonday, w);
    const dateY = rowTop + 3.1 + DATE_NUM_SIZE * 0.82;
    for (const g of groups) {
      if (g.kind === "weekday") {
        text(String(dates[g.weekday - 1].getUTCDate()), "left", g.left + 2.1, dateY, DATE_NUM_SIZE, TEXT_GRAY);
      } else {
        text(String(dates[5].getUTCDate()), "left", g.left + 2.1, dateY, DATE_NUM_SIZE, TEXT_GRAY);
        text(String(dates[6].getUTCDate()), "right", g.right - 1.8, dateY, DATE_NUM_SIZE, TEXT_GRAY);
      }
    }
  }

  // 直線：分組邊界整條；同一天內的欄位分隔只在每條列線畫小十字
  for (const x of allX) {
    if (groupX.has(x)) lines.push([x, GRID_BOTTOM, x, GRID_TOP]);
    else for (const top of yTops) lines.push([x, top + TICK_LEN / 2, x, top - TICK_LEN / 2]);
  }

  // 橫線：月份轉換整條畫滿，其餘位置畫小十字
  yTops.forEach((top, k) => {
    const ranges = mergeRanges(boundaryFullRanges(groups, k, weeks, startMonday));
    for (const [s, e] of ranges) lines.push([s, top, e, top]);
    for (const x of allX) if (!xCovered(x, ranges)) lines.push([x - TICK_LEN / 2, top, x + TICK_LEN / 2, top]);
  });

  return { page: [PAGE_W, PAGE_H], lines, texts };
}
