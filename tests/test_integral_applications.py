"""積分應用立體教具（entries/tools/integral-applications）：SU 自己設計的頁面，bambook 只加入口需要的東西。"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOL = ROOT / "entries" / "tools" / "integral-applications"


def test_listed_as_public_tool():
    meta = json.loads((TOOL / "meta.json").read_text(encoding="utf-8"))
    assert meta["type"] == "tool" and meta.get("visibility", "public") == "public"
    assert "微積分乙" in meta["tags"]


def test_page_links_back_and_has_matching_title():
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    meta = json.loads((TOOL / "meta.json").read_text(encoding="utf-8"))
    assert html.lstrip().lower().startswith("<!doctype html>")
    assert 'href="../../../#tools"' in html
    assert f"<title>{meta['title']}" in html


def test_cdn_scripts_are_pinned():
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    srcs = re.findall(r'<script[^>]+src="(https?://[^"]+)"', html)
    assert srcs
    for src in srcs:
        assert re.search(r"/r\d+/|@\d+\.\d+\.\d+|/\d+\.\d+\.\d+/", src), f"CDN 網址沒有固定版本：{src}"


def test_six_topics_are_present():
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    for tab in ("area", "cross", "disk", "shell", "arc", "surface"):
        assert f'data-tab="{tab}"' in html


def _script():
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    return html, html[html.index("const TABS"):html.index("const CUSTOM")]


def test_math_uses_katex_like_the_rest_of_the_site():
    html, _ = _script()
    assert "katex@0.17.0/dist/katex.min.css" in html
    assert "katex@0.17.0/dist/katex.min.js" in html


def test_formulas_are_latex_not_html():
    html, data = _script()
    # 例題名稱在下拉選單裡，選單不能排版，所以名稱照舊用一般文字
    assert "<sub>" not in data and "<sup>" not in data
    formulas = re.findall(r"formula: `([^`]*)`", data)
    assert len(formulas) == 13
    for f in formulas:
        assert "${I(" in f and "²" not in f and "√" not in f and "−" not in f, f
    assert data.count("exactTex:") == 13 and "exactTxt" not in html
    assert r"const I = (lo, hi) => `\\int_{${lo}}^{${hi}}`" in html


def test_notes_and_tips_put_math_between_dollar_signs():
    _, data = _script()
    for text in re.findall(r"(?:note|tip): '([^']*)'", data):
        outside = re.sub(r"\$[^$]*\$", "", text)
        for ch in "²√∫π":
            assert ch not in outside, text


def test_slider_values_and_readout_numbers_are_math():
    html, _ = _script()
    js = html[html.index("<script>\n(() =>"):]
    for el in ("theta-v", "n-v", "xs-v", "r-approx", "r-err"):
        assert f"$('#{el}').textContent = " not in js.replace("$('#r-approx').textContent = '—'", "").replace("$('#r-err').textContent = '—'", ""), el
        assert f"showNum($('#{el}')" in js, el
    assert "\\circ" in js and "\\%" in js


def test_page_script_parses():
    import shutil
    import subprocess
    import pytest
    node = shutil.which("node")
    if not node:
        pytest.skip("沒有 node")
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    js = html[html.rindex("<script>") + len("<script>"):html.rindex("</script>")]
    r = subprocess.run([node, "-e", "new Function(require('fs').readFileSync(0, 'utf8'))"],
                       input=js, capture_output=True, text=True, encoding="utf-8")
    assert r.returncode == 0, r.stderr


# ---- 自訂函數用標準 LaTeX 輸入 ----
import math as _m

LATEX_CASES = [
    # (輸入, x, 期望值)
    (r"7 - 2x^2", 1.5, 7 - 2 * 1.5**2),
    (r"x^2 + 1", 2, 5),
    (r"-x^2", 3, -9),
    (r"(-x)^2", 3, 9),
    (r"2^{-1}", 0, 0.5),
    (r"e^{-x}", 1, _m.exp(-1)),
    (r"e^x", 2, _m.exp(2)),
    (r"x^23", 2, 12),                      # LaTeX：^ 只吃一個字元，等於 x^2·3
    (r"\frac{1}{2}x", 4, 2),
    (r"\dfrac{x+1}{x-1}", 3, 2),
    (r"\frac12", 0, 0.5),
    (r"1/2x", 4, 2),                       # 由左到右：(1/2)·x
    (r"\sqrt{x}", 9, 3),
    (r"2\sqrt{\sin x}", 1, 2 * _m.sqrt(_m.sin(1))),
    (r"\sqrt[3]{x}", -8, -2),
    (r"\sqrt x", 16, 4),
    (r"\sin x", 1, _m.sin(1)),
    (r"\sin 2x", 1, _m.sin(2)),
    (r"\sin(2x)+1", 1, _m.sin(2) + 1),
    (r"\sin^2 x", 1, _m.sin(1) ** 2),
    (r"\sin x\cos x", 1, _m.sin(1) * _m.cos(1)),
    (r"x\sin x", 2, 2 * _m.sin(2)),
    (r"\tan x + \sec x", 0.5, _m.tan(0.5) + 1 / _m.cos(0.5)),
    (r"\ln x", _m.e, 1),
    (r"\ln(x+1)", 0, 0),
    (r"\log x", 100, 2),
    (r"\log_2 x", 8, 3),
    (r"\exp(x)", 1, _m.e),
    (r"\arctan x", 1, _m.pi / 4),
    (r"\pi", 0, _m.pi),
    (r"-\sqrt{3}", 0, -_m.sqrt(3)),
    (r"\frac{\pi}{2}", 0, _m.pi / 2),
    (r"2\pi x", 1, 2 * _m.pi),
    (r"x \cdot x", 3, 9),
    (r"3 \times x", 2, 6),
    (r"\left( x+1 \right)^2", 1, 4),
    (r"\left[ x+1 \right]^2", 1, 4),
    (r"|x-3|", 1, 2),
    (r"\left| x \right|", -2, 2),
    (r"\frac{e^x + e^{-x}}{2}", 0, 1),
    (r"x^{3/2}", 4, 8),
    (r"2 x - x^3", 1, 1),
    (r"0.5x", 4, 2),
    (r"\,x\;+\!1", 1, 2),
    (r"−1", 0, -1),                       # 從講義複製的 Unicode 減號
]


def _run_latex(cases):
    import shutil
    import subprocess
    import pytest
    node = shutil.which("node")
    if not node:
        pytest.skip("沒有 node")
    r = subprocess.run([node, str(ROOT / "tests" / "latex_input_check.cjs")], input=json.dumps(cases),
                       capture_output=True, text=True, encoding="utf-8", cwd=ROOT)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_latex_input_evaluates_like_math():
    results = _run_latex([[t, x] for t, x, _ in LATEX_CASES])
    for (tex, x, want), got in zip(LATEX_CASES, results):
        assert "value" in got, got
        assert abs(got["value"] - want) < 1e-9, (tex, got, want)


def test_bad_latex_is_rejected_with_a_message():
    bad = [r"\frac{1}", r"\sqrt", r"(x+1", r"x^", r"\foo x", r"x_1", r"\sin", r"$x$", r"\href{a}{b}"]
    for got in _run_latex([[t, 0] for t in bad]):
        assert "error" in got and got["error"], got


def test_custom_fields_take_latex():
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    assert '<script src="latex-input.js"></script>' in html
    # 預設的自訂函數本身就是 LaTeX
    assert r"f: '2\\sqrt{\\sin x}'" in html and r"a: '-\\sqrt{3}'" in html and r"b: '\\pi'" in html
    for d in re.findall(r"custom: \{[^}]*\}", html):
        assert "sqrt(" not in d and "exp(" not in d and "'pi'" not in d, d
    # 說明是條列，寫的是 LaTeX
    help_html = html[html.index('class="help"'):]
    help_html = help_html[:help_html.index("</ul>")]
    for t in (r"\frac", r"\sqrt", r"\sin", r"\pi", "^"):
        assert t in help_html, t
    # 舊的 math.js 寫法存檔不再讀
    assert "'i3d-custom'" not in html
