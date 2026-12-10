// Report 5.1, sheet "account" (FE-01, QuocMDB): changePassword() – account.service.js, test cases UTC001..UTC010.
// Needs the local test database (node scripts/dev-local-db.js, small seed); every test is rolled back.
// baopg: student, password Educonnect@2026, no phone. tramlnb: signed in with a temporary password.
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
  let bao;
  beforeEach(async () => {
    bao = { userId: await userId('baopg'), roles: ['STUDENT'], activeRole: 'STUDENT', mustChangePassword: false };
  });
  const changedTo = async (username, password) => {
    const row = (await pool.query('SELECT password_hash, must_change_password FROM users WHERE username = $1', [username])).rows[0];
    expect(row.must_change_password).toBe(false);
    expect(await bcrypt.compare(password, row.password_hash), 'the new password works').toBeTruthy();
  };

  test('UTC001 correct current + valid new password -> new token, password changed', async () => {
    const out = await changePassword({ user: bao, currentPassword: PASSWORD, newPassword: 'NewPass@2026' });
    expect(jwt.verify(out.token, env.jwt.secret).mustChangePassword).toBe(false);
    await changedTo('baopg', 'NewPass@2026');
  });
  test('UTC002 current password not given -> 400 MSG_REQUIRED', async () => {
    await expect(changePassword({ user: bao, currentPassword: '', newPassword: 'NewPass@2026' })).rejects.toMatchObject({ status: 400, code: 'MSG_REQUIRED' });
  });
  test('UTC003 new password empty -> 400 MSG_REQUIRED', async () => {
    await expect(changePassword({ user: bao, currentPassword: PASSWORD, newPassword: '' })).rejects.toMatchObject({ status: 400, code: 'MSG_REQUIRED' });
  });
  test('UTC004 wrong current password -> 400 MSG_WRONG_CURRENT_PASSWORD', async () => {
    await expect(changePassword({ user: bao, currentPassword: 'Wrong@123', newPassword: 'NewPass@2026' })).rejects.toMatchObject({ status: 400, code: 'MSG_WRONG_CURRENT_PASSWORD' });
  });
  test('UTC005 new password of 7 characters -> 400 MSG_PASSWORD_RULES [LENGTH]', async () => {
    await expect(changePassword({ user: bao, currentPassword: PASSWORD, newPassword: 'Abc@123' })).rejects.toMatchObject({ status: 400, code: 'MSG_PASSWORD_RULES', details: { failed: ['LENGTH'] } });
  });
  test('UTC006 new password of 8 characters -> changed', async () => {
    await changePassword({ user: bao, currentPassword: PASSWORD, newPassword: 'Abcd@123' });
    await changedTo('baopg', 'Abcd@123');
  });
  test('UTC007 new password = current password -> 400 MSG_PASSWORD_RULES [NOT_PREVIOUS]', async () => {
    await expect(changePassword({ user: bao, currentPassword: PASSWORD, newPassword: PASSWORD })).rejects.toMatchObject({ status: 400, code: 'MSG_PASSWORD_RULES', details: { failed: ['NOT_PREVIOUS'] } });
  });
  test('UTC008 new password contains the username -> 400 MSG_PASSWORD_RULES [NO_IDENTIFIER]', async () => {
    await expect(changePassword({ user: bao, currentPassword: PASSWORD, newPassword: 'Baopg@2026' })).rejects.toMatchObject({ status: 400, code: 'MSG_PASSWORD_RULES', details: { failed: ['NO_IDENTIFIER'] } });
  });
  test('UTC009 temporary password (tramlnb): no current password needed -> changed', async () => {
    const tram = { userId: await userId('tramlnb'), roles: ['STUDENT'], activeRole: 'STUDENT', mustChangePassword: true };
    const out = await changePassword({ user: tram, currentPassword: '', newPassword: 'NewPass@2026' });
    expect(jwt.verify(out.token, env.jwt.secret).mustChangePassword).toBe(false);
    await changedTo('tramlnb', 'NewPass@2026');
  });
  test('UTC010 account locked after signing in -> 401 AUTH_INVALID', async () => {
    await pool.query(`UPDATE users SET status = 'LOCKED' WHERE user_id = $1`, [bao.userId]);
    await expect(changePassword({ user: bao, currentPassword: PASSWORD, newPassword: 'NewPass@2026' })).rejects.toMatchObject({ status: 401, code: 'AUTH_INVALID' });
    expect(await value('SELECT status FROM users WHERE user_id = $1', [bao.userId])).toBe('LOCKED');
  });
});
