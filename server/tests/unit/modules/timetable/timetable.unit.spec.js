// Report 5.1, sheet "timetable" (FE-10, DungTD), in the order of the sheet:
//   solveTimetable() – timetable.auto.solver.js (UTC001..UTC007, pure)
//   readEntries() – timetable.validation.js (UTC008..UTC015, pure)
//   applyAuto() – timetable.auto.js (UTC016..UTC021, local test database)
//   assignTeachers() – timetable.auto.solver.js (UTC022..UTC025, pure)
//   overQuota() / classLimitErrors() – timetable.quota.js (UTC026..UTC033, pure)
//   normOf() – timetable.constants.js (UTC034..UTC036, pure)
//   saveVersion() – timetable.service.js (UTC037..UTC039, local test database)
//   checkBody() – schoolSettings.service.js (UTC040..UTC044, pure)
// The database suites are skipped without the local test database (node scripts/dev-local-db.js); each of their tests
// is rolled back.
//
// Seed-full data used (dev-local-db.js --full, 2026-2027): 10A1 (homeroom vuhtgv000015) and 11D1 (homeroom
// giangtqgv000004), every subject assigned and a timetable in force (the seed-full timetable); School Manager sm.binhnv.
// HĐTN (code HDTN) is the fixed-slot subject (Chào cờ Monday period 1, Sinh hoạt lớp Friday period 5). The semester used
// is the first one of 2026-2027 that has not ended.
import { beforeEach, describe, expect, test } from 'vitest';
import { actorOf, rollbackEachTest, skipReason, value } from '../../../helpers/localDb.js';

// Load the modules in the app's order (routes.js): the timetable module is part of an import cycle.
await import('@src/routes.js');
const { assignTeachers, solveTimetable } = await import('@src/modules/timetable/timetable.auto.solver.js');
const { readEntries } = await import('@src/modules/timetable/timetable.validation.js');
const { applyAuto, runAuto } = await import('@src/modules/timetable/timetable.auto.js');
const { autoConfig } = await import('@src/modules/timetable/timetable.auto.validation.js');
const { classLimitErrors, overQuota } = await import('@src/modules/timetable/timetable.quota.js');
const { normOf } = await import('@src/modules/timetable/timetable.constants.js');
const { internals } = await import('@src/modules/timetable/timetable.service.js');
const { checkBody } = await import('@src/modules/school-settings/schoolSettings.service.js');
const { pool } = await import('@src/config/db.js');

// ── shared pure fixtures ──────────────────────────────────────────────────
const HDTN = '9';
const MATH = '1';
const FIXED = { subjectId: HDTN, slots: [{ weekday: 1, period: 1, label: 'Chào cờ' }, { weekday: 5, period: 5, label: 'Sinh hoạt lớp' }] };
const week = (weekdays = [1, 2, 3, 4, 5], periods = 5) =>
  weekdays.map((weekday) => ({ weekday, periods: Array.from({ length: periods }, (_, i) => i + 1) }));
const teacher = (teacherId, subjectIds, extra = {}) => ({ teacherId, subjectIds, homeroom: false, baseLoad: 0, busy: [], ...extra });
const cls = (classId, subjects, homeroomTeacherId = null) => ({ classId, className: `C${classId}`, homeroomTeacherId, subjects });

const isAppError = (status, code, details) => expect.objectContaining({ status, code, ...(details ? { details: expect.objectContaining(details) } : {}) });

describe('Report 5.1 – sheet timetable (FE-10)', () => {
  if (!skipReason) rollbackEachTest();

  describe('solveTimetable() – timetable.auto.solver.js', () => {
    const options = { teacherMaxWeek: 25, fixed: FIXED, seed: 1, timeLimitMs: 300 };
    const twoClasses = [
      cls('1', [{ subjectId: HDTN, periods: 3 }, { subjectId: MATH, periods: 4 }]),
      cls('2', [{ subjectId: HDTN, periods: 3 }, { subjectId: MATH, periods: 4 }]),
    ];
    const teachers = [teacher('T2', [HDTN]), teacher('T3', [HDTN]), teacher('M1', [MATH]), teacher('M2', [MATH])];
    const solve = (over = {}) =>
      solveTimetable({ days: week(), classes: twoClasses, assignments: assignTeachers({ classes: twoClasses, teachers, options }).assignments, teachers, options, ...over });
    const at = (entries, weekday, period) => entries.find((e) => e.weekday === weekday && e.period === period);

    test('UTC001 2 classes × (HĐTN 3, Toán 4), Mon–Fri 5 periods, fixed HĐTN -> every lesson placed, HĐTN on the fixed cells', () => {
      const { entries, unplaced } = solve();
      expect(unplaced).toEqual([]);
      for (const c of ['1', '2']) {
        expect(entries[c]).toHaveLength(7);
        expect(String(at(entries[c], 1, 1)?.subjectId)).toBe(HDTN);
        expect(String(at(entries[c], 5, 5)?.subjectId)).toBe(HDTN);
      }
    });

    test('UTC002 same input run twice with seed 1 -> identical entries and score', () => {
      const a = solve();
      const b = solve();
      expect(b.entries).toEqual(a.entries);
      expect(b.score).toBe(a.score);
    });

    test('UTC003 the only Toán teacher busy on 24 of 25 cells -> 1 Toán placed, 3 unplaced TEACHER_BUSY', () => {
      const cells = week().flatMap((d) => d.periods.map((p) => `${d.weekday}-${p}`));
      const busyM = teacher('M1', [MATH], { busy: cells.filter((k) => k !== '3-3') });
      const one = [cls('1', [{ subjectId: MATH, periods: 4 }])];
      const { entries, unplaced } = solveTimetable({ days: week(), classes: one, assignments: { [`1:${MATH}`]: 'M1' }, teachers: [busyM], options });
      expect(entries['1']).toHaveLength(1);
      expect(unplaced).toEqual([{ classId: '1', subjectId: MATH, count: 3, reason: 'TEACHER_BUSY' }]);
    });

    test('UTC004 26 periods for a grid of 25 cells -> CLASS_FULL lessons unplaced, no cell holds two lessons', () => {
      const big = [cls('1', [{ subjectId: HDTN, periods: 3 }, { subjectId: MATH, periods: 23 }])];
      const many = [teacher('T2', [HDTN]), teacher('M1', [MATH])];
      const { entries, unplaced } = solveTimetable({
        days: week(),
        classes: big,
        assignments: { [`1:${HDTN}`]: 'T2', [`1:${MATH}`]: 'M1' },
        teachers: many,
        options: { ...options, maxPerSubjectDay: 5 },
      });
      expect(unplaced.some((u) => u.reason === 'CLASS_FULL')).toBe(true);
      const cellsUsed = entries['1'].map((e) => `${e.weekday}-${e.period}`);
      expect(new Set(cellsUsed).size).toBe(cellsUsed.length);
    });

    test('UTC005 pair without teacher -> the 4 Toán lessons unplaced with NO_TEACHER', () => {
      const one = [cls('1', [{ subjectId: HDTN, periods: 3 }, { subjectId: MATH, periods: 4 }])];
      const { unplaced } = solveTimetable({ days: week(), classes: one, assignments: { [`1:${HDTN}`]: 'T2' }, teachers, options });
      expect(unplaced).toEqual([{ classId: '1', subjectId: MATH, count: 4, reason: 'NO_TEACHER' }]);
    });

    test('UTC006 HĐTN teacher busy at the fixed cell Monday period 1 -> that pinned lesson unplaced with FIXED_SLOT', () => {
      const one = [cls('1', [{ subjectId: HDTN, periods: 3 }])];
      const busyT = teacher('T2', [HDTN], { busy: ['1-1'] });
      const { unplaced } = solveTimetable({ days: week(), classes: one, assignments: { [`1:${HDTN}`]: 'T2' }, teachers: [busyT], options });
      expect(unplaced).toEqual([{ classId: '1', subjectId: HDTN, count: 1, reason: 'FIXED_SLOT' }]);
    });

    test('UTC007 Toán 4 periods with only Monday and Tuesday -> at most 2 Toán a day, every lesson placed', () => {
      const one = [cls('1', [{ subjectId: MATH, periods: 4 }])];
      const { entries, unplaced } = solveTimetable({
        days: week([1, 2]),
        classes: one,
        assignments: { [`1:${MATH}`]: 'M1' },
        teachers,
        options: { ...options, fixed: null },
      });
      expect(unplaced).toEqual([]);
      expect(entries['1'].filter((e) => e.weekday === 1)).toHaveLength(2);
      expect(entries['1'].filter((e) => e.weekday === 2)).toHaveLength(2);
    });
  });

  describe('readEntries() – timetable.validation.js', () => {
    const fails = (list, code, details) => expect(() => readEntries(list)).toThrow(isAppError(400, code, details));
    const e = (weekday, slotId, extra = {}) => ({ weekday, slotId, subjectId: '3', ...extra });

    test('UTC008 two entries with room " P.101 " and no room -> trimmed room, room null', () => {
      expect(readEntries([{ weekday: 1, slotId: '1', subjectId: '3', room: ' P.101 ' }, { weekday: 6, slotId: '5', subjectId: '4' }])).toEqual([
        { weekday: 1, slotId: '1', subjectId: '3', room: 'P.101' },
        { weekday: 6, slotId: '5', subjectId: '4', room: null },
      ]);
    });

    test('UTC009 empty week -> []', () => {
      expect(readEntries([])).toEqual([]);
    });

    test('UTC010 list = "x" -> 400 MSG_TIMETABLE_ENTRY_INVALID { field: entries } "entries must be a list."', () => {
      expect(() => readEntries('x')).toThrow(expect.objectContaining({ code: 'MSG_TIMETABLE_ENTRY_INVALID', message: 'entries must be a list.' }));
    });

    test('UTC011 weekday 0, then 7 -> 400 MSG_TIMETABLE_ENTRY_INVALID { field: weekday } for both', () => {
      fails([e(0, '1')], 'MSG_TIMETABLE_ENTRY_INVALID', { field: 'weekday' });
      fails([e(7, '1')], 'MSG_TIMETABLE_ENTRY_INVALID', { field: 'weekday' });
    });

    test('UTC012 slotId "abc" -> 400 MSG_TIMETABLE_ENTRY_INVALID { field: slotId } "Invalid period."', () => {
      expect(() => readEntries([e(1, 'abc')])).toThrow(expect.objectContaining({ code: 'MSG_TIMETABLE_ENTRY_INVALID', message: 'Invalid period.' }));
    });

    test('UTC013 two entries at weekday 2, slotId "3" -> 400 MSG_TIMETABLE_DUPLICATE_PERIOD { weekday 2, slotId "3" }', () => {
      fails([e(2, '3'), e(2, '3', { subjectId: '4' })], 'MSG_TIMETABLE_DUPLICATE_PERIOD', { weekday: 2, slotId: '3' });
    });

    test('UTC014 room of 50 characters kept, 51 -> 400 MSG_TIMETABLE_ENTRY_INVALID { field: room, max: 50 }', () => {
      expect(readEntries([e(1, '1', { room: 'r'.repeat(50) })])[0].room).toHaveLength(50);
      fails([e(1, '1', { room: 'r'.repeat(51) })], 'MSG_TIMETABLE_ENTRY_INVALID', { field: 'room', max: 50 });
    });

    test('UTC015 141 entries -> 400 MSG_TIMETABLE_ENTRY_INVALID { field: entries, max: 140 } "Too many entries."', () => {
      const list = Array.from({ length: 141 }, (_, i) => e(1 + (i % 6), String(1 + i)));
      expect(() => readEntries(list)).toThrow(isAppError(400, 'MSG_TIMETABLE_ENTRY_INVALID', { field: 'entries', max: 140 }));
    });
  });

  describe.skipIf(skipReason)('applyAuto() – timetable.auto.js (local test database)', () => {
    let config;
    let binhnv;
    let A1;
    let D1;
    beforeEach(async () => {
      const year = String(await value(`SELECT school_year_id FROM school_years WHERE year_name = '2026-2027'`));
      const semester = String(
        await value(
          `SELECT semester_id FROM semesters WHERE school_year_id = $1 AND end_date >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
           ORDER BY semester_no LIMIT 1`,
          [year],
        ),
      );
      const classOf = (name) =>
        value(`SELECT class_id::text FROM classes WHERE class_name = $1 AND school_year_id = $2 AND deleted_at IS NULL`, [name, year]);
      [A1, D1] = [await classOf('10A1'), await classOf('11D1')];
      const hdtn = String(await value(`SELECT subject_id FROM subjects WHERE subject_code = 'HDTN'`));
      config = autoConfig({
        schoolYearId: year,
        semesterId: semester,
        classIds: [A1, D1],
        mode: 'ALL',
        grid: [1, 2, 3, 4, 5].map((w) => ({ weekday: w, morning: 5, afternoon: w === 2 || w === 4 ? 2 : 0 })),
        fixed: { subjectId: hdtn, slots: [{ weekday: 1, period: 1, label: 'Chào cờ' }, { weekday: 5, period: 5, label: 'Sinh hoạt lớp' }] },
        timeLimitSec: 2,
      });
      binhnv = await actorOf('sm.binhnv', 'SCHOOL_MANAGER');
    });

    // A valid draft from runAuto: { stamp, draft } as the screen sends it to /apply.
    async function makeDraft() {
      const r = await runAuto(config);
      expect(r.ok).toBe(true);
      return {
        stamp: r.stamp,
        draft: {
          assignments: r.assignments.map(({ classId, subjectId, teacherId }) => ({ classId, subjectId, teacherId })),
          timetables: Object.fromEntries(
            Object.entries(r.timetables).map(([c, list]) => [c, list.map((x) => ({ weekday: x.weekday, period: x.period, subjectId: String(x.subjectId) }))]),
          ),
        },
      };
    }
    const lessons = (classId) => value('SELECT COUNT(*)::int FROM timetable_slots WHERE class_id = $1', [classId]);
    test('UTC016 valid draft for 10A1 and 11D1 (both have a timetable), confirmOverwrite -> applied, one version per class, lessons generated', async () => {
      // seed-full: 10A1 and 11D1 already have a timetable version for the semester.
      const oldVersion = await value('SELECT MAX(timetable_id) FROM timetables WHERE class_id = $1 AND deleted_at IS NULL', [A1]);
      const { stamp, draft } = await makeDraft();
      const out = await applyAuto({ config, stamp, confirmOverwrite: true, draft }, binhnv);
      expect(out).toMatchObject({ classes: 2, generated: expect.any(Number) });
      expect(out.generated).toBeGreaterThan(0);
      // One new timetable version per class, starting on the first day of the run.
      const startingNow = (classId) =>
        value(`SELECT COUNT(*)::int FROM timetables WHERE class_id = $1 AND deleted_at IS NULL AND start_date = $2::date`, [classId, out.range.start]);
      expect([await startingNow(A1), await startingNow(D1)]).toEqual([1, 1]);
      expect(await value('SELECT MAX(timetable_id) FROM timetables WHERE class_id = $1 AND deleted_at IS NULL', [A1])).not.toBe(oldVersion);
      expect(await lessons(A1)).toBeGreaterThan(0);
      expect(await lessons(D1)).toBeGreaterThan(0);
      // Teaching assignments of the draft run from the first day to the end of the year.
      expect(
        await value(
          `SELECT COUNT(*)::int FROM teaching_assignments ta JOIN school_years sy ON sy.year_name = '2026-2027'
           WHERE ta.class_id = ANY($1::bigint[]) AND ta.deleted_at IS NULL AND ta.end_date = sy.end_date`,
          [[A1, D1]],
        ),
      ).toBe(draft.assignments.length);
    }, 30000);

    test('UTC017 same, confirmOverwrite = false -> 409 MSG_AUTO_CONFIRM { classes: [10A1, 11D1] }', async () => {
      const { stamp, draft } = await makeDraft();
      await expect(applyAuto({ config, stamp, confirmOverwrite: false, draft }, binhnv)).rejects.toMatchObject({
        status: 409,
        code: 'MSG_AUTO_CONFIRM',
        details: { classes: ['10A1', '11D1'] },
      });
    }, 30000);

    test('UTC018 an assignment changed after the draft was made (old stamp) -> 409 MSG_AUTO_STALE, nothing saved', async () => {
      const { stamp, draft } = await makeDraft();
      const before = await value('SELECT MAX(timetable_id) FROM timetables WHERE class_id = $1 AND deleted_at IS NULL', [A1]);
      await pool.query(
        `UPDATE teaching_assignments SET end_date = end_date - 1 WHERE assignment_id =
           (SELECT MIN(assignment_id) FROM teaching_assignments WHERE class_id = $1 AND deleted_at IS NULL)`,
        [A1],
      );
      await expect(applyAuto({ config, stamp, confirmOverwrite: true, draft }, binhnv)).rejects.toMatchObject({ status: 409, code: 'MSG_AUTO_STALE' });
      expect(await value('SELECT MAX(timetable_id) FROM timetables WHERE class_id = $1 AND deleted_at IS NULL', [A1])).toBe(before);
    }, 30000);

    test('UTC019 draft edited by hand with two lessons of a class in one cell -> 400 MSG_AUTO_DRAFT_INVALID { problem: CLASS_CLASH }', async () => {
      const { stamp, draft } = await makeDraft();
      // A later lesson of 10A1 is put on the cell of an earlier one (the check meets the clash before anything else).
      const list = draft.timetables[A1];
      const free = (x) => !(x.weekday === 1 && x.period === 1) && !(x.weekday === 5 && x.period === 5);
      const first = list.find(free);
      const later = list.slice(list.indexOf(first) + 1).find((x) => free(x) && x.subjectId !== first.subjectId);
      Object.assign(later, { weekday: first.weekday, period: first.period });
      await expect(applyAuto({ config, stamp, confirmOverwrite: true, draft }, binhnv)).rejects.toMatchObject({
        status: 400,
        code: 'MSG_AUTO_DRAFT_INVALID',
        details: { problem: 'CLASS_CLASH' },
      });
    }, 30000);

    test('UTC020 draft missing one Toán period -> 409 MSG_AUTO_INCOMPLETE { items }', async () => {
      const { stamp, draft } = await makeDraft();
      const toan = String(await value(`SELECT subject_id FROM subjects WHERE subject_code = 'TOAN'`));
      const list = draft.timetables[A1];
      list.splice(list.findIndex((x) => x.subjectId === toan), 1);
      await expect(applyAuto({ config, stamp, confirmOverwrite: true, draft }, binhnv)).rejects.toMatchObject({
        status: 409,
        code: 'MSG_AUTO_INCOMPLETE',
        details: { items: [expect.stringContaining('10A1')] },
      });
    }, 30000);

    test('UTC021 10A1 has a lesson with attendance in the range -> that lesson kept, the others replaced', async () => {
      // A lesson of 10A1 later in the range gets an attendance row (seed-full attendance stops before today).
      const kept = await value(`SELECT MAX(timetable_slot_id) FROM timetable_slots WHERE class_id = $1 AND date > (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`, [A1]);
      const enrollment = await value(`SELECT MIN(enrollment_id) FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`, [A1]);
      await pool.query(`INSERT INTO attendances (enrollment_id, timetable_slot_id, status, taken_by) VALUES ($1, $2, 'PRESENT', (SELECT user_id FROM users WHERE username = 'vuhtgv000015'))`, [enrollment, kept]);
      const before = await value(`SELECT array_agg(timetable_slot_id ORDER BY 1) FROM timetable_slots WHERE class_id = $1 AND timetable_slot_id <> $2 AND date >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND NOT EXISTS (SELECT 1 FROM attendances a WHERE a.timetable_slot_id = timetable_slots.timetable_slot_id)`, [A1, kept]);
      const { stamp, draft } = await makeDraft();
      await applyAuto({ config, stamp, confirmOverwrite: true, draft }, binhnv);
      expect(await value('SELECT COUNT(*)::int FROM timetable_slots WHERE timetable_slot_id = $1', [kept])).toBe(1);
      expect(await value('SELECT COUNT(*)::int FROM timetable_slots WHERE timetable_slot_id = ANY($1::bigint[])', [before])).toBe(0);
    }, 30000);
  });

  describe('assignTeachers() – timetable.auto.solver.js', () => {
    const options = { teacherMaxWeek: 25, seed: 1 };
    const math = (id) => cls(id, [{ subjectId: MATH, periods: 4 }]);

    test('UTC022 3 classes × Toán 4, teachers A and B (load 0) -> every pair assigned, loads 8 / 4, none above 25', () => {
      const { assignments, unassigned, loads } = assignTeachers({ classes: [math('1'), math('2'), math('3')], teachers: [teacher('A', [MATH]), teacher('B', [MATH])], options });
      expect(Object.keys(assignments)).toHaveLength(3);
      expect(unassigned).toEqual([]);
      expect([loads.A, loads.B].sort((x, y) => x - y)).toEqual([4, 8]);
    });

    test('UTC023 one class × Toán 4; A has 22, B has 10 -> Toán goes to B (A would reach 26)', () => {
      const { assignments, loads } = assignTeachers({
        classes: [math('1')],
        teachers: [teacher('A', [MATH], { baseLoad: 22 }), teacher('B', [MATH], { baseLoad: 10 })],
        options,
      });
      expect(assignments[`1:${MATH}`]).toBe('B');
      expect(loads.A).toBe(22);
    });

    test('UTC024 one class × Toán 4; only A, with 21 -> Toán goes to A, A = 25 (equal to the limit is allowed)', () => {
      const { assignments, loads } = assignTeachers({ classes: [math('1')], teachers: [teacher('A', [MATH], { baseLoad: 21 })], options });
      expect(assignments[`1:${MATH}`]).toBe('A');
      expect(loads.A).toBe(25);
    });

    test('UTC025 one class × Toán 4; A has 22, B has 23 -> unassigned OVER_CAP', () => {
      const { unassigned } = assignTeachers({
        classes: [math('1')],
        teachers: [teacher('A', [MATH], { baseLoad: 22 }), teacher('B', [MATH], { baseLoad: 23 })],
        options,
      });
      expect(unassigned).toEqual([{ classId: '1', subjectId: MATH, reason: 'OVER_CAP' }]);
    });
  });

  describe('overQuota() – timetable.quota.js', () => {
    const subjects = [
      { subjectId: 7, code: 'DIA', name: 'Địa lí', periodsPerWeek: 1 },
      { subjectId: 1, code: 'TOAN', name: 'Toán', periodsPerWeek: 3 },
    ];
    const entries = (counts) => Object.entries(counts).flatMap(([sid, n]) => Array.from({ length: n }, (_, i) => ({ weekday: 1 + i, slotId: '1', subjectId: sid })));

    test('UTC026 Địa lí × 1, Toán × 3 (exact) -> []', () => {
      expect(overQuota(subjects, entries({ 7: 1, 1: 3 }))).toEqual([]);
    });
    test('UTC027 Toán × 1 (fewer) -> []', () => {
      expect(overQuota(subjects, entries({ 1: 1 }))).toEqual([]);
    });
    test('UTC028 Địa lí × 2 -> [{ Địa lí, periods 2, periodsPerWeek 1 }] (warning only)', () => {
      expect(overQuota(subjects, entries({ 7: 2 }))).toEqual([{ subject: 'Địa lí', periods: 2, periodsPerWeek: 1 }]);
    });
    test('UTC029 Địa lí × 2, Toán × 4 -> both listed', () => {
      expect(overQuota(subjects, entries({ 7: 2, 1: 4 })).map((i) => [i.subject, i.periods])).toEqual([
        ['Địa lí', 2],
        ['Toán', 4],
      ]);
    });
  });

  describe('classLimitErrors() – timetable.quota.js', () => {
    const limits = { classMaxDay: 7, classMaxWeek: 38 };
    const day = (weekday, n) => Array.from({ length: n }, (_, i) => ({ weekday, slotId: String(i + 1), subjectId: '1' }));

    test('UTC030 Monday–Friday × 7 (35) -> null', () => {
      expect(classLimitErrors([1, 2, 3, 4, 5].flatMap((w) => day(w, 7)), limits)).toBe(null);
    });
    test('UTC031 Tuesday × 8, Wednesday × 5 -> { days: [{ weekday 2, periods 8 }], maxDay 7, periods 13, maxWeek 38 }', () => {
      expect(classLimitErrors([...day(2, 8), ...day(3, 5)], limits)).toEqual({ days: [{ weekday: 2, periods: 8 }], maxDay: 7, periods: 13, maxWeek: 38 });
    });
    test('UTC032 Monday–Saturday × 7 (42) -> { days: [], periods 42, maxWeek 38 }', () => {
      expect(classLimitErrors([1, 2, 3, 4, 5, 6].flatMap((w) => day(w, 7)), limits)).toMatchObject({ days: [], periods: 42, maxWeek: 38 });
    });
    test('UTC033 Monday–Friday × 7 + Saturday × 3 (38 = the limit) -> null', () => {
      expect(classLimitErrors([...[1, 2, 3, 4, 5].flatMap((w) => day(w, 7)), ...day(6, 3)], limits)).toBe(null);
    });
  });

  describe('normOf() – timetable.constants.js', () => {
    test('UTC034 teacherNormWeek 17, not homeroom -> 17', () => {
      expect(normOf({ teacherNormWeek: 17 }, false)).toBe(17);
    });
    test('UTC035 teacherNormWeek 17, homeroom -> 13', () => {
      expect(normOf({ teacherNormWeek: 17 }, true)).toBe(13);
    });
    test('UTC036 teacherNormWeek 3, homeroom -> 0 (never below 0)', () => {
      expect(normOf({ teacherNormWeek: 3 }, true)).toBe(0);
    });
  });

  describe.skipIf(skipReason)('saveVersion() – timetable.service.js (local test database)', () => {
    let A1;
    let start;
    let end;
    let subjects;
    let slots;
    beforeEach(async () => {
      A1 = String(
        await value(
          `SELECT c.class_id FROM classes c JOIN school_years sy ON sy.school_year_id = c.school_year_id
           WHERE c.class_name = '10A1' AND sy.year_name = '2026-2027' AND c.deleted_at IS NULL`,
        ),
      );
      start = await value(`SELECT to_char((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD')`);
      end = await value(`SELECT to_char(end_date, 'YYYY-MM-DD') FROM school_years WHERE year_name = '2026-2027'`);
      subjects = Object.fromEntries((await pool.query('SELECT subject_code, subject_id::text AS id FROM subjects')).rows.map((r) => [r.subject_code, r.id]));
      slots = (await pool.query('SELECT slot_id::text AS id FROM time_slots ORDER BY period_number')).rows.map((r) => r.id);
    });
    const entry = (weekday, period, code) => ({ weekday, slotId: slots[period - 1], subjectId: subjects[code], room: null });
    const save = async (entries) =>
      internals.saveVersion(pool, { cls: await internals.classInfo(A1, pool), start, end, entries, userId: await value(`SELECT user_id FROM users WHERE username = 'sm.binhnv'`) });
    const timetables = () => value('SELECT COUNT(*)::int FROM timetables WHERE class_id = $1 AND deleted_at IS NULL', [A1]);

    test('UTC037 10A1 (Địa lí 1 period a week) saved with Địa lí × 2 -> saved, lessons generated, overQuota listed (warning only)', async () => {
      // 10A1's weekly pattern in force today (seed-full), with one more Địa lí in a cell where its teacher
      // (chitbgv000026) teaches no other class from today: no clash, only the subject goes over its periods.
      const { rows: pattern } = await pool.query(
        `SELECT e.weekday, e.slot_id::text AS "slotId", e.subject_id::text AS "subjectId" FROM timetable_entries e
         JOIN timetables t ON t.timetable_id = e.timetable_id
         WHERE t.class_id = $1 AND t.deleted_at IS NULL AND t.start_date <= $2::date AND t.end_date >= $2::date`,
        [A1, start],
      );
      const DIA = subjects.DIA;
      const { rows: busy } = await pool.query(
        `SELECT DISTINCT EXTRACT(ISODOW FROM date)::int AS weekday, slot_id::text AS "slotId" FROM timetable_slots
         WHERE teacher_id = (SELECT t.teacher_id FROM teachers t JOIN users u ON u.user_id = t.user_id WHERE u.username = 'chitbgv000026')
           AND class_id <> $1 AND date >= $2::date`,
        [A1, start],
      );
      const isBusy = (e) => busy.some((b) => b.weekday === e.weekday && b.slotId === e.slotId);
      const fixedCell = (e) => (e.weekday === 1 && e.slotId === slots[0]) || (e.weekday === 5 && e.slotId === slots[4]);
      const target = pattern.find((e) => e.subjectId !== DIA && e.subjectId !== subjects.HDTN && !fixedCell(e) && !isBusy(e));
      expect(target).toBeDefined();
      const entries = pattern.map((e) => ({ ...e, subjectId: e === target ? DIA : e.subjectId, room: null }));
      expect(entries.filter((e) => e.subjectId === DIA)).toHaveLength(2);
      const out = await save(entries);
      expect(out.overQuota).toEqual([{ subject: 'Địa lí', periods: 2, periodsPerWeek: 1 }]);
      expect(out.generated).toBeGreaterThan(0);
      expect(await value('SELECT COUNT(*)::int FROM timetables WHERE class_id = $1 AND deleted_at IS NULL AND start_date = $2::date', [A1, start])).toBe(1);
    });

    test('UTC038 school limit classMaxDay 7, 8 periods on Tuesday -> 400 MSG_TIMETABLE_CLASS_LIMIT, nothing written', async () => {
      const tuesday = ['TOAN', 'TOAN', 'VAN', 'VAN', 'ANH', 'LY', 'HOA', 'SINH'].map((code, i) => entry(2, i + 1, code));
      const before = await timetables();
      await expect(save(tuesday)).rejects.toMatchObject({
        status: 400,
        code: 'MSG_TIMETABLE_CLASS_LIMIT',
        details: { days: [{ weekday: 2, periods: 8 }], maxDay: 7, periods: 8, maxWeek: 38 },
      });
      expect(await timetables()).toBe(before);
    });

    test('UTC039 school limit classMaxWeek 30, 31 periods with no day over 7 -> 400 MSG_TIMETABLE_CLASS_LIMIT { days: [], periods 31, maxWeek 30 }', async () => {
      await pool.query(`UPDATE school_settings SET setting_value = '30' WHERE setting_key = 'teaching.class_max_week'`);
      // 31 periods: Monday–Thursday × 7 + Friday × 3, subjects within their periods a week where possible.
      const codes = ['TOAN', 'VAN', 'ANH', 'LY', 'HOA', 'SINH', 'SU', 'TIN', 'GDTC', 'HDTN', 'QPAN'];
      const plan = [7, 7, 7, 7, 3];
      const list = plan.flatMap((n, d) => Array.from({ length: n }, (_, p) => entry(d + 1, p + 1, codes[(d * 7 + p) % codes.length])));
      const before = await timetables();
      await expect(save(list)).rejects.toMatchObject({
        status: 400,
        code: 'MSG_TIMETABLE_CLASS_LIMIT',
        details: { days: [], periods: 31, maxWeek: 30 },
      });
      expect(await timetables()).toBe(before);
    });
  });

  describe('checkBody() – schoolSettings.service.js', () => {
    const teaching = (fields) => ({ teaching: { teacherMaxWeek: 25, classMaxDay: 7, classMaxWeek: 38, subjectMaxWeek: 10, ...fields } });
    const fails = (body, details) => expect(() => checkBody(body)).toThrow(isAppError(400, 'MSG_SCHOOL_SETTINGS_INVALID', details));

    test('UTC040 teaching { 25, 7, 38, 10 } -> the same values', () => {
      expect(checkBody(teaching({}))).toEqual({ teaching: { teacherMaxWeek: 25, classMaxDay: 7, classMaxWeek: 38, subjectMaxWeek: 10 } });
    });
    test('UTC041 teacherMaxWeek 26 -> 400 { field teacherMaxWeek, reason RANGE, min 1, max 25 }', () => {
      fails(teaching({ teacherMaxWeek: 26 }), { field: 'teacherMaxWeek', reason: 'RANGE', min: 1, max: 25 });
    });
    test('UTC042 classMaxDay 8 -> 400 { field classMaxDay, reason RANGE, min 1, max 7 }', () => {
      fails(teaching({ classMaxDay: 8 }), { field: 'classMaxDay', reason: 'RANGE', min: 1, max: 7 });
    });
    test('UTC043 classMaxDay 5, classMaxWeek 31 -> 400 { field classMaxWeek, reason ABOVE_DAYS, max 30 }', () => {
      fails(teaching({ classMaxDay: 5, classMaxWeek: 31 }), { field: 'classMaxWeek', reason: 'ABOVE_DAYS', max: 30 });
    });
    test('UTC044 old body { norm, homeroomNorm, maxOver, maxPerDay } -> 400 { field teacherMaxWeek, reason REQUIRED }', () => {
      fails({ teaching: { norm: 17, homeroomNorm: 13, maxOver: 4, maxPerDay: 4 } }, { field: 'teacherMaxWeek', reason: 'REQUIRED' });
    });
  });
});
