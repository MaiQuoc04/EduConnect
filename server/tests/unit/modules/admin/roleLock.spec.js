// Locking one role of a Teacher + Parent account (FE-13, LinhNM, 29/11/2026): lockRole(), unlockRole() –
// accountControl.service.js, with signIn / switchRole (auth.service.js), requireAuth (middlewares/auth.js) and
// utils/roleLock.js. Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled back.
// Seed data: seed-full (same as the shared DB since 30/11/2026): huonglmgv000001 (teacher, made a parent too in
// beforeEach), sa.huynq (System Admin), sm.binhnv (School Manager), phuonglqgv000033 (teacher only).
// Every seed password is Educonnect@2026.
// Moved from src/modules/admin/roleLock.test.js (node:test): same cases, Vitest syntax.
import { beforeEach, describe, expect, test } from 'vitest';
import jwt from 'jsonwebtoken';
import { actorOf, lastLog, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { addRole, getAccount, lockAccount, lockRole, unlockAccount, unlockRole } = await import(
  '@src/modules/admin/accountControl.service.js'
);
const { signIn, switchRole } = await import('@src/modules/auth/auth.service.js');
const { requireAuth } = await import('@src/middlewares/auth.js');
const { forgetRoleLocks, roleIsLocked, roleIsOpen } = await import('@src/utils/roleLock.js');
const { env } = await import('@src/config/env.js');

describe.skipIf(skipReason)('lock one role', () => {
  rollbackEachTest();

  let id; // huonglmgv000001: teacher, made a parent too
  let admin;
  beforeEach(async () => {
    id = await userId('huonglmgv000001');
    forgetRoleLocks(id);
    admin = await actorOf('sa.huynq', 'SYSTEM_ADMIN');
    await addRole({ idParam: String(id), body: { role: 'PARENT' }, actor: admin });
  });

  const lock = (role, actor = admin, user = id) => lockRole({ idParam: String(user), role, actor, reason: 'Kỷ luật' });
  const unlock = (role) => unlockRole({ idParam: String(id), role, actor: admin });
  const signInLan = () => signIn({ identifier: 'huonglmgv000001', password: 'Educonnect@2026' });
  const inTeacherGroup = () =>
    value(
      `SELECT COUNT(*) FROM group_members m JOIN groups g USING (group_id)
       WHERE g.group_type = 'TEACHER_SCHOOL' AND m.user_id = $1 AND m.left_at IS NULL`,
      [id],
    );
  // What requireAuth passes to next() for a token acting as `activeRole`.
  async function pass(activeRole) {
    const token = jwt.sign({ userId: id, roles: ['TEACHER', 'PARENT'], activeRole }, env.jwt.secret);
    let result;
    await requireAuth({ headers: { authorization: `Bearer ${token}` } }, {}, (err) => (result = err?.code ?? 'ok'));
    return result;
  }

  test('locked Teacher: signs in as Parent only and cannot switch', async () => {
    const account = await lock('TEACHER');
    expect(account.roles).toEqual(['TEACHER', 'PARENT']);
    expect(account.lockedRoles).toEqual(['TEACHER']);
    const session = await signInLan();
    expect(session.roles).toEqual(['PARENT']);
    expect(session.activeRole).toBe('PARENT');
    await expect(switchRole({ userId: id, role: 'TEACHER' })).rejects.toMatchObject({ status: 403, code: 'ROLE_NOT_ASSIGNED' });
  });

  test('an open session of the locked role ends, the other role goes on', async () => {
    expect(await pass('TEACHER')).toBe('ok');
    await lock('TEACHER');
    expect(await pass('TEACHER')).toBe('AUTH_INVALID');
    expect(await pass('PARENT')).toBe('ok');
  });

  test('locked Teacher leaves the teacher group, School Managers are told, unlock gives it back', async () => {
    expect(await inTeacherGroup()).toBe(1);
    await lock('TEACHER');
    expect(await inTeacherGroup()).toBe(0);
    expect(
      await value("SELECT COUNT(*) FROM notifications WHERE title LIKE 'Vai trò giáo viên%' AND target_id = $1", [id]),
    ).toBeGreaterThan(0);
    expect((await lastLog('ACCOUNT_LOCK')).detail.role).toEqual('TEACHER');
    expect((await unlock('TEACHER')).lockedRoles).toEqual([]);
    expect(await inTeacherGroup()).toBe(1);
    expect((await signInLan()).roles).toEqual(['TEACHER', 'PARENT']);
  });

  test('the account shows who locked it, when and why, only while locked', async () => {
    const huy = await value('SELECT full_name FROM users WHERE user_id = $1', [admin.userId]);
    const info = async () => (await getAccount(String(id), admin)).lockInfo;
    expect(await info()).toEqual({ account: null, roles: {} });

    const { TEACHER } = (await lock('TEACHER')).lockInfo.roles;
    expect([TEACHER.by, TEACHER.reason, Boolean(TEACHER.at)]).toEqual([huy, 'Kỷ luật', true]);

    await lockAccount({ idParam: String(id), actor: admin, reason: 'Nghỉ việc' });
    const both = await info();
    expect(both.account.reason).toBe('Nghỉ việc');
    expect(both.roles.TEACHER.reason).toBe('Kỷ luật');

    await unlockAccount({ idParam: String(id), actor: admin });
    await unlock('TEACHER');
    expect(await info()).toEqual({ account: null, roles: {} });
  });

  test('locked Parent: still teaches', async () => {
    await lock('PARENT');
    expect((await signInLan()).roles).toEqual(['TEACHER']);
    expect(await inTeacherGroup()).toBe(1);
  });

  test('never both roles; no double lock or unlock', async () => {
    await expect(unlock('TEACHER')).rejects.toMatchObject({ status: 409, code: 'MSG_ACCOUNT_STATE' });
    await lock('TEACHER');
    await expect(lock('TEACHER')).rejects.toMatchObject({ status: 409, code: 'MSG_ACCOUNT_STATE' });
    await expect(lock('PARENT')).rejects.toMatchObject({ status: 409, code: 'MSG_ROLE_LOCK_LAST' });
  });

  test('only Teacher + Parent accounts, only those two roles', async () => {
    const state = { status: 409, code: 'MSG_ROLE_LOCK_STATE' };
    await expect(lock('SCHOOL_MANAGER')).rejects.toMatchObject(state);
    await expect(lock('TEACHER', admin, await userId('phuonglqgv000033'))).rejects.toMatchObject(state);
  });

  test('a School Manager may lock it; a teacher may not lock themself', async () => {
    expect((await lock('TEACHER', await actorOf('sm.binhnv', 'SCHOOL_MANAGER'))).lockedRoles).toEqual(['TEACHER']);
    await expect(lock('PARENT', { userId: id, activeRole: 'SYSTEM_ADMIN' })).rejects.toMatchObject({
      status: 403,
      code: 'MSG_CANNOT_LOCK_SELF',
    });
  });

  // Dropping the columns here would lock the table for the other test files, so only the condition itself is checked.
  test('a user_roles row without the columns counts as open', async () => {
    const rows = `FROM (SELECT 1 AS user_id) ur WHERE`;
    expect(await value(`SELECT COUNT(*) ${rows} ${roleIsOpen('ur')}`)).toBe(1);
    expect(await value(`SELECT COUNT(*) ${rows} ${roleIsLocked('ur')}`)).toBe(0);
  });
});
