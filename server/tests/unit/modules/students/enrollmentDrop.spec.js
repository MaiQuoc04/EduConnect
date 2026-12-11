// Report 5.1, sheet "students" (FE-02, AnhNT): UC-140 Record / Undo Student Leaving (dropStudent, restoreStudent) and
// the mandatory decision of UC-11 Promote Students (promoteStudents with fromClassId + notPromoted), business-rules
// §4; plus grade 12 promotion and graduated students (UC-07 placement, UC-08 history, UC-140 refusal).
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is
// rolled back. Converted from src/modules/students/enrollmentDrop.test.js (node:test, small seed) on 11/12/2026:
// same 29 cases, same expected results (docs/testing-guide.md, sections 5-7, 10 and 11).
//
// Seed-full accounts, all of 10A1 2026-2027 (small seed -> seed-full):
//   baopg   -> tientdhs000421  HS000421, the student most cases act on; parents ph.trungtk1 + ph.hangtq (-> toanpv,
//                              oanhntk).
//   khanglm -> hoatahs000422   HS000422.           hs3 -> quanghahs000424 (the third team member).
//   gvph4   -> ph.nampd        parent of the twins sonpdhs000561 + dieppkhs000562 (HS000561 / HS000562, -> HS9006 /
//                              HS9007), both STUDYING in 10A1 and both in its groups: the one seed-full parent with
//                              two children in the same class, so this case needs no fixture at all.
//   gvph1   -> vutngv000006    the only Teacher + Parent of seed-full. Seed-full has no 10A1 student whose parent
//                              teaches the class, so the fixture gives it a TIN assignment in 10A1 (TIN, KTPL and CN
//                              are the subjects 10A1 does not have), makes it the parent of chauhqhs000423
//                              (HS000423, -> HS9003) and puts it in 10A1's GENERAL and PARENT groups.
//   lannt   -> vuhtgv000015    homeroom teacher of 10A1 (the permissions case).
//   huynq   -> sa.huynq        binhnv -> sm.binhnv.
//   10A2    -> 10B1 2026-2027, a real second class of the same year: the BR-05 case puts a STUDYING row there (its
//                              expected className is now 10B1) and HS9014 - "studies in another class, not in the
//                              source one" - is read from its roll by SQL.
//
// Fixtures built inside the test's transaction (guide section 11, step 5), because seed-full has none of them:
//   10A1 2026-2027 is cut down to EXACTLY 12 studying students (it holds 37): the twelve of KEEP are kept and every
//     other enrollment of that class becomes DROPPED. The whole promotion block rests on that number (total 12,
//     promoted 11) and so does the gradebook case (11 students still STUDYING). Cutting the real class down keeps its
//     teachers, class groups, timetable and subjects, which a freshly created class would not have.
//   thodhhs000433 is then set to TRANSFERRED in 10A1 (-> HS9015, a student with no STUDYING row of the year), and
//     thulphs000434 stays DROPPED (-> HS9013).
//   The grade-12 block creates 12X1 in 2025-2026 and in 2026-2027 and five students in the old one. Unlike the small
//     seed, seed-full HAS the school year 2025-2026 (05/09/2025 - 31/05/2026, already over), so the test looks it up
//     instead of inserting it.
//   listStudents is called with pageSize 1000: seed-full holds 566 students, and the ordering case compares positions
//     across the whole list. That case also compares the GRADUATED list on these five students only: seed-full holds
//     140 more graduates (the grade-12 classes of 2025-2026, never promoted into 2026-2027), where the small seed had
//     none. The attendance case takes today's period from 10A1's real timetable instead of inserting one, because
//     seed-full gives the class a timetable and timetable_slots is UNIQUE on (class_id, date, slot_id).
import ExcelJS from 'exceljs';
import jwt from 'jsonwebtoken';
import { beforeEach, afterEach, describe, expect, test } from 'vitest';
import { actorOf, lastLog, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { dropStudent, restoreStudent, promoteStudents, listStudents, getStudentDetail } = await import('@src/modules/students/students.service.js');
const { pool } = await import('@src/config/db.js');
const { resolveAudience } = await import('@src/modules/schoolposts/schoolposts.service.js');
const { getBook } = await import('@src/modules/grades/gradebook.service.js');
const { getSheet } = await import('@src/modules/attendance/attendance.service.js');
const { teamOptions } = await import('@src/modules/groups/teams.service.js');
const { previewImport } = await import('@src/modules/classes/classImport.service.js');
const { app } = await import('@src/app.js');
const { env } = await import('@src/config/env.js');

const MANAGER = 'sm.binhnv';
const MAIN = { code: 'HS000421', username: 'tientdhs000421' }; // baopg
const SECOND = { code: 'HS000422', username: 'hoatahs000422' }; // khanglm
const THIRD = { code: 'HS000424', username: 'quanghahs000424' }; // hs3
const MAIN_PARENTS = ['ph.trungtk1', 'ph.hangtq']; // toanpv, oanhntk
const TEACHER_PARENT = 'vutngv000006'; // gvph1
const TEACHER_PARENT_CHILD = 'HS000423'; // HS9003
const TWO_CHILD_PARENT = 'ph.nampd'; // gvph4
const TWINS = ['HS000561', 'HS000562']; // HS9006, HS9007
const TRANSFERRED_ONLY = 'HS000433'; // HS9015
const DROPPED_ONLY = 'HS000434'; // HS9013
const OTHER_CLASS = '10B1'; // 10A2
// The twelve students 10A1 keeps: the main ones, the teacher-parent's child, the twins and enough others.
const KEEP = [
  MAIN.code, SECOND.code, TEACHER_PARENT_CHILD, THIRD.code, 'HS000425', 'HS000426', 'HS000427', 'HS000428',
  'HS000429', 'HS000430', ...TWINS,
];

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
const parentIdOf = (username) =>
  value('SELECT p.parent_id FROM parents p JOIN users u USING (user_id) WHERE u.username = $1', [username]);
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
const failure = (promise) => promise.then(() => null, (e) => e);

describe.skipIf(skipReason)('UC-140 record / undo student leaving – students.service.js', () => {
  rollbackEachTest();

  let y26;
  let y27;
  let c10A1;
  let general;
  let studentGroup;
  let parentGroup;
  let main; // { studentId, userId } – the student most cases act on
  let manager;
  beforeEach(async () => {
    y26 = await yearIdOf('2026-2027');
    y27 = await yearIdOf('2027-2028');
    c10A1 = await classIdOf('10A1', '2026-2027');
    general = await groupIdOf(c10A1, 'GENERAL');
    studentGroup = await groupIdOf(c10A1, 'STUDENT');
    parentGroup = await groupIdOf(c10A1, 'PARENT');

    // 10A1 down to exactly the twelve students of KEEP.
    await pool.query(
      `UPDATE class_enrollments ce SET status = 'DROPPED', left_at = CURRENT_DATE
       FROM students s
       WHERE s.student_id = ce.student_id AND ce.class_id = $1 AND ce.status = 'STUDYING'
         AND s.student_code <> ALL($2::varchar[])`,
      [c10A1, KEEP],
    );
    // One of them only ever transferred out of 10A1, so it has no STUDYING row of the year either.
    await pool.query(
      `UPDATE class_enrollments ce SET status = 'TRANSFERRED'
       FROM students s WHERE s.student_id = ce.student_id AND ce.class_id = $1 AND s.student_code = $2`,
      [c10A1, TRANSFERRED_ONLY],
    );
    // The Teacher + Parent: teaches 10A1 (TIN is free there), is the parent of one of its students, and is in its
    // GENERAL and PARENT groups.
    await pool.query(
      `INSERT INTO teaching_assignments (class_id, subject_id, teacher_id, start_date, end_date)
       SELECT $1, (SELECT subject_id FROM subjects WHERE subject_code = 'TIN'),
              (SELECT t.teacher_id FROM teachers t JOIN users u USING (user_id) WHERE u.username = $2),
              y.start_date, y.end_date
       FROM classes c JOIN school_years y USING (school_year_id) WHERE c.class_id = $1`,
      [c10A1, TEACHER_PARENT],
    );
    await pool.query(
      `INSERT INTO student_parents (student_id, parent_id, relationship_type)
       SELECT s.student_id, p.parent_id, 'FATHER'
       FROM students s, parents p JOIN users u ON u.user_id = p.user_id
       WHERE s.student_code = $1 AND u.username = $2`,
      [TEACHER_PARENT_CHILD, TEACHER_PARENT],
    );
    for (const g of [general, parentGroup]) {
      await pool.query(
        `INSERT INTO group_members (group_id, user_id, joined_at)
         SELECT $1, u.user_id, NOW() FROM users u WHERE u.username = $2`,
        [g, TEACHER_PARENT],
      );
    }

    main = { studentId: await studentIdOf(MAIN.code), userId: await userId(MAIN.username) };
    manager = await actorOf(MANAGER, 'SCHOOL_MANAGER');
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

  describe('dropStudent() – students.service.js', () => {
    test('closes the STUDYING enrollment of the year as DROPPED and logs the reason', async () => {
      const result = await dropStudent(main.studentId, { reason: 'Chuyển trường' }, { actorId: manager.userId, ip: '::1' });
      const row = await enrollmentOf(main.studentId, c10A1);
      expect(row.status).toBe('DROPPED');
      expect(row.left_at).toBeTruthy();
      expect(result.enrollment.enrollmentId).toBe(row.enrollment_id);
      expect(result.enrollment.status).toBe('DROPPED');
      expect(result.enrollment.className).toBe('10A1');
      expect(result.enrollment.schoolYearId).toBe(y26);
      // Grades and attendance point at the enrollment, which is kept.
      const log = await lastLog('ENROLLMENT_DROP');
      expect(log.user_id).toBe(manager.userId);
      expect(log.target_type).toBe('ENROLLMENT');
      expect(log.detail).toEqual({ studentId: main.studentId, classId: c10A1, schoolYearId: y26, reason: 'Chuyển trường' });
    });

    test('takes the student out of every group of the class, teams included', async () => {
      const shared = await team('Nhóm Toán', [MAIN.username, SECOND.username, THIRD.username]);
      const alone = await team('Nhóm riêng', [MAIN.username]);
      const { leftGroups } = await dropStudent(main.studentId, {});
      for (const g of [general, studentGroup, shared, alone]) {
        expect(await isActive(g, main.userId), `group ${g}`).toBe(0);
      }
      expect(leftGroups.some((g) => g.groupId === shared && g.memberType === 'STUDENT')).toBe(true);
      // Leader handed over to the member who joined first and is still in; a "không còn trong nhóm" line.
      expect(await value('SELECT leader_id FROM groups WHERE group_id = $1', [shared]))
        .toBe(await userId(SECOND.username));
      expect(
        await value(
          `SELECT COUNT(*) FROM messages WHERE group_id = $1 AND message_type = 'SYSTEM'
             AND system_event = 'MEMBER_REMOVED' AND sender_id = $2`,
          [shared, main.userId],
        ),
      ).toBe(1);
      // The team left empty is closed.
      expect(await value('SELECT deleted_at FROM groups WHERE group_id = $1', [alone])).toBeTruthy();
    });

    test('takes the linked parents out of GENERAL and PARENT', async () => {
      const parents = [];
      for (const username of MAIN_PARENTS) parents.push(await userId(username));
      for (const p of parents) {
        await pool.query(
          `INSERT INTO group_members (group_id, user_id) SELECT g, $2 FROM unnest($1::bigint[]) g
           WHERE NOT EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g AND m.user_id = $2 AND m.left_at IS NULL)`,
          [[general, parentGroup], p],
        );
      }
      await dropStudent(main.studentId, {});
      for (const p of parents) {
        expect(await isActive(general, p)).toBe(0);
        expect(await isActive(parentGroup, p)).toBe(0);
      }
    });

    test('keeps a parent whose other child still studies in the class', async () => {
      const twoChild = await userId(TWO_CHILD_PARENT);
      await dropStudent(await studentIdOf(TWINS[0]), {});
      expect(await isActive(general, twoChild)).toBe(1);
      expect(await isActive(parentGroup, twoChild)).toBe(1);
      await dropStudent(await studentIdOf(TWINS[1]), {});
      expect(await isActive(general, twoChild)).toBe(0);
      expect(await isActive(parentGroup, twoChild)).toBe(0);
    });

    test('keeps a parent who also teaches the class in GENERAL only', async () => {
      const teacherParent = await userId(TEACHER_PARENT);
      await dropStudent(await studentIdOf(TEACHER_PARENT_CHILD), {});
      expect(await isActive(general, teacherParent)).toBe(1);
      expect(await isActive(parentGroup, teacherParent)).toBe(0);
    });

    test('refuses a student who studies in no class of the year', async () => {
      await expect(dropStudent(await studentIdOf(TRANSFERRED_ONLY), {}))
        .rejects.toMatchObject({ status: 400, code: 'MSG_NO_ACTIVE_ENROLLMENT' });
      await expect(dropStudent(await studentIdOf(DROPPED_ONLY), {}))
        .rejects.toMatchObject({ status: 400, code: 'MSG_NO_ACTIVE_ENROLLMENT' });
      await expect(dropStudent(999999, {}))
        .rejects.toMatchObject({ status: 404, code: 'MSG_STUDENT_NOT_FOUND' });
    });

    test('still works once the school year has ended (exception to "read only")', async () => {
      await pool.query(
        `UPDATE school_years SET start_date = CURRENT_DATE - 300, end_date = CURRENT_DATE - 1 WHERE school_year_id = $1`,
        [y26],
      );
      await dropStudent(main.studentId, { schoolYearId: y26 });
      expect((await enrollmentOf(main.studentId, c10A1)).status).toBe('DROPPED');
    });
  });

  describe('restoreStudent() – students.service.js', () => {
    test('reopens the enrollment and the old group rows (no new row)', async () => {
      const parent = await userId(MAIN_PARENTS[0]);
      const rowsOf = async (uid) =>
        (await pool.query(
          `SELECT group_id, member_id FROM group_members WHERE user_id = $1 AND group_id = ANY($2::bigint[])
           ORDER BY group_id, member_id`,
          [uid, [general, studentGroup, parentGroup]],
        )).rows;
      const before = { main: await rowsOf(main.userId), parent: await rowsOf(parent) };
      expect(before.main.length).toBeGreaterThanOrEqual(2);

      const { enrollment } = await dropStudent(main.studentId, {});
      const result = await restoreStudent(main.studentId, { enrollmentId: enrollment.enrollmentId }, { actorId: manager.userId });

      const row = await enrollmentOf(main.studentId, c10A1);
      expect(row.status).toBe('STUDYING');
      expect(row.left_at).toBe(null);
      expect(result.enrollment.status).toBe('STUDYING');
      expect(await rowsOf(main.userId)).toEqual(before.main);
      expect(await rowsOf(parent)).toEqual(before.parent);
      expect(await isActive(general, main.userId)).toBe(1);
      expect(await isActive(studentGroup, main.userId)).toBe(1);
      expect(result.joinedGroups.every((g) => g.restored)).toBe(true);
      const log = await lastLog('ENROLLMENT_DROP_UNDO');
      expect(log.user_id).toBe(manager.userId);
      expect(log.detail).toEqual({ studentId: main.studentId, classId: c10A1, schoolYearId: y26 });
    });

    test('refuses an enrollment that is not DROPPED', async () => {
      const { enrollment_id: id } = await enrollmentOf(main.studentId, c10A1);
      await expect(restoreStudent(main.studentId, { enrollmentId: id }))
        .rejects.toMatchObject({ status: 400, code: 'MSG_ENROLLMENT_NOT_DROPPED' });
    });

    test('refuses an enrollment of another student', async () => {
      const { enrollment } = await dropStudent(main.studentId, {});
      await expect(restoreStudent(await studentIdOf(SECOND.code), { enrollmentId: enrollment.enrollmentId }))
        .rejects.toMatchObject({ status: 400, code: 'MSG_INVALID_PARAM' });
    });

    test('refuses while the student studies in another class of the same year (BR-05)', async () => {
      const { enrollment } = await dropStudent(main.studentId, {});
      await pool.query(
        `INSERT INTO class_enrollments (student_id, class_id, status) VALUES ($1, $2, 'STUDYING')`,
        [main.studentId, await classIdOf(OTHER_CLASS, '2026-2027')],
      );
      const err = await failure(restoreStudent(main.studentId, { enrollmentId: enrollment.enrollmentId }));
      expect(err).toMatchObject({ status: 409, code: 'MSG_ALREADY_STUDYING' });
      expect(err.details).toEqual({ className: OTHER_CLASS });
    });
  });

  describe('promoteStudents() – a decision for every student', () => {
    let c11D1next;
    let c10A1next;
    let roster;
    beforeEach(async () => {
      c11D1next = await classIdOf('11D1', '2027-2028');
      c10A1next = await classIdOf('10A1', '2027-2028');
      roster = await rosterOf(c10A1);
      expect(roster.length).toBe(12);
    });
    const promote = (body) =>
      promoteStudents({ fromSchoolYearId: y26, toSchoolYearId: y27, fromClassId: c10A1, ...body }, { actorId: manager.userId });
    const enrollmentsInNextYear = () =>
      value(
        `SELECT COUNT(*) FROM class_enrollments e JOIN classes c USING (class_id) WHERE c.school_year_id = $1`,
        [y27],
      );

    test('refuses a request that leaves a student without a decision, and writes nothing', async () => {
      const missing = roster.find((id) => id !== main.studentId);
      const rest = roster.filter((id) => id !== missing && id !== main.studentId);
      const before = await enrollmentsInNextYear();
      const err = await failure(promote({
        groups: [{ toClassId: c11D1next, studentIds: rest }], notPromoted: [{ studentId: main.studentId }],
      }));
      expect(err).toMatchObject({ status: 400, code: 'MSG_PROMOTE_INCOMPLETE' });
      expect(err.details).toEqual({ studentIds: [missing] });
      expect(await enrollmentsInNextYear()).toBe(before);
      expect((await enrollmentOf(main.studentId, c10A1)).status).toBe('STUDYING');
      expect(await isActive(general, main.userId)).toBe(1);
    });

    test('promotes, keeps in the same grade and records the leaving in one call', async () => {
      const repeater = roster.find((id) => id !== main.studentId);
      const promoted = roster.filter((id) => id !== main.studentId && id !== repeater);
      const result = await promote({
        groups: [
          { toClassId: c11D1next, studentIds: promoted },
          { toClassId: c10A1next, studentIds: [repeater] },
        ],
        notPromoted: [{ studentId: main.studentId, reason: 'Thôi học' }],
      });
      expect(result.summary).toEqual({ total: 12, promoted: 11, notPromoted: 1, skipped: 0 });
      const dropped = result.results.find((r) => r.studentId === main.studentId);
      expect(dropped.status).toBe('DROPPED');
      expect(dropped.fromClassName).toBe('10A1');
      expect(dropped.enrollmentId).toBe((await enrollmentOf(main.studentId, c10A1)).enrollment_id);
      expect((await enrollmentOf(main.studentId, c10A1)).status).toBe('DROPPED');
      expect(await enrollmentOf(main.studentId, c11D1next)).toBe(undefined);
      expect(await isActive(general, main.userId)).toBe(0);
      expect((await enrollmentOf(repeater, c10A1next)).status).toBe('STUDYING');
      for (const id of promoted) expect((await enrollmentOf(id, c11D1next)).status).toBe('STUDYING');
      // Promoted students keep their old rows STUDYING (history of the old year).
      expect((await enrollmentOf(repeater, c10A1)).status).toBe('STUDYING');
      expect((await lastLog('ENROLLMENT_DROP')).detail.reason).toBe('Thôi học');
    });

    test('needs no decision for a student already enrolled in the destination year', async () => {
      const second = await studentIdOf(SECOND.code);
      await pool.query(`INSERT INTO class_enrollments (student_id, class_id, status) VALUES ($1, $2, 'STUDYING')`,
        [second, c11D1next]);
      const result = await promote({ groups: [{ toClassId: c11D1next, studentIds: roster.filter((id) => id !== second) }] });
      expect(result.summary.promoted).toBe(11);
      expect(result.results.some((r) => r.studentId === second)).toBe(false);
    });

    test('accepts no group when every student is recorded as not promoted', async () => {
      const result = await promote({ groups: [], notPromoted: roster.map((studentId) => ({ studentId })) });
      expect(result.summary).toEqual({ total: 12, promoted: 0, notPromoted: 12, skipped: 0 });
      expect(await rosterOf(c10A1)).toEqual([]);
    });

    test('keeps the SKIP_* reasons of UC-11', async () => {
      // A student of grade 11 (11D1 of this year) sent to a grade-10 class of the next year.
      const grade11 = await value(
        `SELECT ce.student_id FROM class_enrollments ce JOIN classes c USING (class_id)
         WHERE c.class_id = $1 AND ce.status = 'STUDYING' ORDER BY ce.student_id LIMIT 1`,
        [await classIdOf('11D1', '2026-2027')],
      );
      const gone = await studentIdOf(DROPPED_ONLY); // DROPPED in 10A1
      // A student studying in another class of this year, so not in the source class.
      const otherClassStudent = await value(
        `SELECT ce.student_id FROM class_enrollments ce JOIN classes c USING (class_id)
         WHERE c.class_id = $1 AND ce.status = 'STUDYING' ORDER BY ce.student_id LIMIT 1`,
        [await classIdOf(OTHER_CLASS, '2026-2027')],
      );
      const second = await studentIdOf(SECOND.code);
      await pool.query(`INSERT INTO class_enrollments (student_id, class_id, status) VALUES ($1, $2, 'STUDYING')`,
        [second, await classIdOf('11A1', '2027-2028')]);
      const others = roster.filter((id) => id !== second);
      const result = await promote({
        groups: [
          { toClassId: c11D1next, studentIds: [...others, second, gone] },
          { toClassId: c10A1next, studentIds: [grade11] },
        ],
        notPromoted: [{ studentId: otherClassStudent }],
      });
      const reason = (id) => result.results.find((r) => r.studentId === id).reason;
      expect(reason(second)).toBe('SKIP_ALREADY_ENROLLED');
      expect(reason(gone)).toBe('SKIP_NO_ACTIVE_ENROLLMENT');
      expect(reason(grade11)).toBe('SKIP_GRADE_NOT_ALLOWED');
      expect(reason(otherClassStudent)).toBe('SKIP_NO_ACTIVE_ENROLLMENT');
      expect(result.summary).toEqual({ total: 15, promoted: 11, notPromoted: 0, skipped: 4 });
    });

    test('refuses a source class of another school year', async () => {
      await expect(promoteStudents(
        { fromSchoolYearId: y26, toSchoolYearId: y27, fromClassId: c11D1next, groups: [], notPromoted: [{ studentId: 1 }] },
      )).rejects.toMatchObject({ status: 400, code: 'MSG_CLASS_NOT_FOUND' });
    });
  });

  // Business-rules §4 "Graduated". An ended year from the sample data, not a faked clock: 2025-2026
  // (05/09/2025 – 31/05/2026, before today), which seed-full already holds, with a new class 12X1 and five students
  // studying there; 2026-2027 (the current year) gets 12X1 too, for the students who stay in grade 12.
  describe('grade 12 and graduated students', () => {
    let y25;
    let c12old;
    let c12new;
    let pupils; // the five student ids
    beforeEach(async () => {
      y25 = await yearIdOf('2025-2026');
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
         SELECT 'hs95' || n, (SELECT password_hash FROM users WHERE username = $1), 'Học Sinh Mười Hai ' || n,
                'ACTIVE', FALSE
         FROM generate_series(1, 5) AS n`,
        [MANAGER],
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
    // pageSize 1000: seed-full holds 566 students and the ordering case below looks at the whole list.
    const listed = async (placement) =>
      (await listStudents({ schoolYearId: y26, placement, page: 1, pageSize: 1000 })).items;

    test('refuses a grade 12 promotion with nobody chosen, and writes nothing', async () => {
      await expect(promote12({ groups: [], notPromoted: [] }))
        .rejects.toMatchObject({ status: 400, code: 'MSG_PROMOTE_NOTHING' });
      expect(await rowsInCurrentYear(pupils)).toBe(0);
      for (const id of pupils) expect((await enrollmentOf(id, c12old)).status).toBe('STUDYING');
    });

    test('keeps two students in grade 12 and leaves the others unchanged', async () => {
      const stay = pupils.slice(0, 2);
      const result = await promote12({ groups: [{ toClassId: c12new, studentIds: stay }] });
      expect(result.summary).toEqual({ total: 2, promoted: 2, notPromoted: 0, skipped: 0, graduating: 3 });
      for (const id of stay) expect((await enrollmentOf(id, c12new)).status).toBe('STUDYING');
      expect(await rowsInCurrentYear(pupils.slice(2))).toBe(0);
      for (const id of pupils) {
        const row = await enrollmentOf(id, c12old);
        expect(row.status).toBe('STUDYING');
        expect(row.left_at).toBe(null);
      }
    });

    test('records one student as not promoted and keeps another in grade 12', async () => {
      const [stays, leaves] = pupils;
      const result = await promote12({
        groups: [{ toClassId: c12new, studentIds: [stays] }],
        notPromoted: [{ studentId: leaves, reason: 'Thôi học' }],
      });
      expect(result.summary).toEqual({ total: 2, promoted: 1, notPromoted: 1, skipped: 0, graduating: 3 });
      expect(result.results.find((r) => r.studentId === stays).status).toBe('PROMOTED');
      expect(result.results.find((r) => r.studentId === leaves).status).toBe('DROPPED');
      expect((await enrollmentOf(leaves, c12old)).status).toBe('DROPPED');
      expect(await enrollmentOf(leaves, c12new)).toBe(undefined);
      expect((await enrollmentOf(stays, c12new)).status).toBe('STUDYING');
    });

    test('still needs a decision for every student of grades 10 and 11', async () => {
      const roster = await rosterOf(c10A1);
      const c11D1next = await classIdOf('11D1', '2027-2028');
      const incomplete = await failure(promoteStudents({
        fromSchoolYearId: y26, toSchoolYearId: y27, fromClassId: c10A1,
        groups: [{ toClassId: c11D1next, studentIds: roster.slice(1) }],
      }));
      expect(incomplete).toMatchObject({ status: 400, code: 'MSG_PROMOTE_INCOMPLETE' });
      expect(incomplete.details).toEqual({ studentIds: [roster[0]] });
      // Nothing sent at all: the answer of grades 10 and 11 is unchanged (MSG_INVALID_PARAM, field groups).
      const empty = await failure(promoteStudents({
        fromSchoolYearId: y26, toSchoolYearId: y27, fromClassId: c10A1, groups: [], notPromoted: [],
      }));
      expect(empty).toMatchObject({ status: 400, code: 'MSG_INVALID_PARAM' });
      expect(empty.details).toEqual({ field: 'groups' });
    });

    test('lists graduated students apart once their year has ended', async () => {
      const [stays, leaves, ...graduates] = pupils;
      await promote12({ groups: [{ toClassId: c12new, studentIds: [stays] }], notPromoted: [{ studentId: leaves }] });

      const ids = (items) => items.map((s) => s.studentId);
      const unassigned = ids(await listed('UNASSIGNED'));
      for (const id of graduates) {
        expect(unassigned.includes(id), `graduate ${id} is not "chưa xếp lớp"`).toBe(false);
      }
      expect(unassigned.includes(leaves), 'a student who left (DROPPED) is not graduated').toBe(true);
      expect(unassigned.includes(stays)).toBe(false);

      // seed-full already holds 140 students of the grade-12 classes of 2025-2026 who were never promoted into
      // 2026-2027, so they are graduated too (the small seed had none). The case is about THESE five, so the list is
      // compared on them only.
      const graduated = await listed('GRADUATED');
      expect(ids(graduated).filter((id) => pupils.includes(id)).sort((a, b) => a - b)).toEqual(graduates);
      const mine = graduated.filter((s) => graduates.includes(s.studentId));
      expect(mine.length).toBe(graduates.length);
      expect(mine.every((s) => s.graduated && s.className === '12X1' && s.schoolYearName === '2025-2026')).toBe(true);

      const all = await listed(undefined);
      const position = (id) => all.findIndex((s) => s.studentId === id);
      const lastWithClass = Math.max(...all.map((s, i) => (s.classId ? i : -1)));
      for (const id of graduates) {
        expect(position(id) > lastWithClass, 'graduated students come after the students with a class').toBe(true);
        expect(all[position(id)].graduated).toBe(true);
        expect(all[position(id)].className).toBe('12X1');
      }
      expect(all[position(leaves)].graduated).toBe(false);
      expect(position(leaves) < all.findIndex((s) => s.classId), 'a student without a class still comes first').toBe(true);
      expect(all[position(stays)].graduated).toBe(false);
      expect(all[position(stays)].className).toBe('12X1');

      // UC-08 class history: only the graduate's grade-12 row is marked; the repeater's old row is not.
      const historyOf = async (id) => (await getStudentDetail(id)).enrollmentHistory;
      expect((await historyOf(graduates[0])).map((e) => e.graduated)).toEqual([true]);
      expect((await historyOf(stays)).every((e) => !e.graduated)).toBe(true);
      expect((await historyOf(leaves)).every((e) => !e.graduated)).toBe(true);
    });

    test('refuses to record a graduated student as leaving, and writes nothing', async () => {
      const graduate = pupils[4];
      const logsBefore = await value("SELECT COUNT(*) FROM activity_logs WHERE action = 'ENROLLMENT_DROP'");
      await expect(dropStudent(graduate, { schoolYearId: y25 }, { actorId: manager.userId }))
        .rejects.toMatchObject({ status: 400, code: 'MSG_STUDENT_GRADUATED' });
      const row = await enrollmentOf(graduate, c12old);
      expect(row.status).toBe('STUDYING');
      expect(row.left_at).toBe(null);
      expect(await value("SELECT COUNT(*) FROM activity_logs WHERE action = 'ENROLLMENT_DROP'")).toBe(logsBefore);
      // A student kept in grade 12 is not graduated: dropStudent is not refused for them.
      await promote12({ groups: [{ toClassId: c12new, studentIds: [pupils[0]] }] });
      await dropStudent(pupils[0], { schoolYearId: y26 });
      expect((await enrollmentOf(pupils[0], c12new)).status).toBe('DROPPED');
    });
  });

  describe('after the leaving', () => {
    test('is no longer in the school post audience (student and parent)', async () => {
      const parent = await userId(MAIN_PARENTS[0]);
      expect((await resolveAudience({ userId: main.userId, activeRole: 'STUDENT' })).classIds).toEqual([c10A1]);
      await dropStudent(main.studentId, {});
      expect((await resolveAudience({ userId: main.userId, activeRole: 'STUDENT' })).classIds).toEqual([]);
      expect((await resolveAudience({ userId: parent, activeRole: 'PARENT' })).classIds).toEqual([]);
    });

    test('is no longer a student to grade: the book keeps the row read only as DROPPED', async () => {
      const key = {
        classId: c10A1,
        subjectId: await value("SELECT subject_id FROM subjects WHERE subject_code = 'TOAN'"),
        semesterId: await value('SELECT semester_id FROM semesters WHERE school_year_id = $1 AND semester_no = 1', [y26]),
      };
      await dropStudent(main.studentId, {});
      const book = await getBook(key, manager);
      const row = book.students.find((s) => s.studentId === main.studentId);
      expect(row.status).toBe('DROPPED');
      expect(row.missing).toBe(0);
      expect(book.students.filter((s) => s.status === 'STUDYING').length).toBe(11);
    });

    test('is no longer on the attendance sheet of a period after the leaving', async () => {
      // seed-full gives 10A1 a real timetable, today included (UNIQUE (class_id, date, slot_id)), so the period is
      // taken from it; the small seed had none, which is why the old file always inserted one.
      const lessonId = (await value(
        `SELECT timetable_slot_id FROM timetable_slots WHERE class_id = $1 AND date = CURRENT_DATE
         ORDER BY slot_id LIMIT 1`,
        [c10A1],
      )) ?? (await value(
        `INSERT INTO timetable_slots (class_id, subject_id, teacher_id, slot_id, date)
         SELECT $1, ta.subject_id, ta.teacher_id, (SELECT slot_id FROM time_slots WHERE period_number = 1), CURRENT_DATE
         FROM teaching_assignments ta WHERE ta.class_id = $1 AND ta.deleted_at IS NULL LIMIT 1
         RETURNING timetable_slot_id`,
        [c10A1],
      ));
      const before = await getSheet(lessonId, manager);
      const ids = (sheet) => JSON.stringify(sheet).match(/"studentId":\d+/g) ?? [];
      expect(ids(before).includes(`"studentId":${main.studentId}`)).toBe(true);
      await dropStudent(main.studentId, {});
      expect(ids(await getSheet(lessonId, manager)).includes(`"studentId":${main.studentId}`)).toBe(false);
    });

    test('is no longer offered when a classmate creates a team', async () => {
      const classmate = await actorOf(SECOND.username, 'STUDENT');
      const people = async () =>
        (await teamOptions(classmate)).classes.find((c) => c.classId === c10A1).people.map((p) => p.userId);
      expect((await people()).includes(main.userId)).toBe(true);
      await dropStudent(main.studentId, {});
      expect((await people()).includes(main.userId)).toBe(false);
    });

    test('passes ROW_STUDENT_PREVIOUS_YEAR of the class list import', async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Danh sách');
      sheet.addRow(['Tên lớp', 'Khối', 'Loại lớp', 'Mã học sinh']);
      sheet.addRow(['11A1', '11', 'Khối A', MAIN.code]);
      const file = { originalname: 'lop.xlsx', buffer: Buffer.from(await workbook.xlsx.writeBuffer()) };
      const codes = async () => (await previewImport({ schoolYearId: y27, file })).errors.map((e) => e.code);
      expect((await codes()).includes('ROW_STUDENT_PREVIOUS_YEAR')).toBe(true);
      await dropStudent(main.studentId, {});
      expect((await codes()).includes('ROW_STUDENT_PREVIOUS_YEAR')).toBe(false);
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

    test('is School Manager only (403 for the other roles, 401 without a token)', async () => {
      const paths = [`/${main.studentId}/drop`, `/${main.studentId}/restore`, '/promote'];
      for (const [username, role] of [['vuhtgv000015', 'TEACHER'], [MAIN.username, 'STUDENT'],
        [MAIN_PARENTS[0], 'PARENT'], ['sa.huynq', 'SYSTEM_ADMIN']]) {
        const token = await tokenOf(username, role);
        for (const path of paths) expect(await post(path, token), `${role} ${path}`).toBe(403);
      }
      for (const path of paths) expect(await post(path, null), path).toBe(401);
      expect(await post(`/${main.studentId}/drop`, await tokenOf(MANAGER, 'SCHOOL_MANAGER'), { reason: 'Thử' })).toBe(200);
    });
  });
});
