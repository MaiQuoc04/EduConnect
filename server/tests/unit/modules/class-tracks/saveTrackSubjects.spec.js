// Report 5.1, sheet "class-tracks" (FE-04, KhanhND): saveTrackSubjects() – class-tracks.service.js, UTC001..UTC019.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled
// back. Seed-full data: class type "Khối A" of grade 10 studies the same 11 subjects in 2026-2027 and 2027-2028
// (ANH 3, DIA 1, GDTC 2, HDTN 3, HOA 3, LY 3, QPAN 1, SINH 2, SU 2, TOAN 4, VAN 3 periods; TIN and KTPL not studied).
// 2026-2027 has grades (subjects locked, periods editable); 2027-2028 has none. School settings of the shared database:
// teaching.subject_max_week = 6, teaching.class_max_week = 38 (checked in the tests that depend on them).
import { describe, expect, test } from 'vitest';
import { rollbackEachTest, skipReason, value } from '../../../helpers/localDb.js';

await import('@src/routes.js');
const { saveTrackSubjects } = await import('@src/modules/class-tracks/class-tracks.service.js');
const { pool } = await import('@src/config/db.js');

const NO_GRADES = '2027-2028';
const WITH_GRADES = '2026-2027';

const yearId = (name) => value('SELECT school_year_id FROM school_years WHERE year_name = $1', [name]).then(Number);
const subjectId = (code) => value('SELECT subject_id FROM subjects WHERE subject_code = $1', [code]).then(Number);
const khoiA10 = () =>
  value(
    `SELECT ct.track_id FROM class_tracks ct JOIN grade_levels gl USING (grade_level_id)
     WHERE ct.track_name = 'Khối A' AND gl.grade_level_name = '10' AND ct.deleted_at IS NULL`,
  ).then(Number);
const setting = (key) => value('SELECT setting_value FROM school_settings WHERE setting_key = $1', [key]);

// The subjects of "Khối A" grade 10 in a year: [{ subjectId, periodsPerWeek }], in subject order.
async function itemsOf(year) {
  const { rows } = await pool.query(
    `SELECT subject_id AS "subjectId", periods_per_week AS "periodsPerWeek" FROM track_subjects
     WHERE track_id = $1 AND school_year_id = $2 ORDER BY subject_id`,
    [await khoiA10(), await yearId(year)],
  );
  return rows;
}
const withPeriods = async (items, code, periodsPerWeek) => {
  const id = await subjectId(code);
  return items.map((i) => (i.subjectId === id ? { ...i, periodsPerWeek } : i));
};
const without = async (items, code) => {
  const id = await subjectId(code);
  return items.filter((i) => i.subjectId !== id);
};
const plusKtpl = async (items) => [...items, { subjectId: await subjectId('KTPL'), periodsPerWeek: 2 }];
// 11 subjects whose periods add up to 38 (5 × 6 + 2 × 2 + 4 × 1); extra = periods added to the last subject.
const spreadTo38 = (items, extra = 0) =>
  items.map((i, n) => ({ ...i, periodsPerWeek: (n < 5 ? 6 : n < 7 ? 2 : 1) + (n === items.length - 1 ? extra : 0) }));

const rowOf = async (year, code) =>
  (
    await pool.query(
      `SELECT periods_per_week AS "periods", weight FROM track_subjects
       WHERE track_id = $1 AND school_year_id = $2 AND subject_id = $3`,
      [await khoiA10(), await yearId(year), await subjectId(code)],
    )
  ).rows[0];
const rowCount = async (year) =>
  Number(
    await value('SELECT COUNT(*) FROM track_subjects WHERE track_id = $1 AND school_year_id = $2', [
      await khoiA10(),
      await yearId(year),
    ]),
  );
const save = async (year, items, id) => saveTrackSubjects(id ?? (await khoiA10()), { schoolYearId: await yearId(year), items });

const RANGE = { status: 400, code: 'MSG_TRACK_PERIODS_RANGE', message: 'Periods per week is a whole number from 1 to 6.' };
const LOCKED = {
  status: 409,
  code: 'MSG_TRACK_WEIGHTS_LOCKED',
  message: 'This school year has grades, so subjects cannot be added or removed.',
};

describe.skipIf(skipReason)('saveTrackSubjects() – class-tracks.service.js', () => {
  rollbackEachTest();

  test('UTC001 2027-2028 (no grades), TOAN 5 periods (was 4) -> TOAN = 5, 11 subjects, weight 1.00', async () => {
    await save(NO_GRADES, await withPeriods(await itemsOf(NO_GRADES), 'TOAN', 5));
    expect(await rowOf(NO_GRADES, 'TOAN')).toEqual({ periods: 5, weight: '1.00' });
    expect(await rowCount(NO_GRADES)).toBe(11);
  });

  test('UTC002 2027-2028 (no grades), DIA removed and KTPL added -> KTPL 2 periods, DIA row deleted', async () => {
    await save(NO_GRADES, await plusKtpl(await without(await itemsOf(NO_GRADES), 'DIA')));
    expect(await rowOf(NO_GRADES, 'DIA')).toBe(undefined);
    expect((await rowOf(NO_GRADES, 'KTPL')).periods).toBe(2);
    expect(await rowCount(NO_GRADES)).toBe(11);
  });

  test('UTC003 2026-2027 (has grades), same 11 subjects, TOAN 5 periods -> saved (periods stay editable)', async () => {
    await save(WITH_GRADES, await withPeriods(await itemsOf(WITH_GRADES), 'TOAN', 5));
    expect((await rowOf(WITH_GRADES, 'TOAN')).periods).toBe(5);
  });

  test('UTC004 2027-2028 (no grades), items = [] -> every track_subjects row of the type and year deleted', async () => {
    await save(NO_GRADES, []);
    expect(await rowCount(NO_GRADES)).toBe(0);
  });

  test('UTC005 TOAN 1 period (minimum) -> TOAN = 1', async () => {
    await save(NO_GRADES, await withPeriods(await itemsOf(NO_GRADES), 'TOAN', 1));
    expect(await rowOf(NO_GRADES, 'TOAN')).toEqual({ periods: 1, weight: '1.00' });
  });

  test('UTC006 TOAN 6 periods (maximum, teaching.subject_max_week = 6) -> TOAN = 6', async () => {
    expect(await setting('teaching.subject_max_week')).toBe('6');
    await save(NO_GRADES, await withPeriods(await itemsOf(NO_GRADES), 'TOAN', 6));
    expect(await rowOf(NO_GRADES, 'TOAN')).toEqual({ periods: 6, weight: '1.00' });
  });

  test('UTC007 TOAN 0 periods -> 400 MSG_TRACK_PERIODS_RANGE', async () => {
    await expect(save(NO_GRADES, await withPeriods(await itemsOf(NO_GRADES), 'TOAN', 0))).rejects.toMatchObject(RANGE);
  });

  test('UTC008 TOAN 7 periods -> 400 MSG_TRACK_PERIODS_RANGE (details.max = 6)', async () => {
    await expect(save(NO_GRADES, await withPeriods(await itemsOf(NO_GRADES), 'TOAN', 7))).rejects.toMatchObject({
      ...RANGE,
      details: { max: 6 },
    });
    expect((await rowOf(NO_GRADES, 'TOAN')).periods).toBe(4);
  });

  test('UTC009 TOAN 2.5 periods -> 400 MSG_TRACK_PERIODS_RANGE', async () => {
    await expect(save(NO_GRADES, await withPeriods(await itemsOf(NO_GRADES), 'TOAN', 2.5))).rejects.toMatchObject(RANGE);
  });

  test('UTC010 id = 999999 (no such class type) -> 404 NOT_FOUND "Class type not found."', async () => {
    await expect(save(NO_GRADES, [], 999999)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Class type not found.',
    });
  });

  test('UTC011 schoolYearId not sent -> 400 MSG_REQUIRED "Please choose a school year."', async () => {
    await expect(saveTrackSubjects(await khoiA10(), { items: await itemsOf(NO_GRADES) })).rejects.toMatchObject({
      status: 400,
      code: 'MSG_REQUIRED',
      message: 'Please choose a school year.',
    });
  });

  test('UTC012 school year 2026-2027 ended yesterday -> 409 MSG_SCHOOL_YEAR_ENDED', async () => {
    await pool.query(`UPDATE school_years SET end_date = CURRENT_DATE - 1 WHERE year_name = '2026-2027'`);
    await expect(save(WITH_GRADES, await itemsOf(WITH_GRADES))).rejects.toMatchObject({
      status: 409,
      code: 'MSG_SCHOOL_YEAR_ENDED',
      message: 'An ended school year cannot be changed.',
    });
  });

  test('UTC013 one subject listed twice -> 400 MSG_TRACK_SUBJECT_DUPLICATE', async () => {
    const items = await itemsOf(NO_GRADES);
    await expect(save(NO_GRADES, [...items, items[0]])).rejects.toMatchObject({
      status: 400,
      code: 'MSG_TRACK_SUBJECT_DUPLICATE',
      message: 'A subject is listed twice.',
    });
  });

  test('UTC014 subjectId = 999999 (no such subject) -> 404 NOT_FOUND "Subject not found."', async () => {
    await expect(save(NO_GRADES, [{ subjectId: 999999, periodsPerWeek: 2 }])).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Subject not found.',
    });
    expect(await rowCount(NO_GRADES)).toBe(11);
  });

  test('UTC015 2026-2027 (has grades), KTPL added -> 409 MSG_TRACK_WEIGHTS_LOCKED', async () => {
    await expect(save(WITH_GRADES, await plusKtpl(await itemsOf(WITH_GRADES)))).rejects.toMatchObject(LOCKED);
    expect(await rowOf(WITH_GRADES, 'KTPL')).toBe(undefined);
  });

  test('UTC016 2026-2027 (has grades), DIA replaced by KTPL -> 409 MSG_TRACK_WEIGHTS_LOCKED', async () => {
    await expect(save(WITH_GRADES, await plusKtpl(await without(await itemsOf(WITH_GRADES), 'DIA')))).rejects.toMatchObject(
      LOCKED,
    );
    expect((await rowOf(WITH_GRADES, 'DIA')).periods).toBe(1);
  });

  test('UTC017 11 subjects adding up to 38 periods (teaching.class_max_week = 38) -> saved', async () => {
    expect(await setting('teaching.class_max_week')).toBe('38');
    await save(NO_GRADES, spreadTo38(await itemsOf(NO_GRADES)));
    const total = await value('SELECT SUM(periods_per_week) FROM track_subjects WHERE track_id = $1 AND school_year_id = $2', [
      await khoiA10(),
      await yearId(NO_GRADES),
    ]);
    expect(Number(total)).toBe(38);
  });

  test('UTC018 11 subjects adding up to 39 periods -> 400 MSG_TRACK_PERIODS_TOTAL, details { total: 39, max: 38 }', async () => {
    await expect(save(NO_GRADES, spreadTo38(await itemsOf(NO_GRADES), 1))).rejects.toMatchObject({
      status: 400,
      code: 'MSG_TRACK_PERIODS_TOTAL',
      message: 'A class type has at most 38 periods a week.',
      details: { total: 39, max: 38 },
    });
    expect((await rowOf(NO_GRADES, 'TOAN')).periods).toBe(4);
  });

  test('UTC019 school setting teaching.subject_max_week = 5, TOAN 6 periods -> 400 MSG_TRACK_PERIODS_RANGE (max 5)', async () => {
    await pool.query(`UPDATE school_settings SET setting_value = '5' WHERE setting_key = 'teaching.subject_max_week'`);
    await expect(save(NO_GRADES, await withPeriods(await itemsOf(NO_GRADES), 'TOAN', 6))).rejects.toMatchObject({
      status: 400,
      code: 'MSG_TRACK_PERIODS_RANGE',
      message: 'Periods per week is a whole number from 1 to 5.',
      details: { max: 5 },
    });
  });
});
