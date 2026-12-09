// Unit tests of the chat message reports (moderation phase 5, FE-08, business-rules §17, docs/moderation-plan.md):
// parseMessageReport (body of POST /moderation/message-reports), resolveMessageReport (HIDE / KEEP) and
// readReportContext ("Xem hội thoại xung quanh"), AnhNT 10/12/2026.
// Test cases: docs/testcases-5.1-phan-cua-Anh.md, sheet moderation, parseMessageReport() UTC007..UTC013,
// resolveMessageReport() UTC014..UTC020, readReportContext() UTC037..UTC040 (one it() per row, named by its UTC code).
// parseMessageReport is pure: its describe needs no database. The others need the local test database
// (src/testing/localDb.js, node scripts/dev-local-db.js).
//
// Data used: the seed has no chat message and no report, so every test inserts its own in the STUDENT group of 10A1
// 2026-2027 ("10A1 – Học sinh": lannt, baopg, khanglm). binhnv is the School Manager who decides; lannt (TEACHER) is
// refused in UTC040. Every test moves 2026-2027 around CURRENT_DATE (moderation_violations.class_id is the author's
// class of the current school year).
//   UTC017: the TC names the two reporters (NEEDS_SUPPORT by baopg, SPAM by lannt) but not the sender; the message is
//   khanglm's, since nobody reports their own message.
//   UTC037: the TC says moderation.context_window "is not set (default 6)"; the schema inserts it with the value '6',
//   so the test deletes that system_settings row inside its transaction to make the pre-condition true.
// A HIDE tells the sender after COMMIT without waiting (notifyContentHidden, its own transaction): HIDE tests wait for
// that notification before they end, so no late query runs in the next test.
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { actorOf, appError, lastLog, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

// students.service.js first: loaded first, moderation.service.js hits the import cycle of utils/moderationNotify.js
// (FEED_COLUMNS read before utils/feedInteractions.js has set it, ReferenceError) – same as schoolposts.test.js.
await import('../students/students.service.js');
const { parseMessageReport, resolveMessageReport, readReportContext } = await import('./moderation.service.js');
const { MAX_REPORT_NOTE_LENGTH } = await import('../../utils/commentReports.js');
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

describe('parseMessageReport', () => {
  it('UTC007 a report with a reason and no note', () => {
    assert.deepEqual(parseMessageReport({ messageId: 12, reason: 'HARASSMENT' }), {
      messageId: 12, reason: 'HARASSMENT', note: null,
    });
  });

  it('UTC008 messageId as text, the note trimmed and in NFC', () => {
    const decomposed = '  Bạn ấy nói xấu em  '.normalize('NFD');
    assert.notEqual(decomposed, '  Bạn ấy nói xấu em  '.normalize('NFC'));

    assert.deepEqual(parseMessageReport({ messageId: '12', reason: 'OTHER', note: decomposed }), {
      messageId: 12, reason: 'OTHER', note: 'Bạn ấy nói xấu em'.normalize('NFC'),
    });
  });

  it('UTC009 OTHER without a note', () => {
    assert.throws(
      () => parseMessageReport({ messageId: 12, reason: 'OTHER' }),
      appError(400, 'MSG_REQUIRED', { field: 'note' }),
    );
    assert.throws(() => parseMessageReport({ messageId: 12, reason: 'OTHER' }), { message: 'Please describe the reason.' });
  });

  it('UTC010 a field outside messageId / reason / note', () => {
    assert.throws(
      () => parseMessageReport({ messageId: 12, reason: 'SPAM', status: 'PENDING' }),
      appError(400, 'MSG_INVALID_PARAM', { field: 'status' }),
    );
  });

  it('UTC011 messageId 0', () => {
    assert.throws(
      () => parseMessageReport({ messageId: 0, reason: 'SPAM' }),
      appError(400, 'MSG_INVALID_PARAM', { field: 'messageId' }),
    );
  });

  it('UTC012 a note of 500 characters is kept whole', () => {
    assert.equal(MAX_REPORT_NOTE_LENGTH, 500);
    const note = 'a'.repeat(500);

    const result = parseMessageReport({ messageId: 12, reason: 'SPAM', note });

    assert.equal(result.note, note);
    assert.equal([...result.note].length, 500);
  });

  it('UTC013 a note of 501 characters', () => {
    assert.throws(
      () => parseMessageReport({ messageId: 12, reason: 'SPAM', note: 'a'.repeat(501) }),
      appError(400, 'MSG_INVALID_PARAM', { field: 'note' }),
    );
  });
});

describe('moderation of chat messages', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  let manager;
  let c10A1;
  let studentGroup;
  let users; // { lannt, baopg, khanglm } user ids
  beforeEach(async () => {
    manager = await actorOf('binhnv', 'SCHOOL_MANAGER');
    c10A1 = await classIdOf('10A1', '2026-2027');
    studentGroup = await groupIdOf(c10A1, 'STUDENT');
    users = { lannt: await userId('lannt'), baopg: await userId('baopg'), khanglm: await userId('khanglm') };
  });

  // A text message of `sender` in the STUDENT group of 10A1.
  const message = (sender, content = 'Tin nhắn thử') =>
    value(
      `INSERT INTO messages (group_id, sender_id, content, sent_at) VALUES ($1, $2, $3, NOW()) RETURNING message_id`,
      [studentGroup, sender, content],
    );
  // A report; a decided one (RESOLVED / DISMISSED) also gets resolved_by / resolved_at (message_reports_resolved_check).
  const report = (messageId, reporter, reason, { status = 'PENDING', minutesAgo = 0 } = {}) =>
    pool.query(
      `INSERT INTO message_reports (message_id, reported_by, reason, status, resolved_by, resolved_at, support_note, created_at)
       VALUES ($1, $2, $3::varchar, $4::varchar, CASE WHEN $4::varchar = 'PENDING' THEN NULL ELSE $5::bigint END,
               CASE WHEN $4::varchar = 'PENDING' THEN NULL ELSE NOW() END,
               CASE WHEN $4::varchar <> 'PENDING' AND $3::varchar = 'NEEDS_SUPPORT' THEN 'Đã hỗ trợ' END,
               NOW() - make_interval(mins => $6::int))`,
      [messageId, reporter, reason, status, manager.userId, minutesAgo],
    );
  const messageRow = async (id) =>
    (await pool.query(
      `SELECT deleted_at, deleted_for_everyone_at, deleted_for_everyone_by, content FROM messages WHERE message_id = $1`,
      [id],
    )).rows[0];
  const reportsOf = async (id) =>
    (await pool.query(
      `SELECT u.username, r.reason, r.status, r.resolved_by, r.support_note FROM message_reports r
       JOIN users u ON u.user_id = r.reported_by WHERE r.message_id = $1 ORDER BY u.username`,
      [id],
    )).rows;
  const violationsOf = async (id) =>
    (await pool.query(
      `SELECT content_type, message_id, comment_id, author_id, class_id, source, category, rule_ids, status
       FROM moderation_violations WHERE message_id = $1`,
      [id],
    )).rows;
  const countOf = (table) => value(`SELECT COUNT(*) FROM ${table}`);
  // The sender's notification of a HIDE is written after COMMIT without being awaited: wait for it (at most ~2 s).
  async function senderNotified(senderId, before) {
    for (let i = 0; i < 200; i += 1) {
      const n = await value('SELECT COUNT(*) FROM notification_recipients WHERE user_id = $1', [senderId]);
      if (n > before) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return n - before;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return 0;
  }
  const notificationsOfUser = (uid) => value('SELECT COUNT(*) FROM notification_recipients WHERE user_id = $1', [uid]);

  describe('resolveMessageReport', () => {
    it('UTC014 HIDE a message with two pending reports', async () => {
      await openCurrentYear();
      const id = await message(users.baopg);
      await report(id, users.lannt, 'HARASSMENT');
      await report(id, users.khanglm, 'SPAM');
      const baoNotifications = await notificationsOfUser(users.baopg);

      const result = await resolveMessageReport(manager, id, { action: 'HIDE' });
      const told = await senderNotified(users.baopg, baoNotifications); // first: no late query if an assert fails

      assert.deepEqual(result, {
        messageId: id, action: 'HIDE', status: 'RESOLVED', resolvedCount: 2, hidden: true, alreadyRemoved: false,
      });
      const row = await messageRow(id);
      assert.notEqual(row.deleted_for_everyone_at, null);
      assert.equal(row.deleted_for_everyone_by, null);
      assert.equal(row.deleted_at, null);
      assert.deepEqual(await reportsOf(id), [
        { username: 'khanglm', reason: 'SPAM', status: 'RESOLVED', resolved_by: manager.userId, support_note: null },
        { username: 'lannt', reason: 'HARASSMENT', status: 'RESOLVED', resolved_by: manager.userId, support_note: null },
      ]);
      assert.deepEqual(await violationsOf(id), [{
        content_type: 'MESSAGE', message_id: id, comment_id: null, author_id: users.baopg, class_id: c10A1,
        source: 'REPORT', category: 'HARASSMENT', rule_ids: null, status: 'ACTIVE',
      }]);
      const log = await lastLog('MESSAGE_REPORT_RESOLVE');
      assert.deepEqual(log, {
        user_id: manager.userId, target_type: 'MESSAGE', detail: { messageId: id, action: 'HIDE', hasSupportNote: false },
      });
      assert.equal(told, 1);
    });

    it('UTC015 KEEP a message with one pending SPAM report', async () => {
      await openCurrentYear();
      const id = await message(users.baopg);
      await report(id, users.khanglm, 'SPAM');
      const before = await messageRow(id);
      const notifications = await countOf('notifications');

      const result = await resolveMessageReport(manager, id, { action: 'KEEP' });

      assert.deepEqual(result, {
        messageId: id, action: 'KEEP', status: 'DISMISSED', resolvedCount: 1, hidden: false, alreadyRemoved: false,
      });
      assert.deepEqual(await messageRow(id), before);
      assert.deepEqual(await reportsOf(id), [
        { username: 'khanglm', reason: 'SPAM', status: 'DISMISSED', resolved_by: manager.userId, support_note: null },
      ]);
      assert.deepEqual(await violationsOf(id), []);
      assert.equal(await countOf('notifications'), notifications); // nobody is told
      assert.deepEqual(await lastLog('MESSAGE_REPORT_RESOLVE'), {
        user_id: manager.userId, target_type: 'MESSAGE', detail: { messageId: id, action: 'KEEP', hasSupportNote: false },
      });
    });

    it('UTC016 HIDE when the only pending report asks for support', async () => {
      await openCurrentYear();
      const id = await message(users.baopg);
      await report(id, users.khanglm, 'NEEDS_SUPPORT');
      const before = { message: await messageRow(id), reports: await reportsOf(id), logs: await countOf('activity_logs') };

      await assert.rejects(
        resolveMessageReport(manager, id, { action: 'HIDE', supportNote: 'Đã gặp và trao đổi với học sinh' }),
        appError(400, 'MSG_REPORT_SUPPORT_ONLY', { field: 'action' }),
      );

      // Nothing saved: the message stays visible, the report stays pending without the note, no violation, no log.
      assert.deepEqual(
        { message: await messageRow(id), reports: await reportsOf(id), logs: await countOf('activity_logs') },
        before,
      );
      assert.equal(before.message.deleted_for_everyone_at, null);
      assert.deepEqual(await violationsOf(id), []);
    });

    it('UTC017 KEEP without the support note while a NEEDS_SUPPORT report is pending', async () => {
      await openCurrentYear();
      const id = await message(users.khanglm);
      await report(id, users.baopg, 'NEEDS_SUPPORT');
      await report(id, users.lannt, 'SPAM');
      const before = { message: await messageRow(id), reports: await reportsOf(id), logs: await countOf('activity_logs') };

      await assert.rejects(
        resolveMessageReport(manager, id, { action: 'KEEP' }),
        appError(400, 'MSG_SUPPORT_NOTE_REQUIRED', { field: 'supportNote' }),
      );

      assert.deepEqual(
        { message: await messageRow(id), reports: await reportsOf(id), logs: await countOf('activity_logs') },
        before,
      );
    });

    it('UTC018 HIDE a message its sender recalled after the report', async () => {
      await openCurrentYear();
      const id = await message(users.baopg);
      await report(id, users.lannt, 'HARASSMENT', { minutesAgo: 5 });
      await pool.query(
        'UPDATE messages SET deleted_for_everyone_at = NOW(), deleted_for_everyone_by = $2 WHERE message_id = $1',
        [id, users.baopg],
      );
      const before = await messageRow(id);
      const baoNotifications = await notificationsOfUser(users.baopg);

      const result = await resolveMessageReport(manager, id, { action: 'HIDE' });
      const told = await senderNotified(users.baopg, baoNotifications);

      assert.deepEqual(result, {
        messageId: id, action: 'HIDE', status: 'RESOLVED', resolvedCount: 1, hidden: false, alreadyRemoved: true,
      });
      // The message itself is not touched: it stays recalled by baopg. No 'message:deleted' event is sent: that
      // event is only sent when hidden is true (see result above).
      assert.deepEqual(await messageRow(id), before);
      assert.equal(before.deleted_for_everyone_by, users.baopg);
      assert.deepEqual(await reportsOf(id), [
        { username: 'lannt', reason: 'HARASSMENT', status: 'RESOLVED', resolved_by: manager.userId, support_note: null },
      ]);
      // The evidence is kept: a REPORT violation is written anyway.
      assert.deepEqual(await violationsOf(id), [{
        content_type: 'MESSAGE', message_id: id, comment_id: null, author_id: users.baopg, class_id: c10A1,
        source: 'REPORT', category: 'HARASSMENT', rule_ids: null, status: 'ACTIVE',
      }]);
      assert.deepEqual(await lastLog('MESSAGE_REPORT_RESOLVE'), {
        user_id: manager.userId,
        target_type: 'MESSAGE',
        detail: { messageId: id, action: 'HIDE', hasSupportNote: false, alreadyRemoved: true },
      });
      assert.equal(told, 1);
    });

    it('UTC019 every report already RESOLVED', async () => {
      await openCurrentYear();
      const id = await message(users.baopg);
      await report(id, users.lannt, 'HARASSMENT', { status: 'RESOLVED' });
      const before = {
        message: await messageRow(id), reports: await reportsOf(id), violations: await countOf('moderation_violations'),
        logs: await countOf('activity_logs'),
      };

      await assert.rejects(
        resolveMessageReport(manager, id, { action: 'HIDE' }),
        appError(409, 'MSG_REPORT_ALREADY_HANDLED'),
      );

      assert.deepEqual({
        message: await messageRow(id), reports: await reportsOf(id), violations: await countOf('moderation_violations'),
        logs: await countOf('activity_logs'),
      }, before);
    });

    it('UTC020 a message nobody has reported', async () => {
      await openCurrentYear();
      const id = await message(users.baopg);
      assert.deepEqual(await reportsOf(id), []);
      const before = { message: await messageRow(id), logs: await countOf('activity_logs') };

      await assert.rejects(resolveMessageReport(manager, id, { action: 'KEEP' }), appError(404, 'MSG_REPORT_NOT_FOUND'));

      assert.deepEqual({ message: await messageRow(id), logs: await countOf('activity_logs') }, before);
    });
  });

  describe('readReportContext', () => {
    // 20 messages in the STUDENT group of 10A1 (in message_id order); the 10th is baopg's, with one pending report.
    async function chatOf20() {
      assert.equal(await value('SELECT COUNT(*) FROM messages WHERE group_id = $1', [studentGroup]), 0);
      const senders = [users.lannt, users.khanglm];
      const ids = [];
      for (let n = 1; n <= 20; n += 1) {
        ids.push(await message(n === 10 ? users.baopg : senders[n % 2], `Tin nhắn số ${n}`));
      }
      await report(ids[9], users.khanglm, 'HARASSMENT');
      return ids;
    }

    it('UTC037 6 messages before, the reported one and 6 after', async () => {
      await openCurrentYear();
      // Pre-condition: moderation.context_window is not set (the schema inserts it with '6').
      await pool.query(`DELETE FROM system_settings WHERE setting_key = 'moderation.context_window'`);
      const ids = await chatOf20();
      const reported = ids[9];
      const reason = 'Kiểm tra ngữ cảnh trước khi quyết định';

      const result = await readReportContext(manager, reported, { reason });

      assert.equal(result.window, 6);
      assert.equal(result.messages.length, 13);
      // From that chat only, in order: the 4th..16th messages, the 10th marked as the reported one.
      assert.deepEqual(result.messages.map((m) => m.messageId), ids.slice(3, 16));
      assert.deepEqual(result.messages.filter((m) => m.isReported).map((m) => m.messageId), [reported]);
      assert.equal(result.group.groupId, studentGroup);
      assert.deepEqual(await lastLog('CHAT_CONTEXT_VIEW'), {
        user_id: manager.userId,
        target_type: 'MESSAGE',
        detail: { reportMessageId: reported, groupId: studentGroup, reason },
      });
      // Read only: the report stays pending.
      assert.deepEqual((await reportsOf(reported)).map((r) => r.status), ['PENDING']);
    });

    it('UTC038 no reason', async () => {
      await openCurrentYear();
      const id = await message(users.baopg);
      await report(id, users.khanglm, 'HARASSMENT');
      const logs = await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`);

      await assert.rejects(
        readReportContext(manager, id, {}),
        appError(400, 'MSG_VIEW_REASON_REQUIRED', { field: 'reason' }),
      );

      assert.equal(await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`), logs);
    });

    it('UTC039 every report already decided', async () => {
      await openCurrentYear();
      const id = await message(users.baopg);
      await report(id, users.khanglm, 'HARASSMENT', { status: 'DISMISSED' });
      const logs = await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`);

      await assert.rejects(readReportContext(manager, id, { reason: 'Xem lại' }), appError(403, 'MSG_REPORT_CLOSED'));

      assert.equal(await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`), logs);
    });

    it('UTC040 a teacher is refused', async () => {
      await openCurrentYear();
      const id = await message(users.baopg);
      await report(id, users.khanglm, 'HARASSMENT');
      const logs = await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`);

      await assert.rejects(
        readReportContext(await actorOf('lannt', 'TEACHER'), id, { reason: 'Xem thử' }),
        appError(403, 'FORBIDDEN'),
      );

      assert.equal(await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`), logs);
    });
  });
});
