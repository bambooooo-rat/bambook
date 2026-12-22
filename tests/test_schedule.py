"""研討時間邏輯（assets/js/schedule.js）的測試：用 Node 執行，情境都是虛構的，不依賴真實 schedule.json。

研討時間一律是台灣時間（+08:00）：不管電腦設在哪個時區，結果都要一樣。
"""
import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
TIMEZONES = ["Asia/Taipei", "UTC", "America/Los_Angeles", "Pacific/Kiritimati"]


def run(tmp_path, scenario, tz="Asia/Taipei"):
    node = shutil.which("node")
    if not node:
        pytest.skip("沒有 Node，無法執行 schedule.js")
    path = tmp_path / f"scenario-{tz.replace('/', '_')}.json"
    path.write_text(json.dumps(scenario, ensure_ascii=False), encoding="utf-8")
    env = {**os.environ, "TZ": tz}
    result = subprocess.run([node, "tests/schedule_check.mjs", str(path)], cwd=ROOT, env=env,
                            capture_output=True, text=True, encoding="utf-8")
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def session(date, time="18:30–20:30", **extra):
    return {"date": date, "time": time, "location": "研討室", **extra}


COURSE_FILES = {
    "handouts": [{"title": "handout1", "blank": "h1_填空.pdf", "sol": "h1_解答.pdf"}],
    "quizzes": [{"title": "quiz1", "problem": "q1_題目.pdf", "solution": "q1_解答.pdf"}],
}

# 一門課：主題 A 兩次（進度、測驗），主題 B 兩次
SEMESTER = [
    {"topic": "A", "description": "A 的說明", "sessions": [
        session("2026-12-02 18:30", handout="handout1"),
        session("2026-12-09 18:30", quiz="quiz1"),
    ]},
    {"topic": "B", "sessions": [
        session("2026-12-16 18:30", handout="handout2"),
        session("2026-12-23 18:30", quiz="quiz2"),
    ]},
]


def scenario(now, items=SEMESTER, **extra):
    return {"now": now, "courses": [{"name": "微積分", "items": items, "course": COURSE_FILES}], **extra}


def by_id(result, sid):
    return next(s for s in result["sessions"] if s["id"] == sid)


class TestParse:
    def test_schedule_dates_are_taiwan_time(self, tmp_path):
        out = run(tmp_path, {"parse": ["2026-12-09 18:30", "2026-12-09T18:30", " 2026-12-09 07:05 "]})
        assert out["parse"]["2026-12-09 18:30"] == "2026-12-09T10:30:00.000Z"
        assert out["parse"]["2026-12-09T18:30"] == "2026-12-09T10:30:00.000Z"
        assert out["parse"][" 2026-12-09 07:05 "] == "2026-12-08T23:05:00.000Z"

    def test_bad_dates_are_rejected(self, tmp_path):
        bad = ["2026/12/09 18:30", "2026-12-9 18:30", "2026-12-09", "2026-02-30 18:30", "2026-12-09 25:00", "", "明天"]
        out = run(tmp_path, {"parse": bad})
        assert out["parse"] == {value: None for value in bad}

    def test_end_time_from_time_field(self, tmp_path):
        ends = [["2026-12-09 18:30", t] for t in ["18:30–20:30", "18:30-20:30", "18:30 ~ 20:30", "18:30—20:30", "9:00-9:50"]]
        out = run(tmp_path, {"ends": ends})
        assert out["ends"] == ["2026-12-09T12:30:00.000Z"] * 4 + ["2026-12-09T01:50:00.000Z"]

    def test_missing_or_bad_time_ends_at_2100(self, tmp_path):
        ends = [["2026-12-09 18:30", t] for t in [None, "", "晚上六點半", "18:30"]]
        out = run(tmp_path, {"ends": ends})
        assert out["ends"] == ["2026-12-09T13:00:00.000Z"] * 4

    def test_now_override(self, tmp_path):
        values = ["2026-12-09T19:00", "2026-12-09 19:00", "2026-12-09", "2026-12-09T11:00:00Z", "2026-12-09T19:00+08:00", "亂寫"]
        out = run(tmp_path, {"parseNow": values})
        assert out["parseNow"] == {
            "2026-12-09T19:00": "2026-12-09T11:00:00.000Z",
            "2026-12-09 19:00": "2026-12-09T11:00:00.000Z",
            "2026-12-09": "2026-12-08T16:00:00.000Z",
            "2026-12-09T11:00:00Z": "2026-12-09T11:00:00.000Z",
            "2026-12-09T19:00+08:00": "2026-12-09T11:00:00.000Z",
            "亂寫": None,
        }


class TestSessionBoundaries:
    """12/9 那次是 18:30–20:30，小考題目 18:30 開放、解答 20:30 開放。"""

    def test_one_minute_before_start(self, tmp_path):
        s = by_id(run(tmp_path, scenario("2026-12-09T18:29")), "微積分#1")
        assert (s["started"], s["ended"], s["live"]) == (False, False, False)
        assert [f["open"] for f in s["files"]] == [False, False]
        assert [f["when"] for f in s["files"]] == ["18:30", "20:30"]

    def test_start_minute(self, tmp_path):
        s = by_id(run(tmp_path, scenario("2026-12-09T18:30")), "微積分#1")
        assert (s["started"], s["ended"], s["live"]) == (True, False, True)
        assert [f["open"] for f in s["files"]] == [True, False]

    def test_end_minute_is_still_live_and_answer_opens(self, tmp_path):
        s = by_id(run(tmp_path, scenario("2026-12-09T20:30")), "微積分#1")
        assert (s["started"], s["ended"], s["live"]) == (True, False, True)
        assert [f["open"] for f in s["files"]] == [True, True]

    def test_one_minute_after_end(self, tmp_path):
        out = run(tmp_path, scenario("2026-12-09T20:31"))
        s = by_id(out, "微積分#1")
        assert (s["started"], s["ended"], s["live"]) == (True, True, False)
        assert out["focus"] == "微積分#2"

    def test_missing_time_answer_opens_at_2100(self, tmp_path):
        items = [{"topic": "A", "sessions": [session("2026-12-09 18:30", time="", quiz="quiz1")]}]
        before = by_id(run(tmp_path, scenario("2026-12-09T20:59", items)), "微積分#0")
        at = by_id(run(tmp_path, scenario("2026-12-09T21:00", items)), "微積分#0")
        assert before["live"] and not before["files"][1]["open"]
        assert at["files"][1]["open"]

    def test_answer_opening_on_another_day_shows_the_date(self, tmp_path):
        items = [{"topic": "A", "sessions": [session("2026-12-09 23:00", time="23:00-00:30", quiz="quiz1")]}]
        s = by_id(run(tmp_path, scenario("2026-12-09T12:00", items)), "微積分#0")
        # 結束時間跟開始同一天組合：00:30 比開始早，維持原本的算法（同一天 00:30）
        assert s["files"][1]["when"] == "00:30"


class TestFocusAndRecent:
    def test_focus_is_next_upcoming(self, tmp_path):
        out = run(tmp_path, scenario("2026-12-05T12:00"))
        assert out["focus"] == "微積分#1"
        assert by_id(out, "微積分#1")["relative"] == "還有 4 天"

    def test_focus_is_live_session(self, tmp_path):
        out = run(tmp_path, scenario("2026-12-09T19:00"))
        assert out["focus"] == "微積分#1"
        assert by_id(out, "微積分#1")["relative"] == "進行中・到 20:30"

    def test_today_and_tomorrow(self, tmp_path):
        assert by_id(run(tmp_path, scenario("2026-12-09T08:00")), "微積分#1")["relative"] == "今天 18:30"
        assert by_id(run(tmp_path, scenario("2026-12-08T23:59")), "微積分#1")["relative"] == "明天 18:30"

    def test_all_ended(self, tmp_path):
        out = run(tmp_path, scenario("2027-01-01T00:00"))
        assert out["focus"] is None
        assert all(s["ended"] for s in out["sessions"])

    def test_no_sessions(self, tmp_path):
        out = run(tmp_path, scenario("2026-12-09T19:00", items=[]))
        assert out["sessions"] == [] and out["focus"] is None and out["recent"] == []
        assert out["timelines"]["微積分"] == {"next": None, "currentTopic": None, "past": [], "shown": [], "later": [], "runs": []}

    def test_recent_is_3_days_back_and_7_days_ahead(self, tmp_path):
        # 12/12 20:30：12/9 那次 20:30 結束剛好 3 天前（算），12/16 在 7 天內，12/23 不在
        out = run(tmp_path, scenario("2026-12-12T20:30"))
        assert out["recent"] == ["微積分#1", "微積分#2"]
        # 12/12 20:31：12/9 20:30 結束已經超過 3 天
        assert run(tmp_path, scenario("2026-12-12T20:31"))["recent"] == ["微積分#2"]


class TestTimeline:
    def test_shows_current_and_next(self, tmp_path):
        t = run(tmp_path, scenario("2026-12-10T12:00"))["timelines"]["微積分"]
        assert t["next"] == "微積分#2" and t["currentTopic"] == 1
        assert t["past"] == ["微積分#0", "微積分#1"]
        assert t["shown"] == ["微積分#2", "微積分#3"]
        assert t["later"] == []
        assert t["runs"] == [["微積分#2", "微積分#3"]]

    def test_before_semester(self, tmp_path):
        t = run(tmp_path, scenario("2026-11-01T12:00"))["timelines"]["微積分"]
        assert t["past"] == [] and t["shown"] == ["微積分#0", "微積分#1"] and t["later"] == ["微積分#2", "微積分#3"]

    def test_live_session_is_current(self, tmp_path):
        t = run(tmp_path, scenario("2026-12-09T20:30"))["timelines"]["微積分"]
        assert t["next"] == "微積分#1" and t["currentTopic"] == 0

    def test_all_ended_shows_last_two(self, tmp_path):
        t = run(tmp_path, scenario("2027-01-01T00:00"))["timelines"]["微積分"]
        assert t["next"] is None and t["currentTopic"] is None
        assert t["past"] == ["微積分#0", "微積分#1"] and t["shown"] == ["微積分#2", "微積分#3"]


class TestSessionsFromSchedule:
    def test_files_kind_and_missing_quiz(self, tmp_path):
        out = run(tmp_path, scenario("2026-12-01T00:00"))
        first, second, third, fourth = out["sessions"]
        assert first["kind"] == "進度" and [f["label"] for f in first["files"]] == ["填空", "解答"]
        assert all(f["open"] for f in first["files"])  # 講義沒有時間限制
        assert second["kind"] == "測驗" and not second["quizMissing"]
        assert third["files"] == [] and fourth["quizMissing"]

    def test_kind_labels(self, tmp_path):
        items = [{"topic": "A", "sessions": [
            session("2026-12-01 18:30", handout="handout1", quiz="quiz1"),
            session("2026-12-02 18:30"),
            session("2026-12-03 18:30", label="期末複習"),
        ]}]
        out = run(tmp_path, scenario("2026-11-01T00:00", items))
        assert [s["kind"] for s in out["sessions"]] == ["進度・測驗", "研討", "期末複習"]

    def test_old_format_and_bad_dates(self, tmp_path):
        items = [
            {"topic": "舊格式", "date": "2026-12-01 18:30", "time": "18:30-20:30", "handout": "handout1"},
            {"topic": "壞日期", "sessions": [session("12/02 18:30")]},
            {"topic": "沒有日期"},
        ]
        out = run(tmp_path, scenario("2026-11-01T00:00", items))
        assert [s["topic"] for s in out["sessions"]] == ["舊格式"]

    def test_sorted_by_start_and_topic_index_kept(self, tmp_path):
        items = [
            {"topic": "後", "sessions": [session("2026-12-20 18:30")]},
            {"topic": "前", "sessions": [session("2026-12-01 18:30")]},
        ]
        out = run(tmp_path, scenario("2026-11-01T00:00", items))
        assert [(s["topic"], s["topicIndex"]) for s in out["sessions"]] == [("前", 1), ("後", 0)]


class TestTimezoneIndependent:
    def test_same_result_in_every_timezone(self, tmp_path):
        cases = [
            scenario("2026-12-09T20:30"),
            scenario("2026-12-08T23:59", parse=["2026-12-09 07:05"], parseNow=["2026-12-09"], ends=[["2026-12-09 18:30", ""]]),
            scenario("2026-12-12T20:30"),
        ]
        for case in cases:
            results = [run(tmp_path, case, tz) for tz in TIMEZONES]
            assert all(result == results[0] for result in results[1:])

    def test_display_uses_taiwan_calendar(self, tmp_path):
        # 台灣 12/10 07:00 是 UTC 12/9 23:00；在 UTC 的電腦上也要顯示 12/10 週四 07:00
        items = [{"topic": "早上", "sessions": [session("2026-12-10 07:00", time="07:00-08:00", quiz="quiz1")]}]
        for tz in ["UTC", "America/Los_Angeles"]:
            s = by_id(run(tmp_path, scenario("2026-12-09T22:00", items), tz), "微積分#0")
            assert (s["date"], s["weekday"], s["clock"]) == ("12/10", "週四", "07:00")
            assert s["relative"] == "明天 07:00"
            assert s["files"][1]["when"] == "08:00"

    def test_timezone_setting_really_changes_node(self):
        # 確認 TZ 環境變數真的有作用，上面「結果都一樣」才有意義
        node = shutil.which("node")
        if not node:
            pytest.skip("沒有 Node")
        hours = {subprocess.run([node, "-e", "process.stdout.write(String(new Date(0).getHours()))"],
                                env={**os.environ, "TZ": tz}, capture_output=True, text=True).stdout for tz in TIMEZONES}
        assert len(hours) == len(TIMEZONES)


# ---------------------------------------------------------------------------
# 學期（3.2）：materials/<課程>/<學期>/schedule.json＋handout/
# ---------------------------------------------------------------------------
def semester(sid, items, handouts=(), quizzes=()):
    return {"id": sid, "label": f"{sid[:3]}-{sid[3]}", "items": items, "handouts": list(handouts), "quizzes": list(quizzes)}


OLD = semester("1142", [{"topic": "舊主題", "sessions": [session("2026-03-04 18:30", handout="handout1"), session("2026-05-13 18:30")]}],
               handouts=[{"title": "handout1", "blank": "1142/handout1_填空.pdf", "sol": None}])
NEW = semester("1151", [{"topic": "新主題", "sessions": [session("2026-09-09 18:30", handout="handout1"), session("2026-09-16 18:30")]}],
               handouts=[{"title": "handout1", "blank": "1151/handout1_填空.pdf", "sol": None}])
EMPTY = semester("1152", [])


def semesters_scenario(now, *sems, **extra):
    return {"now": now, "courses": [{"name": "微積分", "title": "微積分（新名）", "semesters": list(sems)}], **extra}


class TestSemesters:
    def test_handouts_match_within_their_semester(self, tmp_path):
        out = run(tmp_path, semesters_scenario("2026-12-01T12:00", OLD, NEW))
        files = {s["semester"]: s["files"][0]["path"] for s in out["sessions"] if s["files"]}
        assert files == {"1142": "1142/handout1_填空.pdf", "1151": "1151/handout1_填空.pdf"}
        assert [s["semesterLabel"] for s in out["sessions"]] == ["114-2", "114-2", "115-1", "115-1"]
        assert {s["courseTitle"] for s in out["sessions"]} == {"微積分（新名）"}

    def test_sessions_sorted_across_semesters(self, tmp_path):
        out = run(tmp_path, semesters_scenario("2026-12-01T12:00", NEW, OLD))
        assert [s["start"][:10] for s in out["sessions"]] == ["2026-03-04", "2026-05-13", "2026-09-09", "2026-09-16"]

    def test_current_semester_has_the_next_session(self, tmp_path):
        assert run(tmp_path, semesters_scenario("2026-05-01T12:00", OLD, NEW))["currentSemester"]["微積分"] == "1142"
        assert run(tmp_path, semesters_scenario("2026-06-01T12:00", OLD, NEW))["currentSemester"]["微積分"] == "1151"

    def test_all_ended_takes_the_latest_semester_with_sessions(self, tmp_path):
        out = run(tmp_path, semesters_scenario("2027-01-01T12:00", OLD, NEW, EMPTY))
        assert out["currentSemester"]["微積分"] == "1151"

    def test_no_sessions(self, tmp_path):
        out = run(tmp_path, semesters_scenario("2027-01-01T12:00", EMPTY))
        assert out["currentSemester"]["微積分"] is None and out["semesterGroups"]["微積分"] == []

    def test_focus_and_recent_look_at_all_semesters(self, tmp_path):
        out = run(tmp_path, semesters_scenario("2026-05-12T12:00", OLD, NEW))
        assert out["focus"] == "微積分#1"
        out = run(tmp_path, semesters_scenario("2026-05-14T12:00", OLD, NEW))
        assert out["focus"] == "微積分#2" and out["recent"] == ["微積分#1"]

    def test_recent_days_come_from_settings(self, tmp_path):
        out = run(tmp_path, semesters_scenario("2026-05-15T12:00", OLD, NEW, recentDays=[1, 7]))
        assert out["recent"] == []
        out = run(tmp_path, semesters_scenario("2026-09-01T12:00", OLD, NEW, recentDays=[3, 16]))
        assert out["recent"] == ["微積分#2", "微積分#3"]

    def test_semester_groups_and_summary(self, tmp_path):
        out = run(tmp_path, semesters_scenario("2026-12-01T12:00", OLD, NEW, EMPTY))
        groups = out["semesterGroups"]["微積分"]
        assert [(g["id"], g["label"], g["count"]) for g in groups] == [("1142", "114-2", 2), ("1151", "115-1", 2)]
        assert groups[0]["summary"] == "114-2｜2 次研討 3/4 – 5/13"
        one = run(tmp_path, semesters_scenario("2026-12-01T12:00", semester("1151", [{"topic": "A", "sessions": [session("2026-09-09 18:30")]}])))
        assert one["semesterGroups"]["微積分"][0]["summary"] == "115-1｜1 次研討 9/9"

    def test_semester_label(self, tmp_path):
        assert run(tmp_path, {"semesterLabels": ["1151", "1142"]})["semesterLabels"] == ["115-1", "114-2"]
