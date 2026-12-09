// Unit tests of unhideViolation() (POST /moderation/violations/:id/unhide, moderation phase 6, FE-08, business-rules
// §17): the School Manager shows again a comment / message the automatic check hid by mistake, AnhNT 10/12/2026.
// Test cases: docs/testcases-5.1-phan-cua-Anh.md, sheet moderation, "unhideViolation()", UTC021..UTC025 (one it() per
// row, named by its UTC code). Needs the local test database (src/testing/localDb.js, node scripts/dev-local-db.js).
//
// Data used: the seed has no moderation rule, no hidden content and no violation, so every test inserts its own:
// one moderation rule (for the rule_ids of an AUTO violation), then a comment of baopg on the school post [SP2]
// (whole school) or a message of baopg in the STUDENT group of 10A1 2026-2027, hidden, with its violation.
// binhnv (School Manager) decides. Every test moves 2026-2027 around CURRENT_DATE.
//
// Real-time events ("message:restored"): emitToUsers does nothing before the socket server starts. The test starts it
// with initSockets() on an http.Server that never listens (no port is opened) and replaces io.to with a recorder
// (mock.method), so the events sent are checked without any network.
// The author is told after COMMIT without being awaited (notifyContentRestored): tests that show content again wait for
// that notification before they end, so no late query runs in the next test.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, afterEach, beforeEach, describe, it, mock } from 'node:test';
import { actorOf, appError, lastLog, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

// students.service.js first: avoids the import cycle of utils/moderationNotify.js (FEED_COLUMNS, see
// moderation.service.test.js and schoolposts.test.js).
await import('../students/students.service.js');
const { unhideViolation } = await import('./violations.service.js');
const { initSockets } = await import('../../sockets/index.js');
const { pool } = await import('../../config/db.js');

const classIdOf = (className, yearName) =>
  value(
    `SELECT c.class_id FROM classes c JOIN school_years y USING (school_year_id)
     WHERE c.class_name = $1 AND y.year_name = $2 AND c.deleted_at IS NULL`,
    [className, yearName],
  );
const groupIdOf = (classId, type) =>
  value('SELECT group_id FROM groups WHERE class_id = $1 AND group_type = $2 AND deleted_at IS NULL', [classId, type]);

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
after(() => io.close());

describe('unhideViolation', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  let manager;
  let bao;
  let studentGroup;
  let ruleId;
  let events; // [{ rooms, event, payload }] sent through emitToUsers
  beforeEach(async () => {
    manager = await actorOf('binhnv', 'SCHOOL_MANAGER');
    bao = await userId('baopg');
    studentGroup = await groupIdOf(await classIdOf('10A1', '2026-2027'), 'STUDENT');
    ruleId = await value(
      `INSERT INTO moderation_rules (pattern, match_type, accent_insensitive, category, created_by)
       VALUES ('từ thử', 'WORD', FALSE, 'INAPPROPRIATE_LANGUAGE', $1) RETURNING rule_id`,
      [manager.userId],
    );
    events = [];
    mock.method(io, 'to', (rooms) => ({ emit: (event, payload) => events.push({ rooms, event, payload }) }));
  });
  afterEach(() => mock.restoreAll());

  // A comment of baopg on [SP2] hidden by the automatic check, with its violation.
  async function hiddenComment(source = 'AUTO') {
    const commentId = await value(
      `INSERT INTO comments (school_post_id, author_id, content, created_at, hidden_at)
       SELECT school_post_id, $1, 'Bình luận bị ẩn nhầm', NOW(), NOW() FROM school_posts WHERE title LIKE '[SP2]%'
       RETURNING comment_id`,
      [bao],
    );
    const violationId = await violation({ contentType: 'SCHOOL_COMMENT', commentId, source });
    return { commentId, violationId };
  }
  // A message of baopg hidden by the automatic check (deleted_for_everyone_by NULL), optionally recalled by baopg.
  async function hiddenMessage({ recalledBy = null } = {}) {
    const messageId = await value(
      `INSERT INTO messages (group_id, sender_id, content, sent_at, deleted_for_everyone_at, deleted_for_everyone_by)
       VALUES ($1, $2, 'Tin nhắn bị ẩn nhầm', NOW(), NOW(), $3) RETURNING message_id`,
      [studentGroup, bao, recalledBy],
    );
    const violationId = await violation({ contentType: 'MESSAGE', messageId, source: 'AUTO' });
    return { messageId, violationId };
  }
  const violation = ({ contentType, commentId = null, messageId = null, source }) =>
    value(
      `INSERT INTO moderation_violations (content_type, comment_id, message_id, author_id, source, category, rule_ids)
       VALUES ($1, $2, $3, $4, $5, 'INAPPROPRIATE_LANGUAGE', CASE WHEN $5::varchar = 'AUTO' THEN $6::bigint[] END)
       RETURNING violation_id`,
      [contentType, commentId, messageId, bao, source, [ruleId]],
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
      const n = await notificationsOf(bao);
      if (n > before) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return n - before;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return 0;
  }

  it('UTC021 show again a comment hidden by the automatic check', async () => {
    await openCurrentYear();
    const { commentId, violationId } = await hiddenComment();
    const reason = 'Máy nhận nhầm, câu này không vi phạm';
    const notified = await notificationsOf(bao);

    const result = await unhideViolation(manager, violationId, { reason });
    const told = await authorNotified(notified); // first, so a failed assert below leaves no late query behind

    assert.deepEqual(result, { violationId, status: 'UNHIDDEN', contentShown: true });
    assert.equal(await value('SELECT hidden_at FROM comments WHERE comment_id = $1', [commentId]), null);
    // Keeps its category and rule_ids; gets who, when and why. rule_ids is BIGINT[]: config/db.js parses a single
    // BIGINT as a number but not an array of them, so the ids come back as strings.
    assert.deepEqual(await violationRow(violationId), {
      source: 'AUTO', category: 'INAPPROPRIATE_LANGUAGE', rule_ids: [String(ruleId)], status: 'UNHIDDEN',
      unhidden_by: manager.userId, unhiddenAtSet: true, unhide_reason: reason,
    });
    // It stops counting as a violation (the statistics count ACTIVE rows only).
    assert.equal(await value(`SELECT COUNT(*) FROM moderation_violations WHERE author_id = $1 AND status = 'ACTIVE'`, [bao]), 0);
    assert.deepEqual(await lastLog('MODERATION_UNHIDE'), {
      user_id: manager.userId, target_type: 'MODERATION_VIOLATION', detail: { violationId, reason },
    });
    assert.equal(told, 1);
    assert.deepEqual(events, []); // a comment sends no real-time event
  });

  it('UTC022 show again a message hidden by the automatic check', async () => {
    await openCurrentYear();
    const { messageId, violationId } = await hiddenMessage();
    const reason = 'Máy nhận nhầm';
    const notified = await notificationsOf(bao);
    const members = (await pool.query(
      'SELECT user_id FROM group_members WHERE group_id = $1 AND left_at IS NULL ORDER BY user_id',
      [studentGroup],
    )).rows.map((r) => `user:${r.user_id}`);

    const result = await unhideViolation(manager, violationId, { reason });
    const told = await authorNotified(notified);

    assert.deepEqual(result, { violationId, status: 'UNHIDDEN', contentShown: true });
    assert.equal(await value('SELECT deleted_for_everyone_at FROM messages WHERE message_id = $1', [messageId]), null);
    assert.equal((await violationRow(violationId)).status, 'UNHIDDEN');
    assert.deepEqual(await lastLog('MODERATION_UNHIDE'), {
      user_id: manager.userId, target_type: 'MODERATION_VIOLATION', detail: { violationId, reason },
    });
    assert.equal(told, 1);
    // The active members of the chat get "message:restored" { groupId, messageId }.
    assert.deepEqual(
      events.map((e) => ({ ...e, rooms: [...e.rooms].sort() })),
      [{ rooms: [...members].sort(), event: 'message:restored', payload: { groupId: studentGroup, messageId } }],
    );
  });

  it('UTC023 a hidden message its sender then recalled stays hidden', async () => {
    await openCurrentYear();
    const { messageId, violationId } = await hiddenMessage({ recalledBy: bao });
    const reason = 'Xem lại thì không vi phạm';
    const before = (await pool.query(
      'SELECT deleted_for_everyone_at, deleted_for_everyone_by FROM messages WHERE message_id = $1',
      [messageId],
    )).rows[0];
    const notified = await notificationsOf(bao);

    const result = await unhideViolation(manager, violationId, { reason });

    assert.deepEqual(result, { violationId, status: 'UNHIDDEN', contentShown: false });
    assert.deepEqual(
      (await pool.query(
        'SELECT deleted_for_everyone_at, deleted_for_everyone_by FROM messages WHERE message_id = $1',
        [messageId],
      )).rows[0],
      before,
    );
    assert.equal((await violationRow(violationId)).status, 'UNHIDDEN');
    assert.deepEqual(await lastLog('MODERATION_UNHIDE'), {
      user_id: manager.userId, target_type: 'MODERATION_VIOLATION', detail: { violationId, reason },
    });
    // No "message:restored", and the author is not told.
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(events, []);
    assert.equal(await notificationsOf(bao), notified);
  });

  it('UTC024 a violation decided on a report', async () => {
    await openCurrentYear();
    const { commentId, violationId } = await hiddenComment('REPORT');
    const before = {
      violation: await violationRow(violationId),
      hiddenAt: await value('SELECT hidden_at FROM comments WHERE comment_id = $1', [commentId]),
      logs: await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'MODERATION_UNHIDE'`),
    };

    await assert.rejects(
      unhideViolation(manager, violationId, { reason: 'Gỡ ẩn giúp em' }),
      appError(409, 'MSG_VIOLATION_NOT_UNHIDABLE'),
    );

    assert.deepEqual({
      violation: await violationRow(violationId),
      hiddenAt: await value('SELECT hidden_at FROM comments WHERE comment_id = $1', [commentId]),
      logs: await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'MODERATION_UNHIDE'`),
    }, before);
    assert.equal(before.violation.status, 'ACTIVE');
  });

  it('UTC025 a reason of spaces only', async () => {
    await openCurrentYear();
    const { violationId } = await hiddenComment();
    const before = await violationRow(violationId);

    await assert.rejects(
      unhideViolation(manager, violationId, { reason: '   ' }),
      appError(400, 'MSG_UNHIDE_REASON_REQUIRED', { field: 'reason' }),
    );

    assert.deepEqual(await violationRow(violationId), before);
    assert.equal(before.status, 'ACTIVE');
  });
});
