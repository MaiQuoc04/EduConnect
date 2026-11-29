// Locking one role of a Teacher + Parent account (29/11/2026). Needs the local test database (src/testing/localDb.js).
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import { actorOf, appError, lastLog, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

const { addRole, getAccount, lockAccount, lockRole, unlockAccount, unlockRole } = await import('./accountControl.service.js');
const { signIn, switchRole } = await import('../auth/auth.service.js');
const { requireAuth } = await import('../../middlewares/auth.js');
const { forgetRoleLocks, roleIsLocked, roleIsOpen } = await import('../../utils/roleLock.js');
const { env } = await import('../../config/env.js');
const { pool } = await import('../../config/db.js');

describe('lock one role', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  let id; // lannt: teacher, made a parent too
  let admin;
  beforeEach(async () => {
    id = await userId('lannt');
    forgetRoleLocks(id);
    admin = await actorOf('huynq', 'SYSTEM_ADMIN');
    await addRole({ idParam: String(id), body: { role: 'PARENT' }, actor: admin });
  });

  const lock = (role, actor = admin, user = id) => lockRole({ idParam: String(user), role, actor, reason: 'Kỷ luật' });
  const unlock = (role) => unlockRole({ idParam: String(id), role, actor: admin });
  const signInLan = () => signIn({ identifier: 'lannt', password: 'Educonnect@2026' });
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

  it('locked Teacher: signs in as Parent only and cannot switch', async () => {
    const account = await lock('TEACHER');
    assert.deepEqual(account.roles, ['TEACHER', 'PARENT']);
    assert.deepEqual(account.lockedRoles, ['TEACHER']);
    const session = await signInLan();
    assert.deepEqual(session.roles, ['PARENT']);
    assert.equal(session.activeRole, 'PARENT');
    await assert.rejects(switchRole({ userId: id, role: 'TEACHER' }), appError(403, 'ROLE_NOT_ASSIGNED'));
  });

  it('an open session of the locked role ends, the other role goes on', async () => {
    assert.equal(await pass('TEACHER'), 'ok');
    await lock('TEACHER');
    assert.equal(await pass('TEACHER'), 'AUTH_INVALID');
    assert.equal(await pass('PARENT'), 'ok');
  });

  it('locked Teacher leaves the teacher group, School Managers are told, unlock gives it back', async () => {
    assert.equal(await inTeacherGroup(), 1);
    await lock('TEACHER');
    assert.equal(await inTeacherGroup(), 0);
    assert.ok((await value("SELECT COUNT(*) FROM notifications WHERE title LIKE 'Vai trò giáo viên%' AND target_id = $1", [id])) > 0);
    assert.deepEqual((await lastLog('ACCOUNT_LOCK')).detail.role, 'TEACHER');
    assert.deepEqual((await unlock('TEACHER')).lockedRoles, []);
    assert.equal(await inTeacherGroup(), 1);
    assert.deepEqual((await signInLan()).roles, ['TEACHER', 'PARENT']);
  });

  it('the account shows who locked it, when and why, only while locked', async () => {
    const huy = await value('SELECT full_name FROM users WHERE user_id = $1', [admin.userId]);
    const info = async () => (await getAccount(String(id), admin)).lockInfo;
    assert.deepEqual(await info(), { account: null, roles: {} });

    const { TEACHER } = (await lock('TEACHER')).lockInfo.roles;
    assert.deepEqual([TEACHER.by, TEACHER.reason, Boolean(TEACHER.at)], [huy, 'Kỷ luật', true]);

    await lockAccount({ idParam: String(id), actor: admin, reason: 'Nghỉ việc' });
    const both = await info();
    assert.equal(both.account.reason, 'Nghỉ việc');
    assert.equal(both.roles.TEACHER.reason, 'Kỷ luật');

    await unlockAccount({ idParam: String(id), actor: admin });
    await unlock('TEACHER');
    assert.deepEqual(await info(), { account: null, roles: {} });
  });

  it('locked Parent: still teaches', async () => {
    await lock('PARENT');
    assert.deepEqual((await signInLan()).roles, ['TEACHER']);
    assert.equal(await inTeacherGroup(), 1);
  });

  it('never both roles; no double lock or unlock', async () => {
    await assert.rejects(unlock('TEACHER'), appError(409, 'MSG_ACCOUNT_STATE'));
    await lock('TEACHER');
    await assert.rejects(lock('TEACHER'), appError(409, 'MSG_ACCOUNT_STATE'));
    await assert.rejects(lock('PARENT'), appError(409, 'MSG_ROLE_LOCK_LAST'));
  });

  it('only Teacher + Parent accounts, only those two roles', async () => {
    const state = appError(409, 'MSG_ROLE_LOCK_STATE');
    await assert.rejects(lock('SCHOOL_MANAGER'), state);
    await assert.rejects(lock('TEACHER', admin, await userId('longhv')), state);
  });

  it('a School Manager may lock it; a teacher may not lock themself', async () => {
    assert.deepEqual((await lock('TEACHER', await actorOf('binhnv', 'SCHOOL_MANAGER'))).lockedRoles, ['TEACHER']);
    await assert.rejects(lock('PARENT', { userId: id, activeRole: 'SYSTEM_ADMIN' }), appError(403, 'MSG_CANNOT_LOCK_SELF'));
  });

  // Dropping the columns here would lock the table for the other test files, so only the condition itself is checked.
  it('a user_roles row without the columns counts as open', async () => {
    const rows = `FROM (SELECT 1 AS user_id) ur WHERE`;
    assert.equal(await value(`SELECT COUNT(*) ${rows} ${roleIsOpen('ur')}`), 1);
    assert.equal(await value(`SELECT COUNT(*) ${rows} ${roleIsLocked('ur')}`), 0);
  });
});
