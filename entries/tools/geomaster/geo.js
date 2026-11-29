// GeoMaster 的邏輯：特徵名稱（中文為主、英文為輔）、地圖上色規則、反查。不碰畫面、不依賴套件；
// tests/test_geomaster.py 用 Node 測。

export const GROUPS = ["資訊", "標誌", "基礎設施", "城市", "自然", "車輛"];

// kind：image 圖片特徵（標出有照片的國家）／value 一國一個值（依值上色）／multi 一國多個值（選一個值）
const F = (key, zh, en, group, kind = "image") => ({ key, zh, en, group, kind });
export const FEATURES = [
  F("CameraGens", "街景相機世代", "Camera generations", "資訊", "multi"),
  F("Years", "拍攝年份", "Coverage years", "資訊", "multi"),
  F("Drivingside", "行車方向", "Driving side", "資訊", "value"),
  F("Signs_stop", "停車標誌", "Stop signs", "標誌"),
  F("Signs_yield", "讓路標誌", "Yield signs", "標誌"),
  F("Signs_speed", "速限標誌", "Speed limit signs", "標誌"),
  F("Signs_chevrons", "彎道指示牌", "Chevrons", "標誌"),
  F("Signs_pedestrian", "行人穿越標誌", "Pedestrian crossing", "標誌"),
  F("Signs_animalwarning", "動物警告標誌", "Animal warning", "標誌"),
  F("Signs_railwaycrossing", "平交道標誌", "Railway crossing", "標誌"),
  F("Signs_directions", "方向指示牌", "Direction signs", "標誌"),
  F("Signs_roadnumbering", "道路編號", "Road numbering", "標誌"),
  F("Signs_streetnames", "路名牌", "Street name signs", "標誌"),
  F("Signs_citysigns", "城鎮入口牌", "City signs", "標誌"),
  F("Signs_river", "河流標誌", "River signs", "標誌"),
  F("Signs_busstop", "公車站牌", "Bus stops", "標誌"),
  F("Signs_tramstop", "電車站牌", "Tram stops", "標誌"),
  F("Signs_tramspeed", "電車速限", "Tram speed signs", "標誌"),
  F("Signs_signposts", "標誌桿", "Sign posts", "標誌"),
  F("Signs_backofsigns", "標誌背面", "Back of signs", "標誌"),
  F("Lines", "道路標線顏色", "Road lines", "基礎設施", "value"),
  F("Sidewalks", "人行道", "Sidewalks", "基礎設施"),
  F("Bollards", "護柱", "Bollards", "基礎設施"),
  F("Trafficlights", "紅綠燈", "Traffic lights", "基礎設施"),
  F("Utilitypoles", "電線桿", "Utility poles", "基礎設施"),
  F("Postboxes", "郵筒", "Postboxes", "基礎設施"),
  F("Architecture", "建築", "Architecture", "城市"),
  F("Housenumbers", "門牌", "House numbers", "城市"),
  F("Licenseplates", "車牌", "License plates", "城市"),
  F("Flags", "國旗", "Flags", "城市"),
  F("Companies_gasstations", "加油站", "Gas stations", "城市"),
  F("Companies_post", "郵政", "Postal services", "城市"),
  F("Companies_beer", "啤酒品牌", "Beer brands", "城市"),
  F("Nature", "植被", "Vegetation", "自然"),
  F("Sceneries", "景觀", "Sceneries", "自然"),
  F("Snow", "雪地街景", "Snow coverage", "自然", "value"),
  F("Rifts", "相機裂縫", "Camera rifts", "自然"),
  F("Googlevehicles_cars", "街景車", "Google cars", "車輛"),
  F("Followcars", "跟拍車", "Follow cars", "車輛"),
  F("Googlevehicles_motorcycles", "街景機車", "Motorcycles", "車輛"),
  F("Googlevehicles_atvs", "全地形車", "ATVs", "車輛"),
  F("Googlevehicles_snowmobiles", "雪地摩托車", "Snowmobiles", "車輛"),
  F("Googlevehicles_trains", "火車", "Trains", "車輛"),
  F("Googlevehicles_cablecars", "纜車", "Cable cars", "車輛"),
  F("Googlevehicles_boats", "船", "Boats", "車輛"),
  F("Googlevehicles_animals", "動物", "Animals", "車輛"),
  F("Googlevehicles_others", "其他載具", "Other vehicles", "車輛"),
];
const BY_KEY = new Map(FEATURES.map(f => [f.key, f]));
export const featureByKey = key => BY_KEY.get(key) || null;
export const allFeatures = () => FEATURES;

export function searchFeatures(query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return FEATURES;
  return FEATURES.filter(f => [f.zh, f.en, f.key].some(s => s.toLowerCase().includes(q)));
}

// ---------------------------------------------------------------------------
// 值的中文
// ---------------------------------------------------------------------------
const COLOR_ZH = { white: "白", yellow: "黃", red: "紅", blue: "藍", orange: "橘" };
const colors = s => s.trim().toLowerCase().split(/\s+and\s+/).map(c => COLOR_ZH[c] || c).join("與");

export function valueLabel(field, value) {
  if (field === "Drivingside") return { Left: "靠左", Right: "靠右" }[value] || value;
  if (field === "Snow") return { Outdoor: "戶外", Indoor: "室內", Both: "戶外與室內" }[value] || value;
  if (field === "Lines") {
    const m = /Outside:\s*(.+?)\s*\|\s*Inside:\s*(.+)/i.exec(value);
    return m ? `邊線${colors(m[1])}・中線${colors(m[2])}` : value;
  }
  return value;
}

export const COVERAGE_LABEL = { full: "有街景", rare: "少量街景", none: "沒有街景" };

// ---------------------------------------------------------------------------
// 上色：回傳每個國家的狀態與圖例
//   states[iso].kind：full／rare／none（沒選特徵時的街景覆蓋）、has／nodata／none（圖片與多值特徵）、value（依值上色）
// ---------------------------------------------------------------------------
export function classify(featureKey, countries, images = null, chosen = null) {
  const states = {};
  const covered = countries.filter(c => c.coverage !== "none");
  for (const c of countries) if (c.coverage === "none") states[c.iso] = { kind: "none" };

  if (!featureKey) {
    for (const c of covered) states[c.iso] = { kind: c.coverage };
    const legend = ["full", "rare", "none"].map(value => ({
      value, label: COVERAGE_LABEL[value], count: countries.filter(c => c.coverage === value).length,
    }));
    return { states, legend, total: covered.length };
  }

  const feature = featureByKey(featureKey);
  if (!feature) throw new Error(`unknown feature ${featureKey}`);

  if (feature.kind === "image") {
    let total = 0;
    for (const c of covered) {
      const count = (images && images[c.iso] || []).length;
      states[c.iso] = count ? { kind: "has", count } : { kind: "nodata" };
      if (count) total++;
    }
    return { states, legend: [], total };
  }

  if (feature.kind === "value") {
    const counts = new Map();
    for (const c of covered) if (c[featureKey]) counts.set(c[featureKey], (counts.get(c[featureKey]) || 0) + 1);
    const legend = [...counts].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
      .map(([value, count]) => ({ value, label: valueLabel(featureKey, value), count }));
    const index = new Map(legend.map((l, i) => [l.value, i]));
    for (const c of covered) {
      states[c.iso] = c[featureKey] ? { kind: "value", value: c[featureKey], index: index.get(c[featureKey]) } : { kind: "nodata" };
    }
    return { states, legend, total: legend.reduce((s, l) => s + l.count, 0) };
  }

  // multi：先列出所有值（年份照年份排，其他照國家數），再亮出選中的那個值
  const counts = new Map();
  for (const c of covered) for (const v of c[featureKey] || []) counts.set(v, (counts.get(v) || 0) + 1);
  const entries = [...counts];
  entries.sort(featureKey === "Years" ? (a, b) => String(b[0]).localeCompare(String(a[0])) : (a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  const legend = entries.map(([value, count]) => ({ value, label: valueLabel(featureKey, value), count }));
  const byCount = [...legend].sort((a, b) => b.count - a.count);
  const pick = legend.some(l => l.value === chosen) ? chosen : byCount[0]?.value ?? null;
  let total = 0;
  for (const c of covered) {
    const has = (c[featureKey] || []).includes(pick);
    states[c.iso] = { kind: has ? "has" : "nodata" };
    if (has) total++;
  }
  return { states, legend, total, chosen: pick };
}

// ---------------------------------------------------------------------------
// 反查：遊戲裡看到網域、電話區碼、路名字尾，找出是哪些國家
// ---------------------------------------------------------------------------
export const LOOKUP_LABEL = { Domains: "網域", Phonenumbers: "電話區碼", Streetsuffix: "路名" };

export function lookup(query, countries) {
  const q = String(query || "").trim().toLowerCase();
  if (q.length < 2) return [];
  const out = [];
  for (const c of countries) {
    if (q.startsWith(".")) {
      const hit = (c.Domains || []).find(v => v.toLowerCase() === q);
      if (hit) out.push({ iso: c.iso, field: "Domains", value: hit });
    } else if (q.startsWith("+")) {
      const digits = q.replace(/\s/g, "");
      const hit = (c.Phonenumbers || []).find(v => v.replace(/\s/g, "") === digits);
      if (hit) out.push({ iso: c.iso, field: "Phonenumbers", value: hit });
    } else {
      const hit = (c.Streetsuffix || []).find(v => v.toLowerCase().includes(q));
      if (hit) out.push({ iso: c.iso, field: "Streetsuffix", value: hit });
    }
  }
  return out;
}

export const plonkitUrl = country => `https://www.plonkit.net/${encodeURIComponent(country.slug)}`;
