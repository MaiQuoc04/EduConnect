// Report 5.1, sheet "school-years" (FE-04, KhanhND): closeSemester() – semesters.service.js, UTC001..UTC007.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled
// back. Seed-full data: school year 2026-2027 (semester 1 OPEN until 15/01/2027, semester 2 OPEN) and the next year
// 2027-2028. The dates a case needs (a semester that ended, a year that ended) are moved inside the test transaction.
import { describe, expect, test } from 'vitest';
import { rollbackEachTest, skipReason, value } from '../../../helpers/localDb.js';

await import('@src/routes.js');
const { closeSemester } = await import('@src/modules/school-years/semesters.service.js');
const { pool } = await import('@src/config/db.js');

const yearId = (name) => value('SELECT school_year_id FROM school_years WHERE year_name = $1', [name]).then(Number);
const semesterId = async (no, year = '2026-2027') =>
  Number(await value('SELECT semester_id FROM semesters WHERE semester_no = $1 AND school_year_id = $2', [no, await yearId(year)]));
// Last day of semester 1 of 2026-2027 = today + days (negative: in the past).
const semester1EndsIn = async (days) =>
  pool.query('UPDATE semesters SET end_date = CURRENT_DATE + $1::int WHERE semester_id = $2', [days, await semesterId(1)]);
const statusOf = (id) => value('SELECT status FROM semesters WHERE semester_id = $1', [id]);

describe.skipIf(skipReason)('closeSemester() – semesters.service.js', () => {
  rollbackEachTest();

  const closed = (r) => {
    expect(r.semesters[0]).toMatchObject({ status: 'CLOSED', canClose: false, canReopen: true });
    expect(r.semesters[1].status).toBe('OPEN');
  };

  test('UTC001 semester 1 of 2026-2027 ended 10 days ago -> CLOSED, canReopen = true', async () => {
    await semester1EndsIn(-10);
    const r = await closeSemester(await yearId('2026-2027'), await semesterId(1));
    closed(r);
    expect(await statusOf(await semesterId(1))).toBe('CLOSED');
  });

  test('UTC002 semester 1 ended yesterday (first day it can be closed) -> CLOSED', async () => {
    await semester1EndsIn(-1);
    closed(await closeSemester(await yearId('2026-2027'), await semesterId(1)));
  });

  test('UTC003 semester 1 ends today (its last day) -> 400 MSG_SEMESTER_NOT_ENDED', async () => {
    await semester1EndsIn(0);
    await expect(closeSemester(await yearId('2026-2027'), await semesterId(1))).rejects.toMatchObject({
      status: 400,
      code: 'MSG_SEMESTER_NOT_ENDED',
      message: 'A semester can be closed only after its last day.',
    });
    expect(await statusOf(await semesterId(1))).toBe('OPEN');
  });

  test('UTC004 semester 1 already CLOSED -> 409 MSG_SEMESTER_CLOSED', async () => {
    await semester1EndsIn(-10);
    await pool.query(`UPDATE semesters SET status = 'CLOSED' WHERE semester_id = $1`, [await semesterId(1)]);
    await expect(closeSemester(await yearId('2026-2027'), await semesterId(1))).rejects.toMatchObject({
      status: 409,
      code: 'MSG_SEMESTER_CLOSED',
      message: 'This semester is already closed.',
    });
  });

  test('UTC005 school year 2026-2027 ended yesterday, semester 2 too -> semester 2 CLOSED', async () => {
    await pool.query(
      `UPDATE semesters SET start_date = CURRENT_DATE - 60, end_date = CURRENT_DATE - 31 WHERE semester_id = $1`,
      [await semesterId(1)],
    );
    await pool.query(
      `UPDATE semesters SET start_date = CURRENT_DATE - 30, end_date = CURRENT_DATE - 1 WHERE semester_id = $1`,
      [await semesterId(2)],
    );
    await pool.query(`UPDATE school_years SET end_date = CURRENT_DATE - 1 WHERE year_name = '2026-2027'`);
    const r = await closeSemester(await yearId('2026-2027'), await semesterId(2));
    expect(r.semesters[1].status).toBe('CLOSED');
  });

  test('UTC006 yearId of 2027-2028 with semester 1 of 2026-2027 -> 404 NOT_FOUND "Semester not found."', async () => {
    await semester1EndsIn(-10);
    await expect(closeSemester(await yearId('2027-2028'), await semesterId(1))).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Semester not found.',
    });
    expect(await statusOf(await semesterId(1))).toBe('OPEN');
  });

  test('UTC007 yearId = "abc" -> 404 NOT_FOUND "School year not found."', async () => {
    await expect(closeSemester('abc', await semesterId(1))).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'School year not found.',
    });
  });
});
