"""GeoMaster（entries/tools/geomaster）的測試：資料拆分、地圖上色與反查邏輯（geo.js）、頁面。"""
import importlib.util
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
TOOL = ROOT / "entries" / "tools" / "geomaster"


def run(tmp_path, calls):
    node = shutil.which("node")
    if not node:
        pytest.skip("沒有 Node，無法執行 geo.js")
    path = tmp_path / "calls.json"
    path.write_text(json.dumps({"calls": calls}, ensure_ascii=False), encoding="utf-8")
    result = subprocess.run([node, "tests/geomaster_check.mjs", str(path)], cwd=ROOT,
                            capture_output=True, text=True, encoding="utf-8")
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


COUNTRIES = [
    {"iso": "JP", "slug": "japan", "coverage": "full", "region": "亞洲", "Drivingside": "Left",
     "CameraGens": ["Gen 3", "Gen 4"], "Domains": [".jp"], "Phonenumbers": ["+81"], "Streetsuffix": ["通り (dori) (Street) [Japanese]"]},
    {"iso": "FR", "slug": "france", "coverage": "full", "region": "歐洲", "Drivingside": "Right",
     "CameraGens": ["Gen 4"], "Domains": [".fr"], "Phonenumbers": ["+33"], "Streetsuffix": ["Rue (Street) [French]"]},
    {"iso": "RS", "slug": "serbia", "coverage": "rare", "region": "歐洲", "Drivingside": "Right",
     "Domains": [".rs"], "Phonenumbers": ["+381"]},
    {"iso": "KP", "slug": "north-korea", "coverage": "none", "region": "亞洲", "Drivingside": "Right", "Domains": [".kp"]},
]
IMAGES = {"JP": ["a.jpg", "b.jpg"], "RS": ["c.jpg"]}


def test_coverage_map_without_feature(tmp_path):
    r = run(tmp_path, {"m": ["classify", None, COUNTRIES]})["m"]
    assert {k: v["kind"] for k, v in r["states"].items()} == {"JP": "full", "FR": "full", "RS": "rare", "KP": "none"}
    assert [(l["value"], l["count"]) for l in r["legend"]] == [("full", 2), ("rare", 1), ("none", 1)]


def test_image_feature_marks_countries_with_photos(tmp_path):
    r = run(tmp_path, {"m": ["classify", "Signs_stop", COUNTRIES, IMAGES]})["m"]
    assert {k: v["kind"] for k, v in r["states"].items()} == {"JP": "has", "FR": "nodata", "RS": "has", "KP": "none"}
    assert r["states"]["JP"]["count"] == 2
    assert r["total"] == 2


def test_value_feature_colours_by_value_not_by_presence(tmp_path):
    """靠哪邊開車：要分出靠左、靠右，不是只標「有資料」。沒有街景的國家不上色。"""
    r = run(tmp_path, {"m": ["classify", "Drivingside", COUNTRIES]})["m"]
    assert r["states"]["JP"] == {"kind": "value", "value": "Left", "index": 1}
    assert r["states"]["FR"]["value"] == "Right" and r["states"]["FR"]["index"] == 0
    assert r["states"]["KP"]["kind"] == "none"
    assert [(l["value"], l["label"], l["count"]) for l in r["legend"]] == [("Right", "靠右", 2), ("Left", "靠左", 1)]


def test_multi_value_feature_highlights_the_chosen_value(tmp_path):
    r = run(tmp_path, {"m": ["classify", "CameraGens", COUNTRIES, None, "Gen 3"]})["m"]
    assert {k: v["kind"] for k, v in r["states"].items()} == {"JP": "has", "FR": "nodata", "RS": "nodata", "KP": "none"}
    assert [(l["value"], l["count"]) for l in r["legend"]] == [("Gen 4", 2), ("Gen 3", 1)]
    assert r["chosen"] == "Gen 3"
    default = run(tmp_path, {"m": ["classify", "CameraGens", COUNTRIES]})["m"]
    assert default["chosen"] == "Gen 4"  # 沒選值時，先亮最多國家有的那個


def test_reverse_lookup(tmp_path):
    r = run(tmp_path, {
        "domain": ["lookup", ".rs", COUNTRIES], "phone": ["lookup", "+81", COUNTRIES],
        "phone_prefix_only": ["lookup", "+38", COUNTRIES], "suffix": ["lookup", "rue", COUNTRIES],
        "kanji": ["lookup", "通り", COUNTRIES], "short": ["lookup", "r", COUNTRIES],
    })
    assert [(x["iso"], x["field"]) for x in r["domain"]] == [("RS", "Domains")]
    assert [x["iso"] for x in r["phone"]] == ["JP"]
    assert [x["iso"] for x in r["phone_prefix_only"]] == []  # 區碼要完全相同：+38 不是 +381
    assert [x["iso"] for x in r["suffix"]] == ["FR"]
    assert [x["iso"] for x in r["kanji"]] == ["JP"]
    assert r["short"] == []


def test_feature_search_matches_chinese_and_english(tmp_path):
    r = run(tmp_path, {"zh": ["searchFeatures", "護柱"], "en": ["searchFeatures", "bollard"], "stop": ["searchFeatures", "停"]})
    assert [f["key"] for f in r["zh"]] == ["Bollards"] == [f["key"] for f in r["en"]]
    assert "Signs_stop" in [f["key"] for f in r["stop"]]


def test_every_feature_has_chinese_and_english_names(tmp_path):
    feats = run(tmp_path, {"all": ["allFeatures"]})["all"]
    files = {p.stem for p in (TOOL / "static" / "data" / "features").glob("*.json")} - {"Cameragens"}
    image_keys = {f["key"] for f in feats if f["kind"] == "image"}
    assert files == image_keys, f"有圖片特徵沒有中文名稱，或名稱表多了：{files ^ image_keys}"
    for f in feats:
        assert re.search(r"[一-鿿]", f["zh"]) and re.search(r"[A-Za-z]", f["en"]), f


def test_plonkit_link(tmp_path):
    r = run(tmp_path, {"u": ["plonkitUrl", {"slug": "japan"}]})
    assert r["u"] == "https://www.plonkit.net/japan"


# ---------------------------------------------------------------------------
# 資料拆分
# ---------------------------------------------------------------------------
def test_split_data_matches_source(tmp_path):
    """static/data/ 是 build_data.py 從 data.json 產生的；data.json 改了要重跑。"""
    spec = importlib.util.spec_from_file_location("build_data", TOOL / "build_data.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.build(TOOL / "static" / "data.json", tmp_path)
    committed = TOOL / "static" / "data"
    fresh = sorted(p.relative_to(tmp_path).as_posix() for p in tmp_path.rglob("*.json"))
    assert fresh == sorted(p.relative_to(committed).as_posix() for p in committed.rglob("*.json"))
    for rel in fresh:
        assert (tmp_path / rel).read_text(encoding="utf-8") == (committed / rel).read_text(encoding="utf-8"), rel


def test_split_data_maps_accented_slugs_and_drops_continents():
    countries = {c["iso"]: c for c in json.loads((TOOL / "static" / "data" / "countries.json").read_text(encoding="utf-8"))}
    assert countries["CW"]["slug"] == "curacao"  # 資料裡寫 curaçao，Plonk It 網址用 curacao
    assert "AX" in countries and "RE" in countries
    assert all(len(iso) == 2 for iso in countries)
    covered = [c for c in countries.values() if c["coverage"] != "none"]
    assert all("topo" in c or "point" in c for c in covered), "有街景的國家都要能畫在地圖上"


# ---------------------------------------------------------------------------
# 頁面
# ---------------------------------------------------------------------------
def visible_text(html):
    html = re.sub(r"<(script|style)\b.*?</\1>", "", html, flags=re.S)
    return re.sub(r"<[^>]+>", " ", html)


def test_old_country_page_and_trial_map_library_are_gone():
    for name in ("country.html", "static/js/country.js", "static/css/country.css", "static/js/worldmap.js",
                 "static/js/mapdata.js", "static/js/main.js"):
        assert not (TOOL / name).exists(), f"{name} 應該已經移除"
    for name in ("index.html", "app.js"):
        text = (TOOL / name).read_text(encoding="utf-8")
        assert "country.html" not in text and "simplemaps" not in text.lower()


def test_page_basics():
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    meta = json.loads((TOOL / "meta.json").read_text(encoding="utf-8"))
    assert f"<title>{meta['title']}" in html
    assert "bambook-theme" in html and 'html[data-theme="dark"]' in html
    assert "../../../#tools" in html
    shown = visible_text(html)
    for word in ("Visulizer", "Sourse", "Database"):
        assert word not in shown
    app = (TOOL / "app.js").read_text(encoding="utf-8")
    for src in re.findall(r"https://cdn\.jsdelivr\.net/npm/[^\"'`]+", html + app):
        assert re.search(r"@\d+\.\d+\.\d+", src), f"CDN 網址沒有固定版本：{src}"
