// Unit tests of UC-11 Promote Students (promoteStudents), the branches enrollmentDrop.test.js (its 12 rows) does not
// reach: group warnings, each SKIP_* reason with its details, the school year checks, a target class of the wrong
// year and the class size warning. AnhNT 10/12/2026, business-rules §4.
// Test cases: docs/testcases-5.1-phan-cua-Anh.md, sheet students, "promoteStudents() – students.service.js",
// UTC014..UTC024 (rewritten 10/12/2026; one it() per row, named by its UTC code).
// Needs the local test database (src/testing/localDb.js, node scripts/dev-local-db.js with its fixtures).
//
// Data used (2026-2027 = the source year, 2027-2028 = the next one):
//   10A3 2026-2027: exactly ONE STUDYING student, hs16 (HS9016, no parent), no class group. 10A1 is NOT used as the
//     source class: it has 12 students, so MSG_PROMOTE_INCOMPLETE (UC-140) would fire before the branch under test.
//   11D1 2026-2027: exactly ONE STUDYING student, tramlnb (HS2501), grade 11.
//   2027-2028: 11A1 (no class group), 10A1 (GENERAL only), 11D1 (3 groups).
//   HS9013: DROPPED from 10A1, studies in no class of 2026-2027.
//   UTC017 inserts an enrollment of HS9016 in 11A1 2027-2028; UTC022 inserts the school year 2028-2029
//   (05/09/2028 – 31/05/2029); UTC024 writes the class size settings 45 / 55 and fills 11A1 2027-2028 with 45 students.
// Dates: the tests that reach lockOpenYear(2027-2028) move both years around CURRENT_DATE first (openCurrentYear, the
// same as the other test files, plus a SELECT … ORDER BY school_year_id FOR UPDATE so the rows are always locked in
// one order). UTC020..UTC022 stop before lockOpenYear and compare start dates only, so they keep the seed's dates.
// Promotion is not logged (business-rules §13): each test checks that activity_logs is unchanged.
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { actorOf, appError, rollbackEachTest, skipReason, value } from '../../testing/localDb.js';

const { promoteStudents } = await import('./students.service.js');
const { pool } = await import('../../config/db.js');

const studentIdOf = (code) => value('SELECT student_id FROM students WHERE student_code = $1', [code]);
const yearIdOf = (name) => value('SELECT school_year_id FROM school_years WHERE year_name = $1', [name]);
const classIdOf = (className, yearName) =>
  value(
    `SELECT c.class_id FROM classes c JOIN school_years y USING (school_year_id)
     WHERE c.class_name = $1 AND y.year_name = $2 AND c.deleted_at IS NULL`,
    [className, yearName],
  );
const studyingCount = (classId) =>
  value(`SELECT COUNT(*) FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`, [classId]);
const enrollmentOf = async (studentId, classId) =>
  (await pool.query(
    'SELECT enrollment_id, status, left_at FROM class_enrollments WHERE student_id = $1 AND class_id = $2',
    [studentId, classId],
  )).rows[0];

// 2026-2027 is the running year and 2027-2028 has not started, whatever the date. Both rows are locked first, in
// school_year_id order, then changed in one statement: test files running in parallel wait instead of deadlocking.
async function openCurrentYear() {
  await pool.query(
    `SELECT school_year_id FROM school_years WHERE year_name IN ('2026-2027', '2027-2028')
     ORDER BY school_year_id FOR UPDATE`,
  );
  await pool.query(
    `UPDATE school_years
     SET start_date = CASE year_name WHEN '2026-2027' THEN CURRENT_DATE - 90 ELSE CURRENT_DATE + 180 END,
         end_date = CASE year_name WHEN '2026-2027' THEN CURRENT_DATE + 90 ELSE CURRENT_DATE + 450 END
     WHERE year_name IN ('2026-2027', '2027-2028')`,
  );
}

// "Nothing saved": every enrollment row, every group membership, every log.
async function snapshot() {
  return {
    enrollments: (await pool.query(
      'SELECT enrollment_id, student_id, class_id, status, left_at FROM class_enrollments ORDER BY enrollment_id',
    )).rows,
    members: await value('SELECT COUNT(*) FROM group_members'),
    logs: await value('SELECT COUNT(*) FROM activity_logs'),
  };
}

describe('promoteStudents', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  let y26;
  let y27;
  let c10A3;
  let c11A1next; // 11A1 of 2027-2028
  let hs16;
  let actor;
  let logsBefore;
  beforeEach(async () => {
    y26 = await yearIdOf('2026-2027');
    y27 = await yearIdOf('2027-2028');
    c10A3 = await classIdOf('10A3', '2026-2027');
    c11A1next = await classIdOf('11A1', '2027-2028');
    hs16 = await studentIdOf('HS9016');
    const manager = await actorOf('binhnv', 'SCHOOL_MANAGER');
    actor = { actorId: manager.userId, ip: '::1' };
    logsBefore = await value('SELECT COUNT(*) FROM activity_logs');
  });

  // Pre-condition of most rows: 10A3 2026-2027 holds exactly one STUDYING student, HS9016.
  async function only16In10A3() {
    assert.deepEqual(
      (await pool.query(`SELECT student_id FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`, [c10A3]))
        .rows.map((r) => r.student_id),
      [hs16],
    );
  }
  const request = (fields) => ({ fromSchoolYearId: y26, toSchoolYearId: y27, fromClassId: c10A3, notPromoted: [], ...fields });
  const promotedRow = async (studentId, toClassId, toClassName, fromClassName) => ({
    studentId,
    studentCode: await value('SELECT student_code FROM students WHERE student_id = $1', [studentId]),
    fullName: await value('SELECT u.full_name FROM students s JOIN users u USING (user_id) WHERE s.student_id = $1', [studentId]),
    status: 'PROMOTED',
    fromClassName,
    toClassName,
    enrollmentId: (await enrollmentOf(studentId, toClassId)).enrollment_id,
  });
  const noLog = async () => assert.equal(await value('SELECT COUNT(*) FROM activity_logs'), logsBefore);

  it('UTC014 promote into a class without any class group', async () => {
    await openCurrentYear();
    await only16In10A3();
    assert.equal(await value('SELECT COUNT(*) FROM groups WHERE class_id = $1', [c11A1next]), 0);

    const result = await promoteStudents(request({ groups: [{ toClassId: c11A1next, studentIds: [hs16] }] }), actor);

    assert.deepEqual(result.summary, { total: 1, promoted: 1, notPromoted: 0, skipped: 0 });
    const created = await enrollmentOf(hs16, c11A1next);
    assert.deepEqual({ status: created.status, left_at: created.left_at }, { status: 'STUDYING', left_at: null });
    // The 10A3 enrollment stays STUDYING (history of the old year).
    const old = await enrollmentOf(hs16, c10A3);
    assert.deepEqual({ status: old.status, left_at: old.left_at }, { status: 'STUDYING', left_at: null });
    assert.deepEqual(result.results, [await promotedRow(hs16, c11A1next, '11A1', '10A3')]);
    assert.deepEqual(result.warnings, [{
      code: 'WARN_CLASS_HAS_NO_GROUPS',
      message: 'The class has no class groups yet; nobody was added to or removed from a group.',
      details: { missingGroupTypes: ['GENERAL', 'STUDENT'], classId: c11A1next, className: '11A1' },
    }]);
    await noLog();
  });

  it('UTC015 repeat grade 10 in a class with only a GENERAL group', async () => {
    await openCurrentYear();
    await only16In10A3();
    const c10A1next = await classIdOf('10A1', '2027-2028');
    assert.deepEqual(
      (await pool.query('SELECT group_type FROM groups WHERE class_id = $1 AND deleted_at IS NULL', [c10A1next]))
        .rows.map((r) => r.group_type),
      ['GENERAL'],
    );

    const result = await promoteStudents(request({ groups: [{ toClassId: c10A1next, studentIds: [hs16] }] }), actor);

    assert.deepEqual(result.summary, { total: 1, promoted: 1, notPromoted: 0, skipped: 0 });
    assert.equal((await enrollmentOf(hs16, c10A1next)).status, 'STUDYING');
    assert.deepEqual(result.warnings, [{
      code: 'WARN_CLASS_GROUPS_MISSING',
      message: 'Some class groups of the class do not exist yet; nobody was added to or removed from them.',
      details: { missingGroupTypes: ['STUDENT'], classId: c10A1next, className: '10A1' },
    }]);
    // HS9016 joins the GENERAL group that exists.
    assert.equal(
      await value(
        `SELECT COUNT(*) FROM group_members gm JOIN groups g USING (group_id) JOIN students s ON s.user_id = gm.user_id
         WHERE g.class_id = $1 AND g.group_type = 'GENERAL' AND s.student_id = $2 AND gm.left_at IS NULL`,
        [c10A1next, hs16],
      ),
      1,
    );
    await noLog();
  });

  it('UTC016 a student with no STUDYING enrollment in the source year is skipped', async () => {
    await openCurrentYear();
    await only16In10A3();
    const hs13 = await studentIdOf('HS9013');

    const result = await promoteStudents(request({ groups: [{ toClassId: c11A1next, studentIds: [hs16, hs13] }] }), actor);

    assert.deepEqual(result.summary, { total: 2, promoted: 1, notPromoted: 0, skipped: 1 });
    assert.deepEqual(result.results, [
      await promotedRow(hs16, c11A1next, '11A1', '10A3'),
      {
        studentId: hs13, studentCode: 'HS9013', fullName: 'Học Sinh Thử 13', status: 'SKIPPED',
        reason: 'SKIP_NO_ACTIVE_ENROLLMENT',
        message: 'The student is not studying in any class of the source school year.',
      },
    ]);
    assert.equal((await enrollmentOf(hs16, c11A1next)).status, 'STUDYING');
    assert.equal(await enrollmentOf(hs13, c11A1next), undefined);
    await noLog();
  });

  it('UTC017 a student who already has a place in the destination year is skipped', async () => {
    await openCurrentYear();
    await only16In10A3();
    await pool.query(
      `INSERT INTO class_enrollments (student_id, class_id, status, enrolled_at) VALUES ($1, $2, 'STUDYING', NOW())`,
      [hs16, c11A1next],
    );
    const c11D1next = await classIdOf('11D1', '2027-2028');

    const result = await promoteStudents(request({ groups: [{ toClassId: c11D1next, studentIds: [hs16] }] }), actor);

    assert.deepEqual(result.summary, { total: 1, promoted: 0, notPromoted: 0, skipped: 1 });
    assert.deepEqual(result.results, [{
      studentId: hs16, studentCode: 'HS9016', fullName: 'Học Sinh Thử 16', status: 'SKIPPED',
      reason: 'SKIP_ALREADY_ENROLLED', message: 'The student already has an enrollment in the destination school year.',
    }]);
    assert.equal(await enrollmentOf(hs16, c11D1next), undefined); // no enrollment in 11D1
    assert.deepEqual(result.warnings, []);
    await noLog();
  });

  it('UTC018 a student never goes down a grade', async () => {
    await openCurrentYear();
    const c11D1 = await classIdOf('11D1', '2026-2027');
    const hs2501 = await studentIdOf('HS2501');
    assert.deepEqual(
      (await pool.query(`SELECT student_id FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`, [c11D1]))
        .rows.map((r) => r.student_id),
      [hs2501],
    );
    const c10A1next = await classIdOf('10A1', '2027-2028');
    const before = await snapshot();

    const result = await promoteStudents(
      request({ fromClassId: c11D1, groups: [{ toClassId: c10A1next, studentIds: [hs2501] }] }),
      actor,
    );

    assert.deepEqual(result.summary, { total: 1, promoted: 0, notPromoted: 0, skipped: 1 });
    assert.deepEqual(result.results, [{
      studentId: hs2501, studentCode: 'HS2501', fullName: 'Lê Ngọc Bảo Trâm', status: 'SKIPPED',
      reason: 'SKIP_GRADE_NOT_ALLOWED', message: 'A student goes to the next grade or stays in the same grade.',
      details: { fromGradeLevel: '11', toGradeLevel: '10' },
    }]);
    assert.deepEqual(await snapshot(), before);
  });

  it('UTC019 a student id that does not exist is skipped, the others are promoted', async () => {
    await openCurrentYear();
    await only16In10A3();
    assert.equal(await value('SELECT COUNT(*) FROM students WHERE student_id = 999999'), 0);

    const result = await promoteStudents(request({ groups: [{ toClassId: c11A1next, studentIds: [hs16, 999999] }] }), actor);

    assert.deepEqual(result.summary, { total: 2, promoted: 1, notPromoted: 0, skipped: 1 });
    assert.deepEqual(result.results, [
      await promotedRow(hs16, c11A1next, '11A1', '10A3'),
      {
        studentId: 999999, studentCode: null, fullName: null, status: 'SKIPPED',
        reason: 'SKIP_STUDENT_NOT_FOUND', message: 'The student does not exist.',
      },
    ]);
    assert.equal((await enrollmentOf(hs16, c11A1next)).status, 'STUDYING');
    await noLog();
  });

  it('UTC020 a source school year that does not exist', async () => {
    await only16In10A3();
    assert.equal(await value('SELECT COUNT(*) FROM school_years WHERE school_year_id = 999999'), 0);
    const before = await snapshot();

    await assert.rejects(
      promoteStudents(request({ fromSchoolYearId: 999999, groups: [] }), actor),
      appError(400, 'MSG_SCHOOL_YEAR_NOT_FOUND'),
    );

    assert.deepEqual(await snapshot(), before);
  });

  it('UTC021 the destination year starts before the source year', async () => {
    const c11D1next = await classIdOf('11D1', '2027-2028');
    assert.notEqual(await classIdOf('11D1', '2026-2027'), undefined);
    const before = await snapshot();

    await assert.rejects(
      promoteStudents(request({ fromSchoolYearId: y27, toSchoolYearId: y26, fromClassId: c11D1next, groups: [] }), actor),
      appError(400, 'MSG_INVALID_YEAR_ORDER'),
    );

    assert.deepEqual(await snapshot(), before);
  });

  it('UTC022 a destination year that is not the next one', async () => {
    await only16In10A3();
    const y28 = await value(
      `INSERT INTO school_years (year_name, start_date, end_date) VALUES ('2028-2029', '2028-09-05', '2029-05-31')
       RETURNING school_year_id`,
    );
    const before = await snapshot();

    await assert.rejects(
      promoteStudents(request({ toSchoolYearId: y28, groups: [] }), actor),
      appError(400, 'MSG_NOT_NEXT_SCHOOL_YEAR'),
    );

    assert.deepEqual(await snapshot(), before);
  });

  it('UTC023 a target class of another school year than the destination', async () => {
    await openCurrentYear();
    await only16In10A3();
    const c11D1 = await classIdOf('11D1', '2026-2027');
    assert.notEqual(await classIdOf('11D1', '2027-2028'), undefined);
    const before = await snapshot();

    await assert.rejects(
      promoteStudents(request({ groups: [{ toClassId: c11D1, studentIds: [hs16] }] }), actor),
      appError(400, 'MSG_CLASS_NOT_FOUND', { classIds: [c11D1] }),
    );
    await assert.rejects(
      promoteStudents(request({ groups: [{ toClassId: c11D1, studentIds: [hs16] }] }), actor),
      { message: 'The class does not exist in the destination school year.' },
    );

    assert.deepEqual(await snapshot(), before);
  });

  it('UTC024 the 46th student of a class needs the confirmation', async () => {
    await openCurrentYear();
    await only16In10A3();
    await pool.query(
      `INSERT INTO school_settings (setting_key, setting_value) VALUES ('class.warn_students', '45'), ('class.max_students', '55')
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value`,
    );
    await pool.query(
      `WITH u AS (
         INSERT INTO users (username, password_hash, full_name, status, must_change_password)
         SELECT 'utcfill' || n, (SELECT password_hash FROM users WHERE username = 'baopg'), 'Học Sinh Lấp Lớp ' || n,
                'ACTIVE', FALSE
         FROM generate_series(1, 45) AS n
         RETURNING user_id, username),
       s AS (
         INSERT INTO students (user_id, student_code, dob, gender)
         SELECT user_id, 'UTCFILL' || substr(username, 8), '2010-05-01', 'MALE' FROM u
         RETURNING student_id)
       INSERT INTO class_enrollments (student_id, class_id, status, enrolled_at)
       SELECT student_id, $1, 'STUDYING', NOW() FROM s`,
      [c11A1next],
    );
    assert.equal(await studyingCount(c11A1next), 45);
    const before = await snapshot();

    await assert.rejects(
      promoteStudents(request({ groups: [{ toClassId: c11A1next, studentIds: [hs16] }] }), actor),
      appError(409, 'MSG_CLASS_OVER_WARNING', {
        warn: 45, max: 55, classes: [{ className: '11A1', current: 45, after: 46 }],
      }),
    );

    // Nobody is promoted, nothing saved.
    assert.deepEqual(await snapshot(), before);
    assert.equal(await studyingCount(c11A1next), 45);
    assert.equal(await enrollmentOf(hs16, c11A1next), undefined);
  });
});
