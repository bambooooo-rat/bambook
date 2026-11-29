"""網頁版學期曆（entries/tools/semester-calendar）的測試。

版面以 Python 版（X:\\30_academics\\師大課表\\semister-schedule\\pdf_builder.py）為標準答案：
fixtures/semester-calendar.json 由那邊的 export_layout_fixture.py 產生，記錄每條線、每段文字。
這裡用 Node 跑 layout.js 算同樣的案例，逐項比對，誤差要小於 0.01pt。
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
TOOL = ROOT / "entries" / "tools" / "semester-calendar"
FIXTURE = ROOT / "tests" / "fixtures" / "semester-calendar.json"
TOL = 0.01


def load_fixture():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def js_layouts():
    node = shutil.which("node")
    if not node:
        pytest.skip("沒有 Node，無法執行 layout.js")
    result = subprocess.run([node, "tests/semester_calendar_layout.mjs", str(FIXTURE)], cwd=ROOT,
                            capture_output=True, text=True, encoding="utf-8")
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def line_key(line):
    return tuple(round(v, 2) for v in line)


def text_key(t):
    return (t["text"], t["align"], round(t["x"], 2), round(t["y"], 2))


def assert_lines_match(expected, actual, case):
    assert len(actual) == len(expected), f"{case}：線段數量 Python {len(expected)}、JS {len(actual)}"
    for e, a in zip(sorted(expected, key=line_key), sorted(actual, key=line_key)):
        assert all(abs(x - y) < TOL for x, y in zip(e, a)), f"{case}：線段 Python {e}、JS {a}"


def assert_texts_match(expected, actual, case):
    assert len(actual) == len(expected), f"{case}：文字數量 Python {len(expected)}、JS {len(actual)}"
    for e, a in zip(sorted(expected, key=text_key), sorted(actual, key=text_key)):
        where = f"{case}：「{e['text']}」Python {e}、JS {a}"
        assert a["text"] == e["text"] and a["align"] == e["align"], where
        assert abs(a["x"] - e["x"]) < TOL and abs(a["y"] - e["y"]) < TOL, where
        assert abs(a["size"] - e["size"]) < TOL, where
        assert all(abs(x - y) < 1e-6 for x, y in zip(a["color"], e["color"])), where


@pytest.mark.parametrize("case", [c["name"] for c in load_fixture()["cases"]])
def test_layout_matches_python_reference(js_layouts, case):
    expected = next(c for c in load_fixture()["cases"] if c["name"] == case)
    actual = js_layouts[case]
    assert_lines_match(expected["lines"], actual["lines"], case)
    assert_texts_match(expected["texts"], actual["texts"], case)


def test_fixture_was_made_with_the_bundled_font():
    assert (TOOL / "fonts" / load_fixture()["font"]).is_file()
    assert (TOOL / "fonts" / "OFL.txt").is_file(), "字型放上網站要附 OFL 授權全文"


def test_tool_is_listed_as_public_entry():
    meta = json.loads((TOOL / "meta.json").read_text(encoding="utf-8"))
    assert meta["type"] == "tool" and meta.get("visibility", "public") == "public"
    assert (TOOL / "index.html").is_file()


def visible_text(html):
    html = re.sub(r"<(script|style)\b.*?</\1>", "", html, flags=re.S)
    html = re.sub(r"<!--.*?-->", "", html, flags=re.S)
    return re.sub(r"<[^>]+>", " ", html)


def test_page_has_no_developer_wording():
    """SU（2026-11-30）：介面要簡單易懂，不要「版面仿造…」這類給開發者看的說明。"""
    shown = visible_text((TOOL / "index.html").read_text(encoding="utf-8"))
    app = (TOOL / "app.js").read_text(encoding="utf-8")
    messages = " ".join(re.findall(r'"[^"\n]*"|`[^`\n]*`', re.sub(r"^\s*//.*$", "", app, flags=re.M)))
    for word in ("Python", "標準答案", "仿照", "JSON", "fontkit", "pdf-lib", "OFL", "字型"):
        assert word not in shown, f"頁面上出現「{word}」"
        assert word not in messages or word == "JSON", f"app.js 的提示文字出現「{word}」"


def test_page_does_not_ship_a_real_schedule():
    """課表只存在使用者自己的瀏覽器；頁面原始碼不能內建任何課程。"""
    for name in ("index.html", "app.js"):
        text = (TOOL / name).read_text(encoding="utf-8")
        assert "schedule_data.json" not in text or name == "app.js"
        for course in ("代數", "微幾", "科導", "複變", "通原"):
            assert course not in text, f"{name} 裡出現課名「{course}」"
