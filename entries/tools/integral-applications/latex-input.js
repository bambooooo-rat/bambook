/* 自訂函數的輸入：把標準 LaTeX（\frac{1}{2}、\sqrt{x}、\sin x、e^{-x}…）換成 math.js 能算的式子。
   只認微積分課會用到的一小部分；看不懂就丟出中文錯誤訊息，讓頁面顯示在欄位下面。
   輸出一律加括號（例如 (x)^(2)、(-(x))），math.js 算的順序就跟 LaTeX 讀起來一樣。 */
(function () {
  const FUNCS = {
    sin: 'sin', cos: 'cos', tan: 'tan', sec: 'sec', csc: 'csc', cot: 'cot',
    arcsin: 'asin', arccos: 'acos', arctan: 'atan', sinh: 'sinh', cosh: 'cosh', tanh: 'tanh',
    ln: 'ln', log: 'log10', exp: 'exp',
  };
  const FRAC = ['frac', 'dfrac', 'tfrac'];
  const SPACES = [',', ';', ':', '!', ' ', 'quad', 'qquad'];
  const PLAIN = /^(sin|cos|tan|sec|csc|cot|ln|log|exp|sqrt|pi|frac)/;

  class TexError extends Error {}
  const fail = msg => { throw new TexError(msg); };

  function tokenize(src) {
    const s = String(src).replace(/−/g, '-').replace(/π/g, '\\pi ').replace(/·|×/g, '\\cdot ');
    const out = [];
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '\\') {
        const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
        if (!m) fail('反斜線後面要接指令，例如 \\sqrt');
        i += m[0].length;
        const name = m[1];
        if (SPACES.includes(name)) continue;
        if (name === 'left' || name === 'right') {
          while (/\s/.test(s[i] || '')) i++;
          const d = s[i] === '\\' ? s.slice(i, i + 2) : s[i];
          if (!d) fail(`\\${name} 後面要接括號`);
          i += d.length;
          if (d === '|') out.push({ t: name === 'left' ? 'absopen' : 'absclose' });
          else if (d === '(' || d === '[' || d === '\\{') out.push({ t: '(' });
          else if (d === ')' || d === ']' || d === '\\}') out.push({ t: ')' });
          else if (d === '.') continue;
          else fail(`\\${name} 後面要接括號`);
          continue;
        }
        if (name === 'cdot' || name === 'times') { out.push({ t: '*' }); continue; }
        if (name === 'pi') { out.push({ t: 'num', v: 'pi' }); continue; }
        if (name === 'mathrm' || name === 'operatorname') fail('函數名稱直接寫 \\sin、\\ln 就好');
        out.push({ t: 'cmd', v: name });
        continue;
      }
      const num = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (num) { out.push({ t: 'num', v: num[0] }); i += num[0].length; continue; }
      if (/[a-zA-Z]/.test(ch)) {
        const word = /^[a-zA-Z]+/.exec(s.slice(i))[0];
        const p = PLAIN.exec(word);
        if (p) fail(`${p[1]} 前面要加反斜線：\\${p[1]}`);
        for (const c of word) out.push({ t: 'id', v: c });
        i += word.length;
        continue;
      }
      if ('+-*/^_()[]{}|'.includes(ch)) {
        // 方括號當一般括號用；記下 sq，\sqrt[n] 才認得出根指數
        out.push(ch === '[' ? { t: '(', sq: true } : ch === ']' ? { t: ')', sq: true } : { t: ch });
        i++;
        continue;
      }
      fail(`不認得「${ch}」`);
    }
    return out;
  }

  function latexToMath(src) {
    if (!String(src).trim()) fail('這一欄還沒填');
    const toks = tokenize(src);
    let pos = 0, absDepth = 0;
    const peek = () => toks[pos];
    const next = () => toks[pos++] || fail('式子還沒寫完');
    const expect = (t, msg) => { const k = next(); if (k.t !== t) fail(msg); return k; };
    const isFunc = k => k && k.t === 'cmd' && FUNCS[k.v];
    const startsFactor = k => !!k && (k.t === 'num' || k.t === 'id' || k.t === '(' || k.t === '{' || k.t === 'absopen' ||
      (k.t === '|' && absDepth === 0) || (k.t === 'cmd' && (FUNCS[k.v] || FRAC.includes(k.v) || k.v === 'sqrt')));

    // 只吃「一個」：{…}、一個數字、一個字母或 \pi（LaTeX 的 ^、\frac 沒有大括號時就是這樣）
    function single(what) {
      const k = peek();
      if (!k) fail(`${what}後面還沒寫`);
      if (k.t === '{') { next(); const e = expr(); expect('}', '少了右大括號 }'); return `(${e})`; }
      if (k.t === 'num') {
        next();
        if (k.v.length > 1 && k.v !== 'pi') { toks.splice(pos, 0, { t: 'num', v: k.v.slice(1) }); return k.v[0]; }
        return k.v;
      }
      if (k.t === 'id') { next(); return k.v; }
      if (k.t === 'cmd' && FRAC.includes(k.v)) return primary();
      fail(`${what}後面要接 {…}`);
    }

    function expr() {
      let left = unary();
      while (peek() && (peek().t === '+' || peek().t === '-')) {
        const op = next().t;
        left = `(${left} ${op} ${unary()})`;
      }
      return left;
    }
    function unary() {
      const k = peek();
      if (k && k.t === '-') { next(); return `(-(${unary()}))`; }
      if (k && k.t === '+') { next(); return unary(); }
      return term();
    }
    // 乘除號後面只吃下一個因子（1/2x = (1/2)·x），可以帶負號
    function signed() {
      if (peek() && peek().t === '-') { next(); return `(-(${signed()}))`; }
      return power();
    }
    function term() {
      let left = power();
      for (;;) {
        const k = peek();
        if (k && (k.t === '*' || k.t === '/')) { next(); left = `(${left} ${k.t} ${signed()})`; }
        else if (startsFactor(k)) left = `(${left} * ${power()})`;
        else return left;
      }
    }
    function power() {
      const base = primary();
      if (peek() && peek().t === '^') {
        next();
        const e = single('次方 ^ ');
        if (peek() && peek().t === '^') fail('連續兩個 ^，請用大括號，例如 x^{2^3}');
        return `(${base})^(${e})`;
      }
      if (peek() && peek().t === '_') fail('下標 _ 只能用在 \\log_{底數}');
      return base;
    }
    function primary() {
      const k = next();
      if (k.t === 'num') return k.v;
      if (k.t === 'id') return k.v;
      if (k.t === '(') { const e = expr(); expect(')', '少了右括號 )'); return `(${e})`; }
      if (k.t === '{') { const e = expr(); expect('}', '少了右大括號 }'); return `(${e})`; }
      if (k.t === 'absopen' || k.t === '|') {
        absDepth++;
        const e = expr();
        absDepth--;
        const c = next();
        if (c.t !== 'absclose' && c.t !== '|') fail('絕對值少了右邊的 |');
        return `abs(${e})`;
      }
      if (k.t === 'cmd') {
        if (FRAC.includes(k.v)) {
          if (!peek()) fail('\\frac 後面要有兩組 {…}');
          const a = single('\\frac ');
          if (!peek()) fail('\\frac 後面要有兩組 {…}，例如 \\frac{1}{2}');
          const b = single('\\frac 的分母');
          return `(${a} / ${b})`;
        }
        if (k.v === 'sqrt') {
          let n = null;
          if (peek() && peek().sq) { next(); n = expr(); expect(')', '根指數少了右方括號 ]'); }  // \sqrt[n]{x}
          if (!peek()) fail('\\sqrt 後面要接 {…}');
          const a = single('\\sqrt ');
          return n === null ? `sqrt(${a})` : `nthRoot(${a}, ${n})`;
        }
        if (FUNCS[k.v]) {
          let pw = null, base = null;
          for (;;) {
            if (peek() && peek().t === '^' && pw === null) { next(); pw = single('次方 ^ '); continue; }
            if (peek() && peek().t === '_' && k.v === 'log' && base === null) { next(); base = single('底數 _ '); continue; }
            break;
          }
          if (peek() && peek().t === '_') fail('下標 _ 只能用在 \\log_{底數}');
          let arg;
          if (peek() && peek().t === '(') { next(); arg = expr(); expect(')', '少了右括號 )'); }
          else {
            if (!startsFactor(peek()) || isFunc(peek())) fail(`\\${k.v} 後面要接自變數，例如 \\${k.v} x`);
            arg = power();
            while (startsFactor(peek()) && !isFunc(peek())) arg = `(${arg} * ${power()})`;
          }
          const call = base !== null ? `log(${arg}, ${base})` : `${FUNCS[k.v]}(${arg})`;
          return pw === null ? call : `(${call})^(${pw})`;
        }
        fail(`不認得 \\${k.v}`);
      }
      if (k.t === ')' || k.t === '}') fail('多了右括號');
      fail('式子還沒寫完');
    }

    const out = expr();
    if (pos < toks.length) {
      const k = toks[pos];
      fail(k.t === ')' || k.t === '}' ? '多了右括號' : k.t === 'absclose' || k.t === '|' ? '絕對值的 | 沒有成對' : '式子後面有看不懂的部分');
    }
    return out;
  }

  const api = { latexToMath, TexError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.LatexInput = api;
})();
