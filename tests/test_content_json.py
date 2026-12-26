"""3.2：學期資料夾、course.json、links.json、site.json、unlisted／草稿、中文驗證訊息。

在暫存資料夾建假網站，跑 build-index.py 與 validate-content.py 的函式。
"""
import importlib.util
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools"
PDF = b"%PDF-1.4\n"


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, TOOLS / filename)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text if isinstance(text, str) else json.dumps(text, ensure_ascii=False, indent=2), encoding="utf-8")


def pdf(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(PDF)


@pytest.fixture
def site(tmp_path):
    build = load("build_index_t32", "build-index.py")
    validate = load("validate_content_t32", "validate-content.py")
    build.configure(tmp_path)
    validate.configure(tmp_path)
    (tmp_path / "content").mkdir()
    (tmp_path / "materials").mkdir()
    return build, validate, tmp_path


def session(date, **kw):
    return {"date": date, "time": "18:30–20:30", **kw}


def item(file, group="Handout", name="填空", **kw):
    return {"group": group, "name": name, "file": file, **kw}


def messages(validate, *functions):
    out = []
    for fn in functions:
        fn(out)
    return out


def only(msgs, level):
    return [m for m in msgs if m.startswith(level)]


# ---------------------------------------------------------------------------
# 規則模組
# ---------------------------------------------------------------------------
class TestRules:
    rules = load("content_rules_t32", "content_rules.py")

    def test_semester(self):
        assert self.rules.is_semester("1151") and self.rules.is_semester("1142")
        assert not self.rules.is_semester("115-1") and not self.rules.is_semester("1153") and not self.rules.is_semester("handout")
        assert self.rules.semester_label("1142") == "114-2"

    def test_join_names(self):
        j = self.rules.join_names
        assert (j([]), j(["A"]), j(["A", "B"]), j(["A", "B", "C"])) == ("", "A", "A與B", "A、B與C")

    def test_field_problems_suggests_closest(self):
        problems = self.rules.field_problems({"tittle": "A", "order": "1", "archived": 1}, self.rules.COURSE_FIELDS)
        text = " ".join(" ".join(p) for p in problems)
        assert "tittle" in text and "「title」" in text
        assert "「order」要是數字" in text
        assert "「archived」要是true 或 false" in text

    def test_scripts_share_the_rules(self):
        """檔名與欄位規則只寫在 content_rules.py。"""
        for name in ("build-index.py", "validate-content.py"):
            source = (TOOLS / name).read_text(encoding="utf-8")
            assert "import content_rules" in source
            for duplicated in ("SESSION_FIELDS =", "def parse_front_matter", "^\\d{4}-\\d{2}-\\d{2}"):
                assert duplicated not in source, f"{name} 又寫了一份規則：{duplicated}"


# ---------------------------------------------------------------------------
# 索引
# ---------------------------------------------------------------------------
class TestBuildMaterials:
    def test_semesters_list_their_own_files(self, site):
        """每學期列出自己資料夾裡的 PDF（檔名、子資料夾都不限），路徑從學期資料夾算起。"""
        build, _, root = site
        course = root / "materials" / "微積分"
        write(course / "1142" / "schedule.json", [{"topic": "舊", "sessions": [session("2026-03-04", files=[item("handout/a.pdf")])]}])
        pdf(course / "1142" / "handout" / "a.pdf")
        write(course / "1151" / "schedule.json", [{"topic": "新", "sessions": [
            session("2026-09-09", files=[item("handout/a_填空版.pdf"), item("handout/a_sol.pdf", name="解答"), item("exam/mock.pdf", "Mock Exam")]),
            session("2026-09-16", files=[item("handout/還沒放.pdf")]),
            session("2026-09-23")]}])
        for name in ("handout/a_填空版.pdf", "handout/a_sol.pdf", "exam/mock.pdf", "沒用到.pdf"):
            pdf(course / "1151" / name)
        pdf(course / "textbook" / "課本 - 作者 - 2e.pdf")
        data = build.build_manifest()["materials"]["微積分"]
        assert [(s["id"], s["label"]) for s in data["semesters"]] == [("1142", "114-2"), ("1151", "115-1")]
        old, new = data["semesters"]
        assert old["schedule"] == "materials/微積分/1142/schedule.json"
        assert old["files"] == ["handout/a.pdf"]
        assert new["files"] == ["exam/mock.pdf", "handout/a_sol.pdf", "handout/a_填空版.pdf", "沒用到.pdf"]
        # 教材頁的「N 份研討資料」：每次研討的每一組算一份，檔案都還沒放上的不算
        assert (old["resources"], new["resources"]) == (1, 2)
        assert data["textbooks"][0]["title"] == "課本"

    def test_bad_schedule_does_not_break_the_index(self, site):
        build, _, root = site
        write(root / "materials" / "微積分" / "1151" / "schedule.json", [{"topic": "A", "sessions": [
            "壞掉", session("2026-09-09", files="a.pdf"), session("2026-09-09", files=["a.pdf", {"file": 3}])]}, 5])
        assert build.build_manifest()["materials"]["微積分"]["semesters"][0]["resources"] == 0

    def test_course_json_and_order(self, site):
        build, _, root = site
        for name in ("乙課", "甲課", "丙課"):
            (root / "materials" / name).mkdir()
        write(root / "materials" / "甲課" / "course.json", {"title": "甲課（新名）", "intro": "甲課的介紹。", "order": 1})
        write(root / "materials" / "丙課" / "course.json", {"archived": True})
        materials = build.build_manifest()["materials"]
        # 有 order 的排前面（小的在前），其餘照名稱（Unicode 順序）；封存的課也在索引裡（網址仍可用）
        assert list(materials) == ["甲課", "丙課", "乙課"]
        assert materials["甲課"]["title"] == "甲課（新名）" and materials["甲課"]["intro"] == "甲課的介紹。"
        assert materials["乙課"]["title"] == "乙課" and materials["乙課"]["intro"] == "" and materials["乙課"]["archived"] is False
        assert materials["丙課"]["archived"] is True

    def test_links_json(self, site):
        build, _, root = site
        write(root / "materials" / "微積分" / "practice" / "links.json", [
            {"title": "考古題", "url": "https://example.com/exam"},
            {"title": "等化器", "url": "entries/tools/eq/"},
        ])
        write(root / "materials" / "微積分" / "practice" / "links.txt", "舊|https://old.example.com")
        links = build.build_manifest()["materials"]["微積分"]["practice"]["links"]
        assert links == [{"title": "考古題", "url": "https://example.com/exam"}, {"title": "等化器", "url": "entries/tools/eq/"}]

    def test_course_short_page_uses_intro(self, site):
        build, _, root = site
        write(root / "materials" / "微積分" / "course.json", {"intro": "微積分的講義與研討。"})
        build.build_short_pages(build.build_manifest())
        page = (root / "c" / "微積分" / "index.html").read_text(encoding="utf-8")
        assert 'content="微積分的講義與研討。"' in page


class TestSiteJson:
    def test_courses_and_numbers(self, site):
        build, _, root = site
        for name in ("微積分乙", "工程數學", "舊課"):
            (root / "materials" / name).mkdir()
        write(root / "materials" / "舊課" / "course.json", {"archived": True})
        write(root / "site.json", {
            "intro": "{courses}課輔社群的講義。", "email": "me@example.com",
            "disclaimer": ["給{courses}用。", "寫信到 {email}。"], "home_articles": 2,
        })
        s = build.build_manifest()["site"]
        assert s["intro"] == "工程數學與微積分乙課輔社群的講義。"
        assert s["disclaimer"] == ["給工程數學與微積分乙用。", "寫信到 {email}。"]
        assert s["email"] == "me@example.com"
        assert (s["home_articles"], s["recent_days_before"], s["recent_days_after"], s["course_articles"], s["footer_items"]) == (2, 3, 7, 6, 4)
        assert s["materials_intro"] == ""  # 沒寫的文字是空白，不在程式裡放預設文字

    def test_index_html_meta_written(self, site):
        build, _, root = site
        (root / "materials" / "微積分乙").mkdir()
        write(root / "site.json", {"intro": "{courses}的資料 <站>，信箱 {email}。", "email": "me@example.com"})
        write(root / "index.html", '<head>\n  <meta name="description" content="舊的說明">\n  <title>Bambook</title>\n</head>\n')
        build.write_index_meta(build.build_manifest()["site"])
        html = (root / "index.html").read_text(encoding="utf-8")
        assert '<meta name="description" content="微積分乙的資料 &lt;站&gt;，信箱 me@example.com。">' in html
        assert "<title>Bambook</title>" in html

    def test_real_index_html_matches_site_json(self):
        """真實網站：index.html 的 description 是 build-index 從 site.json 寫進去的（hook 會更新）。"""
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        site_json = json.loads((ROOT / "site.json").read_text(encoding="utf-8"))
        assert "{courses}" in site_json["intro"]
        assert "課輔社群" in html.split('name="description" content="')[1].split('"')[0]


class TestVisibility:
    def test_unlisted_article_kept_with_flag(self, site):
        build, _, root = site
        write(root / "content" / "微積分" / "2026-01-01-a.md", "---\ntitle: 公開\n---\n本文")
        write(root / "content" / "微積分" / "2026-01-02-b.md", "---\ntitle: 不列出\nvisibility: unlisted\n---\n本文")
        articles = {a["title"]: a for a in build.build_public_articles()}
        assert articles["公開"]["visibility"] == "public"
        assert articles["不列出"]["visibility"] == "unlisted"

    def test_drafts_only_with_flag(self, site):
        build, _, root = site
        write(root / "content" / "_drafts" / "2026-01-01-wip.md", "---\ntitle: 草稿\n---\n本文")
        assert build.build_public_articles() == []
        assert [a["title"] for a in build.build_public_articles(drafts=True)] == ["草稿"]

    def test_drafts_folder_is_gitignored(self):
        assert "content/_drafts/" in (ROOT / ".gitignore").read_text(encoding="utf-8").splitlines()

    def test_hook_never_builds_drafts(self):
        hook = (ROOT / "scripts" / "hooks" / "pre-commit").read_text(encoding="utf-8")
        assert "--drafts" not in hook

    def test_unlisted_entry(self, site):
        build, _, root = site
        tool = root / "entries" / "tools" / "t"
        write(tool / "index.html", "<title>T</title>")
        write(tool / "meta.json", {"title": "T", "summary": "s", "visibility": "unlisted"})
        assert build.build_entries()[0]["visibility"] == "unlisted"

    def test_front_matter_comes_from_index(self):
        """site.js 不再自己解析 front matter（標題、日期、tags 由索引提供）。"""
        js = (ROOT / "assets" / "js" / "site.js").read_text(encoding="utf-8")
        assert "function parseFrontMatter" not in js and "function stripFrontMatter" in js


# ---------------------------------------------------------------------------
# 驗證訊息
# ---------------------------------------------------------------------------
class TestValidate:
    def course(self, root):
        return root / "materials" / "微積分"

    def test_json_syntax_error_has_line(self, site):
        _, validate, root = site
        write(self.course(root) / "1151" / "schedule.json", '[\n  {"topic": "A",\n   "sessions": [\n     {"date": "2026-09-09" "time": "18:30–20:30"}\n   ]}\n]')
        msg = only(messages(validate, validate.validate_materials), "ERROR")
        assert len(msg) == 1 and "materials/微積分/1151/schedule.json" in msg[0] and "第 4 行" in msg[0] and "少了逗號" in msg[0]

    def test_unknown_field_suggests_closest(self, site):
        _, validate, root = site
        write(self.course(root) / "1151" / "schedule.json", [{"tpoic": "A", "sessions": [session("2026-09-09", lcoation="教室")]}])
        msgs = only(messages(validate, validate.validate_materials), "ERROR")
        assert any("tpoic" in m and "「topic」" in m and "第 3 行" in m for m in msgs), msgs
        assert any("lcoation" in m and "「location」" in m for m in msgs), msgs

    def test_type_error(self, site):
        _, validate, root = site
        write(self.course(root) / "course.json", {"archived": "yes"})
        msgs = only(messages(validate, validate.validate_materials), "ERROR")
        assert any("course.json" in m and "archived" in m and "true 或 false" in m for m in msgs), msgs

    def schedule(self, site, *sessions):
        _, validate, root = site
        write(self.course(root) / "1151" / "schedule.json", [{"topic": "A", "sessions": list(sessions)}])
        return messages(validate, validate.validate_materials)

    def test_bad_date_and_time_are_errors(self, site):
        msgs = only(self.schedule(site, {"date": "12/9", "time": "18:30–20:30"}, {"date": "2026-12-16", "time": "晚上"},
                                  {"date": "2026-02-30", "time": "18:30–20:30"}, {"date": "2026-12-17", "time": "20:30–18:30"},
                                  {"date": "2026-12-18", "time": "18:30–25:00"}), "ERROR")
        assert len(msgs) == 5, msgs
        assert any("12/9" in m and "2026-12-09" in m for m in msgs) and any("2026-02-30" in m for m in msgs), msgs
        assert any("晚上" in m and "18:30–20:30" in m for m in msgs), msgs
        assert any("20:30–18:30" in m and "結束" in m for m in msgs) and any("18:30–25:00" in m for m in msgs), msgs

    def test_date_with_a_clock_says_to_remove_it(self, site):
        msgs = only(self.schedule(site, {"date": "2026-12-09 18:30", "time": "18:30–20:30"}), "ERROR")
        assert len(msgs) == 1 and "只寫日期" in msgs[0] and '"2026-12-09"' in msgs[0], msgs

    def test_date_and_time_are_required(self, site):
        msgs = only(self.schedule(site, {"date": "2026-12-09"}, {"time": "18:30–20:30"}), "ERROR")
        assert len(msgs) == 2 and any("少了 time" in m for m in msgs) and any("少了 date" in m for m in msgs), msgs

    def test_old_handout_and_quiz_fields_point_to_files(self, site):
        msgs = only(self.schedule(site, session("2026-12-09", handout="handout1"), session("2026-12-16", quiz="quiz1")), "ERROR")
        assert len(msgs) == 2 and all('"files"' in m for m in msgs), msgs

    def test_file_items_are_checked(self, site):
        _, _, root = site
        pdf(self.course(root) / "1151" / "a.pdf")
        msgs = only(self.schedule(site, session("2026-12-09", files=[
            item("a.pdf", open="later"), {"group": "Handout", "file": "a.pdf"}, item("a.pdf", nmae="x"), "a.pdf",
            item("../1142/a.pdf"), item("handout\\a.pdf"), item("a.docx")])), "ERROR")
        assert any("later" in m and "start" in m and "end" in m for m in msgs), msgs
        assert any("少了 name" in m for m in msgs), msgs
        assert any("nmae" in m and "「name」" in m for m in msgs), msgs
        assert any("{" in m and "第 4 個" in m for m in msgs), msgs
        assert any("../1142/a.pdf" in m for m in msgs) and any("handout\\a.pdf" in m for m in msgs) and any("a.docx" in m for m in msgs), msgs
        assert len(msgs) == 7, msgs

    def test_quiz_without_open_warns(self, site):
        """小考漏寫 open 會讓答案一放上就看得到。"""
        _, _, root = site
        for name in ("quiz1_題目.pdf", "quiz1_解答.pdf"):
            pdf(self.course(root) / "1151" / "handout" / name)
        msgs = self.schedule(site, session("2026-12-09", files=[
            item("handout/quiz1_題目.pdf", "Quiz", "題目", open="start"), item("handout/quiz1_解答.pdf", "Quiz", "解答")]))
        assert len(msgs) == 1 and msgs[0].startswith("WARN") and "quiz1_解答.pdf" in msgs[0] and '"open": "end"' in msgs[0], msgs

    def test_bad_semester_folder(self, site):
        _, validate, root = site
        pdf(self.course(root) / "115-1" / "handout" / "handout1_填空.pdf")
        msgs = only(messages(validate, validate.validate_materials), "ERROR")
        assert any("115-1" in m and "1151" in m for m in msgs), msgs

    def test_case_mismatch(self, site):
        _, _, root = site
        pdf(self.course(root) / "1151" / "handout" / "handout1.pdf")
        msgs = self.schedule(site, session("2026-09-09", files=[item("handout/Handout1.pdf")]))
        assert len(msgs) == 1 and msgs[0].startswith("ERROR"), msgs
        assert "Handout1" in msgs[0] and "大小寫" in msgs[0] and "handout/handout1.pdf" in msgs[0], msgs

    def test_links_json_internal_path(self, site):
        _, validate, root = site
        write(root / "entries" / "tools" / "eq" / "index.html", "x")
        write(self.course(root) / "practice" / "links.json", [
            {"title": "等化器", "url": "entries/tools/eq/"},
            {"title": "不存在", "url": "entries/tools/nope/"},
            {"title": "站內完整網址", "url": "https://bambooooo-rat.github.io/bambook/entries/tools/gone/"},
            {"title": "外部", "url": "https://example.com/"},
        ])
        msgs = only(messages(validate, validate.validate_materials), "ERROR")
        assert len(msgs) == 2 and any("entries/tools/nope/" in m for m in msgs) and any("gone" in m for m in msgs), msgs

    def test_old_layout_is_error(self, site):
        _, validate, root = site
        write(self.course(root) / "practice" / "links.txt", "A|https://example.com")
        write(self.course(root) / "schedule.json", [])
        pdf(self.course(root) / "handout" / "handout1_填空.pdf")
        msgs = only(messages(validate, validate.validate_materials), "ERROR")
        assert any("links.txt" in m and "links.json" in m for m in msgs), msgs
        assert any(m.count("schedule.json") and "1151" in m for m in msgs), msgs
        assert any("handout" in m and "學期資料夾" in m for m in msgs), msgs

    def test_missing_and_unused_pdf_warn(self, site):
        _, _, root = site
        pdf(self.course(root) / "1151" / "handout" / "a.pdf")
        pdf(self.course(root) / "1151" / "exam" / "沒用到.pdf")
        msgs = self.schedule(site, session("2026-09-09", files=[item("handout/a.pdf")]), session("2026-09-16", files=[item("handout/還沒放.pdf")]))
        assert not only(msgs, "ERROR"), msgs
        warns = only(msgs, "WARN")
        assert len(warns) == 2 and any("還沒放.pdf" in m for m in warns) and any("沒用到.pdf" in m for m in warns), warns

    def test_files_only_come_from_their_semester(self, site):
        _, _, root = site
        pdf(self.course(root) / "1142" / "handout" / "a.pdf")
        warns = only(self.schedule(site, session("2026-09-09", files=[item("handout/a.pdf")])), "WARN")
        assert any("1151/schedule.json" in m and "handout/a.pdf" in m for m in warns), warns

    def test_private_is_error(self, site):
        _, validate, root = site
        write(root / "content" / "微積分" / "2026-01-01-a.md", "---\ntitle: A\nvisibility: private\n---\n本文")
        tool = root / "entries" / "tools" / "t"
        write(tool / "index.html", "x")
        write(tool / "meta.json", {"title": "T", "summary": "s", "visibility": "private"})
        msgs = only(messages(validate, validate.validate_articles, validate.validate_entries), "ERROR")
        assert len(msgs) == 2 and all("private" in m and "unlisted" in m and "公開" in m for m in msgs), msgs

    def test_article_unknown_field(self, site):
        _, validate, root = site
        write(root / "content" / "微積分" / "2026-01-01-a.md", "---\ntitle: A\ntgas: 微積分\n---\n本文")
        msgs = only(messages(validate, validate.validate_articles), "ERROR")
        assert any("tgas" in m and "「tags」" in m and "第 3 行" in m for m in msgs), msgs

    def test_site_json_checked(self, site):
        _, validate, root = site
        write(root / "site.json", {"intro": "x", "home_article": 4, "footer_items": "4"})
        msgs = only(messages(validate, validate.validate_site), "ERROR")
        assert any("home_article" in m and "「home_articles」" in m for m in msgs), msgs
        assert any("footer_items" in m and "整數" in m for m in msgs), msgs

    def test_messages_are_chinese(self, site):
        _, validate, root = site
        tool = root / "entries" / "tools" / "t"
        write(tool / "index.html", "x")
        write(root / "content" / "a.md", "# a")
        write(root / "content" / "b.md", "# b")
        msgs = messages(validate, validate.validate_entries, validate.validate_top_level_markdown)
        assert msgs and all(not any(word in m for word in ("is missing", "should", "invalid")) for m in msgs), msgs


def test_real_site_has_no_errors():
    """真實網站搬完之後沒有 ERROR（WARN 可以有）。"""
    validate = load("validate_real_t32", "validate-content.py")
    validate.configure(ROOT)
    out = []
    for fn in (validate.validate_site, validate.validate_materials, validate.validate_entries, validate.validate_articles):
        fn(out)
    assert not only(out, "ERROR"), out


def test_templates_follow_the_rules():
    """templates/ 的每個 JSON 範例都要符合規則（複製過去就能用）。"""
    rules = load("content_rules_tpl", "content_rules.py")
    T = ROOT / "templates"
    specs = {"course.json": rules.COURSE_FIELDS, "site.json": rules.SITE_FIELDS, "meta.json": rules.ENTRY_FIELDS}
    for name, spec in specs.items():
        assert rules.field_problems(json.loads((T / name).read_text(encoding="utf-8")), spec) == [], name
    for link in json.loads((T / "links.json").read_text(encoding="utf-8")):
        assert rules.field_problems(link, rules.LINK_FIELDS) == []
    for topic in json.loads((T / "schedule.json").read_text(encoding="utf-8")):
        assert rules.field_problems(topic, rules.TOPIC_FIELDS) == []
        for s in topic["sessions"]:
            assert rules.field_problems(s, rules.SESSION_FIELDS) == [] and rules.date_problem(s["date"]) is None and rules.time_problem(s["time"]) is None
            for f in s["files"]:
                assert rules.field_problems(f, rules.FILE_FIELDS) == [] and f.get("open", "start") in rules.OPEN_TIMES


def test_unused_home_intro_and_draft_mark_are_gone():
    """首頁介紹改由 site.json 提供；content/ 最上層的 .md 不再是首頁介紹，site.js 也不再畫 draft 標記。"""
    assert "home_intro" not in (ROOT / "tools" / "build-index.py").read_text(encoding="utf-8")
    assert "home_intro" not in json.loads((ROOT / "site-manifest.json").read_text(encoding="utf-8"))
    assert 'status === "draft"' not in (ROOT / "assets" / "js" / "site.js").read_text(encoding="utf-8")
    assert "首頁介紹" not in (ROOT / "tools" / "validate-content.py").read_text(encoding="utf-8")
