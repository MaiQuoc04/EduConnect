// Unit tests for the FE-10 automatic scheduling solver (UC-123): the fixed-slot subject (HĐTN – Chào cờ, Sinh hoạt
// lớp) never goes to a teacher who is busy at a fixed slot because of a class outside the run (25/11/2026: 12D1 got
// the teacher who has Chào cờ in 10A1 at the same time, and its two fixed lessons could not be placed).
// Run: npm run test:unit (Vitest, no database).
import { describe, expect, test } from 'vitest';
import { assignTeachers, solveTimetable } from '@src/modules/timetable/timetable.auto.solver.js';

const HDTN = '9';
const MATH = '1';
const fixed = { subjectId: HDTN, slots: [{ weekday: 1, period: 1, label: 'Chào cờ' }, { weekday: 5, period: 5, label: 'Sinh hoạt lớp' }] };
const options = { teacherMaxWeek: 25, fixed, seed: 1, timeLimitMs: 300 };
const days = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, periods: [1, 2, 3, 4, 5] }));
const teacher = (teacherId, subjectIds, extra = {}) => ({ teacherId, subjectIds, homeroom: false, baseLoad: 0, busy: [], ...extra });
const cls = (classId, homeroomTeacherId) => ({
  classId,
  className: `12-${classId}`,
  homeroomTeacherId,
  subjects: [{ subjectId: HDTN, periods: 3 }, { subjectId: MATH, periods: 4 }],
});

describe('assignTeachers – fixed-slot subject', () => {
  test('skips the homeroom teacher who teaches another class at a fixed slot', () => {
    // T1 is the homeroom teacher of class 1 but has Chào cờ in a class outside the run (Monday period 1).
    const teachers = [
      teacher('T1', [HDTN], { homeroom: true, busy: ['1-1'] }),
      teacher('T2', [HDTN]),
      teacher('T3', [HDTN]),
      teacher('M', [MATH]),
    ];
    const { assignments, unassigned } = assignTeachers({ classes: [cls('1', 'T1'), cls('2', null)], teachers, options });
    expect(assignments[`1:${HDTN}`]).not.toBe('T1');
    expect(assignments[`2:${HDTN}`]).not.toBe('T1');
    expect(assignments[`1:${HDTN}`]).not.toBe(assignments[`2:${HDTN}`]);
    expect(unassigned).toEqual([]);
  });

  test('leaves the pair unassigned (FIXED_CLASH) when every qualified teacher is busy at a fixed slot', () => {
    const teachers = [teacher('T1', [HDTN], { busy: ['5-5'] }), teacher('M', [MATH])];
    const { assignments, unassigned } = assignTeachers({ classes: [cls('1', null)], teachers, options });
    expect(assignments[`1:${HDTN}`]).toBe(undefined);
    expect(unassigned).toEqual([{ classId: '1', subjectId: HDTN, reason: 'FIXED_CLASH' }]);
  });

  test('places every fixed lesson in its fixed cell once the teachers are chosen', () => {
    const teachers = [
      teacher('T1', [HDTN], { homeroom: true, busy: ['1-1', '5-5'] }),
      teacher('T2', [HDTN]),
      teacher('T3', [HDTN]),
      teacher('M1', [MATH]),
      teacher('M2', [MATH]),
    ];
    const classes = [cls('1', 'T1'), cls('2', null)];
    const { assignments } = assignTeachers({ classes, teachers, options });
    const { entries, unplaced } = solveTimetable({ days, classes, assignments, teachers, options });
    expect(unplaced).toEqual([]);
    for (const c of classes) {
      for (const f of fixed.slots) {
        const at = entries[c.classId].find((e) => e.weekday === f.weekday && e.period === f.period);
        expect(String(at?.subjectId), `${c.className} ${f.label}`).toBe(HDTN);
      }
    }
  });
});

// 29/11/2026: HĐTN belongs to the homeroom role – the homeroom teacher takes HĐTN of their class even without HĐTN in
// teacher_subjects (11A1 / Đỗ Thị Hồng Nhung case, year 2028-2029).
describe('assignTeachers – HĐTN goes to the homeroom teacher', () => {
  const opts = { ...options, homeroomSubjectIds: [HDTN] };
  test('gives HĐTN to the homeroom teacher who only teaches another subject', () => {
    const teachers = [teacher('H', [MATH], { homeroom: true }), teacher('T2', [HDTN]), teacher('M', [MATH])];
    const { assignments, unassigned } = assignTeachers({ classes: [cls('1', 'H')], teachers, options: opts });
    expect(assignments[`1:${HDTN}`]).toBe('H');
    expect(unassigned).toEqual([]);
  });
  test('gives HĐTN to another teacher when the homeroom teacher is busy at Chào cờ', () => {
    const teachers = [teacher('H', [MATH], { homeroom: true, busy: ['1-1'] }), teacher('T2', [HDTN]), teacher('M', [MATH])];
    const { assignments } = assignTeachers({ classes: [cls('1', 'H')], teachers, options: opts });
    expect(assignments[`1:${HDTN}`]).toBe('T2');
  });
  test('does not let a homeroom teacher take HĐTN of another class without HĐTN in their subjects', () => {
    const teachers = [teacher('H', [MATH], { homeroom: true }), teacher('T2', [HDTN]), teacher('T3', [HDTN]), teacher('M', [MATH])];
    const { assignments } = assignTeachers({ classes: [cls('1', 'H'), cls('2', null)], teachers, options: opts });
    expect(assignments[`1:${HDTN}`]).toBe('H');
    expect(assignments[`2:${HDTN}`]).not.toBe('H');
  });
  test('without the option (old behaviour) the homeroom teacher needs HĐTN in their subjects', () => {
    const teachers = [teacher('H', [MATH], { homeroom: true }), teacher('T2', [HDTN]), teacher('M', [MATH])];
    const { assignments } = assignTeachers({ classes: [cls('1', 'H')], teachers, options });
    expect(assignments[`1:${HDTN}`]).toBe('T2');
  });
});
