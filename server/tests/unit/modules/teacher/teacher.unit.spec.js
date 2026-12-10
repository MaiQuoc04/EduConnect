// Report 5.1, sheet "teacher" (FE-03, DungTD): saveTeachingAssignments() – teaching.service.js (UTC001..UTC013) and
// saveHomeroomAssignments() – homeroom.service.js (UTC014..UTC020). Local test database, every test rolled back.
//
// Seed-full data used (dev-local-db.js --full, school year 2026-2027):
//   10A1 – homeroom vuhtgv000015 (GDTC + HĐTN), Tiếng Anh tudkgv000010 (no homeroom class), Toán huonglmgv000001;
//   10B1 – homeroom tientxgv000009; 11A1 – homeroom namntgv000014; 10D1 – homeroom vyntgv000025 (H of UTC012);
//   11D1 – Địa lí chitbgv000026 (2 periods), Ngữ văn dungpngv000005 teaches 10A1 (a "someone else" for UTC004);
//   T = oanhntgv000034 (Tiếng Anh, no class), U = phuonglqgv000033 (Toán, no class); LOCKED teacher tramnbgv000032;
//   11A1 of 2027-2028 (another school year).
// "Periods a week" of a teacher are set in the test: the teacher's assignments of the year are removed and a test-only
// subject of 11D1's class type (XT…) holding exactly that number of periods is assigned (no lessons, so no clash).
import { beforeEach, describe, expect, test } from 'vitest';
import { rollbackEachTest, skipReason, value } from '../../../helpers/localDb.js';

const { saveTeachingAssignments } = await import('@src/modules/teacher/teaching.service.js');
const { saveHomeroomAssignments } = await import('@src/modules/teacher/homeroom.service.js');
const { pool } = await import('@src/config/db.js');

const YEAR = '2026-2027';
const TODAY = `(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
const text = (sql, params) => value(sql, params).then(String);
const yearId = (name = YEAR) => text('SELECT school_year_id FROM school_years WHERE year_name = $1', [name]);
const classId = (name, year = YEAR) =>
  text(
    `SELECT c.class_id FROM classes c JOIN school_years sy ON sy.school_year_id = c.school_year_id
     WHERE c.class_name = $1 AND sy.year_name = $2 AND c.deleted_at IS NULL`,
    [name, year],
  );
const subjectId = (code) => text('SELECT subject_id FROM subjects WHERE subject_code = $1', [code]);
const teacherId = (username) =>
  text('SELECT t.teacher_id FROM teachers t JOIN users u ON u.user_id = t.user_id WHERE u.username = $1', [username]);
const dayText = (offset) => text(`SELECT to_char(${TODAY} + $1::int, 'YYYY-MM-DD')`, [offset]);

const qualify = async (teacher, code) =>
  pool.query('INSERT INTO teacher_subjects (teacher_id, subject_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
    await teacherId(teacher),
    await subjectId(code),
  ]);

let extra = 0;
// The teacher teaches `periods` periods a week in 11D1 for the whole year (a test-only subject of 11D1's class type).
async function giveLoad(teacher, periods) {
  extra += 1;
  await pool.query(
    `UPDATE teaching_assignments ta SET deleted_at = NOW() FROM classes c, school_years sy
     WHERE ta.class_id = c.class_id AND c.school_year_id = sy.school_year_id AND sy.year_name = $2
       AND ta.deleted_at IS NULL AND ta.subject_id NOT IN (SELECT subject_id FROM subjects WHERE subject_code LIKE 'XT%')
       AND ta.teacher_id = $1`,
    [await teacherId(teacher), YEAR],
  );
  const sid = await text(`INSERT INTO subjects (subject_code, subject_name) VALUES ($1, $1) RETURNING subject_id`, [`XT${extra}`]);
  const cls = await classId('11D1');
  await pool.query(
    `INSERT INTO track_subjects (track_id, subject_id, school_year_id, periods_per_week)
     SELECT track_id, $2, school_year_id, $3 FROM classes WHERE class_id = $1`,
    [cls, sid, periods],
  );
  await pool.query(
    `INSERT INTO teaching_assignments (class_id, subject_id, teacher_id, start_date, end_date)
     SELECT $1, $2, $3, sy.start_date, sy.end_date FROM classes c JOIN school_years sy ON sy.school_year_id = c.school_year_id
     WHERE c.class_id = $1`,
    [cls, sid, await teacherId(teacher)],
  );
}

// Makes `teacher` the only current teacher of (class, subject) for the whole year.
async function setTeacher(className, code, teacher) {
  const [cls, sid] = [await classId(className), await subjectId(code)];
  await pool.query('UPDATE teaching_assignments SET deleted_at = NOW() WHERE class_id = $1 AND subject_id = $2 AND deleted_at IS NULL', [cls, sid]);
  await pool.query(
    `INSERT INTO teaching_assignments (class_id, subject_id, teacher_id, start_date, end_date)
     SELECT $1, $2, $3, sy.start_date, sy.end_date FROM classes c JOIN school_years sy ON sy.school_year_id = c.school_year_id
     WHERE c.class_id = $1`,
    [cls, sid, await teacherId(teacher)],
  );
}

const rowsOf = async (className, code) =>
  (
    await pool.query(
      `SELECT u.username, to_char(ta.start_date, 'YYYY-MM-DD') AS "from", to_char(ta.end_date, 'YYYY-MM-DD') AS "to"
       FROM teaching_assignments ta JOIN teachers t ON t.teacher_id = ta.teacher_id JOIN users u ON u.user_id = t.user_id
       WHERE ta.class_id = $1 AND ta.subject_id = $2 AND ta.deleted_at IS NULL ORDER BY ta.start_date, u.username`,
      [await classId(className), await subjectId(code)],
    )
  ).rows;

const isMember = async (className, username) =>
  value(
    `SELECT COUNT(*)::int FROM group_members m JOIN groups g ON g.group_id = m.group_id
     JOIN users u ON u.user_id = m.user_id
     WHERE g.class_id = $1 AND g.group_type = 'GENERAL' AND g.deleted_at IS NULL AND m.left_at IS NULL AND u.username = $2`,
    [await classId(className), username],
  );

const homeroomOf = async (className, year = YEAR) =>
  value(
    `SELECT u.username FROM classes c LEFT JOIN teachers t ON t.teacher_id = c.homeroom_teacher_id
     LEFT JOIN users u ON u.user_id = t.user_id WHERE c.class_id = $1`,
    [await classId(className, year)],
  );

describe.skipIf(skipReason)('FE-03 teacher module (local test database, seed-full)', () => {
  rollbackEachTest();

  let year;
  let today;
  beforeEach(async () => {
    year = await yearId();
    today = await dayText(0);
  });

  describe('saveTeachingAssignments() – teaching.service.js', () => {
    let A1;
    let ANH;
    let TOAN;
    let anhTeacher; // tudkgv000010, Tiếng Anh of 10A1 ("maitt" of the sheet)
    let T;
    beforeEach(async () => {
      [A1, ANH, TOAN, anhTeacher, T] = [await classId('10A1'), await subjectId('ANH'), await subjectId('TOAN'), await teacherId('tudkgv000010'), await teacherId('oanhntgv000034')];
    });
    const toT = (extraFields = {}) => ({ classId: A1, subjectId: ANH, teacherId: T, previousTeacherId: anhTeacher, ...extraFields });
    // The next lesson of 10A1 × Tiếng Anh after today: { date, slot }.
    const nextAnhLesson = async () =>
      (
        await pool.query(
          `SELECT to_char(date, 'YYYY-MM-DD') AS date, slot_id AS slot FROM timetable_slots
           WHERE class_id = $1 AND subject_id = $2 AND date > ${TODAY} ORDER BY date, slot_id LIMIT 1`,
          [A1, ANH],
        )
      ).rows[0];

    test('UTC001 tudkgv000010 -> T for 10A1 Tiếng Anh from today -> saved, history split, lessons moved, groups synced', async () => {
      const lesson = await nextAnhLesson();
      const out = await saveTeachingAssignments({ schoolYearId: year, startDate: today, changes: [toT()] });
      expect(out.normWarnings).toEqual([]);
      const yesterday = await dayText(-1);
      const endOfYear = await text(`SELECT to_char(end_date, 'YYYY-MM-DD') FROM school_years WHERE school_year_id = $1`, [year]);
      expect(await rowsOf('10A1', 'ANH')).toEqual([
        expect.objectContaining({ username: 'tudkgv000010', to: yesterday }),
        { username: 'oanhntgv000034', from: today, to: endOfYear },
      ]);
      expect(
        await value(`SELECT teacher_id::text FROM timetable_slots WHERE class_id = $1 AND subject_id = $2 AND date = $3::date AND slot_id = $4`, [
          A1, ANH, lesson.date, lesson.slot,
        ]),
      ).toBe(T);
      expect(await isMember('10A1', 'oanhntgv000034')).toBe(1);
    });

    test('UTC002 startDate = yesterday -> 400 MSG_EFFECTIVE_DATE { min, max }', async () => {
      await expect(saveTeachingAssignments({ schoolYearId: year, startDate: await dayText(-1), changes: [toT()] }))
        .rejects.toMatchObject({ status: 400, code: 'MSG_EFFECTIVE_DATE', details: { min: today, max: expect.any(String) } });
    });

    test('UTC003 subject not in the class type of 10A1 (KTPL) -> 400 MSG_SUBJECT_NOT_IN_CLASS', async () => {
      await expect(saveTeachingAssignments({ schoolYearId: year, startDate: today, changes: [toT({ subjectId: await subjectId('KTPL') })] }))
        .rejects.toMatchObject({ status: 400, code: 'MSG_SUBJECT_NOT_IN_CLASS' });
    });

    test('UTC004 previousTeacherId no longer current -> 409 MSG_ASSIGNMENT_STALE { cells }', async () => {
      await expect(saveTeachingAssignments({ schoolYearId: year, startDate: today, changes: [toT({ previousTeacherId: await teacherId('dungpngv000005') })] }))
        .rejects.toMatchObject({ status: 409, code: 'MSG_ASSIGNMENT_STALE', details: { cells: [expect.any(String)] } });
    });

    test('UTC005 teacher T is LOCKED -> 409 MSG_TEACHER_LOCKED { teachers }', async () => {
      await pool.query(`UPDATE users SET status = 'LOCKED' WHERE username = 'oanhntgv000034'`);
      await expect(saveTeachingAssignments({ schoolYearId: year, startDate: today, changes: [toT()] }))
        .rejects.toMatchObject({ status: 409, code: 'MSG_TEACHER_LOCKED', details: { teachers: ['Nguyễn Thanh Oanh'] } });
    });

    test('UTC006 T has no Tiếng Anh in teacher_subjects -> 409 MSG_TEACHER_NOT_QUALIFIED { items }', async () => {
      await pool.query('DELETE FROM teacher_subjects WHERE teacher_id = $1', [T]);
      await expect(saveTeachingAssignments({ schoolYearId: year, startDate: today, changes: [toT()] }))
        .rejects.toMatchObject({ status: 409, code: 'MSG_TEACHER_NOT_QUALIFIED', details: { items: [expect.objectContaining({ teacher: 'Nguyễn Thanh Oanh' })] } });
    });

    test('UTC007 10A1 Tiếng Anh has timetable lessons, teacherId = null -> 409 MSG_ASSIGNMENT_IN_TIMETABLE { items }', async () => {
      expect(await nextAnhLesson()).toBeDefined(); // seed-full: 10A1 has its timetable
      await expect(saveTeachingAssignments({ schoolYearId: year, startDate: today, changes: [toT({ teacherId: null })] }))
        .rejects.toMatchObject({ status: 409, code: 'MSG_ASSIGNMENT_IN_TIMETABLE', details: { items: [expect.objectContaining({ periods: expect.any(Number) })] } });
    });

    test('UTC008 T teaches 11D1 at the same period as a 10A1 Tiếng Anh lesson -> 409 MSG_TIMETABLE_CLASH { items }', async () => {
      const lesson = await nextAnhLesson();
      const D1 = await classId('11D1');
      // 11D1's lesson at that date and period (seed-full timetable) is given to T; otherwise one is added.
      const moved = await pool.query('UPDATE timetable_slots SET teacher_id = $4 WHERE class_id = $1 AND date = $2::date AND slot_id = $3', [D1, lesson.date, lesson.slot, T]);
      if (!moved.rowCount) {
        await pool.query('INSERT INTO timetable_slots (class_id, subject_id, teacher_id, slot_id, date) VALUES ($1, $2, $3, $4, $5::date)', [
          D1, await subjectId('DIA'), T, lesson.slot, lesson.date,
        ]);
      }
      await expect(saveTeachingAssignments({ schoolYearId: year, startDate: today, changes: [toT()] }))
        .rejects.toMatchObject({ status: 409, code: 'MSG_TIMETABLE_CLASH', details: { items: [expect.any(Object)] } });
    });

    test('UTC009 unknown school year -> 404 SCHOOL_YEAR_NOT_FOUND', async () => {
      await expect(saveTeachingAssignments({ schoolYearId: '999999', startDate: today, changes: [toT()] }))
        .rejects.toMatchObject({ status: 404, code: 'SCHOOL_YEAR_NOT_FOUND' });
    });

    test('UTC010 T teaches 23, Toán (4) would make 27 > 25 -> 409 MSG_TEACHER_OVER_WEEK_LIMIT, nothing saved', async () => {
      await qualify('oanhntgv000034', 'TOAN');
      await giveLoad('oanhntgv000034', 23);
      const before = await rowsOf('10A1', 'TOAN');
      await expect(
        saveTeachingAssignments({ schoolYearId: year, startDate: today, changes: [{ classId: A1, subjectId: TOAN, teacherId: T, previousTeacherId: await teacherId('huonglmgv000001') }] }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'MSG_TEACHER_OVER_WEEK_LIMIT',
        details: { items: [{ teacher: 'Nguyễn Thanh Oanh', load: 27, max: 25 }] },
      });
      expect(await rowsOf('10A1', 'TOAN')).toEqual(before);
    });

    test('UTC011 T teaches 21, Toán (4) makes 25 = limit -> saved; normWarnings over "nên dạy" 17', async () => {
      await qualify('oanhntgv000034', 'TOAN');
      await giveLoad('oanhntgv000034', 21);
      const out = await saveTeachingAssignments({
        schoolYearId: year,
        startDate: today,
        changes: [{ classId: A1, subjectId: TOAN, teacherId: T, previousTeacherId: await teacherId('huonglmgv000001') }],
      });
      expect(out.normWarnings).toEqual([{ teacher: 'Nguyễn Thanh Oanh', load: 25, norm: 17, homeroom: false }]);
      expect((await rowsOf('10A1', 'TOAN')).at(-1)).toMatchObject({ username: 'oanhntgv000034', from: today });
    });

    test('UTC012 homeroom teacher H (vyntgv000025, 10D1) teaches 12, gets 11D1 Địa lí (2) -> saved; normWarnings load 14, norm 13', async () => {
      const D1 = await classId('11D1');
      const DIA = await subjectId('DIA');
      await giveLoad('vyntgv000025', 12);
      // No lesson of 11D1 × Địa lí from today, so nothing has to move to H (H's own lessons stay where they are).
      await pool.query(
        `DELETE FROM timetable_slots ts WHERE ts.class_id = $1 AND ts.subject_id = $2 AND ts.date >= ${TODAY}
           AND NOT EXISTS (SELECT 1 FROM attendances a WHERE a.timetable_slot_id = ts.timetable_slot_id)`,
        [D1, DIA],
      );
      const out = await saveTeachingAssignments({
        schoolYearId: year,
        startDate: today,
        changes: [{ classId: D1, subjectId: DIA, teacherId: await teacherId('vyntgv000025'), previousTeacherId: await teacherId('chitbgv000026') }],
      });
      expect(out.normWarnings).toEqual([{ teacher: 'Ngô Tường Vy', load: 14, norm: 13, homeroom: true }]);
    });

    test('UTC013 T teaches 27 (before the limit), Tiếng Anh (3) T -> U -> saved; T goes down to 24, no warning', async () => {
      await setTeacher('10A1', 'ANH', 'oanhntgv000034');
      await giveLoad('oanhntgv000034', 24);
      await setTeacher('10A1', 'ANH', 'oanhntgv000034'); // giveLoad removed it; + Tiếng Anh 3 = 27
      await qualify('phuonglqgv000033', 'ANH');
      await giveLoad('phuonglqgv000033', 10);
      const out = await saveTeachingAssignments({
        schoolYearId: year,
        startDate: today,
        changes: [{ classId: A1, subjectId: ANH, teacherId: await teacherId('phuonglqgv000033'), previousTeacherId: T }],
      });
      expect(out.normWarnings).toEqual([]);
      const load = await value(
        `SELECT SUM(ts.periods_per_week)::int FROM teaching_assignments ta JOIN classes c ON c.class_id = ta.class_id
         JOIN track_subjects ts ON ts.track_id = c.track_id AND ts.subject_id = ta.subject_id AND ts.school_year_id = c.school_year_id
         WHERE ta.teacher_id = $1 AND ta.deleted_at IS NULL AND ta.start_date <= $2::date AND ta.end_date >= $2::date`,
        [T, today],
      );
      expect(load).toBe(24);
    });
  });

  describe('saveHomeroomAssignments() – homeroom.service.js', () => {
    let B1;
    let oldHomeroom; // tientxgv000009, homeroom teacher of 10B1 (gvph2 of the sheet)
    let noHomeroom; // tudkgv000010, no homeroom class (maitt of the sheet)
    let vuht; // vuhtgv000015, homeroom teacher of 10A1 (lannt of the sheet)
    beforeEach(async () => {
      [B1, oldHomeroom, noHomeroom, vuht] = [await classId('10B1'), await teacherId('tientxgv000009'), await teacherId('tudkgv000010'), await teacherId('vuhtgv000015')];
    });
    const groupsOf = async (className, username) =>
      (
        await pool.query(
          `SELECT g.group_type FROM group_members m JOIN groups g ON g.group_id = m.group_id JOIN users u ON u.user_id = m.user_id
           WHERE g.class_id = $1 AND g.deleted_at IS NULL AND m.left_at IS NULL AND u.username = $2
             AND g.group_type IN ('GENERAL', 'STUDENT', 'PARENT') ORDER BY 1`,
          [await classId(className), username],
        )
      ).rows.map((r) => r.group_type);

    test('UTC014 10B1 tientxgv000009 -> tudkgv000010 -> saved; homeroom_teacher_id updated, class groups synced', async () => {
      await saveHomeroomAssignments({ schoolYearId: year, changes: [{ classId: B1, teacherId: noHomeroom, previousTeacherId: oldHomeroom }] });
      expect(await homeroomOf('10B1')).toBe('tudkgv000010');
      // The homeroom teacher moderates the general, student and parent groups; the previous one keeps only the general
      // group, as a subject teacher of 10B1 (Tiếng Anh, HĐTN).
      expect(await groupsOf('10B1', 'tudkgv000010')).toEqual(['GENERAL', 'PARENT', 'STUDENT']);
      expect(await groupsOf('10B1', 'tientxgv000009')).toEqual(['GENERAL']);
    });

    test('UTC015 teacherId = null -> saved; 10B1 without homeroom teacher', async () => {
      await saveHomeroomAssignments({ schoolYearId: year, changes: [{ classId: B1, teacherId: null, previousTeacherId: oldHomeroom }] });
      expect(await homeroomOf('10B1')).toBe(null);
    });

    test('UTC016 vuhtgv000015 (10A1) also for 11A1 -> 409 MSG_HOMEROOM_LIMIT { max 1, conflicts }', async () => {
      await expect(
        saveHomeroomAssignments({ schoolYearId: year, changes: [{ classId: await classId('11A1'), teacherId: vuht, previousTeacherId: await teacherId('namntgv000014') }] }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'MSG_HOMEROOM_LIMIT',
        details: { max: 1, conflicts: [{ teacher: 'Huỳnh Thành Vũ', classes: expect.arrayContaining(['10A1', '11A1']) }] },
      });
    });

    test('UTC017 swap vuhtgv000015 to 10B1 and tientxgv000009 to 10A1 in one save -> saved (limit checked on the final state)', async () => {
      const A1 = await classId('10A1');
      await saveHomeroomAssignments({
        schoolYearId: year,
        changes: [
          { classId: B1, teacherId: vuht, previousTeacherId: oldHomeroom },
          { classId: A1, teacherId: oldHomeroom, previousTeacherId: vuht },
        ],
      });
      expect([await homeroomOf('10A1'), await homeroomOf('10B1')]).toEqual(['tientxgv000009', 'vuhtgv000015']);
    });

    test('UTC018 locked teacher (tramnbgv000032) -> 409 MSG_TEACHER_LOCKED { teachers }', async () => {
      await expect(
        saveHomeroomAssignments({ schoolYearId: year, changes: [{ classId: B1, teacherId: await teacherId('tramnbgv000032'), previousTeacherId: oldHomeroom }] }),
      ).rejects.toMatchObject({ status: 409, code: 'MSG_TEACHER_LOCKED', details: { teachers: ['Nguyễn Bảo Trâm'] } });
    });

    test('UTC019 previousTeacherId no longer current -> 409 MSG_HOMEROOM_STALE { classes }', async () => {
      await expect(saveHomeroomAssignments({ schoolYearId: year, changes: [{ classId: B1, teacherId: noHomeroom, previousTeacherId: vuht }] }))
        .rejects.toMatchObject({ status: 409, code: 'MSG_HOMEROOM_STALE', details: { classes: ['10B1'] } });
    });

    test('UTC020 class of another school year (11A1 2027-2028) -> 400 MSG_INVALID_INPUT { classId }', async () => {
      const other = await classId('11A1', '2027-2028');
      await expect(saveHomeroomAssignments({ schoolYearId: year, changes: [{ classId: other, teacherId: noHomeroom, previousTeacherId: null }] }))
        .rejects.toMatchObject({ status: 400, code: 'MSG_INVALID_INPUT', details: { classId: other } });
    });
  });
});
