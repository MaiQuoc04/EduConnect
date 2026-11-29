// Unit tests of importAccounts (UC-96). R5.1 Unit Test, sheet `admin`, UTC025–UTC042.
// Needs the local test database (src/testing/localDb.js).
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import { actorOf, appError, lastLog, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

const { buildTemplate, importAccounts, TEMPLATES } = await import('./accountImport.service.js');
const { pool } = await import('../../config/db.js');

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
const an = { fullName: 'Nguyễn Văn An', studentCode: 'HS000101', dob: '05/09/2010', gender: 'Nam' };
const binh = { fullName: 'Trần Thị Bình', studentCode: 'HS000102' };
const students = (n) => Array.from({ length: n }, (_, i) => ({ fullName: `Học Sinh ${'A'.repeat(1 + (i % 3))}`, studentCode: code('HS', 200000 + i) }));

describe('importAccounts', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  async function run(type, file, username = 'huynq') {
    const actor = await actorOf(username, username === 'huynq' ? 'SYSTEM_ADMIN' : 'SCHOOL_MANAGER');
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

  it('UTC025 creates every student of the file', async () => {
    const result = await importRows('STUDENT', [an, binh]);
    assert.equal(result.createdCount, 2);
    assert.equal(result.skippedCount, 0);
    assert.deepEqual(result.accounts.map((a) => a.username), ['annvhs000101', 'binhtths000102']);
    assert.ok(result.accounts.every((a) => a.temporaryPassword));
    assert.match(result.file.name, /^tai-khoan-hoc-sinh-\d{8}\.xlsx$/);
    assert.equal(
      await value("SELECT COUNT(*) FROM users WHERE username = ANY($1) AND status = 'ACTIVE' AND must_change_password", [
        ['annvhs000101', 'binhtths000102'],
      ]),
      2,
    );
    const { detail } = await lastLog('ACCOUNT_IMPORT');
    assert.deepEqual(detail, { type: 'STUDENT', fileName: 'hoc-sinh.xlsx', created: 2, skipped: 0 });
  });

  it('UTC026 skips an invalid row', async () => {
    const result = await importRows('STUDENT', [an, binh, { fullName: 'Lê Văn Cường', studentCode: 'HS12' }]);
    assert.equal(result.createdCount, 2);
    assert.equal(result.skippedCount, 1);
    const { detail } = await lastLog('ACCOUNT_IMPORT');
    assert.equal(detail.created, 2);
    assert.equal(detail.skipped, 1);
  });

  it('UTC027 teacher: list spelling of the department, joins the teacher group', async () => {
    const result = await importRows('TEACHER', [
      { fullName: 'Phạm Minh Đức', teacherCode: 'GV000101', department: 'to toan – khoa hoc tu nhien' },
    ]);
    assert.equal(result.createdCount, 1);
    assert.equal(result.accounts[0].username, 'ducpmgv000101');
    assert.equal(await value("SELECT department FROM teachers WHERE teacher_code = 'GV000101'"), 'Tổ Toán – Khoa học tự nhiên');
    assert.equal(await inSchoolGroup('ducpmgv000101'), 1);
    assert.ok(await lastLog('ACCOUNT_IMPORT'));
  });

  it('UTC028 parent: puts back the leading 0 of a number cell', async () => {
    const result = await importRows('PARENT', [{ fullName: 'Võ Thị Hoa', phone: 905111222 }]);
    assert.equal(result.createdCount, 1);
    assert.equal(result.accounts[0].username, 'ph.hoavt');
    assert.equal(await value("SELECT phone FROM users WHERE username = 'ph.hoavt'"), '0905111222');
    assert.ok(await lastLog('ACCOUNT_IMPORT'));
  });

  it('UTC029 School Manager account joins the teacher group', async () => {
    const result = await importRows('SCHOOL_MANAGER', [{ fullName: 'Đỗ Văn Nam' }]);
    assert.equal(result.createdCount, 1);
    assert.equal(result.accounts[0].username, 'sm.namdv');
    assert.equal(await inSchoolGroup('sm.namdv'), 1);
    assert.ok(await lastLog('ACCOUNT_IMPORT'));
  });

  it('UTC030 a School Manager may import students', async () => {
    const result = await importRows('STUDENT', [an], 'binhnv');
    assert.equal(result.createdCount, 1);
    assert.equal((await lastLog('ACCOUNT_IMPORT')).user_id, await userId('binhnv'));
  });

  it('UTC031 500 rows', { timeout: 300_000 }, async () => {
    const result = await importRows('STUDENT', students(500));
    assert.equal(result.createdCount, 500);
  });

  it('UTC032 501 rows are refused', async () => {
    const before = await userCount();
    await assert.rejects(importRows('STUDENT', students(501)), appError(400, 'MSG_IMPORT_TOO_MANY_ROWS'));
    assert.equal(await userCount(), before);
  });

  it('UTC033 header only', async () => {
    await assert.rejects(importRows('STUDENT', []), appError(400, 'MSG_IMPORT_EMPTY'));
  });

  it('UTC034 a School Manager may not import School Managers', async () => {
    const file = await templateFile('SCHOOL_MANAGER', [{ fullName: 'Đỗ Văn Nam' }]);
    await assert.rejects(run('SCHOOL_MANAGER', file, 'binhnv'), appError(403, 'FORBIDDEN'));
  });

  it('UTC035 unknown account type', async () => {
    const file = await templateFile('STUDENT', [an]);
    await assert.rejects(run('ADMIN', file), appError(400, 'MSG_IMPORT_TYPE'));
  });

  it('UTC036 no file', async () => {
    await assert.rejects(run('STUDENT', null), appError(400, 'MSG_REQUIRED'));
  });

  it('UTC037 not an .xlsx / .csv file', async () => {
    const file = { originalname: 'danh-sach.pdf', buffer: Buffer.from('%PDF-1.7') };
    await assert.rejects(run('STUDENT', file), appError(400, 'MSG_IMPORT_FILE'));
  });

  it('UTC038 a required column is missing', async () => {
    const file = await templateFile('STUDENT', [an], { without: 'studentCode' });
    await assert.rejects(
      run('STUDENT', file),
      appError(400, 'MSG_IMPORT_TEMPLATE', { missing: ['Mã học sinh (HS + 6 số)'] }),
    );
  });

  it('UTC039 no valid row, nothing saved', async () => {
    const before = await userCount();
    await assert.rejects(
      importRows('STUDENT', [{ ...an, email: 'baopg@educonnect.test' }]),
      appError(400, 'MSG_IMPORT_NO_VALID_ROWS'),
    );
    assert.equal(await userCount(), before);
  });

  it('UTC040 skips a code that another student has', async () => {
    await pool.query('UPDATE students SET student_code = $1 WHERE user_id = $2', ['HS000900', await userId('baopg')]);
    const result = await importRows('STUDENT', [an, { ...binh, studentCode: 'HS000900' }]);
    assert.equal(result.createdCount, 1);
    assert.equal(result.skippedCount, 1);
  });

  it('UTC041 the same phone twice in the file', async () => {
    const parent = (fullName) => ({ fullName, phone: '0905777888' });
    const result = await importRows('PARENT', [parent('Võ Thị Hoa'), parent('Đỗ Văn Nam')]);
    assert.equal(result.createdCount, 1);
    assert.equal(result.skippedCount, 1);
    assert.deepEqual(result.accounts.map((a) => a.row), [2]);
  });

  it('UTC042 skips an impossible date of birth', async () => {
    const result = await importRows('STUDENT', [an, { ...binh, dob: '30/02/2010' }]);
    assert.equal(result.createdCount, 1);
    assert.equal(result.skippedCount, 1);
  });
});
