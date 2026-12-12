// Report 5.1, sheet "conversations" (FE-06, KhanhND): sendMessage() – conversations.service.js, UTC001..UTC024, and
// openDirect() – direct.service.js, UTC025..UTC035.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled
// back. Seed-full data, class 10A1 of 2026-2027 (general group "10A1", student group "10A1 – Học sinh"):
//   tientdhs000421 Trần Đăng Tiến, student of 10A1 (parents ph.trungtk1, ph.hangtq)   lydths000430 student of 10A1
//   vuhtgv000015   homeroom of 10A1, in the teacher group     anbghs000418 student of 11D1 only
//   sm.binhnv      School Manager, member of the teacher group "Giáo viên toàn trường"
// None of these pairs has a 1-1 chat in seed-full. Moderation rule "đồ ngu" (HARASSMENT) from kept-shared.json.
// Inside the transaction: the nickname "Bin" of tientdhs000421 in 10A1, locked accounts, transfers, the next-year class
// 11A1 of 2027-2028 (seed-full, no student yet) with students added. Test files are written under UPLOAD_DIR (local
// storage) and removed at the end.
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { actorOf, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js';

await import('@src/routes.js');
const { listMessages, sendMessage } = await import('@src/modules/conversations/conversations.service.js');
const { openDirect } = await import('@src/modules/conversations/direct.service.js');
const { refreshModerationRules } = await import('@src/utils/moderationRules.js');
const { uploadRoot } = await import('@src/utils/storage.js');
const { pool } = await import('@src/config/db.js');

const A = 'tientdhs000421';
const B = 'lydths000430';
const HOMEROOM = 'vuhtgv000015';
const PARENT_A = 'ph.trungtk1';
const PARENT_A2 = 'ph.hangtq';
const OTHER_CLASS = 'anbghs000418';
const ROLE = { [A]: 'STUDENT', [B]: 'STUDENT', [OTHER_CLASS]: 'STUDENT', [PARENT_A]: 'PARENT', [PARENT_A2]: 'PARENT', 'sm.binhnv': 'SCHOOL_MANAGER' };
const BAD = 'Bạn là đồ ngu';
const KEY = '3f2b8c1e-9d4a-4c6b-8e21-5a7d90b1c234';

const num = (sql, params) => value(sql, params).then(Number);
const id = (username) => userId(username).then(Number);
const actor = (username) => actorOf(username, ROLE[username] ?? 'TEACHER');
const classId = (name, year = '2026-2027') =>
  num(
    `SELECT c.class_id FROM classes c JOIN school_years sy USING (school_year_id)
     WHERE c.class_name = $1 AND sy.year_name = $2 AND c.deleted_at IS NULL`,
    [name, year],
  );
const groupOf = async (name, type = 'GENERAL', year = '2026-2027') =>
  num('SELECT group_id FROM groups WHERE class_id = $1 AND group_type = $2', [await classId(name, year), type]);
const teacherGroup = () => num(`SELECT group_id FROM groups WHERE group_type = 'TEACHER_SCHOOL' AND deleted_at IS NULL`);
const lock = (username) => pool.query(`UPDATE users SET status = 'LOCKED' WHERE username = $1`, [username]);
const endYear = () => pool.query(`UPDATE school_years SET end_date = CURRENT_DATE - 1 WHERE year_name = '2026-2027'`);
const transfer = async (username) =>
  pool.query(
    `UPDATE class_enrollments SET status = 'TRANSFERRED', left_at = NOW()
     WHERE class_id = $2 AND student_id = (SELECT student_id FROM students WHERE user_id = $1)`,
    [await id(username), await classId('10A1')],
  );
// The students join class 11A1 of 2027-2028 (not started) and its general group.
async function joinNextYear(usernames) {
  const cls = await classId('11A1', '2027-2028');
  const group = await groupOf('11A1', 'GENERAL', '2027-2028');
  for (const u of usernames) {
    await pool.query('INSERT INTO class_enrollments (student_id, class_id) SELECT student_id, $2 FROM students WHERE user_id = $1', [
      await id(u),
      cls,
    ]);
    await pool.query('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)', [group, await id(u)]);
  }
  return group;
}
async function settle() {
  for (let i = 0; i < 3; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 30));
    await pool.query('SELECT 1');
  }
}

// A message of `sender` in a group, inserted directly (deletedForEveryone: deleted for everyone by its sender).
async function addMessage(groupId, sender, { deletedForEveryone = false } = {}) {
  return num(
    `INSERT INTO messages (group_id, sender_id, content, deleted_for_everyone_at, deleted_for_everyone_by, message_type)
     VALUES ($1, $2::bigint, 'Tin nhắn kiểm thử', CASE WHEN $3::boolean THEN NOW() END, CASE WHEN $3::boolean THEN $2::bigint END, 'TEXT')
     RETURNING message_id`,
    [groupId, await id(sender), deletedForEveryone],
  );
}
// n PDF files already uploaded to messages/<folder>/: the attachments of a request.
const written = new Set(); // files this suite wrote, removed at the end
function uploaded(folder, n) {
  return Array.from({ length: n }, (_, i) => {
    const key = `messages/${folder}/kiem-thu-${i + 1}.pdf`;
    fs.mkdirSync(path.join(uploadRoot, 'messages', String(folder)), { recursive: true });
    fs.writeFileSync(path.join(uploadRoot, key), '%PDF-1.4 kiem thu');
    written.add(path.join(uploadRoot, key));
    return { storageKey: key, bucket: 'attachments', fileName: `tep-${i + 1}.pdf` };
  });
}
const send = async (who, groupId, body) => sendMessage(await actor(who), groupId, body);
const textCount = (groupId) => num(`SELECT COUNT(*) FROM messages WHERE group_id = $1 AND message_type = 'TEXT'`, [groupId]);
const directOf = async (a, b) => (await openDirect(await actor(a), { userId: await id(b) })).groupId;

const READ_ONLY = { status: 409, code: 'MSG_GROUP_READ_ONLY', message: 'The school year has ended; the group is read only.' };
const GROUP_404 = { status: 404, code: 'MSG_GROUP_NOT_FOUND', message: 'Group not found.' };
const REPLY_INVALID = { status: 400, code: 'MSG_REPLY_INVALID', message: 'This message can no longer be answered.' };
const NOT_ALLOWED = { status: 403, code: 'MSG_DIRECT_NOT_ALLOWED', message: 'You can only write to people of your classes.' };

describe.skipIf(skipReason)('conversations (local test database)', () => {
  beforeAll(async () => {
    await refreshModerationRules();
  });
  afterAll(() => {
    for (const file of written) fs.rmSync(file, { force: true });
    for (const dir of new Set([...written].map((f) => path.dirname(f)))) {
      if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
    }
  });
  rollbackEachTest();
  afterEach(settle); // runs before the rollback (after-hooks run in reverse order)

  describe('sendMessage() – conversations.service.js', () => {
    test('UTC001 tientdhs000421 sends "Chào cả lớp" in the general group of 10A1 -> TEXT message, nickname "Bin", last_read_at set', async () => {
      const g = await groupOf('10A1');
      await pool.query(
        `UPDATE class_enrollments SET nickname = 'Bin'
         WHERE class_id = $2 AND student_id = (SELECT student_id FROM students WHERE user_id = $1)`,
        [await id(A), await classId('10A1')],
      );
      const before = await textCount(g);
      const r = await send(A, g, { content: 'Chào cả lớp' });
      expect(r).toMatchObject({ content: 'Chào cả lớp', senderId: await id(A), senderNickname: 'Bin', type: 'TEXT', replyTo: null });
      expect(await textCount(g)).toBe(before + 1);
      expect(
        await value('SELECT last_read_at > NOW() - INTERVAL \'1 minute\' FROM group_members WHERE group_id = $1 AND user_id = $2', [
          g,
          await id(A),
        ]),
      ).toBe(true);
    });

    test('UTC002 reply to message M1 of lydths000430 -> replyTo { state OK, messageId M1, senderId lydths000430 }', async () => {
      const g = await groupOf('10A1');
      const m1 = await addMessage(g, B);
      const r = await send(A, g, { content: 'Vâng', replyToMessageId: m1 });
      expect(r.replyTo).toMatchObject({ state: 'OK', messageId: m1, senderId: await id(B) });
    });

    test('UTC003 content not sent, 1 uploaded file -> content null, 1 attachment tep-1.pdf', async () => {
      const g = await groupOf('10A1');
      const r = await send(A, g, { attachments: uploaded(g, 1) });
      expect(r.content).toBe(null);
      expect(r.attachments.map((a) => a.fileName)).toEqual(['tep-1.pdf']);
      expect(await num('SELECT COUNT(*) FROM attachments WHERE message_id = $1', [r.messageId])).toBe(1);
    });

    test('UTC004 same clientMessageId K sent again -> the first message, no new row', async () => {
      const g = await groupOf('10A1');
      const first = await send(A, g, { content: 'Lần đầu', clientMessageId: KEY });
      const before = await textCount(g);
      const r = await send(A, g, { content: 'Gửi lại', clientMessageId: KEY });
      expect(r).toMatchObject({ messageId: first.messageId, content: 'Lần đầu' });
      expect(await textCount(g)).toBe(before);
    });

    test('UTC005 same clientMessageId K after the school year ended -> the first message (no read-only check)', async () => {
      const g = await groupOf('10A1');
      const first = await send(A, g, { content: 'Lần đầu', clientMessageId: KEY });
      await endYear();
      expect((await send(A, g, { content: 'Gửi lại', clientMessageId: KEY })).messageId).toBe(first.messageId);
    });

    test('UTC006 1-1 chat D with lydths000430, "Chào Ly" -> saved in D, senderNickname null', async () => {
      const d = await directOf(A, B);
      const r = await send(A, d, { content: 'Chào Ly' });
      expect(r).toMatchObject({ groupId: d, content: 'Chào Ly', senderNickname: null });
    });

    test('UTC007 content of 2000 characters (maximum) -> saved', async () => {
      const r = await send(A, await groupOf('10A1'), { content: 'a'.repeat(2000) });
      expect(r.content).toHaveLength(2000);
    });

    test('UTC008 content of 2001 characters -> 400 MSG_MESSAGE_TOO_LONG', async () => {
      await expect(send(A, await groupOf('10A1'), { content: 'a'.repeat(2001) })).rejects.toMatchObject({
        status: 400,
        code: 'MSG_MESSAGE_TOO_LONG',
        message: 'A message has at most 2000 characters.',
      });
    });

    test('UTC009 10 uploaded files (maximum) -> 10 attachments', async () => {
      const g = await groupOf('10A1');
      expect((await send(A, g, { content: 'Tài liệu', attachments: uploaded(g, 10) })).attachments).toHaveLength(10);
    });

    test('UTC010 11 uploaded files -> 400 MSG_TOO_MANY_ATTACHMENTS', async () => {
      const g = await groupOf('10A1');
      await expect(send(A, g, { content: 'Tài liệu', attachments: uploaded(g, 11) })).rejects.toMatchObject({
        status: 400,
        code: 'MSG_TOO_MANY_ATTACHMENTS',
        message: 'At most 10 files can be attached.',
      });
    });

    test('UTC011 content "   " (spaces only) -> 400 MSG_MESSAGE_EMPTY', async () => {
      await expect(send(A, await groupOf('10A1'), { content: '   ' })).rejects.toMatchObject({
        status: 400,
        code: 'MSG_MESSAGE_EMPTY',
        message: 'The message is empty.',
      });
    });

    test('UTC012 clientMessageId "abc" -> 400 MSG_INVALID_INPUT', async () => {
      await expect(send(A, await groupOf('10A1'), { content: 'Chào', clientMessageId: 'abc' })).rejects.toMatchObject({
        status: 400,
        code: 'MSG_INVALID_INPUT',
        message: 'clientMessageId must be a UUID.',
      });
    });

    test('UTC013 a file uploaded to the folder of another group -> 400 MSG_INVALID_PARAM', async () => {
      await expect(send(A, await groupOf('10A1'), { content: 'Chào', attachments: uploaded(987654, 1) })).rejects.toMatchObject({
        status: 400,
        code: 'MSG_INVALID_PARAM',
        message: 'Invalid value for "attachments".',
      });
    });

    test('UTC014 a file of messages/<groupId>/ never uploaded -> 400 MSG_UPLOAD_FAILED', async () => {
      const g = await groupOf('10A1');
      const file = { storageKey: `messages/${g}/khong-co.pdf`, bucket: 'attachments', fileName: 'khong-co.pdf' };
      await expect(send(A, g, { content: 'Chào', attachments: [file] })).rejects.toMatchObject({
        status: 400,
        code: 'MSG_UPLOAD_FAILED',
        message: 'An attached file was not found. Please upload it again.',
      });
    });

    test('UTC015 reply to M1 deleted for everyone -> 400 MSG_REPLY_INVALID', async () => {
      const g = await groupOf('10A1');
      const m1 = await addMessage(g, B, { deletedForEveryone: true });
      await expect(send(A, g, { content: 'Vâng', replyToMessageId: m1 })).rejects.toMatchObject(REPLY_INVALID);
    });

    test('UTC016 reply to M1 of the student group of 10A1 -> 400 MSG_REPLY_INVALID', async () => {
      const m1 = await addMessage(await groupOf('10A1', 'STUDENT'), B);
      await expect(send(A, await groupOf('10A1'), { content: 'Vâng', replyToMessageId: m1 })).rejects.toMatchObject(REPLY_INVALID);
    });

    test('UTC017 anbghs000418 (student of 11D1) writes in the general group of 10A1 -> 404 MSG_GROUP_NOT_FOUND', async () => {
      await expect(send(OTHER_CLASS, await groupOf('10A1'), { content: 'Chào' })).rejects.toMatchObject(GROUP_404);
    });

    test('UTC018 sm.binhnv writes in the general group of 10A1 -> 403 MSG_CHAT_NO_ACCESS', async () => {
      await expect(send('sm.binhnv', await groupOf('10A1'), { content: 'Chào' })).rejects.toMatchObject({
        status: 403,
        code: 'MSG_CHAT_NO_ACCESS',
        message: 'The School Manager does not see class chats.',
      });
    });

    test('UTC019 sm.binhnv left the teacher group, writes in it -> 403 MSG_CHAT_NOT_MEMBER', async () => {
      const g = await teacherGroup();
      await pool.query('UPDATE group_members SET left_at = NOW() WHERE group_id = $1 AND user_id = $2', [g, await id('sm.binhnv')]);
      await expect(send('sm.binhnv', g, { content: 'Chào' })).rejects.toMatchObject({
        status: 403,
        code: 'MSG_CHAT_NOT_MEMBER',
        message: 'You are not a member of this chat.',
      });
    });

    test('UTC020 school year 2026-2027 ended yesterday -> 409 MSG_GROUP_READ_ONLY', async () => {
      const g = await groupOf('10A1');
      await endYear();
      await expect(send(A, g, { content: 'Chào' })).rejects.toMatchObject(READ_ONLY);
    });

    test('UTC021 1-1 chat D, lydths000430 LOCKED after that -> 409 MSG_DIRECT_LOCKED', async () => {
      const d = await directOf(A, B);
      await lock(B);
      await expect(send(A, d, { content: 'Chào' })).rejects.toMatchObject({
        status: 409,
        code: 'MSG_DIRECT_LOCKED',
        message: 'This account is locked.',
      });
    });

    test('UTC022 1-1 chat D, lydths000430 left 10A1 (TRANSFERRED) -> 409 MSG_DIRECT_OUT_OF_SCOPE', async () => {
      const d = await directOf(A, B);
      await transfer(B);
      await expect(send(A, d, { content: 'Chào' })).rejects.toMatchObject({
        status: 409,
        code: 'MSG_DIRECT_OUT_OF_SCOPE',
        message: 'You can no longer write to this person.',
      });
    });

    test('UTC023 "Bạn là đồ ngu" -> hidden (isModerated), only the sender reads it, one violation, sender notified', async () => {
      const g = await groupOf('10A1');
      const personal = async () =>
        num(
          `SELECT COUNT(*) FROM notifications n JOIN notification_recipients r USING (notification_id)
           WHERE r.user_id = $1 AND n.is_personal`,
          [await id(A)],
        );
      const notesBefore = await personal();
      const r = await send(A, g, { content: BAD });
      await settle();
      expect(r).toMatchObject({ isModerated: true, content: BAD, moderation: { hidden: true, category: 'HARASSMENT' } });
      const seen = (await listMessages(await actor(B), g, {})).messages.find((m) => m.messageId === r.messageId);
      expect(seen).toMatchObject({ content: null, isModerated: true });
      expect(await num('SELECT COUNT(*) FROM moderation_violations WHERE message_id = $1 AND author_id = $2', [r.messageId, await id(A)])).toBe(1);
      expect(await personal()).toBe(notesBefore + 1);
    });

    test('UTC024 tientdhs000421 writes in the general group of 11A1 of 2027-2028 (not started) -> 404 MSG_GROUP_NOT_FOUND', async () => {
      const next = await joinNextYear([A, B]);
      await expect(send(A, next, { content: 'Chào' })).rejects.toMatchObject(GROUP_404);
    });
  });

  describe('openDirect() – direct.service.js', () => {
    const open = async (who, other) => openDirect(await actor(who), { userId: other });
    async function expectNew(r, a, b) {
      expect(r.created).toBe(true);
      const [x, y] = [await id(a), await id(b)];
      const { rows } = await pool.query(
        'SELECT group_type AS "type", direct_key AS "key", class_id AS "classId", group_name AS "name" FROM groups WHERE group_id = $1',
        [r.groupId],
      );
      expect(rows[0]).toEqual({ type: 'DIRECT', key: `${Math.min(x, y)}_${Math.max(x, y)}`, classId: null, name: null });
      expect(
        await num('SELECT COUNT(*) FROM group_members WHERE group_id = $1 AND left_at IS NULL AND user_id = ANY($2::bigint[])', [
          r.groupId,
          [x, y],
        ]),
      ).toBe(2);
    }

    test('UTC025 tientdhs000421 opens a chat with lydths000430 (same class, none yet) -> created DIRECT chat', async () => {
      await expectNew(await open(A, await id(B)), A, B);
    });

    test('UTC026 sm.binhnv opens a chat with vuhtgv000015 (teacher group) -> created DIRECT chat', async () => {
      await expectNew(await open('sm.binhnv', await id(HOMEROOM)), 'sm.binhnv', HOMEROOM);
    });

    test('UTC027 lydths000430 opens the chat D that tientdhs000421 opened -> { groupId: D, created: false }', async () => {
      const d = await directOf(A, B);
      expect(await open(B, await id(A))).toEqual({ groupId: d, created: false });
    });

    test('UTC028 chat D exists, lydths000430 LOCKED after that -> { groupId: D, created: false }', async () => {
      const d = await directOf(A, B);
      await lock(B);
      expect(await open(A, await id(B))).toEqual({ groupId: d, created: false });
    });

    test('UTC029 userId = 0 -> 400 MSG_DIRECT_NOT_ALLOWED "Please choose someone to write to."', async () => {
      await expect(open(A, 0)).rejects.toMatchObject({
        status: 400,
        code: 'MSG_DIRECT_NOT_ALLOWED',
        message: 'Please choose someone to write to.',
      });
    });

    test('UTC030 userId = tientdhs000421 (self) -> 400 MSG_DIRECT_SELF', async () => {
      await expect(open(A, await id(A))).rejects.toMatchObject({
        status: 400,
        code: 'MSG_DIRECT_SELF',
        message: 'You cannot write to yourself.',
      });
    });

    test('UTC031 ph.trungtk1 opens a chat with ph.hangtq (LOCKED) -> 409 MSG_DIRECT_LOCKED', async () => {
      await lock(PARENT_A2);
      await expect(open(PARENT_A, await id(PARENT_A2))).rejects.toMatchObject({
        status: 409,
        code: 'MSG_DIRECT_LOCKED',
        message: 'This account is locked.',
      });
    });

    test('UTC032 tientdhs000421 (10A1) opens a chat with anbghs000418 (11D1) -> 403 MSG_DIRECT_NOT_ALLOWED', async () => {
      await expect(open(A, await id(OTHER_CLASS))).rejects.toMatchObject(NOT_ALLOWED);
    });

    test('UTC033 sm.binhnv opens a chat with tientdhs000421 -> 403 MSG_DIRECT_NOT_ALLOWED', async () => {
      await expect(open('sm.binhnv', await id(A))).rejects.toMatchObject(NOT_ALLOWED);
    });

    test('UTC034 school year 2026-2027 ended yesterday, no chat yet -> 403 MSG_DIRECT_NOT_ALLOWED', async () => {
      await endYear();
      await expect(open(A, await id(B))).rejects.toMatchObject(NOT_ALLOWED);
    });

    test('UTC035 tientdhs000421 and anbghs000418 share only 11A1 of 2027-2028 (not started) -> 403 MSG_DIRECT_NOT_ALLOWED', async () => {
      await joinNextYear([A, OTHER_CLASS]);
      await expect(open(A, await id(OTHER_CLASS))).rejects.toMatchObject(NOT_ALLOWED);
    });
  });
});
