"""成績追蹤（entries/tools/grades）的測試：計算邏輯（grades.js）與頁面文字。

計算邏輯用 Node 跑 grades.js；情境都是虛構課程，不依賴 courses.json 的實際內容。
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
TOOL = ROOT / "entries" / "tools" / "grades"


def course(code, grade, credits=3, semester="1141", name=None):
    return {"course_code": code, "name": name or code, "semester": semester, "credits": credits,
            "grade": grade, "teacher": "某老師"}


def run(tmp_path, scenario):
    node = shutil.which("node")
    if not node:
        pytest.skip("沒有 Node，無法執行 grades.js")
    path = tmp_path / "scenario.json"
    path.write_text(json.dumps(scenario, ensure_ascii=False), encoding="utf-8")
    result = subprocess.run([node, "tests/grades_check.mjs", str(path)], cwd=ROOT,
                            capture_output=True, text=True, encoding="utf-8")
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


COURSES = [
    course("AAA0001", "A", 3, "1141"),     # 4.0
    course("AAA0002", "未定", 2, "1151"),  # 本學期還沒出成績（courses.json 實際用的寫法）
    course("AAA0003", "E*", 3, "1141"),    # 未通過，0 分
    course("AAA0004", "未登", 1, "1151"),  # 舊寫法，也是修習中
    course("AAA0005", "P", 2, "1133"),     # 通過、不計 GPA
    course("AAA0006", "B-", 0, "1133"),    # 0 學分：通過、不計 GPA
]

PROGRAMS = {
    "X": {
        "name": "測試主修", "applicable_year": 113,
        "categories": [
            {"name": "必修", "required_credits": 4,
             "match_rule": {"type": "course_codes", "values": ["AAA0001", "AAA0002", "AAA0003"]}},
            {"name": "自由選修", "required_credits": 10, "match_rule": {"type": "any"}},
        ],
    }
}


def test_undecided_and_unrecorded_grades_count_as_in_progress(tmp_path):
    """「未定」「未登」都是修習中：不算已取得、不算 GPA、不算未通過。"""
    s = run(tmp_path, {"courses": COURSES})["summary"]
    assert s["earnedCredits"] == 5       # A 3 + P 2 + B- 0
    assert s["pendingCredits"] == 3      # 未定 2 + 未登 1
    assert s["gpaCredits"] == 6          # A 3 + E* 3（P、0 學分、修習中不計）
    assert s["gpa"] == pytest.approx(2.0)
    assert s["count"] == 6
    assert s["failedCount"] == 1


def test_semester_stats_mark_the_in_progress_semester(tmp_path):
    sems = {x["semester"]: x for x in run(tmp_path, {"courses": COURSES})["semesters"]}
    assert list(sems) == ["1133", "1141", "1151"]
    assert sems["1151"]["inProgress"] is True and sems["1151"]["gpa"] is None
    assert sems["1151"]["pendingCredits"] == 3 and sems["1151"]["earnedCredits"] == 0
    assert sems["1141"]["inProgress"] is False and sems["1141"]["gpa"] == pytest.approx(2.0)
    assert sems["1141"]["earnedCredits"] == 3 and sems["1141"]["totalCredits"] == 6


def test_semester_labels(tmp_path):
    labels = run(tmp_path, {"courses": [], "labels": ["1121", "1132", "1133"]})["labels"]
    assert labels == {"1121": "112-1", "1132": "113-2", "1133": "113 暑期"}


def test_grade_distribution_is_ordered_best_first_and_skips_in_progress(tmp_path):
    dist = run(tmp_path, {"courses": COURSES})["distribution"]
    assert [d["grade"] for d in dist] == ["A", "B-", "E*", "P"]
    assert all(d["count"] == 1 for d in dist)


def test_audit_counts_in_progress_courses_as_pending_not_earned(tmp_path):
    r = run(tmp_path, {"courses": COURSES, "programs": PROGRAMS})["reports"]["X"]
    required, free = r["categories"]
    # 必修：A 3 已取得、未定 2 修習中（只補到上限 4 → 1）；E* 未通過不採計
    assert (required["earned"], required["pending"], required["remaining"]) == (3, 1, 0)
    assert {i["code"] for i in required["items"]} == {"AAA0001", "AAA0002"}
    # 自由選修：未登 1 修習中、P 2 與 B- 0 已取得；必修已經放了 AAA0001／AAA0002
    assert (free["earned"], free["pending"], free["remaining"]) == (2, 1, 7)
    assert (r["totalRequired"], r["totalEarned"], r["totalPending"], r["remaining"]) == (14, 5, 2, 7)


def test_course_beyond_category_limit_is_marked_overflow(tmp_path):
    courses = [course("AAA0001", "A", 3), course("AAA0002", "A", 3)]
    programs = {"X": {"name": "測試", "categories": [
        {"name": "必修", "required_credits": 3, "match_rule": {"type": "course_codes", "values": ["AAA0001", "AAA0002"]}}]}}
    items = run(tmp_path, {"courses": courses, "programs": programs})["reports"]["X"]["categories"][0]["items"]
    assert [i["status"] for i in items] == ["applied", "overflow"]


def test_exemption_is_marked(tmp_path):
    courses = [course("BBB0001", "B", 3)]
    programs = {"X": {"name": "測試", "categories": [
        {"name": "必修", "required_credits": 3, "match_rule": {
            "type": "course_codes", "values": ["CCC0001"],
            "exemptions": [{"target": "CCC0001", "taken": "BBB0001"}]}}]}}
    items = run(tmp_path, {"courses": courses, "programs": programs})["reports"]["X"]["categories"][0]["items"]
    assert [i["status"] for i in items] == ["exempted"]


def required(*courses):
    return {"type": "required_courses",
            "courses": [{"course_code": c, "name": n, "credits": k} for c, n, k in courses]}


def audit_category(tmp_path, courses, category):
    programs = {"X": {"name": "測試", "categories": [category]}}
    return run(tmp_path, {"courses": courses, "programs": programs})["reports"]["X"]["categories"][0]


def test_required_courses_not_taken_yet_are_listed_in_program_order(tmp_path):
    """SU（2027-01-02）：尚未修的必修列在必修的最下面。沒通過的也還要修；修習中的不算。"""
    cat = audit_category(tmp_path, [course("AAA0002", "未定", 2), course("AAA0003", "D*", 4)], {
        "name": "必修", "required_credits": 12, "match_rule": required(
            ("AAA0001", "甲", 3), ("AAA0002", "乙", 2), ("AAA0003", "丙", 4), ("AAA0004", "丁", 3))})
    assert [i["code"] for i in cat["items"]] == ["AAA0002"]
    assert cat["todo"] == [
        {"name": "甲", "credits": 3, "kind": "course", "retake": False},
        {"name": "丙", "credits": 4, "kind": "course", "retake": True},
        {"name": "丁", "credits": 3, "kind": "course", "retake": False}]


def test_exempted_required_course_is_not_listed_as_missing(tmp_path):
    rule = required(("CCC0001", "甲", 3))
    rule["exemptions"] = [{"taken": "BBB0001", "target": "CCC0001"}]
    cat = audit_category(tmp_path, [course("BBB0001", "B", 3)],
                         {"name": "必修", "required_credits": 3, "match_rule": rule})
    assert cat["todo"] == []


def test_elective_gap_is_one_row_named_after_the_requirement(tmp_path):
    """SU（2027-01-02）：還要修的選修以要求為名，例如 [AEU或AEC課程]，學分是還差的學分。"""
    category = {"name": "系選修", "required_credits": 8, "remaining_label": "AEU或AEC課程",
                "match_rule": {"type": "regex", "value": "^AE"}}
    cat = audit_category(tmp_path, [course("AEU0001", "A", 3), course("AEU0002", "未定", 3)], category)
    assert cat["todo"] == [{"name": "AEU或AEC課程", "credits": 2, "kind": "credits", "retake": False}]
    category["required_credits"] = 6
    full = audit_category(tmp_path, [course("AEU0001", "A", 3), course("AEU0002", "未定", 3)], category)
    assert full["todo"] == []


def test_sub_category_gaps_are_collected_and_default_to_the_category_name(tmp_path):
    cat = audit_category(tmp_path, [course("00UP001", "A", 1)], {
        "name": "校共同必修", "required_credits": 4, "sub_categories": [
            {"name": "中文", "required_credits": 2, "match_rule": {"type": "regex", "value": "^.{2}UA"}},
            {"name": "體育", "required_credits": 2, "match_rule": {"type": "regex", "value": "^.{2}UP"}}]})
    assert [(t["name"], t["credits"]) for t in cat["todo"]] == [("中文課程", 2), ("體育課程", 1)]


def test_program_json_required_courses_add_up():
    """必修清單的學分加總要等於該類別的應修學分，抓打錯的學分或漏掉的課。"""
    programs = json.loads((TOOL / "program.json").read_text(encoding="utf-8"))["programs"]
    checked = 0
    for program in programs.values():
        for cat in program["categories"]:
            rule = cat.get("match_rule", {})
            if rule.get("type") != "required_courses":
                continue
            checked += 1
            assert all(c["course_code"] and c["name"] for c in rule["courses"])
            assert sum(c["credits"] for c in rule["courses"]) == cat["required_credits"], (program["name"], cat["name"])
    assert checked == 3


def visible_text(html):
    html = re.sub(r"<(script|style)\b.*?</\1>", "", html, flags=re.S)
    html = re.sub(r"<!--.*?-->", "", html, flags=re.S)
    return re.sub(r"<[^>]+>", " ", html)


def test_page_has_no_developer_or_english_wording():
    """SU（2026-11-30）：介面簡單易懂，不放給開發者看的字，也不放英文說明。"""
    shown = visible_text((TOOL / "index.html").read_text(encoding="utf-8"))
    app = re.sub(r"^\s*//.*$", "", (TOOL / "app.js").read_text(encoding="utf-8"), flags=re.M)
    messages = " ".join(re.findall(r'"[^"\n]*"|`[^`\n]*`', app))
    messages = re.sub(r"\$\{[^}]*\}", "", messages)  # 模板字串裡的 ${…} 是程式碼，不是畫面文字
    for word in ("Transcript", "Overview", "Analytics", "Views", "Reload", "Ready", "credits", "records",
                 "Loading", "courses.json", "program.json", ">All<"):
        assert word not in shown, f"頁面上出現「{word}」"
        assert word not in messages or word.endswith(".json"), f"app.js 的提示文字出現「{word}」"


def test_page_title_matches_tool_listing():
    meta = json.loads((TOOL / "meta.json").read_text(encoding="utf-8"))
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    assert f"<title>{meta['title']}" in html


def test_page_follows_site_theme_and_has_no_unpinned_cdn_scripts():
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    assert "bambook-theme" in html and 'html[data-theme="dark"]' in html
    for src in re.findall(r'<script[^>]+src="(https?://[^"]+)"', html):
        assert re.search(r"@\d+\.\d+\.\d+", src), f"CDN 網址沒有固定版本：{src}"
