// Unit tests of UC-140 Record / Undo Student Leaving (dropStudent, restoreStudent) and of the mandatory decision in
// UC-11 Promote Students (promoteStudents with fromClassId + notPromoted), AnhNT 30/11/2026, business-rules §4.
// 07/12/2026: grade 12 promotion and graduated students (UC-07 placement, UC-08 history, UC-140 refusal).
// Needs the local test database (src/testing/localDb.js, node scripts/dev-local-db.js with its fixtures).
//
// Data used (2026-2027 = the current year, 2027-2028 = the next one):
//   10A1 2026-2027: baopg (HS2601, parents toanpv + oanhntk), khanglm (HS2602), HS9003..HS9012 – 12 STUDYING students;
//   HS9013 is DROPPED there, HS9015 has only a TRANSFERRED row. Groups 10A1: GENERAL, STUDENT, PARENT.
//   gvph1 = subject teacher of 10A1 and parent of HS9003; gvph4 = parent of HS9006 and HS9007.
//   2027-2028: 11D1 (3 groups), 10A1 (GENERAL only), 11A1 (no group).
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import jwt from 'jsonwebtoken';
import { actorOf, appError, lastLog, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

const { dropStudent, restoreStudent, promoteStudents, listStudents, getStudentDetail } = await import('./students.service.js');
const { pool } = await import('../../config/db.js');
const { resolveAudience } = await import('../schoolPosts/schoolposts.service.js');
const { getBook } = await import('../grades/gradebook.service.js');
const { getSheet } = await import('../attendance/attendance.service.js');
const { teamOptions } = await import('../groups/teams.service.js');
const { previewImport } = await import('../classes/classImport.service.js');
const { app } = await import('../../app.js');
const { env } = await import('../../config/env.js');

const studentIdOf = (code) => value('SELECT student_id FROM students WHERE student_code = $1', [code]);
const yearIdOf = (name) => value('SELECT school_year_id FROM school_years WHERE year_name = $1', [name]);
const classIdOf = (className, yearName) =>
  value(
    `SELECT c.class_id FROM classes c JOIN school_years y USING (school_year_id)
     WHERE c.class_name = $1 AND y.year_name = $2 AND c.deleted_at IS NULL`,
    [className, yearName],
  );
const groupIdOf = (classId, type) =>
  value('SELECT group_id FROM groups WHERE class_id = $1 AND group_type = $2 AND deleted_at IS NULL', [classId, type]);
const isActive = (groupId, uid) =>
  value('SELECT COUNT(*) FROM group_members WHERE group_id = $1 AND user_id = $2 AND left_at IS NULL', [groupId, uid]);
const enrollmentOf = async (studentId, classId) =>
  (await pool.query(
    'SELECT enrollment_id, status, left_at FROM class_enrollments WHERE student_id = $1 AND class_id = $2',
    [studentId, classId],
  )).rows[0];
const rosterOf = async (classId) =>
  (await pool.query(
    `SELECT student_id FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING' ORDER BY student_id`,
    [classId],
  )).rows.map((r) => r.student_id);

describe('UC-140 record / undo student leaving', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  let y26;
  let y27;
  let c10A1;
  let general;
  let studentGroup;
  let parentGroup;
  let bao; // { studentId, userId }
  let manager;
  beforeEach(async () => {
    y26 = await yearIdOf('2026-2027');
    y27 = await yearIdOf('2027-2028');
    c10A1 = await classIdOf('10A1', '2026-2027');
    general = await groupIdOf(c10A1, 'GENERAL');
    studentGroup = await groupIdOf(c10A1, 'STUDENT');
    parentGroup = await groupIdOf(c10A1, 'PARENT');
    bao = { studentId: await studentIdOf('HS2601'), userId: await userId('baopg') };
    manager = await actorOf('binhnv', 'SCHOOL_MANAGER');
  });

  // A team of 10A1 with these members (the first one is the leader), joined in that order.
  async function team(name, usernames) {
    const ids = [];
    for (const u of usernames) ids.push(await userId(u));
    const groupId = await value(
      `INSERT INTO groups (class_id, group_name, group_type, created_by, leader_id)
       VALUES ($1, $2, 'TEAM_CHAT', $3, $3) RETURNING group_id`,
      [c10A1, name, ids[0]],
    );
    for (const [i, id] of ids.entries()) {
      await pool.query(
        `INSERT INTO group_members (group_id, user_id, joined_at) VALUES ($1, $2, NOW() - make_interval(mins => $3::int))`,
        [groupId, id, 100 - i],
      );
    }
    return groupId;
  }

  describe('dropStudent', () => {
    it('closes the STUDYING enrollment of the year as DROPPED and logs the reason', async () => {
      const result = await dropStudent(bao.studentId, { reason: 'Chuyển trường' }, { actorId: manager.userId, ip: '::1' });
      const row = await enrollmentOf(bao.studentId, c10A1);
      assert.equal(row.status, 'DROPPED');
      assert.ok(row.left_at);
      assert.equal(result.enrollment.enrollmentId, row.enrollment_id);
      assert.equal(result.enrollment.status, 'DROPPED');
      assert.equal(result.enrollment.className, '10A1');
      assert.equal(result.enrollment.schoolYearId, y26);
      // Grades and attendance point at the enrollment, which is kept.
      const log = await lastLog('ENROLLMENT_DROP');
      assert.equal(log.user_id, manager.userId);
      assert.equal(log.target_type, 'ENROLLMENT');
      assert.deepEqual(log.detail, { studentId: bao.studentId, classId: c10A1, schoolYearId: y26, reason: 'Chuyển trường' });
    });

    it('takes the student out of every group of the class, teams included', async () => {
      const shared = await team('Nhóm Toán', ['baopg', 'khanglm', 'hs3']);
      const alone = await team('Nhóm riêng', ['baopg']);
      const { leftGroups } = await dropStudent(bao.studentId, {});
      for (const g of [general, studentGroup, shared, alone]) assert.equal(await isActive(g, bao.userId), 0, `group ${g}`);
      assert.ok(leftGroups.some((g) => g.groupId === shared && g.memberType === 'STUDENT'));
      // Leader handed over to the member who joined first and is still in; a "không còn trong nhóm" line.
      assert.equal(await value('SELECT leader_id FROM groups WHERE group_id = $1', [shared]), await userId('khanglm'));
      assert.equal(
        await value(
          `SELECT COUNT(*) FROM messages WHERE group_id = $1 AND message_type = 'SYSTEM'
             AND system_event = 'MEMBER_REMOVED' AND sender_id = $2`,
          [shared, bao.userId],
        ),
        1,
      );
      // The team left empty is closed.
      assert.ok(await value('SELECT deleted_at FROM groups WHERE group_id = $1', [alone]));
    });

    it('takes the linked parents out of GENERAL and PARENT', async () => {
      const parents = [await userId('toanpv'), await userId('oanhntk')];
      for (const p of parents) await pool.query(
        `INSERT INTO group_members (group_id, user_id) SELECT g, $2 FROM unnest($1::bigint[]) g
         WHERE NOT EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g AND m.user_id = $2 AND m.left_at IS NULL)`,
        [[general, parentGroup], p],
      );
      await dropStudent(bao.studentId, {});
      for (const p of parents) {
        assert.equal(await isActive(general, p), 0);
        assert.equal(await isActive(parentGroup, p), 0);
      }
    });

    it('keeps a parent whose other child still studies in the class', async () => {
      const gvph4 = await userId('gvph4');
      await dropStudent(await studentIdOf('HS9006'), {});
      assert.equal(await isActive(general, gvph4), 1);
      assert.equal(await isActive(parentGroup, gvph4), 1);
      await dropStudent(await studentIdOf('HS9007'), {});
      assert.equal(await isActive(general, gvph4), 0);
      assert.equal(await isActive(parentGroup, gvph4), 0);
    });

    it('keeps a parent who also teaches the class in GENERAL only', async () => {
      const gvph1 = await userId('gvph1');
      await dropStudent(await studentIdOf('HS9003'), {});
      assert.equal(await isActive(general, gvph1), 1);
      assert.equal(await isActive(parentGroup, gvph1), 0);
    });

    it('refuses a student who studies in no class of the year', async () => {
      await assert.rejects(dropStudent(await studentIdOf('HS9015'), {}), appError(400, 'MSG_NO_ACTIVE_ENROLLMENT'));
      await assert.rejects(dropStudent(await studentIdOf('HS9013'), {}), appError(400, 'MSG_NO_ACTIVE_ENROLLMENT'));
      await assert.rejects(dropStudent(999999, {}), appError(404, 'MSG_STUDENT_NOT_FOUND'));
    });

    it('still works once the school year has ended (exception to "read only")', async () => {
      await pool.query(
        `UPDATE school_years SET start_date = CURRENT_DATE - 300, end_date = CURRENT_DATE - 1 WHERE school_year_id = $1`,
        [y26],
      );
      await dropStudent(bao.studentId, { schoolYearId: y26 });
      assert.equal((await enrollmentOf(bao.studentId, c10A1)).status, 'DROPPED');
    });
  });

  describe('restoreStudent', () => {
    it('reopens the enrollment and the old group rows (no new row)', async () => {
      const toanpv = await userId('toanpv');
      const rowsOf = async (uid) =>
        (await pool.query(
          `SELECT group_id, member_id FROM group_members WHERE user_id = $1 AND group_id = ANY($2::bigint[])
           ORDER BY group_id, member_id`,
          [uid, [general, studentGroup, parentGroup]],
        )).rows;
      const before = { bao: await rowsOf(bao.userId), toanpv: await rowsOf(toanpv) };
      assert.ok(before.bao.length >= 2);

      const { enrollment } = await dropStudent(bao.studentId, {});
      const result = await restoreStudent(bao.studentId, { enrollmentId: enrollment.enrollmentId }, { actorId: manager.userId });

      const row = await enrollmentOf(bao.studentId, c10A1);
      assert.equal(row.status, 'STUDYING');
      assert.equal(row.left_at, null);
      assert.equal(result.enrollment.status, 'STUDYING');
      assert.deepEqual(await rowsOf(bao.userId), before.bao);
      assert.deepEqual(await rowsOf(toanpv), before.toanpv);
      assert.equal(await isActive(general, bao.userId), 1);
      assert.equal(await isActive(studentGroup, bao.userId), 1);
      assert.ok(result.joinedGroups.every((g) => g.restored));
      const log = await lastLog('ENROLLMENT_DROP_UNDO');
      assert.equal(log.user_id, manager.userId);
      assert.deepEqual(log.detail, { studentId: bao.studentId, classId: c10A1, schoolYearId: y26 });
    });

    it('refuses an enrollment that is not DROPPED', async () => {
      const { enrollment_id: id } = await enrollmentOf(bao.studentId, c10A1);
      await assert.rejects(restoreStudent(bao.studentId, { enrollmentId: id }), appError(400, 'MSG_ENROLLMENT_NOT_DROPPED'));
    });

    it('refuses an enrollment of another student', async () => {
      const { enrollment } = await dropStudent(bao.studentId, {});
      await assert.rejects(
        restoreStudent(await studentIdOf('HS2602'), { enrollmentId: enrollment.enrollmentId }),
        appError(400, 'MSG_INVALID_PARAM'),
      );
    });

    it('refuses while the student studies in another class of the same year (BR-05)', async () => {
      const { enrollment } = await dropStudent(bao.studentId, {});
      await pool.query(
        `INSERT INTO class_enrollments (student_id, class_id, status) VALUES ($1, $2, 'STUDYING')`,
        [bao.studentId, await classIdOf('10A2', '2026-2027')],
      );
      await assert.rejects(
        restoreStudent(bao.studentId, { enrollmentId: enrollment.enrollmentId }),
        appError(409, 'MSG_ALREADY_STUDYING', { className: '10A2' }),
      );
    });
  });

  describe('promoteStudents – a decision for every student', () => {
    let c11D1next;
    let c10A1next;
    let roster;
    beforeEach(async () => {
      c11D1next = await classIdOf('11D1', '2027-2028');
      c10A1next = await classIdOf('10A1', '2027-2028');
      roster = await rosterOf(c10A1);
      assert.equal(roster.length, 12);
    });
    const promote = (body) =>
      promoteStudents({ fromSchoolYearId: y26, toSchoolYearId: y27, fromClassId: c10A1, ...body }, { actorId: manager.userId });
    const enrollmentsInNextYear = () =>
      value(
        `SELECT COUNT(*) FROM class_enrollments e JOIN classes c USING (class_id) WHERE c.school_year_id = $1`,
        [y27],
      );

    it('refuses a request that leaves a student without a decision, and writes nothing', async () => {
      const missing = roster.find((id) => id !== bao.studentId);
      const rest = roster.filter((id) => id !== missing && id !== bao.studentId);
      const before = await enrollmentsInNextYear();
      await assert.rejects(
        promote({ groups: [{ toClassId: c11D1next, studentIds: rest }], notPromoted: [{ studentId: bao.studentId }] }),
        appError(400, 'MSG_PROMOTE_INCOMPLETE', { studentIds: [missing] }),
      );
      assert.equal(await enrollmentsInNextYear(), before);
      assert.equal((await enrollmentOf(bao.studentId, c10A1)).status, 'STUDYING');
      assert.equal(await isActive(general, bao.userId), 1);
    });

    it('promotes, keeps in the same grade and records the leaving in one call', async () => {
      const repeater = roster.find((id) => id !== bao.studentId);
      const promoted = roster.filter((id) => id !== bao.studentId && id !== repeater);
      const result = await promote({
        groups: [
          { toClassId: c11D1next, studentIds: promoted },
          { toClassId: c10A1next, studentIds: [repeater] },
        ],
        notPromoted: [{ studentId: bao.studentId, reason: 'Thôi học' }],
      });
      assert.deepEqual(result.summary, { total: 12, promoted: 11, notPromoted: 1, skipped: 0 });
      const dropped = result.results.find((r) => r.studentId === bao.studentId);
      assert.equal(dropped.status, 'DROPPED');
      assert.equal(dropped.fromClassName, '10A1');
      assert.equal(dropped.enrollmentId, (await enrollmentOf(bao.studentId, c10A1)).enrollment_id);
      assert.equal((await enrollmentOf(bao.studentId, c10A1)).status, 'DROPPED');
      assert.equal(await enrollmentOf(bao.studentId, c11D1next), undefined);
      assert.equal(await isActive(general, bao.userId), 0);
      assert.equal((await enrollmentOf(repeater, c10A1next)).status, 'STUDYING');
      for (const id of promoted) assert.equal((await enrollmentOf(id, c11D1next)).status, 'STUDYING');
      // Promoted students keep their old rows STUDYING (history of the old year).
      assert.equal((await enrollmentOf(repeater, c10A1)).status, 'STUDYING');
      assert.equal((await lastLog('ENROLLMENT_DROP')).detail.reason, 'Thôi học');
    });

    it('needs no decision for a student already enrolled in the destination year', async () => {
      const khang = await studentIdOf('HS2602');
      await pool.query(`INSERT INTO class_enrollments (student_id, class_id, status) VALUES ($1, $2, 'STUDYING')`,
        [khang, c11D1next]);
      const result = await promote({ groups: [{ toClassId: c11D1next, studentIds: roster.filter((id) => id !== khang) }] });
      assert.equal(result.summary.promoted, 11);
      assert.ok(!result.results.some((r) => r.studentId === khang));
    });

    it('accepts no group when every student is recorded as not promoted', async () => {
      const result = await promote({ groups: [], notPromoted: roster.map((studentId) => ({ studentId })) });
      assert.deepEqual(result.summary, { total: 12, promoted: 0, notPromoted: 12, skipped: 0 });
      assert.deepEqual(await rosterOf(c10A1), []);
    });

    it('keeps the SKIP_* reasons of UC-11', async () => {
      const tram = await studentIdOf('HS2501'); // 11D1, grade 11 -> 10A1 of next year is a lower grade
      const gone = await studentIdOf('HS9013'); // DROPPED in 10A1
      const khang = await studentIdOf('HS2602');
      await pool.query(`INSERT INTO class_enrollments (student_id, class_id, status) VALUES ($1, $2, 'STUDYING')`,
        [khang, await classIdOf('11A1', '2027-2028')]);
      const others = roster.filter((id) => id !== khang);
      const result = await promote({
        groups: [
          { toClassId: c11D1next, studentIds: [...others, khang, gone] },
          { toClassId: c10A1next, studentIds: [tram] },
        ],
        notPromoted: [{ studentId: await studentIdOf('HS9014') }], // studies in 10A2, not in the source class
      });
      const reason = (id) => result.results.find((r) => r.studentId === id).reason;
      assert.equal(reason(khang), 'SKIP_ALREADY_ENROLLED');
      assert.equal(reason(gone), 'SKIP_NO_ACTIVE_ENROLLMENT');
      assert.equal(reason(tram), 'SKIP_GRADE_NOT_ALLOWED');
      assert.equal(reason(await studentIdOf('HS9014')), 'SKIP_NO_ACTIVE_ENROLLMENT');
      assert.deepEqual(result.summary, { total: 15, promoted: 11, notPromoted: 0, skipped: 4 });
    });

    it('refuses a source class of another school year', async () => {
      await assert.rejects(
        promoteStudents({ fromSchoolYearId: y26, toSchoolYearId: y27, fromClassId: c11D1next, groups: [], notPromoted: [{ studentId: 1 }] }),
        appError(400, 'MSG_CLASS_NOT_FOUND'),
      );
    });
  });

  // Business-rules §4 "Graduated" (Anh 07/12/2026). An ended year from the test data, not a faked clock: 2025-2026
  // (05/09/2025 – 31/05/2026, before today) with 12X1 and five students HS9501..HS9505 studying there; 2026-2027 (the
  // current year) gets 12X1 too, for the students who stay in grade 12.
  describe('grade 12 and graduated students', () => {
    let y25;
    let c12old;
    let c12new;
    let pupils; // student ids HS9501..HS9505
    beforeEach(async () => {
      y25 = await value(
        `INSERT INTO school_years (year_name, start_date, end_date) VALUES ('2025-2026', '2025-09-05', '2026-05-31')
         RETURNING school_year_id`,
      );
      const newClass = (yearId) => value(
        `INSERT INTO classes (class_name, grade_level_id, school_year_id, track_id)
         SELECT '12X1', gl.grade_level_id, $1, c.track_id FROM grade_levels gl, classes c
         WHERE gl.grade_level_name = '12' AND c.class_id = $2 RETURNING class_id`,
        [yearId, c10A1],
      );
      c12old = await newClass(y25);
      c12new = await newClass(y26);
      await pool.query(
        `INSERT INTO users (username, password_hash, full_name, status, must_change_password)
         SELECT 'hs95' || n, (SELECT password_hash FROM users WHERE username = 'baopg'), 'Học Sinh Mười Hai ' || n,
                'ACTIVE', FALSE
         FROM generate_series(1, 5) AS n`,
      );
      await pool.query(
        `INSERT INTO user_roles (user_id, role_id)
         SELECT u.user_id, r.role_id FROM users u JOIN roles r ON r.role_code = 'STUDENT' WHERE u.username LIKE 'hs95%'`,
      );
      pupils = (await pool.query(
        `INSERT INTO students (user_id, student_code, dob, gender)
         SELECT u.user_id, 'HS950' || substr(u.username, 5), '2008-05-01', 'MALE' FROM users u
         WHERE u.username LIKE 'hs95%' ORDER BY u.username RETURNING student_id`,
      )).rows.map((r) => r.student_id).sort((a, b) => a - b);
      await pool.query(
        `INSERT INTO class_enrollments (student_id, class_id, status, enrolled_at)
         SELECT unnest($1::bigint[]), $2, 'STUDYING', '2025-09-05 07:00'`,
        [pupils, c12old],
      );
    });

    const promote12 = (body) =>
      promoteStudents({ fromSchoolYearId: y25, toSchoolYearId: y26, fromClassId: c12old, groups: [], ...body },
        { actorId: manager.userId });
    const rowsInCurrentYear = (ids) =>
      value(
        `SELECT COUNT(*) FROM class_enrollments e JOIN classes c USING (class_id)
         WHERE c.school_year_id = $1 AND e.student_id = ANY($2::bigint[])`,
        [y26, ids],
      );
    const listed = async (placement) =>
      (await listStudents({ schoolYearId: y26, placement, page: 1, pageSize: 100 })).items;

    it('refuses a grade 12 promotion with nobody chosen, and writes nothing', async () => {
      await assert.rejects(promote12({ groups: [], notPromoted: [] }), appError(400, 'MSG_PROMOTE_NOTHING'));
      assert.equal(await rowsInCurrentYear(pupils), 0);
      for (const id of pupils) assert.equal((await enrollmentOf(id, c12old)).status, 'STUDYING');
    });

    it('keeps two students in grade 12 and leaves the others unchanged', async () => {
      const stay = pupils.slice(0, 2);
      const result = await promote12({ groups: [{ toClassId: c12new, studentIds: stay }] });
      assert.deepEqual(result.summary, { total: 2, promoted: 2, notPromoted: 0, skipped: 0, graduating: 3 });
      for (const id of stay) assert.equal((await enrollmentOf(id, c12new)).status, 'STUDYING');
      assert.equal(await rowsInCurrentYear(pupils.slice(2)), 0);
      for (const id of pupils) {
        const row = await enrollmentOf(id, c12old);
        assert.equal(row.status, 'STUDYING');
        assert.equal(row.left_at, null);
      }
    });

    it('records one student as not promoted and keeps another in grade 12', async () => {
      const [stays, leaves] = pupils;
      const result = await promote12({
        groups: [{ toClassId: c12new, studentIds: [stays] }],
        notPromoted: [{ studentId: leaves, reason: 'Thôi học' }],
      });
      assert.deepEqual(result.summary, { total: 2, promoted: 1, notPromoted: 1, skipped: 0, graduating: 3 });
      assert.equal(result.results.find((r) => r.studentId === stays).status, 'PROMOTED');
      assert.equal(result.results.find((r) => r.studentId === leaves).status, 'DROPPED');
      assert.equal((await enrollmentOf(leaves, c12old)).status, 'DROPPED');
      assert.equal(await enrollmentOf(leaves, c12new), undefined);
      assert.equal((await enrollmentOf(stays, c12new)).status, 'STUDYING');
    });

    it('still needs a decision for every student of grades 10 and 11', async () => {
      const roster = await rosterOf(c10A1);
      const c11D1next = await classIdOf('11D1', '2027-2028');
      await assert.rejects(
        promoteStudents({ fromSchoolYearId: y26, toSchoolYearId: y27, fromClassId: c10A1,
          groups: [{ toClassId: c11D1next, studentIds: roster.slice(1) }] }),
        appError(400, 'MSG_PROMOTE_INCOMPLETE', { studentIds: [roster[0]] }),
      );
      // Nothing sent at all: the answer of grades 10 and 11 is unchanged (MSG_INVALID_PARAM, field groups).
      await assert.rejects(
        promoteStudents({ fromSchoolYearId: y26, toSchoolYearId: y27, fromClassId: c10A1, groups: [], notPromoted: [] }),
        appError(400, 'MSG_INVALID_PARAM', { field: 'groups' }),
      );
    });

    it('lists graduated students apart once their year has ended', async () => {
      const [stays, leaves, ...graduates] = pupils;
      await promote12({ groups: [{ toClassId: c12new, studentIds: [stays] }], notPromoted: [{ studentId: leaves }] });

      const ids = (items) => items.map((s) => s.studentId);
      const unassigned = ids(await listed('UNASSIGNED'));
      for (const id of graduates) assert.ok(!unassigned.includes(id), `graduate ${id} is not "chưa xếp lớp"`);
      assert.ok(unassigned.includes(leaves), 'a student who left (DROPPED) is not graduated');
      assert.ok(!unassigned.includes(stays));

      const graduated = await listed('GRADUATED');
      assert.deepEqual(ids(graduated).sort((a, b) => a - b), graduates);
      assert.ok(graduated.every((s) => s.graduated && s.className === '12X1' && s.schoolYearName === '2025-2026'));

      const all = await listed(undefined);
      const position = (id) => all.findIndex((s) => s.studentId === id);
      const lastWithClass = Math.max(...all.map((s, i) => (s.classId ? i : -1)));
      for (const id of graduates) {
        assert.ok(position(id) > lastWithClass, 'graduated students come after the students with a class');
        assert.equal(all[position(id)].graduated, true);
        assert.equal(all[position(id)].className, '12X1');
      }
      assert.equal(all[position(leaves)].graduated, false);
      assert.ok(position(leaves) < all.findIndex((s) => s.classId), 'a student without a class still comes first');
      assert.equal(all[position(stays)].graduated, false);
      assert.equal(all[position(stays)].className, '12X1');

      // UC-08 class history: only the graduate's grade-12 row is marked; the repeater's old row is not.
      const historyOf = async (id) => (await getStudentDetail(id)).enrollmentHistory;
      assert.deepEqual((await historyOf(graduates[0])).map((e) => e.graduated), [true]);
      assert.ok((await historyOf(stays)).every((e) => !e.graduated));
      assert.ok((await historyOf(leaves)).every((e) => !e.graduated));
    });

    it('refuses to record a graduated student as leaving, and writes nothing', async () => {
      const graduate = pupils[4];
      const logsBefore = await value("SELECT COUNT(*) FROM activity_logs WHERE action = 'ENROLLMENT_DROP'");
      await assert.rejects(
        dropStudent(graduate, { schoolYearId: y25 }, { actorId: manager.userId }),
        appError(400, 'MSG_STUDENT_GRADUATED'),
      );
      const row = await enrollmentOf(graduate, c12old);
      assert.equal(row.status, 'STUDYING');
      assert.equal(row.left_at, null);
      assert.equal(await value("SELECT COUNT(*) FROM activity_logs WHERE action = 'ENROLLMENT_DROP'"), logsBefore);
      // A student kept in grade 12 is not graduated: dropStudent is not refused for them.
      await promote12({ groups: [{ toClassId: c12new, studentIds: [pupils[0]] }] });
      await dropStudent(pupils[0], { schoolYearId: y26 });
      assert.equal((await enrollmentOf(pupils[0], c12new)).status, 'DROPPED');
    });
  });

  describe('after the leaving', () => {
    it('is no longer in the school post audience (student and parent)', async () => {
      const toanpv = await userId('toanpv');
      assert.deepEqual((await resolveAudience({ userId: bao.userId, activeRole: 'STUDENT' })).classIds, [c10A1]);
      await dropStudent(bao.studentId, {});
      assert.deepEqual((await resolveAudience({ userId: bao.userId, activeRole: 'STUDENT' })).classIds, []);
      assert.deepEqual((await resolveAudience({ userId: toanpv, activeRole: 'PARENT' })).classIds, []);
    });

    it('is no longer a student to grade: the book keeps the row read only as DROPPED', async () => {
      const key = {
        classId: c10A1,
        subjectId: await value("SELECT subject_id FROM subjects WHERE subject_code = 'TOAN'"),
        semesterId: await value('SELECT semester_id FROM semesters WHERE school_year_id = $1 AND semester_no = 1', [y26]),
      };
      await dropStudent(bao.studentId, {});
      const book = await getBook(key, manager);
      const row = book.students.find((s) => s.studentId === bao.studentId);
      assert.equal(row.status, 'DROPPED');
      assert.equal(row.missing, 0);
      assert.equal(book.students.filter((s) => s.status === 'STUDYING').length, 11);
    });

    it('is no longer on the attendance sheet of a period after the leaving', async () => {
      const lessonId = await value(
        `INSERT INTO timetable_slots (class_id, subject_id, teacher_id, slot_id, date)
         SELECT $1, ta.subject_id, ta.teacher_id, (SELECT slot_id FROM time_slots WHERE period_number = 1), CURRENT_DATE
         FROM teaching_assignments ta WHERE ta.class_id = $1 AND ta.deleted_at IS NULL LIMIT 1
         RETURNING timetable_slot_id`,
        [c10A1],
      );
      const before = await getSheet(lessonId, manager);
      const ids = (sheet) => JSON.stringify(sheet).match(/"studentId":\d+/g) ?? [];
      assert.ok(ids(before).includes(`"studentId":${bao.studentId}`));
      await dropStudent(bao.studentId, {});
      assert.ok(!ids(await getSheet(lessonId, manager)).includes(`"studentId":${bao.studentId}`));
    });

    it('is no longer offered when a classmate creates a team', async () => {
      const khang = await actorOf('khanglm', 'STUDENT');
      const people = async () =>
        (await teamOptions(khang)).classes.find((c) => c.classId === c10A1).people.map((p) => p.userId);
      assert.ok((await people()).includes(bao.userId));
      await dropStudent(bao.studentId, {});
      assert.ok(!(await people()).includes(bao.userId));
    });

    it('passes ROW_STUDENT_PREVIOUS_YEAR of the class list import', async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Danh sách');
      sheet.addRow(['Tên lớp', 'Khối', 'Loại lớp', 'Mã học sinh']);
      sheet.addRow(['11A1', '11', 'Khối A', 'HS2601']);
      const file = { originalname: 'lop.xlsx', buffer: Buffer.from(await workbook.xlsx.writeBuffer()) };
      const codes = async () => (await previewImport({ schoolYearId: y27, file })).errors.map((e) => e.code);
      assert.ok((await codes()).includes('ROW_STUDENT_PREVIOUS_YEAR'));
      await dropStudent(bao.studentId, {});
      assert.ok(!(await codes()).includes('ROW_STUDENT_PREVIOUS_YEAR'));
    });
  });

  describe('permissions', () => {
    let server;
    let base;
    beforeEach(async () => {
      server = app.listen(0);
      await new Promise((resolve) => server.once('listening', resolve));
      base = `http://127.0.0.1:${server.address().port}/api/v1/students`;
    });
    afterEach(() => new Promise((resolve) => server.close(resolve)));

    const tokenOf = async (username, activeRole) =>
      jwt.sign({ userId: await userId(username), roles: [activeRole], activeRole }, env.jwt.secret);
    const post = async (path, token, body = {}) =>
      (await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: JSON.stringify(body),
      })).status;

    it('is School Manager only (403 for the other roles, 401 without a token)', async () => {
      const paths = [`/${bao.studentId}/drop`, `/${bao.studentId}/restore`, '/promote'];
      for (const [username, role] of [['lannt', 'TEACHER'], ['baopg', 'STUDENT'], ['toanpv', 'PARENT'], ['huynq', 'SYSTEM_ADMIN']]) {
        const token = await tokenOf(username, role);
        for (const path of paths) assert.equal(await post(path, token), 403, `${role} ${path}`);
      }
      for (const path of paths) assert.equal(await post(path, null), 401, path);
      assert.equal(await post(`/${bao.studentId}/drop`, await tokenOf('binhnv', 'SCHOOL_MANAGER'), { reason: 'Thử' }), 200);
    });
  });
});
