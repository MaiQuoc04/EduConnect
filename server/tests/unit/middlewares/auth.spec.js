// Report 5.1, sheet "middlewares" (shared, QuocMDB): requireAuth() UTC001..UTC008 and requireRole() UTC009..UTC014 –
// auth.js. UTC001..UTC007 and requireRole need no database. UTC008 (a role locked after the token was issued) reads
// user_roles from the local test database (node scripts/dev-local-db.js --full); without it that suite is skipped.
// Seed-full data used: vutngv000006 (Trần Nhật Vũ, Teacher + Parent), sa.huynq (System Admin, locks the role).
import { describe, expect, test } from 'vitest';
import jwt from 'jsonwebtoken';
import { rollbackEachTest, skipReason, userId } from '../../helpers/localDb.js';

const { requireAuth, requireRole } = await import('@src/middlewares/auth.js');
const { env } = await import('@src/config/env.js');
const { signAccessToken, signPurposeToken } = await import('@src/utils/token.js');
const { forgetRoleLocks } = await import('@src/utils/roleLock.js');
const { pool } = await import('@src/config/db.js');

const req = (authorization) => ({ headers: authorization === undefined ? {} : { authorization } });
// Runs the middleware and returns what it passed to next() (err undefined = next() with no error).
// A middleware that throws instead of calling next() makes the promise reject.
const run = (mw, request) =>
  new Promise((resolve, reject) => {
    const out = mw(request, {}, (err) => resolve({ called: true, err }));
    if (out?.catch) out.catch(reject);
  });
const managerToken = (extra = {}) =>
  signAccessToken({ userId: 1, roles: ['SCHOOL_MANAGER'], activeRole: 'SCHOOL_MANAGER', ...extra });
const FORBIDDEN = { status: 403, code: 'FORBIDDEN', message: 'You do not have permission to do this.' };

describe('requireAuth() – auth.js', () => {
  test('UTC001 valid access token -> next() and req.user set', async () => {
    const request = req(`Bearer ${managerToken()}`);
    const { err } = await run(requireAuth, request);
    expect(err).toBeUndefined();
    expect(request.user).toMatchObject({
      userId: 1,
      roles: ['SCHOOL_MANAGER'],
      activeRole: 'SCHOOL_MANAGER',
      mustChangePassword: false,
    });
  });
  test('UTC002 no Authorization header -> 401 AUTH_REQUIRED', async () => {
    await expect(run(requireAuth, req(undefined))).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_REQUIRED',
      message: 'Please sign in.',
    });
  });
  test('UTC003 "Token abc" (no Bearer) -> 401 AUTH_REQUIRED', async () => {
    await expect(run(requireAuth, req('Token abc'))).rejects.toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
  });
  test('UTC004 token expired 1 minute ago -> 401 AUTH_INVALID', async () => {
    const now = Math.floor(Date.now() / 1000);
    const expired = jwt.sign(
      { userId: 1, roles: ['SCHOOL_MANAGER'], activeRole: 'SCHOOL_MANAGER', iat: now - 3600, exp: now - 60 },
      env.jwt.secret,
    );
    await expect(run(requireAuth, req(`Bearer ${expired}`))).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_INVALID',
      message: 'Your session has expired. Please sign in again.',
    });
  });
  test('UTC005 token signed with another secret -> 401 AUTH_INVALID', async () => {
    const forged = jwt.sign({ userId: 1, roles: ['SCHOOL_MANAGER'], activeRole: 'SCHOOL_MANAGER' }, 'another-secret');
    await expect(run(requireAuth, req(`Bearer ${forged}`))).rejects.toMatchObject({ status: 401, code: 'AUTH_INVALID' });
  });
  test('UTC006 PASSWORD_RESET token -> 401 AUTH_INVALID', async () => {
    const reset = signPurposeToken('PASSWORD_RESET', { userId: 1, otpId: 1 }, '10m');
    await expect(run(requireAuth, req(`Bearer ${reset}`))).rejects.toMatchObject({ status: 401, code: 'AUTH_INVALID' });
  });
  test('UTC007 mustChangePassword = true -> 403 PASSWORD_CHANGE_REQUIRED passed to next', async () => {
    const { err } = await run(requireAuth, req(`Bearer ${managerToken({ mustChangePassword: true })}`));
    expect(err).toMatchObject({
      status: 403,
      code: 'PASSWORD_CHANGE_REQUIRED',
      message: 'Please change your temporary password first.',
    });
  });
});

describe.skipIf(skipReason)('requireAuth() – role locked after sign-in (local test database)', () => {
  rollbackEachTest();

  test('UTC008 vutngv000006 acting as Teacher, Teacher role locked after the token was issued -> 401 AUTH_INVALID', async () => {
    const id = await userId('vutngv000006');
    const token = signAccessToken({ userId: id, roles: ['TEACHER', 'PARENT'], activeRole: 'TEACHER' });
    await pool.query(
      `UPDATE user_roles SET locked_at = NOW(), locked_by = (SELECT user_id FROM users WHERE username = 'sa.huynq')
       WHERE user_id = $1 AND role_id = (SELECT role_id FROM roles WHERE role_code = 'TEACHER')`,
      [id],
    );
    forgetRoleLocks(id); // the lock cache would hide the change for a few seconds
    const { err } = await run(requireAuth, req(`Bearer ${token}`));
    forgetRoleLocks(id);
    expect(err).toMatchObject({
      status: 401,
      code: 'AUTH_INVALID',
      message: 'This role has been locked. Please sign in again.',
    });
  });
});

describe('requireRole() – auth.js', () => {
  test('UTC009 route SCHOOL_MANAGER, activeRole SCHOOL_MANAGER -> next()', async () => {
    const { err } = await run(requireRole('SCHOOL_MANAGER'), { user: { activeRole: 'SCHOOL_MANAGER' } });
    expect(err).toBeUndefined();
  });
  test('UTC010 route SCHOOL_MANAGER, activeRole TEACHER -> 403 FORBIDDEN', async () => {
    const { err } = await run(requireRole('SCHOOL_MANAGER'), { user: { activeRole: 'TEACHER' } });
    expect(err).toMatchObject(FORBIDDEN);
  });
  test('UTC011 route SCHOOL_MANAGER + TEACHER, activeRole TEACHER -> next()', async () => {
    const { err } = await run(requireRole('SCHOOL_MANAGER', 'TEACHER'), { user: { activeRole: 'TEACHER' } });
    expect(err).toBeUndefined();
  });
  test('UTC012 route SCHOOL_MANAGER + TEACHER, activeRole PARENT -> 403 FORBIDDEN', async () => {
    const { err } = await run(requireRole('SCHOOL_MANAGER', 'TEACHER'), { user: { activeRole: 'PARENT' } });
    expect(err).toMatchObject(FORBIDDEN);
  });
  test('UTC013 route TEACHER, roles [TEACHER, PARENT] acting as PARENT -> 403 FORBIDDEN', async () => {
    const { err } = await run(requireRole('TEACHER'), { user: { roles: ['TEACHER', 'PARENT'], activeRole: 'PARENT' } });
    expect(err).toMatchObject(FORBIDDEN);
  });
  test('UTC014 req.user not set (requireAuth not run) -> 403 FORBIDDEN', async () => {
    const { err } = await run(requireRole('SCHOOL_MANAGER'), {});
    expect(err).toMatchObject(FORBIDDEN);
  });
});
