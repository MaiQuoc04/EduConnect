// Unit tests for the time rules per class event category (FE-10, 30/11/2026). Run: npm test (node --test, no database).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { busyRanges, freeWindows, meetingClash, testLessons } from './calendar.slots.js';

const L = (period, start, end, subjectId, extra = {}) => ({ period, start, end, subjectId: String(subjectId), className: '10A1', ...extra });
// 10A1 on a Thursday: periods 1–5 in the morning (Toán 1–2, Văn 3, HĐTN 5), period 6 Toán in the afternoon.
const day = [
  L(1, '07:00', '07:45', 1), L(2, '07:50', '08:35', 1), L(3, '08:50', '09:35', 2), L(4, '09:45', '10:30', 3),
  L(5, '10:35', '11:20', 9), L(6, '13:00', '13:45', 1),
];
const HDTN = new Set(['9']);

describe('testLessons', () => {
  it('accepts one lesson of the subject', () => {
    assert.equal(testLessons(day, 2, '08:50', '09:35').ok, true);
  });
  it('accepts two consecutive lessons', () => {
    const r = testLessons(day, 1, '07:00', '08:35');
    assert.equal(r.ok, true);
    assert.deepEqual(r.lessons.map((l) => l.period), [1, 2]);
  });
  it('refuses a lesson of another subject', () => {
    assert.deepEqual(testLessons(day, 1, '08:50', '09:35'), { ok: false, reason: 'NOT_LESSON' });
  });
  it('refuses lessons that are not consecutive (period 2 and 6)', () => {
    assert.equal(testLessons(day, 1, '07:50', '13:45').ok, false);
  });
  it('refuses a time inside a lesson that is not its start / end', () => {
    assert.equal(testLessons(day, 2, '09:00', '09:35').ok, false);
  });
  it('says when the subject has no lesson that day', () => {
    assert.deepEqual(testLessons(day, 7, '07:00', '07:45'), { ok: false, reason: 'NO_LESSON' });
  });
  it('refuses three periods', () => {
    const three = [L(1, '07:00', '07:45', 1), L(2, '07:50', '08:35', 1), L(3, '08:40', '09:25', 1)];
    assert.equal(testLessons(three, 1, '07:00', '09:25').reason, 'TOO_MANY');
  });
});

describe('freeWindows', () => {
  it('lists the gaps of at least 30 minutes between 07:00 and 21:00', () => {
    const teacher = [L(7, '13:50', '14:35', 4, { className: '11B2' })];
    assert.deepEqual(freeWindows([...day, ...teacher]), [
      { start: '11:20', end: '13:00' },
      { start: '14:35', end: '21:00' },
    ]);
  });
  it('skips gaps shorter than 30 minutes (breaks between periods)', () => {
    assert.ok(freeWindows(day).every((w) => w.start !== '08:35'));
  });
  it('a day without lessons is free all day', () => {
    assert.deepEqual(freeWindows([]), [{ start: '07:00', end: '21:00' }]);
  });
  it('today starts after now, rounded up to 5 minutes', () => {
    assert.deepEqual(freeWindows([], { after: '15:02' }), [{ start: '15:05', end: '21:00' }]);
  });
});

describe('meetingClash', () => {
  const base = { classLessons: day, teacherLessons: [L(7, '13:50', '14:35', 4, { className: '11B2' })], homeroomSubjectIds: HDTN };
  it('allows a parent meeting in a free window', () => {
    assert.equal(meetingClash({ ...base, code: 'PARENT_MEETING', start: '15:00', end: '17:00' }), null);
  });
  it('refuses a lesson of the class', () => {
    assert.equal(meetingClash({ ...base, code: 'PARENT_MEETING', start: '12:30', end: '13:30' }).reason, 'CLASS_LESSON');
  });
  it('refuses a lesson the homeroom teacher teaches in another class', () => {
    const r = meetingClash({ ...base, code: 'PARENT_MEETING', start: '14:00', end: '15:00' });
    assert.equal(r.reason, 'TEACHER_LESSON');
    assert.equal(r.lesson.className, '11B2');
  });
  it('refuses times outside 07:00–21:00', () => {
    assert.equal(meetingClash({ ...base, code: 'PARENT_MEETING', start: '20:00', end: '21:30' }).reason, 'OUTSIDE_HOURS');
  });
  it('allows a class meeting inside the HĐTN period of the class', () => {
    assert.equal(meetingClash({ ...base, code: 'CLASS_MEETING', start: '10:35', end: '11:20' }), null);
  });
  it('a parent meeting in the HĐTN period is still refused', () => {
    assert.equal(meetingClash({ ...base, code: 'PARENT_MEETING', start: '10:35', end: '11:20' }).reason, 'CLASS_LESSON');
  });
  it('a class meeting over another lesson is refused', () => {
    assert.equal(meetingClash({ ...base, code: 'CLASS_MEETING', start: '09:45', end: '10:30' }).reason, 'CLASS_LESSON');
  });
});

describe('busyRanges', () => {
  it('keeps the morning and the afternoon apart', () => {
    assert.deepEqual(busyRanges(day, []).map((x) => [x.fromPeriod, x.toPeriod]), [[1, 5], [6, 6]]);
  });
  it('merges consecutive lessons of the class and of the teacher', () => {
    const r = busyRanges(day.slice(0, 5), [L(6, '13:00', '13:45', 4, { className: '11B2' }), L(7, '13:50', '14:35', 4, { className: '11B2' })]);
    assert.deepEqual(r.map((x) => [x.kind, x.className, x.fromPeriod, x.toPeriod, x.start, x.end]), [
      ['CLASS', '10A1', 1, 5, '07:00', '11:20'],
      ['TEACHER', '11B2', 6, 7, '13:00', '14:35'],
    ]);
  });
});
