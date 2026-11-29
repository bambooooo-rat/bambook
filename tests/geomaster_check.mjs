// 給 test_geomaster.py 用：讀情境 JSON，用 geo.js 計算，印出 JSON。
// 用法：node tests/geomaster_check.mjs <情境.json>
import { readFileSync } from "fs";
import { pathToFileURL } from "url";
import { resolve } from "path";

const s = JSON.parse(readFileSync(process.argv[2], "utf8"));
const geo = await import(pathToFileURL(resolve("entries/tools/geomaster/geo.js")).href);
const out = {};
for (const [name, call] of Object.entries(s.calls)) {
  const [fn, ...args] = call;
  out[name] = geo[fn](...args);
}
process.stdout.write(JSON.stringify(out));
