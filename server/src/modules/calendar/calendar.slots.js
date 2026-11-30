// FE-10 class calendar – time rules per event category (Dung, 30/11/2026, proposed – waiting for Quoc).
// Pure functions (no database) so they can be unit tested: calendar.slots.test.js.
//
//   TEST           – a subject event placed on 1 or 2 consecutive lessons of that subject in the class timetable.
//   PARENT_MEETING – homeroom teacher only; not during a lesson of the class nor a lesson the homeroom teacher teaches,
//                    between DAY_FROM and DAY_TO.
//   CLASS_MEETING  – homeroom teacher only; either inside one HĐTN lesson of the class (the "Sinh hoạt lớp" period),
//                    or like a parent meeting (outside lessons).
//   DEADLINE, OTHER – no extra time rule.
import { EVENT_RULES } from './calendar.constants.js';

export const toMin = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
export const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// [start, end) intervals overlap.
export const overlaps = (a, b) => toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);

// Gaps of at least `min` minutes between `from` and `to` that no busy interval covers. `after` (HH:MM, optional)
// cuts the day for today: nothing can start before it.
export function freeWindows(busy, { from = EVENT_RULES.DAY_FROM, to = EVENT_RULES.DAY_TO, min = EVENT_RULES.MIN_FREE_MINUTES, after = null } = {}) {
  let cursor = toMin(from);
  if (after) cursor = Math.max(cursor, Math.ceil(toMin(after) / 5) * 5); // next 5 minutes after now
  const end = toMin(to);
  const sorted = busy.map((b) => [toMin(b.start), toMin(b.end)]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [s, e] of sorted) {
    if (s - cursor >= min && s <= end) out.push({ start: fromMin(cursor), end: fromMin(Math.min(s, end)) });
    cursor = Math.max(cursor, e);
    if (cursor >= end) break;
  }
  if (end - cursor >= min) out.push({ start: fromMin(cursor), end: fromMin(end) });
  return out.filter((w) => toMin(w.end) - toMin(w.start) >= min);
}

// TEST: the lessons of `subjectId` the event covers exactly (start of the first, end of the last), consecutive
// periods, at most TEST_MAX_PERIODS. Returns { ok: true, lessons } or { ok: false, reason }.
export function testLessons(classLessons, subjectId, start, end) {
  const own = classLessons.filter((l) => String(l.subjectId) === String(subjectId)).sort((a, b) => a.period - b.period);
  if (!own.length) return { ok: false, reason: 'NO_LESSON' };
  const first = own.findIndex((l) => l.start === start);
  if (first < 0 || !end) return { ok: false, reason: 'NOT_LESSON' };
  const picked = [own[first]];
  while (picked[picked.length - 1].end !== end) {
    const next = own[first + picked.length];
    if (!next || next.period !== picked[picked.length - 1].period + 1) return { ok: false, reason: 'NOT_LESSON' };
    picked.push(next);
    if (picked.length > EVENT_RULES.TEST_MAX_PERIODS) return { ok: false, reason: 'TOO_MANY', max: EVENT_RULES.TEST_MAX_PERIODS };
  }
  return { ok: true, lessons: picked };
}

// PARENT_MEETING / CLASS_MEETING. `classLessons` = lessons of the class that day; `teacherLessons` = lessons the
// homeroom teacher teaches that day in other classes. Returns null when allowed, else the first clash
// { reason: OUTSIDE_HOURS | CLASS_LESSON | TEACHER_LESSON, lesson? }.
export function meetingClash({ code, start, end, classLessons, teacherLessons, homeroomSubjectIds = new Set() }) {
  const ev = { start, end };
  // CLASS_MEETING inside one HĐTN lesson of the class: allowed (the homeroom teacher's own period).
  if (code === 'CLASS_MEETING') {
    const inLesson = classLessons.find((l) => homeroomSubjectIds.has(String(l.subjectId))
      && toMin(l.start) <= toMin(start) && toMin(end) <= toMin(l.end));
    if (inLesson) {
      const other = teacherLessons.find((l) => overlaps(l, ev));
      return other ? { reason: 'TEACHER_LESSON', lesson: other } : null;
    }
  }
  if (toMin(start) < toMin(EVENT_RULES.DAY_FROM) || toMin(end) > toMin(EVENT_RULES.DAY_TO)) {
    return { reason: 'OUTSIDE_HOURS', from: EVENT_RULES.DAY_FROM, to: EVENT_RULES.DAY_TO };
  }
  const lesson = classLessons.find((l) => overlaps(l, ev));
  if (lesson) return { reason: 'CLASS_LESSON', lesson };
  const taught = teacherLessons.find((l) => overlaps(l, ev));
  if (taught) return { reason: 'TEACHER_LESSON', lesson: taught };
  return null;
}

// "Các khoảng không chọn được": consecutive lessons of the class, and of the teacher in the same other class, merged
// into one line each (a session at a time).
export function busyRanges(classLessons, teacherLessons) {
  const merge = (lessons, kind) => {
    const out = [];
    for (const l of [...lessons].sort((a, b) => a.period - b.period)) {
      const last = out[out.length - 1];
      if (last && last.kind === kind && last.className === l.className && last.toPeriod + 1 === l.period
        && toMin(l.start) - toMin(last.end) < EVENT_RULES.MIN_FREE_MINUTES) { // not across the lunch break
        last.toPeriod = l.period;
        last.end = l.end;
      } else {
        out.push({ kind, className: l.className, fromPeriod: l.period, toPeriod: l.period, start: l.start, end: l.end });
      }
    }
    return out;
  };
  return [...merge(classLessons, 'CLASS'), ...merge(teacherLessons, 'TEACHER')].sort((a, b) => toMin(a.start) - toMin(b.start));
}
