// Report 5.1, sheet "schoolposts" (FE-08, AnhNT): createSchoolPost() UTC001..UTC009 and resolveAudience()
// UTC010..UTC016 – schoolposts.service.js. UC-60 Create School Post and the audience of the school feed (the base of
// UC-58 / UC-59 and of the UC-60 notification recipients), business-rules §1 / §8. Posting is not logged
// (business-rules §13): no lastLog check.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is
// rolled back. Converted from src/modules/schoolposts/schoolposts.test.js (node:test, small seed) on 11/12/2026:
// same 16 cases, same expected results (docs/testing-guide.md, sections 5-7, 10 and 11).
//
// Seed-full data (small seed -> seed-full). 2026-2027 is the current year; every test moves it around CURRENT_DATE
// first, since resolveSchoolYearId picks the current year by date.
//   binhnv  -> sm.binhnv         School Manager, author of every post here.
//   haltt   -> sm.haltt          the other School Manager (a recipient in UTC001).
//   huynq   -> sa.huynq          System Admin (UTC016).
//   baopg   -> tientdhs000421    HS000421, student of 10A1 2026-2027 STUDYING; parents ph.trungtk1 (FATHER) and
//                                ph.hangtq (MOTHER).
//   toanpv  -> ph.trungtk1       parent of that student (UTC005).
//   tramlnb -> thundhs000386     HS000386, student of 11D1 2026-2027 - the grade-11 student of UTC001 / UTC003.
//   lannt   -> TWO teachers, because no single seed-full teacher has both traits the small seed's lannt had:
//                vuhtgv000015    homeroom teacher of 10A1 2026-2027, used by UTC005;
//                giangtqgv000004 homeroom teacher of 11D1 2026-2027 who in that year teaches exactly two classes,
//                                10D1 and 11D1 (two grades), used by UTC013. The case is unchanged - a homeroom
//                                teacher who also teaches another class - only the classes differ: the Excel Return
//                                of UTC013 reads 10D1 + 11D1 and homeroomClassIds = [11D1].
//   Classes: 10A1, 10D1, 11D1 of 2026-2027; 11A1 of 2027-2028 (another school year). Grades 10 and 11 by name.
//   UTC009: STORAGE_DRIVER = local (set by localDb.js); the key school-posts/2026/11/missing.pdf was never uploaded.
//
// Three pre-conditions do not exist in seed-full and are built inside the test's transaction (guide section 11,
// step 5), on real accounts:
//   UTC012 "a parent whose children are in two classes of two grades": seed-full has no such parent (the only two
//          parents with children in two classes have both in grade 12). ph.huyenlt, MOTHER of chauhqhs000423 (10A1),
//          is given a second child in 11D1 - sondhhs000387, who has one parent, so the two-parent limit still holds.
//   UTC014 "a parent with no child": seed-full has none, so the links of ph.ngantn (one child, lydths000430) are
//          deleted in the transaction.
//   UTC015 "a student who dropped out of their class": seed-full's only non-STUDYING student is LOCKED, which is a
//          different trait, so phatdths000425 (10A1) has every enrollment set to DROPPED in the transaction. Every
//          row is changed, not only this year's, because the guard counts STUDYING in any year and the shared
//          database also enrolls 10A1 students in 2027-2028.
import { beforeEach, describe, expect, test } from 'vitest';
import { actorOf, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

// students.service.js is loaded BEFORE schoolposts.service.js, as in enrollmentDrop.spec.js: loaded first,
// schoolposts.service.js hits an import cycle (utils/feedInteractions.js -> moderationViolations.js ->
// students.service.js -> … -> utils/moderationNotify.js reads FEED_COLUMNS before feedInteractions.js has set it:
// ReferenceError). The app (app.js) loads the modules in an order that avoids it; the cycle is reported, not fixed here.
await import('@src/modules/students/students.service.js');
const { createSchoolPost, resolveAudience, recipientsOfSchoolPost } = await import('@src/modules/schoolposts/schoolposts.service.js');
const { pool } = await import('@src/config/db.js');

const MANAGER = 'sm.binhnv';
const OTHER_MANAGER = 'sm.haltt';
const ADMIN = 'sa.huynq';
const STUDENT_10A1 = 'tientdhs000421';
const STUDENT_10A1_CODE = 'HS000421';
const PARENT_OF_10A1 = 'ph.trungtk1';
const STUDENT_11D1 = 'thundhs000386';
const HOMEROOM_10A1 = 'vuhtgv000015';
const TEACHER_TWO_CLASSES = 'giangtqgv000004'; // homeroom of 11D1, teaches 10D1 and 11D1 in 2026-2027
const PARENT_TWO_CHILDREN = 'ph.huyenlt'; // child chauhqhs000423 in 10A1; a second child is linked in the test
const SECOND_CHILD_11D1 = 'HS000387'; // sondhhs000387, 11D1, has one parent
const PARENT_NO_CHILD = 'ph.ngantn'; // its links are deleted in the test
const DROPPED_STUDENT = 'phatdths000425';
const DROPPED_STUDENT_CODE = 'HS000425';

const classIdOf = (className, yearName) =>
  value(
    `SELECT c.class_id FROM classes c JOIN school_years y USING (school_year_id)
     WHERE c.class_name = $1 AND y.year_name = $2 AND c.deleted_at IS NULL`,
    [className, yearName],
  );
const gradeIdOf = (name) => value('SELECT grade_level_id FROM grade_levels WHERE grade_level_name = $1', [name]);
const byNumber = (a, b) => a - b;
const sorted = (ids) => [...ids].sort(byNumber);

// 2026-2027 is the running year whatever the date; 2027-2028 has not started.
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

// The rows of one post: school_posts, its targets, its notifications.
async function postRow(schoolPostId) {
  const { rows } = await pool.query(
    `SELECT author_id AS "authorId", title, content, post_type AS "postType", send_notification AS "sendNotification",
            is_pinned AS "isPinned", target_roles AS "targetRoles", deleted_at AS "deletedAt"
     FROM school_posts WHERE school_post_id = $1`,
    [schoolPostId],
  );
  return rows[0];
}
const gradeTargetsOf = async (id) =>
  (await pool.query('SELECT grade_level_id FROM school_post_grade_targets WHERE school_post_id = $1', [id]))
    .rows.map((r) => r.grade_level_id).sort(byNumber);
const classTargetsOf = async (id) =>
  (await pool.query('SELECT class_id FROM school_post_class_targets WHERE school_post_id = $1', [id]))
    .rows.map((r) => r.class_id).sort(byNumber);
const notificationsOf = async (id) =>
  (await pool.query(
    `SELECT notification_id, type, title, is_personal, created_by FROM notifications
     WHERE target_type = 'SCHOOL_POST' AND target_id = $1`,
    [id],
  )).rows;
const recipientUsersOf = async (notificationId) =>
  (await pool.query(
    'SELECT DISTINCT user_id FROM notification_recipients WHERE notification_id = $1 ORDER BY user_id',
    [notificationId],
  )).rows.map((r) => r.user_id);

// "Nothing saved": the row counts of every table createSchoolPost writes.
async function snapshot() {
  return {
    posts: await value('SELECT COUNT(*) FROM school_posts'),
    gradeTargets: await value('SELECT COUNT(*) FROM school_post_grade_targets'),
    classTargets: await value('SELECT COUNT(*) FROM school_post_class_targets'),
    attachments: await value('SELECT COUNT(*) FROM attachments'),
    notifications: await value('SELECT COUNT(*) FROM notifications'),
    recipients: await value('SELECT COUNT(*) FROM notification_recipients'),
  };
}

const post = (fields) => ({ title: 'Thông báo thử', content: 'Nội dung thử.', gradeLevelIds: [], classIds: [], ...fields });
const failure = (promise) => promise.then(() => null, (e) => e);

describe.skipIf(skipReason)('UC-60 / UC-58 school feed – schoolposts.service.js', () => {
  rollbackEachTest();

  describe('createSchoolPost() – schoolposts.service.js', () => {

    let manager;
    beforeEach(async () => {
      manager = await actorOf(MANAGER, 'SCHOOL_MANAGER');
    });

    test('UTC001 an announcement to grade 10 with the default notification', async () => {
      await openCurrentYear();
      const grade10 = await gradeIdOf('10');

      const { post: created } = await createSchoolPost(manager, post({ postType: 'ANNOUNCEMENT', gradeLevelIds: [grade10] }));

      const id = created.schoolPostId;
      expect(await postRow(id)).toEqual({
        authorId: manager.userId, title: 'Thông báo thử', content: 'Nội dung thử.', postType: 'ANNOUNCEMENT',
        sendNotification: true, isPinned: false, targetRoles: null, deletedAt: null,
      });
      expect(await gradeTargetsOf(id)).toEqual([grade10]);
      expect(await classTargetsOf(id)).toEqual([]);
      expect(created.sendNotification).toBe(true);
      expect(created.isPinned).toBe(false);
      // One SCHOOL_POST notification, sent to everyone who sees the post except its author.
      const notifications = await notificationsOf(id);
      expect(notifications.length).toBe(1);
      expect({ ...notifications[0], notification_id: undefined }).toEqual(
        { notification_id: undefined, type: 'SCHOOL_POST', title: 'Thông báo thử', is_personal: false, created_by: manager.userId },
      );
      const recipients = await recipientUsersOf(notifications[0].notification_id);
      expect(recipients).toEqual((await recipientsOfSchoolPost(id)).filter((u) => u !== manager.userId));
      expect(recipients.includes(manager.userId)).toBe(false);
      expect(recipients.includes(await userId(OTHER_MANAGER))).toBe(true);
      expect(recipients.includes(await userId(STUDENT_10A1))).toBe(true);
      expect(recipients.includes(await userId(STUDENT_11D1))).toBe(false); // grade 11
    });

    test('UTC002 news for the whole school without notification', async () => {
      await openCurrentYear();
      const before = await value('SELECT COUNT(*) FROM notifications');

      const { post: created } = await createSchoolPost(manager, post({ postType: 'NEWS' }));

      const id = created.schoolPostId;
      expect((await postRow(id)).sendNotification).toBe(false);
      expect((await postRow(id)).postType).toBe('NEWS');
      expect(await gradeTargetsOf(id)).toEqual([]);
      expect(await classTargetsOf(id)).toEqual([]);
      expect(created.audienceType).toBe('SCHOOL');
      expect(created.sendNotification).toBe(false);
      expect(await notificationsOf(id)).toEqual([]);
      expect(await value('SELECT COUNT(*) FROM notifications')).toBe(before);
    });

    test('UTC003 news with sendNotification = true', async () => {
      await openCurrentYear();

      const { post: created } = await createSchoolPost(manager, post({ postType: 'NEWS', sendNotification: true }));

      const id = created.schoolPostId;
      expect((await postRow(id)).sendNotification).toBe(true);
      const notifications = await notificationsOf(id);
      expect(notifications.length).toBe(1);
      expect(notifications[0].type).toBe('SCHOOL_POST');
      // Whole school: every student, e.g. the 11D1 student, is a recipient.
      expect((await recipientUsersOf(notifications[0].notification_id)).includes(await userId(STUDENT_11D1))).toBe(true);
    });

    test('UTC004 an announcement to class 10A1 with sendNotification = false', async () => {
      await openCurrentYear();
      const c10A1 = await classIdOf('10A1', '2026-2027');
      const before = await value('SELECT COUNT(*) FROM notifications');

      const { post: created } = await createSchoolPost(
        manager, post({ postType: 'ANNOUNCEMENT', classIds: [c10A1], sendNotification: false }),
      );

      const id = created.schoolPostId;
      expect(await classTargetsOf(id)).toEqual([c10A1]);
      expect(await gradeTargetsOf(id)).toEqual([]);
      expect((await postRow(id)).sendNotification).toBe(false);
      expect(await notificationsOf(id)).toEqual([]);
      expect(await value('SELECT COUNT(*) FROM notifications')).toBe(before);
    });

    test('UTC005 an announcement to the parents of 10A1 also reaches its homeroom teacher', async () => {
      await openCurrentYear();
      const c10A1 = await classIdOf('10A1', '2026-2027');
      expect(
        await value(
          'SELECT u.username FROM classes c JOIN teachers t ON t.teacher_id = c.homeroom_teacher_id JOIN users u USING (user_id) WHERE c.class_id = $1',
          [c10A1],
        ),
      ).toBe(HOMEROOM_10A1);

      const { post: created } = await createSchoolPost(
        manager, post({ postType: 'ANNOUNCEMENT', classIds: [c10A1], targetRoles: ['PARENT'] }),
      );

      const id = created.schoolPostId;
      expect(created.targetRoles).toEqual(['PARENT']);
      expect((await postRow(id)).targetRoles).toEqual(['PARENT']);
      const [notification] = await notificationsOf(id);
      const recipients = await recipientUsersOf(notification.notification_id);
      expect(recipients.includes(await userId(PARENT_OF_10A1))).toBe(true);
      expect(recipients.includes(await userId(HOMEROOM_10A1))).toBe(true); // homeroom teacher always
      expect(recipients.includes(await userId(STUDENT_10A1))).toBe(false);
      // The homeroom teacher gets it as TEACHER, the parent as PARENT.
      expect(
        (await pool.query(
          `SELECT role_code FROM notification_recipients WHERE notification_id = $1 AND user_id = ANY($2::bigint[])
           ORDER BY role_code`,
          [notification.notification_id, [await userId(HOMEROOM_10A1), await userId(PARENT_OF_10A1)]],
        )).rows.map((r) => r.role_code),
      ).toEqual(['PARENT', 'TEACHER']);
    });

    test('UTC006 an announcement without grade or class', async () => {
      await openCurrentYear();
      const before = await snapshot();

      const err = await failure(createSchoolPost(manager, post({ postType: 'ANNOUNCEMENT', gradeLevelIds: [], classIds: [] })));
      expect(err).toMatchObject({ status: 400, code: 'MSG_AUDIENCE_REQUIRED' });
      expect(err.details).toEqual({ fields: ['gradeLevelIds', 'classIds'] });

      expect(await snapshot()).toEqual(before);
    });

    test('UTC007 a grade level that does not exist', async () => {
      await openCurrentYear();
      expect(await value('SELECT COUNT(*) FROM grade_levels WHERE grade_level_id = 999999')).toBe(0);
      const before = await snapshot();

      const err = await failure(createSchoolPost(manager, post({ postType: 'ANNOUNCEMENT', gradeLevelIds: [999999] })));
      expect(err).toMatchObject({ status: 400, code: 'MSG_GRADE_NOT_FOUND' });
      expect(err.details).toEqual({ gradeLevelIds: [999999] });

      expect(await snapshot()).toEqual(before);
    });

    test('UTC008 a class of another school year', async () => {
      await openCurrentYear();
      const c11A1next = await classIdOf('11A1', '2027-2028');
      const before = await snapshot();

      const err = await failure(createSchoolPost(manager, post({ postType: 'ANNOUNCEMENT', classIds: [c11A1next] })));
      expect(err).toMatchObject({
        status: 400, code: 'MSG_CLASS_NOT_FOUND',
        message: 'A chosen class does not exist in the current school year.',
      });
      expect(err.details).toEqual({ classIds: [c11A1next] });

      expect(await snapshot()).toEqual(before);
    });

    test('UTC009 an attached file that was never uploaded', async () => {
      await openCurrentYear();
      expect(process.env.STORAGE_DRIVER).toBe('local');
      const storageKey = 'school-posts/2026/11/missing.pdf';
      const before = await snapshot();
      const input = post({ postType: 'NEWS', attachments: [{ storageKey, bucket: 'attachments', fileName: 'a.pdf' }] });

      const err = await failure(createSchoolPost(manager, input));
      expect(err).toMatchObject({
        status: 400, code: 'MSG_UPLOAD_FAILED',
        message: 'An attached file was not found. Please upload it again.',
      });
      expect(err.details).toEqual({ storageKey });

      expect(await snapshot()).toEqual(before);
    });
  });

  describe('resolveAudience() – schoolposts.service.js', () => {

    let c10A1;
    let c10D1;
    let c11D1;
    let grade10;
    let grade11;
    beforeEach(async () => {
      c10A1 = await classIdOf('10A1', '2026-2027');
      c10D1 = await classIdOf('10D1', '2026-2027');
      c11D1 = await classIdOf('11D1', '2026-2027');
      grade10 = await gradeIdOf('10');
      grade11 = await gradeIdOf('11');
    });

    // The audience with its id lists sorted (resolveAudience returns them in query order).
    const audienceOf = async (username, activeRole) => {
      const audience = await resolveAudience(await actorOf(username, activeRole));
      if (audience.everyone) return audience;
      for (const key of ['classIds', 'gradeLevelIds', 'homeroomClassIds', 'homeroomGradeLevelIds']) {
        audience[key] = sorted(audience[key]);
      }
      return audience;
    };
    const empty = (role) => ({
      everyone: false, role, classIds: [], gradeLevelIds: [], homeroomClassIds: [], homeroomGradeLevelIds: [],
    });

    test('UTC010 a School Manager sees every post', async () => {
      await openCurrentYear();

      expect(await audienceOf(MANAGER, 'SCHOOL_MANAGER')).toEqual({ everyone: true });
    });

    test('UTC011 a student: their class and its grade', async () => {
      await openCurrentYear();
      expect(
        await value(
          `SELECT ce.status FROM class_enrollments ce JOIN students s USING (student_id)
           WHERE s.student_code = $1 AND ce.class_id = $2`,
          [STUDENT_10A1_CODE, c10A1],
        ),
      ).toBe('STUDYING');

      expect(await audienceOf(STUDENT_10A1, 'STUDENT')).toEqual({
        ...empty('STUDENT'), classIds: [c10A1], gradeLevelIds: [grade10],
      });
    });

    test('UTC012 a parent: the classes of every linked child', async () => {
      await openCurrentYear();
      // Pre-condition built here: seed-full has no parent whose children are in two classes of two grades.
      // ph.huyenlt (MOTHER of chauhqhs000423, 10A1) is given a second child in 11D1.
      await pool.query(
        `INSERT INTO student_parents (student_id, parent_id, relationship_type)
         SELECT s.student_id, p.parent_id, 'GUARDIAN'
         FROM students s, parents p JOIN users u ON u.user_id = p.user_id
         WHERE s.student_code = $1 AND u.username = $2`,
        [SECOND_CHILD_11D1, PARENT_TWO_CHILDREN],
      );

      expect(await audienceOf(PARENT_TWO_CHILDREN, 'PARENT')).toEqual({
        ...empty('PARENT'), classIds: sorted([c10A1, c11D1]), gradeLevelIds: sorted([grade10, grade11]),
      });
    });

    test('UTC013 a homeroom teacher who also teaches another class', async () => {
      await openCurrentYear();
      // The teacher's assignments are running today, whatever the date.
      await pool.query(
        `UPDATE teaching_assignments ta SET start_date = CURRENT_DATE - 90, end_date = CURRENT_DATE + 90
         FROM teachers t JOIN users u USING (user_id)
         WHERE ta.teacher_id = t.teacher_id AND u.username = $1 AND ta.deleted_at IS NULL`,
        [TEACHER_TWO_CLASSES],
      );

      // giangtqgv000004 is homeroom teacher of 11D1 and in 2026-2027 teaches 10D1 and 11D1 only.
      expect(await audienceOf(TEACHER_TWO_CLASSES, 'TEACHER')).toEqual({
        ...empty('TEACHER'),
        classIds: sorted([c10D1, c11D1]),
        gradeLevelIds: sorted([grade10, grade11]),
        homeroomClassIds: [c11D1],
        homeroomGradeLevelIds: [grade11],
      });
    });

    test('UTC014 a parent with no linked child', async () => {
      await openCurrentYear();
      // Pre-condition built here: seed-full has no parent without a child.
      await pool.query(
        `DELETE FROM student_parents sp USING parents p JOIN users u ON u.user_id = p.user_id
         WHERE sp.parent_id = p.parent_id AND u.username = $1`,
        [PARENT_NO_CHILD],
      );
      expect(
        await value(
          `SELECT COUNT(*) FROM student_parents sp JOIN parents p USING (parent_id) JOIN users u USING (user_id)
           WHERE u.username = $1`,
          [PARENT_NO_CHILD],
        ),
      ).toBe(0);

      expect(await audienceOf(PARENT_NO_CHILD, 'PARENT')).toEqual(empty('PARENT'));
    });

    test('UTC015 a student who dropped out', async () => {
      await openCurrentYear();
      // Pre-condition built here: the only non-STUDYING student of seed-full is LOCKED, a different trait. Every
      // enrollment of this 10A1 student is set to DROPPED, including the 2027-2028 one the shared database holds.
      await pool.query(
        `UPDATE class_enrollments ce SET status = 'DROPPED', left_at = CURRENT_DATE
         FROM students s WHERE s.student_id = ce.student_id AND s.student_code = $1`,
        [DROPPED_STUDENT_CODE],
      );
      expect(
        await value(
          `SELECT COUNT(*) FROM class_enrollments ce JOIN students s USING (student_id)
           WHERE s.student_code = $1 AND ce.status = 'STUDYING'`,
          [DROPPED_STUDENT_CODE],
        ),
      ).toBe(0);

      expect(await audienceOf(DROPPED_STUDENT, 'STUDENT')).toEqual(empty('STUDENT'));
    });

    test('UTC016 a System Admin is refused', async () => {
      await openCurrentYear();

      await expect(resolveAudience(await actorOf(ADMIN, 'SYSTEM_ADMIN')))
        .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    });
  });
});
