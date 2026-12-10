// Report 5.1, sheet "auth" (FE-01, QuocMDB): signIn() UTC001..UTC015, verifyPasswordOtp() UTC016..UTC027,
// requestAdminPasswordReset() UTC028..UTC039 – auth.service.js. One test per test case, named by its ID.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full, the same accounts as
// the shared database); every test is rolled back. Accounts (seed-full):
//   tientdhs000421  Trần Đăng Tiến, student 10A1, has an email, no phone
//   vuhtgv000015    Huỳnh Thành Vũ, teacher (homeroom 10A1), phone 0912120015
//   ph.minhnq       Nguyễn Quang Minh, parent, LOCKED, phone 0935350042
//   sa.huynq        Nguyễn Quốc Huy, System Admin
//   ducnkhs000426   Nguyễn Khánh Đức, student 10A1, temporary password (must change it)
//   lydths000430    Đinh Thu Ly, student 10A1, no email, no phone
//   vutngv000006    Trần Nhật Vũ, Teacher + Parent
// Every seed password is Educonnect@2026.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { lastLog, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js';

// Outgoing mail is replaced by a mock: no email leaves the test, and UTC029 can check what would be sent.
vi.mock('@src/utils/mailer.js', () => ({ sendMail: vi.fn(async () => null) }));
const { sendMail } = await import('@src/utils/mailer.js');
const { signIn, verifyPasswordOtp, requestAdminPasswordReset } = await import('@src/modules/auth/auth.service.js');
const { pool } = await import('@src/config/db.js');
const { env } = await import('@src/config/env.js');

const PASSWORD = 'Educonnect@2026';
const STUDENT = 'tientdhs000421'; // student with an email
const setUser = (username, sql, params = []) =>
  pool.query(`UPDATE users SET ${sql} WHERE username = $${params.length + 1}`, [...params, username]);
const logCount = (action, username) =>
  value(
    `SELECT COUNT(*) FROM activity_logs WHERE action = $1 AND user_id IS NOT DISTINCT FROM (SELECT user_id FROM users WHERE username = $2)`,
    [action, username],
  );

describe.skipIf(skipReason)('auth.service.js (local test database)', () => {
  rollbackEachTest();

  describe('signIn() – auth.service.js', () => {
    beforeEach(async () => {
      await pool.query('UPDATE users SET failed_login_count = 0, locked_until = NULL');
      await pool.query('UPDATE maintenance_announcements SET deleted_at = NOW() WHERE deleted_at IS NULL');
    });
    const maintenanceNow = async () =>
      pool.query(
        `INSERT INTO maintenance_announcements (title, message, start_at, end_at, created_by)
         VALUES ('Bảo trì', 'Hệ thống đang bảo trì', NOW() - INTERVAL '1 hour', NOW() + INTERVAL '1 hour', $1)`,
        [Number(await userId('sa.huynq'))],
      );
    const okSignIn = async (identifier, username, { mustChange = false } = {}) => {
      const before = Number(await logCount('LOGIN_SUCCESS', username));
      const out = await signIn({ identifier, password: PASSWORD });
      expect(out.user.username).toBe(username);
      expect(jwt.verify(out.token, env.jwt.secret)).toBeTruthy();
      expect(out.activeRole).toBe(out.roles[0]);
      expect(out.user.mustChangePassword).toBe(mustChange);
      expect(Number(await logCount('LOGIN_SUCCESS', username))).toBe(before + 1);
      return out;
    };

    test('UTC001 username + correct password -> token, first role, counter reset, LOGIN_SUCCESS', async () => {
      await okSignIn(STUDENT, STUDENT);
      expect(await value(`SELECT failed_login_count FROM users WHERE username = $1`, [STUDENT])).toBe(0);
    });
    test('UTC002 email + correct password -> signed in', async () => {
      await okSignIn(`${STUDENT}@educonnect.test`, STUDENT);
    });
    test('UTC003 phone "+84 912 120 015" (vuhtgv000015) + correct password -> signed in', async () => {
      await okSignIn('+84 912 120 015', 'vuhtgv000015');
    });
    test('UTC004 empty identifier -> 400 MSG_REQUIRED', async () => {
      await expect(signIn({ identifier: '', password: PASSWORD })).rejects.toMatchObject({ status: 400, code: 'MSG_REQUIRED' });
    });
    test('UTC005 empty password -> 400 MSG_REQUIRED', async () => {
      await expect(signIn({ identifier: STUDENT, password: '' })).rejects.toMatchObject({ status: 400, code: 'MSG_REQUIRED' });
    });
    test('UTC006 unknown sign-in name -> 401 MSG_LOGIN_FAILED, LOGIN_FAILED logged', async () => {
      await expect(signIn({ identifier: 'nouser', password: PASSWORD })).rejects.toMatchObject({ status: 401, code: 'MSG_LOGIN_FAILED' });
      const log = await lastLog('LOGIN_FAILED');
      expect(log.detail.identifier).toBe('nouser');
    });
    test('UTC007 wrong password -> 401 MSG_LOGIN_FAILED, failed_login_count = 1', async () => {
      await expect(signIn({ identifier: STUDENT, password: 'Wrong@123' })).rejects.toMatchObject({ status: 401, code: 'MSG_LOGIN_FAILED' });
      expect(await value(`SELECT failed_login_count FROM users WHERE username = $1`, [STUDENT])).toBe(1);
      expect((await lastLog('LOGIN_FAILED')).user_id).toBe(await userId(STUDENT));
    });
    // System settings of the shared database (changed by the System Admin, kept by seed-full): lock after 3 wrong
    // passwords in a row, 4 minutes per lock step, at most 30 minutes.
    const lockSettings = () =>
      value(`SELECT string_agg(setting_key || '=' || setting_value, ' ' ORDER BY setting_key) FROM system_settings
             WHERE setting_key IN ('login.max_failed_attempts', 'login.lock_minutes_step')`);

    test('UTC008 3rd wrong password in a row -> count 3, locked for 4 minutes', async () => {
      expect(await lockSettings()).toBe('login.lock_minutes_step=4 login.max_failed_attempts=3');
      await setUser(STUDENT, 'failed_login_count = 2');
      await expect(signIn({ identifier: STUDENT, password: 'Wrong@123' })).rejects.toMatchObject({ status: 401, code: 'MSG_LOGIN_FAILED' });
      const row = (await pool.query(
        `SELECT failed_login_count AS n, ROUND(EXTRACT(EPOCH FROM locked_until - NOW()) / 60)::int AS mins FROM users WHERE username = $1`,
        [STUDENT],
      )).rows[0];
      expect(row.n).toBe(3);
      expect(row.mins).toBe(4);
      expect((await lastLog('LOGIN_FAILED')).user_id).toBe(await userId(STUDENT));
    });
    test('UTC009 2 wrong tries then the correct password -> signed in, counter reset to 0', async () => {
      await setUser(STUDENT, 'failed_login_count = 2');
      await okSignIn(STUDENT, STUDENT);
      expect(await value(`SELECT failed_login_count FROM users WHERE username = $1`, [STUDENT])).toBe(0);
    });
    test('UTC010 temporarily locked (5 minutes left) -> 423 MSG_TEMP_LOCKED', async () => {
      await setUser(STUDENT, `locked_until = NOW() + INTERVAL '5 minutes'`);
      await expect(signIn({ identifier: STUDENT, password: PASSWORD })).rejects.toMatchObject({
        status: 423,
        code: 'MSG_TEMP_LOCKED',
        message: 'Too many wrong attempts. Try again in 5 minute(s).',
      });
    });
    test('UTC011 account LOCKED (ph.minhnq) -> 403 MSG_ACCOUNT_LOCKED', async () => {
      await expect(signIn({ identifier: 'ph.minhnq', password: PASSWORD })).rejects.toMatchObject({ status: 403, code: 'MSG_ACCOUNT_LOCKED' });
    });
    test('UTC012 maintenance window now, not a System Admin -> 503 MSG_MAINTENANCE', async () => {
      await maintenanceNow();
      await expect(signIn({ identifier: STUDENT, password: PASSWORD })).rejects.toMatchObject({ status: 503, code: 'MSG_MAINTENANCE' });
    });
    test('UTC013 maintenance window now, System Admin sa.huynq -> signed in', async () => {
      await maintenanceNow();
      const out = await okSignIn('sa.huynq', 'sa.huynq');
      expect(out.activeRole).toBe('SYSTEM_ADMIN');
    });
    test('UTC014 temporary password (ducnkhs000426) -> signed in, mustChangePassword = true', async () => {
      const out = await okSignIn('ducnkhs000426', 'ducnkhs000426', { mustChange: true });
      expect(jwt.decode(out.token).mustChangePassword).toBe(true);
    });
    test('UTC015 Teacher + Parent account with the Teacher role locked (vutngv000006) -> signed in as Parent only', async () => {
      await pool.query(
        `UPDATE user_roles SET locked_at = NOW(), locked_by = (SELECT user_id FROM users WHERE username = 'sa.huynq')
         WHERE user_id = (SELECT user_id FROM users WHERE username = 'vutngv000006')
           AND role_id = (SELECT role_id FROM roles WHERE role_code = 'TEACHER')`,
      );
      const out = await okSignIn('vutngv000006', 'vutngv000006');
      expect(out.roles).toEqual(['PARENT']);
      expect(out.activeRole).toBe('PARENT');
    });
  });

  describe('verifyPasswordOtp() – auth.service.js', () => {
    const CODE = '246810';
    const email = `${STUDENT}@educonnect.test`;
    // A code for the student sent `ago` minutes ago, valid 5 minutes, with `attempts` wrong tries; `used` = already used.
    const codeSent = async ({ ago = 1, attempts = 0, used = false } = {}) => {
      await pool.query('DELETE FROM password_reset_otps WHERE user_id = $1', [await userId(STUDENT)]);
      await pool.query(
        `INSERT INTO password_reset_otps (user_id, otp_hash, expires_at, used_at, attempt_count, created_at)
         VALUES ($1, $2, NOW() + make_interval(mins => 5 - $3::int), CASE WHEN $4 THEN NOW() END, $5,
                 NOW() - make_interval(mins => $3::int))`,
        [await userId(STUDENT), await bcrypt.hash(CODE, 4), ago, used, attempts],
      );
    };
    const attempts = () => value(`SELECT attempt_count FROM password_reset_otps WHERE user_id = (SELECT user_id FROM users WHERE username = $1)`, [STUDENT]);
    const resetTokenOk = (out) => {
      const claims = jwt.verify(out.resetToken, env.jwt.secret);
      expect(claims.purpose).toBe('PASSWORD_RESET');
      expect(claims.exp - claims.iat).toBe(600); // valid 10 minutes
    };

    test('UTC016 correct code within 5 minutes -> resetToken (PASSWORD_RESET, 10 minutes)', async () => {
      await codeSent();
      resetTokenOk(await verifyPasswordOtp({ email, otp: CODE }));
    });
    test('UTC017 email "not-an-email" -> 400 MSG_INVALID_EMAIL', async () => {
      await codeSent();
      await expect(verifyPasswordOtp({ email: 'not-an-email', otp: CODE })).rejects.toMatchObject({ status: 400, code: 'MSG_INVALID_EMAIL' });
    });
    test('UTC018 empty email -> 400 MSG_INVALID_EMAIL', async () => {
      await codeSent();
      await expect(verifyPasswordOtp({ email: '', otp: CODE })).rejects.toMatchObject({ status: 400, code: 'MSG_INVALID_EMAIL' });
    });
    test('UTC019 code "12345" (5 digits) -> 400 MSG_OTP_FORMAT', async () => {
      await codeSent();
      await expect(verifyPasswordOtp({ email, otp: '12345' })).rejects.toMatchObject({ status: 400, code: 'MSG_OTP_FORMAT' });
    });
    test('UTC020 code "12a456" -> 400 MSG_OTP_FORMAT', async () => {
      await codeSent();
      await expect(verifyPasswordOtp({ email, otp: '12a456' })).rejects.toMatchObject({ status: 400, code: 'MSG_OTP_FORMAT' });
    });
    test('UTC021 code null -> 400 MSG_OTP_FORMAT', async () => {
      await codeSent();
      await expect(verifyPasswordOtp({ email, otp: null })).rejects.toMatchObject({ status: 400, code: 'MSG_OTP_FORMAT' });
    });
    test('UTC022 another 6-digit code -> 400 MSG_OTP_WRONG, attemptsLeft 4, attempt_count + 1', async () => {
      await codeSent();
      await expect(verifyPasswordOtp({ email, otp: '135790' })).rejects.toMatchObject({ status: 400, code: 'MSG_OTP_WRONG', details: { attemptsLeft: 4 } });
      expect(await attempts()).toBe(1);
    });
    test('UTC023 5th wrong code -> 400 MSG_OTP_TOO_MANY', async () => {
      await codeSent({ attempts: 4 });
      await expect(verifyPasswordOtp({ email, otp: '135790' })).rejects.toMatchObject({ status: 400, code: 'MSG_OTP_TOO_MANY' });
      expect(await attempts()).toBe(5);
    });
    test('UTC024 4 wrong tries, then the correct code -> resetToken', async () => {
      await codeSent({ attempts: 4 });
      resetTokenOk(await verifyPasswordOtp({ email, otp: CODE }));
    });
    test('UTC025 code sent 6 minutes ago (expired) -> 400 MSG_OTP_INVALID', async () => {
      await codeSent({ ago: 6 });
      await expect(verifyPasswordOtp({ email, otp: CODE })).rejects.toMatchObject({ status: 400, code: 'MSG_OTP_INVALID' });
    });
    test('UTC026 code already used -> 400 MSG_OTP_INVALID', async () => {
      await codeSent({ used: true });
      await expect(verifyPasswordOtp({ email, otp: CODE })).rejects.toMatchObject({ status: 400, code: 'MSG_OTP_INVALID' });
    });
    test('UTC027 email of no account -> 400 MSG_OTP_INVALID', async () => {
      await codeSent();
      await expect(verifyPasswordOtp({ email: 'nobody@educonnect.test', otp: CODE })).rejects.toMatchObject({ status: 400, code: 'MSG_OTP_INVALID' });
    });
  });

  describe('requestAdminPasswordReset() – auth.service.js', () => {
    beforeEach(async () => {
      await pool.query(`UPDATE password_reset_requests SET status = 'DONE', handled_at = NOW() WHERE status = 'PENDING'`);
      await pool.query(`DELETE FROM activity_logs WHERE action = 'PASSWORD_RESET'`);
    });
    const ly = { identifier: 'lydths000430', fullName: 'Đinh Thu Ly', reason: 'Quên mật khẩu' };
    const schoolRequestOk = async (input) => {
      const out = await requestAdminPasswordReset(input);
      expect(out).toEqual({ delivery: 'SCHOOL' });
      const req = (await pool.query(
        `SELECT status, delivery, temp_password_enc FROM password_reset_requests
         WHERE user_id = $1 AND status = 'PENDING'`,
        [await userId('lydths000430')],
      )).rows[0];
      expect(req.delivery).toBe('SCHOOL');
      expect(req.temp_password_enc, 'encrypted temporary password kept for SA / SM').toBeTruthy();
      const handlers = await value(
        `SELECT COUNT(DISTINCT r.user_id) FROM notification_recipients r JOIN notifications n USING (notification_id)
         WHERE n.target_type = 'PASSWORD_RESET_REQUEST'`,
      );
      const expected = await value(
        `SELECT COUNT(DISTINCT u.user_id) FROM users u JOIN user_roles ur USING (user_id) JOIN roles r USING (role_id)
         WHERE u.status = 'ACTIVE' AND r.role_code IN ('SYSTEM_ADMIN', 'SCHOOL_MANAGER')`,
      );
      expect(Number(handlers)).toBe(Number(expected));
      const log = await lastLog('PASSWORD_RESET');
      expect(log.detail).toEqual({ step: 'REQUEST', delivery: 'SCHOOL' });
    };

    test('UTC028 lydths000430 (no email) + matching full name -> SCHOOL request, every SA and SM notified', async () => {
      await schoolRequestOk(ly);
    });
    test('UTC029 tientdhs000421 (has an email) -> EMAIL: password reset, temporary password emailed', async () => {
      const before = await value(`SELECT password_hash FROM users WHERE username = $1`, [STUDENT]);
      sendMail.mockClear();
      const out = await requestAdminPasswordReset({ identifier: STUDENT, fullName: 'Trần Đăng Tiến', reason: '' });
      expect(out).toEqual({ delivery: 'EMAIL' });
      const row = (await pool.query(`SELECT password_hash, must_change_password FROM users WHERE username = $1`, [STUDENT])).rows[0];
      expect(row.password_hash).not.toBe(before);
      expect(row.must_change_password).toBe(true);
      // the temporary password is emailed to the student, and it is the new password
      expect(sendMail).toHaveBeenCalledTimes(1);
      const mail = sendMail.mock.calls[0][0];
      expect(mail.to).toBe(`${STUDENT}@educonnect.test`);
      const temp = /Mật khẩu tạm thời: (\S+)/.exec(mail.text)?.[1];
      expect(await bcrypt.compare(temp, row.password_hash)).toBe(true);
      expect((await lastLog('PASSWORD_RESET')).detail).toEqual({ step: 'REQUEST', delivery: 'EMAIL' });
    });
    test('UTC030 full name in another case with extra spaces -> SCHOOL request', async () => {
      await schoolRequestOk({ ...ly, fullName: '  ĐINH   thu LY ', reason: '' });
    });
    test('UTC031 empty sign-in name -> 400 MSG_REQUIRED', async () => {
      await expect(requestAdminPasswordReset({ ...ly, identifier: '' })).rejects.toMatchObject({ status: 400, code: 'MSG_REQUIRED' });
    });
    test('UTC032 empty full name -> 400 MSG_REQUIRED', async () => {
      await expect(requestAdminPasswordReset({ ...ly, fullName: '' })).rejects.toMatchObject({ status: 400, code: 'MSG_REQUIRED' });
    });
    test('UTC033 full name does not match -> 400 MSG_ACCOUNT_NOT_MATCH', async () => {
      await expect(requestAdminPasswordReset({ ...ly, fullName: 'Nguyễn Văn A' })).rejects.toMatchObject({ status: 400, code: 'MSG_ACCOUNT_NOT_MATCH' });
    });
    test('UTC034 unknown sign-in name -> 400 MSG_ACCOUNT_NOT_MATCH', async () => {
      await expect(requestAdminPasswordReset({ ...ly, identifier: 'nouser' })).rejects.toMatchObject({ status: 400, code: 'MSG_ACCOUNT_NOT_MATCH' });
    });
    test('UTC035 LOCKED account by phone (ph.minhnq) -> 400 MSG_ACCOUNT_LOCKED', async () => {
      await expect(requestAdminPasswordReset({ identifier: '0935350042', fullName: 'Nguyễn Quang Minh', reason: '' })).rejects.toMatchObject({ status: 400, code: 'MSG_ACCOUNT_LOCKED' });
    });
    test('UTC036 a SCHOOL request is already PENDING -> 400 MSG_REQUEST_PENDING', async () => {
      await requestAdminPasswordReset(ly);
      await pool.query(`DELETE FROM activity_logs WHERE action = 'PASSWORD_RESET'`); // only the waiting request blocks
      await expect(requestAdminPasswordReset({ ...ly, reason: '' })).rejects.toMatchObject({ status: 400, code: 'MSG_REQUEST_PENDING' });
    });
    test('UTC037 reset by a request 5 minutes ago (cooldown 15) -> 400 MSG_RESET_TOO_SOON', async () => {
      await pool.query(
        `INSERT INTO activity_logs (user_id, action, target_type, target_id, detail, created_at)
         VALUES ($1, 'PASSWORD_RESET', 'USER', $1, '{"step":"REQUEST","delivery":"EMAIL"}', NOW() - INTERVAL '5 minutes')`,
        [await userId(STUDENT)],
      );
      await expect(requestAdminPasswordReset({ identifier: STUDENT, fullName: 'Trần Đăng Tiến', reason: '' })).rejects.toMatchObject({ status: 400, code: 'MSG_RESET_TOO_SOON', details: { minutesLeft: 10 } });
    });
    test('UTC038 reason of 500 characters -> SCHOOL request', async () => {
      await schoolRequestOk({ ...ly, reason: 'a'.repeat(500) });
    });
    test('UTC039 reason of 501 characters -> 400 MSG_REASON_TOO_LONG', async () => {
      await expect(requestAdminPasswordReset({ ...ly, reason: 'a'.repeat(501) })).rejects.toMatchObject({ status: 400, code: 'MSG_REASON_TOO_LONG', details: { max: 500 } });
    });
  });
});
