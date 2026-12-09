// Unit tests of UC-10 Transfer Student (transferStudent and its helper moveClassGroups), AnhNT 10/12/2026,
// business-rules §4 / §6. Test cases: docs/testcases-5.1-phan-cua-Anh.md, sheet students, "transferStudent()",
// UTC001..UTC013 (one it() per row, named by its UTC code).
// Needs the local test database (src/testing/localDb.js, node scripts/dev-local-db.js with its fixtures).
//
// Data used (2026-2027 = the current year, 2027-2028 = the next one; every test moves both years around CURRENT_DATE
// first, so the result does not depend on the day the suite runs):
//   10A1 2026-2027: khanglm (HS2602, parent hanttn) STUDYING, in GENERAL + STUDENT; hanttn in GENERAL + PARENT.
//     hanttn is also the parent of tramlnb (HS2501), 11D1 2026-2027.
//     HS9010 STUDYING in 10A1 (UTC003 links it to hanttn inside the test: the seed has no parent with two children
//     in 10A1 except gvph4 – HS9006 / HS9007 –, but the TC's input is HS2602, so the TC's own data is built).
//     HS9013 DROPPED from 10A1. HS9014 TRANSFERRED 10A1 -> 10A2 (STUDYING in 10A2), parent gvph2.
//   10A2 2026-2027: 3 class groups (GENERAL, STUDENT, PARENT); gvph2 (its homeroom teacher, parent of HS9014) is an
//     active member of GENERAL and PARENT (UTC001 checks that the transfer leaves those rows untouched).
//   10A3 2026-2027: no class group. 10A9 2026-2027: soft-deleted. 11D1 2026-2027: grade 11.
//   11A1 2027-2028: another school year.
//   UTC011..UTC013: the class size settings (class.warn_students 45, class.max_students 55) and the students that fill
//   10A2 up to 45 / 55 are inserted by the test itself.
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { appError, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

const { transferStudent } = await import('./students.service.js');
const { pool } = await import('../../config/db.js');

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
       SELECT 'utcfill' || n, (SELECT password_hash FROM users WHERE username = 'baopg'), 'Học Sinh Lấp Lớp ' || n,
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
  assert.equal(await studyingCount(classId), target);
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

describe('transferStudent', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  let y26;
  let c10A1;
  let c10A2;
  let khang; // { studentId, userId }
  let hanttn;
  let g10A1; // { GENERAL, STUDENT, PARENT } group ids
  let g10A2;
  beforeEach(async () => {
    y26 = await yearIdOf('2026-2027');
    c10A1 = await classIdOf('10A1', '2026-2027');
    c10A2 = await classIdOf('10A2', '2026-2027');
    khang = { studentId: await studentIdOf('HS2602'), userId: await userId('khanglm') };
    hanttn = await userId('hanttn');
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

  it('UTC001 transfer a student to a class of the same grade', async () => {
    await openCurrentYear();
    const tram = await userId('tramlnb');
    const c11D1 = await classIdOf('11D1', '2026-2027');
    const g11D1 = { GENERAL: await groupIdOf(c11D1, 'GENERAL'), PARENT: await groupIdOf(c11D1, 'PARENT') };
    // Pre-condition of the TC: gvph2 (homeroom teacher of 10A2, parent of HS9014) is already an active member of
    // GENERAL + PARENT of 10A2.
    const gvph2 = await userId('gvph2');
    const gvph2Rows = async () =>
      (await pool.query(
        `SELECT member_id, group_id, joined_at, left_at FROM group_members
         WHERE user_id = $1 AND group_id = ANY($2::bigint[]) ORDER BY group_id`,
        [gvph2, [g10A2.GENERAL, g10A2.STUDENT, g10A2.PARENT]],
      )).rows;
    const gvph2Before = await gvph2Rows();
    assert.deepEqual(gvph2Before.map((r) => [r.group_id, r.left_at]), [[g10A2.GENERAL, null], [g10A2.PARENT, null]]
      .sort((a, b) => a[0] - b[0]));

    const result = await transferStudent(khang.studentId, c10A2);

    // Enrollments: 10A1 closed as TRANSFERRED (row kept), a new STUDYING row in 10A2.
    const from = await enrollmentOf(khang.studentId, c10A1);
    const to = await enrollmentOf(khang.studentId, c10A2);
    assert.equal(from.status, 'TRANSFERRED');
    assert.notEqual(from.left_at, null);
    assert.equal(to.status, 'STUDYING');
    assert.equal(to.left_at, null);
    assert.deepEqual(result.fromEnrollment, {
      enrollmentId: from.enrollment_id, classId: c10A1, status: 'TRANSFERRED', leftAt: from.left_at, className: '10A1',
    });
    assert.deepEqual(result.toEnrollment, {
      enrollmentId: to.enrollment_id, classId: c10A2, status: 'STUDYING', enrolledAt: to.enrolled_at,
      reopened: false, className: '10A2',
    });
    assert.equal(
      await value(
        `SELECT COUNT(*) FROM class_enrollments ce JOIN classes c USING (class_id)
         WHERE ce.student_id = $1 AND ce.status = 'STUDYING' AND c.school_year_id = $2`,
        [khang.studentId, y26],
      ),
      1,
    );

    // Groups of 10A1: khanglm leaves GENERAL + STUDENT, hanttn leaves GENERAL + PARENT (rows kept, left_at set).
    for (const [g, uid] of [[g10A1.GENERAL, khang.userId], [g10A1.STUDENT, khang.userId],
      [g10A1.GENERAL, hanttn], [g10A1.PARENT, hanttn]]) {
      assert.equal(await isActive(g, uid), 0, `group ${g} user ${uid} still active`);
      assert.equal(
        await value('SELECT COUNT(*) FROM group_members WHERE group_id = $1 AND user_id = $2 AND left_at IS NOT NULL', [g, uid]),
        1,
      );
    }
    assert.deepEqual([...result.groupChanges.leftGroups].sort(byUserAndGroup), [
      await groupRow(g10A1.GENERAL, khang.userId, 'STUDENT'),
      await groupRow(g10A1.STUDENT, khang.userId, 'STUDENT'),
      await groupRow(g10A1.GENERAL, hanttn, 'PARENT'),
      await groupRow(g10A1.PARENT, hanttn, 'PARENT'),
    ].sort(byUserAndGroup));
    // hanttn keeps the groups of tramlnb's class.
    assert.equal(await isActive(g11D1.GENERAL, hanttn), 1);
    assert.equal(await isActive(g11D1.PARENT, hanttn), 1);
    assert.equal(await isActive(g11D1.GENERAL, tram), 1);

    // Groups of 10A2: khanglm joins GENERAL + STUDENT, hanttn joins GENERAL + PARENT.
    for (const [g, uid] of [[g10A2.GENERAL, khang.userId], [g10A2.STUDENT, khang.userId],
      [g10A2.GENERAL, hanttn], [g10A2.PARENT, hanttn]]) {
      assert.equal(await isActive(g, uid), 1, `group ${g} user ${uid} not joined`);
    }
    assert.deepEqual(result.groupChanges.joinedGroups, [
      await groupRow(g10A2.GENERAL, khang.userId, 'STUDENT', { restored: false }),
      await groupRow(g10A2.STUDENT, khang.userId, 'STUDENT', { restored: false }),
      await groupRow(g10A2.GENERAL, hanttn, 'PARENT', { restored: false }),
      await groupRow(g10A2.PARENT, hanttn, 'PARENT', { restored: false }),
    ].sort(byUserAndGroup));
    assert.deepEqual(result.warnings, []);

    // gvph2 stays in GENERAL + PARENT of 10A2, untouched (same rows, still active): after the transfer the groups of
    // 10A2 hold exactly the four new rows above plus gvph2's two, so GENERAL and PARENT have 3 active members each.
    assert.deepEqual(await gvph2Rows(), gvph2Before);
    const { rows: members } = await pool.query(
      `SELECT gm.group_id AS "groupId", gm.user_id AS "userId" FROM group_members gm
       WHERE gm.group_id = ANY($1::bigint[]) AND gm.left_at IS NULL`,
      [[g10A2.GENERAL, g10A2.STUDENT, g10A2.PARENT]],
    );
    assert.deepEqual(members.sort(byUserAndGroup), [
      { groupId: g10A2.GENERAL, userId: khang.userId },
      { groupId: g10A2.STUDENT, userId: khang.userId },
      { groupId: g10A2.GENERAL, userId: hanttn },
      { groupId: g10A2.PARENT, userId: hanttn },
      { groupId: g10A2.GENERAL, userId: gvph2 },
      { groupId: g10A2.PARENT, userId: gvph2 },
    ].sort(byUserAndGroup));
    assert.equal(members.filter((m) => m.groupId === g10A2.GENERAL).length, 3);
    assert.equal(members.filter((m) => m.groupId === g10A2.PARENT).length, 2);
  });

  it('UTC002 transfer back to a class left this year reopens the old enrollment', async () => {
    await openCurrentYear();
    const hs14 = await studentIdOf('HS9014');
    const old10A1 = await enrollmentOf(hs14, c10A1);
    assert.equal(old10A1.status, 'TRANSFERRED');
    const rowsBefore = await value('SELECT COUNT(*) FROM class_enrollments WHERE student_id = $1', [hs14]);

    const result = await transferStudent(hs14, c10A1);

    const back = await enrollmentOf(hs14, c10A1);
    assert.equal(back.enrollment_id, old10A1.enrollment_id);
    assert.equal(back.status, 'STUDYING');
    assert.equal(back.left_at, null);
    assert.equal((await enrollmentOf(hs14, c10A2)).status, 'TRANSFERRED');
    // No new row: the same enrollment is used again (UNIQUE (student_id, class_id)).
    assert.equal(await value('SELECT COUNT(*) FROM class_enrollments WHERE student_id = $1', [hs14]), rowsBefore);
    assert.equal(
      await value(
        `SELECT COUNT(*) FROM class_enrollments ce JOIN classes c USING (class_id)
         WHERE ce.student_id = $1 AND ce.status = 'STUDYING' AND c.school_year_id = $2`,
        [hs14, y26],
      ),
      1,
    );
    assert.deepEqual(result.toEnrollment, {
      enrollmentId: old10A1.enrollment_id, classId: c10A1, status: 'STUDYING', enrolledAt: old10A1.enrolled_at,
      reopened: true, className: '10A1',
    });
  });

  it('UTC003 a parent with another child in the old class stays in its groups', async () => {
    await openCurrentYear();
    // Pre-condition of the TC: hanttn is also the parent of hs10 (HS9010), STUDYING in 10A1.
    const hs10 = await studentIdOf('HS9010');
    await pool.query(
      `INSERT INTO student_parents (student_id, parent_id, relationship_type) VALUES ($1, $2, 'MOTHER')`,
      [hs10, await parentIdOf('hanttn')],
    );
    assert.equal((await enrollmentOf(hs10, c10A1)).status, 'STUDYING');
    assert.equal(await isActive(g10A1.PARENT, hanttn), 1);

    const result = await transferStudent(khang.studentId, c10A2);

    assert.equal((await enrollmentOf(khang.studentId, c10A1)).status, 'TRANSFERRED');
    assert.equal(await isActive(g10A1.GENERAL, khang.userId), 0);
    assert.equal(await isActive(g10A1.STUDENT, khang.userId), 0);
    // hanttn stays in 10A1 (HS9010 still studies there) and also joins 10A2.
    assert.equal(await isActive(g10A1.GENERAL, hanttn), 1);
    assert.equal(await isActive(g10A1.PARENT, hanttn), 1);
    assert.equal(await isActive(g10A2.GENERAL, hanttn), 1);
    assert.equal(await isActive(g10A2.PARENT, hanttn), 1);
    assert.deepEqual(
      result.groupChanges.leftGroups.map((g) => g.userId).filter((uid) => uid === hanttn),
      [],
    );
  });

  it('UTC004 transfer to a class without class groups', async () => {
    await openCurrentYear();
    const c10A3 = await classIdOf('10A3', '2026-2027');
    assert.equal(await value('SELECT COUNT(*) FROM groups WHERE class_id = $1', [c10A3]), 0);
    const memberRowsBefore = await value('SELECT COUNT(*) FROM group_members');

    const result = await transferStudent(khang.studentId, c10A3);

    // Transfer saved.
    assert.equal((await enrollmentOf(khang.studentId, c10A1)).status, 'TRANSFERRED');
    assert.equal((await enrollmentOf(khang.studentId, c10A3)).status, 'STUDYING');
    // Nobody added to a group: no new group_members row, and neither khanglm nor hanttn is in a 10A3 group.
    assert.equal(await value('SELECT COUNT(*) FROM group_members'), memberRowsBefore);
    assert.equal(
      await value(
        `SELECT COUNT(*) FROM group_members gm JOIN groups g USING (group_id) WHERE g.class_id = $1`,
        [c10A3],
      ),
      0,
    );
    assert.deepEqual(result.groupChanges.joinedGroups, []);
    assert.deepEqual(result.warnings, [{
      code: 'WARN_CLASS_HAS_NO_GROUPS',
      message: 'The class has no class groups yet; nobody was added to or removed from a group.',
      details: { missingGroupTypes: ['GENERAL', 'STUDENT', 'PARENT'] },
    }]);
  });

  it('UTC005 a student that does not exist', async () => {
    await openCurrentYear();
    assert.equal(await value('SELECT COUNT(*) FROM students WHERE student_id = 999999'), 0);
    const before = await value('SELECT COUNT(*) FROM class_enrollments');

    await assert.rejects(transferStudent(999999, c10A2), appError(404, 'MSG_STUDENT_NOT_FOUND'));
    await assert.rejects(transferStudent(999999, c10A2), { message: 'The student does not exist.' });

    assert.equal(await value('SELECT COUNT(*) FROM class_enrollments'), before);
  });

  it('UTC006 a student who dropped out has no STUDYING enrollment', async () => {
    await openCurrentYear();
    const hs13 = await studentIdOf('HS9013');
    assert.equal((await enrollmentOf(hs13, c10A1)).status, 'DROPPED');
    const before = await snapshot(hs13, c10A2);

    await assert.rejects(transferStudent(hs13, c10A2), appError(400, 'MSG_NO_ACTIVE_ENROLLMENT'));

    assert.deepEqual(await snapshot(hs13, c10A2), before);
  });

  it('UTC007 a soft-deleted target class', async () => {
    await openCurrentYear();
    const c10A9 = await deletedClassIdOf('10A9', '2026-2027');
    const before = await snapshot(khang.studentId, c10A9);

    await assert.rejects(transferStudent(khang.studentId, c10A9), appError(400, 'MSG_CLASS_NOT_FOUND'));
    await assert.rejects(transferStudent(khang.studentId, c10A9), { message: 'The class does not exist.' });

    assert.deepEqual(await snapshot(khang.studentId, c10A9), before);
  });

  it('UTC008 the class the student already studies in', async () => {
    await openCurrentYear();
    const before = await snapshot(khang.studentId, c10A1);

    await assert.rejects(transferStudent(khang.studentId, c10A1), appError(400, 'MSG_TRANSFER_SAME_CLASS'));

    assert.deepEqual(await snapshot(khang.studentId, c10A1), before);
  });

  it('UTC009 a class of another school year', async () => {
    await openCurrentYear();
    const c11A1next = await classIdOf('11A1', '2027-2028');
    const before = await snapshot(khang.studentId, c11A1next);

    await assert.rejects(transferStudent(khang.studentId, c11A1next), appError(400, 'MSG_TRANSFER_DIFFERENT_YEAR'));

    assert.deepEqual(await snapshot(khang.studentId, c11A1next), before);
  });

  it('UTC010 a class of another grade level', async () => {
    await openCurrentYear();
    const c11D1 = await classIdOf('11D1', '2026-2027');
    const before = await snapshot(khang.studentId, c11D1);

    await assert.rejects(
      transferStudent(khang.studentId, c11D1),
      appError(400, 'MSG_TRANSFER_DIFFERENT_GRADE_LEVEL', { currentGradeLevel: '10', targetGradeLevel: '11' }),
    );

    assert.deepEqual(await snapshot(khang.studentId, c11D1), before);
  });

  it('UTC011 a class at the recommended size, without the confirmation', async () => {
    await openCurrentYear();
    await classSizeSettings(45, 55);
    await fillClass(c10A2, 45);
    const before = await snapshot(khang.studentId, c10A2);

    await assert.rejects(
      transferStudent(khang.studentId, c10A2),
      appError(409, 'MSG_CLASS_OVER_WARNING', {
        warn: 45, max: 55, classes: [{ className: '10A2', current: 45, after: 46 }],
      }),
    );

    // Nothing saved.
    assert.deepEqual(await snapshot(khang.studentId, c10A2), before);
    assert.equal(await studyingCount(c10A2), 45);
  });

  it('UTC012 a class at the recommended size, with the confirmation', async () => {
    await openCurrentYear();
    await classSizeSettings(45, 55);
    await fillClass(c10A2, 45);

    const result = await transferStudent(khang.studentId, c10A2, { confirmOverWarning: true });

    assert.equal(await studyingCount(c10A2), 46);
    assert.equal((await enrollmentOf(khang.studentId, c10A2)).status, 'STUDYING');
    assert.equal((await enrollmentOf(khang.studentId, c10A1)).status, 'TRANSFERRED');
    assert.equal(result.toEnrollment.className, '10A2');
  });

  it('UTC013 a full class, even with the confirmation', async () => {
    await openCurrentYear();
    await classSizeSettings(45, 55);
    await fillClass(c10A2, 55);
    const before = await snapshot(khang.studentId, c10A2);

    await assert.rejects(
      transferStudent(khang.studentId, c10A2, { confirmOverWarning: true }),
      appError(409, 'MSG_CLASS_FULL', { max: 55, current: 55, adding: 1, classId: c10A2, className: '10A2' }),
    );

    // Nothing saved.
    assert.deepEqual(await snapshot(khang.studentId, c10A2), before);
    assert.equal(await studyingCount(c10A2), 55);
  });
});
