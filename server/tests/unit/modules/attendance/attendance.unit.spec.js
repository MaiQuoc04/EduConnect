// Report 5.1, sheet "attendance" (FE-12, QuocMDB): saveSheet() – attendance.service.js (UTC001..UTC016, local test
// database, every test rolled back) and resolveMode() – attendance.scope.js (UTC017..UTC028, pure).
//
// Data: the full sample data (node scripts/dev-local-db.js --full), class 10A1 of 2026-2027 with its real teachers:
//   tudkgv000010    Dương Kim Tú, teaches Tiếng Anh            dungpngv000005  Phan Ngọc Dung, teaches Ngữ văn
//   vuhtgv000015    Huỳnh Thành Vũ, homeroom, Giáo dục thể chất sm.binhnv      Nguyễn Văn Bình, School Manager
//   tientdhs000421  Trần Đăng Tiến; parents ph.trungtk1 (Trần Khánh Trung) and ph.hangtq (Tạ Quỳnh Hằng)
// Fixture (built in each test's transaction): 10A1's real periods of yesterday, today and tomorrow are replaced by
//   Period A  = today, period 1, Tiếng Anh (tudkgv000010): started, before the 23:59 deadline, not taken.
//   Period A2 = today, period 2, Ngữ văn (dungpngv000005), same morning session, not taken.
//   Period P6 = today, period 6, Giáo dục thể chất (vuhtgv000015), afternoon session, not taken.
//   Period B  = yesterday, period 1, Tiếng Anh, taken by tudkgv000010 (tientdhs000421 ABSENT_UNEXCUSED, others PRESENT).
//   Period C  = tomorrow, period 1, Tiếng Anh, not started.
// Period 1 starts at 00:00 inside the test transaction, so "today, started" holds whatever time the suite runs.
// ph.hangtq is LOCKED inside the transaction (a locked parent is never notified). For the UC-141 case the email
// addresses of tientdhs000421 and ph.trungtk1 are emptied, so no email is queued.
import { beforeEach, describe, expect, test } from 'vitest';
import { actorOf, lastLog, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js';

// Load the modules in the app's order (routes.js): the attendance module is part of an import cycle.
await import('@src/routes.js');
const { saveSheet } = await import('@src/modules/attendance/attendance.service.js');
const { resolveMode } = await import('@src/modules/attendance/attendance.scope.js');
const { pool } = await import('@src/config/db.js');

const DAY = `(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
const STUDENT = 'tientdhs000421';

const idOf = (sql, params) => value(sql, params).then(Number);
const teacherId = (username) =>
  idOf('SELECT t.teacher_id FROM teachers t JOIN users u ON u.user_id = t.user_id WHERE u.username = $1', [username]);
const subjectId = (name) => idOf('SELECT subject_id FROM subjects WHERE subject_name = $1', [name]);

async function addPeriod({ classId, subject, teacher, period, dayOffset }) {
  return idOf(
    `INSERT INTO timetable_slots (class_id, subject_id, teacher_id, slot_id, date)
     VALUES ($1, $2, $3, (SELECT slot_id FROM time_slots WHERE period_number = $4), ${DAY} + $5::int)
     RETURNING timetable_slot_id`,
    [classId, await subjectId(subject), await teacherId(teacher), period, dayOffset],
  );
}

// Students on the roll of 10A1 on a day: [{ enrollmentId, username }] (same rule as the sheet).
async function rollOf(classId, dayOffset) {
  const { rows } = await pool.query(
    `SELECT e.enrollment_id AS "enrollmentId", u.username
     FROM class_enrollments e JOIN students s ON s.student_id = e.student_id JOIN users u ON u.user_id = s.user_id
     WHERE e.class_id = $1
       AND (e.enrolled_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date <= ${DAY} + $2::int
       AND (e.left_at IS NULL OR (e.left_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date > ${DAY} + $2::int)
     ORDER BY e.enrollment_id`,
    [classId, dayOffset],
  );
  return rows.map((r) => ({ enrollmentId: Number(r.enrollmentId), username: r.username }));
}

const attendanceRow = async (lessonId, enrollmentId) =>
  (
    await pool.query(
      `SELECT attendance_id AS "id", status, auto_from_slot_id AS "autoFrom" FROM attendances
       WHERE timetable_slot_id = $1 AND enrollment_id = $2`,
      [lessonId, enrollmentId],
    )
  ).rows[0];

// Usernames notified about one attendance row (one notification per period and student).
async function notifiedAbout(attendanceId) {
  const { rows } = await pool.query(
    `SELECT n.notification_id, array_agg(u.username ORDER BY u.username) AS users
     FROM notifications n JOIN notification_recipients r ON r.notification_id = n.notification_id
     JOIN users u ON u.user_id = r.user_id
     WHERE n.target_type = 'ATTENDANCE' AND n.target_id = $1
     GROUP BY n.notification_id`,
    [attendanceId],
  );
  return rows.map((r) => r.users);
}

describe.skipIf(skipReason)('saveSheet() – attendance.service.js (local test database)', () => {
  rollbackEachTest();
  let classId;
  let A;
  let A2;
  let P6;
  let B;
  let C;
  let roll; // today's roll
  let tien; // tientdhs000421's enrollment id
  let tudk; // Tiếng Anh teacher
  let vuht; // homeroom teacher
  let binhnv;
  let dungpn; // Ngữ văn teacher

  beforeEach(async () => {
    classId = await idOf(
      `SELECT c.class_id FROM classes c JOIN school_years sy ON sy.school_year_id = c.school_year_id
       WHERE c.class_name = '10A1' AND sy.year_name = '2026-2027' AND c.deleted_at IS NULL`,
    );
    // Remove the real periods of yesterday .. tomorrow of 10A1 and of the three fixture teachers (they teach other
    // classes too), with their attendance, inside the transaction.
    const near = `SELECT ts.timetable_slot_id FROM timetable_slots ts JOIN teachers t ON t.teacher_id = ts.teacher_id
      JOIN users u ON u.user_id = t.user_id
      WHERE (ts.class_id = $1 OR u.username IN ('tudkgv000010', 'dungpngv000005', 'vuhtgv000015'))
        AND ts.date BETWEEN ${DAY} - 1 AND ${DAY} + 1`;
    const taken = `SELECT attendance_id FROM attendances WHERE timetable_slot_id IN (${near}) OR auto_from_slot_id IN (${near})`;
    await pool.query(`DELETE FROM attendance_emails WHERE attendance_id IN (${taken})`, [classId]);
    await pool.query(`DELETE FROM attendance_histories WHERE attendance_id IN (${taken})`, [classId]);
    await pool.query(`DELETE FROM attendances WHERE attendance_id IN (${taken})`, [classId]);
    await pool.query(`DELETE FROM timetable_slots WHERE timetable_slot_id IN (${near})`, [classId]);
    await pool.query(`UPDATE time_slots SET start_time = '00:00' WHERE period_number = 1`);
    await pool.query(`UPDATE users SET status = 'LOCKED' WHERE username = 'ph.hangtq'`);
    A = await addPeriod({ classId, subject: 'Tiếng Anh', teacher: 'tudkgv000010', period: 1, dayOffset: 0 });
    A2 = await addPeriod({ classId, subject: 'Ngữ văn', teacher: 'dungpngv000005', period: 2, dayOffset: 0 });
    P6 = await addPeriod({ classId, subject: 'Giáo dục thể chất', teacher: 'vuhtgv000015', period: 6, dayOffset: 0 });
    B = await addPeriod({ classId, subject: 'Tiếng Anh', teacher: 'tudkgv000010', period: 1, dayOffset: -1 });
    C = await addPeriod({ classId, subject: 'Tiếng Anh', teacher: 'tudkgv000010', period: 1, dayOffset: 1 });
    roll = await rollOf(classId, 0);
    tien = roll.find((s) => s.username === STUDENT).enrollmentId;
    for (const s of await rollOf(classId, -1)) {
      await pool.query(
        `INSERT INTO attendances (enrollment_id, timetable_slot_id, status, taken_by) VALUES ($1, $2, $3, $4)`,
        [s.enrollmentId, B, s.username === STUDENT ? 'ABSENT_UNEXCUSED' : 'PRESENT', await userId('tudkgv000010')],
      );
    }
    tudk = await actorOf('tudkgv000010', 'TEACHER');
    vuht = await actorOf('vuhtgv000015', 'TEACHER');
    binhnv = await actorOf('sm.binhnv', 'SCHOOL_MANAGER');
    dungpn = await actorOf('dungpngv000005', 'TEACHER');
  });

  const fullClass = (absent = 'ABSENT_UNEXCUSED') =>
    roll.map((s) => ({ enrollmentId: s.enrollmentId, status: s.enrollmentId === tien ? absent : 'PRESENT' }));
  const onlyTien = (status) => [{ enrollmentId: tien, status }];
  const familyNotified = async (lessonId) => {
    const row = await attendanceRow(lessonId, tien);
    expect(await notifiedAbout(row.id)).toEqual([['ph.trungtk1', STUDENT]]);
  };
  const historyRows = (lessonId) =>
    value(
      `SELECT COUNT(*) FROM attendance_histories h JOIN attendances a ON a.attendance_id = h.attendance_id
       WHERE a.timetable_slot_id = $1`,
      [lessonId],
    );

  test('UTC001 tudkgv000010 takes Period A (tientdhs000421 unexcused) -> firstTake, changed = class size, family notified', async () => {
    const { saved } = await saveSheet(A, { records: fullClass() }, tudk);
    expect(saved.firstTake).toBe(true);
    expect(saved.changed).toBe(roll.length);
    expect(saved.notified).toBe(2);
    expect(await historyRows(A)).toBe(roll.length);
    await familyNotified(A);
  });
  test('UTC002 only tientdhs000421 sent -> 400 MSG_ATTENDANCE_INCOMPLETE', async () => {
    await expect(saveSheet(A, { records: onlyTien('ABSENT_UNEXCUSED') }, tudk)).rejects.toMatchObject({ status: 400, code: 'MSG_ATTENDANCE_INCOMPLETE' });
  });
  test('UTC003 records = [] -> 400 MSG_ATTENDANCE_RECORDS', async () => {
    await expect(saveSheet(A, { records: [] }, tudk)).rejects.toMatchObject({ status: 400, code: 'MSG_ATTENDANCE_RECORDS' });
  });
  test('UTC004 tientdhs000421 twice -> 400 MSG_ATTENDANCE_RECORDS', async () => {
    const records = [...onlyTien('PRESENT'), ...onlyTien('LATE')];
    await expect(saveSheet(A, { records }, tudk)).rejects.toMatchObject({ status: 400, code: 'MSG_ATTENDANCE_RECORDS' });
  });
  test('UTC005 status "SLEEPING" -> 400 MSG_ATTENDANCE_STATUS', async () => {
    await expect(saveSheet(A, { records: onlyTien('SLEEPING') }, tudk)).rejects.toMatchObject({ status: 400, code: 'MSG_ATTENDANCE_STATUS' });
  });
  test('UTC006 Period C (tomorrow, not started) -> 403 MSG_ATTENDANCE_NOT_STARTED', async () => {
    await expect(saveSheet(C, { records: fullClass() }, tudk)).rejects.toMatchObject({ status: 403, code: 'MSG_ATTENDANCE_NOT_STARTED' });
  });
  test('UTC007 tudkgv000010 edits Period B (yesterday) -> 403 MSG_ATTENDANCE_DEADLINE_PASSED', async () => {
    await expect(saveSheet(B, { records: fullClass() }, tudk)).rejects.toMatchObject({ status: 403, code: 'MSG_ATTENDANCE_DEADLINE_PASSED' });
  });
  test('UTC008 vuhtgv000015 (homeroom) unexcused -> excused with a reason -> changed = 1, family notified', async () => {
    const { saved } = await saveSheet(B, { records: onlyTien('ABSENT_EXCUSED'), reason: 'Gia đình xin phép' }, vuht);
    expect([saved.changed, saved.notified, saved.firstTake]).toEqual([1, 2, false]);
    expect((await attendanceRow(B, tien)).status).toBe('ABSENT_EXCUSED');
    expect(await historyRows(B)).toBe(1);
    await familyNotified(B);
  });
  test('UTC009 vuhtgv000015 (homeroom) without a reason -> 400 MSG_ATTENDANCE_REASON_REQUIRED', async () => {
    await expect(saveSheet(B, { records: onlyTien('ABSENT_EXCUSED') }, vuht)).rejects.toMatchObject({ status: 400, code: 'MSG_ATTENDANCE_REASON_REQUIRED' });
  });
  test('UTC010 vuhtgv000015 (homeroom) unexcused -> present -> 403 MSG_ATTENDANCE_HOMEROOM_ONLY', async () => {
    await expect(saveSheet(B, { records: onlyTien('PRESENT'), reason: 'Gia đình xin phép' }, vuht)).rejects.toMatchObject({ status: 403, code: 'MSG_ATTENDANCE_HOMEROOM_ONLY' });
  });
  test('UTC011 sm.binhnv (School Manager) unexcused -> present with a reason -> changed = 1, family notified', async () => {
    const { saved } = await saveSheet(B, { records: onlyTien('PRESENT'), reason: 'Gia đình xin phép' }, binhnv);
    expect([saved.changed, saved.notified]).toEqual([1, 2]);
    expect((await attendanceRow(B, tien)).status).toBe('PRESENT');
    await familyNotified(B);
  });
  test('UTC012 dungpngv000005 (teaches 10A1 but not Tiếng Anh, not homeroom) -> 404 MSG_LESSON_NOT_FOUND', async () => {
    await expect(saveSheet(A, { records: fullClass() }, dungpn)).rejects.toMatchObject({ status: 404, code: 'MSG_LESSON_NOT_FOUND' });
  });
  test('UTC013 Period A saved -> period 2 of the morning filled automatically, afternoon untouched, no notification', async () => {
    const { saved } = await saveSheet(A, { records: fullClass() }, tudk);
    expect(saved.autoFilled).toBe(roll.length);
    const auto = await attendanceRow(A2, tien);
    expect(auto.status).toBe('ABSENT_UNEXCUSED');
    expect(Number(auto.autoFrom)).toBe(A);
    expect(await value('SELECT reason FROM attendance_histories WHERE attendance_id = $1', [auto.id])).toBe('Tự điền theo tiết 1');
    expect(await notifiedAbout(auto.id)).toEqual([]);
    expect(await value('SELECT COUNT(*) FROM attendances WHERE timetable_slot_id = $1', [P6])).toBe(0);
  });
  test('UTC014 tientdhs000421 already recorded by dungpngv000005 in period 2 -> kept; only the others are filled', async () => {
    await pool.query(`INSERT INTO attendances (enrollment_id, timetable_slot_id, status, taken_by) VALUES ($1, $2, 'PRESENT', $3)`, [
      tien,
      A2,
      dungpn.userId,
    ]);
    const { saved } = await saveSheet(A, { records: fullClass() }, tudk);
    expect(saved.autoFilled).toBe(roll.length - 1);
    const kept = await attendanceRow(A2, tien);
    expect([kept.status, kept.autoFrom]).toEqual(['PRESENT', null]);
  });
  test('UTC015 emailEnrollmentIds = [tientdhs000421] (no email addresses) -> 2 recipients recorded NO_EMAIL, logged', async () => {
    await pool.query(`UPDATE users SET email = NULL WHERE username IN ($1, 'ph.trungtk1')`, [STUDENT]);
    const { saved } = await saveSheet(A, { records: fullClass(), emailEnrollmentIds: [tien] }, tudk);
    expect(saved.emails).toEqual({ students: 1, recipients: 2, queued: 0, noEmail: 2 });
    const row = await attendanceRow(A, tien);
    expect(await value(`SELECT COUNT(*) FROM attendance_emails WHERE attendance_id = $1 AND status = 'NO_EMAIL'`, [row.id])).toBe(2);
    const log = await lastLog('ATTENDANCE_EMAIL_SEND');
    expect(Number(log.user_id)).toBe(tudk.userId);
    expect(log.detail).toEqual({ students: 1, recipients: 2, noEmail: 2 });
  });
  test('UTC016 emailEnrollmentIds = [tientdhs000421, tientdhs000421] -> 400 MSG_ATTENDANCE_EMAIL_LIST', async () => {
    await expect(saveSheet(A, { records: fullClass(), emailEnrollmentIds: [tien, tien] }, tudk)).rejects.toMatchObject({ status: 400, code: 'MSG_ATTENDANCE_EMAIL_LIST' });
  });
});

describe('resolveMode() – attendance.scope.js', () => {
  // Teacher 7 teaches the period, teacher 9 is the homeroom teacher of the class.
  const lesson = (over) => ({
    teacherId: 7, homeroomTeacherId: 9, started: true, beforeDeadline: true, recordCount: 0,
    semesterStatus: 'OPEN', yearEnded: false, ...over,
  });
  const manager = { role: 'SCHOOL_MANAGER', teacherId: null };
  const own = { role: 'TEACHER', teacherId: 7 };
  const homeroom = { role: 'TEACHER', teacherId: 9 };
  const neither = { role: 'TEACHER', teacherId: 5 };
  const both = { role: 'TEACHER', teacherId: 7 };
  const bothLesson = (over) => lesson({ homeroomTeacherId: 7, ...over });

  const cases = [
    ['UTC017 School Manager, started -> MANAGER', manager, lesson(), { mode: 'MANAGER' }],
    ['UTC018 School Manager, not started -> VIEW / NOT_STARTED', manager, lesson({ started: false }),
      { mode: 'VIEW', blocked: 'MSG_ATTENDANCE_NOT_STARTED' }],
    ['UTC019 period teacher, started, before deadline -> TEACHER', own, lesson(), { mode: 'TEACHER' }],
    ['UTC020 period teacher, not started -> VIEW / NOT_STARTED', own, lesson({ started: false }),
      { mode: 'VIEW', blocked: 'MSG_ATTENDANCE_NOT_STARTED' }],
    ['UTC021 period teacher, deadline passed -> VIEW / DEADLINE_PASSED', own, lesson({ beforeDeadline: false }),
      { mode: 'VIEW', blocked: 'MSG_ATTENDANCE_DEADLINE_PASSED' }],
    ['UTC022 homeroom, taken, semester open -> HOMEROOM', homeroom, lesson({ recordCount: 12 }), { mode: 'HOMEROOM' }],
    ['UTC023 homeroom, deadline passed, not taken -> VIEW / DEADLINE_PASSED', homeroom, lesson({ beforeDeadline: false }),
      { mode: 'VIEW', blocked: 'MSG_ATTENDANCE_DEADLINE_PASSED' }],
    ['UTC024 homeroom, taken, semester closed -> VIEW / SEMESTER_CLOSED', homeroom,
      lesson({ recordCount: 12, semesterStatus: 'CLOSED' }), { mode: 'VIEW', blocked: 'MSG_SEMESTER_CLOSED' }],
    ['UTC025 homeroom, taken, school year ended -> VIEW / SCHOOL_YEAR_ENDED', homeroom,
      lesson({ recordCount: 12, yearEnded: true }), { mode: 'VIEW', blocked: 'MSG_SCHOOL_YEAR_ENDED' }],
    ['UTC026 neither, started -> VIEW / VIEW_ONLY', neither, lesson(), { mode: 'VIEW', blocked: 'MSG_ATTENDANCE_VIEW_ONLY' }],
    ['UTC027 both, before deadline, taken -> TEACHER', both, bothLesson({ recordCount: 12 }), { mode: 'TEACHER' }],
    ['UTC028 both, deadline passed, taken, semester open -> HOMEROOM', both,
      bothLesson({ beforeDeadline: false, recordCount: 12 }), { mode: 'HOMEROOM' }],
  ];
  for (const [name, ctx, input, expected] of cases) {
    test(name, () => expect(resolveMode(ctx, input)).toEqual(expected));
  }
});
