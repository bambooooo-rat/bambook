// 研討時間的計算：解析日期、整理成每次研討一筆、焦點研討、近期研討、時間軸露出範圍、檔案開放判斷。
// 不碰畫面、不讀網址；「現在」一律由參數傳入。site.js 負責畫面，tests/test_schedule.py 用 Node 測這份。
//
// 研討時間一律是台灣時間（+08:00）：schedule.json 的 "2026-12-09" 與 "18:30–20:30"、?now=2026-12-09T19:00、
// 畫面上的 12/9、週三、18:30 都以台灣時間計算，跟看網頁的電腦設在哪個時區無關。

const TW_OFFSET_MS = 8 * 3600000;
export const DAY_MS = 86400000;
// 首頁「其他近期研討」：結束在 3 天內（方便學生拿解答），或 7 天內要開始的。
// 網站上用的是 site.json 的 recent_days_before／recent_days_after，這兩個只是沒傳天數時的預設。
export const RECENT_DAYS_BEFORE = 3;
export const RECENT_DAYS_AFTER = 7;
// 時間軸平常露出幾場（目前＋下一次）
const TIMELINE_SHOWN = 2;

// 台灣時間的年月日時分（用 UTC 的欄位讀「加 8 小時後的時刻」）
export function twParts(date) {
  const shifted = new Date(date.getTime() + TW_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(), minute: shifted.getUTCMinutes(), weekday: shifted.getUTCDay(),
  };
}

// 台灣時間的某年某月某日某時某分 → Date；日期不存在（2/30、25:00）時回傳 null
function twDate(year, month, day, hour = 0, minute = 0) {
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute) - TW_OFFSET_MS);
  const p = twParts(date);
  return p.year === year && p.month === month && p.day === day && p.hour === hour && p.minute === minute ? date : null;
}

const WEEKDAYS = "日一二三四五六";
const pad = n => String(n).padStart(2, "0");
export const shortDate = date => { const p = twParts(date); return `${p.month}/${p.day}`; };
export const weekday = date => `週${WEEKDAYS[twParts(date).weekday]}`;
export const clockTime = date => { const p = twParts(date); return `${pad(p.hour)}:${pad(p.minute)}`; };
const dayNumber = date => { const p = twParts(date); return Date.UTC(p.year, p.month - 1, p.day) / DAY_MS; };
export const sameDay = (a, b) => dayNumber(a) === dayNumber(b);

// 一次研討的開始與結束：date 是 "YYYY-MM-DD"，time 是 "18:30–20:30"，台灣時間。
// 缺漏、格式不對、日期或時刻不存在、結束不比開始晚：回傳 null（validate-content.py 會先報錯）。
export function sessionTimes(date, time) {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date ?? "").trim());
  const clock = /^(\d{1,2}):(\d{2})\s*[-–—~]\s*(\d{1,2}):(\d{2})$/.exec(String(time ?? "").trim());
  if (!day || !clock) return null;
  const ymd = day.slice(1).map(Number);
  const [startHour, startMinute, endHour, endMinute] = clock.slice(1).map(Number);
  const start = twDate(...ymd, startHour, startMinute);
  const end = twDate(...ymd, endHour, endMinute);
  return start && end && end > start ? { start, end } : null;
}

// ?now= 的值：沒寫時區的當台灣時間（2026-12-09T19:00、2026-12-09 19:00、2026-12-09）；
// 寫了 Z 或 +08:00 這類時區就照寫的。看不懂回傳 null。
export function parseNow(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const local = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
  if (local) {
    const [, year, month, day, hour = 0, minute = 0, second = 0] = local.map(v => (v === undefined ? undefined : Number(v)));
    const date = twDate(year, month, day, hour, minute);
    return date ? new Date(date.getTime() + second * 1000) : null;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const date = new Date(text);
    return Number.isNaN(date.valueOf()) ? null : date;
  }
  return null;
}

// schedule.json 每一筆是一個主題 { topic, description, sessions: [...] }。
// 舊格式（沒有 sessions，date／time／… 直接寫在主題上）當成只有一次研討的主題。
export function topicSessions(item) {
  if (Array.isArray(item?.sessions)) return item.sessions;
  return item?.date ? [item] : [];
}

// 一次研討的附件（files）：[{ group, name, file, open }]，組名、名稱、檔名都照 schedule.json 寫的。
// file 從學期資料夾算起；open 是 "start"／"end" 時，研討開始／結束才開放（時間到之前網頁上沒有按鈕）。
// semester 是 site-manifest.json 裡這個學期的資料；不在它的 files 裡的檔案標成 missing（還沒放上）。
function sessionFiles(session, semester, times) {
  const folder = String(semester?.schedule ?? "").replace(/[^/]*$/, "");
  const available = new Set(semester?.files || []);
  return (Array.isArray(session.files) ? session.files : []).filter(item => item?.file).map(item => ({
    group: item.group || "", name: item.name || "", answer: String(item.name ?? "").includes("解答"),
    path: folder + item.file, missing: !available.has(item.file), opensAt: times[item.open],
  }));
}

// schedule.json 攤平成「一次研討一筆」，依開始時間排序。date 或 time 不對的研討直接略過。
export function normaliseSessions(courseName, items, semester, now) {
  return (Array.isArray(items) ? items : []).flatMap((item, topicIndex) => topicSessions(item).map(session => {
    const times = sessionTimes(session?.date, session?.time);
    if (!times) return null;
    const { start, end } = times;
    return {
      course: courseName, topicIndex, topic: item.topic, description: item.description || "",
      time: session.time, location: session.location || "", kind: String(session.label ?? "").trim() || "研討",
      start, end, started: start <= now, ended: end < now,
      files: sessionFiles(session, semester, times), now,
    };
  })).filter(Boolean).sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------------------
// 學期：materials/<課程>/<學期四碼>/schedule.json＋這學期的 PDF（1151＝115 學年第 1 學期）
// ---------------------------------------------------------------------------
export const semesterLabel = id => `${String(id).slice(0, 3)}-${String(id).slice(3)}`;

// 一門課所有學期的研討攤平成一串、依時間排序。附件只用同一學期的檔案（每學期都可以有 handout1）。
// semesters：[{ id, label, items（schedule.json 的內容）, schedule（路徑）, files }]
export function courseSessions(courseName, courseTitle, semesters, now) {
  return (Array.isArray(semesters) ? semesters : []).flatMap(semester =>
    normaliseSessions(courseName, semester.items, semester, now).map(session => ({
      ...session, courseTitle, semester: semester.id, semesterLabel: semester.label || semesterLabel(semester.id),
    })),
  ).sort((a, b) => a.start - b.start);
}

// 目前學期：含有最早一場還沒結束的研討的學期；全部結束時取代號最大、有研討的學期；沒有研討回傳 null
export function currentSemester(sessions) {
  const next = sessions.find(session => !session.ended);
  if (next) return next.semester;
  return sessions.reduce((latest, session) => (latest === null || session.semester > latest ? session.semester : latest), null);
}

// 依學期分組（代號由小到大），每組是 { id, label, sessions }
export function semesterGroups(sessions) {
  const groups = new Map();
  sessions.forEach(session => {
    if (!groups.has(session.semester)) groups.set(session.semester, { id: session.semester, label: session.semesterLabel, sessions: [] });
    groups.get(session.semester).sessions.push(session);
  });
  return [...groups.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// 其他學期那一列的文字：「114-2｜8 次研討 3/5 – 5/14」
export function semesterSummary(group) {
  const { sessions } = group;
  const range = sessions.length > 1 ? `${shortDate(sessions[0].start)} – ${shortDate(sessions.at(-1).start)}` : shortDate(sessions[0].start);
  return `${group.label}｜${sessions.length} 次研討 ${range}`;
}

// 進行中：開始那一分鐘到下課那一分鐘（含）
export const isLive = session => session.started && !session.ended;

// 焦點研討：正在進行的；沒有的話是下一場還沒開始的（不限幾天後）；都沒有回傳 null
export function focusSession(courses, now) {
  const all = courses.flatMap(course => course.sessions).sort((a, b) => a.start - b.start);
  return all.find(session => session.start <= now && session.end >= now)
    || all.find(session => session.start > now) || null;
}

// 首頁其他近期研討：結束在 before 天內，或開始在 after 天內（天數由 site.json 設定）
export function recentSessions(courses, now, before = RECENT_DAYS_BEFORE, after = RECENT_DAYS_AFTER) {
  const from = now.getTime() - before * DAY_MS;
  const to = now.getTime() + after * DAY_MS;
  return courses.flatMap(course => course.sessions)
    .filter(session => session.end.getTime() >= from && session.start.getTime() <= to)
    .sort((a, b) => a.start - b.start);
}

// 課程頁時間軸要露出哪幾場：next＝第一場還沒結束的（可能進行中）；露出 next 與下一場，
// 之前的收在「已結束」、之後的收在「之後」。整門課都結束時露出最後兩場。
export function timelineWindow(sessions) {
  const next = sessions.find(session => !session.ended) || null;
  const from = next ? sessions.indexOf(next) : Math.max(0, sessions.length - TIMELINE_SHOWN);
  const to = Math.min(sessions.length, from + TIMELINE_SHOWN);
  return {
    next, currentTopic: next ? next.topicIndex : null,
    past: sessions.slice(0, from), shown: sessions.slice(from, to), later: sessions.slice(to),
  };
}

// 把連續、同一個主題的研討併成一段（時間軸左側的主題名稱只寫一次）
export function groupRuns(items) {
  const runs = [];
  items.forEach(session => {
    const last = runs.at(-1);
    if (last && last[0].topicIndex === session.topicIndex) last.push(session);
    else runs.push([session]);
  });
  return runs;
}

// 檔案開放了沒：沒有 opensAt（沒寫 open）一直開放；有的話時間到（含那一分鐘）才開放
export const fileIsOpen = (file, now) => !file.opensAt || file.opensAt <= now;

// 還沒開放時顯示的時間：跟研討同一天只寫「20:30」，不同天加日期「12/10 20:30」
export function fileOpenLabel(file, session) {
  if (!file.opensAt) return "";
  return `${sameDay(file.opensAt, session.start) ? "" : shortDate(file.opensAt) + " "}${clockTime(file.opensAt)}`;
}

// 首頁焦點上方的小字：「進行中・到 20:30」「今天 18:30」「明天 18:30」「還有 6 天」（台灣的日曆天）
export function relativeWhen(session) {
  if (isLive(session)) return `進行中・到 ${clockTime(session.end)}`;
  const days = dayNumber(session.start) - dayNumber(session.now);
  if (days === 0) return `今天 ${clockTime(session.start)}`;
  if (days === 1) return `明天 ${clockTime(session.start)}`;
  return `還有 ${days} 天`;
}
