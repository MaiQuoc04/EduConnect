// Report 5.1, sheet "admin" (FE-13, LinhNM): addRole() – accountControl.service.js, UTC043..UTC060
// (add a combinable role to an account). Needs the local test database with the full sample data (node scripts/dev-local-db.js --full);
// every test is rolled back.
// Seed data: seed-full (same as the shared DB since 30/11/2026): sa.huynq / sa.honglt (System Admins), sm.binhnv /
// sm.haltt (School Managers), huonglmgv000001 (phone 0912120001) / phuonglqgv000033 / tudkgv000010 (teachers),
// ph.trungtk1 / ph.hangtq (parents), ph.minhnq (parent, LOCKED), tientdhs000421 (student).
// Moved from src/modules/admin/addRole.test.js (node:test): same cases, Vitest syntax.
import { describe, expect, test } from 'vitest';
import { actorOf, lastLog, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { addRole } = await import('@src/modules/admin/accountControl.service.js');
const { pool } = await import('@src/config/db.js');

describe.skipIf(skipReason)('addRole() – accountControl.service.js', () => {
  rollbackEachTest();

  const add = async (idParam, body, actor = 'sa.huynq') =>
    addRole({
      idParam: String(idParam),
      body,
      actor: await actorOf(actor, actor === 'sa.huynq' ? 'SYSTEM_ADMIN' : 'SCHOOL_MANAGER'),
      ip: '127.0.0.1',
    });
  const addTo = async (username, body, actor) => add(await userId(username), body, actor);

  const invalid = (fields) => ({ status: 400, code: 'MSG_ACCOUNT_INVALID', details: { fields } });
  const forbidden = { status: 403, code: 'FORBIDDEN' };
  const notFound = { status: 404, code: 'NOT_FOUND' };
  const departmentId = (name) => value('SELECT department_id FROM departments WHERE department_name = $1', [name]);
  const memberships = (username) =>
    value(
      `SELECT COUNT(*) FROM group_members m JOIN groups g ON g.group_id = m.group_id JOIN users u ON u.user_id = m.user_id
       WHERE g.group_type = 'TEACHER_SCHOOL' AND m.left_at IS NULL AND u.username = $1`,
      [username],
    );
  // A teacher account without a phone number.
  async function teacherWithoutPhone() {
    await pool.query('UPDATE users SET phone = NULL WHERE username = $1', ['phuonglqgv000033']);
    return userId('phuonglqgv000033');
  }

  test('UTC043 adds Parent to a teacher, phone unchanged', async () => {
    const account = await addTo('huonglmgv000001', { role: 'PARENT', parent: { occupation: 'Giáo viên' } });
    expect(account.roles).toEqual(['TEACHER', 'PARENT']);
    expect(account.phone).toBe('0912120001');
    expect(await value('SELECT occupation FROM parents WHERE user_id = $1', [await userId('huonglmgv000001')])).toBe('Giáo viên');
    expect((await lastLog('ROLE_CHANGE')).detail).toEqual({ added: 'PARENT', roles: ['TEACHER', 'PARENT'] });
  });

  test('UTC044 adds Teacher to a parent', async () => {
    const account = await addTo('ph.trungtk1', {
      role: 'TEACHER',
      teacher: { teacherCode: 'gv000201', departmentId: await departmentId('Tổ Toán – Khoa học tự nhiên') },
    });
    expect(account.roles).toEqual(['TEACHER', 'PARENT']);
    const { rows } = await pool.query('SELECT teacher_code, department FROM teachers WHERE user_id = $1', [
      await userId('ph.trungtk1'),
    ]);
    expect(rows).toEqual([{ teacher_code: 'GV000201', department: 'Tổ Toán – Khoa học tự nhiên' }]);
    expect(await memberships('ph.trungtk1')).toBe(1);
    expect((await lastLog('ROLE_CHANGE')).detail.added).toBe('TEACHER');
  });

  test('UTC045 School Manager cannot be added to a teacher', async () => {
    await expect(addTo('huonglmgv000001', { role: 'SCHOOL_MANAGER' })).rejects.toMatchObject(invalid({ role: 'EXCLUSIVE' }));
  });

  test('a School Manager account takes no other role', async () => {
    await expect(addTo('sm.haltt', { role: 'TEACHER', teacher: { teacherCode: 'GV000107' } })).rejects.toMatchObject(
      invalid({ role: 'EXCLUSIVE' }),
    );
    await expect(addTo('sm.binhnv', { role: 'PARENT' })).rejects.toMatchObject(invalid({ role: 'EXCLUSIVE' }));
  });

  test('UTC046 a School Manager may add Teacher', async () => {
    const account = await addTo('ph.hangtq', { role: 'TEACHER', teacher: { teacherCode: 'GV000102' } }, 'sm.binhnv');
    expect(account.roles).toEqual(['TEACHER', 'PARENT']);
    expect((await lastLog('ROLE_CHANGE')).user_id).toBe(await userId('sm.binhnv'));
  });

  test('UTC047 asks for a phone when the new parent has none', async () => {
    const id = await teacherWithoutPhone();
    const account = await add(id, { role: 'PARENT', phone: '0905999888' });
    expect(account.roles).toContain('PARENT');
    expect(await value('SELECT phone FROM users WHERE user_id = $1', [id])).toBe('0905999888');
    expect(await lastLog('ROLE_CHANGE')).toBeDefined();
  });

  test('UTC048 parent without any phone is refused', async () => {
    const id = await teacherWithoutPhone();
    await expect(add(id, { role: 'PARENT' })).rejects.toMatchObject(invalid({ phone: 'REQUIRED_FOR_PARENT' }));
  });

  test('UTC049 phone of another account', async () => {
    const id = await teacherWithoutPhone();
    await expect(add(id, { role: 'PARENT', phone: '0912120001' })).rejects.toMatchObject(invalid({ phone: 'DUPLICATE' }));
  });

  test('UTC050 a School Manager may not add School Manager', async () => {
    await expect(addTo('ph.hangtq', { role: 'SCHOOL_MANAGER' }, 'sm.binhnv')).rejects.toMatchObject(forbidden);
  });

  test('UTC051 account outside the School Manager scope', async () => {
    await expect(
      addTo('sm.haltt', { role: 'TEACHER', teacher: { teacherCode: 'GV000103' } }, 'sm.binhnv'),
    ).rejects.toMatchObject(forbidden);
  });

  test('UTC052 Student cannot be added', async () => {
    await expect(addTo('huonglmgv000001', { role: 'STUDENT' })).rejects.toMatchObject(invalid({ role: 'INVALID' }));
  });

  test('UTC053 role already assigned', async () => {
    await expect(addTo('huonglmgv000001', { role: 'TEACHER', teacher: { teacherCode: 'GV000104' } })).rejects.toMatchObject(
      invalid({ role: 'ALREADY_ASSIGNED' }),
    );
  });

  test('UTC054 a student account takes no other role', async () => {
    await expect(addTo('tientdhs000421', { role: 'PARENT', phone: '0905999777' })).rejects.toMatchObject(
      invalid({ role: 'EXCLUSIVE' }),
    );
  });

  test('UTC055 a System Admin account takes no other role', async () => {
    await expect(addTo('sa.honglt', { role: 'TEACHER', teacher: { teacherCode: 'GV000105' } })).rejects.toMatchObject(
      invalid({ role: 'EXCLUSIVE' }),
    );
  });

  test('UTC056 teacher code of another teacher', async () => {
    await pool.query('UPDATE teachers SET teacher_code = $1 WHERE user_id = $2', ['GV000900', await userId('tudkgv000010')]);
    await expect(addTo('ph.minhnq', { role: 'TEACHER', teacher: { teacherCode: 'GV000900' } })).rejects.toMatchObject(
      invalid({ teacherCode: 'DUPLICATE' }),
    );
  });

  test('UTC057 teacher code missing', async () => {
    await expect(addTo('ph.minhnq', { role: 'TEACHER', teacher: {} })).rejects.toMatchObject(
      invalid({ teacherCode: 'REQUIRED' }),
    );
  });

  test('UTC058 department not in the list', async () => {
    await expect(
      addTo('ph.minhnq', { role: 'TEACHER', teacher: { teacherCode: 'GV000106', department: 'Tổ Âm nhạc' } }),
    ).rejects.toMatchObject(invalid({ department: 'NOT_IN_LIST' }));
  });

  test('UTC059 account id that is not a number', async () => {
    await expect(add('abc', { role: 'PARENT' })).rejects.toMatchObject(notFound);
  });

  test('UTC060 account that does not exist', async () => {
    await expect(add(999999, { role: 'PARENT' })).rejects.toMatchObject(notFound);
  });
});
