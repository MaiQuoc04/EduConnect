// Report 5.1, sheet "moderation" (FE-08, AnhNT): unhideViolation() – violations.service.js, UTC021..UTC025.
// POST /moderation/violations/:id/unhide, moderation phase 6, business-rules §17: the School Manager shows again a
// comment / message the automatic check hid by mistake. Needs the local test database with the full sample data
// (node scripts/dev-local-db.js --full); every test is rolled back.
// Converted from src/modules/moderation/violations.service.test.js (node:test, small seed) on 11/12/2026: same 5
// cases, same expected results (docs/testing-guide.md, sections 5-7, 10 and 11).
//
// Seed-full data (small seed -> seed-full):
//   binhnv  -> sm.binhnv        School Manager, the one who decides.
//   baopg   -> hoatahs000422    Trần Ánh Hoa (HS000422), student of 10A1 2026-2027 STUDYING, has an email, no phone,
//                               member of the STUDENT group of that class - the same traits baopg had. Chosen over
//                               tientdhs000421 (the account the guide's table 11.2 suggests) on purpose: that one
//                               ALREADY has one ACTIVE moderation_violations row in seed-full, which would break the
//                               UTC021 assertion that the author has no ACTIVE violation left. hoatahs000422 has none.
//   [SP2]   -> the first school post everyone can see (target_roles IS NULL), looked up by that trait, not by title.
//   10A1 2026-2027 STUDENT group: looked up by class name + group_type, as before. In seed-full it holds 38 active
//                               members, so UTC022 reads the member list from the database instead of fixing a number.
// Seed-full has no hidden content and no violation of this author, so every test still inserts its own: one
// moderation rule (for the rule_ids of an AUTO violation), then a comment of hoatahs000422 on that school post, or a
// message of hoatahs000422 in the STUDENT group, hidden, with its violation. Every test moves 2026-2027 around
// CURRENT_DATE, as the old file did.
//
// Real-time events ("message:restored"): emitToUsers does nothing before the socket server starts. The test starts it
// with initSockets() on an http.Server that never listens (no port is opened) and replaces io.to with a recorder
// (vi.spyOn), so the events sent are checked without any network.
// The author is told after COMMIT without being awaited (notifyContentRestored): tests that show content again wait for
// that notification before they end, so no late query runs in the next test.
import http from 'node:http';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { actorOf, lastLog, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

// students.service.js first: avoids the import cycle of utils/moderationNotify.js (FEED_COLUMNS, see
// moderation.service.spec.js and schoolposts.spec.js).
await import('@src/modules/students/students.service.js');
const { unhideViolation } = await import('@src/modules/moderation/violations.service.js');
const { initSockets } = await import('@src/sockets/index.js');
const { pool } = await import('@src/config/db.js');

const AUTHOR = 'hoatahs000422';

const classIdOf = (className, yearName) =>
  value(
    `SELECT c.class_id FROM classes c JOIN school_years y USING (school_year_id)
     WHERE c.class_name = $1 AND y.year_name = $2 AND c.deleted_at IS NULL`,
    [className, yearName],
  );
const groupIdOf = (classId, type) =>
  value('SELECT group_id FROM groups WHERE class_id = $1 AND group_type = $2 AND deleted_at IS NULL', [classId, type]);
// The whole-school post of the seed-full feed, by its trait: everyone can see it (target_roles IS NULL).
const wholeSchoolPostId = () =>
  value('SELECT school_post_id FROM school_posts WHERE target_roles IS NULL ORDER BY school_post_id LIMIT 1');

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

// The socket server, never listening; io.to is replaced by a recorder in each test.
const io = initSockets(http.createServer());
afterAll(() => io.close());

describe.skipIf(skipReason)('unhideViolation() – violations.service.js', () => {
  rollbackEachTest();

  let manager;
  let author;
  let studentGroup;
  let postId;
  let ruleId;
  let events; // [{ rooms, event, payload }] sent through emitToUsers
  beforeEach(async () => {
    manager = await actorOf('sm.binhnv', 'SCHOOL_MANAGER');
    author = await userId(AUTHOR);
    studentGroup = await groupIdOf(await classIdOf('10A1', '2026-2027'), 'STUDENT');
    postId = await wholeSchoolPostId();
    ruleId = await value(
      `INSERT INTO moderation_rules (pattern, match_type, accent_insensitive, category, created_by)
       VALUES ('từ thử', 'WORD', FALSE, 'INAPPROPRIATE_LANGUAGE', $1) RETURNING rule_id`,
      [manager.userId],
    );
    events = [];
    vi.spyOn(io, 'to').mockImplementation((rooms) => ({ emit: (event, payload) => events.push({ rooms, event, payload }) }));
  });
  afterEach(() => vi.restoreAllMocks());

  // A comment of the author on the whole-school post, hidden by the automatic check, with its violation.
  async function hiddenComment(source = 'AUTO') {
    const commentId = await value(
      `INSERT INTO comments (school_post_id, author_id, content, created_at, hidden_at)
       VALUES ($1, $2, 'Bình luận bị ẩn nhầm', NOW(), NOW()) RETURNING comment_id`,
      [postId, author],
    );
    const violationId = await violation({ contentType: 'SCHOOL_COMMENT', commentId, source });
    return { commentId, violationId };
  }
  // A message of the author hidden by the automatic check (deleted_for_everyone_by NULL), optionally recalled by them.
  async function hiddenMessage({ recalledBy = null } = {}) {
    const messageId = await value(
      `INSERT INTO messages (group_id, sender_id, content, sent_at, deleted_for_everyone_at, deleted_for_everyone_by)
       VALUES ($1, $2, 'Tin nhắn bị ẩn nhầm', NOW(), NOW(), $3) RETURNING message_id`,
      [studentGroup, author, recalledBy],
    );
    const violationId = await violation({ contentType: 'MESSAGE', messageId, source: 'AUTO' });
    return { messageId, violationId };
  }
  const violation = ({ contentType, commentId = null, messageId = null, source }) =>
    value(
      `INSERT INTO moderation_violations (content_type, comment_id, message_id, author_id, source, category, rule_ids)
       VALUES ($1, $2, $3, $4, $5, 'INAPPROPRIATE_LANGUAGE', CASE WHEN $5::varchar = 'AUTO' THEN $6::bigint[] END)
       RETURNING violation_id`,
      [contentType, commentId, messageId, author, source, [ruleId]],
    );
  const violationRow = async (id) =>
    (await pool.query(
      `SELECT source, category, rule_ids, status, unhidden_by, unhidden_at IS NOT NULL AS "unhiddenAtSet", unhide_reason
       FROM moderation_violations WHERE violation_id = $1`,
      [id],
    )).rows[0];
  const notificationsOf = (uid) => value('SELECT COUNT(*) FROM notification_recipients WHERE user_id = $1', [uid]);
  // The author's "shown again" notification is written after COMMIT without being awaited: wait for it (~2 s at most).
  async function authorNotified(before) {
    for (let i = 0; i < 200; i += 1) {
      const n = await notificationsOf(author);
      if (n > before) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return n - before;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return 0;
  }

  test('UTC021 show again a comment hidden by the automatic check', async () => {
    await openCurrentYear();
    const { commentId, violationId } = await hiddenComment();
    const reason = 'Máy nhận nhầm, câu này không vi phạm';
    const notified = await notificationsOf(author);

    const result = await unhideViolation(manager, violationId, { reason });
    const told = await authorNotified(notified); // first, so a failed assert below leaves no late query behind

    expect(result).toEqual({ violationId, status: 'UNHIDDEN', contentShown: true });
    expect(await value('SELECT hidden_at FROM comments WHERE comment_id = $1', [commentId])).toBe(null);
    // Keeps its category and rule_ids; gets who, when and why. rule_ids is BIGINT[]: config/db.js parses a single
    // BIGINT as a number but not an array of them, so the ids come back as strings.
    expect(await violationRow(violationId)).toEqual({
      source: 'AUTO', category: 'INAPPROPRIATE_LANGUAGE', rule_ids: [String(ruleId)], status: 'UNHIDDEN',
      unhidden_by: manager.userId, unhiddenAtSet: true, unhide_reason: reason,
    });
    // It stops counting as a violation (the statistics count ACTIVE rows only). hoatahs000422 has no other violation
    // in seed-full, so the author's ACTIVE total is back to zero.
    expect(await value(`SELECT COUNT(*) FROM moderation_violations WHERE author_id = $1 AND status = 'ACTIVE'`, [author])).toBe(0);
    expect(await lastLog('MODERATION_UNHIDE')).toEqual({
      user_id: manager.userId, target_type: 'MODERATION_VIOLATION', detail: { violationId, reason },
    });
    expect(told).toBe(1);
    expect(events).toEqual([]); // a comment sends no real-time event
  });

  test('UTC022 show again a message hidden by the automatic check', async () => {
    await openCurrentYear();
    const { messageId, violationId } = await hiddenMessage();
    const reason = 'Máy nhận nhầm';
    const notified = await notificationsOf(author);
    const members = (await pool.query(
      'SELECT user_id FROM group_members WHERE group_id = $1 AND left_at IS NULL ORDER BY user_id',
      [studentGroup],
    )).rows.map((r) => `user:${r.user_id}`);

    const result = await unhideViolation(manager, violationId, { reason });
    const told = await authorNotified(notified);

    expect(result).toEqual({ violationId, status: 'UNHIDDEN', contentShown: true });
    expect(await value('SELECT deleted_for_everyone_at FROM messages WHERE message_id = $1', [messageId])).toBe(null);
    expect((await violationRow(violationId)).status).toBe('UNHIDDEN');
    expect(await lastLog('MODERATION_UNHIDE')).toEqual({
      user_id: manager.userId, target_type: 'MODERATION_VIOLATION', detail: { violationId, reason },
    });
    expect(told).toBe(1);
    // The active members of the chat get "message:restored" { groupId, messageId }.
    expect(events.map((e) => ({ ...e, rooms: [...e.rooms].sort() }))).toEqual(
      [{ rooms: [...members].sort(), event: 'message:restored', payload: { groupId: studentGroup, messageId } }],
    );
  });

  test('UTC023 a hidden message its sender then recalled stays hidden', async () => {
    await openCurrentYear();
    const { messageId, violationId } = await hiddenMessage({ recalledBy: author });
    const reason = 'Xem lại thì không vi phạm';
    const before = (await pool.query(
      'SELECT deleted_for_everyone_at, deleted_for_everyone_by FROM messages WHERE message_id = $1',
      [messageId],
    )).rows[0];
    const notified = await notificationsOf(author);

    const result = await unhideViolation(manager, violationId, { reason });

    expect(result).toEqual({ violationId, status: 'UNHIDDEN', contentShown: false });
    expect(
      (await pool.query(
        'SELECT deleted_for_everyone_at, deleted_for_everyone_by FROM messages WHERE message_id = $1',
        [messageId],
      )).rows[0],
    ).toEqual(before);
    expect((await violationRow(violationId)).status).toBe('UNHIDDEN');
    expect(await lastLog('MODERATION_UNHIDE')).toEqual({
      user_id: manager.userId, target_type: 'MODERATION_VIOLATION', detail: { violationId, reason },
    });
    // No "message:restored", and the author is not told.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(events).toEqual([]);
    expect(await notificationsOf(author)).toBe(notified);
  });

  test('UTC024 a violation decided on a report', async () => {
    await openCurrentYear();
    const { commentId, violationId } = await hiddenComment('REPORT');
    const before = {
      violation: await violationRow(violationId),
      hiddenAt: await value('SELECT hidden_at FROM comments WHERE comment_id = $1', [commentId]),
      logs: await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'MODERATION_UNHIDE'`),
    };

    await expect(unhideViolation(manager, violationId, { reason: 'Gỡ ẩn giúp em' }))
      .rejects.toMatchObject({ status: 409, code: 'MSG_VIOLATION_NOT_UNHIDABLE' });

    expect({
      violation: await violationRow(violationId),
      hiddenAt: await value('SELECT hidden_at FROM comments WHERE comment_id = $1', [commentId]),
      logs: await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'MODERATION_UNHIDE'`),
    }).toEqual(before);
    expect(before.violation.status).toBe('ACTIVE');
  });

  test('UTC025 a reason of spaces only', async () => {
    await openCurrentYear();
    const { violationId } = await hiddenComment();
    const before = await violationRow(violationId);

    // details is checked for equality, not a partial match, as appError(400, code, details) did.
    const err = await unhideViolation(manager, violationId, { reason: '   ' }).catch((e) => e);
    expect(err).toMatchObject({ status: 400, code: 'MSG_UNHIDE_REASON_REQUIRED' });
    expect(err.details).toEqual({ field: 'reason' });

    expect(await violationRow(violationId)).toEqual(before);
    expect(before.status).toBe('ACTIVE');
  });
});
