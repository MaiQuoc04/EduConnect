// Unit tests of addRole (add a combinable role to an account). R5.1 Unit Test, sheet `admin`, UTC043–UTC060.
// Needs the local test database (src/testing/localDb.js).
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { actorOf, appError, lastLog, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

const { addRole } = await import('./accountControl.service.js');
const { pool } = await import('../../config/db.js');

describe('addRole', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  const add = async (idParam, body, actor = 'huynq') =>
    addRole({
      idParam: String(idParam),
      body,
      actor: await actorOf(actor, actor === 'huynq' ? 'SYSTEM_ADMIN' : 'SCHOOL_MANAGER'),
      ip: '127.0.0.1',
    });
  const addTo = async (username, body, actor) => add(await userId(username), body, actor);

  const invalid = (fields) => appError(400, 'MSG_ACCOUNT_INVALID', { fields });
  const departmentId = (name) => value('SELECT department_id FROM departments WHERE department_name = $1', [name]);
  const memberships = (username) =>
    value(
      `SELECT COUNT(*) FROM group_members m JOIN groups g ON g.group_id = m.group_id JOIN users u ON u.user_id = m.user_id
       WHERE g.group_type = 'TEACHER_SCHOOL' AND m.left_at IS NULL AND u.username = $1`,
      [username],
    );
  // A teacher account without a phone number.
  async function teacherWithoutPhone() {
    await pool.query('UPDATE users SET phone = NULL WHERE username = $1', ['longhv']);
    return userId('longhv');
  }

  it('UTC043 adds Parent to a teacher, phone unchanged', async () => {
    const account = await addTo('lannt', { role: 'PARENT', parent: { occupation: 'Giáo viên' } });
    assert.deepEqual(account.roles, ['TEACHER', 'PARENT']);
    assert.equal(account.phone, '0905000021');
    assert.equal(await value('SELECT occupation FROM parents WHERE user_id = $1', [await userId('lannt')]), 'Giáo viên');
    assert.deepEqual((await lastLog('ROLE_CHANGE')).detail, { added: 'PARENT', roles: ['TEACHER', 'PARENT'] });
  });

  it('UTC044 adds Teacher to a parent', async () => {
    const account = await addTo('toanpv', {
      role: 'TEACHER',
      teacher: { teacherCode: 'gv000201', departmentId: await departmentId('Tổ Toán – Khoa học tự nhiên') },
    });
    assert.deepEqual(account.roles, ['TEACHER', 'PARENT']);
    const { rows } = await pool.query('SELECT teacher_code, department FROM teachers WHERE user_id = $1', [
      await userId('toanpv'),
    ]);
    assert.deepEqual(rows, [{ teacher_code: 'GV000201', department: 'Tổ Toán – Khoa học tự nhiên' }]);
    assert.equal(await memberships('toanpv'), 1);
    assert.equal((await lastLog('ROLE_CHANGE')).detail.added, 'TEACHER');
  });

  it('UTC045 School Manager cannot be added to a teacher', async () => {
    await assert.rejects(addTo('lannt', { role: 'SCHOOL_MANAGER' }), invalid({ role: 'EXCLUSIVE' }));
  });

  it('a School Manager account takes no other role', async () => {
    await assert.rejects(
      addTo('vinhpq', { role: 'TEACHER', teacher: { teacherCode: 'GV000107' } }),
      invalid({ role: 'EXCLUSIVE' }),
    );
    await assert.rejects(addTo('binhnv', { role: 'PARENT' }), invalid({ role: 'EXCLUSIVE' }));
  });

  it('UTC046 a School Manager may add Teacher', async () => {
    const account = await addTo('hanttn', { role: 'TEACHER', teacher: { teacherCode: 'GV000102' } }, 'binhnv');
    assert.deepEqual(account.roles, ['TEACHER', 'PARENT']);
    assert.equal((await lastLog('ROLE_CHANGE')).user_id, await userId('binhnv'));
  });

  it('UTC047 asks for a phone when the new parent has none', async () => {
    const id = await teacherWithoutPhone();
    const account = await add(id, { role: 'PARENT', phone: '0905999888' });
    assert.ok(account.roles.includes('PARENT'));
    assert.equal(await value('SELECT phone FROM users WHERE user_id = $1', [id]), '0905999888');
    assert.ok(await lastLog('ROLE_CHANGE'));
  });

  it('UTC048 parent without any phone is refused', async () => {
    const id = await teacherWithoutPhone();
    await assert.rejects(add(id, { role: 'PARENT' }), invalid({ phone: 'REQUIRED_FOR_PARENT' }));
  });

  it('UTC049 phone of another account', async () => {
    const id = await teacherWithoutPhone();
    await assert.rejects(add(id, { role: 'PARENT', phone: '0905000021' }), invalid({ phone: 'DUPLICATE' }));
  });

  it('UTC050 a School Manager may not add School Manager', async () => {
    await assert.rejects(addTo('hanttn', { role: 'SCHOOL_MANAGER' }, 'binhnv'), appError(403, 'FORBIDDEN'));
  });

  it('UTC051 account outside the School Manager scope', async () => {
    await assert.rejects(
      addTo('vinhpq', { role: 'TEACHER', teacher: { teacherCode: 'GV000103' } }, 'binhnv'),
      appError(403, 'FORBIDDEN'),
    );
  });

  it('UTC052 Student cannot be added', async () => {
    await assert.rejects(addTo('lannt', { role: 'STUDENT' }), invalid({ role: 'INVALID' }));
  });

  it('UTC053 role already assigned', async () => {
    await assert.rejects(
      addTo('lannt', { role: 'TEACHER', teacher: { teacherCode: 'GV000104' } }),
      invalid({ role: 'ALREADY_ASSIGNED' }),
    );
  });

  it('UTC054 a student account takes no other role', async () => {
    await assert.rejects(addTo('baopg', { role: 'PARENT', phone: '0905999777' }), invalid({ role: 'EXCLUSIVE' }));
  });

  it('UTC055 a System Admin account takes no other role', async () => {
    await assert.rejects(
      addTo('ductm', { role: 'TEACHER', teacher: { teacherCode: 'GV000105' } }),
      invalid({ role: 'EXCLUSIVE' }),
    );
  });

  it('UTC056 teacher code of another teacher', async () => {
    await pool.query('UPDATE teachers SET teacher_code = $1 WHERE user_id = $2', ['GV000900', await userId('maitt')]);
    await assert.rejects(
      addTo('oanhntk', { role: 'TEACHER', teacher: { teacherCode: 'GV000900' } }),
      invalid({ teacherCode: 'DUPLICATE' }),
    );
  });

  it('UTC057 teacher code missing', async () => {
    await assert.rejects(addTo('oanhntk', { role: 'TEACHER', teacher: {} }), invalid({ teacherCode: 'REQUIRED' }));
  });

  it('UTC058 department not in the list', async () => {
    await assert.rejects(
      addTo('oanhntk', { role: 'TEACHER', teacher: { teacherCode: 'GV000106', department: 'Tổ Âm nhạc' } }),
      invalid({ department: 'NOT_IN_LIST' }),
    );
  });

  it('UTC059 account id that is not a number', async () => {
    await assert.rejects(add('abc', { role: 'PARENT' }), appError(404, 'NOT_FOUND'));
  });

  it('UTC060 account that does not exist', async () => {
    await assert.rejects(add(999999, { role: 'PARENT' }), appError(404, 'NOT_FOUND'));
  });
});
