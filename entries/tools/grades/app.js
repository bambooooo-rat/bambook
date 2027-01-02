// 成績追蹤頁面：讀 courses.json、program.json，用 grades.js 算好，畫成單欄頁面。
// 版面規則見 DESIGN.md「工具頁：成績追蹤」。
import { summarize, semesterStats, gradeDistribution, auditPrograms, semesterLabel, isPending, isFailed } from "./grades.js";

const page = document.getElementById("page");
const state = { search: "", status: "all", program: "all" };
let data = null;

const escapeHTML = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = v => Number(v || 0).toFixed(1).replace(/\.0$/, "");
const pct = (v, max) => (max > 0 ? Math.max(0, Math.min(100, (v / max) * 100)) : 0);

// ---------------------------------------------------------------------------
// 開頭與學程
// ---------------------------------------------------------------------------
function headHTML(s) {
  const parts = [`已取得 ${fmt(s.earnedCredits)} 學分`];
  if (s.pendingCredits > 0) parts.push(`修習中 ${fmt(s.pendingCredits)} 學分`);
  parts.push(`${s.count} 門課`);
  return `
    <p class="gpa num">${s.gpa == null ? "–" : s.gpa.toFixed(2)}</p>
    <p class="gpa-label">累積 GPA <span class="muted">（4.3 制）</span></p>
    <p class="totals num">${parts.join("・")}</p>`;
}

function leftText(r) {
  if (r.remaining > 0) return r.totalPending > 0 ? `本學期修完後還差 ${fmt(r.remaining)} 學分` : `還差 ${fmt(r.remaining)} 學分`;
  return r.totalPending > 0 ? "本學期修完就修滿" : "已修滿";
}

const STATUS_NOTE = { exempted: "抵免", cross: "跨域採計", overflow: "這類已滿，多出來的學分不算進來" };

function categoryHTML(cat) {
  const subs = cat.subCategories.length
    ? `<span class="category-sub num">${cat.subCategories.map(s => `${escapeHTML(s.name)} ${fmt(s.earned + s.pending)}/${fmt(s.required)}`).join("・")}</span>` : "";
  const right = cat.remaining > 0 ? `差 ${fmt(cat.remaining)}` : "已滿";
  const courses = cat.items.map(({ course, status, pending, exemption }) => {
    const note = status === "exempted" && exemption
      ? `抵免 ${escapeHTML(exemption.target_name || exemption.target || "")}`.trim()
      : STATUS_NOTE[status] || "";
    return `<li><span>${escapeHTML(course.name)} <span class="muted num">${fmt(course.credits)} 學分</span></span>
      <span class="num ${pending ? "muted" : ""}">${pending ? "修習中" : escapeHTML(course.grade)}</span>
      ${note ? `<span class="note">${note}</span>` : ""}</li>`;
  }).join("");
  const todo = cat.todo.map(t => `<li class="todo"><span>${t.kind === "course" ? escapeHTML(t.name) : `[${escapeHTML(t.name)}]`} <span class="num">${fmt(t.credits)} 學分</span></span>
      <span>${t.retake ? "需重修" : "尚未修"}</span></li>`).join("");
  return `<li><details class="category">
    <summary><span class="category-name">${escapeHTML(cat.name)}</span>
      <span class="num"><span class="muted">${fmt(cat.earned + cat.pending)} / ${fmt(cat.required)}</span>　${right}</span>${subs}</summary>
    <ul class="category-courses">${courses + todo || `<li class="muted">還沒有採計的課</li>`}</ul>
  </details></li>`;
}

function programHTML(r) {
  const gaps = r.categories.filter(c => c.remaining > 0).map(c => `${escapeHTML(c.name)} ${fmt(c.remaining)}`);
  const counted = `已採計 ${fmt(r.totalEarned)}${r.totalPending > 0 ? `＋修習中 ${fmt(r.totalPending)}` : ""}，共需 ${fmt(r.totalRequired)} 學分`;
  return `<details class="program">
    <summary>
      <div class="program-head"><span class="program-name">${escapeHTML(r.name)}</span><span class="program-left num">${leftText(r)}</span></div>
      <div class="bar" aria-hidden="true"><i class="done" style="width:${pct(r.totalEarned, r.totalRequired)}%"></i><i class="doing" style="left:${pct(r.totalEarned, r.totalRequired)}%;width:${pct(r.totalPending, r.totalRequired)}%"></i></div>
      <p class="gaps num">${gaps.length ? `還缺：${gaps.join("、")}` : counted}</p>
      ${gaps.length ? `<p class="gaps num">${counted}</p>` : ""}
      <span class="toggle"><span class="when-closed">看各類別</span><span class="when-open">收起</span></span>
    </summary>
    <ul class="categories">${r.categories.map(categoryHTML).join("")}</ul>
  </details>`;
}

// ---------------------------------------------------------------------------
// 圖（SVG，寬度跟著畫面量，字才不會跟著縮小）
// ---------------------------------------------------------------------------
const shortTerm = s => (String(s)[3] === "3" ? `${String(s).slice(0, 3)}暑` : semesterLabel(s));

function gpaChart(stats, width) {
  const points = stats.filter(s => s.gpa != null); // 修習中的學期還沒有 GPA，不畫（課程列表的學期標題已經標了修習中）
  if (!points.length) return "";
  const H = 190, top = 26, bottom = 30, left = 30, right = 14;
  const values = points.filter(s => s.gpa != null).map(s => s.gpa);
  const lo = Math.min(...values) < 2 ? 0 : 2, hi = 4.3;
  const x = i => left + (points.length === 1 ? (width - left - right) / 2 : (i * (width - left - right)) / (points.length - 1));
  const y = v => top + ((hi - v) / (hi - lo)) * (H - top - bottom);
  const grid = [lo, 3, 4].filter((v, i, a) => v >= lo && a.indexOf(v) === i).map(v =>
    `<line class="grid" x1="${left}" x2="${width - right}" y1="${y(v)}" y2="${y(v)}"/><text class="axis-label" x="0" y="${y(v) + 4}">${v.toFixed(1)}</text>`).join("");
  const graded = points.map((s, i) => ({ s, i })).filter(p => p.s.gpa != null);
  const line = graded.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)} ${y(p.s.gpa).toFixed(1)}`).join("");
  const marks = points.map((s, i) => {
    const label = `<text class="axis-label" x="${x(i)}" y="${H - 8}" text-anchor="middle">${escapeHTML(shortTerm(s.semester))}</text>`;
    return `${label}<circle class="dot" cx="${x(i)}" cy="${y(s.gpa)}" r="3.5"/><text class="value num" x="${x(i)}" y="${y(s.gpa) - 9}" text-anchor="middle">${s.gpa.toFixed(2)}</text>`;
  }).join("");
  const desc = graded.map(p => `${p.s.label} ${p.s.gpa.toFixed(2)}`).join("、");
  return `<svg class="chart" viewBox="0 0 ${width} ${H}" width="${width}" height="${H}" role="img" aria-label="各學期 GPA：${escapeHTML(desc)}">${grid}<path class="line" d="${line}"/>${marks}</svg>`;
}

function gradeChart(dist, width) {
  if (!dist.length) return "";
  const H = 170, top = 22, bottom = 26;
  const max = Math.max(...dist.map(d => d.count));
  const slot = width / dist.length, barW = Math.min(28, slot * 0.6);
  const bars = dist.map((d, i) => {
    const cx = slot * i + slot / 2, h = (d.count / max) * (H - top - bottom), yTop = H - bottom - h;
    return `<rect class="bar-mark" x="${cx - barW / 2}" y="${yTop}" width="${barW}" height="${h}" rx="2"/>
      <text class="value num" x="${cx}" y="${yTop - 6}" text-anchor="middle">${d.count}</text>
      <text class="axis-label" x="${cx}" y="${H - 7}" text-anchor="middle">${escapeHTML(d.grade)}</text>`;
  }).join("");
  const desc = dist.map(d => `${d.grade} ${d.count} 門`).join("、");
  return `<svg class="chart" viewBox="0 0 ${width} ${H}" width="${width}" height="${H}" role="img" aria-label="等第分布：${escapeHTML(desc)}">${bars}</svg>`;
}

function drawCharts() {
  const gpaBox = document.getElementById("gpa-chart");
  const gradeBox = document.getElementById("grade-chart");
  if (!gpaBox) return;
  const width = Math.max(260, Math.floor(gpaBox.clientWidth));
  gpaBox.innerHTML = gpaChart(data.semesters, width);
  gradeBox.innerHTML = gradeChart(data.distribution, width);
}

// ---------------------------------------------------------------------------
// 課程列表
// ---------------------------------------------------------------------------
function matchesFilters(course) {
  if (state.status === "pending" && !isPending(course.grade)) return false;
  if (state.status === "failed" && !isFailed(course.grade)) return false;
  if (state.program !== "all" && !data.inProgram[state.program].has(course)) return false;
  const q = state.search.trim().toLowerCase();
  if (!q) return true;
  return [course.name, course.course_code, course.teacher].some(v => String(v || "").toLowerCase().includes(q));
}

function courseHTML(c) {
  const pending = isPending(c.grade), failed = isFailed(c.grade);
  const meta = [`${fmt(c.credits)} 學分`, c.teacher && c.teacher !== "無" ? c.teacher : "", c.course_code, failed ? "未通過" : ""].filter(Boolean);
  return `<li class="course${failed ? " is-failed" : ""}">
    <span class="course-name">${escapeHTML(c.name)}</span>
    <span class="course-grade num">${pending ? "" : escapeHTML(c.grade)}</span>
    <span class="course-meta num">${meta.map(escapeHTML).join("・")}</span>
  </li>`;
}

function renderCourses() {
  const box = document.getElementById("course-groups");
  const groups = [...data.semesters].reverse().map(stat => {
    const list = data.courses.filter(c => String(c.semester) === stat.semester && matchesFilters(c));
    if (!list.length) return "";
    const meta = stat.inProgress
      ? `<span class="now-word">修習中</span>・${fmt(stat.totalCredits)} 學分`
      : `${fmt(stat.earnedCredits)} 學分${stat.gpa != null ? `・GPA ${stat.gpa.toFixed(2)}` : ""}`;
    return `<div class="term${stat.inProgress ? " is-now" : ""}">
      <p class="term-head"><span class="term-name num">${escapeHTML(stat.label)}</span><span class="term-meta num">${meta}</span></p>
      <ul class="course-list">${list.map(courseHTML).join("")}</ul></div>`;
  }).join("");
  box.innerHTML = groups || `<p class="empty">沒有符合的課程。</p>`;
}

// ---------------------------------------------------------------------------
function render() {
  const programs = Object.values(data.reports);
  page.innerHTML = `
    ${headHTML(data.summary)}
    ${programs.length ? `<section aria-labelledby="h-programs"><h2 id="h-programs">學程</h2>${programs.map(programHTML).join("")}</section>` : ""}
    <section aria-labelledby="h-gpa"><h2 id="h-gpa">各學期 GPA</h2><div id="gpa-chart"></div></section>
    <section aria-labelledby="h-grades"><h2 id="h-grades">等第分布</h2><div id="grade-chart"></div></section>
    <section aria-labelledby="h-courses">
      <h2 id="h-courses">課程</h2>
      <div class="filters">
        <input class="search" id="search" type="search" placeholder="搜尋課名、課碼、教師" aria-label="搜尋課程" autocomplete="off">
        <div class="status-filter" role="group" aria-label="篩選課程">
          <button type="button" class="text-button" data-status="all" aria-pressed="true">全部</button>
          <button type="button" class="text-button" data-status="pending" aria-pressed="false">修習中</button>
          <button type="button" class="text-button" data-status="failed" aria-pressed="false">未通過</button>
        </div>
        ${programs.length ? `<select class="program-filter" id="program-filter" aria-label="只看某個學程採計的課">
          <option value="all">全部學程</option>${programs.map(r => `<option value="${escapeHTML(r.key)}">${escapeHTML(r.name)}</option>`).join("")}
        </select>` : ""}
      </div>
      <div id="course-groups"></div>
    </section>`;
  drawCharts();
  renderCourses();

  document.getElementById("search").addEventListener("input", e => { state.search = e.target.value; renderCourses(); });
  page.querySelectorAll("[data-status]").forEach(btn => btn.addEventListener("click", () => {
    state.status = btn.dataset.status;
    page.querySelectorAll("[data-status]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
    renderCourses();
  }));
  document.getElementById("program-filter")?.addEventListener("change", e => { state.program = e.target.value; renderCourses(); });
}

async function init() {
  try {
    const [courseRes, programRes] = await Promise.all([fetch("courses.json", { cache: "no-cache" }), fetch("program.json", { cache: "no-cache" })]);
    if (!courseRes.ok || !programRes.ok) throw new Error(`HTTP ${courseRes.status}/${programRes.status}`);
    const courses = (await courseRes.json()).courses || [];
    const rawPrograms = await programRes.json();
    const reports = auditPrograms(courses, rawPrograms.programs || rawPrograms);
    const inProgram = Object.fromEntries(Object.entries(reports).map(([key, r]) =>
      [key, new Set(r.categories.flatMap(c => c.items.map(i => i.course)))]));
    data = { courses, reports, inProgram, summary: summarize(courses), semesters: semesterStats(courses), distribution: gradeDistribution(courses) };
    render();
    let pending = 0;
    window.addEventListener("resize", () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(drawCharts); });
  } catch (error) {
    console.error(error);
    page.innerHTML = `<p class="load-error">成績資料沒有載入，請重新整理頁面。</p>`;
  }
}

init();
