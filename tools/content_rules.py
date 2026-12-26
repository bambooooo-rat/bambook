"""Bambook 的內容規則：資料夾、front matter、JSON 欄位、研討的日期時間與附件。

build-index.py（產生索引）與 validate-content.py（檢查內容）共用這一份，規則只寫在這裡。
只用標準函式庫。
"""

from __future__ import annotations

import difflib
import json
import os
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

# 網站公開網址：連結預覽（og:url、og:image）要完整網址；links.json 寫這個開頭的網址也當站內連結檢查。換網域時改這裡。
SITE_URL = os.environ.get("BAMBOOK_SITE_URL", "https://bambooooo-rat.github.io/bambook/")

# ---------------------------------------------------------------------------
# 資料夾
# ---------------------------------------------------------------------------
# materials/<課程>/ 底下：跨學期共用的資料夾，以及學期資料夾（四碼：學年三碼＋學期一碼，1151＝115-1）
COURSE_SHARED_DIRS = ("textbook", "slide", "practice")
SEMESTER_PATTERN = re.compile(r"^\d{3}[12]$")
DRAFTS_DIR = "_drafts"  # content/_drafts/：不進索引，build-index.py --drafts 才收進來（本機預覽用）


def is_semester(name: str) -> bool:
    return bool(SEMESTER_PATTERN.match(name))


def semester_label(code: str) -> str:
    """1151 → 115-1"""
    return f"{code[:3]}-{code[3:]}"


def join_names(names: list[str]) -> str:
    """{courses} 的寫法：A、A與B、A、B與C"""
    names = [name for name in names if name]
    if len(names) <= 1:
        return "".join(names)
    return "、".join(names[:-1]) + "與" + names[-1]


# 文章檔名開頭的日期（2026-09-26-xxx.md），短網址會去掉它
ARTICLE_DATE_PREFIX = re.compile(r"^\d{4}-\d{2}-\d{2}[-_ ]*")


# ---------------------------------------------------------------------------
# 研討的附件（schedule.json 每次研討的 files）
# ---------------------------------------------------------------------------
OPEN_TIMES = ("start", "end")  # 選填的 open：研討開始／結束才開放；沒寫就一直開放
QUIZ_FILE = re.compile(r"(?i)^quiz")  # 小考檔名；沒寫 open 時驗證會提醒，免得答案提早露出


def semester_files(folder: Path) -> list[str]:
    """學期資料夾裡的 PDF（含子資料夾），路徑從學期資料夾算起，用 / 分隔。"""
    found = (item for item in folder.rglob("*") if item.is_file() and item.suffix.lower() == ".pdf")
    return sorted((item.relative_to(folder).as_posix() for item in found), key=str.casefold)


def file_path_problem(path: str) -> str | None:
    """附件路徑的寫法有沒有問題（檔案在不在另外檢查）。"""
    if "\\" in path or path.startswith("/") or ".." in path.split("/") or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", path):
        return "要從學期資料夾算起、用 / 分隔，例如 handout/handout1.pdf"
    if not path.lower().endswith(".pdf"):
        return "只能放 PDF，檔名結尾要有 .pdf"
    return None


# ---------------------------------------------------------------------------
# JSON 與 front matter 的欄位
# ---------------------------------------------------------------------------
TEXT = (str,)
NUMBER = (int, float)
COUNT = (int,)

COURSE_FIELDS = {"title": TEXT, "intro": TEXT, "order": NUMBER, "archived": (bool,)}
LINK_FIELDS = {"title": TEXT, "url": TEXT}
SITE_FIELDS = {
    "intro": TEXT, "copyright": TEXT, "email": TEXT, "disclaimer": (list,),
    "materials_intro": TEXT, "articles_intro": TEXT, "tools_intro": TEXT, "archived_heading": TEXT,
    "home_articles": COUNT, "recent_days_before": COUNT, "recent_days_after": COUNT,
    "course_articles": COUNT, "footer_items": COUNT,
}
# 數字設定沒寫時用的值（文字沒寫就是空白，不在程式裡寫預設文字）
SITE_NUMBER_DEFAULTS = {
    "home_articles": 4, "recent_days_before": 3, "recent_days_after": 7, "course_articles": 6, "footer_items": 4,
}
SESSION_FIELDS = {"date": TEXT, "time": TEXT, "location": TEXT, "label": TEXT, "files": (list,)}
FILE_FIELDS = {"group": TEXT, "name": TEXT, "file": TEXT, "open": TEXT}
TOPIC_FIELDS = {"topic": TEXT, "description": TEXT, "sessions": (list,), **SESSION_FIELDS}  # 舊格式：研討直接寫在主題上
ENTRY_FIELDS = {
    "title": TEXT, "type": TEXT, "date": TEXT, "status": TEXT, "visibility": TEXT, "summary": TEXT,
    "description": TEXT, "tags": (list, str), "url": TEXT, "thumbnail": TEXT, "cover": TEXT,
    "action": TEXT, "icon": TEXT, "order": NUMBER,
}
ARTICLE_FIELDS = {"title": TEXT, "date": TEXT, "tags": TEXT, "summary": TEXT, "slug": TEXT, "visibility": TEXT, "status": TEXT}

VISIBILITIES = ("public", "unlisted")
TYPE_NAMES = {str: "文字", int: "整數", float: "數字", bool: "true 或 false", list: "陣列 [ ]", dict: "物件 { }"}

# 已經拿掉的欄位：還有人寫時，說明改成什麼
REMOVED_FIELDS = {
    key: "附件改寫在 \"files\"：[{ \"group\": \"" + group + "\", \"name\": \"…\", \"file\": \"handout/….pdf\" }]，格式見 templates/schedule.json"
    for key, group in (("handout", "Handout"), ("quiz", "Quiz"))
}

DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
OLD_DATE_PATTERN = re.compile(r"^(\d{4}-\d{2}-\d{2})[ T]\d{1,2}:\d{2}$")
TIME_PATTERN = re.compile(r"^\s*(\d{1,2}):(\d{2})\s*[-–—~]\s*(\d{1,2}):(\d{2})\s*$")


def date_problem(value: str) -> tuple[str, str] | None:
    """研討的 date：只寫日期。沒問題回傳 None，有問題回傳 (原因, 建議)。"""
    old = OLD_DATE_PATTERN.match(value)
    if old:
        return f"date「{value}」只寫日期，時刻寫在 time", f"改成 \"{old[1]}\""
    try:
        if DATE_PATTERN.match(value) and datetime.strptime(value, "%Y-%m-%d"):
            return None
    except ValueError:
        pass
    return f"date「{value}」格式不對", "要寫成 2026-12-09（年-月-日，日期要存在）"


def time_problem(value: str) -> tuple[str, str] | None:
    """研討的 time：開始–結束。開始與結束時間（小考開放時間）都從這裡算。"""
    match = TIME_PATTERN.match(value)
    hint = "要寫成 18:30–20:30（開始–結束，24 小時制）"
    if not match:
        return f"time「{value}」格式不對", hint
    start_hour, start_minute, end_hour, end_minute = map(int, match.groups())
    if max(start_hour, end_hour) > 23 or max(start_minute, end_minute) > 59:
        return f"time「{value}」有不存在的時刻", hint
    if (end_hour, end_minute) <= (start_hour, start_minute):
        return f"time「{value}」的結束要比開始晚", hint
    return None


def type_name(types: tuple[type, ...]) -> str:
    if types == NUMBER:
        return "數字"
    return "或".join(TYPE_NAMES.get(t, t.__name__) for t in types)


def field_problems(data: dict[str, Any], spec: dict[str, tuple[type, ...]]) -> list[tuple[str, str, str]]:
    """欄位名稱打錯、型別錯：回傳 [(欄位, 原因, 建議)]。"""
    problems = []
    for key, value in data.items():
        if key not in spec:
            if key in REMOVED_FIELDS and "files" in spec:
                problems.append((key, f"「{key}」這個欄位拿掉了", REMOVED_FIELDS[key]))
                continue
            close = difflib.get_close_matches(key, spec, n=1, cutoff=0.6) or difflib.get_close_matches(key.lower(), spec, n=1, cutoff=0.6)
            hint = f"是不是要寫「{close[0]}」？" if close else "可以用的欄位：" + "、".join(spec)
            problems.append((key, f"沒有「{key}」這個欄位", hint))
            continue
        types = spec[key]
        ok = isinstance(value, types) and not (isinstance(value, bool) and bool not in types)
        if not ok:
            problems.append((key, f"「{key}」要是{type_name(types)}，現在是 {json.dumps(value, ensure_ascii=False)}", ""))
    return problems


def parse_visibility(value: Any) -> str:
    """public／unlisted；寫 private 或看不懂的值當 unlisted（驗證會報錯）。"""
    text = str(value or "public").strip().lower()
    return text if text in VISIBILITIES else "unlisted"


# ---------------------------------------------------------------------------
# 讀檔
# ---------------------------------------------------------------------------
JSON_ERRORS = [
    ("Expecting ',' delimiter", "少了逗號，或上一行的引號沒有關起來"),
    ("Expecting property name enclosed in double quotes", "欄位名稱要用雙引號 \"…\"，或最後一項後面多了逗號"),
    ("Expecting ':' delimiter", "欄位名稱後面少了冒號"),
    ("Expecting value", "這裡少了值，或多了逗號"),
    ("Unterminated string", "文字少了結尾的雙引號"),
    ("Invalid control character", "文字裡有換行或 Tab，要寫在同一行"),
    ("Extra data", "結尾多了東西（最外層只能有一組 [ ] 或 { }）"),
    ("Invalid \\escape", "反斜線 \\ 要寫成 \\\\"),
]


@dataclass
class JsonFile:
    value: Any
    text: str
    error: str = ""
    line: int = 0


def read_json(path: Path) -> JsonFile:
    text = path.read_text(encoding="utf-8-sig")
    try:
        return JsonFile(json.loads(text), text)
    except json.JSONDecodeError as exc:
        reason = next((zh for en, zh in JSON_ERRORS if exc.msg.startswith(en)), exc.msg)
        return JsonFile(None, text, f"JSON 格式錯誤：{reason}（第 {exc.colno} 個字）", exc.lineno)


def find_line(text: str, *needles: str) -> int:
    """第一個同時包含所有 needles 的行號（找不到回傳 0）。用來把 JSON 欄位的錯誤指到行號。"""
    for number, line in enumerate(text.splitlines(), 1):
        if all(needle in line for needle in needles):
            return number
    return 0


def parse_front_matter(source: str) -> tuple[dict[str, str], str, dict[str, int]]:
    """文章開頭 --- 之間的 key: value。回傳 (欄位, 正文, 每個欄位的行號)。"""
    source = source.replace("\r\n", "\n")
    if not source.startswith("---\n"):
        return {}, source, {}
    closing = source.find("\n---", 4)
    if closing == -1:
        return {}, source, {}
    metadata: dict[str, str] = {}
    lines: dict[str, int] = {}
    for number, line in enumerate(source[4:closing].split("\n"), 2):
        key, separator, value = line.partition(":")
        if separator and key.strip():
            metadata[key.strip()] = value.strip().strip("\"'")
            lines[key.strip()] = number
    return metadata, source[closing + 4 :].lstrip("\n"), lines


def normalise_tag_list(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(tag).strip() for tag in value if str(tag).strip()]
    return [tag.strip() for tag in re.split(r"[,，、]+", str(value or "")) if tag.strip()]


def topic_sessions(topic: dict[str, Any]) -> list[Any]:
    """schedule.json 的一個主題底下的研討（舊格式：研討直接寫在主題上）。"""
    if isinstance(topic.get("sessions"), list):
        return topic["sessions"]
    return [topic] if "date" in topic else []
