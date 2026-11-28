import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../../config/db.js';
import { AppError, badRequest, forbidden, unauthorized } from '../../utils/AppError.js';
import { logActivity } from '../../utils/activityLog.js';
import { sendMail } from '../../utils/mailer.js';
import { assertNewPassword, hashPassword } from '../../utils/password.js';
import { normalizeSignInName } from '../../utils/phone.js';
import { roleIsOpen } from '../../utils/roleLock.js';
import { getNumberSetting } from '../../utils/settings.js';
import { signAccessToken, signPurposeToken, verifyPurposeToken } from '../../utils/token.js';
import { closeRequestsAfterSignIn, issueRequestPassword, resetToTemporaryPassword } from '../admin/resetRequests.js';

const OTP_MAX_ATTEMPTS = 5; // business-rules §3: invalid after 5 wrong attempts
const RESET_TOKEN_TTL = '10m';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function getRoles(userId) {
  const { rows } = await pool.query(
    `SELECT r.role_code FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
     WHERE ur.user_id = $1 AND ${roleIsOpen('ur')} ORDER BY r.role_id`,
    [userId],
  );
  return rows.map((r) => r.role_code);
}

async function isUnderMaintenance() {
  const { rows } = await pool.query(
    `SELECT 1 FROM maintenance_announcements
     WHERE deleted_at IS NULL AND NOW() BETWEEN start_at AND end_at LIMIT 1`,
  );
  return rows.length > 0;
}

// UC-01 Sign In: email, phone number or username + password.
// Rules (Report 3 / ERD 1e, 7e, 7g): LOCKED accounts cannot sign in; after N wrong passwords the account is
// locked for 5, 10, 15… minutes (max 30); one correct sign-in resets the counter; during maintenance only
// System Admin can sign in. A temporary password (must_change_password) is carried in the token so the API
// only allows changing it (see requireAuth).
export async function signIn({ identifier, password, ip }) {
  if (!identifier || !password) throw badRequest('MSG_REQUIRED', 'Please enter your sign-in name and password.');
  identifier = normalizeSignInName(identifier); // "+84 905…" signs in like "0905…" (business rules §3)

  const { rows: users } = await pool.query(
    `SELECT user_id, username, full_name, avatar_url, password_hash, status, must_change_password, failed_login_count,
            locked_until > NOW() AS is_temp_locked,
            CEIL(EXTRACT(EPOCH FROM locked_until - NOW()) / 60)::int AS lock_minutes_left
     FROM users WHERE username = $1 OR email = $1 OR phone = $1 LIMIT 1`,
    [identifier],
  );
  const user = users[0];
  if (!user) {
    await logActivity({ action: 'LOGIN_FAILED', detail: { identifier }, ip });
    throw unauthorized('MSG_LOGIN_FAILED', 'Incorrect sign-in name or password.');
  }

  if (user.status === 'LOCKED') throw forbidden('MSG_ACCOUNT_LOCKED', 'Your account is locked. Please contact the school.');

  const roles = await getRoles(user.user_id);
  if (!roles.includes('SYSTEM_ADMIN') && (await isUnderMaintenance())) {
    throw new AppError(503, 'MSG_MAINTENANCE', 'The system is under maintenance. Please try again later.');
  }

  if (user.is_temp_locked) {
    throw new AppError(423, 'MSG_TEMP_LOCKED', `Too many wrong attempts. Try again in ${user.lock_minutes_left} minute(s).`, {
      minutesLeft: Number(user.lock_minutes_left),
    });
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    const maxAttempts = await getNumberSetting('login.max_failed_attempts', 5);
    const step = await getNumberSetting('login.lock_minutes_step', 5);
    const maxMinutes = await getNumberSetting('login.lock_minutes_max', 30);
    const failed = user.failed_login_count + 1;
    const lockMinutes = failed % maxAttempts === 0 ? Math.min(step * (failed / maxAttempts), maxMinutes) : 0;
    await pool.query(
      `UPDATE users SET failed_login_count = $1,
              locked_until = CASE WHEN $2::int > 0 THEN NOW() + make_interval(mins => $2::int) ELSE locked_until END
       WHERE user_id = $3`,
      [failed, lockMinutes, user.user_id],
    );
    await logActivity({ userId: user.user_id, action: 'LOGIN_FAILED', detail: { failed }, ip });
    throw unauthorized('MSG_LOGIN_FAILED', 'Incorrect sign-in name or password.');
  }

  await pool.query('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE user_id = $1', [user.user_id]);
  await closeRequestsAfterSignIn(user.user_id); // FE-13: a waiting password reset request has been used
  await logActivity({ userId: user.user_id, action: 'LOGIN_SUCCESS', ip });

  const activeRole = roles[0];
  const mustChangePassword = Boolean(user.must_change_password);
  return {
    token: signAccessToken({ userId: user.user_id, roles, activeRole, mustChangePassword }),
    user: {
      id: user.user_id,
      username: user.username,
      fullName: user.full_name,
      avatarUrl: user.avatar_url,
      mustChangePassword,
    },
    roles,
    activeRole,
  };
}

// Role switcher in the header (ERD 1b): issues a new token acting as another role the user has.
export async function switchRole({ userId, role, mustChangePassword }) {
  const roles = await getRoles(userId);
  if (!roles.includes(role)) throw forbidden('ROLE_NOT_ASSIGNED', 'You do not have this role.');
  return { token: signAccessToken({ userId, roles, activeRole: role, mustChangePassword }), roles, activeRole: role };
}

export async function getMe(userId) {
  const { rows } = await pool.query(
    `SELECT user_id AS id, username, full_name AS "fullName", email, phone, avatar_url AS "avatarUrl",
            must_change_password AS "mustChangePassword"
     FROM users WHERE user_id = $1 AND status = 'ACTIVE'`,
    [userId],
  );
  if (!rows.length) throw unauthorized('AUTH_INVALID', 'Please sign in again.');
  return { ...rows[0], mustChangePassword: Boolean(rows[0].mustChangePassword) };
}

// ---------- UC-02 Reset Forgotten Password: email → 6-digit OTP (hashed, N minutes) → new password ----------

function validEmail(email) {
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
    throw badRequest('MSG_INVALID_EMAIL', 'Please enter a valid email address.');
  }
  return email.trim();
}

// Step 1. Always answers the same way, so nobody can find out which emails have an account.
export async function requestPasswordOtp({ email, ip }) {
  email = validEmail(email);
  const expiryMinutes = await getNumberSetting('otp.expiry_minutes', 5);
  const { rows: users } = await pool.query(
    `SELECT user_id, full_name, email FROM users WHERE email = $1 AND status = 'ACTIVE' LIMIT 1`,
    [email],
  );
  const user = users[0];
  const result = { expiresInMinutes: expiryMinutes };
  if (!user) return result;

  // Expired OTPs are the only rows we hard delete (business-rules §14).
  await pool.query(`DELETE FROM password_reset_otps WHERE expires_at < NOW() - INTERVAL '1 day'`);

  // ASSUMPTION: at most one email per minute per account (anti-spam); a new code replaces the previous one.
  const { rows: recent } = await pool.query(
    `SELECT 1 FROM password_reset_otps WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 minute' LIMIT 1`,
    [user.user_id],
  );
  if (recent.length) return result;

  const otp = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE password_reset_otps SET expires_at = NOW() WHERE user_id = $1 AND used_at IS NULL AND expires_at > NOW()`,
      [user.user_id],
    );
    await client.query(
      `INSERT INTO password_reset_otps (user_id, otp_hash, expires_at) VALUES ($1, $2, NOW() + make_interval(mins => $3::int))`,
      [user.user_id, await bcrypt.hash(otp, 10), expiryMinutes],
    );
  });

  await sendMail({
    to: user.email,
    subject: 'EduConnect – Mã xác thực đặt lại mật khẩu',
    text:
      `Xin chào ${user.full_name},\n\n` +
      `Mã xác thực để đặt lại mật khẩu EduConnect của bạn là: ${otp}\n` +
      `Mã có hiệu lực trong ${expiryMinutes} phút. Không chia sẻ mã này cho bất kỳ ai.\n\n` +
      'Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.',
    html:
      `<p>Xin chào ${escapeHtml(user.full_name)},</p>` +
      `<p>Mã xác thực để đặt lại mật khẩu EduConnect của bạn là:</p>` +
      `<p style="font-size:28px;font-weight:600;letter-spacing:6px;color:#4A2F85">${otp}</p>` +
      `<p>Mã có hiệu lực trong ${expiryMinutes} phút. Không chia sẻ mã này cho bất kỳ ai.</p>` +
      '<p>Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.</p>',
  });
  await logActivity({ userId: user.user_id, action: 'PASSWORD_RESET', detail: { step: 'OTP_SENT' }, ip });
  return result;
}

// Step 2. A correct OTP returns a short-lived reset token; each wrong try counts, the 5th makes the OTP invalid.
export async function verifyPasswordOtp({ email, otp }) {
  email = validEmail(email);
  if (typeof otp !== 'string' || !/^\d{6}$/.test(otp)) throw badRequest('MSG_OTP_FORMAT', 'The code has 6 digits.');

  const { rows } = await pool.query(
    `SELECT o.otp_id, o.otp_hash, o.attempt_count, o.user_id
     FROM password_reset_otps o JOIN users u ON u.user_id = o.user_id
     WHERE u.email = $1 AND u.status = 'ACTIVE' AND o.used_at IS NULL AND o.expires_at > NOW() AND o.attempt_count < $2
     ORDER BY o.created_at DESC LIMIT 1`,
    [email, OTP_MAX_ATTEMPTS],
  );
  const row = rows[0];
  if (!row) throw badRequest('MSG_OTP_INVALID', 'The code is invalid or has expired. Please request a new code.');

  if (!(await bcrypt.compare(otp, row.otp_hash))) {
    const attempts = row.attempt_count + 1;
    await pool.query('UPDATE password_reset_otps SET attempt_count = $1 WHERE otp_id = $2', [attempts, row.otp_id]);
    const attemptsLeft = OTP_MAX_ATTEMPTS - attempts;
    if (attemptsLeft <= 0) {
      throw badRequest('MSG_OTP_TOO_MANY', 'Too many wrong codes. Please request a new code.');
    }
    throw badRequest('MSG_OTP_WRONG', 'The code is not correct.', { attemptsLeft });
  }

  return { resetToken: signPurposeToken('PASSWORD_RESET', { userId: row.user_id, otpId: row.otp_id }, RESET_TOKEN_TTL) };
}

// Step 3. Sets the new password and uses up the OTP.
export async function resetPassword({ resetToken, newPassword, ip }) {
  const claims = verifyPurposeToken('PASSWORD_RESET', resetToken);
  if (!claims) throw badRequest('MSG_RESET_EXPIRED', 'The reset session has expired. Please start again.');

  const { rows } = await pool.query(
    `SELECT u.user_id, u.username, u.phone, u.password_hash
     FROM password_reset_otps o JOIN users u ON u.user_id = o.user_id
     WHERE o.otp_id = $1 AND o.user_id = $2 AND o.used_at IS NULL AND u.status = 'ACTIVE'`,
    [claims.otpId, claims.userId],
  );
  const user = rows[0];
  if (!user) throw badRequest('MSG_RESET_EXPIRED', 'The reset session has expired. Please start again.');

  await assertNewPassword(newPassword, user);
  const hash = await hashPassword(newPassword);
  await withTransaction(async (client) => {
    await client.query('UPDATE users SET password_hash = $1, must_change_password = FALSE WHERE user_id = $2', [hash, user.user_id]);
    await client.query('UPDATE password_reset_otps SET used_at = NOW() WHERE otp_id = $1', [claims.otpId]);
  });
  await logActivity({ userId: user.user_id, action: 'PASSWORD_RESET', detail: { step: 'DONE' }, ip });
  return { ok: true };
}

// ---------- UC-02 alternative flow: password reset request (business rules §3, 01/11/2026) ----------

const REQUEST_REASON_MAX = 500;

// Same spelling rules for both sides: Unicode NFC (some keyboards type Vietnamese as NFD), single spaces, any case.
const normalizeName = (s) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');

// The sign-in name (username / email / phone) and the full name must belong to the same account. When they match,
// the system resets the password at once (FE-13 resetRequests.js): an account with an email gets the temporary
// password by email; an account without one gets a PENDING request that keeps an encrypted copy for SA / SM.
// At most one such reset per account every `password_reset.request_cooldown_minutes`; while a request is PENDING
// a new one is refused and the password does not change.
export async function requestAdminPasswordReset({ identifier, fullName, reason, ip }) {
  identifier = typeof identifier === 'string' ? normalizeSignInName(identifier) : '';
  fullName = typeof fullName === 'string' ? normalizeName(fullName) : '';
  if (!identifier || !fullName) throw badRequest('MSG_REQUIRED', 'Please enter your sign-in name and full name.');
  reason = typeof reason === 'string' ? reason.trim() : '';
  if (reason.length > REQUEST_REASON_MAX) {
    throw badRequest('MSG_REASON_TOO_LONG', `The reason must not exceed ${REQUEST_REASON_MAX} characters.`, {
      max: REQUEST_REASON_MAX,
    });
  }

  // One input can be several accounts' username / email / phone; keep the one whose full name matches.
  const { rows: candidates } = await pool.query(
    `SELECT user_id, full_name, username, email, phone, status FROM users
     WHERE username = $1 OR email = $1 OR phone = $1`,
    [identifier],
  );
  const user = candidates.find((u) => normalizeName(u.full_name) === fullName);
  if (!user) {
    throw badRequest('MSG_ACCOUNT_NOT_MATCH', 'The sign-in name and full name do not match any account.');
  }
  if (user.status !== 'ACTIVE') throw badRequest('MSG_ACCOUNT_LOCKED', 'This account is locked.');

  // A PENDING request whose password the school still has to hand over blocks a new one; an emailed one does not
  // (the user may not have received the email) – only the cooldown below limits it.
  const { rows: pending } = await pool.query(
    `SELECT 1 FROM password_reset_requests WHERE user_id = $1 AND status = 'PENDING' AND delivery = 'SCHOOL' LIMIT 1`,
    [user.user_id],
  );
  if (pending.length) {
    throw badRequest('MSG_REQUEST_PENDING', 'A request for this account is already waiting to be handled.');
  }
  const cooldown = await getNumberSetting('password_reset.request_cooldown_minutes', 15);
  const { rows: [recent] } = await pool.query(
    `SELECT CEIL(EXTRACT(EPOCH FROM created_at + make_interval(mins => $2::int) - NOW()) / 60)::int AS "minutesLeft"
     FROM activity_logs
     WHERE user_id = $1 AND action = 'PASSWORD_RESET' AND detail LIKE '%"step":"REQUEST"%'
       AND created_at > NOW() - make_interval(mins => $2::int)
     ORDER BY created_at DESC LIMIT 1`,
    [user.user_id, cooldown],
  );
  if (recent) {
    throw badRequest('MSG_RESET_TOO_SOON', 'This account was reset a moment ago. Please try again later.', {
      minutesLeft: Math.max(1, recent.minutesLeft),
    });
  }

  const delivery = user.email ? 'EMAIL' : 'SCHOOL';
  await withTransaction(async (client) => {
    // Every reset is listed for SA / SM (tab "waiting for sign-in"): EMAIL = sent by email, SCHOOL = to hand over.
    // An emailed request still PENDING is reused (one PENDING row per account).
    const { rows: [request] } = await client.query(
      `INSERT INTO password_reset_requests (user_id, reason, delivery) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) WHERE status = 'PENDING' DO UPDATE
         SET reason = EXCLUDED.reason, delivery = EXCLUDED.delivery, temp_password_enc = NULL, created_at = NOW()
         WHERE password_reset_requests.delivery = 'EMAIL'
       RETURNING request_id`,
      [user.user_id, reason || null, delivery],
    );
    if (!request) {
      throw badRequest('MSG_REQUEST_PENDING', 'A request for this account is already waiting to be handled.');
    }
    if (delivery === 'EMAIL') {
      const password = await resetToTemporaryPassword(client, user);
      // Sent before the commit: if the email cannot be sent, nothing changes (old password, no request).
      await sendTemporaryPasswordMail(user, password);
      return;
    }
    await issueRequestPassword(client, user, request.request_id);

    // Who can read the password (same scope as UC-100): every active SA; SMs too unless the account is an SA or SM.
    const roles = await getRoles(user.user_id);
    const smCanHandle = !roles.includes('SYSTEM_ADMIN') && !roles.includes('SCHOOL_MANAGER');
    // FE-09 (18/11/2026): one recipient row per handling role (SYSTEM_ADMIN / SCHOOL_MANAGER), so it shows under that
    // active role only (notification_recipients.role_code).
    const { rows: handlers } = await client.query(
      `SELECT DISTINCT u.user_id, r.role_code FROM users u
       JOIN user_roles ur ON ur.user_id = u.user_id JOIN roles r ON r.role_id = ur.role_id
       WHERE u.status = 'ACTIVE' AND u.user_id <> $1
         AND (r.role_code = 'SYSTEM_ADMIN' OR (r.role_code = 'SCHOOL_MANAGER' AND $2::boolean))`,
      [user.user_id, smCanHandle],
    );
    if (!handlers.length) return;

    const { rows: [notification] } = await client.query(
      `INSERT INTO notifications (type, title, detail, is_personal, target_type, target_id)
       VALUES ('SYSTEM', $1, $2, TRUE, 'PASSWORD_RESET_REQUEST', $3)
       RETURNING notification_id`,
      [
        `Yêu cầu cấp lại mật khẩu: ${user.full_name}`,
        `Tài khoản ${user.username} (không có email) yêu cầu cấp lại mật khẩu. Hệ thống đã tạo mật khẩu dùng một lần; xác minh danh tính rồi bàn giao cho người dùng.${reason ? ` Lý do: ${reason}` : ''}`,
        request.request_id,
      ],
    );
    await client.query(
      `INSERT INTO notification_recipients (notification_id, user_id, role_code)
       SELECT $1, UNNEST($2::bigint[]), UNNEST($3::varchar[])`,
      [notification.notification_id, handlers.map((h) => h.user_id), handlers.map((h) => h.role_code)],
    );
  });
  await logActivity({
    userId: user.user_id,
    action: 'PASSWORD_RESET',
    targetType: 'USER',
    targetId: user.user_id,
    detail: { step: 'REQUEST', delivery },
    ip,
  });
  return { delivery };
}

async function sendTemporaryPasswordMail(user, password) {
  await sendMail({
    to: user.email,
    subject: 'EduConnect – Mật khẩu tạm thời',
    text:
      `Xin chào ${user.full_name},\n\n` +
      `Mật khẩu EduConnect của tài khoản ${user.username} đã được đặt lại theo yêu cầu của bạn.\n` +
      `Mật khẩu tạm thời: ${password}\n` +
      'Lần đăng nhập tiếp theo, bạn sẽ được yêu cầu đặt mật khẩu mới. Không chia sẻ mật khẩu này cho bất kỳ ai.\n\n' +
      'Nếu bạn không gửi yêu cầu này, vui lòng liên hệ nhà trường.',
    html:
      `<p>Xin chào ${escapeHtml(user.full_name)},</p>` +
      `<p>Mật khẩu EduConnect của tài khoản <b>${escapeHtml(user.username)}</b> đã được đặt lại theo yêu cầu của bạn.</p>` +
      '<p>Mật khẩu tạm thời:</p>' +
      `<p style="font-size:22px;font-weight:600;letter-spacing:2px;color:#4A2F85">${escapeHtml(password)}</p>` +
      '<p>Lần đăng nhập tiếp theo, bạn sẽ được yêu cầu đặt mật khẩu mới. Không chia sẻ mật khẩu này cho bất kỳ ai.</p>' +
      '<p>Nếu bạn không gửi yêu cầu này, vui lòng liên hệ nhà trường.</p>',
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
