// 參數等化器頁面：聲音來源（訊號產生器／範例錄音／自己的檔案）→ 五段 EQ → 時域波形、頻譜、EQ 曲線。
// 計算（刻度、傅立葉級數、預設音色）在 eq.js；這裡管聲音與畫面。
import {
  GAIN_RANGE, freqToRatio, ratioToFreq, sliderToFreq, freqToSlider, formatFreq, freqResolution,
  harmonicSeries, REGIONS, regionAt, WAVEFORMS, DEFAULT_BANDS, TYPE_LABEL, PRESETS,
} from "./eq.js";

const $ = id => document.getElementById(id);
const clone = o => JSON.parse(JSON.stringify(o));
const ICON_PLAY = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>`;
const ICON_PAUSE = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>`;

const state = {
  source: "gen", wave: "sine", freq: 440, terms: 5, beat: 3,
  bands: clone(DEFAULT_BANDS), bypass: false, solo: -1, fft: 16384, log: true, volume: 0.4, playing: false,
};

// ---------------------------------------------------------------------------
// 聲音
// ---------------------------------------------------------------------------
const ctx = new (window.AudioContext || window.webkitAudioContext)();
const input = ctx.createGain();
const filters = state.bands.map(b => { const f = ctx.createBiquadFilter(); applyBand(f, b); return f; });
filters.reduce((a, b) => (a.connect(b), b));
const soloFilter = ctx.createBiquadFilter();
const eqOut = ctx.createGain();
const analyser = ctx.createAnalyser();      // 頻譜（FFT 長度可切換）
const scopeAnalyser = ctx.createAnalyser(); // 時域波形（固定長度）
analyser.smoothingTimeConstant = 0.8;
analyser.minDecibels = -110; analyser.maxDecibels = -10;
scopeAnalyser.fftSize = 2048;
const master = ctx.createGain();
const limiter = ctx.createDynamicsCompressor(); // 防止 EQ 放大後爆音、保護耳朵
limiter.threshold.value = -6; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.003; limiter.release.value = 0.1;
eqOut.connect(analyser); eqOut.connect(scopeAnalyser); eqOut.connect(master);
master.connect(limiter).connect(ctx.destination);
master.gain.value = state.volume;
analyser.fftSize = state.fft;

function applyBand(f, b) {
  f.type = b.type; f.frequency.value = b.freq; f.Q.value = b.q; f.gain.value = b.type === "peaking" ? b.gain : 0;
}

// 只聽這一段：不經過其他頻段，直接用一個帶通（或高通／低通）濾波器
function route() {
  input.disconnect(); filters[filters.length - 1].disconnect(); soloFilter.disconnect();
  if (state.solo >= 0) {
    const b = state.bands[state.solo];
    soloFilter.type = b.type === "peaking" ? "bandpass" : b.type;
    soloFilter.frequency.value = b.freq;
    soloFilter.Q.value = b.type === "peaking" ? Math.max(b.q, 0.7) : 0.7;
    input.connect(soloFilter).connect(eqOut);
  } else if (state.bypass) {
    input.connect(eqOut);
  } else {
    input.connect(filters[0]);
    filters[filters.length - 1].connect(eqOut);
  }
}
route();

// 訊號產生器
let genNodes = [];
let sweepTimer = 0;
let sweepStart = 0;
const SWEEP_SECONDS = 12;
let noiseBuffers = {};

function noiseBuffer(kind) {
  if (noiseBuffers[kind]) return noiseBuffers[kind];
  const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === "white") { d[i] = w; continue; }
    // 粉紅噪音：Paul Kellet 的濾波法，每個八度能量相同
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
  }
  return (noiseBuffers[kind] = buf);
}

function osc(type, freq, level) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  if (type === "square" || type === "sawtooth") {
    const { real, imag } = harmonicSeries(type, state.terms);
    o.setPeriodicWave(ctx.createPeriodicWave(Float32Array.from(real), Float32Array.from(imag)));
  } else o.type = "sine";
  o.frequency.value = freq; g.gain.value = level;
  o.connect(g).connect(input); o.start();
  genNodes.push(o, g);
  return o;
}

function startGenerator() {
  stopGenerator();
  const w = state.wave;
  if (w === "sine") osc("sine", state.freq, 0.3);
  else if (w === "beats") { osc("sine", state.freq, 0.18); osc("sine", state.freq + state.beat, 0.18); }
  else if (w === "square" || w === "sawtooth") osc(w, state.freq, 0.3);
  else if (w === "white" || w === "pink") {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = noiseBuffer(w); s.loop = true; g.gain.value = w === "white" ? 0.12 : 0.3;
    s.connect(g).connect(input); s.start(); genNodes.push(s, g);
  } else if (w === "sweep") {
    const o = osc("sine", 20, 0.25);
    const run = () => {
      sweepStart = ctx.currentTime;
      o.frequency.cancelScheduledValues(sweepStart);
      o.frequency.setValueAtTime(20, sweepStart);
      o.frequency.exponentialRampToValueAtTime(20000, sweepStart + SWEEP_SECONDS);
    };
    run(); sweepTimer = setInterval(run, SWEEP_SECONDS * 1000);
  }
}
function stopGenerator() {
  clearInterval(sweepTimer);
  genNodes.forEach(n => { try { n.stop?.(); } catch (e) {} n.disconnect(); });
  genNodes = [];
}

// 錄音與檔案
const audio = new Audio();
audio.crossOrigin = "anonymous";
audio.preload = "auto";
const recGain = ctx.createGain();
ctx.createMediaElementSource(audio).connect(recGain).connect(input);
let samples = [];

async function play() {
  await ctx.resume();
  if (state.source === "gen") startGenerator();
  else {
    if (!audio.src) return;
    try { await audio.play(); } catch (e) { return; }
  }
  state.playing = true; renderPlay();
}
function pause() {
  stopGenerator(); audio.pause();
  state.playing = false; renderPlay();
}
function renderPlay() {
  $("play").innerHTML = state.playing ? ICON_PAUSE : ICON_PLAY;
  $("play").setAttribute("aria-label", state.playing ? "暫停" : "播放");
}
audio.addEventListener("ended", () => { state.playing = false; renderPlay(); });

// ---------------------------------------------------------------------------
// 聲音來源的畫面
// ---------------------------------------------------------------------------
const fmtTime = s => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");

function renderSource() {
  document.querySelectorAll("#source-tabs [data-source]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.source === state.source)));
  $("gen-panel").hidden = state.source !== "gen";
  $("rec-panel").hidden = state.source !== "rec";
  $("file-panel").hidden = state.source !== "file";
  $("seek-row").hidden = state.source === "gen";
  const w = WAVEFORMS.find(x => x.key === state.wave);
  $("wave-hint").textContent = w.hint;
  $("row-freq").hidden = ["white", "pink", "sweep"].includes(state.wave);
  $("row-terms").hidden = !["square", "sawtooth"].includes(state.wave);
  $("row-beat").hidden = state.wave !== "beats";
  $("gen-freq-v").textContent = formatFreq(state.freq);
  $("gen-terms-v").textContent = `${state.terms} 項`;
  $("gen-beat-v").textContent = `${state.beat} Hz`;
}

$("wave").innerHTML = WAVEFORMS.map(w => `<option value="${w.key}">${w.zh}</option>`).join("");
$("gen-freq").value = freqToSlider(state.freq);
$("source-tabs").addEventListener("click", e => {
  const b = e.target.closest("[data-source]"); if (!b || b.dataset.source === state.source) return;
  pause(); state.source = b.dataset.source;
  if (state.source === "rec" && !audio.src && samples[0]) loadSample(0);
  renderSource();
});
$("wave").addEventListener("change", e => { state.wave = e.target.value; renderSource(); if (state.playing) startGenerator(); });
$("gen-freq").addEventListener("input", e => {
  state.freq = sliderToFreq(+e.target.value); renderSource();
  genNodes.filter(n => n.frequency).forEach((o, i) => o.frequency.setTargetAtTime(state.freq + (i === 1 ? state.beat : 0), ctx.currentTime, 0.02));
});
$("gen-terms").addEventListener("input", e => { state.terms = +e.target.value; renderSource(); if (state.playing) startGenerator(); });
$("gen-beat").addEventListener("input", e => {
  state.beat = +e.target.value; renderSource();
  const o2 = genNodes.filter(n => n.frequency)[1]; if (o2) o2.frequency.setTargetAtTime(state.freq + state.beat, ctx.currentTime, 0.02);
});

function loadSample(i) {
  const s = samples[i]; if (!s) return;
  audio.src = s.path;
  recGain.gain.value = Math.min(2, 0.08 / (s.rms || 0.08)); // 讓每段錄音聽起來差不多大聲
}
$("sample").addEventListener("change", e => { const was = state.playing; pause(); loadSample(+e.target.value); if (was) play(); });
$("pick-file").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", e => {
  const f = e.target.files[0]; if (!f) return;
  pause(); audio.src = URL.createObjectURL(f); recGain.gain.value = 1;
  $("file-name").textContent = `${f.name}（只在這個瀏覽器裡播放，不會上傳）`;
});
audio.addEventListener("timeupdate", () => {
  $("time").textContent = `${fmtTime(audio.currentTime)} / ${fmtTime(audio.duration)}`;
  if (audio.duration) $("seek").value = audio.currentTime / audio.duration;
});
audio.addEventListener("loadedmetadata", () => { $("time").textContent = `0:00 / ${fmtTime(audio.duration)}`; });
$("seek").addEventListener("input", e => { if (audio.duration) audio.currentTime = +e.target.value * audio.duration; });
$("play").addEventListener("click", () => (state.playing ? pause() : play()));
$("volume").addEventListener("input", e => { state.volume = +e.target.value; master.gain.setTargetAtTime(state.volume, ctx.currentTime, 0.02); $("volume-v").textContent = `${Math.round(state.volume * 100)}%`; });

// ---------------------------------------------------------------------------
// 五段 EQ
// ---------------------------------------------------------------------------
function bandHTML(b, i) {
  const pass = b.type !== "peaking";
  const typeSeg = (b.alt || pass) ? `<div class="seg small" role="group" aria-label="第 ${i + 1} 段的類型">
      ${["peaking", b.alt || b.type].map(t => `<button type="button" data-band="${i}" data-type="${t}" aria-pressed="${b.type === t}">${TYPE_LABEL[t]}</button>`).join("")}</div>` : "";
  return `<div class="band" data-index="${i}">
    <div class="band-head"><span class="band-name">第 ${i + 1} 段</span><span class="band-region">${regionAt(b.freq).zh}</span></div>
    ${typeSeg}
    <div class="field"><label for="b${i}-freq">頻率</label><input id="b${i}-freq" type="range" data-band="${i}" data-field="freq" min="0" max="1000" step="any" value="${freqToSlider(b.freq)}"><output>${formatFreq(b.freq)}</output></div>
    <div class="field"><label for="b${i}-gain">增益</label><input id="b${i}-gain" type="range" data-band="${i}" data-field="gain" min="${-GAIN_RANGE}" max="${GAIN_RANGE}" step="0.5" value="${b.gain}" ${pass ? "disabled" : ""}><output>${pass ? "—" : `${b.gain > 0 ? "+" : ""}${b.gain} dB`}</output></div>
    <div class="field"><label for="b${i}-q">Q（寬窄）</label><input id="b${i}-q" type="range" data-band="${i}" data-field="q" min="0.3" max="10" step="0.1" value="${b.q}"><output>${b.q.toFixed(1)}</output></div>
    <button type="button" class="text-button solo" data-solo="${i}" aria-pressed="${state.solo === i}">只聽這一段</button>
  </div>`;
}
function renderBands() { $("bands").innerHTML = state.bands.map(bandHTML).join(""); }

function updateBandOutputs(i) {
  const b = state.bands[i], el = $("bands").querySelector(`[data-index="${i}"]`);
  el.querySelector(".band-region").textContent = regionAt(b.freq).zh;
  const outs = el.querySelectorAll("output");
  outs[0].textContent = formatFreq(b.freq);
  outs[1].textContent = b.type === "peaking" ? `${b.gain > 0 ? "+" : ""}${b.gain} dB` : "—";
  outs[2].textContent = b.q.toFixed(1);
  el.querySelector('[data-field="freq"]').value = freqToSlider(b.freq);
  el.querySelector('[data-field="gain"]').value = b.gain;
}

function setBand(i, patch, fromSlider = false) {
  Object.assign(state.bands[i], patch);
  applyBand(filters[i], state.bands[i]);
  if (state.solo === i) route();
  if (!fromSlider || patch.type) renderBands(); else updateBandOutputs(i);
  $("preset").value = "";
  $("preset-desc").textContent = "";
}

$("bands").addEventListener("input", e => {
  const t = e.target; if (!t.dataset.field) return;
  const i = +t.dataset.band, v = +t.value;
  const patch = t.dataset.field === "freq" ? { freq: sliderToFreq(v) } : { [t.dataset.field]: v };
  setBand(i, patch, true);
});
$("bands").addEventListener("click", e => {
  const t = e.target.closest("[data-type],[data-solo]"); if (!t) return;
  if (t.dataset.type) setBand(+t.dataset.band, { type: t.dataset.type });
  else { const i = +t.dataset.solo; state.solo = state.solo === i ? -1 : i; route(); renderBands(); }
});
$("bypass").addEventListener("click", e => {
  const t = e.target.closest("[data-bypass]"); if (!t) return;
  state.bypass = t.dataset.bypass === "1"; state.solo = -1; route(); renderBands();
  document.querySelectorAll("#bypass button").forEach(b => b.setAttribute("aria-pressed", String(b === t)));
});
$("preset").innerHTML = `<option value="">預設音色…</option>` + PRESETS.map((p, i) => `<option value="${i}">${p.name}</option>`).join("");
$("preset").addEventListener("change", e => {
  const p = PRESETS[+e.target.value]; if (!p) return;
  p.bands.forEach((b, i) => { Object.assign(state.bands[i], b); applyBand(filters[i], state.bands[i]); });
  state.solo = -1; route(); renderBands();
  $("preset-desc").textContent = p.desc;
});
$("reset").addEventListener("click", () => {
  state.bands = clone(DEFAULT_BANDS); state.bands.forEach((b, i) => applyBand(filters[i], b));
  state.solo = -1; route(); renderBands(); $("preset").value = ""; $("preset-desc").textContent = "";
});

// ---------------------------------------------------------------------------
// 圖
// ---------------------------------------------------------------------------
let C = {};
function readColors() {
  const s = getComputedStyle(document.documentElement);
  for (const k of ["text", "muted", "border", "surface", "accent", "accent-strong", "accent-soft", "bg"]) C[k] = s.getPropertyValue(`--${k}`).trim();
}
readColors();
new MutationObserver(readColors).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

function prep(canvas) {
  const dpr = Math.max(1, window.devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const g = canvas.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  g.font = `12px ${getComputedStyle(document.body).fontFamily}`;
  return { g, w, h };
}
const PAD = { l: 40, r: 12 };
const xOf = (f, w) => PAD.l + freqToRatio(f, state.log) * (w - PAD.l - PAD.r);
const fOf = (x, w) => ratioToFreq((x - PAD.l) / (w - PAD.l - PAD.r), state.log);
const GRID_LOG = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const GRID_LIN = [2000, 5000, 10000, 15000, 20000];

function freqGrid(g, w, top, bottom, labels = true) {
  g.strokeStyle = C.border; g.lineWidth = 1; g.fillStyle = C.muted; g.textAlign = "center";
  let lastRight = -Infinity; // 手機上標籤太擠時跳過，刻度線照畫
  for (const f of state.log ? GRID_LOG : GRID_LIN) {
    const x = Math.round(xOf(f, w)) + 0.5;
    g.beginPath(); g.moveTo(x, top); g.lineTo(x, bottom); g.stroke();
    if (!labels) continue;
    const text = formatFreq(f).replace(" ", ""), half = g.measureText(text).width / 2, cx = Math.min(x, w - half - 2);
    if (cx - half < lastRight + 6) continue;
    g.fillText(text, cx, bottom + 14);
    lastRight = cx + half;
  }
}

const timeBuf = new Float32Array(scopeAnalyser.fftSize);
function drawScope() {
  const { g, w, h } = prep($("scope"));
  scopeAnalyser.getFloatTimeDomainData(timeBuf);
  const show = 1024;
  let start = 0; // 從往上穿過 0 的地方開始畫，週期波形才會停住不跑
  for (let i = 1; i < timeBuf.length - show; i++) if (timeBuf[i - 1] < 0 && timeBuf[i] >= 0) { start = i; break; }
  const mid = h / 2;
  g.strokeStyle = C.border; g.beginPath(); g.moveTo(0, mid + 0.5); g.lineTo(w, mid + 0.5); g.stroke();
  let peak = 0;
  for (let i = 0; i < show; i++) peak = Math.max(peak, Math.abs(timeBuf[start + i]));
  const scale = (h / 2 - 8) / Math.max(0.05, peak); // 自動放大到看得清楚
  g.strokeStyle = C["accent-strong"]; g.lineWidth = 2; g.beginPath();
  for (let i = 0; i < show; i++) {
    const x = (i / (show - 1)) * w, y = mid - timeBuf[start + i] * scale;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  $("scope-caption").textContent = `橫軸是時間（畫面寬約 ${(show / ctx.sampleRate * 1000).toFixed(0)} 毫秒），縱軸是振幅（自動縮放）。`;
}

const DB_MIN = -110, DB_MAX = -10;
let freqBuf = new Float32Array(analyser.frequencyBinCount);
let hoverX = -1;
function drawSpectrum() {
  const canvas = $("spectrum"); const { g, w, h } = prep(canvas);
  const top = 18, bottom = h - 20;
  // 頻段名稱與分界
  g.textAlign = "center";
  REGIONS.forEach(r => {
    const x0 = xOf(r.min, w), x1 = xOf(r.max, w);
    if (state.solo < 0 && x1 - x0 > 34) { g.fillStyle = C.muted; g.fillText(r.zh, (x0 + x1) / 2, 12); }
  });
  if (state.solo >= 0) { // 只聽這一段：標出聽得到的範圍
    const b = state.bands[state.solo], bw = b.type === "peaking" ? Math.max(b.q, 0.7) : 0;
    const lo = b.type === "lowpass" ? 20 : b.type === "highpass" ? b.freq : b.freq / 2 ** (1 / (2 * bw));
    const hi = b.type === "highpass" ? 20000 : b.type === "lowpass" ? b.freq : b.freq * 2 ** (1 / (2 * bw));
    g.fillStyle = C["accent-soft"]; g.fillRect(xOf(lo, w), top, xOf(hi, w) - xOf(lo, w), bottom - top);
    g.fillStyle = C["accent-strong"]; g.fillText(`只聽第 ${state.solo + 1} 段`, (xOf(lo, w) + xOf(hi, w)) / 2, 12);
  }
  freqGrid(g, w, top, bottom);
  g.textAlign = "right"; g.fillStyle = C.muted; g.strokeStyle = C.border;
  for (const db of [-20, -50, -80]) {
    const y = Math.round(top + ((DB_MAX - db) / (DB_MAX - DB_MIN)) * (bottom - top)) + 0.5;
    g.beginPath(); g.moveTo(PAD.l, y); g.lineTo(w - PAD.r, y); g.stroke(); g.fillText(`${db}`, PAD.l - 6, y + 4);
  }
  g.textAlign = "left"; g.fillText("dB", 4, top + 4);
  if (freqBuf.length !== analyser.frequencyBinCount) freqBuf = new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(freqBuf);
  const binHz = ctx.sampleRate / analyser.fftSize;
  // 每一個像素欄取這一欄裡最大的值（線性刻度高頻一欄會有很多個頻率格）
  const yOf = db => top + ((DB_MAX - Math.max(DB_MIN, Math.min(DB_MAX, db))) / (DB_MAX - DB_MIN)) * (bottom - top);
  g.beginPath(); g.moveTo(PAD.l, bottom);
  let px = PAD.l;
  for (; px <= w - PAD.r; px++) {
    const f0 = fOf(px, w), f1 = fOf(px + 1, w);
    let i0 = Math.floor(f0 / binHz), i1 = Math.max(i0, Math.floor(f1 / binHz));
    let best = -Infinity;
    for (let i = i0; i <= i1 && i < freqBuf.length; i++) best = Math.max(best, freqBuf[i]);
    if (!isFinite(best)) best = DB_MIN;
    g.lineTo(px, yOf(best));
  }
  g.lineTo(w - PAD.r, bottom); g.closePath();
  g.fillStyle = C["accent-soft"]; g.fill();
  g.strokeStyle = C["accent-strong"]; g.lineWidth = 1.5; g.stroke();
  // 滑鼠所在的頻率
  if (hoverX >= PAD.l && hoverX <= w - PAD.r) {
    const f = fOf(hoverX, w), i = Math.round(f / binHz), db = freqBuf[i];
    g.strokeStyle = C.text; g.lineWidth = 1; g.beginPath(); g.moveTo(hoverX + 0.5, top); g.lineTo(hoverX + 0.5, bottom); g.stroke();
    const tip = $("tooltip");
    tip.textContent = `${formatFreq(f)}・${regionAt(f).zh}・${isFinite(db) ? db.toFixed(0) : "—"} dB`;
    tip.style.left = `${Math.max(70, Math.min(w - 70, hoverX))}px`; tip.style.top = `${top + 6}px`; tip.hidden = false;
  } else $("tooltip").hidden = true;
}
$("spectrum").addEventListener("pointermove", e => { hoverX = e.offsetX; });
$("spectrum").addEventListener("pointerleave", () => { hoverX = -1; });

// EQ 曲線：五個濾波器的頻率響應相乘（dB 相加）
const RESP_N = 240;
const respF = new Float32Array(RESP_N), mag = new Float32Array(RESP_N), phase = new Float32Array(RESP_N);
function drawCurve() {
  const { g, w, h } = prep($("curve"));
  const top = 10, bottom = h - 20, yOf = db => top + ((GAIN_RANGE - db) / (2 * GAIN_RANGE)) * (bottom - top);
  freqGrid(g, w, top, bottom);
  g.textAlign = "right"; g.fillStyle = C.muted; g.strokeStyle = C.border;
  for (const db of [12, 6, 0, -6, -12]) {
    const y = Math.round(yOf(db)) + 0.5;
    g.lineWidth = db === 0 ? 1.5 : 1; g.beginPath(); g.moveTo(PAD.l, y); g.lineTo(w - PAD.r, y); g.stroke();
    g.fillText(`${db > 0 ? "+" : ""}${db}`, PAD.l - 6, y + 4);
  }
  for (let i = 0; i < RESP_N; i++) respF[i] = fOf(PAD.l + (i / (RESP_N - 1)) * (w - PAD.l - PAD.r), w);
  const total = new Float32Array(RESP_N);
  filters.forEach(f => { f.getFrequencyResponse(respF, mag, phase); for (let i = 0; i < RESP_N; i++) total[i] += 20 * Math.log10(Math.max(mag[i], 1e-6)); });
  g.strokeStyle = state.bypass ? C.muted : C["accent-strong"]; g.lineWidth = 2; g.beginPath();
  for (let i = 0; i < RESP_N; i++) { const x = PAD.l + (i / (RESP_N - 1)) * (w - PAD.l - PAD.r), y = yOf(total[i]); i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();
  g.textAlign = "center";
  state.bands.forEach((b, i) => {
    const x = xOf(b.freq, w), y = yOf(b.type === "peaking" ? b.gain : 0);
    g.fillStyle = i === dragging || i === state.solo ? C["accent-strong"] : C.surface;
    g.strokeStyle = C["accent-strong"]; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = i === dragging || i === state.solo ? C.bg : C.text; g.fillText(String(i + 1), x, y + 4);
  });
}

let dragging = -1;
const curve = $("curve");
function curvePos(e) { const r = curve.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, r.width, r.height]; }
curve.addEventListener("pointerdown", e => {
  const [x, y, w, h] = curvePos(e), top = 10, bottom = h - 20;
  let best = -1, dist = 22;
  state.bands.forEach((b, i) => {
    const bx = xOf(b.freq, w), by = top + ((GAIN_RANGE - (b.type === "peaking" ? b.gain : 0)) / (2 * GAIN_RANGE)) * (bottom - top);
    const d = Math.hypot(x - bx, y - by); if (d < dist) { dist = d; best = i; }
  });
  if (best < 0) return;
  dragging = best; curve.setPointerCapture(e.pointerId); e.preventDefault();
});
curve.addEventListener("pointermove", e => {
  if (dragging < 0) return;
  const [x, y, w, h] = curvePos(e), top = 10, bottom = h - 20;
  const freq = Math.round(Math.max(20, Math.min(20000, fOf(x, w))));
  const gain = Math.round(Math.max(-GAIN_RANGE, Math.min(GAIN_RANGE, GAIN_RANGE - ((y - top) / (bottom - top)) * 2 * GAIN_RANGE)) * 2) / 2;
  setBand(dragging, state.bands[dragging].type === "peaking" ? { freq, gain } : { freq }, true);
});
const endDrag = () => { dragging = -1; };
curve.addEventListener("pointerup", endDrag); curve.addEventListener("pointercancel", endDrag);

// FFT 與刻度
function renderAnalysis() {
  document.querySelectorAll("#fft-size [data-fft]").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.fft === state.fft)));
  document.querySelectorAll("#scale [data-log]").forEach(b => b.setAttribute("aria-pressed", String((b.dataset.log === "1") === state.log)));
  const df = freqResolution(ctx.sampleRate, state.fft);
  $("resolution").textContent = `Δf = ${ctx.sampleRate} ÷ ${state.fft} ≈ ${df < 10 ? df.toFixed(1) : Math.round(df)} Hz`;
}
$("fft-size").addEventListener("click", e => { const b = e.target.closest("[data-fft]"); if (!b) return; state.fft = +b.dataset.fft; analyser.fftSize = state.fft; renderAnalysis(); });
$("scale").addEventListener("click", e => { const b = e.target.closest("[data-log]"); if (!b) return; state.log = b.dataset.log === "1"; renderAnalysis(); });

function frame() {
  drawScope(); drawSpectrum(); drawCurve();
  if (state.playing && state.source === "gen" && state.wave === "sweep") {
    const t = (ctx.currentTime - sweepStart) / SWEEP_SECONDS;
    $("wave-hint").textContent = `${WAVEFORMS.at(-1).hint}　目前約 ${formatFreq(20 * 1000 ** Math.min(1, Math.max(0, t)))}`;
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
async function init() {
  renderSource(); renderBands(); renderPlay(); renderAnalysis();
  $("volume-v").textContent = `${Math.round(state.volume * 100)}%`;
  try {
    samples = await (await fetch("samples.json", { cache: "no-cache" })).json(); // 每次確認最新版，避免拿到舊快取
    $("sample").innerHTML = samples.map((s, i) => `<option value="${i}">${s.zh}</option>`).join("");
  } catch (e) { console.error(e); }
  requestAnimationFrame(frame);
}
init();
