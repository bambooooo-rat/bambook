// 給 test_eq.py 用：讀呼叫清單，用 eq.js 計算，印出 JSON。
// 用法：node tests/eq_check.mjs <calls.json>
import { readFileSync } from "fs";
import { pathToFileURL } from "url";
import { resolve } from "path";

const { calls } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const eq = await import(pathToFileURL(resolve("entries/tools/spectrumAnalysis/eq.js")).href);
const out = {};
for (const [name, [fn, ...args]] of Object.entries(calls)) {
  const v = typeof eq[fn] === "function" ? eq[fn](...args) : eq[fn];
  out[name] = v instanceof Float32Array ? Array.from(v) : v;
}
process.stdout.write(JSON.stringify(out));
