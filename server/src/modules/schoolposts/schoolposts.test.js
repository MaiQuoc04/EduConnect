// Unit tests of UC-60 Create School Post (createSchoolPost) and of the audience of the school feed (resolveAudience,
// the base of UC-58 / UC-59 and of the UC-60 notification recipients), AnhNT 10/12/2026, business-rules §1 / §8.
// Test cases: docs/testcases-5.1-phan-cua-Anh.md, sheet schoolposts, "createSchoolPost()" UTC001..UTC009 and
// "resolveAudience()" UTC010..UTC016 (one it() per row, named by its UTC code). Posting is not logged
// (business-rules §13): no lastLog check.
// Needs the local test database (src/testing/localDb.js, node scripts/dev-local-db.js with its fixtures).
//
// Data used (2026-2027 = the current year; every test moves it around CURRENT_DATE first, since
// resolveSchoolYearId picks the current year by date; UTC013 also moves lannt's teaching assignments, which count
// only while end_date >= CURRENT_DATE):
//   SCHOOL_MANAGER binhnv (author of every post here; haltt, vinhpq are the other School Managers).
//   TEACHER lannt: homeroom teacher of 10A1, subject teacher in 10A1 and 11D1.
//   STUDENT baopg (HS2601, 10A1, parents toanpv + oanhntk); tramlnb (11D1); hs13 (HS9013) DROPPED from 10A1.
//   PARENT hanttn: khanglm (10A1) + tramlnb (11D1); toanpv: baopg; phthu1: no child.
//   SYSTEM_ADMIN huynq.
//   Classes: 10A1 / 11D1 of 2026-2027; 11A1 of 2027-2028 (another school year). Grades 10 and 11 by name.
//   UTC009: STORAGE_DRIVER = local (set by localDb.js); the key school-posts/2026/11/missing.pdf was never uploaded.
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { actorOf, appError, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

// students.service.js is loaded BEFORE schoolposts.service.js, as in enrollmentDrop.test.js: loaded first,
// schoolposts.service.js hits an import cycle (utils/feedInteractions.js -> moderationViolations.js ->
// students.service.js -> … -> utils/moderationNotify.js reads FEED_COLUMNS before feedInteractions.js has set it:
// ReferenceError). The app (app.js) loads the modules in an order that avoids it; the cycle is reported, not fixed here.
await import('../students/students.service.js');
const { createSchoolPost, resolveAudience, recipientsOfSchoolPost } = await import('./schoolposts.service.js');
const { pool } = await import('../../config/db.js');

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

describe('UC-60 / UC-58 school feed', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  describe('createSchoolPost', () => {

    let manager;
    beforeEach(async () => {
      manager = await actorOf('binhnv', 'SCHOOL_MANAGER');
    });

    it('UTC001 an announcement to grade 10 with the default notification', async () => {
      await openCurrentYear();
      const grade10 = await gradeIdOf('10');

      const { post: created } = await createSchoolPost(manager, post({ postType: 'ANNOUNCEMENT', gradeLevelIds: [grade10] }));

      const id = created.schoolPostId;
      assert.deepEqual(await postRow(id), {
        authorId: manager.userId, title: 'Thông báo thử', content: 'Nội dung thử.', postType: 'ANNOUNCEMENT',
        sendNotification: true, isPinned: false, targetRoles: null, deletedAt: null,
      });
      assert.deepEqual(await gradeTargetsOf(id), [grade10]);
      assert.deepEqual(await classTargetsOf(id), []);
      assert.equal(created.sendNotification, true);
      assert.equal(created.isPinned, false);
      // One SCHOOL_POST notification, sent to everyone who sees the post except its author.
      const notifications = await notificationsOf(id);
      assert.equal(notifications.length, 1);
      assert.deepEqual(
        { ...notifications[0], notification_id: undefined },
        { notification_id: undefined, type: 'SCHOOL_POST', title: 'Thông báo thử', is_personal: false, created_by: manager.userId },
      );
      const recipients = await recipientUsersOf(notifications[0].notification_id);
      assert.deepEqual(recipients, (await recipientsOfSchoolPost(id)).filter((u) => u !== manager.userId));
      assert.equal(recipients.includes(manager.userId), false);
      assert.equal(recipients.includes(await userId('haltt')), true);
      assert.equal(recipients.includes(await userId('baopg')), true);
      assert.equal(recipients.includes(await userId('tramlnb')), false); // grade 11
    });

    it('UTC002 news for the whole school without notification', async () => {
      await openCurrentYear();
      const before = await value('SELECT COUNT(*) FROM notifications');

      const { post: created } = await createSchoolPost(manager, post({ postType: 'NEWS' }));

      const id = created.schoolPostId;
      assert.equal((await postRow(id)).sendNotification, false);
      assert.equal((await postRow(id)).postType, 'NEWS');
      assert.deepEqual(await gradeTargetsOf(id), []);
      assert.deepEqual(await classTargetsOf(id), []);
      assert.equal(created.audienceType, 'SCHOOL');
      assert.equal(created.sendNotification, false);
      assert.deepEqual(await notificationsOf(id), []);
      assert.equal(await value('SELECT COUNT(*) FROM notifications'), before);
    });

    it('UTC003 news with sendNotification = true', async () => {
      await openCurrentYear();

      const { post: created } = await createSchoolPost(manager, post({ postType: 'NEWS', sendNotification: true }));

      const id = created.schoolPostId;
      assert.equal((await postRow(id)).sendNotification, true);
      const notifications = await notificationsOf(id);
      assert.equal(notifications.length, 1);
      assert.equal(notifications[0].type, 'SCHOOL_POST');
      // Whole school: every student, e.g. tramlnb of 11D1, is a recipient.
      assert.equal((await recipientUsersOf(notifications[0].notification_id)).includes(await userId('tramlnb')), true);
    });

    it('UTC004 an announcement to class 10A1 with sendNotification = false', async () => {
      await openCurrentYear();
      const c10A1 = await classIdOf('10A1', '2026-2027');
      const before = await value('SELECT COUNT(*) FROM notifications');

      const { post: created } = await createSchoolPost(
        manager, post({ postType: 'ANNOUNCEMENT', classIds: [c10A1], sendNotification: false }),
      );

      const id = created.schoolPostId;
      assert.deepEqual(await classTargetsOf(id), [c10A1]);
      assert.deepEqual(await gradeTargetsOf(id), []);
      assert.equal((await postRow(id)).sendNotification, false);
      assert.deepEqual(await notificationsOf(id), []);
      assert.equal(await value('SELECT COUNT(*) FROM notifications'), before);
    });

    it('UTC005 an announcement to the parents of 10A1 also reaches its homeroom teacher', async () => {
      await openCurrentYear();
      const c10A1 = await classIdOf('10A1', '2026-2027');
      assert.equal(
        await value(
          'SELECT u.username FROM classes c JOIN teachers t ON t.teacher_id = c.homeroom_teacher_id JOIN users u USING (user_id) WHERE c.class_id = $1',
          [c10A1],
        ),
        'lannt',
      );

      const { post: created } = await createSchoolPost(
        manager, post({ postType: 'ANNOUNCEMENT', classIds: [c10A1], targetRoles: ['PARENT'] }),
      );

      const id = created.schoolPostId;
      assert.deepEqual(created.targetRoles, ['PARENT']);
      assert.deepEqual((await postRow(id)).targetRoles, ['PARENT']);
      const [notification] = await notificationsOf(id);
      const recipients = await recipientUsersOf(notification.notification_id);
      assert.equal(recipients.includes(await userId('toanpv')), true);
      assert.equal(recipients.includes(await userId('lannt')), true); // homeroom teacher always
      assert.equal(recipients.includes(await userId('baopg')), false);
      // lannt gets it as homeroom teacher (TEACHER), toanpv as PARENT.
      assert.deepEqual(
        (await pool.query(
          `SELECT role_code FROM notification_recipients WHERE notification_id = $1 AND user_id = ANY($2::bigint[])
           ORDER BY role_code`,
          [notification.notification_id, [await userId('lannt'), await userId('toanpv')]],
        )).rows.map((r) => r.role_code),
        ['PARENT', 'TEACHER'],
      );
    });

    it('UTC006 an announcement without grade or class', async () => {
      await openCurrentYear();
      const before = await snapshot();

      await assert.rejects(
        createSchoolPost(manager, post({ postType: 'ANNOUNCEMENT', gradeLevelIds: [], classIds: [] })),
        appError(400, 'MSG_AUDIENCE_REQUIRED', { fields: ['gradeLevelIds', 'classIds'] }),
      );

      assert.deepEqual(await snapshot(), before);
    });

    it('UTC007 a grade level that does not exist', async () => {
      await openCurrentYear();
      assert.equal(await value('SELECT COUNT(*) FROM grade_levels WHERE grade_level_id = 999999'), 0);
      const before = await snapshot();

      await assert.rejects(
        createSchoolPost(manager, post({ postType: 'ANNOUNCEMENT', gradeLevelIds: [999999] })),
        appError(400, 'MSG_GRADE_NOT_FOUND', { gradeLevelIds: [999999] }),
      );

      assert.deepEqual(await snapshot(), before);
    });

    it('UTC008 a class of another school year', async () => {
      await openCurrentYear();
      const c11A1next = await classIdOf('11A1', '2027-2028');
      const before = await snapshot();

      await assert.rejects(
        createSchoolPost(manager, post({ postType: 'ANNOUNCEMENT', classIds: [c11A1next] })),
        appError(400, 'MSG_CLASS_NOT_FOUND', { classIds: [c11A1next] }),
      );
      await assert.rejects(
        createSchoolPost(manager, post({ postType: 'ANNOUNCEMENT', classIds: [c11A1next] })),
        { message: 'A chosen class does not exist in the current school year.' },
      );

      assert.deepEqual(await snapshot(), before);
    });

    it('UTC009 an attached file that was never uploaded', async () => {
      await openCurrentYear();
      assert.equal(process.env.STORAGE_DRIVER, 'local');
      const storageKey = 'school-posts/2026/11/missing.pdf';
      const before = await snapshot();
      const input = post({ postType: 'NEWS', attachments: [{ storageKey, bucket: 'attachments', fileName: 'a.pdf' }] });

      await assert.rejects(createSchoolPost(manager, input), appError(400, 'MSG_UPLOAD_FAILED', { storageKey }));
      await assert.rejects(createSchoolPost(manager, input), {
        message: 'An attached file was not found. Please upload it again.',
      });

      assert.deepEqual(await snapshot(), before);
    });
  });

  describe('resolveAudience', () => {

    let c10A1;
    let c11D1;
    let grade10;
    let grade11;
    beforeEach(async () => {
      c10A1 = await classIdOf('10A1', '2026-2027');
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

    it('UTC010 a School Manager sees every post', async () => {
      await openCurrentYear();

      assert.deepEqual(await audienceOf('binhnv', 'SCHOOL_MANAGER'), { everyone: true });
    });

    it('UTC011 a student: their class and its grade', async () => {
      await openCurrentYear();
      assert.equal(
        await value(
          `SELECT ce.status FROM class_enrollments ce JOIN students s USING (student_id)
           WHERE s.student_code = 'HS2601' AND ce.class_id = $1`,
          [c10A1],
        ),
        'STUDYING',
      );

      assert.deepEqual(await audienceOf('baopg', 'STUDENT'), {
        ...empty('STUDENT'), classIds: [c10A1], gradeLevelIds: [grade10],
      });
    });

    it('UTC012 a parent: the classes of every linked child', async () => {
      await openCurrentYear();

      assert.deepEqual(await audienceOf('hanttn', 'PARENT'), {
        ...empty('PARENT'), classIds: sorted([c10A1, c11D1]), gradeLevelIds: sorted([grade10, grade11]),
      });
    });

    it('UTC013 a homeroom teacher who also teaches another class', async () => {
      await openCurrentYear();
      // lannt's assignments are running today, whatever the date.
      await pool.query(
        `UPDATE teaching_assignments ta SET start_date = CURRENT_DATE - 90, end_date = CURRENT_DATE + 90
         FROM teachers t JOIN users u USING (user_id)
         WHERE ta.teacher_id = t.teacher_id AND u.username = 'lannt' AND ta.deleted_at IS NULL`,
      );

      assert.deepEqual(await audienceOf('lannt', 'TEACHER'), {
        ...empty('TEACHER'),
        classIds: sorted([c10A1, c11D1]),
        gradeLevelIds: sorted([grade10, grade11]),
        homeroomClassIds: [c10A1],
        homeroomGradeLevelIds: [grade10],
      });
    });

    it('UTC014 a parent with no linked child', async () => {
      await openCurrentYear();
      assert.equal(
        await value(
          `SELECT COUNT(*) FROM student_parents sp JOIN parents p USING (parent_id) JOIN users u USING (user_id)
           WHERE u.username = 'phthu1'`,
        ),
        0,
      );

      assert.deepEqual(await audienceOf('phthu1', 'PARENT'), empty('PARENT'));
    });

    it('UTC015 a student who dropped out', async () => {
      await openCurrentYear();
      assert.equal(
        await value(
          `SELECT COUNT(*) FROM class_enrollments ce JOIN students s USING (student_id)
           WHERE s.student_code = 'HS9013' AND ce.status = 'STUDYING'`,
        ),
        0,
      );

      assert.deepEqual(await audienceOf('hs13', 'STUDENT'), empty('STUDENT'));
    });

    it('UTC016 a System Admin is refused', async () => {
      await openCurrentYear();

      await assert.rejects(resolveAudience(await actorOf('huynq', 'SYSTEM_ADMIN')), appError(403, 'FORBIDDEN'));
    });
  });
});
