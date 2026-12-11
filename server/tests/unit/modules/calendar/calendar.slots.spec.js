// Unit tests for the time rules per class event category (FE-10, 30/11/2026). Run: npm run test:unit (Vitest, no database).
import { describe, expect, test } from 'vitest';
import { busyRanges, freeWindows, meetingClash, testLessons } from '@src/modules/calendar/calendar.slots.js';

const L = (period, start, end, subjectId, extra = {}) => ({ period, start, end, subjectId: String(subjectId), className: '10A1', ...extra });
// 10A1 on a Thursday: periods 1–5 in the morning (Toán 1–2, Văn 3, HĐTN 5), period 6 Toán in the afternoon.
const day = [
  L(1, '07:00', '07:45', 1), L(2, '07:50', '08:35', 1), L(3, '08:50', '09:35', 2), L(4, '09:45', '10:30', 3),
  L(5, '10:35', '11:20', 9), L(6, '13:00', '13:45', 1),
];
const HDTN = new Set(['9']);

describe('testLessons', () => {
  test('accepts one lesson of the subject', () => {
    expect(testLessons(day, 2, '08:50', '09:35').ok).toBe(true);
  });
  test('accepts two consecutive lessons', () => {
    const r = testLessons(day, 1, '07:00', '08:35');
    expect(r.ok).toBe(true);
    expect(r.lessons.map((l) => l.period)).toEqual([1, 2]);
  });
  test('refuses a lesson of another subject', () => {
    expect(testLessons(day, 1, '08:50', '09:35')).toEqual({ ok: false, reason: 'NOT_LESSON' });
  });
  test('refuses lessons that are not consecutive (period 2 and 6)', () => {
    expect(testLessons(day, 1, '07:50', '13:45').ok).toBe(false);
  });
  test('refuses a time inside a lesson that is not its start / end', () => {
    expect(testLessons(day, 2, '09:00', '09:35').ok).toBe(false);
  });
  test('says when the subject has no lesson that day', () => {
    expect(testLessons(day, 7, '07:00', '07:45')).toEqual({ ok: false, reason: 'NO_LESSON' });
  });
  test('refuses three periods', () => {
    const three = [L(1, '07:00', '07:45', 1), L(2, '07:50', '08:35', 1), L(3, '08:40', '09:25', 1)];
    expect(testLessons(three, 1, '07:00', '09:25').reason).toBe('TOO_MANY');
  });
});

describe('freeWindows', () => {
  test('lists the gaps of at least 30 minutes between 07:00 and 21:00', () => {
    const teacher = [L(7, '13:50', '14:35', 4, { className: '11B2' })];
    expect(freeWindows([...day, ...teacher])).toEqual([
      { start: '11:20', end: '13:00' },
      { start: '14:35', end: '21:00' },
    ]);
  });
  test('skips gaps shorter than 30 minutes (breaks between periods)', () => {
    expect(freeWindows(day).every((w) => w.start !== '08:35')).toBe(true);
  });
  test('a day without lessons is free all day', () => {
    expect(freeWindows([])).toEqual([{ start: '07:00', end: '21:00' }]);
  });
  test('today starts after now, rounded up to 5 minutes', () => {
    expect(freeWindows([], { after: '15:02' })).toEqual([{ start: '15:05', end: '21:00' }]);
  });
});

describe('meetingClash', () => {
  const base = { classLessons: day, teacherLessons: [L(7, '13:50', '14:35', 4, { className: '11B2' })], homeroomSubjectIds: HDTN };
  test('allows a parent meeting in a free window', () => {
    expect(meetingClash({ ...base, code: 'PARENT_MEETING', start: '15:00', end: '17:00' })).toBe(null);
  });
  test('refuses a lesson of the class', () => {
    expect(meetingClash({ ...base, code: 'PARENT_MEETING', start: '12:30', end: '13:30' }).reason).toBe('CLASS_LESSON');
  });
  test('refuses a lesson the homeroom teacher teaches in another class', () => {
    const r = meetingClash({ ...base, code: 'PARENT_MEETING', start: '14:00', end: '15:00' });
    expect(r.reason).toBe('TEACHER_LESSON');
    expect(r.lesson.className).toBe('11B2');
  });
  test('refuses times outside 07:00–21:00', () => {
    expect(meetingClash({ ...base, code: 'PARENT_MEETING', start: '20:00', end: '21:30' }).reason).toBe('OUTSIDE_HOURS');
  });
  test('allows a class meeting inside the HĐTN period of the class', () => {
    expect(meetingClash({ ...base, code: 'CLASS_MEETING', start: '10:35', end: '11:20' })).toBe(null);
  });
  test('a parent meeting in the HĐTN period is still refused', () => {
    expect(meetingClash({ ...base, code: 'PARENT_MEETING', start: '10:35', end: '11:20' }).reason).toBe('CLASS_LESSON');
  });
  test('a class meeting over another lesson is refused', () => {
    expect(meetingClash({ ...base, code: 'CLASS_MEETING', start: '09:45', end: '10:30' }).reason).toBe('CLASS_LESSON');
  });
});

describe('busyRanges', () => {
  test('keeps the morning and the afternoon apart', () => {
    expect(busyRanges(day, []).map((x) => [x.fromPeriod, x.toPeriod])).toEqual([[1, 5], [6, 6]]);
  });
  test('merges consecutive lessons of the class and of the teacher', () => {
    const r = busyRanges(day.slice(0, 5), [L(6, '13:00', '13:45', 4, { className: '11B2' }), L(7, '13:50', '14:35', 4, { className: '11B2' })]);
    expect(r.map((x) => [x.kind, x.className, x.fromPeriod, x.toPeriod, x.start, x.end])).toEqual([
      ['CLASS', '10A1', 1, 5, '07:00', '11:20'],
      ['TEACHER', '11B2', 6, 7, '13:00', '14:35'],
    ]);
  });
});
