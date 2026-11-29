// 參數等化器的計算：頻率刻度、傅立葉級數（方波、鋸齒波）、頻率解析度、頻段說明、預設音色。
// 不碰畫面與聲音，tests/test_eq.py 用 Node 測。

export const MIN_FREQ = 20;
export const MAX_FREQ = 20000;
export const GAIN_RANGE = 15; // EQ 增益 ±15 dB
const LOG_MIN = Math.log10(MIN_FREQ);
const LOG_MAX = Math.log10(MAX_FREQ);

// 頻率 ↔ 橫軸位置（0～1）。對數刻度像耳朵：每一個「八度」一樣寬；線性刻度像 FFT 的頻率格：每一格一樣寬
export function freqToRatio(f, log = true) {
  const x = Math.max(MIN_FREQ, Math.min(MAX_FREQ, f));
  return log ? (Math.log10(x) - LOG_MIN) / (LOG_MAX - LOG_MIN) : (x - MIN_FREQ) / (MAX_FREQ - MIN_FREQ);
}
export function ratioToFreq(r, log = true) {
  const t = Math.max(0, Math.min(1, r));
  return log ? 10 ** (LOG_MIN + t * (LOG_MAX - LOG_MIN)) : MIN_FREQ + t * (MAX_FREQ - MIN_FREQ);
}

// 頻率滑桿（0～1000，對數；滑桿用 step="any"，所以不取整，440 Hz 來回換算還是 440 Hz）
export const sliderToFreq = v => ratioToFreq(v / 1000, true);
export const freqToSlider = f => freqToRatio(f, true) * 1000;

export function formatFreq(f) {
  if (f < 1000) return `${Math.round(f)} Hz`;
  return `${(f / 1000).toFixed(1).replace(/\.0$/, "")} kHz`;
}

// Δf = 取樣率 ÷ FFT 長度：頻譜上相鄰兩根柱子差幾 Hz
export const freqResolution = (sampleRate, fftSize) => sampleRate / fftSize;

// 傅立葉級數的係數（給 Web Audio 的 PeriodicWave：real 是 cos、imag 是 sin，索引 k 是第 k 次諧波）
//   方波   = (4/π) Σ sin(kωt)/k，k = 1, 3, 5, …（n 項）
//   鋸齒波 = (2/π) Σ (−1)^(k+1) sin(kωt)/k，k = 1, 2, 3, …（n 項）
export function harmonicSeries(type, n) {
  const terms = Math.max(1, Math.floor(n));
  const top = type === "square" ? 2 * terms - 1 : terms;
  const real = new Array(top + 1).fill(0);
  const imag = new Array(top + 1).fill(0);
  for (let k = 1; k <= top; k++) {
    if (type === "square") imag[k] = k % 2 ? 4 / (Math.PI * k) : 0;
    else imag[k] = (2 / (Math.PI * k)) * (k % 2 ? 1 : -1);
  }
  return { real, imag };
}

export const REGIONS = [
  { zh: "超低頻", en: "Sub-bass", min: 20, max: 60, feel: "重量、震動感", example: "大鼓最底部、貝斯最低音" },
  { zh: "低頻", en: "Bass", min: 60, max: 250, feel: "厚度、溫暖", example: "貝斯、男聲的基音" },
  { zh: "中低頻", en: "Low mids", min: 250, max: 1000, feel: "身體感、厚薄", example: "人聲的胸腔共鳴、吉他琴身" },
  { zh: "中高頻", en: "Presence", min: 1000, max: 5000, feel: "清晰度、存在感", example: "人聲咬字、子音" },
  { zh: "高頻", en: "Air", min: 5000, max: 20000, feel: "亮度、空氣感", example: "鈸、齒音、泛音" },
];
export const regionAt = f => REGIONS.find(r => f >= r.min && f < r.max) || (f < MIN_FREQ ? REGIONS[0] : REGIONS[REGIONS.length - 1]);

// 聲音來源：訊號產生器
export const WAVEFORMS = [
  { key: "sine", zh: "正弦波", hint: "只有一個頻率：頻譜上只有一根線。拉頻率，聽音高怎麼變。" },
  { key: "beats", zh: "兩個正弦波（拍頻）", hint: "兩個很接近的頻率相加，音量會以兩者的差（Δf）忽大忽小。" },
  { key: "square", zh: "方波（諧波疊加）", hint: "傅立葉級數：只有奇數次諧波，第 k 次的大小是 1/k。項數越多，波形越方。" },
  { key: "sawtooth", zh: "鋸齒波（諧波疊加）", hint: "傅立葉級數：每一次諧波都有，第 k 次的大小是 1/k。" },
  { key: "white", zh: "白噪音", hint: "每個頻率一樣強（線性刻度上是平的）。調 EQ 時最聽得出差別。" },
  { key: "pink", zh: "粉紅噪音", hint: "每個八度一樣強（對數刻度上比較平），聽起來比白噪音柔和。" },
  { key: "sweep", zh: "掃頻（20 Hz → 20 kHz）", hint: "頻率從低到高掃過去，看那根線在頻譜上移動；聽聽自己聽得到多高。" },
];

export const DEFAULT_BANDS = [
  { type: "peaking", freq: 60, q: 1, gain: 0, alt: "highpass" },
  { type: "peaking", freq: 230, q: 1, gain: 0 },
  { type: "peaking", freq: 910, q: 1, gain: 0 },
  { type: "peaking", freq: 3600, q: 1, gain: 0 },
  { type: "peaking", freq: 12000, q: 1, gain: 0, alt: "lowpass" },
];
export const TYPE_LABEL = { peaking: "峰值", highpass: "高通", lowpass: "低通" };

const B = (type, freq, q, gain) => ({ type, freq, q, gain });
export const PRESETS = [
  { name: "去混濁", desc: "壓掉悶悶、糊糊的中低頻，樂器比較分得開。", bands: [B("peaking", 80, 0.8, 0), B("peaking", 180, 1.1, -3), B("peaking", 350, 1.2, -4), B("peaking", 1600, 1, 1), B("peaking", 10000, 0.7, 1)] },
  { name: "人聲增強", desc: "人聲更靠前，咬字更清楚。", bands: [B("highpass", 75, 0.7, 0), B("peaking", 200, 1, -2), B("peaking", 1200, 1, 1), B("peaking", 3500, 1, 4), B("peaking", 10000, 0.7, 2)] },
  { name: "修飾刺耳", desc: "壓掉尖銳、聽久會累的頻段。", bands: [B("peaking", 80, 0.8, 0), B("peaking", 250, 1, 1), B("peaking", 2500, 1.2, -3), B("peaking", 4500, 1.4, -4), B("peaking", 12000, 0.8, -1)] },
  { name: "空氣感", desc: "高頻更亮、更開，聽起來比較通透。", bands: [B("highpass", 150, 0.7, 0), B("peaking", 250, 1, -1), B("peaking", 2000, 1, 1), B("peaking", 8000, 0.8, 3), B("peaking", 14000, 0.7, 4)] },
  { name: "老收音機", desc: "只留 300～3400 Hz，像早期電話或收音機。", bands: [B("highpass", 300, 0.7, 0), B("peaking", 500, 1, -2), B("peaking", 1000, 1, 3), B("peaking", 2500, 1, 2), B("lowpass", 3400, 0.7, 0)] },
];
