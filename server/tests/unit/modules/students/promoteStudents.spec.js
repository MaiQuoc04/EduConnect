// Report 5.1, sheet "students" (FE-02, AnhNT): promoteStudents() – students.service.js, UTC014..UTC024. UC-11
// Promote Students, the branches enrollmentDrop.spec.js (its 12 rows) does not reach: group warnings, each SKIP_*
// reason with its details, the school year checks, a target class of the wrong year and the class size warning.
// business-rules §4. Promotion is not logged (business-rules §13): each test checks that activity_logs is unchanged.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is
// rolled back. Converted from src/modules/students/promoteStudents.test.js (node:test, small seed) on 11/12/2026:
// same 11 cases, same expected results (docs/testing-guide.md, sections 5-7, 10 and 11).
//
// The small seed carried fixtures this file cannot do without: a SOURCE class holding exactly ONE studying student
// (10A1 is unusable as a source - with 37 students in seed-full, MSG_PROMOTE_INCOMPLETE of UC-140 fires before the
// branch under test), and DESTINATION classes with no class group / with only a GENERAL group. Every seed-full class
// has all three groups and about 35 students, so each fixture is built inside the test's transaction (guide section
// 11, step 5):
//   10A3 2026-2027 (grade and track of 10A1, no homeroom teacher), holding only oanhlths000563 (HS000563) as
//     STUDYING, with its one parent link deleted - the source class of most rows, replacing the small seed's
//     10A3 + hs16, whose pre-condition also said "no parent". That matters: classGroupWarnings names only the group
//     types the members being joined need, so a parent joining with the student would add PARENT to
//     missingGroupTypes in UTC014 and UTC015.
//   11A3 2026-2027 (grade and track of 11D1), holding only trangtths000564 (HS000564) - the grade-11 source of
//     UTC018, replacing 11D1 + tramlnb (seed-full's 11D1 holds 36 students).
//   The three groups of 11A1 2027-2028 are deleted, so that class has none (UTC014), and the STUDENT and PARENT
//     groups of 10A1 2027-2028 are deleted, so only GENERAL is left (UTC015). Both are safe and leave the class
//     NAMES - and therefore the expected warning details - exactly as they were: in seed-full the 2027-2028 classes
//     hold no enrollment at all and their groups have no member and no message.
//   maitbhs000565 (HS000565), one of the four students seed-full leaves unassigned, replaces HS9013 as the student
//     with no STUDYING enrollment in the source year (UTC016).
//   binhnv -> sm.binhnv.
// Student names are read from the database instead of being written out, so a changed seed cannot leave a stale name
// in an expected value.
// UTC017 inserts an enrollment of HS000563 in 11A1 2027-2028. UTC022 needs the school year 2028-2029: unlike the
// small seed, seed-full keeps it (kept-shared.json), so the test looks it up and only inserts it when missing.
// UTC024 writes the class size settings 45 / 55 and fills 11A1 2027-2028 with 45 students - that class starts empty
// in seed-full, so "current: 45" still holds.
// Dates: the tests that reach lockOpenYear(2027-2028) move both years around CURRENT_DATE first (openCurrentYear, the
// same as the other test files, plus a SELECT … ORDER BY school_year_id FOR UPDATE so the rows are always locked in
// one order). UTC020..UTC022 stop before lockOpenYear and compare start dates only, so they keep the seed's dates.
import { beforeEach, describe, expect, test } from 'vitest';
import { actorOf, rollbackEachTest, skipReason, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { promoteStudents } = await import('@src/modules/students/students.service.js');
const { pool } = await import('@src/config/db.js');

const SOURCE_STUDENT = 'HS000563'; // in the created 10A3 of 2026-2027
const GRADE11_STUDENT = 'HS000564'; // in the created 11A3 of 2026-2027
const NO_ENROLLMENT_STUDENT = 'HS000565'; // unassigned in seed-full

const studentIdOf = (code) => value('SELECT student_id FROM students WHERE student_code = $1', [code]);
const fullNameOf = (studentId) =>
  value('SELECT u.full_name FROM students s JOIN users u USING (user_id) WHERE s.student_id = $1', [studentId]);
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

// The fixtures of this file, inside the test's transaction. Everything here is rolled back.
async function buildFixtures() {
  // A source class of one studying student, with the grade and track of a real class of the same grade.
  const sourceClass = async (name, likeClassName, studentCode) => {
    const classId = await value(
      `INSERT INTO classes (class_name, grade_level_id, school_year_id, track_id, homeroom_teacher_id)
       SELECT $1, c.grade_level_id, c.school_year_id, c.track_id, NULL
       FROM classes c JOIN school_years y USING (school_year_id)
       WHERE c.class_name = $2 AND y.year_name = '2026-2027' AND c.deleted_at IS NULL
       RETURNING class_id`,
      [name, likeClassName],
    );
    await pool.query(
      `INSERT INTO class_enrollments (student_id, class_id, status, enrolled_at)
       SELECT s.student_id, $1, 'STUDYING', CURRENT_DATE FROM students s WHERE s.student_code = $2`,
      [classId, studentCode],
    );
    return classId;
  };
  const c10A3 = await sourceClass('10A3', '10A1', SOURCE_STUDENT);
  const c11A3 = await sourceClass('11A3', '11D1', GRADE11_STUDENT);
  // The source student must have NO parent, as the small seed's hs16 had: classGroupWarnings only names the group
  // types the members being joined need, so a parent joining too would add PARENT to missingGroupTypes and change
  // the expected warnings of UTC014 and UTC015.
  await pool.query(
    `DELETE FROM student_parents sp USING students s
     WHERE s.student_id = sp.student_id AND s.student_code = $1`,
    [SOURCE_STUDENT],
  );
  // The destination classes of 2027-2028 lose their groups: they hold no enrollment and their groups no member and
  // no message, so the rows can simply go.
  const dropGroups = (className, types) =>
    pool.query(
      `DELETE FROM groups g USING classes c JOIN school_years y USING (school_year_id)
       WHERE g.class_id = c.class_id AND c.class_name = $1 AND y.year_name = '2027-2028'
         AND ($2::varchar[] IS NULL OR g.group_type = ANY($2::varchar[]))`,
      [className, types],
    );
  await dropGroups('11A1', null); // no group at all
  await dropGroups('10A1', ['STUDENT', 'PARENT']); // only GENERAL is left
  return { c10A3, c11A3 };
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
const failure = (promise) => promise.then(() => null, (e) => e);

describe.skipIf(skipReason)('promoteStudents() – students.service.js', () => {
  rollbackEachTest();

  let y26;
  let y27;
  let c10A3;
  let c11A3;
  let c11A1next; // 11A1 of 2027-2028
  let source; // the one studying student of 10A3
  let actor;
  let logsBefore;
  beforeEach(async () => {
    ({ c10A3, c11A3 } = await buildFixtures());
    y26 = await yearIdOf('2026-2027');
    y27 = await yearIdOf('2027-2028');
    c11A1next = await classIdOf('11A1', '2027-2028');
    source = await studentIdOf(SOURCE_STUDENT);
    const manager = await actorOf('sm.binhnv', 'SCHOOL_MANAGER');
    actor = { actorId: manager.userId, ip: '::1' };
    logsBefore = await value('SELECT COUNT(*) FROM activity_logs');
  });

  // Pre-condition of most rows: the created 10A3 holds exactly one STUDYING student.
  async function onlySourceIn10A3() {
    expect(
      (await pool.query(`SELECT student_id FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`, [c10A3]))
        .rows.map((r) => r.student_id),
    ).toEqual([source]);
  }
  const request = (fields) => ({ fromSchoolYearId: y26, toSchoolYearId: y27, fromClassId: c10A3, notPromoted: [], ...fields });
  const promotedRow = async (studentId, toClassId, toClassName, fromClassName) => ({
    studentId,
    studentCode: await value('SELECT student_code FROM students WHERE student_id = $1', [studentId]),
    fullName: await fullNameOf(studentId),
    status: 'PROMOTED',
    fromClassName,
    toClassName,
    enrollmentId: (await enrollmentOf(studentId, toClassId)).enrollment_id,
  });
  const noLog = async () => expect(await value('SELECT COUNT(*) FROM activity_logs')).toBe(logsBefore);

  test('UTC014 promote into a class without any class group', async () => {
    await openCurrentYear();
    await onlySourceIn10A3();
    expect(await value('SELECT COUNT(*) FROM groups WHERE class_id = $1', [c11A1next])).toBe(0);

    const result = await promoteStudents(request({ groups: [{ toClassId: c11A1next, studentIds: [source] }] }), actor);

    expect(result.summary).toEqual({ total: 1, promoted: 1, notPromoted: 0, skipped: 0 });
    const created = await enrollmentOf(source, c11A1next);
    expect({ status: created.status, left_at: created.left_at }).toEqual({ status: 'STUDYING', left_at: null });
    // The 10A3 enrollment stays STUDYING (history of the old year).
    const old = await enrollmentOf(source, c10A3);
    expect({ status: old.status, left_at: old.left_at }).toEqual({ status: 'STUDYING', left_at: null });
    expect(result.results).toEqual([await promotedRow(source, c11A1next, '11A1', '10A3')]);
    expect(result.warnings).toEqual([{
      code: 'WARN_CLASS_HAS_NO_GROUPS',
      message: 'The class has no class groups yet; nobody was added to or removed from a group.',
      details: { missingGroupTypes: ['GENERAL', 'STUDENT'], classId: c11A1next, className: '11A1' },
    }]);
    await noLog();
  });

  test('UTC015 repeat grade 10 in a class with only a GENERAL group', async () => {
    await openCurrentYear();
    await onlySourceIn10A3();
    const c10A1next = await classIdOf('10A1', '2027-2028');
    expect(
      (await pool.query('SELECT group_type FROM groups WHERE class_id = $1 AND deleted_at IS NULL', [c10A1next]))
        .rows.map((r) => r.group_type),
    ).toEqual(['GENERAL']);

    const result = await promoteStudents(request({ groups: [{ toClassId: c10A1next, studentIds: [source] }] }), actor);

    expect(result.summary).toEqual({ total: 1, promoted: 1, notPromoted: 0, skipped: 0 });
    expect((await enrollmentOf(source, c10A1next)).status).toBe('STUDYING');
    expect(result.warnings).toEqual([{
      code: 'WARN_CLASS_GROUPS_MISSING',
      message: 'Some class groups of the class do not exist yet; nobody was added to or removed from them.',
      details: { missingGroupTypes: ['STUDENT'], classId: c10A1next, className: '10A1' },
    }]);
    // The student joins the GENERAL group that exists.
    expect(
      await value(
        `SELECT COUNT(*) FROM group_members gm JOIN groups g USING (group_id) JOIN students s ON s.user_id = gm.user_id
         WHERE g.class_id = $1 AND g.group_type = 'GENERAL' AND s.student_id = $2 AND gm.left_at IS NULL`,
        [c10A1next, source],
      ),
    ).toBe(1);
    await noLog();
  });

  test('UTC016 a student with no STUDYING enrollment in the source year is skipped', async () => {
    await openCurrentYear();
    await onlySourceIn10A3();
    const noEnrollment = await studentIdOf(NO_ENROLLMENT_STUDENT);

    const result = await promoteStudents(
      request({ groups: [{ toClassId: c11A1next, studentIds: [source, noEnrollment] }] }),
      actor,
    );

    expect(result.summary).toEqual({ total: 2, promoted: 1, notPromoted: 0, skipped: 1 });
    expect(result.results).toEqual([
      await promotedRow(source, c11A1next, '11A1', '10A3'),
      {
        studentId: noEnrollment, studentCode: NO_ENROLLMENT_STUDENT, fullName: await fullNameOf(noEnrollment),
        status: 'SKIPPED',
        reason: 'SKIP_NO_ACTIVE_ENROLLMENT',
        message: 'The student is not studying in any class of the source school year.',
      },
    ]);
    expect((await enrollmentOf(source, c11A1next)).status).toBe('STUDYING');
    expect(await enrollmentOf(noEnrollment, c11A1next)).toBe(undefined);
    await noLog();
  });

  test('UTC017 a student who already has a place in the destination year is skipped', async () => {
    await openCurrentYear();
    await onlySourceIn10A3();
    await pool.query(
      `INSERT INTO class_enrollments (student_id, class_id, status, enrolled_at) VALUES ($1, $2, 'STUDYING', NOW())`,
      [source, c11A1next],
    );
    const c11D1next = await classIdOf('11D1', '2027-2028');

    const result = await promoteStudents(request({ groups: [{ toClassId: c11D1next, studentIds: [source] }] }), actor);

    expect(result.summary).toEqual({ total: 1, promoted: 0, notPromoted: 0, skipped: 1 });
    expect(result.results).toEqual([{
      studentId: source, studentCode: SOURCE_STUDENT, fullName: await fullNameOf(source), status: 'SKIPPED',
      reason: 'SKIP_ALREADY_ENROLLED', message: 'The student already has an enrollment in the destination school year.',
    }]);
    expect(await enrollmentOf(source, c11D1next)).toBe(undefined); // no enrollment in 11D1
    expect(result.warnings).toEqual([]);
    await noLog();
  });

  test('UTC018 a student never goes down a grade', async () => {
    await openCurrentYear();
    const grade11 = await studentIdOf(GRADE11_STUDENT);
    expect(
      (await pool.query(`SELECT student_id FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`, [c11A3]))
        .rows.map((r) => r.student_id),
    ).toEqual([grade11]);
    const c10A1next = await classIdOf('10A1', '2027-2028');
    const before = await snapshot();

    const result = await promoteStudents(
      request({ fromClassId: c11A3, groups: [{ toClassId: c10A1next, studentIds: [grade11] }] }),
      actor,
    );

    expect(result.summary).toEqual({ total: 1, promoted: 0, notPromoted: 0, skipped: 1 });
    expect(result.results).toEqual([{
      studentId: grade11, studentCode: GRADE11_STUDENT, fullName: await fullNameOf(grade11), status: 'SKIPPED',
      reason: 'SKIP_GRADE_NOT_ALLOWED', message: 'A student goes to the next grade or stays in the same grade.',
      details: { fromGradeLevel: '11', toGradeLevel: '10' },
    }]);
    expect(await snapshot()).toEqual(before);
  });

  test('UTC019 a student id that does not exist is skipped, the others are promoted', async () => {
    await openCurrentYear();
    await onlySourceIn10A3();
    expect(await value('SELECT COUNT(*) FROM students WHERE student_id = 999999')).toBe(0);

    const result = await promoteStudents(request({ groups: [{ toClassId: c11A1next, studentIds: [source, 999999] }] }), actor);

    expect(result.summary).toEqual({ total: 2, promoted: 1, notPromoted: 0, skipped: 1 });
    expect(result.results).toEqual([
      await promotedRow(source, c11A1next, '11A1', '10A3'),
      {
        studentId: 999999, studentCode: null, fullName: null, status: 'SKIPPED',
        reason: 'SKIP_STUDENT_NOT_FOUND', message: 'The student does not exist.',
      },
    ]);
    expect((await enrollmentOf(source, c11A1next)).status).toBe('STUDYING');
    await noLog();
  });

  test('UTC020 a source school year that does not exist', async () => {
    await onlySourceIn10A3();
    expect(await value('SELECT COUNT(*) FROM school_years WHERE school_year_id = 999999')).toBe(0);
    const before = await snapshot();

    await expect(promoteStudents(request({ fromSchoolYearId: 999999, groups: [] }), actor))
      .rejects.toMatchObject({ status: 400, code: 'MSG_SCHOOL_YEAR_NOT_FOUND' });

    expect(await snapshot()).toEqual(before);
  });

  test('UTC021 the destination year starts before the source year', async () => {
    const c11D1next = await classIdOf('11D1', '2027-2028');
    expect(await classIdOf('11D1', '2026-2027')).not.toBe(undefined);
    const before = await snapshot();

    await expect(promoteStudents(request({ fromSchoolYearId: y27, toSchoolYearId: y26, fromClassId: c11D1next, groups: [] }), actor))
      .rejects.toMatchObject({ status: 400, code: 'MSG_INVALID_YEAR_ORDER' });

    expect(await snapshot()).toEqual(before);
  });

  test('UTC022 a destination year that is not the next one', async () => {
    await onlySourceIn10A3();
    // seed-full keeps 2028-2029 (kept-shared.json); the small seed did not, so the old file always inserted it.
    const y28 = (await yearIdOf('2028-2029')) ?? (await value(
      `INSERT INTO school_years (year_name, start_date, end_date) VALUES ('2028-2029', '2028-09-05', '2029-05-31')
       RETURNING school_year_id`,
    ));
    const before = await snapshot();

    await expect(promoteStudents(request({ toSchoolYearId: y28, groups: [] }), actor))
      .rejects.toMatchObject({ status: 400, code: 'MSG_NOT_NEXT_SCHOOL_YEAR' });

    expect(await snapshot()).toEqual(before);
  });

  test('UTC023 a target class of another school year than the destination', async () => {
    await openCurrentYear();
    await onlySourceIn10A3();
    const c11D1 = await classIdOf('11D1', '2026-2027');
    expect(await classIdOf('11D1', '2027-2028')).not.toBe(undefined);
    const before = await snapshot();

    const err = await failure(promoteStudents(request({ groups: [{ toClassId: c11D1, studentIds: [source] }] }), actor));
    expect(err).toMatchObject({
      status: 400, code: 'MSG_CLASS_NOT_FOUND',
      message: 'The class does not exist in the destination school year.',
    });
    expect(err.details).toEqual({ classIds: [c11D1] });

    expect(await snapshot()).toEqual(before);
  });

  test('UTC024 the 46th student of a class needs the confirmation', async () => {
    await openCurrentYear();
    await onlySourceIn10A3();
    await pool.query(
      `INSERT INTO school_settings (setting_key, setting_value) VALUES ('class.warn_students', '45'), ('class.max_students', '55')
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value`,
    );
    // 11A1 of 2027-2028 holds no enrollment in seed-full, so these 45 are its whole roll.
    await pool.query(
      `WITH u AS (
         INSERT INTO users (username, password_hash, full_name, status, must_change_password)
         SELECT 'utcfill' || n, (SELECT password_hash FROM users WHERE username = 'sm.binhnv'), 'Học Sinh Lấp Lớp ' || n,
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
    expect(await studyingCount(c11A1next)).toBe(45);
    const before = await snapshot();

    const err = await failure(promoteStudents(request({ groups: [{ toClassId: c11A1next, studentIds: [source] }] }), actor));
    expect(err).toMatchObject({ status: 409, code: 'MSG_CLASS_OVER_WARNING' });
    expect(err.details).toEqual({
      warn: 45, max: 55, classes: [{ className: '11A1', current: 45, after: 46 }],
    });

    // Nobody is promoted, nothing saved.
    expect(await snapshot()).toEqual(before);
    expect(await studyingCount(c11A1next)).toBe(45);
    expect(await enrollmentOf(source, c11A1next)).toBe(undefined);
  });
});
