"""scripts/hooks/pre-commit 的測試：在暫存的 git repo 裡用假的 python 實際跑一次 hook。

假的 python 是一個 sh 腳本，只把收到的參數記到 LOG，遇到 FAIL_ON 指定的字串時回傳 1。
"""
import os
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
HOOK = ROOT / "scripts" / "hooks" / "pre-commit"

FAKE_PYTHON = """#!/bin/sh
echo "$*" >> "$LOG"
if [ -n "$FAIL_ON" ]; then
  case "$*" in *"$FAIL_ON"*) exit 1 ;; esac
fi
exit 0
"""


def find_sh():
    sh = shutil.which("sh")
    if sh:
        return sh
    # Windows：Git for Windows 的 sh.exe 在 <Git>/bin/，git --exec-path 是 <Git>/mingw64/libexec/git-core
    exec_path = subprocess.run(["git", "--exec-path"], capture_output=True, text=True).stdout.strip()
    for parent in Path(exec_path).parents:
        candidate = parent / "bin" / "sh.exe"
        if candidate.exists():
            return str(candidate)
    pytest.skip("找不到 sh")


def make_fake(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(FAKE_PYTHON, encoding="utf-8", newline="\n")
    path.chmod(0o755)


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "repo"
    (root / "scripts" / "hooks").mkdir(parents=True)
    shutil.copy(HOOK, root / "scripts" / "hooks" / "pre-commit")
    (root / "site-manifest.json").write_text("{}", encoding="utf-8")
    (root / "index.html").write_text("<html></html>", encoding="utf-8")
    (root / "a").mkdir()
    (root / "c").mkdir()
    # git 執行 hook 時會設 GIT_DIR、GIT_INDEX_FILE 等變數；不清掉的話，暫存 repo 的 git 指令會改到真正的 bambook
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    subprocess.run(["git", "init", "-q", str(root)], check=True, env=env)
    return root, tmp_path, env


def run_hook(root, env, log, fail_on="", path_dir=None):
    env = dict(env, LOG=str(log), FAIL_ON=fail_on)
    if path_dir:
        env["PATH"] = str(path_dir) + os.pathsep + env["PATH"]
    return subprocess.run([find_sh(), "scripts/hooks/pre-commit"], cwd=root, env=env,
                          capture_output=True, text=True, encoding="utf-8", errors="replace")


def calls(log):
    return log.read_text(encoding="utf-8").splitlines() if log.exists() else []


def test_uses_project_venv_and_runs_pytest_after_build_and_validate(repo):
    root, tmp, env = repo
    make_fake(root / ".venv" / "bin" / "python")
    log = tmp / "venv.log"
    result = run_hook(root, env, log)
    assert result.returncode == 0, result.stdout + result.stderr
    steps = [line for line in calls(log) if not line.startswith("-c")]
    assert steps[0] == "tools/build-index.py"
    assert steps[1] == "tools/validate-content.py"
    assert steps[2].startswith("-m pytest tests")


def test_failing_tests_block_the_commit(repo):
    root, tmp, env = repo
    make_fake(root / ".venv" / "bin" / "python")
    result = run_hook(root, env, tmp / "fail.log", fail_on="-m pytest")
    assert result.returncode != 0
    assert "測試沒過" in result.stdout + result.stderr


def test_without_venv_falls_back_to_path_python_and_skips_missing_pytest(repo):
    root, tmp, env = repo
    bin_dir = tmp / "bin"
    make_fake(bin_dir / "python")
    log = tmp / "path.log"
    # 這個 python 沒有 pytest：import pytest 失敗
    result = run_hook(root, env, log, fail_on="import pytest", path_dir=bin_dir)
    assert result.returncode == 0, result.stdout + result.stderr
    lines = calls(log)
    assert "tools/build-index.py" in lines
    assert not any(line.startswith("-m pytest") for line in lines)
    assert "跳過測試" in result.stdout + result.stderr


def test_generated_files_are_added_to_the_commit():
    """build-index 產生的檔案（索引、短網址頁、index.html 的 description）都要加進同一個 commit。"""
    hook = HOOK.read_text(encoding="utf-8")
    assert "git add site-manifest.json index.html" in hook and "git add -A a c" in hook
