// Report 5.1, sheet "utils" (shared, LinhNM): planUsernames() – username.js, UTC024..UTC035 (business-rules §3).
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled back.
// Seed data: seed-full (same as the shared DB since 30/11/2026); the stems used here are free in it, each case
// inserts the usernames it needs taken.
// Moved from src/utils/username.test.js (node:test): same cases, Vitest syntax.
import { describe, expect, test } from 'vitest';
import { rollbackEachTest, skipReason } from '../../helpers/localDb.js'; // ALWAYS first

const { planUsernames } = await import('@src/utils/username.js');
const { pool } = await import('@src/config/db.js');

const NAME = 'Nguyễn Thế Khải'; // stem khaint: free in seed-full (ph.anhnt / ph.anhnt1 already exist there)
const account = (roles, extra, fullName = NAME) => ({ fullName, roles, ...extra });
const studentAccount = account(['STUDENT'], { student: { studentCode: 'HS0123' } });
const parentAccount = account(['PARENT']);

describe.skipIf(skipReason)('planUsernames() – username.js', () => {
  rollbackEachTest();

  const plan = (accounts) => planUsernames(pool, accounts);
  const take = (...usernames) =>
    pool.query(
      "INSERT INTO users (username, password_hash, full_name) SELECT u, 'x', 'Tài khoản thử' FROM unnest($1::text[]) AS u",
      [usernames],
    );

  test('UTC024 student: name + student code', async () => {
    expect(await plan([studentAccount])).toEqual(['khainths0123']);
  });

  test('UTC025 teacher: name + teacher code', async () => {
    expect(await plan([account(['TEACHER'], { teacher: { teacherCode: 'GV0042' } })])).toEqual(['khaintgv0042']);
  });

  test('UTC026 prefixes of School Manager, Parent, System Admin', async () => {
    const names = await plan([
      account(['SCHOOL_MANAGER']),
      account(['PARENT'], {}, 'Trần Văn Bình'),
      account(['SYSTEM_ADMIN'], {}, 'Lê Hoa'),
    ]);
    expect(names).toEqual(['sm.khaint', 'ph.binhtv', 'sa.hoal']);
  });

  test('UTC027 several roles: the Teacher format wins', async () => {
    const names = await plan([account(['TEACHER', 'PARENT', 'SCHOOL_MANAGER'], { teacher: { teacherCode: 'GV0042' } })]);
    expect(names).toEqual(['khaintgv0042']);
  });

  test('UTC028 same stem twice in one list', async () => {
    expect(await plan([parentAccount, account(['PARENT'], {}, 'Ngô Thị Khải')])).toEqual(['ph.khaint', 'ph.khaint1']);
  });

  test('UTC029 takes the next free number', async () => {
    await take('ph.khaint', 'ph.khaint1');
    expect(await plan([parentAccount])).toEqual(['ph.khaint2']);
  });

  test('UTC030 numbers a taken student username', async () => {
    await take('khainths0123');
    expect(await plan([studentAccount])).toEqual(['khainths01231']);
  });

  test('UTC031 only stem + digits counts as taken', async () => {
    await take('ph.khaintx', 'phxkhaint', 'ph.khaint.1');
    expect(await plan([parentAccount])).toEqual(['ph.khaint']);
  });

  test('UTC032 removes accents and đ', async () => {
    expect(await plan([account(['PARENT'], {}, 'Đặng Đức Đạt')])).toEqual(['ph.datdd']);
  });

  test('UTC033 never empty, never all digits', async () => {
    const names = await plan([account(['PARENT'], {}, '!!!'), account(['SCHOOL_MANAGER'], {}, '2024')]);
    expect(names).toEqual(['ph.user', 'sm.u2024']);
  });

  test('UTC034 empty list sends no query', async () => {
    const noDb = { query: () => expect.fail('no query expected') };
    expect(await planUsernames(noDb, [])).toEqual([]);
  });

  test('UTC035 no code: the name only', async () => {
    const names = await plan([account(['TEACHER'], { teacher: { teacherCode: '' } }), account(['SCHOOL_MANAGER'])]);
    expect(names).toEqual(['khaint', 'sm.khaint']);
  });
});
