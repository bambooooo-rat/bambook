// GeoMaster 頁面：選特徵 → 地圖依值上色 → 點國家看照片與 Plonk It 連結；搜尋框也能反查網域、電話區碼、路名。
// 上色與反查的規則在 geo.js；資料由 build_data.py 從 static/data.json 拆出來。
import { geoNaturalEarth1, geoPath } from "https://cdn.jsdelivr.net/npm/d3-geo@3.1.1/+esm";
import { feature as topoFeature } from "https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/+esm";
import { zoom as d3zoom, zoomIdentity } from "https://cdn.jsdelivr.net/npm/d3-zoom@3.0.0/+esm";
import { select } from "https://cdn.jsdelivr.net/npm/d3-selection@3.0.0/+esm";
import { GROUPS, featureByKey, searchFeatures, classify, lookup, valueLabel, plonkitUrl, LOOKUP_LABEL, COVERAGE_LABEL } from "./geo.js";

const WORLD_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json";
const REGION_ORDER = ["歐洲", "亞洲", "非洲", "北美與中美", "南美", "大洋洲", "南極與南方島嶼", "其他"];
const $ = id => document.getElementById(id);
const escapeHTML = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const zhName = (() => { const d = new Intl.DisplayNames(["zh-Hant-TW"], { type: "region" }); return iso => (iso === "XK" ? "科索沃" : d.of(iso)); })();
const enName = (() => { const d = new Intl.DisplayNames(["en"], { type: "region" }); return iso => (iso === "XK" ? "Kosovo" : d.of(iso)); })();

const state = { feature: null, value: null, query: "", lookupResults: null, images: null, result: null, selected: null };
let countries = [];
let byIso = new Map();
const imageCache = new Map();
let shapes = new Map(); // iso → SVG 元素
let zoomBehavior = null;

// ---------------------------------------------------------------------------
// 選單
// ---------------------------------------------------------------------------
function featureButton(f) {
  return `<li><button type="button" class="feature" data-feature="${f.key}" aria-current="${state.feature === f.key && !state.lookupResults}">
    <span class="zh">${escapeHTML(f.zh)}</span><span class="en">${escapeHTML(f.en)}</span></button></li>`;
}

function renderPicker() {
  const q = state.query.trim();
  const found = searchFeatures(q);
  const hits = q ? lookup(q, countries) : [];
  let html = "";
  if (hits.length) {
    html += `<p class="group-name">反查「${escapeHTML(q)}」</p><ul class="feature-list">
      <li><button type="button" class="feature lookup-result" data-lookup="all"><span class="zh">在地圖上標出 ${hits.length} 個國家</span></button></li>
      ${hits.slice(0, 12).map(h => `<li><button type="button" class="feature" data-country="${h.iso}">
        <span class="zh">${escapeHTML(zhName(h.iso))}</span><span class="en">${escapeHTML(LOOKUP_LABEL[h.field])} ${escapeHTML(h.value)}</span></button></li>`).join("")}
    </ul>`;
  }
  for (const group of GROUPS) {
    const items = found.filter(f => f.group === group);
    if (items.length) html += `<p class="group-name">${group}</p><ul class="feature-list">${items.map(featureButton).join("")}</ul>`;
  }
  if (!html) html = `<p class="search-hint">找不到「${escapeHTML(q)}」。網域要以「.」開頭（.rs），電話區碼以「+」開頭（+381）。</p>`;
  $("feature-list").innerHTML = html;
}

function openPicker(open) {
  $("picker").classList.toggle("is-open", open);
  $("scrim").hidden = !open;
  if (open) setTimeout(() => $("search").focus(), 50);
}

// ---------------------------------------------------------------------------
// 地圖
// ---------------------------------------------------------------------------
function fillFor(iso) {
  const s = state.result?.states[iso];
  if (!s) return "var(--map-none)";
  if (s.kind === "value") return `var(--v${Math.min(s.index, 4)})`;
  return { full: "var(--map-full)", rare: "var(--map-rare)", none: "var(--map-none)", has: "var(--map-has)", nodata: "var(--map-nodata)" }[s.kind];
}

async function buildMap() {
  const topo = await (await fetch(WORLD_URL)).json();
  const geo = topoFeature(topo, topo.objects.countries);
  geo.features = geo.features.filter(f => f.id !== "010"); // 南極洲
  const svg = select("#map");
  const width = 960;
  const projection = geoNaturalEarth1().fitWidth(width, geo);
  const path = geoPath(projection);
  const height = Math.ceil(path.bounds(geo)[1][1]) + 4;
  svg.attr("viewBox", `0 0 ${width} ${height}`);
  const layer = svg.append("g");

  const isoByTopo = new Map(countries.filter(c => c.topo).map(c => [c.topo, c.iso]));
  for (const f of geo.features) {
    const iso = isoByTopo.get(f.id) || isoByTopo.get(f.properties.name);
    const el = layer.append("path").attr("class", "land").attr("d", path(f));
    if (!iso) { el.attr("fill", "var(--map-none)"); continue; }
    el.attr("data-iso", iso);
    shapes.set(iso, el.node());
    if (path.area(f) < 14 && isClickable(iso)) { // 有街景但太小點不到（摩納哥、新加坡…）：另外畫圓點
      const [x, y] = path.centroid(f);
      addDot(layer, iso, x, y);
    }
  }
  for (const c of countries) {
    if (c.point && !shapes.has(c.iso) && isClickable(c.iso)) {
      const xy = projection([c.point[1], c.point[0]]);
      if (xy) addDot(layer, c.iso, xy[0], xy[1]);
    }
  }

  zoomBehavior = d3zoom().scaleExtent([1, 14]).translateExtent([[0, 0], [width, height]])
    .filter(e => (e.type === "wheel" ? e.ctrlKey || e.metaKey : !e.button))
    .on("zoom", e => {
      layer.attr("transform", e.transform);
      layer.selectAll("circle.dot").attr("r", 3.4 / Math.sqrt(e.transform.k));
    });
  svg.call(zoomBehavior);
  $("zoom-in").onclick = () => svg.call(zoomBehavior.scaleBy, 1.8);
  $("zoom-out").onclick = () => svg.call(zoomBehavior.scaleBy, 1 / 1.8);
  $("zoom-reset").onclick = () => svg.call(zoomBehavior.transform, zoomIdentity);

  const box = $("map-box");
  const tip = $("tooltip");
  svg.on("mousemove", e => {
    const iso = e.target.dataset?.iso;
    if (!iso || matchMedia("(hover: none)").matches) { tip.hidden = true; return; }
    const r = box.getBoundingClientRect();
    tip.textContent = `${zhName(iso)}　${describe(iso)}`;
    tip.style.left = `${e.clientX - r.left}px`;
    tip.style.top = `${e.clientY - r.top}px`;
    tip.hidden = false;
  }).on("mouseleave", () => { tip.hidden = true; });
  svg.on("click", e => { const iso = e.target.dataset?.iso; if (iso && isClickable(iso)) openCountry(iso); });
}

function addDot(layer, iso, x, y) {
  const el = layer.append("circle").attr("class", "dot").attr("cx", x).attr("cy", y).attr("r", 3.4).attr("data-iso", iso);
  if (!shapes.has(iso)) shapes.set(iso, el.node());
}

const isClickable = iso => byIso.get(iso)?.coverage !== "none";

function paintMap() {
  document.querySelectorAll("#map [data-iso]").forEach(el => {
    const iso = el.dataset.iso;
    el.setAttribute("fill", fillFor(iso));
    el.classList.toggle("clickable", isClickable(iso));
    el.classList.toggle("is-selected", iso === state.selected);
  });
}

function highlight(iso, on) {
  document.querySelectorAll(`#map [data-iso="${iso}"]`).forEach(el => el.classList.toggle("is-hover", on));
}

// ---------------------------------------------------------------------------
// 目前的特徵：標題、說明、圖例、地圖下方
// ---------------------------------------------------------------------------
function describe(iso) {
  const s = state.result?.states[iso];
  const c = byIso.get(iso);
  if (!s || s.kind === "none") return COVERAGE_LABEL.none;
  if (!state.feature && !state.lookupResults) return COVERAGE_LABEL[c.coverage];
  if (state.lookupResults) return s.kind === "has" ? state.lookupResults.find(h => h.iso === iso)?.value || "" : "";
  const f = featureByKey(state.feature);
  if (s.kind === "value") return valueLabel(state.feature, s.value);
  if (f.kind === "image") return s.kind === "has" ? `${s.count} 張照片` : "沒有照片";
  return s.kind === "has" ? state.value : "沒有";
}

const swatch = color => `<span class="swatch" style="background:${color}"></span>`;

function renderHeader() {
  const r = state.result;
  const f = featureByKey(state.feature);
  if (state.lookupResults) {
    $("title").innerHTML = `反查「${escapeHTML(state.query.trim())}」`;
    $("summary").textContent = `${state.lookupResults.length} 個國家符合。點國家看說明。`;
    $("legend").innerHTML = `<ul class="legend"><li>${swatch("var(--map-has)")}符合</li><li><button type="button" class="text-button" data-clear>清除反查</button></li></ul>`;
    return;
  }
  if (!f) {
    $("title").innerHTML = `街景覆蓋<span class="en">Coverage</span>`;
    $("summary").textContent = "選一個特徵，看它在世界上的分布；點國家看照片。";
    $("legend").innerHTML = `<ul class="legend">${r.legend.map(l => `<li>${swatch(`var(--map-${l.value})`)}${l.label}（${l.count}）</li>`).join("")}</ul>`;
    return;
  }
  $("title").innerHTML = `${escapeHTML(f.zh)}<span class="en">${escapeHTML(f.en)}</span>`;
  if (f.kind === "image") {
    $("summary").textContent = `${r.total} 個國家有照片。點國家或下面的照片，看這個國家的${f.zh}。`;
    $("legend").innerHTML = `<ul class="legend"><li>${swatch("var(--map-has)")}有照片</li><li>${swatch("var(--map-nodata)")}有街景、沒有照片</li><li>${swatch("var(--map-none)")}沒有街景</li></ul>`;
  } else if (f.kind === "value") {
    $("summary").textContent = `${r.total} 個有街景的國家。`;
    $("legend").innerHTML = `<ul class="legend">${r.legend.map((l, i) => `<li>${swatch(`var(--v${Math.min(i, 4)})`)}${escapeHTML(l.label)}（${l.count}）</li>`).join("")}<li>${swatch("var(--map-nodata)")}沒有資料</li></ul>`;
  } else {
    $("summary").textContent = `選一個${f.zh === "拍攝年份" ? "年份" : "值"}，地圖會標出有它的國家（${r.total} 國有「${r.chosen}」）。`;
    $("legend").innerHTML = `<ul class="legend">${r.legend.map(l => `<li><button type="button" class="chip" data-value="${escapeHTML(l.value)}" aria-pressed="${l.value === r.chosen}">${escapeHTML(l.label)}<span class="en">${l.count}</span></button></li>`).join("")}</ul>`;
  }
}

function countryButton(iso, extra = "") {
  return `<li><button type="button" data-country="${iso}">${escapeHTML(zhName(iso))}${extra}</button></li>`;
}

function byRegion(isos) {
  const groups = new Map();
  for (const iso of isos) {
    const region = byIso.get(iso)?.region || "其他";
    if (!groups.has(region)) groups.set(region, []);
    groups.get(region).push(iso);
  }
  const sortZh = (a, b) => zhName(a).localeCompare(zhName(b), "zh-Hant-TW");
  return REGION_ORDER.filter(r => groups.has(r)).map(r => [r, groups.get(r).sort(sortZh)]);
}

function renderBelow() {
  const r = state.result;
  const f = featureByKey(state.feature);
  const box = $("below");
  if (state.lookupResults) {
    box.innerHTML = `<h3>符合的國家</h3><ul class="names">${state.lookupResults.map(h => countryButton(h.iso, `<span class="en">　${escapeHTML(h.value)}</span>`)).join("")}</ul>`;
    return;
  }
  if (!f) { box.innerHTML = ""; return; }
  if (f.kind === "image") {
    const isos = Object.keys(state.images || {}).filter(iso => r.states[iso]?.kind === "has");
    box.innerHTML = `<h3>各國的${escapeHTML(f.zh)}</h3>${byRegion(isos).map(([region, list]) => `
      <div class="region"><p class="region-name">${region}</p><ul class="wall">${list.map(iso => {
        const urls = state.images[iso];
        return `<li><button type="button" class="wall-item" data-country="${iso}">
          <img src="${escapeHTML(urls[0])}" alt="${escapeHTML(`${zhName(iso)}的${f.zh}`)}" loading="lazy" onerror="this.style.visibility='hidden'">
          <span class="name">${escapeHTML(zhName(iso))}${urls.length > 1 ? `<span class="more">　+${urls.length - 1}</span>` : ""}</span></button></li>`;
      }).join("")}</ul></div>`).join("")}`;
    return;
  }
  const groups = f.kind === "value"
    ? r.legend.map((l, i) => [l, Object.entries(r.states).filter(([, s]) => s.kind === "value" && s.value === l.value).map(([iso]) => iso), `var(--v${Math.min(i, 4)})`])
    : [[r.legend.find(l => l.value === r.chosen), Object.entries(r.states).filter(([, s]) => s.kind === "has").map(([iso]) => iso), "var(--map-has)"]];
  box.innerHTML = groups.map(([l, isos, color]) => `<div class="value-group">
    <p class="value-head">${swatch(color)}${escapeHTML(l.label)}<span class="en">${isos.length} 國</span></p>
    <ul class="names">${isos.sort((a, b) => zhName(a).localeCompare(zhName(b), "zh-Hant-TW")).map(iso => countryButton(iso)).join("")}</ul></div>`).join("");
}

// ---------------------------------------------------------------------------
// 國家
// ---------------------------------------------------------------------------
function openCountry(iso) {
  const c = byIso.get(iso);
  if (!c) return;
  state.selected = iso;
  paintMap();
  const f = featureByKey(state.feature);
  $("dialog-title").innerHTML = `${escapeHTML(zhName(iso))} <span class="en">${escapeHTML(enName(iso))}</span>`;
  let body = "";
  if (state.lookupResults) {
    const hit = state.lookupResults.find(h => h.iso === iso);
    body += hit ? `<p>${escapeHTML(LOOKUP_LABEL[hit.field])}：${escapeHTML(hit.value)}</p>` : "";
  } else if (f && f.kind === "image") {
    const urls = state.images?.[iso] || [];
    body += urls.length
      ? `<p class="muted">${escapeHTML(f.zh)}・${urls.length} 張</p><div class="photos">${urls.map((u, i) => `<img src="${escapeHTML(u)}" alt="${escapeHTML(`${zhName(iso)}的${f.zh}（第 ${i + 1} 張）`)}" loading="lazy" onerror="this.remove()">`).join("")}</div>`
      : `<p class="muted">沒有${escapeHTML(f.zh)}的照片。</p>`;
  } else if (f) {
    const v = c[state.feature];
    body += `<p>${escapeHTML(f.zh)}：${v ? escapeHTML(Array.isArray(v) ? v.map(x => valueLabel(state.feature, x)).join("、") : valueLabel(state.feature, v)) : "沒有資料"}</p>`;
  } else {
    body += `<p>${COVERAGE_LABEL[c.coverage]}</p>`;
  }
  body += `<a class="plonkit" href="${plonkitUrl(c)}" target="_blank" rel="noopener">在 Plonk It 看${escapeHTML(zhName(iso))}的完整說明 ↗</a>`;
  $("dialog-body").innerHTML = body;
  const dialog = $("country-dialog");
  if (!dialog.open) dialog.showModal();
  $("dialog-body").scrollTop = 0;
}

// ---------------------------------------------------------------------------
// 切換特徵（網址會記住：#f=Signs_stop、#f=Years&v=2024、#q=.rs）
// ---------------------------------------------------------------------------
async function loadImages(key) {
  if (!imageCache.has(key)) {
    const res = await fetch(`static/data/features/${encodeURIComponent(key)}.json`);
    imageCache.set(key, res.ok ? await res.json() : {});
  }
  return imageCache.get(key);
}

async function apply({ feature = null, value = null, query = null } = {}) {
  state.feature = feature;
  state.value = value;
  state.lookupResults = null;
  state.images = null;
  if (query) {
    state.query = query;
    $("search").value = query;
    state.lookupResults = lookup(query, countries);
    const states = {};
    for (const c of countries) states[c.iso] = state.lookupResults.some(h => h.iso === c.iso) ? { kind: "has" } : { kind: c.coverage === "none" ? "none" : "nodata" };
    state.result = { states, legend: [], total: state.lookupResults.length };
  } else {
    const f = featureByKey(feature);
    if (f?.kind === "image") state.images = await loadImages(feature);
    state.result = classify(f ? feature : null, countries, state.images, value);
    if (f?.kind === "multi") state.value = state.result.chosen;
  }
  const hash = query ? `#q=${encodeURIComponent(query)}` : feature ? `#f=${encodeURIComponent(feature)}${state.value && featureByKey(feature).kind === "multi" ? `&v=${encodeURIComponent(state.value)}` : ""}` : "";
  history.replaceState(null, "", hash || location.pathname);
  renderHeader();
  paintMap();
  renderBelow();
  renderPicker();
}

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get("q")) return { query: p.get("q") };
  const f = p.get("f");
  return featureByKey(f) ? { feature: f, value: p.get("v") } : {};
}

// ---------------------------------------------------------------------------
document.addEventListener("click", e => {
  const t = e.target.closest("[data-feature],[data-country],[data-lookup],[data-value],[data-clear]");
  if (!t) return;
  if (t.dataset.feature) { state.query = ""; $("search").value = ""; apply({ feature: t.dataset.feature }); openPicker(false); }
  else if (t.dataset.lookup) { apply({ query: $("search").value }); openPicker(false); }
  else if (t.dataset.value) apply({ feature: state.feature, value: t.dataset.value });
  else if (t.dataset.clear !== undefined) { state.query = ""; $("search").value = ""; apply({}); }
  else if (t.dataset.country) { openPicker(false); openCountry(t.dataset.country); }
});
document.addEventListener("mouseover", e => { const t = e.target.closest(".wall-item,[data-country]"); if (t) highlight(t.dataset.country, true); });
document.addEventListener("mouseout", e => { const t = e.target.closest(".wall-item,[data-country]"); if (t) highlight(t.dataset.country, false); });
$("search").addEventListener("input", e => { state.query = e.target.value; renderPicker(); });
$("search").addEventListener("keydown", e => {
  if (e.key !== "Enter") return;
  const q = e.target.value.trim();
  if (lookup(q, countries).length) { apply({ query: q }); openPicker(false); }
  else { const f = searchFeatures(q)[0]; if (q && f) { apply({ feature: f.key }); openPicker(false); } }
});
$("open-picker").addEventListener("click", () => openPicker(true));
$("close-picker").addEventListener("click", () => openPicker(false));
$("scrim").addEventListener("click", () => openPicker(false));
$("dialog-close").addEventListener("click", () => $("country-dialog").close());
$("country-dialog").addEventListener("click", e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$("country-dialog").addEventListener("close", () => { state.selected = null; paintMap(); });

async function init() {
  try {
    countries = await (await fetch("static/data/countries.json")).json();
    byIso = new Map(countries.map(c => [c.iso, c]));
    renderPicker();
    await buildMap();
    await apply(readHash());
  } catch (error) {
    console.error(error);
    $("summary").textContent = "地圖沒有載入，請重新整理頁面。";
  }
}
init();
