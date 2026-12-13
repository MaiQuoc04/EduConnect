// FE-04 class size settings (KhanhND, 27/11/2026): assessClassSize() – classSize.js and the cross checks of the
// school settings, checkBody() – schoolSettings.service.js. Moved from src/modules/classes/classSize.test.js (node:test,
// 11 tests) to Vitest on 11/12/2026, same cases. Pure functions: no database needed.
import { describe, expect, test } from 'vitest';
import { checkBody } from '@src/modules/school-settings/schoolSettings.service.js';
import { assessClassSize } from '@src/modules/classes/classSize.js';

// Warning 45, hard cap 55 by default.
const LIMITS = { warnStudents: 45, maxStudents: 55 };
const code = (fn) => {
  try {
    fn();
    return null;
  } catch (err) {
    return { code: err.code, status: err.status, details: err.details };
  }
};

describe('assessClassSize() – classSize.js', () => {
  test('accepts a class up to the recommended size', () => {
    expect(code(() => assessClassSize([{ className: '10A1', current: 44, adding: 1 }], LIMITS))).toBe(null);
  });

  test('asks for a confirmation above the recommended size', () => {
    const r = code(() => assessClassSize([{ className: '10A1', current: 45, adding: 1 }], LIMITS));
    expect(r.code).toBe('MSG_CLASS_OVER_WARNING');
    expect(r.status).toBe(409);
    expect(r.details.classes).toEqual([{ className: '10A1', current: 45, after: 46 }]);
  });

  test('accepts it once confirmed, up to the hard cap', () => {
    const run = () => assessClassSize([{ className: '10A1', current: 50, adding: 5 }], LIMITS, { confirmOverWarning: true });
    expect(code(run)).toBe(null);
  });

  test('refuses above the hard cap even when confirmed', () => {
    const r = code(() => assessClassSize([{ className: '10A1', current: 55, adding: 1 }], LIMITS, { confirmOverWarning: true }));
    expect(r.code).toBe('MSG_CLASS_FULL');
    expect(r.details.max).toBe(55);
    expect(r.details.current).toBe(55);
  });

  test('lists every class above the recommended size (promotion into several classes)', () => {
    const r = code(() =>
      assessClassSize(
        [
          { className: '11A1', current: 40, adding: 8 },
          { className: '11A2', current: 30, adding: 5 },
          { className: '11A3', current: 44, adding: 3 },
        ],
        LIMITS,
      ),
    );
    expect(r.details.classes.map((c) => c.className)).toEqual(['11A1', '11A3']);
  });

  test('ignores a class the request adds nobody to, even when it is already above a lowered limit', () => {
    expect(code(() => assessClassSize([{ className: '10A1', current: 58, adding: 0 }], LIMITS))).toBe(null);
  });
});

describe('checkBody() – schoolSettings.service.js (FE-04 cross checks)', () => {
  const teaching = { teacherMaxWeek: 25, classMaxDay: 7, classMaxWeek: 38, subjectMaxWeek: 10 };

  test('accepts the defaults', () => {
    expect(checkBody({ teaching, classes: { warnStudents: 45, maxStudents: 55 } }).classes).toEqual({
      warnStudents: 45,
      maxStudents: 55,
    });
  });

  test('refuses a recommended size above the hard cap', () => {
    const r = code(() => checkBody({ classes: { warnStudents: 50, maxStudents: 48 } }));
    expect([r.code, r.details.reason, r.details.field]).toEqual(['MSG_SCHOOL_SETTINGS_INVALID', 'ABOVE_MAX_STUDENTS', 'warnStudents']);
  });

  test('refuses periods of one subject above the week of a class', () => {
    const r = code(() => checkBody({ teaching: { ...teaching, classMaxWeek: 10, subjectMaxWeek: 12 } }));
    expect([r.details.reason, r.details.field, r.details.max]).toEqual(['ABOVE_CLASS_WEEK', 'subjectMaxWeek', 10]);
  });

  test('caps one subject at 12 periods (2 a day × 6 days) and class size at 10–60', () => {
    expect(code(() => checkBody({ teaching: { ...teaching, subjectMaxWeek: 13 } })).details.reason).toBe('RANGE');
    expect(code(() => checkBody({ classes: { warnStudents: 45, maxStudents: 61 } })).details.reason).toBe('RANGE');
    expect(code(() => checkBody({ classes: { warnStudents: 9, maxStudents: 55 } })).details.reason).toBe('RANGE');
  });

  test('needs subjectMaxWeek whenever the teaching group is sent', () => {
    const { subjectMaxWeek: _omit, ...old } = teaching;
    expect(code(() => checkBody({ teaching: old })).details.field).toBe('subjectMaxWeek');
  });
});
