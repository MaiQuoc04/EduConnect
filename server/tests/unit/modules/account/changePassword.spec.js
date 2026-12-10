// Report 5.1, sheet "account" (FE-01, QuocMDB): changePassword() – account.service.js, test cases UTC001..UTC010.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled
// back. tientdhs000421 (Trần Đăng Tiến): student 10A1, password Educonnect@2026, no phone. ducnkhs000426 (Nguyễn Khánh
// Đức): student 10A1, signed in with a temporary password.
import { beforeEach, describe, expect, test } from 'vitest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js';

const { changePassword } = await import('@src/modules/account/account.service.js');
const { pool } = await import('@src/config/db.js');
const { env } = await import('@src/config/env.js');

const PASSWORD = 'Educonnect@2026';

describe.skipIf(skipReason)('changePassword() – account.service.js', () => {
  rollbackEachTest();
  let tien;
  beforeEach(async () => {
    tien = { userId: await userId('tientdhs000421'), roles: ['STUDENT'], activeRole: 'STUDENT', mustChangePassword: false };
  });
  const changedTo = async (username, password) => {
    const row = (await pool.query('SELECT password_hash, must_change_password FROM users WHERE username = $1', [username])).rows[0];
    expect(row.must_change_password).toBe(false);
    expect(await bcrypt.compare(password, row.password_hash), 'the new password works').toBeTruthy();
  };

  test('UTC001 correct current + valid new password -> new token, password changed', async () => {
    const out = await changePassword({ user: tien, currentPassword: PASSWORD, newPassword: 'NewPass@2026' });
    expect(jwt.verify(out.token, env.jwt.secret).mustChangePassword).toBe(false);
    await changedTo('tientdhs000421', 'NewPass@2026');
  });
  test('UTC002 current password not given -> 400 MSG_REQUIRED', async () => {
    await expect(changePassword({ user: tien, currentPassword: '', newPassword: 'NewPass@2026' })).rejects.toMatchObject({ status: 400, code: 'MSG_REQUIRED' });
  });
  test('UTC003 new password empty -> 400 MSG_REQUIRED', async () => {
    await expect(changePassword({ user: tien, currentPassword: PASSWORD, newPassword: '' })).rejects.toMatchObject({ status: 400, code: 'MSG_REQUIRED' });
  });
  test('UTC004 wrong current password -> 400 MSG_WRONG_CURRENT_PASSWORD', async () => {
    await expect(changePassword({ user: tien, currentPassword: 'Wrong@123', newPassword: 'NewPass@2026' })).rejects.toMatchObject({ status: 400, code: 'MSG_WRONG_CURRENT_PASSWORD' });
  });
  test('UTC005 new password of 7 characters -> 400 MSG_PASSWORD_RULES [LENGTH]', async () => {
    await expect(changePassword({ user: tien, currentPassword: PASSWORD, newPassword: 'Abc@123' })).rejects.toMatchObject({ status: 400, code: 'MSG_PASSWORD_RULES', details: { failed: ['LENGTH'] } });
  });
  test('UTC006 new password of 8 characters -> changed', async () => {
    await changePassword({ user: tien, currentPassword: PASSWORD, newPassword: 'Abcd@123' });
    await changedTo('tientdhs000421', 'Abcd@123');
  });
  test('UTC007 new password = current password -> 400 MSG_PASSWORD_RULES [NOT_PREVIOUS]', async () => {
    await expect(changePassword({ user: tien, currentPassword: PASSWORD, newPassword: PASSWORD })).rejects.toMatchObject({ status: 400, code: 'MSG_PASSWORD_RULES', details: { failed: ['NOT_PREVIOUS'] } });
  });
  test('UTC008 new password contains the username -> 400 MSG_PASSWORD_RULES [NO_IDENTIFIER]', async () => {
    await expect(changePassword({ user: tien, currentPassword: PASSWORD, newPassword: 'Tientdhs000421@' })).rejects.toMatchObject({ status: 400, code: 'MSG_PASSWORD_RULES', details: { failed: ['NO_IDENTIFIER'] } });
  });
  test('UTC009 temporary password (ducnkhs000426): no current password needed -> changed', async () => {
    const duc = { userId: await userId('ducnkhs000426'), roles: ['STUDENT'], activeRole: 'STUDENT', mustChangePassword: true };
    const out = await changePassword({ user: duc, currentPassword: '', newPassword: 'NewPass@2026' });
    expect(jwt.verify(out.token, env.jwt.secret).mustChangePassword).toBe(false);
    await changedTo('ducnkhs000426', 'NewPass@2026');
  });
  test('UTC010 account locked after signing in -> 401 AUTH_INVALID', async () => {
    await pool.query(`UPDATE users SET status = 'LOCKED' WHERE user_id = $1`, [tien.userId]);
    await expect(changePassword({ user: tien, currentPassword: PASSWORD, newPassword: 'NewPass@2026' })).rejects.toMatchObject({ status: 401, code: 'AUTH_INVALID' });
    expect(await value('SELECT status FROM users WHERE user_id = $1', [tien.userId])).toBe('LOCKED');
  });
});
