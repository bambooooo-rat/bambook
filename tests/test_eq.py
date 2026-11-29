"""參數等化器（entries/tools/spectrumAnalysis）：教學用的計算（eq.js）與頁面。

這個工具給學工程數學傅立葉轉換的學生，用聽覺建立頻率的直覺（SU，2026-11-30）。
"""
import json
import math
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
TOOL = ROOT / "entries" / "tools" / "spectrumAnalysis"


def run(tmp_path, calls):
    node = shutil.which("node")
    if not node:
        pytest.skip("沒有 Node，無法執行 eq.js")
    path = tmp_path / "calls.json"
    path.write_text(json.dumps({"calls": calls}, ensure_ascii=False), encoding="utf-8")
    result = subprocess.run([node, "tests/eq_check.mjs", str(path)], cwd=ROOT,
                            capture_output=True, text=True, encoding="utf-8")
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_square_wave_is_the_odd_harmonic_fourier_series(tmp_path):
    """方波 = (4/π) Σ sin(kωt)/k，k 為奇數；n 是疊幾項。"""
    r = run(tmp_path, {"s": ["harmonicSeries", "square", 3]})["s"]
    imag = r["imag"]
    assert len(imag) == 6  # 0 到 5 次
    expected = {1: 4 / math.pi, 3: 4 / (3 * math.pi), 5: 4 / (5 * math.pi)}
    for k, v in enumerate(imag):
        assert v == pytest.approx(expected.get(k, 0.0))
    assert all(v == 0 for v in r["real"])


def test_sawtooth_is_every_harmonic_with_alternating_sign(tmp_path):
    """鋸齒波 = (2/π) Σ (−1)^(k+1) sin(kωt)/k。"""
    imag = run(tmp_path, {"s": ["harmonicSeries", "sawtooth", 4]})["s"]["imag"]
    assert imag[0] == 0
    for k in range(1, 5):
        assert imag[k] == pytest.approx(2 / (math.pi * k) * (-1) ** (k + 1))


def test_frequency_resolution_is_sample_rate_over_fft_size(tmp_path):
    r = run(tmp_path, {"a": ["freqResolution", 48000, 16384], "b": ["freqResolution", 44100, 512]})
    assert r["a"] == pytest.approx(48000 / 16384) and r["b"] == pytest.approx(44100 / 512)


def test_log_slider_round_trips_and_covers_hearing_range(tmp_path):
    r = run(tmp_path, {
        "lo": ["sliderToFreq", 0], "hi": ["sliderToFreq", 1000], "mid": ["sliderToFreq", 500],
        "back": ["freqToSlider", 440],
    })
    assert r["lo"] == pytest.approx(20) and r["hi"] == pytest.approx(20000)
    assert r["mid"] == pytest.approx(math.sqrt(20 * 20000), rel=1e-6)  # 對數刻度：中點是幾何平均
    again = run(tmp_path, {"f": ["sliderToFreq", r["back"]]})["f"]
    assert again == pytest.approx(440, rel=1e-6)


def test_frequency_axis_log_and_linear(tmp_path):
    r = run(tmp_path, {
        "log_mid": ["freqToRatio", math.sqrt(20 * 20000), True], "lin_mid": ["freqToRatio", 10010, False],
        "log_back": ["ratioToFreq", 0.5, True],
    })
    assert r["log_mid"] == pytest.approx(0.5) and r["lin_mid"] == pytest.approx(0.5)
    assert r["log_back"] == pytest.approx(math.sqrt(20 * 20000))


def test_format_and_regions(tmp_path):
    r = run(tmp_path, {
        "a": ["formatFreq", 440], "b": ["formatFreq", 1200], "c": ["formatFreq", 12000], "d": ["formatFreq", 59.6],
        "r1": ["regionAt", 40], "r2": ["regionAt", 3000], "r3": ["regionAt", 15000],
    })
    assert (r["a"], r["b"], r["c"], r["d"]) == ("440 Hz", "1.2 kHz", "12 kHz", "60 Hz")
    assert r["r1"]["zh"] == "超低頻" and r["r2"]["zh"] == "中高頻" and r["r3"]["zh"] == "高頻"


def test_presets_are_chinese_and_have_five_bands(tmp_path):
    presets = run(tmp_path, {"p": ["PRESETS"]})["p"]
    assert presets
    for p in presets:
        assert re.search(r"[一-鿿]", p["name"]) and re.search(r"[一-鿿]", p["desc"])
        assert len(p["bands"]) == 5


def test_generator_sources_are_all_named(tmp_path):
    waves = run(tmp_path, {"w": ["WAVEFORMS"]})["w"]
    assert [w["key"] for w in waves] == ["sine", "beats", "square", "sawtooth", "white", "pink", "sweep"]
    assert all(re.search(r"[一-鿿]", w["zh"]) for w in waves)


# ---------------------------------------------------------------------------
# 範例與頁面
# ---------------------------------------------------------------------------
def test_commercial_recordings_are_gone():
    """SU（2026-11-30）同意移除商業錄音，只留 SQAM 測試音源與自己合成的鋼琴。"""
    samples = json.loads((TOOL / "samples.json").read_text(encoding="utf-8"))
    for s in samples:
        assert (TOOL / s["path"]).resolve().is_file(), s["path"]
        assert not re.search(r"Michael Jackson|Steely Dan", s["path"])
    media = ROOT / "media" / "spectrum-samples"
    assert not list(media.glob("Michael Jackson*")) and not list(media.glob("Steely Dan*"))


def visible_text(html):
    html = re.sub(r"<(script|style)\b.*?</\1>", "", html, flags=re.S)
    return re.sub(r"<[^>]+>", " ", html)


def test_page_is_chinese_and_follows_bambook():
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    meta = json.loads((TOOL / "meta.json").read_text(encoding="utf-8"))
    assert f"<title>{meta['title']}" in html
    assert 'href="../../../#tools"' in html
    assert "bambook-theme" in html and 'html[data-theme="dark"]' in html
    shown = visible_text(html)
    for word in ("Preview", "Reset", "Presets", "Scale", "FREQ", "GAIN", "Bell", "HPF", "LPF"):
        assert not re.search(rf"\b{word}\b", shown), f"頁面上出現英文介面字「{word}」"


def test_controls_are_keyboard_operable():
    """旋鈕改成滑桿：每段都有頻率、增益、Q 三個 range input；播放鍵有名稱。"""
    app = (TOOL / "app.js").read_text(encoding="utf-8")
    html = (TOOL / "index.html").read_text(encoding="utf-8")
    assert re.search(r'id="play"[^>]*aria-label=', html)
    for field in ("freq", "gain", "q"):
        assert f'data-field="{field}"' in app and 'type="range"' in app
