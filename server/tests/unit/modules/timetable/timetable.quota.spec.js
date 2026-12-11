// Unit tests for the periods-per-week rule of FE-10 (UC-71 / UC-72 / UC-73): a subject may not get more periods in
// the weekly pattern than track_subjects.periods_per_week (26/11/2026: Địa lí 10A1 was saved with 2 / 1 periods).
// Run: npm run test:unit (Vitest, no database). saveVersion calls overQuota before it changes anything.
import { describe, expect, test } from 'vitest';
import { classLimitErrors, overQuota } from '@src/modules/timetable/timetable.quota.js';
import { normOf } from '@src/modules/timetable/timetable.constants.js';

const subjects = [
  { subjectId: 7, code: 'DIA', name: 'Địa lí', periodsPerWeek: 1 },
  { subjectId: 1, code: 'TOAN', name: 'Toán', periodsPerWeek: 3 },
];
const entry = (weekday, slotId, subjectId) => ({ weekday, slotId: String(slotId), subjectId: String(subjectId), room: null });

describe('overQuota', () => {
  test('accepts exactly the periods per week', () => {
    expect(overQuota(subjects, [entry(1, 1, 7), entry(1, 2, 1), entry(2, 2, 1), entry(3, 2, 1)])).toEqual([]);
  });
  test('accepts fewer periods (shown as "Thiếu" on the screen)', () => {
    expect(overQuota(subjects, [entry(1, 2, 1)])).toEqual([]);
  });
  test('reports a subject with one period too many', () => {
    expect(overQuota(subjects, [entry(1, 4, 7), entry(2, 6, 7)])).toEqual([{ subject: 'Địa lí', periods: 2, periodsPerWeek: 1 }]);
  });
  test('reports every subject over its quota', () => {
    const e = [entry(1, 1, 7), entry(2, 1, 7), entry(1, 2, 1), entry(2, 2, 1), entry(3, 2, 1), entry(4, 2, 1)];
    expect(overQuota(subjects, e).map((i) => [i.subject, i.periods])).toEqual([['Địa lí', 2], ['Toán', 4]]);
  });
  test('compares ids given as numbers or strings', () => {
    expect(overQuota(subjects, [{ subjectId: 7 }, { subjectId: '7' }]).length).toBe(1);
  });
});

describe('classLimitErrors (school settings, 26/11/2026)', () => {
  const limits = { classMaxDay: 8, classMaxWeek: 40 };
  const day = (weekday, n) => Array.from({ length: n }, (_, i) => entry(weekday, i + 1, 1));
  test('accepts a week inside both limits', () => {
    expect(classLimitErrors([...day(1, 8), ...day(2, 8), ...day(3, 8), ...day(4, 8), ...day(5, 8)], limits)).toBe(null);
  });
  test('reports a day over the day limit', () => {
    expect(classLimitErrors([...day(2, 9), ...day(3, 5)], limits)).toEqual({ days: [{ weekday: 2, periods: 9 }], maxDay: 8, periods: 14, maxWeek: 40 });
  });
  test('reports a week over the week limit even when every day fits', () => {
    const e = [1, 2, 3, 4, 5, 6].flatMap((w) => day(w, 7)); // 42 periods
    const r = classLimitErrors(e, limits);
    expect(r.days).toEqual([]);
    expect(r.periods).toBe(42);
  });
});

describe('normOf – "nên dạy" (27/11/2026, warning only)', () => {
  test('is the school norm for a subject teacher', () => expect(normOf({ teacherNormWeek: 17 }, false)).toBe(17));
  test('is 4 less for a homeroom teacher (Thông tư 05/2025)', () => expect(normOf({ teacherNormWeek: 17 }, true)).toBe(13));
  test('never goes below 0', () => expect(normOf({ teacherNormWeek: 3 }, true)).toBe(0));
});
