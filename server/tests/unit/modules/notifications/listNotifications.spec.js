// Report 5.1, sheet "notifications" (FE-09, QuocMDB): listNotifications() – notifications.service.js, UTC001..UTC010.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled
// back. Seed-full accounts: ph.trungtk1 (Trần Khánh Trung, parent of tientdhs000421 – 10A1) and ph.nampd (Phạm Đức Nam,
// parent of the twins sonpdhs000561 Phạm Đức Sơn and dieppkhs000562 Phạm Kim Diệp – 10A1). Their seeded PARENT rows are
// replaced inside the test transaction: ph.trungtk1 gets exactly 25 rows (#1 newest .. #25 oldest; #1-#3 unread,
// #3-#4 personal); ph.nampd gets 3 rows about Sơn and 2 about Diệp.
import { beforeEach, describe, expect, test } from 'vitest';
import { actorOf, rollbackEachTest, skipReason, value } from '../../../helpers/localDb.js';

// Load the modules in the app's order (routes.js): notifications.service is part of an import cycle.
await import('@src/routes.js');
const { listNotifications } = await import('@src/modules/notifications/notifications.service.js');
const { pool } = await import('@src/config/db.js');

const studentIdOf = (username) =>
  value('SELECT s.student_id FROM students s JOIN users u ON u.user_id = s.user_id WHERE u.username = $1', [username]);

async function giveNotifications(user, items) {
  await pool.query('DELETE FROM notification_recipients WHERE user_id = $1 AND role_code = $2', [user.userId, 'PARENT']);
  for (const [i, it] of items.entries()) {
    const id = await value(
      `INSERT INTO notifications (type, title, is_personal, created_at)
       VALUES ('SYSTEM', $1, $2, NOW() - make_interval(mins => $3::int)) RETURNING notification_id`,
      [`Thông báo ${i + 1}`, it.personal ?? false, i + 1],
    );
    await pool.query(
      `INSERT INTO notification_recipients (notification_id, user_id, role_code, student_id, read_at)
       VALUES ($1, $2, 'PARENT', $3, CASE WHEN $4::boolean THEN NULL ELSE NOW() END)`,
      [id, user.userId, it.studentId ?? null, it.unread ?? false],
    );
  }
}

describe.skipIf(skipReason)('listNotifications() – notifications.service.js', () => {
  rollbackEachTest();
  let trung;
  let nam;
  let son;
  let diep;
  beforeEach(async () => {
    trung = await actorOf('ph.trungtk1', 'PARENT');
    nam = await actorOf('ph.nampd', 'PARENT');
    son = await studentIdOf('sonpdhs000561');
    diep = await studentIdOf('dieppkhs000562');
    const tien = await studentIdOf('tientdhs000421');
    await giveNotifications(
      trung,
      Array.from({ length: 25 }, (_, i) => ({ studentId: tien, unread: i < 3, personal: i === 2 || i === 3 })),
    );
    await giveNotifications(nam, [
      { studentId: son }, { studentId: diep }, { studentId: son }, { studentId: diep }, { studentId: son },
    ]);
  });
  const titles = (out) => out.items.map((n) => n.title);

  test('UTC001 no filter, no paging -> 20 newest, total 25, page 1, pageSize 20', async () => {
    const out = await listNotifications(trung, {});
    expect(out.items.length).toBe(20);
    expect(out.items[0].title).toBe('Thông báo 1');
    expect([out.total, out.page, out.pageSize, out.unreadCount]).toEqual([25, 1, 20, 3]);
  });
  test('UTC002 page = 2 -> the 5 remaining items', async () => {
    const out = await listNotifications(trung, { page: '2' });
    expect(titles(out)).toEqual(['Thông báo 21', 'Thông báo 22', 'Thông báo 23', 'Thông báo 24', 'Thông báo 25']);
  });
  test('UTC003 personal = "1" -> only the 2 personal items', async () => {
    const out = await listNotifications(trung, { personal: '1' });
    expect(titles(out)).toEqual(['Thông báo 3', 'Thông báo 4']);
    expect(out.total).toBe(2);
  });
  test('UTC004 unread = "1" -> only the 3 unread items', async () => {
    const out = await listNotifications(trung, { unread: '1' });
    expect(titles(out)).toEqual(['Thông báo 1', 'Thông báo 2', 'Thông báo 3']);
  });
  test('UTC005 personal = "1" and unread = "1" -> only items both personal and unread', async () => {
    const out = await listNotifications(trung, { personal: '1', unread: '1' });
    expect(titles(out)).toEqual(['Thông báo 3']);
  });
  test('UTC006 ph.nampd, studentId = sonpdhs000561 -> only items about Sơn', async () => {
    const out = await listNotifications(nam, { studentId: String(son) });
    expect(out.total).toBe(3);
    expect(out.items.every((n) => n.studentId === son)).toBeTruthy();
    expect(out.children.map((c) => c.studentId).sort()).toEqual([son, diep].sort());
  });
  test('UTC007 studentId = "abc" -> 400 MSG_INVALID_PARAM', async () => {
    await expect(listNotifications(nam, { studentId: 'abc' })).rejects.toMatchObject({ status: 400, code: 'MSG_INVALID_PARAM' });
  });
  test('UTC008 studentId = "0" -> 400 MSG_INVALID_PARAM', async () => {
    // "0" is a non-empty string, so it reaches the integer >= 1 check.
    await expect(listNotifications(nam, { studentId: '0' })).rejects.toMatchObject({ status: 400, code: 'MSG_INVALID_PARAM' });
  });
  test('UTC009 pageSize = 100 -> capped at 50 (all 25 items)', async () => {
    const out = await listNotifications(trung, { pageSize: '100' });
    expect(out.pageSize).toBe(50);
    expect(out.items.length).toBe(25);
  });
  test('UTC010 pageSize = 0 -> default 20', async () => {
    const out = await listNotifications(trung, { pageSize: '0' });
    expect(out.pageSize).toBe(20);
    expect(out.items.length).toBe(20);
  });
});
