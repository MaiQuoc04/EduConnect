// Unit tests of planUsernames (business-rules §3). R5.1 Unit Test, sheet `utils`, UTC024–UTC035.
// Needs the local test database (src/testing/localDb.js).
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { rollbackEachTest, skipReason } from '../testing/localDb.js';

const { planUsernames } = await import('./username.js');
const { pool } = await import('../config/db.js');

const NAME = 'Nguyễn Thế Anh';
const account = (roles, extra, fullName = NAME) => ({ fullName, roles, ...extra });
const studentAccount = account(['STUDENT'], { student: { studentCode: 'HS0123' } });
const parentAccount = account(['PARENT']);

describe('planUsernames', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  const plan = (accounts) => planUsernames(pool, accounts);
  const take = (...usernames) =>
    pool.query(
      "INSERT INTO users (username, password_hash, full_name) SELECT u, 'x', 'Tài khoản thử' FROM unnest($1::text[]) AS u",
      [usernames],
    );

  it('UTC024 student: name + student code', async () => {
    assert.deepEqual(await plan([studentAccount]), ['anhnths0123']);
  });

  it('UTC025 teacher: name + teacher code', async () => {
    assert.deepEqual(await plan([account(['TEACHER'], { teacher: { teacherCode: 'GV0042' } })]), ['anhntgv0042']);
  });

  it('UTC026 prefixes of School Manager, Parent, System Admin', async () => {
    const names = await plan([
      account(['SCHOOL_MANAGER']),
      account(['PARENT'], {}, 'Trần Văn Bình'),
      account(['SYSTEM_ADMIN'], {}, 'Lê Hoa'),
    ]);
    assert.deepEqual(names, ['sm.anhnt', 'ph.binhtv', 'sa.hoal']);
  });

  it('UTC027 several roles: the Teacher format wins', async () => {
    const names = await plan([account(['TEACHER', 'PARENT', 'SCHOOL_MANAGER'], { teacher: { teacherCode: 'GV0042' } })]);
    assert.deepEqual(names, ['anhntgv0042']);
  });

  it('UTC028 same stem twice in one list', async () => {
    assert.deepEqual(await plan([parentAccount, account(['PARENT'], {}, 'Ngô Thị Anh')]), ['ph.anhnt', 'ph.anhnt1']);
  });

  it('UTC029 takes the next free number', async () => {
    await take('ph.anhnt', 'ph.anhnt1');
    assert.deepEqual(await plan([parentAccount]), ['ph.anhnt2']);
  });

  it('UTC030 numbers a taken student username', async () => {
    await take('anhnths0123');
    assert.deepEqual(await plan([studentAccount]), ['anhnths01231']);
  });

  it('UTC031 only stem + digits counts as taken', async () => {
    await take('ph.anhntx', 'phxanhnt', 'ph.anhnt.1');
    assert.deepEqual(await plan([parentAccount]), ['ph.anhnt']);
  });

  it('UTC032 removes accents and đ', async () => {
    assert.deepEqual(await plan([account(['PARENT'], {}, 'Đặng Đức Đạt')]), ['ph.datdd']);
  });

  it('UTC033 never empty, never all digits', async () => {
    const names = await plan([account(['PARENT'], {}, '!!!'), account(['SCHOOL_MANAGER'], {}, '2024')]);
    assert.deepEqual(names, ['ph.user', 'sm.u2024']);
  });

  it('UTC034 empty list sends no query', async () => {
    const noDb = { query: () => assert.fail('no query expected') };
    assert.deepEqual(await planUsernames(noDb, []), []);
  });

  it('UTC035 no code: the name only', async () => {
    const names = await plan([account(['TEACHER'], { teacher: { teacherCode: '' } }), account(['SCHOOL_MANAGER'])]);
    assert.deepEqual(names, ['anhnt', 'sm.anhnt']);
  });
});
