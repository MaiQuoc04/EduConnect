// Report 5.1, sheet "students" (FE-02, AnhNT): transferStudent() – students.service.js, UTC001..UTC013. UC-10
// Transfer Student and its helper moveClassGroups, business-rules §4 / §6.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is
// rolled back. Converted from src/modules/students/transferStudent.test.js (node:test, small seed) on 11/12/2026:
// same 13 cases, same expected results (docs/testing-guide.md, sections 5-7, 10 and 11).
//
// 2026-2027 is the current year, 2027-2028 the next one; every test moves both years around CURRENT_DATE first, so
// the result does not depend on the day the suite runs.
//
// Seed-full accounts (small seed -> seed-full):
//   khanglm -> ducnkhs000426  HS000426, 10A1 2026-2027 STUDYING, exactly ONE parent (ph.hanglbg), already an active
//                             member of 10A1's GENERAL + STUDENT groups. One parent matters: UTC001 expects exactly
//                             that parent to leave 10A1's groups, and UTC004 expects a warning naming all three
//                             group types, which needs a parent to be joined as well.
//   hanttn  -> ph.hanglbg     its parent, already active in 10A1's GENERAL + PARENT groups.
//   tramlnb -> sondhhs000387  HS000387, 11D1 2026-2027, active in 11D1's groups.
//   gvph2   -> vutngv000006   the only Teacher + Parent of seed-full. It stands for "a member of the target class's
//                             GENERAL + PARENT groups that the transfer must leave untouched" (UTC001).
//   HS9014  -> hungddhs000428 HS000428, the student that was already transferred out of 10A1 (UTC002).
//   HS9013  -> quynhvtbhs000429 HS000429, the student that dropped out (UTC006).
//   HS9010  -> cuongvhhs000427 HS000427, the second child of the parent in 10A1 (UTC003 links it itself).
//   baopg (only its password hash, for the filler students) -> sm.binhnv.
//
// The small seed's extra classes and rows do not exist in seed-full (it holds 10A1..12D1 only, every class with all
// three groups and about 35 students), so they are built inside the test's transaction (guide section 11, step 5):
//   10A2 2026-2027: created with the grade and track of 10A1 and the three class groups, homeroom teacher
//     vutngv000006, which is also made an active member of its GENERAL and PARENT groups. The class starts empty, so
//     UTC001 can still compare the WHOLE roll of its groups afterwards and UTC011..UTC013 can fill it to exactly
//     45 / 55 students.
//   10A3 2026-2027: created without any class group (UTC004).
//   10A9 2026-2027: created soft-deleted (UTC007).
//   HS000428 gets its 10A1 enrollment closed as TRANSFERRED and a STUDYING one in 10A2 (UTC002).
//   HS000429 gets every enrollment set to DROPPED - every row, not only this year's, because the shared database
//     also enrolls 10A1 students in 2027-2028 (UTC006).
//   ph.hanglbg is linked to HS000387 of 11D1 and added to 11D1's GENERAL + PARENT groups: seed-full has no parent
//     with children in two classes, and UTC001 checks that the transfer leaves the other class's groups alone.
// UTC011..UTC013 also write the class size settings (class.warn_students 45, class.max_students 55) themselves.
import { beforeEach, describe, expect, test } from 'vitest';
import { rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { transferStudent } = await import('@src/modules/students/students.service.js');
const { pool } = await import('@src/config/db.js');

const STUDENT = 'HS000426'; // ducnkhs000426, the student being transferred
const STUDENT_USERNAME = 'ducnkhs000426';
const PARENT = 'ph.hanglbg'; // its only parent
const OTHER_CLASS_CHILD = 'HS000387'; // sondhhs000387, 11D1 - the parent's second child, linked in the fixture
const UNTOUCHED_MEMBER = 'vutngv000006'; // homeroom teacher of the created 10A2, member of its GENERAL + PARENT
const TRANSFERRED_STUDENT = 'HS000428';
const DROPPED_STUDENT = 'HS000429';
const SECOND_CHILD_10A1 = 'HS000427';

const studentIdOf = (code) => value('SELECT student_id FROM students WHERE student_code = $1', [code]);
const yearIdOf = (name) => value('SELECT school_year_id FROM school_years WHERE year_name = $1', [name]);
const classIdOf = (className, yearName) =>
  value(
    `SELECT c.class_id FROM classes c JOIN school_years y USING (school_year_id)
     WHERE c.class_name = $1 AND y.year_name = $2 AND c.deleted_at IS NULL`,
    [className, yearName],
  );
const deletedClassIdOf = (className, yearName) =>
  value(
    `SELECT c.class_id FROM classes c JOIN school_years y USING (school_year_id)
     WHERE c.class_name = $1 AND y.year_name = $2 AND c.deleted_at IS NOT NULL`,
    [className, yearName],
  );
const groupIdOf = (classId, type) =>
  value('SELECT group_id FROM groups WHERE class_id = $1 AND group_type = $2 AND deleted_at IS NULL', [classId, type]);
const parentIdOf = (username) =>
  value('SELECT p.parent_id FROM parents p JOIN users u USING (user_id) WHERE u.username = $1', [username]);
const isActive = (groupId, uid) =>
  value('SELECT COUNT(*) FROM group_members WHERE group_id = $1 AND user_id = $2 AND left_at IS NULL', [groupId, uid]);
const enrollmentOf = async (studentId, classId) =>
  (await pool.query(
    `SELECT enrollment_id, class_id, status, enrolled_at, left_at FROM class_enrollments
     WHERE student_id = $1 AND class_id = $2`,
    [studentId, classId],
  )).rows[0];
const studyingCount = (classId) =>
  value(`SELECT COUNT(*) FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`, [classId]);
const failure = (promise) => promise.then(() => null, (e) => e);

// 2026-2027 is the running year and 2027-2028 has not started, whatever the date (resolveSchoolYearId and
// lockOpenYear compare with CURRENT_DATE).
async function openCurrentYear() {
  // Both rows are locked first, in school_year_id order, then changed in one statement: test files running in parallel
  // on the same local database wait for each other instead of deadlocking.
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

// The classes and rows the small seed held as fixtures, rebuilt inside the test's transaction.
async function buildFixtures() {
  // A class of 2026-2027 with the grade and track of 10A1. `groups` are the class groups to create.
  const makeClass = async (name, { groups = [], homeroom = null, deleted = false } = {}) => {
    const classId = await value(
      `INSERT INTO classes (class_name, grade_level_id, school_year_id, track_id, homeroom_teacher_id, deleted_at)
       SELECT $1, c.grade_level_id, c.school_year_id, c.track_id,
              (SELECT t.teacher_id FROM teachers t JOIN users u USING (user_id) WHERE u.username = $2),
              CASE WHEN $3::boolean THEN NOW() END
       FROM classes c JOIN school_years y USING (school_year_id)
       WHERE c.class_name = '10A1' AND y.year_name = '2026-2027' AND c.deleted_at IS NULL
       RETURNING class_id`,
      [name, homeroom, deleted],
    );
    for (const type of groups) {
      await pool.query(
        `INSERT INTO groups (class_id, group_name, group_type, require_approval, created_by)
         VALUES ($1, $2, $3, TRUE, (SELECT user_id FROM users WHERE username = 'sm.binhnv'))`,
        [classId, type === 'GENERAL' ? name : `${name} – ${type === 'STUDENT' ? 'Học sinh' : 'Phụ huynh'}`, type],
      );
    }
    return classId;
  };
  const c10A2 = await makeClass('10A2', { groups: ['GENERAL', 'STUDENT', 'PARENT'], homeroom: UNTOUCHED_MEMBER });
  const c10A3 = await makeClass('10A3');
  const c10A9 = await makeClass('10A9', { deleted: true });
  const c10A1 = await classIdOf('10A1', '2026-2027');

  // The member of 10A2's GENERAL + PARENT groups that the transfer must leave untouched.
  for (const type of ['GENERAL', 'PARENT']) {
    await pool.query(
      `INSERT INTO group_members (group_id, user_id, joined_at)
       SELECT $1, u.user_id, NOW() FROM users u WHERE u.username = $2`,
      [await groupIdOf(c10A2, type), UNTOUCHED_MEMBER],
    );
  }
  // The student that was already transferred out of 10A1 into 10A2.
  await pool.query(
    `UPDATE class_enrollments ce SET status = 'TRANSFERRED', left_at = CURRENT_DATE - 7
     FROM students s WHERE s.student_id = ce.student_id AND s.student_code = $1 AND ce.class_id = $2`,
    [TRANSFERRED_STUDENT, c10A1],
  );
  await pool.query(
    `INSERT INTO class_enrollments (student_id, class_id, status, enrolled_at)
     SELECT s.student_id, $1, 'STUDYING', CURRENT_DATE - 7 FROM students s WHERE s.student_code = $2`,
    [c10A2, TRANSFERRED_STUDENT],
  );
  // The student that dropped out: every enrollment, because the shared database adds a 2027-2028 one.
  await pool.query(
    `UPDATE class_enrollments ce SET status = 'DROPPED', left_at = CURRENT_DATE
     FROM students s WHERE s.student_id = ce.student_id AND s.student_code = $1`,
    [DROPPED_STUDENT],
  );
  // The parent gets a second child in 11D1 and the groups of that class: seed-full has no parent with children in
  // two classes, and UTC001 checks that the other class's groups are left alone.
  const c11D1 = await classIdOf('11D1', '2026-2027');
  await pool.query(
    `INSERT INTO student_parents (student_id, parent_id, relationship_type)
     SELECT s.student_id, p.parent_id, 'MOTHER'
     FROM students s, parents p JOIN users u ON u.user_id = p.user_id
     WHERE s.student_code = $1 AND u.username = $2`,
    [OTHER_CLASS_CHILD, PARENT],
  );
  for (const type of ['GENERAL', 'PARENT']) {
    await pool.query(
      `INSERT INTO group_members (group_id, user_id, joined_at)
       SELECT $1, u.user_id, NOW() FROM users u WHERE u.username = $2`,
      [await groupIdOf(c11D1, type), PARENT],
    );
  }
  return { c10A2, c10A3, c10A9 };
}

// Class size settings in force for UTC011..UTC013 (warning 45, hard cap 55).
async function classSizeSettings(warn, max) {
  await pool.query(
    `INSERT INTO school_settings (setting_key, setting_value) VALUES ('class.warn_students', $1), ('class.max_students', $2)
     ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value`,
    [String(warn), String(max)],
  );
}

// New students STUDYING in the class until it has `target` STUDYING students.
async function fillClass(classId, target) {
  const missing = target - (await studyingCount(classId));
  await pool.query(
    `WITH u AS (
       INSERT INTO users (username, password_hash, full_name, status, must_change_password)
       SELECT 'utcfill' || n, (SELECT password_hash FROM users WHERE username = 'sm.binhnv'), 'Học Sinh Lấp Lớp ' || n,
              'ACTIVE', FALSE
       FROM generate_series(1, $1::int) AS n
       RETURNING user_id, username),
     s AS (
       INSERT INTO students (user_id, student_code, dob, gender)
       SELECT user_id, 'UTCFILL' || substr(username, 8), '2011-05-01', 'MALE' FROM u
       RETURNING student_id)
     INSERT INTO class_enrollments (student_id, class_id, status, enrolled_at)
     SELECT student_id, $2, 'STUDYING', NOW() FROM s`,
    [missing, classId],
  );
  expect(await studyingCount(classId)).toBe(target);
}

// What a refused transfer must leave unchanged: the student's enrollments, the target class roster and every
// group membership.
async function snapshot(studentId, classId) {
  const { rows: enrollments } = await pool.query(
    'SELECT enrollment_id, class_id, status, left_at FROM class_enrollments WHERE student_id = $1 ORDER BY enrollment_id',
    [studentId],
  );
  return {
    enrollments,
    enrollmentRows: await value('SELECT COUNT(*) FROM class_enrollments'),
    targetStudying: await studyingCount(classId),
    memberRows: await value('SELECT COUNT(*) FROM group_members'),
    activeMembers: await value('SELECT COUNT(*) FROM group_members WHERE left_at IS NULL'),
  };
}

const byUserAndGroup = (a, b) => a.userId - b.userId || a.groupId - b.groupId;

describe.skipIf(skipReason)('transferStudent() – students.service.js', () => {
  rollbackEachTest();

  let y26;
  let c10A1;
  let c10A2;
  let c10A3;
  let c10A9;
  let student; // { studentId, userId } – the student being transferred
  let parent; // its parent's user_id
  let g10A1; // { GENERAL, STUDENT, PARENT } group ids
  let g10A2;
  beforeEach(async () => {
    await openCurrentYear();
    ({ c10A2, c10A3, c10A9 } = await buildFixtures());
    y26 = await yearIdOf('2026-2027');
    c10A1 = await classIdOf('10A1', '2026-2027');
    student = { studentId: await studentIdOf(STUDENT), userId: await userId(STUDENT_USERNAME) };
    parent = await userId(PARENT);
    g10A1 = {};
    g10A2 = {};
    for (const type of ['GENERAL', 'STUDENT', 'PARENT']) {
      g10A1[type] = await groupIdOf(c10A1, type);
      g10A2[type] = await groupIdOf(c10A2, type);
    }
  });

  const groupRow = async (groupId, uid, memberType, extra = {}) => ({
    groupId,
    groupType: await value('SELECT group_type FROM groups WHERE group_id = $1', [groupId]),
    groupName: await value('SELECT group_name FROM groups WHERE group_id = $1', [groupId]),
    userId: uid,
    ...extra,
    memberType,
  });

  test('UTC001 transfer a student to a class of the same grade', async () => {
    const otherChild = await userId('sondhhs000387');
    const c11D1 = await classIdOf('11D1', '2026-2027');
    const g11D1 = { GENERAL: await groupIdOf(c11D1, 'GENERAL'), PARENT: await groupIdOf(c11D1, 'PARENT') };
    // Pre-condition of the TC: the homeroom teacher of 10A2 is already an active member of its GENERAL + PARENT.
    const untouched = await userId(UNTOUCHED_MEMBER);
    const untouchedRows = async () =>
      (await pool.query(
        `SELECT member_id, group_id, joined_at, left_at FROM group_members
         WHERE user_id = $1 AND group_id = ANY($2::bigint[]) ORDER BY group_id`,
        [untouched, [g10A2.GENERAL, g10A2.STUDENT, g10A2.PARENT]],
      )).rows;
    const untouchedBefore = await untouchedRows();
    expect(untouchedBefore.map((r) => [r.group_id, r.left_at])).toEqual(
      [[g10A2.GENERAL, null], [g10A2.PARENT, null]].sort((a, b) => a[0] - b[0]),
    );

    const result = await transferStudent(student.studentId, c10A2);

    // Enrollments: 10A1 closed as TRANSFERRED (row kept), a new STUDYING row in 10A2.
    const from = await enrollmentOf(student.studentId, c10A1);
    const to = await enrollmentOf(student.studentId, c10A2);
    expect(from.status).toBe('TRANSFERRED');
    expect(from.left_at).not.toBe(null);
    expect(to.status).toBe('STUDYING');
    expect(to.left_at).toBe(null);
    expect(result.fromEnrollment).toEqual({
      enrollmentId: from.enrollment_id, classId: c10A1, status: 'TRANSFERRED', leftAt: from.left_at, className: '10A1',
    });
    expect(result.toEnrollment).toEqual({
      enrollmentId: to.enrollment_id, classId: c10A2, status: 'STUDYING', enrolledAt: to.enrolled_at,
      reopened: false, className: '10A2',
    });
    expect(
      await value(
        `SELECT COUNT(*) FROM class_enrollments ce JOIN classes c USING (class_id)
         WHERE ce.student_id = $1 AND ce.status = 'STUDYING' AND c.school_year_id = $2`,
        [student.studentId, y26],
      ),
    ).toBe(1);

    // Groups of 10A1: the student leaves GENERAL + STUDENT, the parent leaves GENERAL + PARENT (rows kept, left_at set).
    for (const [g, uid] of [[g10A1.GENERAL, student.userId], [g10A1.STUDENT, student.userId],
      [g10A1.GENERAL, parent], [g10A1.PARENT, parent]]) {
      expect(await isActive(g, uid), `group ${g} user ${uid} still active`).toBe(0);
      expect(
        await value('SELECT COUNT(*) FROM group_members WHERE group_id = $1 AND user_id = $2 AND left_at IS NOT NULL', [g, uid]),
      ).toBe(1);
    }
    expect([...result.groupChanges.leftGroups].sort(byUserAndGroup)).toEqual([
      await groupRow(g10A1.GENERAL, student.userId, 'STUDENT'),
      await groupRow(g10A1.STUDENT, student.userId, 'STUDENT'),
      await groupRow(g10A1.GENERAL, parent, 'PARENT'),
      await groupRow(g10A1.PARENT, parent, 'PARENT'),
    ].sort(byUserAndGroup));
    // The parent keeps the groups of the other child's class.
    expect(await isActive(g11D1.GENERAL, parent)).toBe(1);
    expect(await isActive(g11D1.PARENT, parent)).toBe(1);
    expect(await isActive(g11D1.GENERAL, otherChild)).toBe(1);

    // Groups of 10A2: the student joins GENERAL + STUDENT, the parent joins GENERAL + PARENT.
    for (const [g, uid] of [[g10A2.GENERAL, student.userId], [g10A2.STUDENT, student.userId],
      [g10A2.GENERAL, parent], [g10A2.PARENT, parent]]) {
      expect(await isActive(g, uid), `group ${g} user ${uid} not joined`).toBe(1);
    }
    expect(result.groupChanges.joinedGroups).toEqual([
      await groupRow(g10A2.GENERAL, student.userId, 'STUDENT', { restored: false }),
      await groupRow(g10A2.STUDENT, student.userId, 'STUDENT', { restored: false }),
      await groupRow(g10A2.GENERAL, parent, 'PARENT', { restored: false }),
      await groupRow(g10A2.PARENT, parent, 'PARENT', { restored: false }),
    ].sort(byUserAndGroup));
    expect(result.warnings).toEqual([]);

    // The homeroom teacher stays in GENERAL + PARENT of 10A2, untouched (same rows, still active): after the transfer
    // the groups of 10A2 hold exactly the four new rows above plus its two, so GENERAL and PARENT have 3 and 2.
    expect(await untouchedRows()).toEqual(untouchedBefore);
    const { rows: members } = await pool.query(
      `SELECT gm.group_id AS "groupId", gm.user_id AS "userId" FROM group_members gm
       WHERE gm.group_id = ANY($1::bigint[]) AND gm.left_at IS NULL`,
      [[g10A2.GENERAL, g10A2.STUDENT, g10A2.PARENT]],
    );
    expect(members.sort(byUserAndGroup)).toEqual([
      { groupId: g10A2.GENERAL, userId: student.userId },
      { groupId: g10A2.STUDENT, userId: student.userId },
      { groupId: g10A2.GENERAL, userId: parent },
      { groupId: g10A2.PARENT, userId: parent },
      { groupId: g10A2.GENERAL, userId: untouched },
      { groupId: g10A2.PARENT, userId: untouched },
    ].sort(byUserAndGroup));
    expect(members.filter((m) => m.groupId === g10A2.GENERAL).length).toBe(3);
    expect(members.filter((m) => m.groupId === g10A2.PARENT).length).toBe(2);
  });

  test('UTC002 transfer back to a class left this year reopens the old enrollment', async () => {
    const moved = await studentIdOf(TRANSFERRED_STUDENT);
    const old10A1 = await enrollmentOf(moved, c10A1);
    expect(old10A1.status).toBe('TRANSFERRED');
    const rowsBefore = await value('SELECT COUNT(*) FROM class_enrollments WHERE student_id = $1', [moved]);

    const result = await transferStudent(moved, c10A1);

    const back = await enrollmentOf(moved, c10A1);
    expect(back.enrollment_id).toBe(old10A1.enrollment_id);
    expect(back.status).toBe('STUDYING');
    expect(back.left_at).toBe(null);
    expect((await enrollmentOf(moved, c10A2)).status).toBe('TRANSFERRED');
    // No new row: the same enrollment is used again (UNIQUE (student_id, class_id)).
    expect(await value('SELECT COUNT(*) FROM class_enrollments WHERE student_id = $1', [moved])).toBe(rowsBefore);
    expect(
      await value(
        `SELECT COUNT(*) FROM class_enrollments ce JOIN classes c USING (class_id)
         WHERE ce.student_id = $1 AND ce.status = 'STUDYING' AND c.school_year_id = $2`,
        [moved, y26],
      ),
    ).toBe(1);
    expect(result.toEnrollment).toEqual({
      enrollmentId: old10A1.enrollment_id, classId: c10A1, status: 'STUDYING', enrolledAt: old10A1.enrolled_at,
      reopened: true, className: '10A1',
    });
  });

  test('UTC003 a parent with another child in the old class stays in its groups', async () => {
    // Pre-condition of the TC: the parent is also the parent of another student STUDYING in 10A1.
    const sibling = await studentIdOf(SECOND_CHILD_10A1);
    await pool.query(
      `INSERT INTO student_parents (student_id, parent_id, relationship_type) VALUES ($1, $2, 'MOTHER')`,
      [sibling, await parentIdOf(PARENT)],
    );
    expect((await enrollmentOf(sibling, c10A1)).status).toBe('STUDYING');
    expect(await isActive(g10A1.PARENT, parent)).toBe(1);

    const result = await transferStudent(student.studentId, c10A2);

    expect((await enrollmentOf(student.studentId, c10A1)).status).toBe('TRANSFERRED');
    expect(await isActive(g10A1.GENERAL, student.userId)).toBe(0);
    expect(await isActive(g10A1.STUDENT, student.userId)).toBe(0);
    // The parent stays in 10A1 (the sibling still studies there) and also joins 10A2.
    expect(await isActive(g10A1.GENERAL, parent)).toBe(1);
    expect(await isActive(g10A1.PARENT, parent)).toBe(1);
    expect(await isActive(g10A2.GENERAL, parent)).toBe(1);
    expect(await isActive(g10A2.PARENT, parent)).toBe(1);
    expect(result.groupChanges.leftGroups.map((g) => g.userId).filter((uid) => uid === parent)).toEqual([]);
  });

  test('UTC004 transfer to a class without class groups', async () => {
    expect(await value('SELECT COUNT(*) FROM groups WHERE class_id = $1', [c10A3])).toBe(0);
    const memberRowsBefore = await value('SELECT COUNT(*) FROM group_members');

    const result = await transferStudent(student.studentId, c10A3);

    // Transfer saved.
    expect((await enrollmentOf(student.studentId, c10A1)).status).toBe('TRANSFERRED');
    expect((await enrollmentOf(student.studentId, c10A3)).status).toBe('STUDYING');
    // Nobody added to a group: no new group_members row, and neither the student nor the parent is in a 10A3 group.
    expect(await value('SELECT COUNT(*) FROM group_members')).toBe(memberRowsBefore);
    expect(
      await value(`SELECT COUNT(*) FROM group_members gm JOIN groups g USING (group_id) WHERE g.class_id = $1`, [c10A3]),
    ).toBe(0);
    expect(result.groupChanges.joinedGroups).toEqual([]);
    expect(result.warnings).toEqual([{
      code: 'WARN_CLASS_HAS_NO_GROUPS',
      message: 'The class has no class groups yet; nobody was added to or removed from a group.',
      details: { missingGroupTypes: ['GENERAL', 'STUDENT', 'PARENT'] },
    }]);
  });

  test('UTC005 a student that does not exist', async () => {
    expect(await value('SELECT COUNT(*) FROM students WHERE student_id = 999999')).toBe(0);
    const before = await value('SELECT COUNT(*) FROM class_enrollments');

    const err = await failure(transferStudent(999999, c10A2));
    expect(err).toMatchObject({ status: 404, code: 'MSG_STUDENT_NOT_FOUND', message: 'The student does not exist.' });

    expect(await value('SELECT COUNT(*) FROM class_enrollments')).toBe(before);
  });

  test('UTC006 a student who dropped out has no STUDYING enrollment', async () => {
    const dropped = await studentIdOf(DROPPED_STUDENT);
    expect((await enrollmentOf(dropped, c10A1)).status).toBe('DROPPED');
    const before = await snapshot(dropped, c10A2);

    await expect(transferStudent(dropped, c10A2))
      .rejects.toMatchObject({ status: 400, code: 'MSG_NO_ACTIVE_ENROLLMENT' });

    expect(await snapshot(dropped, c10A2)).toEqual(before);
  });

  test('UTC007 a soft-deleted target class', async () => {
    expect(await deletedClassIdOf('10A9', '2026-2027')).toBe(c10A9);
    const before = await snapshot(student.studentId, c10A9);

    const err = await failure(transferStudent(student.studentId, c10A9));
    expect(err).toMatchObject({ status: 400, code: 'MSG_CLASS_NOT_FOUND', message: 'The class does not exist.' });

    expect(await snapshot(student.studentId, c10A9)).toEqual(before);
  });

  test('UTC008 the class the student already studies in', async () => {
    const before = await snapshot(student.studentId, c10A1);

    await expect(transferStudent(student.studentId, c10A1))
      .rejects.toMatchObject({ status: 400, code: 'MSG_TRANSFER_SAME_CLASS' });

    expect(await snapshot(student.studentId, c10A1)).toEqual(before);
  });

  test('UTC009 a class of another school year', async () => {
    const c11A1next = await classIdOf('11A1', '2027-2028');
    const before = await snapshot(student.studentId, c11A1next);

    await expect(transferStudent(student.studentId, c11A1next))
      .rejects.toMatchObject({ status: 400, code: 'MSG_TRANSFER_DIFFERENT_YEAR' });

    expect(await snapshot(student.studentId, c11A1next)).toEqual(before);
  });

  test('UTC010 a class of another grade level', async () => {
    const c11D1 = await classIdOf('11D1', '2026-2027');
    const before = await snapshot(student.studentId, c11D1);

    const err = await failure(transferStudent(student.studentId, c11D1));
    expect(err).toMatchObject({ status: 400, code: 'MSG_TRANSFER_DIFFERENT_GRADE_LEVEL' });
    expect(err.details).toEqual({ currentGradeLevel: '10', targetGradeLevel: '11' });

    expect(await snapshot(student.studentId, c11D1)).toEqual(before);
  });

  test('UTC011 a class at the recommended size, without the confirmation', async () => {
    await classSizeSettings(45, 55);
    await fillClass(c10A2, 45);
    const before = await snapshot(student.studentId, c10A2);

    const err = await failure(transferStudent(student.studentId, c10A2));
    expect(err).toMatchObject({ status: 409, code: 'MSG_CLASS_OVER_WARNING' });
    expect(err.details).toEqual({
      warn: 45, max: 55, classes: [{ className: '10A2', current: 45, after: 46 }],
    });

    // Nothing saved.
    expect(await snapshot(student.studentId, c10A2)).toEqual(before);
    expect(await studyingCount(c10A2)).toBe(45);
  });

  test('UTC012 a class at the recommended size, with the confirmation', async () => {
    await classSizeSettings(45, 55);
    await fillClass(c10A2, 45);

    const result = await transferStudent(student.studentId, c10A2, { confirmOverWarning: true });

    expect(await studyingCount(c10A2)).toBe(46);
    expect((await enrollmentOf(student.studentId, c10A2)).status).toBe('STUDYING');
    expect((await enrollmentOf(student.studentId, c10A1)).status).toBe('TRANSFERRED');
    expect(result.toEnrollment.className).toBe('10A2');
  });

  test('UTC013 a full class, even with the confirmation', async () => {
    await classSizeSettings(45, 55);
    await fillClass(c10A2, 55);
    const before = await snapshot(student.studentId, c10A2);

    const err = await failure(transferStudent(student.studentId, c10A2, { confirmOverWarning: true }));
    expect(err).toMatchObject({ status: 409, code: 'MSG_CLASS_FULL' });
    expect(err.details).toEqual({ max: 55, current: 55, adding: 1, classId: c10A2, className: '10A2' });

    // Nothing saved.
    expect(await snapshot(student.studentId, c10A2)).toEqual(before);
    expect(await studyingCount(c10A2)).toBe(55);
  });
});
