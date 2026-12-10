// Report 5.1, sheet "admin" (FE-13, LinhNM): importAccounts() – accountImport.service.js, UTC025..UTC042 (UC-96).
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled back.
// Seed data: seed-full (same as the shared DB since 30/11/2026): sa.huynq (System Admin), sm.binhnv (School Manager),
// tientdhs000421 (student HS000421, email tientdhs000421@educonnect.test). HS000101/HS000102 are taken there, so the
// file uses HS000601/HS000602 (free).
// Moved from src/modules/admin/accountImport.test.js (node:test): same cases, Vitest syntax.
import { describe, expect, test } from 'vitest';
import ExcelJS from 'exceljs';
import { actorOf, lastLog, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { buildTemplate, importAccounts, TEMPLATES } = await import('@src/modules/admin/accountImport.service.js');
const { pool } = await import('@src/config/db.js');

// A file made from the downloaded template of `type`; each row = { field: value }. `without` removes one column.
async function templateFile(type, rows, { without } = {}) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await buildTemplate(type)).buffer);
  const ws = wb.worksheets[0];
  const { columns, name } = TEMPLATES[type];
  rows.forEach((values, i) => {
    columns.forEach((field, c) => {
      if (values[field] !== undefined) ws.getRow(i + 2).getCell(c + 1).value = values[field];
    });
  });
  if (without) ws.spliceColumns(columns.indexOf(without) + 1, 1);
  return { originalname: `${name}.xlsx`, buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}

const code = (prefix, n) => `${prefix}${String(n).padStart(6, '0')}`;
const an = { fullName: 'Nguyễn Văn An', studentCode: 'HS000601', dob: '05/09/2010', gender: 'Nam' };
const binh = { fullName: 'Trần Thị Bình', studentCode: 'HS000602' };
const students = (n) => Array.from({ length: n }, (_, i) => ({ fullName: `Học Sinh ${'A'.repeat(1 + (i % 3))}`, studentCode: code('HS', 200000 + i) }));

describe.skipIf(skipReason)('importAccounts() – accountImport.service.js', () => {
  rollbackEachTest();

  async function run(type, file, username = 'sa.huynq') {
    const actor = await actorOf(username, username === 'sa.huynq' ? 'SYSTEM_ADMIN' : 'SCHOOL_MANAGER');
    return importAccounts({ file, type, actor, actorId: actor.userId, ip: '127.0.0.1' });
  }
  const importRows = async (type, rows, username) => run(type, await templateFile(type, rows), username);

  const userCount = () => value('SELECT COUNT(*) FROM users');
  const inSchoolGroup = (username) =>
    value(
      `SELECT COUNT(*) FROM group_members m JOIN groups g ON g.group_id = m.group_id JOIN users u ON u.user_id = m.user_id
       WHERE g.group_type = 'TEACHER_SCHOOL' AND m.left_at IS NULL AND u.username = $1`,
      [username],
    );

  test('UTC025 creates every student of the file', async () => {
    const result = await importRows('STUDENT', [an, binh]);
    expect(result.createdCount).toBe(2);
    expect(result.skippedCount).toBe(0);
    expect(result.accounts.map((a) => a.username)).toEqual(['annvhs000601', 'binhtths000602']);
    expect(result.accounts.every((a) => a.temporaryPassword)).toBe(true);
    expect(result.file.name).toMatch(/^tai-khoan-hoc-sinh-\d{8}\.xlsx$/);
    expect(
      await value("SELECT COUNT(*) FROM users WHERE username = ANY($1) AND status = 'ACTIVE' AND must_change_password", [
        ['annvhs000601', 'binhtths000602'],
      ]),
    ).toBe(2);
    const { detail } = await lastLog('ACCOUNT_IMPORT');
    expect(detail).toEqual({ type: 'STUDENT', fileName: 'hoc-sinh.xlsx', created: 2, skipped: 0 });
  });

  test('UTC026 skips an invalid row', async () => {
    const result = await importRows('STUDENT', [an, binh, { fullName: 'Lê Văn Cường', studentCode: 'HS12' }]);
    expect(result.createdCount).toBe(2);
    expect(result.skippedCount).toBe(1);
    const { detail } = await lastLog('ACCOUNT_IMPORT');
    expect(detail.created).toBe(2);
    expect(detail.skipped).toBe(1);
  });

  test('UTC027 teacher: list spelling of the department, joins the teacher group', async () => {
    const result = await importRows('TEACHER', [
      { fullName: 'Phạm Minh Đức', teacherCode: 'GV000101', department: 'to toan – khoa hoc tu nhien' },
    ]);
    expect(result.createdCount).toBe(1);
    expect(result.accounts[0].username).toBe('ducpmgv000101');
    expect(await value("SELECT department FROM teachers WHERE teacher_code = 'GV000101'")).toBe('Tổ Toán – Khoa học tự nhiên');
    expect(await inSchoolGroup('ducpmgv000101')).toBe(1);
    expect(await lastLog('ACCOUNT_IMPORT')).toBeDefined();
  });

  test('UTC028 parent: puts back the leading 0 of a number cell', async () => {
    const result = await importRows('PARENT', [{ fullName: 'Võ Thị Hoa', phone: 905111222 }]);
    expect(result.createdCount).toBe(1);
    expect(result.accounts[0].username).toBe('ph.hoavt');
    expect(await value("SELECT phone FROM users WHERE username = 'ph.hoavt'")).toBe('0905111222');
    expect(await lastLog('ACCOUNT_IMPORT')).toBeDefined();
  });

  test('UTC029 School Manager account joins the teacher group', async () => {
    const result = await importRows('SCHOOL_MANAGER', [{ fullName: 'Đỗ Văn Nam' }]);
    expect(result.createdCount).toBe(1);
    expect(result.accounts[0].username).toBe('sm.namdv');
    expect(await inSchoolGroup('sm.namdv')).toBe(1);
    expect(await lastLog('ACCOUNT_IMPORT')).toBeDefined();
  });

  test('UTC030 a School Manager may import students', async () => {
    const result = await importRows('STUDENT', [an], 'sm.binhnv');
    expect(result.createdCount).toBe(1);
    expect((await lastLog('ACCOUNT_IMPORT')).user_id).toBe(await userId('sm.binhnv'));
  });

  test('UTC031 500 rows', { timeout: 300_000 }, async () => {
    const result = await importRows('STUDENT', students(500));
    expect(result.createdCount).toBe(500);
  });

  test('UTC032 501 rows are refused', async () => {
    const before = await userCount();
    await expect(importRows('STUDENT', students(501))).rejects.toMatchObject({ status: 400, code: 'MSG_IMPORT_TOO_MANY_ROWS' });
    expect(await userCount()).toBe(before);
  });

  test('UTC033 header only', async () => {
    await expect(importRows('STUDENT', [])).rejects.toMatchObject({ status: 400, code: 'MSG_IMPORT_EMPTY' });
  });

  test('UTC034 a School Manager may not import School Managers', async () => {
    const file = await templateFile('SCHOOL_MANAGER', [{ fullName: 'Đỗ Văn Nam' }]);
    await expect(run('SCHOOL_MANAGER', file, 'sm.binhnv')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  test('UTC035 unknown account type', async () => {
    const file = await templateFile('STUDENT', [an]);
    await expect(run('ADMIN', file)).rejects.toMatchObject({ status: 400, code: 'MSG_IMPORT_TYPE' });
  });

  test('UTC036 no file', async () => {
    await expect(run('STUDENT', null)).rejects.toMatchObject({ status: 400, code: 'MSG_REQUIRED' });
  });

  test('UTC037 not an .xlsx / .csv file', async () => {
    const file = { originalname: 'danh-sach.pdf', buffer: Buffer.from('%PDF-1.7') };
    await expect(run('STUDENT', file)).rejects.toMatchObject({ status: 400, code: 'MSG_IMPORT_FILE' });
  });

  test('UTC038 a required column is missing', async () => {
    const file = await templateFile('STUDENT', [an], { without: 'studentCode' });
    await expect(run('STUDENT', file)).rejects.toMatchObject({
      status: 400,
      code: 'MSG_IMPORT_TEMPLATE',
      details: { missing: ['Mã học sinh (HS + 6 số)'] },
    });
  });

  test('UTC039 no valid row, nothing saved', async () => {
    const before = await userCount();
    await expect(importRows('STUDENT', [{ ...an, email: 'tientdhs000421@educonnect.test' }])).rejects.toMatchObject({
      status: 400,
      code: 'MSG_IMPORT_NO_VALID_ROWS',
    });
    expect(await userCount()).toBe(before);
  });

  test('UTC040 skips a code that another student has', async () => {
    await pool.query('UPDATE students SET student_code = $1 WHERE user_id = $2', ['HS000900', await userId('tientdhs000421')]);
    const result = await importRows('STUDENT', [an, { ...binh, studentCode: 'HS000900' }]);
    expect(result.createdCount).toBe(1);
    expect(result.skippedCount).toBe(1);
  });

  test('UTC041 the same phone twice in the file', async () => {
    const parent = (fullName) => ({ fullName, phone: '0905777888' });
    const result = await importRows('PARENT', [parent('Võ Thị Hoa'), parent('Đỗ Văn Nam')]);
    expect(result.createdCount).toBe(1);
    expect(result.skippedCount).toBe(1);
    expect(result.accounts.map((a) => a.row)).toEqual([2]);
  });

  test('UTC042 skips an impossible date of birth', async () => {
    const result = await importRows('STUDENT', [an, { ...binh, dob: '30/02/2010' }]);
    expect(result.createdCount).toBe(1);
    expect(result.skippedCount).toBe(1);
  });
});
