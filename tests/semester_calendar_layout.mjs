// 給 test_semester_calendar.py 用：讀 Python 標準答案的 fixture，用 layout.js 算同樣的案例，把結果印成 JSON。
// 用法：node tests/semester_calendar_layout.mjs tests/fixtures/semester-calendar.json
import { readFileSync } from "fs";
import { pathToFileURL } from "url";
import { resolve } from "path";

const fixture = JSON.parse(readFileSync(process.argv[2], "utf8"));
const layoutURL = pathToFileURL(resolve("entries/tools/semester-calendar/layout.js")).href;
const { buildLayout, widthMeasurer } = await import(layoutURL);

const measure = widthMeasurer(fixture.widths_per_1000, fixture.default_width);
const out = {};
for (const c of fixture.cases) {
  const { lines, texts } = buildLayout(c.data, measure);
  out[c.name] = { lines, texts };
}
process.stdout.write(JSON.stringify(out));
