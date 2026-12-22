// 給 test_schedule.py 用：讀一份情境 JSON，用 assets/js/schedule.js 計算，把結果印成 JSON。
// 用法：node tests/schedule_check.mjs <情境.json>
// 日期一律輸出成 UTC 的 ISO 字串，顯示用的字（12/9、週三、18:30）另外輸出，方便比對不同 TZ 的結果。
import { readFileSync } from "fs";
import { pathToFileURL } from "url";
import { resolve } from "path";

const scenario = JSON.parse(readFileSync(process.argv[2], "utf8"));
const S = await import(pathToFileURL(resolve("assets/js/schedule.js")).href);

const iso = date => (date ? date.toISOString() : null);
const now = scenario.now ? S.parseNow(scenario.now) : null;
// 課程可以直接給 items（一個學期），或給 semesters：[{ id, label, items, handouts, quizzes }]
const courses = (scenario.courses || []).map(course => ({
  name: course.name,
  sessions: course.semesters
    ? S.courseSessions(course.name, course.title || course.name, course.semesters, now)
    : S.normaliseSessions(course.name, course.items, course.course || {}, now),
}));
const all = courses.flatMap(course => course.sessions);
const id = session => (session ? `${session.course}#${all.filter(s => s.course === session.course).indexOf(session)}` : null);
const view = session => ({
  id: id(session),
  semester: session.semester ?? null, semesterLabel: session.semesterLabel ?? null, courseTitle: session.courseTitle ?? null,
  topic: session.topic, topicIndex: session.topicIndex, kind: session.kind,
  start: iso(session.start), end: iso(session.end),
  started: session.started, ended: session.ended, live: S.isLive(session),
  date: S.shortDate(session.start), weekday: S.weekday(session.start), clock: S.clockTime(session.start),
  relative: S.relativeWhen(session),
  quizMissing: session.quizMissing,
  files: session.files.map(file => ({
    noun: file.noun, label: file.label, path: file.path,
    opensAt: iso(file.opensAt), open: S.fileIsOpen(file, session.now), when: S.fileOpenLabel(file, session),
  })),
});
const window = sessions => {
  const w = S.timelineWindow(sessions);
  return {
    next: id(w.next), currentTopic: w.currentTopic,
    past: w.past.map(id), shown: w.shown.map(id), later: w.later.map(id),
    runs: S.groupRuns(w.shown).map(run => run.map(id)),
  };
};

const out = {
  now: iso(now),
  parse: Object.fromEntries((scenario.parse || []).map(value => [value, iso(S.parseScheduleDate(value))])),
  parseNow: Object.fromEntries((scenario.parseNow || []).map(value => [value, iso(S.parseNow(value))])),
  ends: (scenario.ends || []).map(([date, time]) => iso(S.sessionEndDate(S.parseScheduleDate(date), time))),
  sessions: all.map(view),
  focus: now ? id(S.focusSession(courses, now)) : null,
  recent: now ? S.recentSessions(courses, now, ...(scenario.recentDays || [])).map(id) : [],
  timelines: Object.fromEntries(courses.map(course => [course.name, window(course.sessions)])),
  currentSemester: Object.fromEntries(courses.map(course => [course.name, S.currentSemester(course.sessions)])),
  semesterGroups: Object.fromEntries(courses.map(course => [course.name, S.semesterGroups(course.sessions).map(group => ({
    id: group.id, label: group.label, count: group.sessions.length, sessions: group.sessions.map(id), summary: S.semesterSummary(group),
  }))])),
  semesterLabels: (scenario.semesterLabels || []).map(S.semesterLabel),
};
process.stdout.write(JSON.stringify(out));
