"""產生網站索引 site-manifest.json、短網址頁面 a/、c/，並把 site.json 的網站介紹寫進 index.html 的 description。

平常不用手動執行：commit 時 scripts/hooks/pre-commit 會自動跑（設定方式見 README）。
  python tools/build-index.py            一般用法
  python tools/build-index.py --drafts   本機預覽 content/_drafts/ 的草稿（不要在這個狀態下 commit；hook 一律不帶這個參數）

GitHub Pages 不能列出資料夾，所以瀏覽器讀的是這裡產生的索引。檔名、資料夾、欄位的規則在 content_rules.py。
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import shutil
import sys
import unicodedata
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import content_rules as rules  # noqa: E402


ROOT = Path(__file__).resolve().parents[1]
MATERIALS_DIR = ROOT / "materials"
CONTENT_DIR = ROOT / "content"
ENTRIES_DIR = ROOT / "entries"

# 網站公開網址（在 content_rules.py 設定）
SITE_URL = rules.SITE_URL

# 產生的短網址頁面：a/<slug>/index.html（文章）、c/<課程>/index.html（課程）。
# 每頁放一個標記檔，重建時只清掉帶標記的舊頁面，不會誤刪手動放的東西。
SHORT_DIRS = {"article": "a", "course": "c"}
GENERATED_MARK = ".generated"


def configure(root: Path) -> None:
    """測試用：把所有路徑指到另一個網站根目錄。"""
    global ROOT, MATERIALS_DIR, CONTENT_DIR, ENTRIES_DIR
    ROOT = Path(root).resolve()
    MATERIALS_DIR = ROOT / "materials"
    CONTENT_DIR = ROOT / "content"
    ENTRIES_DIR = ROOT / "entries"


def web_path(path: Path) -> str:
    """Return a URL-safe, forward-slash path relative to the site root."""
    return path.relative_to(ROOT).as_posix()


def pdf_files(directory: Path) -> list[Path]:
    if not directory.is_dir():
        return []
    return sorted((item for item in directory.iterdir() if item.is_file() and item.suffix.lower() == ".pdf"), key=lambda item: item.name.casefold())


def find_named_file(directory: Path, filename: str) -> Path | None:
    if not directory.is_dir():
        return None
    return next((item for item in directory.iterdir() if item.is_file() and item.name.casefold() == filename.casefold()), None)


def parse_textbook(file_path: Path) -> dict[str, str]:
    parts = file_path.stem.split(" - ")
    return {
        "title": parts[0].strip(),
        "author": parts[1].strip() if len(parts) > 1 else "",
        "version": " - ".join(parts[2:]).strip() if len(parts) > 2 else "",
        "path": web_path(file_path),
    }


def parse_handout_dir(directory: Path) -> tuple[list[dict[str, str | None]], list[dict[str, str | None]]]:
    """學期的 handout/：講義（填空／解答）與小考（題目／解答），檔名規則見 content_rules.classify_pdf。"""
    handouts: dict[str, dict[str, str | None]] = {}
    quizzes: dict[str, dict[str, str | None]] = {}
    for file_path in pdf_files(directory):
        kind, title, version = rules.classify_pdf(file_path.stem)
        if version is None:
            continue
        if kind == "quiz":
            quizzes.setdefault(title, {"title": title, "problem": None, "solution": None})[version] = web_path(file_path)
        else:
            handouts.setdefault(title, {"title": title, "blank": None, "sol": None})[version] = web_path(file_path)
    ordered = lambda group: [group[key] for key in sorted(group, key=str.casefold)]
    return ordered(handouts), ordered(quizzes)


def parse_slides(directory: Path) -> list[dict[str, Any]]:
    if not directory.is_dir():
        return []
    groups = []
    for category in sorted((item for item in directory.iterdir() if item.is_dir()), key=lambda item: item.name.casefold()):
        files = [{"name": file_path.stem, "path": web_path(file_path)} for file_path in pdf_files(category)]
        if files:
            groups.append({"category": category.name, "files": files})
    return groups


def parse_links(file_path: Path | None) -> list[dict[str, str]]:
    """practice/links.json：[{"title": "…", "url": "…"}]；url 可以是站內路徑。格式不對的項目略過（驗證會報錯）。"""
    if not file_path:
        return []
    data = rules.read_json(file_path).value
    if not isinstance(data, list):
        return []
    return [
        {"title": str(item["title"]).strip(), "url": str(item["url"]).strip()}
        for item in data
        if isinstance(item, dict) and str(item.get("title", "")).strip() and str(item.get("url", "")).strip()
    ]


def read_json_object(file_path: Path | None) -> dict[str, Any]:
    """讀 JSON 物件；檔案不存在或格式不對時回傳空物件（錯誤由 validate-content.py 報告）。"""
    if not file_path or not file_path.is_file():
        return {}
    value = rules.read_json(file_path).value
    return value if isinstance(value, dict) else {}


normalise_tag_list = rules.normalise_tag_list


def parse_practice(directory: Path) -> dict[str, list[dict[str, str]]]:
    result: dict[str, list[dict[str, str]]] = {
        "links": parse_links(find_named_file(directory, "links.json")),
        "exams": [],
        "midterm_answers": [],
        "final_answers": [],
        "other_answers": [],
    }
    if not directory.is_dir():
        return result

    result["exams"] = [{"name": file_path.stem, "path": web_path(file_path)} for file_path in pdf_files(directory)]
    answer_dir = directory / "answer"
    for file_path in pdf_files(answer_dir):
        item = {"name": file_path.stem, "path": web_path(file_path)}
        if "期中" in file_path.stem:
            result["midterm_answers"].append(item)
        elif "期末" in file_path.stem:
            result["final_answers"].append(item)
        else:
            result["other_answers"].append(item)
    return result


def build_semesters(course_dir: Path) -> list[dict[str, Any]]:
    """學期資料夾 materials/<課程>/<學期四碼>/：schedule.json 與 handout/。同一學期裡的講義才會配對。"""
    semesters = []
    for folder in sorted(item for item in course_dir.iterdir() if item.is_dir() and rules.is_semester(item.name)):
        schedule = find_named_file(folder, "schedule.json")
        handouts, quizzes = parse_handout_dir(folder / "handout")
        semesters.append({
            "id": folder.name,
            "label": rules.semester_label(folder.name),
            "schedule": web_path(schedule) if schedule else None,
            "handouts": handouts,
            "quizzes": quizzes,
        })
    return semesters


def course_sort_key(item: tuple[str, dict[str, Any]]) -> tuple[Any, ...]:
    """有 order 的排前面（小的在前），其餘照資料夾名稱。"""
    name, info = item
    order = info.get("order")
    return (order is None, order if order is not None else 0, name.casefold())


def build_materials() -> dict[str, Any]:
    materials: dict[str, Any] = {}
    if not MATERIALS_DIR.is_dir():
        return materials

    for course_dir in sorted((item for item in MATERIALS_DIR.iterdir() if item.is_dir()), key=lambda item: item.name.casefold()):
        info = read_json_object(find_named_file(course_dir, "course.json"))
        title = info.get("title") if isinstance(info.get("title"), str) and info["title"].strip() else course_dir.name
        order = info.get("order")
        syllabus = find_named_file(course_dir, "syllabus.json")
        materials[course_dir.name] = {
            "title": title.strip(),
            "intro": info["intro"].strip() if isinstance(info.get("intro"), str) else "",
            "order": order if isinstance(order, (int, float)) and not isinstance(order, bool) else None,
            "archived": info.get("archived") is True,
            "syllabus": web_path(syllabus) if syllabus else None,
            "semesters": build_semesters(course_dir),
            "textbooks": [parse_textbook(file_path) for file_path in pdf_files(course_dir / "textbook")],
            "slides": parse_slides(course_dir / "slide"),
            "practice": parse_practice(course_dir / "practice"),
        }
    return dict(sorted(materials.items(), key=course_sort_key))


def listed_course_titles(materials: dict[str, Any]) -> list[str]:
    return [course["title"] for course in materials.values() if not course["archived"]]


def build_site(materials: dict[str, Any]) -> dict[str, Any]:
    """site.json：網站介紹、版權、信箱、使用聲明、各頁說明、數字設定。

    文字裡的 {courses} 在這裡換成未封存課程的名稱（A、B與C）；{email} 留給網頁換成信箱連結。
    文字沒寫就是空白；數字沒寫用 content_rules.SITE_NUMBER_DEFAULTS。"""
    data = read_json_object(ROOT / "site.json")
    courses = rules.join_names(listed_course_titles(materials))
    fill = lambda value: value.replace("{courses}", courses) if isinstance(value, str) else ""
    site: dict[str, Any] = {}
    for key, types in rules.SITE_FIELDS.items():
        value = data.get(key)
        if key in rules.SITE_NUMBER_DEFAULTS:
            ok = isinstance(value, int) and not isinstance(value, bool) and value >= 0
            site[key] = value if ok else rules.SITE_NUMBER_DEFAULTS[key]
        elif key == "disclaimer":
            site[key] = [fill(item) for item in value if isinstance(item, str)] if isinstance(value, list) else []
        else:
            site[key] = fill(value).strip()
    return site


def plain_site_text(site: dict[str, Any], text: str) -> str:
    """網頁以外的地方（index.html 的 description、短網址預覽）用的純文字：{email} 換成信箱本身。"""
    return text.replace("{email}", site.get("email", ""))


DESCRIPTION_META = re.compile(r'(<meta name="description" content=")[^"]*(">)')


def write_index_meta(site: dict[str, Any]) -> bool:
    """把網站介紹寫進 index.html 的 <meta name="description">（搜尋引擎、連結預覽不會執行 JS）。有改才寫。"""
    index = ROOT / "index.html"
    if not index.is_file() or not site.get("intro"):
        return False
    source = index.read_bytes().decode("utf-8")  # 用位元組讀寫，保留原本的換行字元
    content = html.escape(plain_site_text(site, site["intro"]), quote=True)
    updated = DESCRIPTION_META.sub(lambda m: m.group(1) + content + m.group(2), source, count=1)
    if updated == source:
        return False
    index.write_bytes(updated.encode("utf-8"))
    return True


def first_heading(source: str, fallback: str) -> str:
    match = re.search(r"^#\s+(.+?)\s*$", source, flags=re.MULTILINE)
    return match.group(1).strip() if match else fallback


DATE_PREFIX = rules.ARTICLE_DATE_PREFIX


def slugify(text: str) -> str:
    """短網址用：小寫、保留字母數字（含中文），其他字元換成「-」。"""
    text = unicodedata.normalize("NFKC", str(text or "")).strip().lower()
    text = re.sub(r"[^\w]+", "-", text, flags=re.UNICODE).replace("_", "-")
    return re.sub(r"-{2,}", "-", text).strip("-")


def article_slug(file_path: Path, metadata: dict[str, str]) -> str:
    """front matter 的 slug 優先；否則用檔名去掉開頭的日期。"""
    return slugify(metadata.get("slug") or DATE_PREFIX.sub("", file_path.stem)) or slugify(file_path.stem) or "article"


def plain_summary(body: str, limit: int = 110) -> str:
    """連結預覽用的摘要：第一段正文（跳過標題、圖片、程式碼），去掉 Markdown 記號。"""
    body = re.sub(r"```.*?```", " ", body, flags=re.DOTALL)
    for block in re.split(r"\n\s*\n", body):
        block = block.strip()
        if not block or block.startswith(("#", "!", "|", ">", "<", "---", "$$")):
            continue
        text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", block)
        text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
        text = re.sub(r"[*_`~=>]+", "", text)
        text = re.sub(r"\s+", " ", text).strip()
        if text:
            return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"
    return ""


def markdown_record(file_path: Path) -> dict[str, Any]:
    metadata, body, _ = rules.parse_front_matter(file_path.read_text(encoding="utf-8-sig"))
    fallback_title = file_path.stem.replace("-", " ")
    tags = normalise_tag_list(metadata.get("tags", ""))
    return {
        "path": file_path.relative_to(CONTENT_DIR).as_posix(),
        "slug": article_slug(file_path, metadata),
        "title": metadata.get("title") or first_heading(body, fallback_title),
        "date": metadata.get("date", ""),
        "tags": tags,
        "summary": metadata.get("summary", ""),
        "excerpt": metadata.get("summary", "") or plain_summary(body),
        "visibility": rules.parse_visibility(metadata.get("visibility")),
    }


def article_files(drafts: bool = False) -> list[Path]:
    """content/<分類>/*.md；content/_drafts/ 只有 drafts=True（本機預覽）才算。"""
    if not CONTENT_DIR.is_dir():
        return []
    files = []
    for file_path in sorted(CONTENT_DIR.rglob("*.md"), key=lambda item: item.as_posix().casefold()):
        if file_path.parent == CONTENT_DIR:
            continue
        if file_path.relative_to(CONTENT_DIR).parts[0] == rules.DRAFTS_DIR and not drafts:
            continue
        files.append(file_path)
    return files


def build_public_articles(drafts: bool = False) -> list[dict[str, Any]]:
    articles = [markdown_record(file_path) for file_path in article_files(drafts)]
    resolve_slug_collisions(articles)
    return sorted(articles, key=lambda item: (item["date"], item["path"]), reverse=True)


def resolve_slug_collisions(articles: list[dict[str, Any]]) -> list[str]:
    """短網址撞名時，在前面加上科目資料夾名稱；還是撞就再加流水號。回傳處理過的說明（給驗證腳本顯示）。"""
    notes = []
    groups: dict[str, list[dict[str, Any]]] = {}
    for item in articles:
        groups.setdefault(item["slug"], []).append(item)
    used = {slug for slug, items in groups.items() if len(items) == 1}
    for slug, items in sorted(groups.items()):
        if len(items) == 1:
            continue
        for item in sorted(items, key=lambda x: x["path"]):
            folder = slugify(item["path"].split("/")[0]) if "/" in item["path"] else ""
            candidate = f"{folder}-{slug}" if folder else slug
            n = 2
            while candidate in used:
                candidate = f"{folder}-{slug}-{n}" if folder else f"{slug}-{n}"
                n += 1
            used.add(candidate)
            notes.append(f"短網址撞名：{item['path']} 改用 {candidate}（可在 front matter 寫 slug: 指定）")
            item["slug"] = candidate
    return notes


def html_title(index_file: Path) -> str:
    source = index_file.read_text(encoding="utf-8-sig", errors="replace")
    match = re.search(r"<title[^>]*>(.*?)</title>", source, flags=re.IGNORECASE | re.DOTALL)
    if not match:
        return index_file.parent.name
    title = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", match.group(1)))).strip()
    return title or index_file.parent.name


# Two metadata filenames are recognised inside entries/<type>/<id>/, checked
# in this order — "meta.json" is the current convention; "tool.json" is an
# older convention some tool folders still use. A folder with neither is
# skipped.
ENTRY_METADATA_FILENAMES = ("meta.json", "tool.json")


def build_entries() -> list[dict[str, Any]]:
    """Build public entry cards from entries/<type>/<id>/(meta.json|tool.json).

    Entries are self-contained pages such as tools, works, demos, or other
    independent static pages. The main site only reads their metadata. Any
    new entry folder just needs an index.html (or index.htm) plus one of the
    metadata filenames above — rerunning this script picks it up
    automatically, no other wiring required.
    """
    if not ENTRIES_DIR.is_dir():
        return []

    entries: list[dict[str, Any]] = []
    for type_dir in sorted((item for item in ENTRIES_DIR.iterdir() if item.is_dir()), key=lambda item: item.name.casefold()):
        for entry_dir in sorted((item for item in type_dir.iterdir() if item.is_dir()), key=lambda item: item.name.casefold()):
            metadata_file = next((entry_dir / name for name in ENTRY_METADATA_FILENAMES if (entry_dir / name).is_file()), None)
            index_file = next((entry_dir / name for name in ("index.html", "index.htm") if (entry_dir / name).is_file()), None)
            if not metadata_file or not index_file:
                continue
            metadata = read_json_object(metadata_file)
            visibility = rules.parse_visibility(metadata.get("visibility"))
            entry_type = str(metadata.get("type") or type_dir.name.rstrip("s") or "entry")
            path = f"{web_path(entry_dir)}/"
            title = str(metadata.get("title") or html_title(index_file))
            # "order" is a tool.json-only field for hand-curated positioning.
            order = metadata.get("order")
            entries.append({
                "id": entry_dir.name,
                "type": entry_type,
                "path": str(metadata.get("url") or path),
                "title": title,
                "date": str(metadata.get("date") or ""),
                "status": str(metadata.get("status") or ""),
                "visibility": visibility,
                "description": str(metadata.get("summary") or metadata.get("description") or f"開啟「{title}」。"),
                "summary": str(metadata.get("summary") or metadata.get("description") or ""),
                "tags": normalise_tag_list(metadata.get("tags", [])),
                "thumbnail": str(metadata.get("thumbnail") or metadata.get("cover") or ""),
                "action": str(metadata.get("action") or "開啟頁面 →"),
                "icon": str(metadata.get("icon") or "↗"),
                "order": order if isinstance(order, (int, float)) else None,
            })

    # Entries with an explicit "order" are hand-curated and sort by that
    # number ascending; everything else sorts newest-first (falling back to
    # title).
    ordered = sorted((item for item in entries if item["order"] is not None), key=lambda item: item["order"])
    unordered = sorted(
        (item for item in entries if item["order"] is None),
        key=lambda item: (item.get("date") or "", item["title"].casefold()),
        reverse=True,
    )
    return ordered + unordered


# ---------------------------------------------------------------------------
# 短網址頁面：a/<slug>/、c/<課程>/
# ---------------------------------------------------------------------------
# 每頁只做兩件事：帶連結預覽資訊（LINE、IG、Messenger 會讀 og:*），以及把瀏覽器轉進網站裡對應的頁面。
# 文章的小節：a/<slug>/#<標題代號> 會轉成 #article=<slug>&sec=<標題代號>。
# 預覽只放不會過期的內容（標題、摘要），不放研討日期——頁面在 commit 時產生，日期會過期。
SHORT_PAGE = """<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | Bambook</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="Bambook">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="1; url={fallback}">
<script>
  (function () {{
    var sec = location.hash.replace(/^#/, "");
    location.replace("{target}" + (sec ? "&sec=" + sec : ""));
  }})();
</script>
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.6 system-ui,"Microsoft JhengHei",sans-serif;color:#2b2b2e;background:#f6f6f6}}a{{color:#1c86d9}}</style>
</head>
<body>
<p>正在開啟〈<a href="{fallback}">{title}</a>〉…</p>
</body>
</html>
"""

OG_IMAGE = "assets/og/bambook.png"


def short_page(kind: str, key: str, title: str, desc: str, target: str) -> str:
    folder = SHORT_DIRS[kind]
    url = SITE_URL + f"{folder}/{key}/"
    return SHORT_PAGE.format(
        title=html.escape(title, quote=True),
        desc=html.escape(desc, quote=True),
        url=html.escape(url, quote=True),
        image=html.escape(SITE_URL + OG_IMAGE, quote=True),
        og_type="article" if kind == "article" else "website",
        # target 只含 ASCII（slug、%XX）：JS 字串與網址都不需要再跳脫
        target="../../" + target,
        fallback=html.escape("../../" + target, quote=True),
    )


def build_short_pages(manifest: dict[str, Any]) -> dict[str, list[str]]:
    """寫出 a/<slug>/index.html 與 c/<課程>/index.html，並清掉已經不存在的舊頁面。回傳寫出的資料夾名稱。"""
    from urllib.parse import quote

    wanted: dict[str, dict[str, str]] = {"article": {}, "course": {}}
    for item in manifest.get("articles", []):
        wanted["article"][item["slug"]] = short_page(
            "article", item["slug"], item["title"], item.get("excerpt") or item["title"],
            "#article=" + quote(item["slug"], safe=""))
    site = manifest.get("site", {})
    for name, course in manifest.get("materials", {}).items():
        key = slugify(name) or name
        desc = course.get("intro") or plain_site_text(site, site.get("intro", "")) or course.get("title") or name
        wanted["course"][key] = short_page(
            "course", key, course.get("title") or name, desc, "#materials=" + quote(name, safe=""))

    written: dict[str, list[str]] = {}
    for kind, pages in wanted.items():
        base = ROOT / SHORT_DIRS[kind]
        base.mkdir(exist_ok=True)
        for old in base.iterdir():
            if old.is_dir() and (old / GENERATED_MARK).exists() and old.name not in pages:
                shutil.rmtree(old)
        for key, page in pages.items():
            folder = base / key
            folder.mkdir(exist_ok=True)
            target = folder / "index.html"
            if not target.exists() or target.read_text(encoding="utf-8") != page:
                target.write_text(page, encoding="utf-8", newline="\n")
            mark = folder / GENERATED_MARK
            if not mark.exists():
                mark.write_text("由 tools/build-index.py 產生，請勿手動修改。\n", encoding="utf-8")
        written[kind] = sorted(pages)
    return written


def build_manifest(drafts: bool = False) -> dict[str, Any]:
    materials = build_materials()
    return {
        "schema": 2,
        "site": build_site(materials),
        "materials": materials,
        "articles": build_public_articles(drafts),
        "entries": build_entries(),
    }


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, path)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Bambook's site-manifest.json.")
    parser.add_argument("--manifest", type=Path, default=ROOT / "site-manifest.json", help="索引的輸出位置")
    parser.add_argument("--drafts", action="store_true", help="把 content/_drafts/ 的草稿也收進來（本機預覽用，不要 commit）")
    args = parser.parse_args()

    manifest_path = args.manifest if args.manifest.is_absolute() else ROOT / args.manifest

    manifest = build_manifest(drafts=args.drafts)
    write_json(manifest_path, manifest)
    pages = build_short_pages(manifest)
    write_index_meta(manifest["site"])

    display = manifest_path.relative_to(ROOT) if manifest_path.is_relative_to(ROOT) else manifest_path
    note = "（含草稿，只供本機預覽；commit 時 hook 會重建成不含草稿的版本）" if args.drafts else ""
    print(f"已產生 {display}；短網址頁面：文章 {len(pages['article'])} 篇、課程 {len(pages['course'])} 門{note}")


if __name__ == "__main__":
    main()
