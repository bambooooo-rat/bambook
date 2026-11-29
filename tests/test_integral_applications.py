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
