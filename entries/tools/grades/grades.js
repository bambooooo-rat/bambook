// 成績追蹤的計算：GPA、學分、各學期、等第分布、學程查核。不碰畫面、不依賴任何套件；tests/test_grades.py 用 Node 測。
// 學程查核的分配規則沿用 2026-11-30 以前 index.html 裡的寫法（課程依資料順序，放進第一個還沒滿的符合類別）。

// 還沒出成績的課：「未定」是 courses.json 實際的寫法，「未登」是舊寫法，兩個都算修習中
export const PENDING_GRADES = ["未定", "未登"];
const FAILED_GRADES = ["E", "E*", "F", "X", "Q", "W", "D*"];
const GPA_POINTS = {
  "A+": 4.3, "A": 4.0, "A-": 3.7, "B+": 3.3, "B": 3.0, "B-": 2.7,
  "C+": 2.3, "C": 2.0, "C-": 1.7, "D": 1.0, "D*": 1.0, "E": 0.0, "E*": 0.0, "F": 0.0, "X": 0.0,
};
export const GRADE_ORDER = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D", "D*", "E*", "E", "F", "X", "Q", "W", "P", "採"];

export const isPending = grade => PENDING_GRADES.includes(grade);
export const isFailed = grade => FAILED_GRADES.includes(grade);
export const isPassed = grade => !isFailed(grade) && !isPending(grade);
export const gpaPoints = grade => GPA_POINTS[grade];
const credits = c => Number(c.credits || 0);
const sumCredits = list => list.reduce((s, c) => s + credits(c), 0);

// "1141" → "114-1"；第 3 學期是暑期 → "113 暑期"
export function semesterLabel(code) {
  const s = String(code || "");
  if (!/^\d{4}$/.test(s)) return s;
  return s[3] === "3" ? `${s.slice(0, 3)} 暑期` : `${s.slice(0, 3)}-${s[3]}`;
}

function gpaOf(courses) {
  let gpaCredits = 0;
  let points = 0;
  for (const c of courses) {
    const p = gpaPoints(c.grade);
    if (p !== undefined && credits(c) > 0) {
      gpaCredits += credits(c);
      points += p * credits(c);
    }
  }
  return { gpa: gpaCredits > 0 ? points / gpaCredits : null, gpaCredits };
}

export function summarize(courses) {
  const { gpa, gpaCredits } = gpaOf(courses);
  return {
    gpa, gpaCredits,
    earnedCredits: sumCredits(courses.filter(c => isPassed(c.grade))),
    pendingCredits: sumCredits(courses.filter(c => isPending(c.grade))),
    failedCount: courses.filter(c => isFailed(c.grade)).length,
    count: courses.length,
  };
}

export function semesterStats(courses) {
  const semesters = [...new Set(courses.map(c => String(c.semester)))].sort();
  return semesters.map(semester => {
    const list = courses.filter(c => String(c.semester) === semester);
    const { gpa, gpaCredits } = gpaOf(list);
    return {
      semester, label: semesterLabel(semester), gpa, gpaCredits,
      totalCredits: sumCredits(list),
      earnedCredits: sumCredits(list.filter(c => isPassed(c.grade))),
      pendingCredits: sumCredits(list.filter(c => isPending(c.grade))),
      inProgress: list.some(c => isPending(c.grade)),
      count: list.length,
    };
  });
}

export function gradeDistribution(courses) {
  const counts = new Map();
  for (const c of courses) if (!isPending(c.grade) && c.grade) counts.set(c.grade, (counts.get(c.grade) || 0) + 1);
  const rank = g => (GRADE_ORDER.indexOf(g) + 1) || GRADE_ORDER.length + 1;
  return [...counts].sort((a, b) => rank(a[0]) - rank(b[0])).map(([grade, count]) => ({ grade, count }));
}

// ---------------------------------------------------------------------------
// 學程查核
// ---------------------------------------------------------------------------
const codeOf = c => c.course_code || c.code || "";

function matchRuleBodyOnly(course, rule) {
  if (!rule) return false;
  const code = codeOf(course);
  if (rule.type === "regex") return new RegExp(rule.value).test(code);
  if (rule.type === "course_codes") return rule.values.includes(code);
  if (rule.type === "required_courses") return rule.courses.some(c => c.course_code === code);
  if (rule.type === "mixed") return rule.values.includes(code) || new RegExp(rule.regex).test(code);
  if (rule.type === "any") return true;
  return false;
}

const isCommonOrFree = name => ["校共同", "共同", "通識", "體育", "自由"].some(w => name.includes(w));

// 跨域課程：同一個學程裡，有別的專業類別本來就收這門課時，不當跨域採計
function inOtherProfessionalCategory(course, report, currentCat) {
  return report.categories.some(cat => {
    if (cat === currentCat || isCommonOrFree(cat.name)) return false;
    if (cat.subCategories.length) return cat.subCategories.some(sub => matchRuleBodyOnly(course, sub.match_rule));
    return matchRuleBodyOnly(course, cat.match_rule);
  });
}

function matchCourse(course, rule, report, cat) {
  if (!rule) return false;
  const code = codeOf(course);
  if (matchRuleBodyOnly(course, rule)) return true;
  if (rule.exemptions && rule.exemptions.some(e => e.taken === code)) return true;
  if (rule.cross_disciplinary && rule.cross_disciplinary.includes(code)) return !inOtherProfessionalCategory(course, report, cat);
  return false;
}

function newNode({ name, required_credits: required, remaining_label: label }, matchRule) {
  return { name, label: label || `${name}課程`, required: Number(required || 0), match_rule: matchRule, actualEarned: 0, pendingEarned: 0,
           earned: 0, pending: 0, remaining: 0, items: [], todo: [], subCategories: [] };
}

// 這一類還要修什麼。必修（required_courses）逐門列出還沒修、沒通過的課；其他類別只有一列：要求的名稱＋還差的學分
function todoOf(node, courses) {
  const rule = node.match_rule || {};
  if (rule.type !== "required_courses") {
    return node.remaining > 0 ? [{ kind: "credits", name: node.label, credits: node.remaining, retake: false }] : [];
  }
  const taken = new Set(courses.filter(c => !isFailed(c.grade)).map(codeOf));
  const failed = new Set(courses.filter(c => isFailed(c.grade)).map(codeOf));
  for (const e of rule.exemptions || []) if (taken.has(e.taken)) taken.add(e.target);
  return rule.courses.filter(c => !taken.has(c.course_code))
    .map(c => ({ kind: "course", name: c.name, credits: credits(c), retake: failed.has(c.course_code) }));
}

// 回傳 { 學程 key: report }。每門課在每個學程最多放進一個類別；
// item.status：applied 採計／exempted 抵免／cross 跨域／overflow 超額（類別學分已滿）
export function auditPrograms(courses, programs) {
  const reports = {};
  for (const [key, program] of Object.entries(programs || {})) {
    const report = { key, name: program.name, year: program.applicable_year, totalRequired: 0, totalEarned: 0,
                     totalPending: 0, remaining: 0, categories: [] };
    for (const cat of program.categories || []) {
      const node = newNode(cat, cat.sub_categories ? undefined : cat.match_rule);
      for (const sub of cat.sub_categories || []) node.subCategories.push(newNode(sub, sub.match_rule));
      report.categories.push(node);
      report.totalRequired += node.required;
    }
    reports[key] = report;
  }

  for (const course of courses) {
    if (isFailed(course.grade)) continue;
    const pending = isPending(course.grade);
    const code = codeOf(course);
    for (const report of Object.values(reports)) {
      const matches = [];
      for (const cat of report.categories) {
        if (cat.subCategories.length) {
          for (const sub of cat.subCategories) if (matchCourse(course, sub.match_rule, report, cat)) matches.push({ cat, sub });
        } else if (matchCourse(course, cat.match_rule, report, cat)) matches.push({ cat, sub: null });
      }
      if (!matches.length) continue;
      const chosen = matches.find(m => { const t = m.sub || m.cat; return t.actualEarned + t.pendingEarned < t.required; }) || matches[0];
      const target = chosen.sub || chosen.cat;
      const rule = target.match_rule || {};
      const exemption = (rule.exemptions || []).find(e => e.taken === code);
      const cross = (rule.cross_disciplinary || []).includes(code);
      const overflow = target.actualEarned + target.pendingEarned >= target.required;
      const status = overflow ? "overflow" : exemption ? "exempted" : cross ? "cross" : "applied";
      if (pending) target.pendingEarned += credits(course);
      else target.actualEarned += credits(course);
      target.items.push({ course, status, pending, exemption: exemption || null });
    }
  }

  for (const report of Object.values(reports)) {
    for (const cat of report.categories) {
      if (cat.subCategories.length) {
        for (const sub of cat.subCategories) {
          sub.earned = Math.min(sub.actualEarned, sub.required);
          sub.pending = Math.min(sub.pendingEarned, sub.required - sub.earned);
          sub.remaining = sub.required - sub.earned - sub.pending;
          sub.todo = todoOf(sub, courses);
          cat.earned += sub.earned;
          cat.pending += sub.pending;
          cat.items.push(...sub.items);
          cat.todo.push(...sub.todo);
        }
      } else {
        cat.earned = Math.min(cat.actualEarned, cat.required);
        cat.pending = Math.min(cat.pendingEarned, cat.required - cat.earned);
      }
      cat.remaining = cat.required - cat.earned - cat.pending;
      if (!cat.subCategories.length) cat.todo = todoOf(cat, courses);
      report.totalEarned += cat.earned;
      report.totalPending += cat.pending;
    }
    report.remaining = report.totalRequired - report.totalEarned - report.totalPending;
  }
  return reports;
}
