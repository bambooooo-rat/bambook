"""重建瀏覽器測試用假網站的索引與短網址頁（tests/fixtures/site/）。

改了假網站的內容（materials、content、entries）之後執行：
  .venv\\Scripts\\python tests\\fixtures\\build_site.py
tests/test_fixture_site.py 會檢查產生的檔案是最新的。
"""
import importlib.util
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITE = Path(__file__).resolve().parent / "site"


def load_build_index():
    spec = importlib.util.spec_from_file_location("bambook_build_index_fixture", ROOT / "tools" / "build-index.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def build(site: Path = SITE) -> None:
    build_index = load_build_index()
    build_index.configure(site)
    argv = sys.argv
    sys.argv = [argv[0]]
    try:
        build_index.main()
    finally:
        sys.argv = argv


if __name__ == "__main__":
    build()
