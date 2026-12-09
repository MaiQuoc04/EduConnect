// Unit tests of UC-13 Link Parent–Student (linkParent and the helpers it calls: lockStudent, saveParentLinks,
// activeClassesOfStudents, joinClassGroups, classGroupWarnings), AnhNT 10/12/2026, business-rules §3 / §4.
// Test cases: docs/testcases-5.1-phan-cua-Anh.md, sheet students, "linkParent()", UTC025..UTC033 (one it() per row,
// named by its UTC code). linkParent is not logged (business-rules §13): no lastLog check.
// Needs the local test database (src/testing/localDb.js, node scripts/dev-local-db.js with its fixtures).
//
// parentId is parents.parent_id (not users.user_id): looked up with parentIdOf(username).
//
// Data used (2026-2027 = the current year; every test moves it around CURRENT_DATE first, since
// activeClassesOfStudents keeps only classes whose school year has not ended):
//   10A1 2026-2027 (groups GENERAL, STUDENT, PARENT): hs10 (HS9010) STUDYING, no parent; khanglm (HS2602) with one
//     parent, hanttn; baopg (HS2601) with two parents, toanpv and oanhntk. hs13 (HS9013) DROPPED, no other class.
//   10A3 2026-2027 (no class group): hs16 (HS9016) STUDYING.
//   phthu1: PARENT role, a parents row, no child. maitt: teacher with a parents row but without the PARENT role.
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { appError, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

const { linkParent, MAX_PARENTS_PER_STUDENT, RELATIONSHIP_TYPES } = await import('./students.service.js');
const { pool } = await import('../../config/db.js');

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
  assert.equal(RELATIONSHIP_TYPES.includes(type), true);
  return type;
};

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

describe('linkParent', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  let c10A1;
  let g10A1; // { GENERAL, STUDENT, PARENT } group ids
  let phthu1; // { parentId, userId }
  beforeEach(async () => {
    c10A1 = await classIdOf('10A1', '2026-2027');
    g10A1 = {};
    for (const type of ['GENERAL', 'STUDENT', 'PARENT']) g10A1[type] = await groupIdOf(c10A1, type);
    phthu1 = { parentId: await parentIdOf('phthu1'), userId: await userId('phthu1') };
  });

  it('UTC025 link a parent to a student without parents', async () => {
    await openCurrentYear();
    const hs10 = await studentIdOf('HS9010');
    assert.deepEqual(await linksOf(hs10), []);
    assert.equal(await value('SELECT COUNT(*) FROM student_parents WHERE parent_id = $1', [phthu1.parentId]), 0);

    const result = await linkParent(hs10, phthu1.parentId, rel('GUARDIAN'));

    // student_parents: one new link.
    assert.deepEqual(await linksOf(hs10), [{ parentId: phthu1.parentId, relationshipType: 'GUARDIAN' }]);
    assert.deepEqual(
      result.parents.map((p) => ({ parentId: p.parentId, relationshipType: p.relationshipType })),
      [{ parentId: phthu1.parentId, relationshipType: 'GUARDIAN' }],
    );
    assert.equal(result.canLinkMore, true);
    assert.deepEqual(result.warnings, []);
    // group_members: phthu1 joins GENERAL + PARENT of 10A1 (new rows, never there before), not STUDENT.
    for (const g of [g10A1.GENERAL, g10A1.PARENT]) {
      assert.equal(await isActive(g, phthu1.userId), 1, `group ${g}`);
      assert.equal(await value('SELECT COUNT(*) FROM group_members WHERE group_id = $1 AND user_id = $2', [g, phthu1.userId]), 1);
    }
    assert.equal(await isActive(g10A1.STUDENT, phthu1.userId), 0);
  });

  it('UTC026 the second parent is the last one allowed', async () => {
    await openCurrentYear();
    const khang = await studentIdOf('HS2602');
    const hanttn = await parentIdOf('hanttn');
    assert.deepEqual((await linksOf(khang)).map((l) => l.parentId), [hanttn]);

    const result = await linkParent(khang, phthu1.parentId, rel('FATHER'));

    const links = await linksOf(khang);
    assert.equal(links.length, MAX_PARENTS_PER_STUDENT);
    assert.deepEqual(links.map((l) => l.parentId).sort((a, b) => a - b), [hanttn, phthu1.parentId].sort((a, b) => a - b));
    assert.deepEqual(links.find((l) => l.parentId === phthu1.parentId), { parentId: phthu1.parentId, relationshipType: 'FATHER' });
    assert.equal(result.parents.length, MAX_PARENTS_PER_STUDENT);
    assert.equal(result.canLinkMore, false);
    // group_members: the new parent joins GENERAL + PARENT of 10A1.
    assert.equal(await isActive(g10A1.GENERAL, phthu1.userId), 1);
    assert.equal(await isActive(g10A1.PARENT, phthu1.userId), 1);
  });

  it('UTC027 a student who dropped out: link saved, no group changed', async () => {
    await openCurrentYear();
    const hs13 = await studentIdOf('HS9013');
    assert.equal(
      await value(`SELECT COUNT(*) FROM class_enrollments WHERE student_id = $1 AND status = 'STUDYING'`, [hs13]),
      0,
    );
    const groupsBefore = await groupSnapshot();

    const result = await linkParent(hs13, phthu1.parentId, rel('MOTHER'));

    assert.deepEqual(await linksOf(hs13), [{ parentId: phthu1.parentId, relationshipType: 'MOTHER' }]);
    assert.deepEqual(result.warnings, [{
      code: 'WARN_STUDENT_HAS_NO_CLASS',
      message: 'The student is not studying in any class; no class group was changed.',
      details: { studentId: hs13 },
    }]);
    assert.deepEqual(await groupSnapshot(), groupsBefore);
    assert.equal(await value('SELECT COUNT(*) FROM group_members WHERE user_id = $1', [phthu1.userId]), 0);
  });

  it('UTC028 a student whose class has no class group: link saved', async () => {
    await openCurrentYear();
    const hs16 = await studentIdOf('HS9016');
    const c10A3 = await classIdOf('10A3', '2026-2027');
    assert.equal(await value('SELECT COUNT(*) FROM groups WHERE class_id = $1', [c10A3]), 0);
    const groupsBefore = await groupSnapshot();

    const result = await linkParent(hs16, phthu1.parentId, rel('MOTHER'));

    assert.deepEqual(await linksOf(hs16), [{ parentId: phthu1.parentId, relationshipType: 'MOTHER' }]);
    assert.deepEqual(result.warnings, [{
      code: 'WARN_CLASS_HAS_NO_GROUPS',
      message: 'The class has no class groups yet; nobody was added to or removed from a group.',
      details: { missingGroupTypes: ['GENERAL', 'PARENT'], classId: c10A3, className: '10A3' },
    }]);
    assert.deepEqual(await groupSnapshot(), groupsBefore);
  });

  it('UTC029 a student who already has two parents', async () => {
    await openCurrentYear();
    const bao = await studentIdOf('HS2601');
    assert.deepEqual(
      (await linksOf(bao)).map((l) => l.parentId).sort((a, b) => a - b),
      [await parentIdOf('toanpv'), await parentIdOf('oanhntk')].sort((a, b) => a - b),
    );
    const before = await snapshot(bao);

    await assert.rejects(
      linkParent(bao, phthu1.parentId, rel('GUARDIAN')),
      appError(400, 'MSG_MAX_PARENTS_REACHED', { max: MAX_PARENTS_PER_STUDENT }),
    );

    assert.deepEqual(await snapshot(bao), before);
  });

  it('UTC030 a parent already linked to the student', async () => {
    await openCurrentYear();
    const bao = await studentIdOf('HS2601');
    const toanpv = await parentIdOf('toanpv');
    assert.equal(
      await value('SELECT COUNT(*) FROM student_parents WHERE student_id = $1 AND parent_id = $2', [bao, toanpv]),
      1,
    );
    const before = await snapshot(bao);

    await assert.rejects(linkParent(bao, toanpv, rel('FATHER')), appError(400, 'MSG_LINK_ALREADY_EXISTS'));

    assert.deepEqual(await snapshot(bao), before);
  });

  it('UTC031 a student that does not exist', async () => {
    await openCurrentYear();
    assert.equal(await value('SELECT COUNT(*) FROM students WHERE student_id = 999999'), 0);
    const before = await snapshot(999999);

    await assert.rejects(linkParent(999999, phthu1.parentId), appError(404, 'MSG_STUDENT_NOT_FOUND'));

    assert.deepEqual(await snapshot(999999), before);
  });

  it('UTC032 a parent that does not exist', async () => {
    await openCurrentYear();
    const hs10 = await studentIdOf('HS9010');
    assert.equal(await value('SELECT COUNT(*) FROM parents WHERE parent_id = 999999'), 0);
    const before = await snapshot(hs10);

    await assert.rejects(linkParent(hs10, 999999), appError(400, 'MSG_PARENT_NOT_FOUND'));

    assert.deepEqual(await snapshot(hs10), before);
  });

  it('UTC033 a parents row whose account has no PARENT role', async () => {
    await openCurrentYear();
    const hs10 = await studentIdOf('HS9010');
    const maitt = await parentIdOf('maitt');
    assert.equal(
      await value(
        `SELECT COUNT(*) FROM user_roles ur JOIN roles r USING (role_id)
         WHERE ur.user_id = $1 AND r.role_code = 'PARENT'`,
        [await userId('maitt')],
      ),
      0,
    );
    const before = await snapshot(hs10);

    await assert.rejects(linkParent(hs10, maitt), appError(400, 'MSG_USER_NOT_PARENT'));
    await assert.rejects(linkParent(hs10, maitt), { message: 'This account is not a parent account.' });

    assert.deepEqual(await snapshot(hs10), before);
  });
});
