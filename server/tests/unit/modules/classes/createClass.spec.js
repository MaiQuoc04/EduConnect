// Report 5.1, sheet "classes" (FE-04, KhanhND): createClass() – classes.service.js, UTC001..UTC024.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled
// back. Seed-full data: sm.binhnv (School Manager); school years 2025-2026, 2026-2027 (current), 2027-2028, each with
// classes 10A1..12D1 (no 10A5); class types "Khối A".."Khối D" per grade; the only students never enrolled in a class
//   oanhlths000563 Lê Thanh Oanh, parent ph.lanph      trangtths000564 Trần Tường Trang, parents ph.nguyentm, ph.giangtt
// tientdhs000421 studies in 10A1 of 2026-2027. Class size settings at their defaults (45 recommended, 55 maximum: no
// class.* row in school_settings). Cases that need more students never enrolled create them inside the transaction
// (usernames uthk001.., student codes UTHK001..).
import { describe, expect, test } from 'vitest';
import { rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js';

await import('@src/routes.js');
const { createClass } = await import('@src/modules/classes/classes.service.js');
const { pool } = await import('@src/config/db.js');

const num = (sql, params) => value(sql, params).then(Number);
const yearId = (name) => num('SELECT school_year_id FROM school_years WHERE year_name = $1', [name]);
const gradeId = (name) => num('SELECT grade_level_id FROM grade_levels WHERE grade_level_name = $1', [name]);
const trackId = async (name, grade) =>
  num('SELECT track_id FROM class_tracks WHERE track_name = $1 AND grade_level_id = $2', [name, await gradeId(grade)]);
const studentId = (username) =>
  num('SELECT s.student_id FROM students s JOIN users u ON u.user_id = s.user_id WHERE u.username = $1', [username]);

// n students never enrolled in a class, created in the transaction: [{ studentId, userId }].
async function newStudents(n) {
  const { rows } = await pool.query(
    `WITH u AS (
       INSERT INTO users (username, password_hash, full_name, status, must_change_password)
       SELECT 'uthk' || lpad(i::text, 3, '0'), 'x', 'Học Sinh UT ' || i, 'ACTIVE', FALSE FROM generate_series(1, $1::int) i
       RETURNING user_id, username),
     r AS (INSERT INTO user_roles (user_id, role_id) SELECT u.user_id, r.role_id FROM u, roles r WHERE r.role_code = 'STUDENT')
     INSERT INTO students (user_id, student_code, dob, gender)
     SELECT user_id, upper(username), '2011-01-01', 'MALE' FROM u ORDER BY user_id
     RETURNING student_id AS "studentId", user_id AS "userId"`,
    [n],
  );
  return rows.map((r) => ({ studentId: Number(r.studentId), userId: Number(r.userId) }));
}
const setClassSize = (warn, max) =>
  pool.query(
    `INSERT INTO school_settings (setting_key, setting_value, updated_at)
     VALUES ('class.warn_students', $1, NOW()), ('class.max_students', $2, NOW())
     ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value`,
    [String(warn), String(max)],
  );

// The request of the School Manager: class 10A5, grade 10, Khối A, 2026-2027, no student, with these changes.
async function create(over = {}) {
  const body = {
    className: '10A5',
    gradeLevelId: await gradeId('10'),
    trackId: await trackId('Khối A', '10'),
    schoolYearId: await yearId('2026-2027'),
    studentIds: [],
    ...over,
  };
  return createClass(body, await userId('sm.binhnv'));
}
const ids = (students) => students.map((s) => s.studentId);
const studyingIn = (classId) =>
  num(`SELECT COUNT(*) FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`, [classId]);
const classCount = () => num(`SELECT COUNT(*) FROM classes WHERE class_name = '10A5'`);

const OVER_45 = { status: 409, code: 'MSG_CLASS_OVER_WARNING', message: 'A class would have more than 45 students; confirm first.' };

describe.skipIf(skipReason)('createClass() – classes.service.js', () => {
  rollbackEachTest();

  test('UTC001 sm.binhnv creates 10A5 (Khối A) with no student -> class with 3 empty groups', async () => {
    const r = await create();
    expect(r).toMatchObject({ className: '10A5', gradeLevel: '10', trackName: 'Khối A', homeroomName: null, studentCount: 0 });
    expect(r.groups.map((g) => [g.groupName, g.memberCount])).toEqual([
      ['10A5', 0],
      ['10A5 – Học sinh', 0],
      ['10A5 – Phụ huynh', 0],
    ]);
  });

  test('UTC002 studentIds = [oanhlths000563, trangtths000564] -> studentCount 2, groups 5 / 2 / 3 members', async () => {
    const r = await create({ studentIds: [await studentId('oanhlths000563'), await studentId('trangtths000564')] });
    expect(r.studentCount).toBe(2);
    // general: 2 students + ph.lanph, ph.nguyentm, ph.giangtt; student group: 2; parent group: 3
    expect(r.groups.map((g) => g.memberCount)).toEqual([5, 2, 3]);
    expect(await studyingIn(r.classId)).toBe(2);
  });

  test('UTC003 45 students never enrolled -> studentCount 45 (recommended size, no confirmation)', async () => {
    const r = await create({ studentIds: ids(await newStudents(45)) });
    expect(r.studentCount).toBe(45);
  });

  test('UTC004 46 students never enrolled -> 409 MSG_CLASS_OVER_WARNING, nothing saved', async () => {
    await expect(create({ studentIds: ids(await newStudents(46)) })).rejects.toMatchObject({
      ...OVER_45,
      details: { warn: 45, max: 55, classes: [{ className: '10A5', current: 0, after: 46 }] },
    });
    expect(await classCount()).toBe(0);
  });

  test('UTC005 className "10ABCDEFGH" (grade + 8 characters) -> class created with 3 groups', async () => {
    const r = await create({ className: '10ABCDEFGH' });
    expect(r.className).toBe('10ABCDEFGH');
    expect(r.groups).toHaveLength(3);
  });

  test('UTC006 className "10ABCDEFGHI" (grade + 9 characters) -> 400 MSG_CLASS_NAME_FORMAT', async () => {
    await expect(create({ className: '10ABCDEFGHI' })).rejects.toMatchObject({
      status: 400,
      code: 'MSG_CLASS_NAME_FORMAT',
      message: 'A class name is the grade followed by letters or digits, e.g. 10A1.',
    });
  });

  test('UTC007 className "" -> 400 MSG_REQUIRED', async () => {
    await expect(create({ className: '' })).rejects.toMatchObject({
      status: 400,
      code: 'MSG_REQUIRED',
      message: 'Please enter the class name, grade and class type.',
    });
  });

  test('UTC008 className "11A5" with grade 10 -> 400 MSG_CLASS_NAME_GRADE', async () => {
    await expect(create({ className: '11A5' })).rejects.toMatchObject({
      status: 400,
      code: 'MSG_CLASS_NAME_GRADE',
      message: 'The class name must start with its grade.',
    });
  });

  test('UTC009 gradeLevelId = 999999 -> 404 NOT_FOUND "Grade not found."', async () => {
    await expect(create({ gradeLevelId: 999999 })).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Grade not found.' });
  });

  test('UTC010 class type "Khối A" of grade 10 soft-deleted -> 404 NOT_FOUND "Class type not found."', async () => {
    await pool.query('UPDATE class_tracks SET deleted_at = NOW() WHERE track_id = $1', [await trackId('Khối A', '10')]);
    await expect(create()).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Class type not found.' });
  });

  test('UTC011 trackId = "Khối A" of grade 11 -> 400 MSG_TRACK_GRADE', async () => {
    await expect(create({ trackId: await trackId('Khối A', '11') })).rejects.toMatchObject({
      status: 400,
      code: 'MSG_TRACK_GRADE',
      message: 'This class type is for another grade.',
    });
  });

  test('UTC012 schoolYearId not sent -> 400 MSG_REQUIRED "Please choose a school year."', async () => {
    await expect(create({ schoolYearId: undefined })).rejects.toMatchObject({
      status: 400,
      code: 'MSG_REQUIRED',
      message: 'Please choose a school year.',
    });
  });

  test('UTC013 school year 2026-2027 ended yesterday -> 409 MSG_SCHOOL_YEAR_ENDED', async () => {
    await pool.query(`UPDATE school_years SET end_date = CURRENT_DATE - 1 WHERE year_name = '2026-2027'`);
    await expect(create()).rejects.toMatchObject({
      status: 409,
      code: 'MSG_SCHOOL_YEAR_ENDED',
      message: 'An ended school year cannot be changed.',
    });
  });

  test('UTC014 className "10a1" (10A1 exists in 2026-2027) -> 409 MSG_CLASS_NAME_TAKEN', async () => {
    await expect(create({ className: '10a1' })).rejects.toMatchObject({
      status: 409,
      code: 'MSG_CLASS_NAME_TAKEN',
      message: 'This class already exists in the school year.',
    });
  });

  test('UTC015 className "11D1", 11D1 of 2026-2027 soft-deleted -> 409 MSG_CLASS_NAME_TAKEN', async () => {
    await pool.query(
      `UPDATE classes SET deleted_at = NOW() WHERE class_name = '11D1' AND school_year_id = $1`,
      [await yearId('2026-2027')],
    );
    await expect(
      create({ className: '11D1', gradeLevelId: await gradeId('11'), trackId: await trackId('Khối D', '11') }),
    ).rejects.toMatchObject({ status: 409, code: 'MSG_CLASS_NAME_TAKEN', message: 'This class already exists in the school year.' });
  });

  test('UTC016 studentIds = [999999] -> 404 NOT_FOUND "Student not found."', async () => {
    await expect(create({ studentIds: [999999] })).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Student not found.' });
  });

  test('UTC017 studentIds = [oanhlths000563, oanhlths000563] -> 400 MSG_CLASS_STUDENT_DUPLICATE', async () => {
    const id = await studentId('oanhlths000563');
    await expect(create({ studentIds: [id, id] })).rejects.toMatchObject({
      status: 400,
      code: 'MSG_CLASS_STUDENT_DUPLICATE',
      message: 'A student is listed twice.',
    });
  });

  test('UTC018 studentIds = [tientdhs000421] (STUDYING in 10A1) -> 409 MSG_STUDENT_ALREADY_ENROLLED, details.classes ["10A1"]', async () => {
    await expect(create({ studentIds: [await studentId('tientdhs000421')] })).rejects.toMatchObject({
      status: 409,
      code: 'MSG_STUDENT_ALREADY_ENROLLED',
      message: 'Some students already study in another class this year.',
      details: { classes: ['10A1'] },
    });
  });

  test('UTC019 a student who studied in 10B1 of 2025-2026 -> 409 MSG_STUDENT_PREVIOUS_YEAR', async () => {
    const [s] = await newStudents(1);
    await pool.query(
      `INSERT INTO class_enrollments (student_id, class_id)
       SELECT $1, class_id FROM classes WHERE class_name = '10B1' AND school_year_id = $2`,
      [s.studentId, await yearId('2025-2026')],
    );
    await expect(create({ studentIds: [s.studentId] })).rejects.toMatchObject({
      status: 409,
      code: 'MSG_STUDENT_PREVIOUS_YEAR',
      message: 'Some students studied in a class the previous school year; use promotion.',
      details: { students: ['Học Sinh UT 1 (10B1)'] },
    });
  });

  test('UTC020 46 students, confirmOverWarning = true -> studentCount 46', async () => {
    const r = await create({ studentIds: ids(await newStudents(46)), confirmOverWarning: true });
    expect(r.studentCount).toBe(46);
  });

  test('UTC021 55 students, confirmOverWarning = true -> studentCount 55 (maximum)', async () => {
    const r = await create({ studentIds: ids(await newStudents(55)), confirmOverWarning: true });
    expect(r.studentCount).toBe(55);
    expect(await studyingIn(r.classId)).toBe(55);
  });

  test('UTC022 56 students, confirmOverWarning = true -> 409 MSG_CLASS_FULL (details.max 55)', async () => {
    await expect(create({ studentIds: ids(await newStudents(56)), confirmOverWarning: true })).rejects.toMatchObject({
      status: 409,
      code: 'MSG_CLASS_FULL',
      message: 'A class has at most 55 students.',
      details: { max: 55 },
    });
    expect(await classCount()).toBe(0);
  });

  test('UTC023 settings 40 / 42, 41 students -> 409 MSG_CLASS_OVER_WARNING (more than 40)', async () => {
    await setClassSize(40, 42);
    await expect(create({ studentIds: ids(await newStudents(41)) })).rejects.toMatchObject({
      status: 409,
      code: 'MSG_CLASS_OVER_WARNING',
      message: 'A class would have more than 40 students; confirm first.',
      details: { warn: 40 },
    });
  });

  test('UTC024 settings 40 / 42, 43 students, confirmOverWarning = true -> 409 MSG_CLASS_FULL (at most 42)', async () => {
    await setClassSize(40, 42);
    await expect(create({ studentIds: ids(await newStudents(43)), confirmOverWarning: true })).rejects.toMatchObject({
      status: 409,
      code: 'MSG_CLASS_FULL',
      message: 'A class has at most 42 students.',
    });
  });
});
