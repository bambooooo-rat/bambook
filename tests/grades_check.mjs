// 給 test_grades.py 用：讀一份情境 JSON（courses、programs），用 grades.js 計算，把結果印成 JSON。
// 用法：node tests/grades_check.mjs <情境.json>
import { readFileSync } from "fs";
import { pathToFileURL } from "url";
import { resolve } from "path";

const scenario = JSON.parse(readFileSync(process.argv[2], "utf8"));
const g = await import(pathToFileURL(resolve("entries/tools/grades/grades.js")).href);

const reports = g.auditPrograms(scenario.courses, scenario.programs || {});
const out = {
  summary: g.summarize(scenario.courses),
  semesters: g.semesterStats(scenario.courses),
  distribution: g.gradeDistribution(scenario.courses),
  labels: Object.fromEntries((scenario.labels || []).map(code => [code, g.semesterLabel(code)])),
  reports: Object.fromEntries(Object.entries(reports).map(([key, r]) => [key, {
    name: r.name, totalRequired: r.totalRequired, totalEarned: r.totalEarned, totalPending: r.totalPending, remaining: r.remaining,
    categories: r.categories.map(c => ({
      name: c.name, required: c.required, earned: c.earned, pending: c.pending, remaining: c.remaining,
      items: c.items.map(i => ({ code: i.course.course_code, status: i.status })),
      todo: c.todo,
      subCategories: c.subCategories.map(s => ({ name: s.name, earned: s.earned, pending: s.pending, remaining: s.remaining })),
    })),
  }])),
};
process.stdout.write(JSON.stringify(out));
