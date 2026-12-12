// Report 5.1, sheet "posts" (FE-05, KhanhND): reviewPost() – posts.service.js, UTC001..UTC012; reportComment() –
// posts.service.js, UTC013..UTC024; createPost() – posts.service.js, UTC025..UTC039.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled
// back. Seed-full data: the general group "10A1" of 2026-2027 (approval on, 105 members) and the teacher group
// "Giáo viên toàn trường" (approval on, moderators = the School Managers sm.binhnv and sm.haltt):
//   tientdhs000421 student of 10A1 (parents ph.trungtk1, ph.hangtq)    lydths000430 student of 10A1
//   vuhtgv000015   homeroom teacher of 10A1 = moderator of its feed    tudkgv000010 teaches Tiếng Anh in 10A1
//   dungpngv000005 teaches Ngữ văn in 10A1, member of the teacher group anbghs000418 student of 11D1 only
// Moderation rules of the shared database (kept-shared.json): "đồ ngu" is a HARASSMENT phrase. The posts and comments
// a case needs are inserted in the transaction; who is notified is compared with the members read from the database.
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { actorOf, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js';

await import('@src/routes.js');
const { createPost, reportComment, reviewPost } = await import('@src/modules/posts/posts.service.js');
const { refreshModerationRules } = await import('@src/utils/moderationRules.js');
const { pool } = await import('@src/config/db.js');

const A = 'tientdhs000421';
const B = 'lydths000430';
const HOMEROOM = 'vuhtgv000015';
const ENGLISH = 'tudkgv000010';
const LITERATURE = 'dungpngv000005';
const PARENT_A = 'ph.trungtk1';
const OTHER_CLASS = 'anbghs000418';
const ROLE = { [A]: 'STUDENT', [B]: 'STUDENT', [OTHER_CLASS]: 'STUDENT', [PARENT_A]: 'PARENT', 'sm.binhnv': 'SCHOOL_MANAGER' };
const BAD = 'Bạn là đồ ngu';

const num = (sql, params) => value(sql, params).then(Number);
const actor = (username) => actorOf(username, ROLE[username] ?? 'TEACHER');
const feed10A1 = () =>
  num(
    `SELECT g.group_id FROM groups g JOIN classes c USING (class_id) JOIN school_years sy USING (school_year_id)
     WHERE c.class_name = '10A1' AND sy.year_name = '2026-2027' AND g.group_type = $1`,
    ['GENERAL'],
  );
const studentGroup10A1 = () =>
  num(
    `SELECT g.group_id FROM groups g JOIN classes c USING (class_id) JOIN school_years sy USING (school_year_id)
     WHERE c.class_name = '10A1' AND sy.year_name = '2026-2027' AND g.group_type = 'STUDENT'`,
  );
const teacherGroup = () => num(`SELECT group_id FROM groups WHERE group_type = 'TEACHER_SCHOOL' AND deleted_at IS NULL`);
const endYear = () => pool.query(`UPDATE school_years SET end_date = CURRENT_DATE - 1 WHERE year_name = '2026-2027'`);

// Lets the notifications sent after COMMIT (not awaited by the service) reach the test transaction.
async function settle() {
  for (let i = 0; i < 3; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 30));
    await pool.query('SELECT 1');
  }
}

// A post of `author` in a group (default: general group of 10A1), created 2 days ago.
async function addPost(author, { group, status = 'PENDING', edited = false, hidden = false, deleted = false } = {}) {
  return num(
    `INSERT INTO posts (group_id, author_id, content, approval_status, created_at, updated_at, is_hidden, hidden_at, deleted_at)
     VALUES ($1, $2, 'Bài kiểm thử', $3, NOW() - INTERVAL '2 days', CASE WHEN $4::boolean THEN NOW() - INTERVAL '1 day' END,
             $5::boolean, CASE WHEN $5::boolean THEN NOW() END, CASE WHEN $6::boolean THEN NOW() END)
     RETURNING post_id`,
    [group ?? (await feed10A1()), await userId(author), status, edited, hidden, deleted],
  );
}
async function addComment(postId, author, { parent = null, deleted = false } = {}) {
  return num(
    `INSERT INTO comments (post_id, author_id, content, parent_comment_id, deleted_at)
     VALUES ($1, $2, 'Bình luận kiểm thử', $3, CASE WHEN $4::boolean THEN NOW() END) RETURNING comment_id`,
    [postId, await userId(author), parent, deleted],
  );
}
const postRow = async (postId) =>
  (
    await pool.query(
      `SELECT approval_status AS "status", reviewed_by AS "reviewedBy", reviewed_at IS NOT NULL AS "reviewed",
              created_at > NOW() - INTERVAL '1 hour' AS "isNew", updated_at AS "updatedAt"
       FROM posts WHERE post_id = $1`,
      [postId],
    )
  ).rows[0];
// Usernames notified about a target (notifications.target_type / target_id), sorted.
async function notified(targetType, targetId) {
  const { rows } = await pool.query(
    `SELECT u.username FROM notifications n JOIN notification_recipients r USING (notification_id)
     JOIN users u ON u.user_id = r.user_id WHERE n.target_type = $1 AND n.target_id = $2 ORDER BY u.username`,
    [targetType, targetId],
  );
  return rows.map((r) => r.username);
}
// Active members of a group whose account is ACTIVE, except `but`, sorted (who is told of a new post).
async function membersBut(groupId, but) {
  const { rows } = await pool.query(
    `SELECT u.username FROM group_members m JOIN users u ON u.user_id = m.user_id
     WHERE m.group_id = $1 AND m.left_at IS NULL AND u.status = 'ACTIVE' AND u.username <> $2 ORDER BY u.username`,
    [groupId, but],
  );
  return rows.map((r) => r.username);
}
const schoolManagers = async () =>
  (
    await pool.query(
      `SELECT u.username FROM users u JOIN user_roles ur USING (user_id) JOIN roles r USING (role_id)
       WHERE r.role_code = 'SCHOOL_MANAGER' AND u.status = 'ACTIVE' ORDER BY u.username`,
    )
  ).rows.map((r) => r.username);

const READ_ONLY = { status: 409, code: 'MSG_GROUP_READ_ONLY', message: 'The school year has ended; the group is read only.' };
const POST_404 = { status: 404, code: 'MSG_POST_NOT_FOUND', message: 'The post was not found.' };
const FEED_404 = { status: 404, code: 'MSG_FEED_NOT_FOUND', message: 'This group has no feed you can open.' };

describe.skipIf(skipReason)('posts.service.js (local test database)', () => {
  beforeAll(async () => {
    await refreshModerationRules();
  });
  rollbackEachTest();
  afterEach(settle); // runs before the rollback (after-hooks run in reverse order)

  describe('reviewPost() – posts.service.js', () => {
    const review = async (who, postId, decision) => reviewPost(await actor(who), postId, decision);

    test('UTC001 vuhtgv000015 approves the PENDING post P of tientdhs000421 -> APPROVED, author told, members told', async () => {
      const p = await addPost(A);
      expect((await review(HOMEROOM, p, 'APPROVE')).approvalStatus).toBe('APPROVED');
      await settle();
      expect(await postRow(p)).toMatchObject({ status: 'APPROVED', reviewedBy: Number(await userId(HOMEROOM)), reviewed: true, isNew: false });
      expect(await notified('POST_REVIEW', p)).toEqual([A]);
      expect(await notified('POST', p)).toEqual(await membersBut(await feed10A1(), A));
    });

    test('UTC002 vuhtgv000015 rejects P -> REJECTED, only tientdhs000421 told', async () => {
      const p = await addPost(A);
      expect((await review(HOMEROOM, p, 'REJECT')).approvalStatus).toBe('REJECTED');
      await settle();
      expect((await postRow(p)).reviewedBy).toBe(Number(await userId(HOMEROOM)));
      expect(await notified('POST_REVIEW', p)).toEqual([A]);
      expect(await notified('POST', p)).toEqual([]);
    });

    test('UTC003 P PENDING again after an edit, approved -> APPROVED as a new post (created_at now, updated_at null)', async () => {
      const p = await addPost(A, { edited: true });
      await review(HOMEROOM, p, 'APPROVE');
      expect(await postRow(p)).toMatchObject({ status: 'APPROVED', isNew: true, updatedAt: null });
    });

    test('UTC004 sm.binhnv approves the PENDING post of vuhtgv000015 in the teacher group -> APPROVED, author told', async () => {
      const p = await addPost(HOMEROOM, { group: await teacherGroup() });
      expect((await review('sm.binhnv', p, 'APPROVE')).approvalStatus).toBe('APPROVED');
      await settle();
      expect(await notified('POST_REVIEW', p)).toEqual([HOMEROOM]);
    });

    test('UTC005 P already APPROVED -> 409 MSG_POST_NOT_PENDING', async () => {
      const p = await addPost(A, { status: 'APPROVED' });
      await expect(review(HOMEROOM, p, 'APPROVE')).rejects.toMatchObject({
        status: 409,
        code: 'MSG_POST_NOT_PENDING',
        message: 'The post is not waiting for approval.',
      });
    });

    test('UTC006 tientdhs000421 (the author) approves P -> 403 FORBIDDEN', async () => {
      const p = await addPost(A);
      await expect(review(A, p, 'APPROVE')).rejects.toMatchObject({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Only the moderator of the group can do this.',
      });
    });

    test('UTC007 tudkgv000010 (subject teacher, not moderator) approves P -> 404 MSG_POST_NOT_FOUND', async () => {
      const p = await addPost(A);
      await expect(review(ENGLISH, p, 'APPROVE')).rejects.toMatchObject(POST_404);
    });

    test('UTC008 anbghs000418 (student of 11D1, not a member) approves P -> 404 MSG_POST_NOT_FOUND', async () => {
      const p = await addPost(A);
      await expect(review(OTHER_CLASS, p, 'APPROVE')).rejects.toMatchObject(POST_404);
    });

    test('UTC009 sm.binhnv (no access to class feeds) approves P -> 404 MSG_POST_NOT_FOUND', async () => {
      const p = await addPost(A);
      await expect(review('sm.binhnv', p, 'APPROVE')).rejects.toMatchObject(POST_404);
    });

    test('UTC010 postId = 999999 -> 404 MSG_POST_NOT_FOUND', async () => {
      await expect(review(HOMEROOM, 999999, 'APPROVE')).rejects.toMatchObject(POST_404);
    });

    test('UTC011 school year 2026-2027 ended yesterday -> 409 MSG_GROUP_READ_ONLY', async () => {
      const p = await addPost(A);
      await endYear();
      await expect(review(HOMEROOM, p, 'APPROVE')).rejects.toMatchObject(READ_ONLY);
    });

    test('UTC012 P BLOCKED by the content check -> 404 MSG_POST_NOT_FOUND', async () => {
      const p = await addPost(A, { status: 'BLOCKED' });
      await expect(review(HOMEROOM, p, 'APPROVE')).rejects.toMatchObject(POST_404);
    });
  });

  describe('reportComment() – posts.service.js', () => {
    // Post P of vuhtgv000015 APPROVED in the general group of 10A1 with comment C of lydths000430.
    async function postWithComment({ by = B, author = HOMEROOM, post = {}, comment = {} } = {}) {
      const p = await addPost(author, { status: 'APPROVED', ...post });
      return { p, c: await addComment(p, by, comment) };
    }
    const report = async (who, { p, c }, input = { reason: 'SPAM', note: null }) => reportComment(await actor(who), p, c, input);
    const reports = async (c) =>
      (
        await pool.query(
          `SELECT u.username, r.reason, r.note, r.status FROM comment_reports r JOIN users u ON u.user_id = r.reported_by
           WHERE r.comment_id = $1 ORDER BY r.report_id`,
          [c],
        )
      ).rows.map((r) => [r.username, r.reason, r.note, r.status]);
    const toldOfReport = async (c) =>
      (
        await pool.query(
          `SELECT u.username, n.title FROM notifications n JOIN notification_recipients r USING (notification_id)
           JOIN users u ON u.user_id = r.user_id WHERE n.target_type = 'GROUP_COMMENT_REPORT' AND n.target_id = $1`,
          [c],
        )
      ).rows.map((r) => [r.username, r.title]);
    const COMMENT_404 = { status: 404, code: 'MSG_COMMENT_NOT_FOUND', message: 'The comment was not found.' };

    test('UTC013 tientdhs000421 reports C (SPAM) -> created, one PENDING row, vuhtgv000015 told "Có báo cáo mới"', async () => {
      const x = await postWithComment();
      expect(await report(A, x)).toEqual({ commentId: x.c, reportedByMe: true, created: true });
      await settle();
      expect(await reports(x.c)).toEqual([[A, 'SPAM', null, 'PENDING']]);
      expect(await toldOfReport(x.c)).toEqual([[HOMEROOM, 'Có báo cáo mới']]);
    });

    test('UTC014 tientdhs000421 reports C again (HARASSMENT) -> created false, the SPAM row kept', async () => {
      const x = await postWithComment();
      await report(A, x);
      expect(await report(A, x, { reason: 'HARASSMENT', note: null })).toEqual({ commentId: x.c, reportedByMe: true, created: false });
      expect(await reports(x.c)).toEqual([[A, 'SPAM', null, 'PENDING']]);
    });

    test('UTC015 reason OTHER with a note of 500 characters -> saved', async () => {
      const x = await postWithComment();
      const note = 'n'.repeat(500);
      expect((await report(A, x, { reason: 'OTHER', note })).created).toBe(true);
      expect(await reports(x.c)).toEqual([[A, 'OTHER', note, 'PENDING']]);
    });

    test('UTC016 tientdhs000421 reports a comment of their own -> 400 MSG_CANNOT_REPORT_OWN_COMMENT', async () => {
      const x = await postWithComment({ by: A });
      await expect(report(A, x)).rejects.toMatchObject({
        status: 400,
        code: 'MSG_CANNOT_REPORT_OWN_COMMENT',
        message: 'You cannot report your own comment.',
      });
    });

    test('UTC017 vuhtgv000015 (moderator) reports C -> 403 MSG_MODERATOR_CANNOT_REPORT', async () => {
      const x = await postWithComment();
      await expect(report(HOMEROOM, x)).rejects.toMatchObject({
        status: 403,
        code: 'MSG_MODERATOR_CANNOT_REPORT',
        message: 'The moderator deletes comments directly instead of reporting them.',
      });
    });

    test('UTC018 tientdhs000421 reports a comment of vuhtgv000015 (moderator) -> 403 MSG_CANNOT_REPORT_MODERATOR', async () => {
      const x = await postWithComment({ by: HOMEROOM });
      await expect(report(A, x)).rejects.toMatchObject({
        status: 403,
        code: 'MSG_CANNOT_REPORT_MODERATOR',
        message: "The group moderator's comments cannot be reported here.",
      });
    });

    test('UTC019 C deleted -> 404 MSG_COMMENT_NOT_FOUND', async () => {
      const x = await postWithComment({ comment: { deleted: true } });
      await expect(report(A, x)).rejects.toMatchObject(COMMENT_404);
    });

    test('UTC020 comment C2 of another post of the group -> 404 MSG_COMMENT_NOT_FOUND', async () => {
      const x = await postWithComment();
      const other = await postWithComment();
      await expect(report(A, { p: x.p, c: other.c })).rejects.toMatchObject(COMMENT_404);
    });

    test('UTC021 post P of tientdhs000421 hidden by the moderator, its author reports C -> 409 MSG_POST_NOT_INTERACTIVE', async () => {
      const x = await postWithComment({ author: A, post: { hidden: true } });
      await expect(report(A, x)).rejects.toMatchObject({
        status: 409,
        code: 'MSG_POST_NOT_INTERACTIVE',
        message: 'Only approved posts that are not hidden can be liked or commented on.',
      });
    });

    test('UTC022 anbghs000418 (student of 11D1, not a member) reports C -> 404 MSG_POST_NOT_FOUND', async () => {
      const x = await postWithComment();
      await expect(report(OTHER_CLASS, x)).rejects.toMatchObject(POST_404);
    });

    test('UTC023 school year 2026-2027 ended yesterday -> 409 MSG_GROUP_READ_ONLY', async () => {
      const x = await postWithComment();
      await endYear();
      await expect(report(A, x)).rejects.toMatchObject(READ_ONLY);
    });

    test('UTC024 ph.trungtk1 reports C after tientdhs000421 (FALSE_INFORMATION) -> two rows, no second notification', async () => {
      const x = await postWithComment();
      await report(A, x);
      await settle();
      expect(await report(PARENT_A, x, { reason: 'FALSE_INFORMATION', note: null })).toEqual({
        commentId: x.c,
        reportedByMe: true,
        created: true,
      });
      await settle();
      expect(await reports(x.c)).toEqual([
        [A, 'SPAM', null, 'PENDING'],
        [PARENT_A, 'FALSE_INFORMATION', null, 'PENDING'],
      ]);
      expect(await toldOfReport(x.c)).toEqual([[HOMEROOM, 'Có báo cáo mới']]);
    });
  });

  describe('createPost() – posts.service.js', () => {
    const post = async (who, groupId, body = {}) => {
      const r = await createPost(await actor(who), groupId, { content: 'Thông báo của lớp', ...body });
      await settle();
      return r;
    };
    // The post was saved with this status; who was told of a new post / of a post to approve.
    async function expectPost(r, status, { news = [], pending = [] } = {}) {
      expect(r.approvalStatus).toBe(status);
      expect((await postRow(r.postId)).status).toBe(status);
      expect(await notified('POST', r.postId)).toEqual(news);
      expect(await notified('POST_PENDING', r.postId)).toEqual(pending);
    }

    test('UTC025 tientdhs000421 (Student) posts in the general group of 10A1 -> PENDING, only vuhtgv000015 told', async () => {
      await expectPost(await post(A, await feed10A1()), 'PENDING', { pending: [HOMEROOM] });
    });

    test('UTC026 ph.trungtk1 (Parent) posts -> PENDING, only vuhtgv000015 told', async () => {
      await expectPost(await post(PARENT_A, await feed10A1()), 'PENDING', { pending: [HOMEROOM] });
    });

    test('UTC027 tudkgv000010 (subject teacher) posts -> APPROVED without approval, other members told', async () => {
      const g = await feed10A1();
      await expectPost(await post(ENGLISH, g), 'APPROVED', { news: await membersBut(g, ENGLISH) });
    });

    test('UTC028 vuhtgv000015 (homeroom, moderator) posts -> APPROVED, other members told', async () => {
      const g = await feed10A1();
      await expectPost(await post(HOMEROOM, g), 'APPROVED', { news: await membersBut(g, HOMEROOM) });
    });

    test('UTC029 approval off, tientdhs000421 posts -> APPROVED, other members told', async () => {
      const g = await feed10A1();
      await pool.query('UPDATE groups SET require_approval = FALSE WHERE group_id = $1', [g]);
      await expectPost(await post(A, g), 'APPROVED', { news: await membersBut(g, A) });
    });

    test('UTC030 dungpngv000005 (Teacher) posts in the teacher group -> PENDING, the School Managers told', async () => {
      await expectPost(await post(LITERATURE, await teacherGroup()), 'PENDING', { pending: await schoolManagers() });
      expect(await schoolManagers()).toEqual(['sm.binhnv', 'sm.haltt']);
    });

    test('UTC031 sm.binhnv (School Manager) posts in the teacher group -> APPROVED, nobody asked to approve', async () => {
      const r = await post('sm.binhnv', await teacherGroup());
      expect(r.approvalStatus).toBe('APPROVED');
      expect(await notified('POST_PENDING', r.postId)).toEqual([]);
    });

    test('UTC032 tientdhs000421 posts "Bạn là đồ ngu" -> BLOCKED { HARASSMENT, ["đồ ngu"] }, nobody told, no violation', async () => {
      const before = await num('SELECT COUNT(*) FROM moderation_violations');
      const r = await post(A, await feed10A1(), { content: BAD });
      await expectPost(r, 'BLOCKED');
      expect(r.moderation).toEqual({ category: 'HARASSMENT', terms: ['đồ ngu'] });
      expect(await num('SELECT COUNT(*) FROM moderation_violations')).toBe(before);
    });

    test('UTC033 tudkgv000010 (subject teacher) posts "Bạn là đồ ngu" -> BLOCKED, nobody told', async () => {
      await expectPost(await post(ENGLISH, await feed10A1(), { content: BAD }), 'BLOCKED');
    });

    test('UTC034 vuhtgv000015 (moderator) posts "Bạn là đồ ngu" -> APPROVED (no check for the moderator)', async () => {
      const g = await feed10A1();
      await expectPost(await post(HOMEROOM, g, { content: BAD }), 'APPROVED', { news: await membersBut(g, HOMEROOM) });
    });

    test('UTC035 tientdhs000421 posts in the student group of 10A1 (chat only) -> 404 MSG_FEED_NOT_FOUND', async () => {
      await expect(post(A, await studentGroup10A1())).rejects.toMatchObject(FEED_404);
    });

    test('UTC036 anbghs000418 (student of 11D1) posts in the general group of 10A1 -> 404 MSG_GROUP_NOT_FOUND', async () => {
      await expect(post(OTHER_CLASS, await feed10A1())).rejects.toMatchObject({
        status: 404,
        code: 'MSG_GROUP_NOT_FOUND',
        message: 'Group not found.',
      });
    });

    test('UTC037 sm.binhnv posts in the general group of 10A1 -> 404 MSG_FEED_NOT_FOUND', async () => {
      await expect(post('sm.binhnv', await feed10A1())).rejects.toMatchObject(FEED_404);
    });

    test('UTC038 school year 2026-2027 ended yesterday -> 409 MSG_GROUP_READ_ONLY', async () => {
      await endYear();
      await expect(post(A, await feed10A1())).rejects.toMatchObject(READ_ONLY);
    });

    test('UTC039 attachments = 1 file never uploaded -> 400 MSG_UPLOAD_FAILED', async () => {
      const before = await num('SELECT COUNT(*) FROM posts');
      await expect(
        post(A, await feed10A1(), { attachments: [{ storageKey: 'posts/khong-co.pdf', bucket: 'attachments', fileName: 'khong-co.pdf' }] }),
      ).rejects.toMatchObject({ status: 400, code: 'MSG_UPLOAD_FAILED', message: 'An attached file was not found. Please upload it again.' });
      expect(await num('SELECT COUNT(*) FROM posts')).toBe(before);
    });
  });
});
