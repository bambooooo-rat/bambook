"""第 3.0 階段：學生看得到的文字、壞連結、文章模板、發布.bat。執行：.venv\\Scripts\\python -m pytest tests"""
import importlib.util
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE_JS = (ROOT / "assets" / "js" / "site.js").read_text(encoding="utf-8")


def js_strings(source: str) -> list[str]:
    """site.js 裡的字串常數（"…"、'…'、`…`），註解不算。"""
    no_comments = re.sub(r"/\*.*?\*/", "", source, flags=re.S)
    no_comments = re.sub(r"(?m)^\s*//.*$", "", no_comments)
    return re.findall(r'"(?:[^"\\\n]|\\.)*"|\'(?:[^\'\\\n]|\\.)*\'|`(?:[^`\\]|\\.)*`', no_comments)


class TestStudentFacingText:
    DEVELOPER_WORDS = ["build-index", "build_manifest", ".py", "月份資料夾", "資料夾", "整合進 Bambook", "網站索引"]

    def test_no_developer_words_in_page_text(self):
        hits = [s for s in js_strings(SITE_JS) if any(word in s for word in self.DEVELOPER_WORDS)
                and re.search(r"[\u4e00-\u9fff]", s)]
        assert hits == []


class TestPracticeLinks:
    """練習連結（3.2 起是 practice/links.json）：不能有 404 的舊路徑，等化器指到站內的工具頁。"""
    def test_no_dead_other_path(self):
        for links in (ROOT / "materials").glob("*/practice/links.json"):
            text = links.read_text(encoding="utf-8")
            assert "/bambook/other/" not in text and '"other/' not in text, links

    def test_spectrum_link_points_to_tool(self):
        links = json.loads((ROOT / "materials" / "工程數學" / "practice" / "links.json").read_text(encoding="utf-8"))
        assert {"title": "頻譜分析-參數等化器", "url": "entries/tools/spectrumAnalysis/"} in links
        assert (ROOT / "entries" / "tools" / "spectrumAnalysis" / "index.html").is_file()


class TestArticleTemplate:
    TEMPLATE = ROOT / "templates" / "article.template.md"

    def front_matter(self):
        text = self.TEMPLATE.read_text(encoding="utf-8")
        match = re.match(r"---\n(.*?)\n---\n(.*)", text, re.S)
        assert match, "模板要有 front matter"
        keys = [line.split(":", 1)[0].strip() for line in match.group(1).splitlines() if ":" in line]
        return keys, match.group(2)

    def test_has_title(self):
        keys, _ = self.front_matter()
        assert "title" in keys

    def test_no_fields_the_site_ignores(self):
        keys, _ = self.front_matter()
        assert not {"status", "audience", "level"} & set(keys)
        assert "visibility" in keys  # 3.2 起程式會讀：public 或 unlisted

    def test_body_has_no_h1(self):
        _, body = self.front_matter()
        assert not re.search(r"(?m)^# ", body)

    def test_title_comes_from_front_matter(self, tmp_path):
        spec = importlib.util.spec_from_file_location("build_index_t", ROOT / "tools" / "build-index.py")
        build = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(build)
        build.configure(tmp_path)
        target = tmp_path / "content" / "微積分" / "2027-01-10-sample.md"
        target.parent.mkdir(parents=True)
        target.write_text(self.TEMPLATE.read_text(encoding="utf-8"), encoding="utf-8")
        articles = build.build_public_articles()
        assert articles[0]["title"] == "文章標題"


class TestPublishBat:
    BAT = (ROOT / "發布.bat").read_text(encoding="utf-8")

    def test_lists_changes_and_confirms_before_commit(self):
        status = self.BAT.find("git status")
        confirm = self.BAT.find("set /p \"OK=")
        add = self.BAT.find("git add -A")
        commit = self.BAT.find("git commit")
        assert -1 not in (status, confirm, add, commit)
        assert self.BAT.find("validate-content.py") < status < confirm < add < commit

    def test_shows_untracked_files_one_by_one(self):
        assert "-uall" in self.BAT or "--untracked-files=all" in self.BAT

    def test_anything_but_y_stops(self):
        assert re.search(r'/i\s+not\s+"%OK%"=="Y"\s+goto\s+cancelled', self.BAT)
        assert ":cancelled" in self.BAT
