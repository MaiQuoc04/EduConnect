// Report 5.1, sheet "students" (FE-02, AnhNT): linkParent() – students.service.js, UTC025..UTC033. UC-13 Link
// Parent-Student and the helpers it calls (lockStudent, saveParentLinks, activeClassesOfStudents, joinClassGroups,
// classGroupWarnings), business-rules §3 / §4. linkParent is not logged (business-rules §13): no lastLog check.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is
// rolled back. Converted from src/modules/students/linkParent.test.js (node:test, small seed) on 11/12/2026: same 9
// cases, same expected results (docs/testing-guide.md, sections 5-7, 10 and 11).
//
// parentId is parents.parent_id (not users.user_id): looked up with parentIdOf(username).
// 2026-2027 is the current year; every test moves it around CURRENT_DATE first, since activeClassesOfStudents keeps
// only classes whose school year has not ended.
//
// The small seed carried five FIXTURES for this file that seed-full does not have at all, so each is built inside
// the test's transaction (guide section 11, step 5), on real seed-full accounts. Checked against the whole sample
// data: no 10A1 student has zero parents, none of the 36 classes is without class groups, and no parents row belongs
// to an account without the PARENT role.
//   phthu1  -> ph.ngantn, with its one link AND its group_members rows deleted: a parent account with no child that
//              is in no class group (UTC027 counts its group rows, and UTC025 expects it to join 10A1's groups as
//              brand-new rows). Its child lydths000430 is not used by this file.
//   hs10    -> chauhqhs000423 (HS000423), 10A1 STUDYING, with its one link deleted: a student with no parent.
//   khanglm -> ducnkhs000426 (HS000426), 10A1, one parent - taken as it is.
//   baopg   -> tientdhs000421 (HS000421), 10A1, two parents (ph.trungtk1, ph.hangtq) - taken as it is.
//   hs13    -> cuongvhhs000427 (HS000427), with every enrollment set to DROPPED and its link deleted: a student who
//              dropped out, in no class, with no parent. Every enrollment row is changed, not only this year's,
//              because the shared database also enrolls 10A1 students in 2027-2028.
//   10A3 + hs16 -> a class named 10A3 is created in 2026-2027 (grade 10, the track of 10A1, no homeroom teacher) with
//              no class group, and oanhlths000563 (HS000563, one of the four students seed-full leaves unassigned) is
//              enrolled in it as STUDYING, with its link deleted.
//   maitt   -> vutngv000006 (the only Teacher + Parent of seed-full), with its PARENT user_role deleted: a parents
//              row whose account has no PARENT role.
import { beforeEach, describe, expect, test } from 'vitest';
import { rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { linkParent, MAX_PARENTS_PER_STUDENT, RELATIONSHIP_TYPES } = await import('@src/modules/students/students.service.js');
const { pool } = await import('@src/config/db.js');

const PARENT_NO_CHILD = 'ph.ngantn';
const STUDENT_NO_PARENT = 'HS000423';
const STUDENT_ONE_PARENT = 'HS000426';
const STUDENT_TWO_PARENTS = 'HS000421';
const PARENT_OF_TWO = 'ph.trungtk1'; // one of the two parents of HS000421
const DROPPED_STUDENT = 'HS000427';
const UNASSIGNED_STUDENT = 'HS000563';
const TEACHER_WITH_PARENT_ROW = 'vutngv000006';

const studentIdOf = (code) => value('SELECT student_id FROM students WHERE student_code = $1', [code]);
const classIdOf = (className, yearName) =>
  value(
    `SELECT c.class_id FROM classes c JOIN school_years y USING (school_year_id)
     WHERE c.class_name = $1 AND y.year_name = $2 AND c.deleted_at IS NULL`,
    [className, yearName],
  );
const groupIdOf = (classId, type) =>
  value('SELECT group_id FROM groups WHERE class_id = $1 AND group_type = $2 AND deleted_at IS NULL', [classId, type]);
const parentIdOf = (username) =>
  value('SELECT p.parent_id FROM parents p JOIN users u USING (user_id) WHERE u.username = $1', [username]);
const isActive = (groupId, uid) =>
  value('SELECT COUNT(*) FROM group_members WHERE group_id = $1 AND user_id = $2 AND left_at IS NULL', [groupId, uid]);
const linksOf = async (studentId) =>
  (await pool.query(
    `SELECT parent_id AS "parentId", relationship_type AS "relationshipType" FROM student_parents
     WHERE student_id = $1 ORDER BY linked_at, parent_id`,
    [studentId],
  )).rows;
// A relationship type of the TC, checked against the exported list.
const rel = (type) => {
  expect(RELATIONSHIP_TYPES.includes(type)).toBe(true);
  return type;
};
const failure = (promise) => promise.then(() => null, (e) => e);

// 2026-2027 is the running year whatever the date (activeClassesOfStudents and getStudentParents compare with
// CURRENT_DATE); 2027-2028 has not started.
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

// The five fixtures of this file, inside the test's transaction. Everything here is rolled back.
async function buildFixtures() {
  const unlinkParent = (username) =>
    pool.query(
      `DELETE FROM student_parents sp USING parents p JOIN users u ON u.user_id = p.user_id
       WHERE sp.parent_id = p.parent_id AND u.username = $1`,
      [username],
    );
  const unlinkStudent = (code) =>
    pool.query(
      `DELETE FROM student_parents sp USING students s
       WHERE s.student_id = sp.student_id AND s.student_code = $1`,
      [code],
    );
  // A parent account with no child, in no class group.
  await unlinkParent(PARENT_NO_CHILD);
  await pool.query(
    `DELETE FROM group_members gm USING users u WHERE u.user_id = gm.user_id AND u.username = $1`,
    [PARENT_NO_CHILD],
  );
  // A student of 10A1 with no parent.
  await unlinkStudent(STUDENT_NO_PARENT);
  // A student who dropped out, in no class, with no parent.
  await unlinkStudent(DROPPED_STUDENT);
  await pool.query(
    `UPDATE class_enrollments ce SET status = 'DROPPED', left_at = CURRENT_DATE
     FROM students s WHERE s.student_id = ce.student_id AND s.student_code = $1`,
    [DROPPED_STUDENT],
  );
  // A class with no class group, and a student studying in it.
  const c10A3 = await value(
    `INSERT INTO classes (class_name, grade_level_id, school_year_id, track_id, homeroom_teacher_id)
     SELECT '10A3', c.grade_level_id, c.school_year_id, c.track_id, NULL
     FROM classes c JOIN school_years y USING (school_year_id)
     WHERE c.class_name = '10A1' AND y.year_name = '2026-2027' AND c.deleted_at IS NULL
     RETURNING class_id`,
  );
  await unlinkStudent(UNASSIGNED_STUDENT);
  await pool.query(
    `INSERT INTO class_enrollments (student_id, class_id, status, enrolled_at)
     SELECT s.student_id, $1, 'STUDYING', CURRENT_DATE FROM students s WHERE s.student_code = $2`,
    [c10A3, UNASSIGNED_STUDENT],
  );
  // A parents row whose account has no PARENT role.
  await pool.query(
    `DELETE FROM user_roles ur USING users u, roles r
     WHERE ur.user_id = u.user_id AND ur.role_id = r.role_id AND u.username = $1 AND r.role_code = 'PARENT'`,
    [TEACHER_WITH_PARENT_ROW],
  );
  return { c10A3 };
}

// What a refused link (or a link that changes no group) must leave unchanged.
async function groupSnapshot() {
  return {
    memberRows: await value('SELECT COUNT(*) FROM group_members'),
    activeMembers: await value('SELECT COUNT(*) FROM group_members WHERE left_at IS NULL'),
  };
}
async function snapshot(studentId) {
  return {
    links: await linksOf(studentId),
    linkRows: await value('SELECT COUNT(*) FROM student_parents'),
    ...(await groupSnapshot()),
  };
}

describe.skipIf(skipReason)('linkParent() – students.service.js', () => {
  rollbackEachTest();

  let c10A1;
  let c10A3;
  let g10A1; // { GENERAL, STUDENT, PARENT } group ids
  let noChild; // { parentId, userId } – the parent with no child
  beforeEach(async () => {
    await openCurrentYear();
    ({ c10A3 } = await buildFixtures());
    c10A1 = await classIdOf('10A1', '2026-2027');
    g10A1 = {};
    for (const type of ['GENERAL', 'STUDENT', 'PARENT']) g10A1[type] = await groupIdOf(c10A1, type);
    noChild = { parentId: await parentIdOf(PARENT_NO_CHILD), userId: await userId(PARENT_NO_CHILD) };
  });

  test('UTC025 link a parent to a student without parents', async () => {
    const student = await studentIdOf(STUDENT_NO_PARENT);
    expect(await linksOf(student)).toEqual([]);
    expect(await value('SELECT COUNT(*) FROM student_parents WHERE parent_id = $1', [noChild.parentId])).toBe(0);

    const result = await linkParent(student, noChild.parentId, rel('GUARDIAN'));

    // student_parents: one new link.
    expect(await linksOf(student)).toEqual([{ parentId: noChild.parentId, relationshipType: 'GUARDIAN' }]);
    expect(result.parents.map((p) => ({ parentId: p.parentId, relationshipType: p.relationshipType })))
      .toEqual([{ parentId: noChild.parentId, relationshipType: 'GUARDIAN' }]);
    expect(result.canLinkMore).toBe(true);
    expect(result.warnings).toEqual([]);
    // group_members: the parent joins GENERAL + PARENT of 10A1 (new rows, never there before), not STUDENT.
    for (const g of [g10A1.GENERAL, g10A1.PARENT]) {
      expect(await isActive(g, noChild.userId), `group ${g}`).toBe(1);
      expect(await value('SELECT COUNT(*) FROM group_members WHERE group_id = $1 AND user_id = $2', [g, noChild.userId])).toBe(1);
    }
    expect(await isActive(g10A1.STUDENT, noChild.userId)).toBe(0);
  });

  test('UTC026 the second parent is the last one allowed', async () => {
    const student = await studentIdOf(STUDENT_ONE_PARENT);
    const existing = (await linksOf(student)).map((l) => l.parentId);
    expect(existing.length).toBe(1);

    const result = await linkParent(student, noChild.parentId, rel('FATHER'));

    const links = await linksOf(student);
    expect(links.length).toBe(MAX_PARENTS_PER_STUDENT);
    expect(links.map((l) => l.parentId).sort((a, b) => a - b)).toEqual([...existing, noChild.parentId].sort((a, b) => a - b));
    expect(links.find((l) => l.parentId === noChild.parentId)).toEqual({ parentId: noChild.parentId, relationshipType: 'FATHER' });
    expect(result.parents.length).toBe(MAX_PARENTS_PER_STUDENT);
    expect(result.canLinkMore).toBe(false);
    // group_members: the new parent joins GENERAL + PARENT of 10A1.
    expect(await isActive(g10A1.GENERAL, noChild.userId)).toBe(1);
    expect(await isActive(g10A1.PARENT, noChild.userId)).toBe(1);
  });

  test('UTC027 a student who dropped out: link saved, no group changed', async () => {
    const student = await studentIdOf(DROPPED_STUDENT);
    expect(
      await value(`SELECT COUNT(*) FROM class_enrollments WHERE student_id = $1 AND status = 'STUDYING'`, [student]),
    ).toBe(0);
    const groupsBefore = await groupSnapshot();

    const result = await linkParent(student, noChild.parentId, rel('MOTHER'));

    expect(await linksOf(student)).toEqual([{ parentId: noChild.parentId, relationshipType: 'MOTHER' }]);
    expect(result.warnings).toEqual([{
      code: 'WARN_STUDENT_HAS_NO_CLASS',
      message: 'The student is not studying in any class; no class group was changed.',
      details: { studentId: student },
    }]);
    expect(await groupSnapshot()).toEqual(groupsBefore);
    expect(await value('SELECT COUNT(*) FROM group_members WHERE user_id = $1', [noChild.userId])).toBe(0);
  });

  test('UTC028 a student whose class has no class group: link saved', async () => {
    const student = await studentIdOf(UNASSIGNED_STUDENT);
    expect(await value('SELECT COUNT(*) FROM groups WHERE class_id = $1', [c10A3])).toBe(0);
    const groupsBefore = await groupSnapshot();

    const result = await linkParent(student, noChild.parentId, rel('MOTHER'));

    expect(await linksOf(student)).toEqual([{ parentId: noChild.parentId, relationshipType: 'MOTHER' }]);
    expect(result.warnings).toEqual([{
      code: 'WARN_CLASS_HAS_NO_GROUPS',
      message: 'The class has no class groups yet; nobody was added to or removed from a group.',
      details: { missingGroupTypes: ['GENERAL', 'PARENT'], classId: c10A3, className: '10A3' },
    }]);
    expect(await groupSnapshot()).toEqual(groupsBefore);
  });

  test('UTC029 a student who already has two parents', async () => {
    const student = await studentIdOf(STUDENT_TWO_PARENTS);
    expect((await linksOf(student)).length).toBe(MAX_PARENTS_PER_STUDENT);
    const before = await snapshot(student);

    const err = await failure(linkParent(student, noChild.parentId, rel('GUARDIAN')));
    expect(err).toMatchObject({ status: 400, code: 'MSG_MAX_PARENTS_REACHED' });
    expect(err.details).toEqual({ max: MAX_PARENTS_PER_STUDENT });

    expect(await snapshot(student)).toEqual(before);
  });

  test('UTC030 a parent already linked to the student', async () => {
    const student = await studentIdOf(STUDENT_TWO_PARENTS);
    const linked = await parentIdOf(PARENT_OF_TWO);
    expect(
      await value('SELECT COUNT(*) FROM student_parents WHERE student_id = $1 AND parent_id = $2', [student, linked]),
    ).toBe(1);
    const before = await snapshot(student);

    await expect(linkParent(student, linked, rel('FATHER')))
      .rejects.toMatchObject({ status: 400, code: 'MSG_LINK_ALREADY_EXISTS' });

    expect(await snapshot(student)).toEqual(before);
  });

  test('UTC031 a student that does not exist', async () => {
    expect(await value('SELECT COUNT(*) FROM students WHERE student_id = 999999')).toBe(0);
    const before = await snapshot(999999);

    await expect(linkParent(999999, noChild.parentId))
      .rejects.toMatchObject({ status: 404, code: 'MSG_STUDENT_NOT_FOUND' });

    expect(await snapshot(999999)).toEqual(before);
  });

  test('UTC032 a parent that does not exist', async () => {
    const student = await studentIdOf(STUDENT_NO_PARENT);
    expect(await value('SELECT COUNT(*) FROM parents WHERE parent_id = 999999')).toBe(0);
    const before = await snapshot(student);

    await expect(linkParent(student, 999999))
      .rejects.toMatchObject({ status: 400, code: 'MSG_PARENT_NOT_FOUND' });

    expect(await snapshot(student)).toEqual(before);
  });

  test('UTC033 a parents row whose account has no PARENT role', async () => {
    const student = await studentIdOf(STUDENT_NO_PARENT);
    const notAParent = await parentIdOf(TEACHER_WITH_PARENT_ROW);
    expect(
      await value(
        `SELECT COUNT(*) FROM user_roles ur JOIN roles r USING (role_id)
         WHERE ur.user_id = $1 AND r.role_code = 'PARENT'`,
        [await userId(TEACHER_WITH_PARENT_ROW)],
      ),
    ).toBe(0);
    const before = await snapshot(student);

    const err = await failure(linkParent(student, notAParent));
    expect(err).toMatchObject({
      status: 400, code: 'MSG_USER_NOT_PARENT', message: 'This account is not a parent account.',
    });

    expect(await snapshot(student)).toEqual(before);
  });
});
