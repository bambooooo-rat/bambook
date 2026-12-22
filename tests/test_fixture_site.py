"""瀏覽器測試用的假網站（tests/fixtures/site/）：索引與短網址頁要是最新的。

失敗時執行 .venv\\Scripts\\python tests\\fixtures\\build_site.py 重建。
"""
import importlib.util
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "tests" / "fixtures" / "site"


def generated_files(site: Path) -> dict[str, bytes]:
    files = {"site-manifest.json": (site / "site-manifest.json").read_bytes()}
    for folder in ("a", "c"):
        for path in sorted((site / folder).rglob("*")):
            if path.is_file():
                files[path.relative_to(site).as_posix()] = path.read_bytes()
    return files


def test_fixture_site_is_up_to_date(tmp_path):
    spec = importlib.util.spec_from_file_location("fixture_builder", ROOT / "tests" / "fixtures" / "build_site.py")
    builder = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(builder)
    copy = tmp_path / "site"
    shutil.copytree(SITE, copy)
    builder.build(copy)
    assert generated_files(copy) == generated_files(SITE)


def test_fixture_site_has_no_real_content():
    manifest = (SITE / "site-manifest.json").read_text(encoding="utf-8")
    assert "微積分乙" not in manifest and "工程數學" not in manifest
