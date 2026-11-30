// 讀 entries/tools/integral-applications/latex-input.js，把 stdin 的 [[latex, x, 期望值或 "error"], …]
// 逐一換成 math.js 語法再求值，印出 JSON 結果。這裡不載 math.js：把 ^ 換成 ** 用 JS 直接算。
const path = require('path');
const { latexToMath } = require(path.resolve(__dirname, '../entries/tools/integral-applications/latex-input.js'));
const env = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, sec: x => 1 / Math.cos(x), csc: x => 1 / Math.sin(x), cot: x => 1 / Math.tan(x),
  asin: Math.asin, acos: Math.acos, atan: Math.atan, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp,
  ln: Math.log, log10: Math.log10, log: (x, b) => Math.log(x) / Math.log(b),
  nthRoot: (a, n) => (a < 0 && n % 2 === 1 ? -Math.pow(-a, 1 / n) : Math.pow(a, 1 / n)), pi: Math.PI, e: Math.E,
};
const cases = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const out = cases.map(([tex, x]) => {
  let js;
  try { js = latexToMath(tex); } catch (e) { return { tex, error: e.message }; }
  try {
    const f = new Function('env', 'x', 'y', `with (env) { return ${js.replace(/\^/g, '**')}; }`);
    return { tex, js, value: f(env, x, x) };
  } catch (e) { return { tex, js, evalError: e.message }; }
});
process.stdout.write(JSON.stringify(out));
