"""檢查網站內容，訊息寫出檔案、行號、原因與建議寫法。

commit 時由 scripts/hooks/pre-commit 自動執行：有 ERROR 會擋下這次 commit，WARN 只提醒。
  python tools/validate-content.py

ERROR：JSON 語法、欄位名稱打錯、型別錯、date／time 缺漏或格式不對、學期資料夾名稱、附件寫法、大小寫對不上、
       站內連結不存在、還在用 links.txt 或舊的 handout 位置、寫了 private、單檔超過 100MB。
WARN ：schedule 寫了但 PDF 還沒放、PDF 放了但 schedule 沒引用、小考沒寫 open、site.json 沒寫、檔案太大、短網址撞名。
規則（資料夾、欄位、日期時間、附件）在 content_rules.py，跟 build-index.py 共用。
"""

from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import content_rules as rules  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CONTENT_DIR = ROOT / "content"
ENTRIES_DIR = ROOT / "entries"
MATERIALS_DIR = ROOT / "materials"

FILE_WARN_BYTES = 90 * 1024 * 1024
FILE_ERROR_BYTES = 100 * 1024 * 1024
SITE_WARN_BYTES = 850 * 1024 * 1024
SKIP_DIRS = {".git", "__pycache__", ".pytest_cache", "node_modules", "scratch", ".venv"}
PLACEHOLDER = re.compile(r"\{[^{}\s]*\}")
EXTERNAL_URL = re.compile(r"^(?:[a-z][a-z0-9+.-]*:|//)", re.IGNORECASE)
PRIVATE_HINT = "公開 repo 做不到私密：放上 GitHub 的檔案任何人都看得到。不想出現在清單裡請寫 unlisted（知道網址仍可打開）"


def configure(root: Path) -> None:
    """測試用：把所有路徑指到另一個網站根目錄。"""
    global ROOT, CONTENT_DIR, ENTRIES_DIR, MATERIALS_DIR
    ROOT = Path(root).resolve()
    CONTENT_DIR = ROOT / "content"
    ENTRIES_DIR = ROOT / "entries"
    MATERIALS_DIR = ROOT / "materials"


def rel(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def report(messages: list[str], level: str, path: Path, reason: str, line: int = 0, hint: str = "") -> None:
    where = rel(path) + (f"（第 {line} 行）" if line else "")
    messages.append(f"{level}  {where}：{reason}" + (f"。{hint}" if hint else ""))


def error(messages, path, reason, line=0, hint=""):
    report(messages, "ERROR", path, reason, line, hint)


def warn(messages, path, reason, line=0, hint=""):
    report(messages, "WARN", path, reason, line, hint)


def check_fields(messages: list[str], path: Path, text: str, data: dict[str, Any], spec, lines: dict[str, int] | None = None) -> None:
    for key, reason, hint in rules.field_problems(data, spec):
        line = (lines or {}).get(key) or rules.find_line(text, f'"{key}"')
        error(messages, path, reason, line, hint)


def load_json(messages: list[str], path: Path, expect: type) -> rules.JsonFile | None:
    """讀 JSON；語法錯或最外層型別不對時記一筆 ERROR，回傳 None。"""
    loaded = rules.read_json(path)
    if loaded.error:
        error(messages, path, loaded.error, loaded.line, "用 VS Code 打開，紅色波浪線的地方就是錯誤")
        return None
    if not isinstance(loaded.value, expect):
        shape = "陣列 [ … ]" if expect is list else "物件 { … }"
        error(messages, path, f"最外層要是{shape}", 1, "照 templates/ 裡的範例寫")
        return None
    return loaded


def exact_path(relative: str) -> tuple[bool, str]:
    """站內路徑在不在（大小寫要完全一樣，GitHub Pages 分大小寫）。回傳 (存在, 實際的寫法)。"""
    current = ROOT
    actual = []
    for part in [p for p in relative.split("/") if p and p != "."]:
        if not current.is_dir():
            return False, ""
        match = next((child.name for child in current.iterdir() if child.name == part), None)
        loose = next((child.name for child in current.iterdir() if child.name.casefold() == part.casefold()), None)
        if match is None and loose is None:
            return False, ""
        actual.append(match or loose)
        current = current / (match or loose)
    if current.is_dir() and not (current / "index.html").is_file():
        return False, ""
    return True, "/".join(actual)


# ---------------------------------------------------------------------------
# site.json
# ---------------------------------------------------------------------------
def validate_site(messages: list[str]) -> None:
    path = ROOT / "site.json"
    if not path.is_file():
        warn(messages, path, "沒有 site.json，網站介紹、版權、信箱、使用聲明都會是空白", hint="照 templates/site.json 建一份放在網站根目錄")
        return
    loaded = load_json(messages, path, dict)
    if not loaded:
        return
    data = loaded.value
    check_fields(messages, path, loaded.text, data, rules.SITE_FIELDS)
    for key in rules.SITE_NUMBER_DEFAULTS:
        value = data.get(key)
        if isinstance(value, int) and not isinstance(value, bool) and value < 0:
            error(messages, path, f"「{key}」不能是負數", rules.find_line(loaded.text, f'"{key}"'))
    if isinstance(data.get("disclaimer"), list):
        for item in data["disclaimer"]:
            if not isinstance(item, str):
                error(messages, path, "disclaimer 的每一段都要是文字（用雙引號）", rules.find_line(loaded.text, '"disclaimer"'))
    texts = [v for v in data.values() if isinstance(v, str)]
    if isinstance(data.get("disclaimer"), list):
        texts += [v for v in data["disclaimer"] if isinstance(v, str)]
    for text in texts:
        for token in PLACEHOLDER.findall(text):
            if token not in ("{courses}", "{email}"):
                warn(messages, path, f"「{token}」不是可以用的代號，會照字面顯示", rules.find_line(loaded.text, token), "只有 {courses}（課程名稱）和 {email}（信箱連結）會被替換")


# ---------------------------------------------------------------------------
# materials/<課程>/
# ---------------------------------------------------------------------------
def validate_materials(messages: list[str]) -> None:
    if not MATERIALS_DIR.is_dir():
        return
    for course_dir in sorted(p for p in MATERIALS_DIR.iterdir() if p.is_dir()):
        validate_course(messages, course_dir)


def validate_course(messages: list[str], course_dir: Path) -> None:
    course = course_dir.name
    course_json = course_dir / "course.json"
    if course_json.is_file():
        loaded = load_json(messages, course_json, dict)
        if loaded:
            check_fields(messages, course_json, loaded.text, loaded.value, rules.COURSE_FIELDS)
    if (course_dir / "schedule.json").is_file():
        error(messages, course_dir / "schedule.json", "schedule.json 要放在學期資料夾裡", 0,
              f"搬到 materials/{course}/<學期>/schedule.json，例如 materials/{course}/1151/schedule.json（1151＝115 學年第 1 學期）")
    for child in sorted(p for p in course_dir.iterdir() if p.is_dir() and not p.name.startswith(".")):
        name = child.name
        if name in rules.COURSE_SHARED_DIRS:
            continue
        lower = next((shared for shared in rules.COURSE_SHARED_DIRS if shared == name.casefold()), None)
        if lower:
            error(messages, child, f"資料夾名稱大小寫不對：「{name}」", 0, f"改成「{lower}」（網址分大小寫）")
        elif name.casefold() == "handout":
            error(messages, child, "handout/ 要放在學期資料夾裡", 0,
                  f"搬到 materials/{course}/<學期>/handout/，例如 materials/{course}/1151/handout/（1151＝115 學年第 1 學期）")
        elif rules.is_semester(name):
            validate_semester(messages, child)
        else:
            error(messages, child, f"「{name}」不是學期資料夾名稱", 0,
                  "學期資料夾用四碼：學年三碼＋學期一碼（1 或 2），例如 1151 是 115 學年第 1 學期；跨學期共用的只有 textbook、slide、practice")
    validate_practice(messages, course_dir / "practice")


def validate_practice(messages: list[str], practice: Path) -> None:
    if not practice.is_dir():
        return
    old = practice / "links.txt"
    if old.is_file():
        error(messages, old, "還在用 links.txt", 0, "改寫成同一個資料夾的 links.json，格式見 templates/links.json，改完刪掉 links.txt")
    path = practice / "links.json"
    if not path.is_file():
        return
    loaded = load_json(messages, path, list)
    if not loaded:
        return
    for index, item in enumerate(loaded.value, 1):
        if not isinstance(item, dict):
            error(messages, path, f"第 {index} 個連結要寫成 {{\"title\": \"…\", \"url\": \"…\"}}")
            continue
        check_fields(messages, path, loaded.text, item, rules.LINK_FIELDS)
        for key in ("title", "url"):
            if not str(item.get(key, "")).strip():
                error(messages, path, f"第 {index} 個連結少了 {key}", rules.find_line(loaded.text, str(item.get("title") or item.get("url") or "")))
        url = str(item.get("url", "")).strip()
        if url:
            check_site_link(messages, path, loaded.text, url)


def check_site_link(messages: list[str], path: Path, text: str, url: str) -> None:
    if url.startswith(rules.SITE_URL):
        target = url[len(rules.SITE_URL):]
    elif EXTERNAL_URL.match(url):
        return
    else:
        target = url
    target = re.split(r"[?#]", target, maxsplit=1)[0].lstrip("/")
    line = rules.find_line(text, url)
    exists, actual = exact_path(target)
    if not exists:
        error(messages, path, f"站內連結「{url}」找不到", line, "確認路徑（從網站根目錄寫起，例如 entries/tools/spectrumAnalysis/）")
    elif actual.rstrip("/") != target.rstrip("/").removeprefix("./"):
        error(messages, path, f"站內連結「{url}」大小寫跟實際的「{actual}」不同", line, "照實際的大小寫改（網址分大小寫）")


def validate_semester(messages: list[str], folder: Path) -> None:
    files = rules.semester_files(folder)
    schedule = folder / "schedule.json"
    referenced = validate_schedule(messages, schedule, files) if schedule.is_file() else set()
    for name in files:
        if name.casefold() not in referenced:
            warn(messages, folder / name, "放了 PDF，但 schedule.json 沒有用到，網頁上不會出現", 0,
                 f"要用的話在 {rel(schedule)} 那次研討的 files 加上 {{ \"group\": \"…\", \"name\": \"…\", \"file\": \"{name}\" }}")


def validate_schedule(messages: list[str], path: Path, files: list[str]) -> set[str]:
    """回傳 schedule 用到的附件路徑（小寫），用來找沒用到的 PDF。"""
    referenced: set[str] = set()
    loaded = load_json(messages, path, list)
    if not loaded:
        return referenced
    text = loaded.text
    for index, topic in enumerate(loaded.value, 1):
        if not isinstance(topic, dict):
            error(messages, path, f"第 {index} 個主題要是物件 {{ … }}")
            continue
        check_fields(messages, path, text, topic, rules.TOPIC_FIELDS)
        name = topic.get("topic", index)
        topic_line = rules.find_line(text, f'"{topic.get("topic", "")}"')
        sessions = rules.topic_sessions(topic)
        if not sessions:
            error(messages, path, f"主題「{name}」沒有研討", topic_line, "在 sessions 裡至少寫一次研討")
        for session in sessions:
            if not isinstance(session, dict):
                error(messages, path, f"主題「{name}」的 sessions 裡每一項要是物件 {{ … }}")
                continue
            if session is not topic:
                check_fields(messages, path, text, session, rules.SESSION_FIELDS)
            for key, problem_of, example in (("date", rules.date_problem, "2026-12-09"), ("time", rules.time_problem, "18:30–20:30")):
                value = session.get(key, "")
                if value == "":
                    error(messages, path, f"主題「{name}」有一次研討少了 {key}", topic_line, f"寫成 \"{key}\": \"{example}\"")
                elif isinstance(value, str) and (problem := problem_of(value)):
                    error(messages, path, problem[0], rules.find_line(text, f'"{value}"'), problem[1])
            if isinstance(session.get("files"), list):
                validate_session_files(messages, path, text, f"主題「{name}」{session.get('date', '')} 的 files", session["files"], files, referenced)
    return referenced


def validate_session_files(messages: list[str], path: Path, text: str, where: str, items: list[Any], files: list[str], referenced: set[str]) -> None:
    for index, item in enumerate(items, 1):
        if not isinstance(item, dict):
            error(messages, path, f"{where} 第 {index} 個要寫成 {{ \"group\": \"…\", \"name\": \"…\", \"file\": \"….pdf\" }}")
            continue
        check_fields(messages, path, text, item, rules.FILE_FIELDS)
        file = item.get("file")
        line = rules.find_line(text, '"file"', f'"{file}"')
        for key in ("group", "name", "file"):
            if not str(item.get(key, "")).strip():
                error(messages, path, f"{where} 第 {index} 個少了 {key}", line)
        opens = item.get("open")
        if isinstance(opens, str) and opens not in rules.OPEN_TIMES:
            error(messages, path, f"open「{opens}」看不懂", rules.find_line(text, '"open"', f'"{opens}"'), "寫 \"start\"（研討開始才開放）或 \"end\"（結束才開放）；要一直開放就不要寫 open")
        if not isinstance(file, str) or not file.strip():
            continue
        if problem := rules.file_path_problem(file):
            error(messages, path, f"file「{file}」的寫法不對", line, problem)
            continue
        referenced.add(file.casefold())
        if opens is None and rules.QUIZ_FILE.match(file.rsplit("/", 1)[-1]):
            when = "end" if "解答" in file else "start"
            warn(messages, path, f"小考「{file}」沒寫 open，放上後就一直看得到", line, f"要等時間到才開放，加上 \"open\": \"{when}\"")
        if file in files:
            continue
        actual = next((name for name in files if name.casefold() == file.casefold()), None)
        if actual:
            error(messages, path, f"file「{file}」跟檔案「{actual}」大小寫不同", line, f"改成「{actual}」（網址分大小寫）")
        else:
            warn(messages, path, f"「{file}」還沒放進 {rel(path.parent)}/", line, "放上之後網頁就會出現；已經放了的話，檢查檔名有沒有打錯")


# ---------------------------------------------------------------------------
# entries/ 與 content/
# ---------------------------------------------------------------------------
def check_visibility(messages: list[str], path: Path, value: Any, line: int, draft_hint: str) -> None:
    if value is None:
        return
    text = str(value).strip().lower()
    if text == "private":
        error(messages, path, "visibility 寫了 private", line, PRIVATE_HINT + draft_hint)
    elif text not in rules.VISIBILITIES:
        error(messages, path, f"visibility「{value}」看不懂", line, "只能寫 public（列出）或 unlisted（不列出，知道網址可以打開）")


def validate_entries(messages: list[str]) -> None:
    if not ENTRIES_DIR.is_dir():
        return
    for type_dir in sorted(item for item in ENTRIES_DIR.iterdir() if item.is_dir()):
        for entry_dir in sorted(item for item in type_dir.iterdir() if item.is_dir()):
            meta = entry_dir / "meta.json"
            if not meta.is_file():
                error(messages, entry_dir, "缺少 meta.json，這個工具不會出現在網站上", 0, "照 templates/meta.json 建一份")
                continue
            if not (entry_dir / "index.html").is_file():
                error(messages, entry_dir, "缺少 index.html，打開會是 404")
            loaded = load_json(messages, meta, dict)
            if not loaded:
                continue
            data = loaded.value
            check_fields(messages, meta, loaded.text, data, rules.ENTRY_FIELDS)
            for field in ("title", "summary"):
                if not str(data.get(field, "")).strip():
                    warn(messages, meta, f"建議寫 {field}（工具清單會顯示）")
            check_visibility(messages, meta, data.get("visibility"), rules.find_line(loaded.text, '"visibility"'), "")


def validate_articles(messages: list[str]) -> None:
    if not CONTENT_DIR.is_dir():
        return
    for path in sorted(CONTENT_DIR.rglob("*.md")):
        if path.parent == CONTENT_DIR or path.relative_to(CONTENT_DIR).parts[0] == rules.DRAFTS_DIR:
            continue
        metadata, _, lines = rules.parse_front_matter(path.read_text(encoding="utf-8-sig"))
        check_fields(messages, path, "", metadata, rules.ARTICLE_FIELDS, lines)
        check_visibility(messages, path, metadata.get("visibility"), lines.get("visibility", 0), "；還沒要公開的文章放 content/_drafts/")


def validate_top_level_markdown(messages: list[str]) -> None:
    for file in sorted(CONTENT_DIR.glob("*.md")) if CONTENT_DIR.is_dir() else []:
        warn(messages, file, "content/ 最上層的 Markdown 不會出現在網站上", 0, "文章放進分類資料夾，例如 content/微積分/；網站介紹寫在 site.json 的 intro")


def _size_text(n: int) -> str:
    return f"{n / 1024 / 1024:.1f}MB"


def validate_sizes(messages: list[str]) -> None:
    total = 0
    for path in ROOT.rglob("*"):
        if not path.is_file() or any(part in SKIP_DIRS for part in path.relative_to(ROOT).parts):
            continue
        size = path.stat().st_size
        total += size
        if size > FILE_ERROR_BYTES:
            error(messages, path, f"有 {_size_text(size)}，超過 GitHub 單檔 100MB 的上限，push 會被拒絕", 0, "壓縮或拆成幾個檔案")
        elif size > FILE_WARN_BYTES:
            warn(messages, path, f"有 {_size_text(size)}，接近 GitHub 單檔 100MB 的上限")
    if total > SITE_WARN_BYTES:
        warn(messages, ROOT, f"網站總共 {_size_text(total)}，接近 GitHub Pages 1GB 的上限")


def validate_slugs(messages: list[str]) -> None:
    spec = importlib.util.spec_from_file_location("bambook_build_index", Path(__file__).with_name("build-index.py"))
    build = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build)
    build.configure(ROOT)
    records = [build.markdown_record(p) for p in build.article_files()]
    for note in build.resolve_slug_collisions(records):
        messages.append(f"WARN  {note}")


def main() -> None:
    messages: list[str] = []
    for check in (validate_site, validate_materials, validate_entries, validate_articles,
                  validate_top_level_markdown, validate_sizes, validate_slugs):
        check(messages)
    for message in messages:
        print(message)
    errors = sum(message.startswith("ERROR") for message in messages)
    warnings = len(messages) - errors
    print(f"檢查完成：{errors} 個 ERROR、{warnings} 個 WARN" + ("（ERROR 要先修好才能 commit）" if errors else ""))
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
