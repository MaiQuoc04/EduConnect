// Report 5.1, sheet "moderation" (FE-08, AnhNT): parseMessageReport() UTC007..UTC013, resolveMessageReport()
// UTC014..UTC020 and readReportContext() UTC037..UTC040 – moderation.service.js. Chat message reports, moderation
// phase 5, business-rules §17, docs/moderation-plan.md.
// Converted from src/modules/moderation/moderation.service.test.js (node:test, small seed) on 11/12/2026: same 18
// cases, same expected results (docs/testing-guide.md, sections 5-7, 10 and 11).
// parseMessageReport is pure: its describe needs no database. The other two need the local test database with the
// full sample data (node scripts/dev-local-db.js --full); every test is rolled back.
//
// Seed-full data (small seed -> seed-full), all in 10A1 of 2026-2027:
//   binhnv  -> sm.binhnv        School Manager, the one who decides.
//   lannt   -> vuhtgv000015     Huỳnh Thành Vũ, TEACHER, homeroom teacher of 10A1 2026-2027 (guide table 11.2).
//                               Reports a message, and is the teacher refused in UTC040.
//   baopg   -> tientdhs000421   Trần Đăng Tiến (HS000421), student of 10A1 2026-2027 STUDYING. Its one ACTIVE
//                               moderation_violations row in seed-full does not matter here: every assertion about
//                               violations is filtered by the message_id the test has just created.
//   khanglm -> lydths000430     Đinh Thu Ly (HS000430), student of the same class (guide table 11.2).
// The usernames decide the order of the rows in UTC014 (reportsOf ORDER BY username): lydths000430 before
// vuhtgv000015, the same SPAM-then-HARASSMENT order the old pair khanglm / lannt gave.
// Every test moves 2026-2027 around CURRENT_DATE, as the old file did: moderation_violations.class_id is the author's
// class of the CURRENT school year (students.service findCurrentEnrollments), and that is what UTC014 and UTC018
// expect. Both students are also enrolled in 2027-2028 on the shared database (team promotion test data), which this
// makes irrelevant.
//   UTC017: the TC names the two reporters (NEEDS_SUPPORT by baopg, SPAM by lannt) but not the sender; the message is
//   the third person's, since nobody reports their own message.
//   UTC037: the TC says moderation.context_window "is not set (default 6)"; kept-shared.json holds it with the value
//   '6', so the test deletes that system_settings row inside its transaction to make the pre-condition true.
//   UTC037 again: the small seed had an empty chat, seed-full does not. The 20 messages the case needs are still
//   inserted by the test and get the highest message_ids of that group, and readReportContext picks its window by
//   message_id only (m.message_id <= / > the reported one), so the window still falls entirely inside those 20. The
//   old "this chat holds no message" guard is replaced by a count before and after.
// A HIDE tells the sender after COMMIT without waiting (notifyContentHidden, its own transaction): HIDE tests wait for
// that notification before they end, so no late query runs in the next test.
import { beforeEach, describe, expect, test } from 'vitest';
import { actorOf, lastLog, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

// students.service.js first: loaded first, moderation.service.js hits the import cycle of utils/moderationNotify.js
// (FEED_COLUMNS read before utils/feedInteractions.js has set it, ReferenceError) – same as schoolposts.spec.js.
await import('@src/modules/students/students.service.js');
const { parseMessageReport, resolveMessageReport, readReportContext } = await import('@src/modules/moderation/moderation.service.js');
const { MAX_REPORT_NOTE_LENGTH } = await import('@src/utils/commentReports.js');
const { pool } = await import('@src/config/db.js');

const TEACHER = 'vuhtgv000015';
const SENDER = 'tientdhs000421';
const OTHER_STUDENT = 'lydths000430';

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

describe('parseMessageReport() – moderation.service.js', () => {
  test('UTC007 a report with a reason and no note', () => {
    expect(parseMessageReport({ messageId: 12, reason: 'HARASSMENT' })).toEqual({
      messageId: 12, reason: 'HARASSMENT', note: null,
    });
  });

  test('UTC008 messageId as text, the note trimmed and in NFC', () => {
    const decomposed = '  Bạn ấy nói xấu em  '.normalize('NFD');
    expect(decomposed).not.toBe('  Bạn ấy nói xấu em  '.normalize('NFC'));

    expect(parseMessageReport({ messageId: '12', reason: 'OTHER', note: decomposed })).toEqual({
      messageId: 12, reason: 'OTHER', note: 'Bạn ấy nói xấu em'.normalize('NFC'),
    });
  });

  test('UTC009 OTHER without a note', () => {
    // objectContaining compares details for equality, as appError(400, code, details) did.
    expect(() => parseMessageReport({ messageId: 12, reason: 'OTHER' })).toThrow(
      expect.objectContaining({
        status: 400, code: 'MSG_REQUIRED', details: { field: 'note' }, message: 'Please describe the reason.',
      }),
    );
  });

  test('UTC010 a field outside messageId / reason / note', () => {
    expect(() => parseMessageReport({ messageId: 12, reason: 'SPAM', status: 'PENDING' })).toThrow(
      expect.objectContaining({ status: 400, code: 'MSG_INVALID_PARAM', details: { field: 'status' } }),
    );
  });

  test('UTC011 messageId 0', () => {
    expect(() => parseMessageReport({ messageId: 0, reason: 'SPAM' })).toThrow(
      expect.objectContaining({ status: 400, code: 'MSG_INVALID_PARAM', details: { field: 'messageId' } }),
    );
  });

  test('UTC012 a note of 500 characters is kept whole', () => {
    expect(MAX_REPORT_NOTE_LENGTH).toBe(500);
    const note = 'a'.repeat(500);

    const result = parseMessageReport({ messageId: 12, reason: 'SPAM', note });

    expect(result.note).toBe(note);
    expect([...result.note].length).toBe(500);
  });

  test('UTC013 a note of 501 characters', () => {
    expect(() => parseMessageReport({ messageId: 12, reason: 'SPAM', note: 'a'.repeat(501) })).toThrow(
      expect.objectContaining({ status: 400, code: 'MSG_INVALID_PARAM', details: { field: 'note' } }),
    );
  });
});

describe.skipIf(skipReason)('moderation of chat messages – moderation.service.js', () => {
  rollbackEachTest();

  let manager;
  let c10A1;
  let studentGroup;
  let users; // { teacher, sender, other } user ids
  beforeEach(async () => {
    manager = await actorOf('sm.binhnv', 'SCHOOL_MANAGER');
    c10A1 = await classIdOf('10A1', '2026-2027');
    studentGroup = await groupIdOf(c10A1, 'STUDENT');
    users = { teacher: await userId(TEACHER), sender: await userId(SENDER), other: await userId(OTHER_STUDENT) };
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
  const messagesInGroup = () => value('SELECT COUNT(*) FROM messages WHERE group_id = $1', [studentGroup]);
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

  describe('resolveMessageReport() – moderation.service.js', () => {
    test('UTC014 HIDE a message with two pending reports', async () => {
      await openCurrentYear();
      const id = await message(users.sender);
      await report(id, users.teacher, 'HARASSMENT');
      await report(id, users.other, 'SPAM');
      const senderNotifications = await notificationsOfUser(users.sender);

      const result = await resolveMessageReport(manager, id, { action: 'HIDE' });
      const told = await senderNotified(users.sender, senderNotifications); // first: no late query if an assert fails

      expect(result).toEqual({
        messageId: id, action: 'HIDE', status: 'RESOLVED', resolvedCount: 2, hidden: true, alreadyRemoved: false,
      });
      const row = await messageRow(id);
      expect(row.deleted_for_everyone_at).not.toBe(null);
      expect(row.deleted_for_everyone_by).toBe(null);
      expect(row.deleted_at).toBe(null);
      expect(await reportsOf(id)).toEqual([
        { username: OTHER_STUDENT, reason: 'SPAM', status: 'RESOLVED', resolved_by: manager.userId, support_note: null },
        { username: TEACHER, reason: 'HARASSMENT', status: 'RESOLVED', resolved_by: manager.userId, support_note: null },
      ]);
      expect(await violationsOf(id)).toEqual([{
        content_type: 'MESSAGE', message_id: id, comment_id: null, author_id: users.sender, class_id: c10A1,
        source: 'REPORT', category: 'HARASSMENT', rule_ids: null, status: 'ACTIVE',
      }]);
      expect(await lastLog('MESSAGE_REPORT_RESOLVE')).toEqual({
        user_id: manager.userId, target_type: 'MESSAGE', detail: { messageId: id, action: 'HIDE', hasSupportNote: false },
      });
      expect(told).toBe(1);
    });

    test('UTC015 KEEP a message with one pending SPAM report', async () => {
      await openCurrentYear();
      const id = await message(users.sender);
      await report(id, users.other, 'SPAM');
      const before = await messageRow(id);
      const notifications = await countOf('notifications');

      const result = await resolveMessageReport(manager, id, { action: 'KEEP' });

      expect(result).toEqual({
        messageId: id, action: 'KEEP', status: 'DISMISSED', resolvedCount: 1, hidden: false, alreadyRemoved: false,
      });
      expect(await messageRow(id)).toEqual(before);
      expect(await reportsOf(id)).toEqual([
        { username: OTHER_STUDENT, reason: 'SPAM', status: 'DISMISSED', resolved_by: manager.userId, support_note: null },
      ]);
      expect(await violationsOf(id)).toEqual([]);
      expect(await countOf('notifications')).toBe(notifications); // nobody is told
      expect(await lastLog('MESSAGE_REPORT_RESOLVE')).toEqual({
        user_id: manager.userId, target_type: 'MESSAGE', detail: { messageId: id, action: 'KEEP', hasSupportNote: false },
      });
    });

    test('UTC016 HIDE when the only pending report asks for support', async () => {
      await openCurrentYear();
      const id = await message(users.sender);
      await report(id, users.other, 'NEEDS_SUPPORT');
      const before = { message: await messageRow(id), reports: await reportsOf(id), logs: await countOf('activity_logs') };

      const err = await resolveMessageReport(manager, id, { action: 'HIDE', supportNote: 'Đã gặp và trao đổi với học sinh' })
        .then(() => null, (e) => e);
      expect(err).toMatchObject({ status: 400, code: 'MSG_REPORT_SUPPORT_ONLY' });
      expect(err.details).toEqual({ field: 'action' });

      // Nothing saved: the message stays visible, the report stays pending without the note, no violation, no log.
      expect({ message: await messageRow(id), reports: await reportsOf(id), logs: await countOf('activity_logs') })
        .toEqual(before);
      expect(before.message.deleted_for_everyone_at).toBe(null);
      expect(await violationsOf(id)).toEqual([]);
    });

    test('UTC017 KEEP without the support note while a NEEDS_SUPPORT report is pending', async () => {
      await openCurrentYear();
      const id = await message(users.other);
      await report(id, users.sender, 'NEEDS_SUPPORT');
      await report(id, users.teacher, 'SPAM');
      const before = { message: await messageRow(id), reports: await reportsOf(id), logs: await countOf('activity_logs') };

      const err = await resolveMessageReport(manager, id, { action: 'KEEP' }).then(() => null, (e) => e);
      expect(err).toMatchObject({ status: 400, code: 'MSG_SUPPORT_NOTE_REQUIRED' });
      expect(err.details).toEqual({ field: 'supportNote' });

      expect({ message: await messageRow(id), reports: await reportsOf(id), logs: await countOf('activity_logs') })
        .toEqual(before);
    });

    test('UTC018 HIDE a message its sender recalled after the report', async () => {
      await openCurrentYear();
      const id = await message(users.sender);
      await report(id, users.teacher, 'HARASSMENT', { minutesAgo: 5 });
      await pool.query(
        'UPDATE messages SET deleted_for_everyone_at = NOW(), deleted_for_everyone_by = $2 WHERE message_id = $1',
        [id, users.sender],
      );
      const before = await messageRow(id);
      const senderNotifications = await notificationsOfUser(users.sender);

      const result = await resolveMessageReport(manager, id, { action: 'HIDE' });
      const told = await senderNotified(users.sender, senderNotifications);

      expect(result).toEqual({
        messageId: id, action: 'HIDE', status: 'RESOLVED', resolvedCount: 1, hidden: false, alreadyRemoved: true,
      });
      // The message itself is not touched: it stays recalled by its sender. No 'message:deleted' event is sent: that
      // event is only sent when hidden is true (see result above).
      expect(await messageRow(id)).toEqual(before);
      expect(before.deleted_for_everyone_by).toBe(users.sender);
      expect(await reportsOf(id)).toEqual([
        { username: TEACHER, reason: 'HARASSMENT', status: 'RESOLVED', resolved_by: manager.userId, support_note: null },
      ]);
      // The evidence is kept: a REPORT violation is written anyway.
      expect(await violationsOf(id)).toEqual([{
        content_type: 'MESSAGE', message_id: id, comment_id: null, author_id: users.sender, class_id: c10A1,
        source: 'REPORT', category: 'HARASSMENT', rule_ids: null, status: 'ACTIVE',
      }]);
      expect(await lastLog('MESSAGE_REPORT_RESOLVE')).toEqual({
        user_id: manager.userId,
        target_type: 'MESSAGE',
        detail: { messageId: id, action: 'HIDE', hasSupportNote: false, alreadyRemoved: true },
      });
      expect(told).toBe(1);
    });

    test('UTC019 every report already RESOLVED', async () => {
      await openCurrentYear();
      const id = await message(users.sender);
      await report(id, users.teacher, 'HARASSMENT', { status: 'RESOLVED' });
      const before = {
        message: await messageRow(id), reports: await reportsOf(id), violations: await countOf('moderation_violations'),
        logs: await countOf('activity_logs'),
      };

      await expect(resolveMessageReport(manager, id, { action: 'HIDE' }))
        .rejects.toMatchObject({ status: 409, code: 'MSG_REPORT_ALREADY_HANDLED' });

      expect({
        message: await messageRow(id), reports: await reportsOf(id), violations: await countOf('moderation_violations'),
        logs: await countOf('activity_logs'),
      }).toEqual(before);
    });

    test('UTC020 a message nobody has reported', async () => {
      await openCurrentYear();
      const id = await message(users.sender);
      expect(await reportsOf(id)).toEqual([]);
      const before = { message: await messageRow(id), logs: await countOf('activity_logs') };

      await expect(resolveMessageReport(manager, id, { action: 'KEEP' }))
        .rejects.toMatchObject({ status: 404, code: 'MSG_REPORT_NOT_FOUND' });

      expect({ message: await messageRow(id), logs: await countOf('activity_logs') }).toEqual(before);
    });
  });

  describe('readReportContext() – moderation.service.js', () => {
    // 20 messages in the STUDENT group of 10A1 (in message_id order); the 10th is the sender's, with one pending
    // report. Seed-full already holds messages in that chat, so these 20 are the newest: they take the highest
    // message_ids, which is what readReportContext orders its window by.
    async function chatOf20() {
      const before = await messagesInGroup();
      const senders = [users.teacher, users.other];
      const ids = [];
      for (let n = 1; n <= 20; n += 1) {
        ids.push(await message(n === 10 ? users.sender : senders[n % 2], `Tin nhắn số ${n}`));
      }
      expect(await messagesInGroup()).toBe(before + 20);
      await report(ids[9], users.other, 'HARASSMENT');
      return ids;
    }

    test('UTC037 6 messages before, the reported one and 6 after', async () => {
      await openCurrentYear();
      // Pre-condition: moderation.context_window is not set (kept-shared.json holds it with '6').
      await pool.query(`DELETE FROM system_settings WHERE setting_key = 'moderation.context_window'`);
      const ids = await chatOf20();
      const reported = ids[9];
      const reason = 'Kiểm tra ngữ cảnh trước khi quyết định';

      const result = await readReportContext(manager, reported, { reason });

      expect(result.window).toBe(6);
      expect(result.messages.length).toBe(13);
      // From that chat only, in order: the 4th..16th of the 20, the 10th marked as the reported one.
      expect(result.messages.map((m) => m.messageId)).toEqual(ids.slice(3, 16));
      expect(result.messages.filter((m) => m.isReported).map((m) => m.messageId)).toEqual([reported]);
      expect(result.group.groupId).toBe(studentGroup);
      expect(await lastLog('CHAT_CONTEXT_VIEW')).toEqual({
        user_id: manager.userId,
        target_type: 'MESSAGE',
        detail: { reportMessageId: reported, groupId: studentGroup, reason },
      });
      // Read only: the report stays pending.
      expect((await reportsOf(reported)).map((r) => r.status)).toEqual(['PENDING']);
    });

    test('UTC038 no reason', async () => {
      await openCurrentYear();
      const id = await message(users.sender);
      await report(id, users.other, 'HARASSMENT');
      const logs = await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`);

      const err = await readReportContext(manager, id, {}).then(() => null, (e) => e);
      expect(err).toMatchObject({ status: 400, code: 'MSG_VIEW_REASON_REQUIRED' });
      expect(err.details).toEqual({ field: 'reason' });

      expect(await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`)).toBe(logs);
    });

    test('UTC039 every report already decided', async () => {
      await openCurrentYear();
      const id = await message(users.sender);
      await report(id, users.other, 'HARASSMENT', { status: 'DISMISSED' });
      const logs = await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`);

      await expect(readReportContext(manager, id, { reason: 'Xem lại' }))
        .rejects.toMatchObject({ status: 403, code: 'MSG_REPORT_CLOSED' });

      expect(await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`)).toBe(logs);
    });

    test('UTC040 a teacher is refused', async () => {
      await openCurrentYear();
      const id = await message(users.sender);
      await report(id, users.other, 'HARASSMENT');
      const logs = await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`);

      await expect(readReportContext(await actorOf(TEACHER, 'TEACHER'), id, { reason: 'Xem thử' }))
        .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });

      expect(await value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'CHAT_CONTEXT_VIEW'`)).toBe(logs);
    });
  });
});
