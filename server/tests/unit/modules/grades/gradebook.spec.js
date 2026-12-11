// Report 5.1, sheet "grades" (FE-11, LinhNM): applyChanges() (UC-83 / UC-84), finalizeBook() (UC-85) –
// gradebook.service.js, unlockBook() (UC-86) – control.service.js, UTC033..UTC070.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled back.
// Book used: Toán, 10A1, semester 2 of 2026-2027, emptied in each test (grades, histories, lock); its structure: Thường xuyên (TX) ×1
// (4 scores), Giữa kỳ (GK) ×2 (1), Cuối kỳ (CK) ×3 (1); huonglmgv000001 teaches it.
// Seed data: seed-full (same as the shared DB since 30/11/2026): tientdhs000421 (Trần Đăng Tiến, HS000421) and
// trungnhhs000432 in 10A1, anhlahs000469 in 10B1, tudkgv000010 (teaches Tiếng Anh, not Toán), sm.binhnv (School Manager).
// Moved from src/modules/grades/gradebook.test.js (node:test): same cases, Vitest syntax.
import { beforeEach, describe, expect, test } from 'vitest';
import { actorOf, lastLog, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { applyChanges, finalizeBook } = await import('@src/modules/grades/gradebook.service.js');
const { unlockBook } = await import('@src/modules/grades/control.service.js');
const { pool } = await import('@src/config/db.js');

// Short name used in the tests -> component name of the seed-full structure.
const COMPONENT_NAMES = { TX: 'Thường xuyên', GK: 'Giữa kỳ', CK: 'Cuối kỳ' };
const SLOTS = [['TX', 1], ['TX', 2], ['TX', 3], ['TX', 4], ['GK', 1], ['CK', 1]];

describe.skipIf(skipReason)('grade book', () => {
  rollbackEachTest();

  let key; // { classId, subjectId, semesterId } of the book
  let component; // name -> component_id
  let teacher; // huonglmgv000001

  const subjectId = (code) => value('SELECT subject_id FROM subjects WHERE subject_code = $1', [code]);
  const enrollmentId = (username) =>
    value(
      `SELECT e.enrollment_id FROM class_enrollments e JOIN students s ON s.student_id = e.student_id
       JOIN users u ON u.user_id = s.user_id JOIN classes c ON c.class_id = e.class_id
       JOIN school_years y ON y.school_year_id = c.school_year_id
       WHERE u.username = $1 AND y.year_name = '2026-2027' AND e.status <> 'TRANSFERRED'`,
      [username],
    );

  beforeEach(async () => {
    const year = await value("SELECT school_year_id FROM school_years WHERE year_name = '2026-2027'");
    const { rows } = await pool.query(
      "SELECT class_id, grade_level_id FROM classes WHERE class_name = '10A1' AND school_year_id = $1",
      [year],
    );
    key = {
      classId: rows[0].class_id,
      subjectId: await subjectId('TOAN'),
      semesterId: await value('SELECT semester_id FROM semesters WHERE school_year_id = $1 AND semester_no = 2', [year]),
    };
    const existing = await pool.query(
      'SELECT component_id, component_name FROM grade_components WHERE subject_id = $1 AND grade_level_id = $2 AND semester_id = $3',
      [key.subjectId, rows[0].grade_level_id, key.semesterId],
    );
    const byName = Object.fromEntries(existing.rows.map((r) => [r.component_name, r.component_id]));
    component = Object.fromEntries(Object.entries(COMPONENT_NAMES).map(([short, name]) => [short, byName[name]]));
    // Start from an empty book: the shared DB gets real grades and locks, a fresh seed-full copy has none.
    await pool.query(
      'DELETE FROM grade_histories WHERE grade_id IN (SELECT grade_id FROM grades WHERE component_id = ANY($1::bigint[]))',
      [Object.values(component)],
    );
    await pool.query('DELETE FROM grades WHERE component_id = ANY($1::bigint[])', [Object.values(component)]);
    await pool.query('DELETE FROM grade_locks WHERE class_id = $1 AND subject_id = $2 AND semester_id = $3', [
      key.classId,
      key.subjectId,
      key.semesterId,
    ]);
    teacher = await actorOf('huonglmgv000001', 'TEACHER');
    // The seed assignments end in May 2027; keep the teacher's current whenever the tests run.
    await pool.query(
      `UPDATE teaching_assignments SET end_date = GREATEST(end_date, CURRENT_DATE + 30)
       WHERE teacher_id = (SELECT teacher_id FROM teachers WHERE user_id = $1)`,
      [teacher.userId],
    );
  });

  // One changed cell as the grid sends it.
  const cell = async (username, name, attemptNo, score) => ({
    enrollmentId: await enrollmentId(username),
    componentId: component[name],
    attemptNo,
    score,
  });
  const save = (changes, user = teacher, book = key) => applyChanges(book, user, () => changes);

  const setScore = async (username, name, attemptNo, score) =>
    pool.query(
      `INSERT INTO grades (enrollment_id, component_id, attempt_no, score, entered_by)
       VALUES ($1, $2, $3, $4, (SELECT teacher_id FROM teachers WHERE user_id = $5))`,
      [await enrollmentId(username), component[name], attemptNo, score, teacher.userId],
    );
  const grade = async (username, name, attemptNo = 1) =>
    (
      await pool.query(
        `SELECT g.score, u.username AS "enteredBy" FROM grades g JOIN teachers t ON t.teacher_id = g.entered_by
         JOIN users u ON u.user_id = t.user_id
         WHERE g.enrollment_id = $1 AND g.component_id = $2 AND g.attempt_no = $3`,
        [await enrollmentId(username), component[name], attemptNo],
      )
    ).rows[0];
  // Only the rows of this book: seed-full already has grades and histories of other books.
  const history = async () =>
    (
      await pool.query(
        `SELECT h.old_score, h.new_score, h.changed_by FROM grade_histories h JOIN grades g ON g.grade_id = h.grade_id
         WHERE g.component_id = ANY($1::bigint[]) ORDER BY h.history_id`,
        [Object.values(component)],
      )
    ).rows;
  const gradeCount = () => value('SELECT COUNT(*) FROM grades WHERE component_id = ANY($1::bigint[])', [Object.values(component)]);
  // The book's structure removed (it has no grade): "subject without a structure".
  const dropStructure = () => pool.query('DELETE FROM grade_components WHERE component_id = ANY($1::bigint[])', [Object.values(component)]);
  const studying = () => value("SELECT COUNT(*) FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'", [key.classId]);
  const lock = async () =>
    (
      await pool.query(
        `SELECT lock_id, status, locked_by, unlocked_by, locked_at = NOW() AS "lockedNow", unlocked_at = NOW() AS "unlockedNow"
         FROM grade_locks WHERE class_id = $1 AND subject_id = $2 AND semester_id = $3`,
        [key.classId, key.subjectId, key.semesterId],
      )
    ).rows[0];

  // Every studying student of 10A1 gets all 6 scores, except the slots listed as "username:component".
  async function fillBook({ except = [] } = {}) {
    await pool.query(
      `INSERT INTO grades (enrollment_id, component_id, attempt_no, score, entered_by)
       SELECT e.enrollment_id, c.component_id, a.attempt_no, 8, (SELECT teacher_id FROM teachers WHERE user_id = $2)
       FROM class_enrollments e
       JOIN students s ON s.student_id = e.student_id
       JOIN users u ON u.user_id = s.user_id
       CROSS JOIN grade_components c
       CROSS JOIN LATERAL generate_series(1, c.score_count) AS a(attempt_no)
       WHERE e.class_id = $1 AND e.status = 'STUDYING' AND c.component_id = ANY($3::bigint[])
         AND NOT (u.username || ':' || c.component_name = ANY($4::text[]))`,
      [
        key.classId,
        teacher.userId,
        Object.values(component),
        except.map((slot) => slot.replace(/:(TX|GK|CK)$/, (_m, short) => `:${COMPONENT_NAMES[short]}`)),
      ],
    );
  }
  const markLeft = async (username) =>
    pool.query("UPDATE class_enrollments SET status = 'TRANSFERRED', left_at = NOW() WHERE enrollment_id = $1", [
      await enrollmentId(username),
    ]);
  const setLock = (status) =>
    pool.query(
      `INSERT INTO grade_locks (class_id, subject_id, semester_id, status, locked_by, locked_at)
       VALUES ($1, $2, $3, $4, $5, NOW() - INTERVAL '1 day')`,
      [key.classId, key.subjectId, key.semesterId, status, teacher.userId],
    );

  describe('applyChanges', () => {
    const notAssigned = { status: 403, code: 'MSG_GRADES_NOT_ASSIGNED' };

    test('UTC033 first entry: one new row, no history', async () => {
      expect(await save([await cell('tientdhs000421', 'TX', 1, '8')])).toEqual({ changed: 1 });
      expect(await grade('tientdhs000421', 'TX')).toEqual({ score: '8.00', enteredBy: 'huonglmgv000001' });
      expect(await history()).toEqual([]);
    });

    test('UTC034 edit (comma decimal) is logged', async () => {
      await setScore('tientdhs000421', 'TX', 1, 8);
      expect(await save([await cell('tientdhs000421', 'TX', 1, '8,5')])).toEqual({ changed: 1 });
      expect((await grade('tientdhs000421', 'TX')).score).toBe('8.50');
      expect(await history()).toEqual([{ old_score: '8.00', new_score: '8.50', changed_by: teacher.userId }]);
    });

    test('UTC035 clear keeps the row and is logged', async () => {
      await setScore('tientdhs000421', 'TX', 1, 8.5);
      expect(await save([await cell('tientdhs000421', 'TX', 1, '')])).toEqual({ changed: 1 });
      expect((await grade('tientdhs000421', 'TX')).score).toBe(null);
      expect(await history()).toEqual([{ old_score: '8.50', new_score: null, changed_by: teacher.userId }]);
    });

    test('UTC036 same cell twice: the last value wins', async () => {
      const changes = [await cell('tientdhs000421', 'GK', 1, '7'), await cell('tientdhs000421', 'GK', 1, '9')];
      expect(await save(changes)).toEqual({ changed: 1 });
      expect((await grade('tientdhs000421', 'GK')).score).toBe('9.00');
    });

    test('UTC037 scores 0 and 10', async () => {
      const changes = [await cell('tientdhs000421', 'TX', 2, '0'), await cell('trungnhhs000432', 'TX', 2, '10')];
      expect(await save(changes)).toEqual({ changed: 2 });
      expect((await grade('tientdhs000421', 'TX', 2)).score).toBe('0.00');
      expect((await grade('trungnhhs000432', 'TX', 2)).score).toBe('10.00');
    });

    test('UTC038 same value: nothing changes', async () => {
      await setScore('tientdhs000421', 'TX', 1, 8);
      expect(await save([await cell('tientdhs000421', 'TX', 1, '8')])).toEqual({ changed: 0 });
      expect(await history()).toEqual([]);
    });

    test('UTC039 clearing an empty cell inserts nothing', async () => {
      expect(await save([await cell('tientdhs000421', 'TX', 3, '')])).toEqual({ changed: 0 });
      expect(await gradeCount()).toBe(0);
    });

    test('UTC040 more than 5000 cells', async () => {
      const one = await cell('tientdhs000421', 'TX', 1, '8');
      await expect(save(Array(5001).fill(one))).rejects.toMatchObject({ status: 400, code: 'MSG_GRADES_TOO_MANY' });
    });

    test('UTC041 nothing to save', async () => {
      await expect(save([])).rejects.toMatchObject({ status: 400, code: 'MSG_GRADES_NO_CHANGE' });
    });

    const invalidScore = (id, score) =>
      test(`${id} score "${score}" is refused`, async () => {
        const change = await cell('tientdhs000421', 'TX', 1, score);
        const details = { enrollmentId: change.enrollmentId, componentId: change.componentId, attemptNo: 1 };
        await expect(save([change])).rejects.toMatchObject({ status: 400, code: 'MSG_SCORE_INVALID', details: details });
        expect(await gradeCount()).toBe(0);
      });
    invalidScore('UTC042', '10.5');
    invalidScore('UTC043', '8.123');

    test('UTC044 attempt beyond the score count', async () => {
      await expect(save([await cell('tientdhs000421', 'TX', 5, '8')])).rejects.toMatchObject({ status: 400, code: 'MSG_GRADES_CELL_INVALID' });
    });

    test('UTC045 student of another class', async () => {
      await expect(save([await cell('anhlahs000469', 'TX', 1, '8')])).rejects.toMatchObject({ status: 400, code: 'MSG_GRADES_CELL_INVALID' });
    });

    test('UTC046 student who left the class', async () => {
      const change = await cell('trungnhhs000432', 'TX', 1, '8');
      await markLeft('trungnhhs000432');
      await expect(save([change])).rejects.toMatchObject({ status: 409, code: 'MSG_GRADES_STUDENT_LEFT' });
    });

    test('UTC047 teacher who does not teach the subject', async () => {
      const maitt = await actorOf('tudkgv000010', 'TEACHER');
      await expect(save([await cell('tientdhs000421', 'TX', 1, '8')], maitt)).rejects.toMatchObject(notAssigned);
    });

    test('UTC048 School Manager cannot enter grades', async () => {
      const binhnv = await actorOf('sm.binhnv', 'SCHOOL_MANAGER');
      await expect(save([await cell('tientdhs000421', 'TX', 1, '8')], binhnv)).rejects.toMatchObject(notAssigned);
    });

    test('UTC049 finalized book', async () => {
      await setScore('tientdhs000421', 'TX', 1, 8);
      await setLock('LOCKED');
      await expect(save([await cell('tientdhs000421', 'TX', 1, '9')])).rejects.toMatchObject({ status: 409, code: 'MSG_GRADES_FINALIZED' });
      expect((await grade('tientdhs000421', 'TX')).score).toBe('8.00');
    });

    test('UTC050 subject without a structure', async () => {
      const change = await cell('tientdhs000421', 'TX', 1, '8');
      await dropStructure(); // seed-full gives every subject a structure, so this book loses its own
      await expect(save([change])).rejects.toMatchObject({ status: 409, code: 'MSG_STRUCTURE_EMPTY' });
    });

    test('UTC051 class that does not exist', async () => {
      await expect(save([], teacher, { ...key, classId: 999999 })).rejects.toMatchObject({ status: 404, code: 'MSG_CLASS_NOT_FOUND' });
    });
  });

  describe('finalizeBook', () => {
    const finalize = (user = teacher, book = key) => finalizeBook(book, user);

    test('UTC052 locks a complete book', async () => {
      await fillBook();
      const book = await finalize();
      expect(book.lock.status).toBe('LOCKED');
      expect(book.canEdit).toBe(false);
      expect(book.canFinalize).toBe(false);
      const row = await lock();
      expect(row.status).toBe('LOCKED');
      expect(row.locked_by).toBe(teacher.userId);
      expect(row.lockedNow).toBe(true);
    });

    test('UTC053 locks again after an unlock, same row', async () => {
      await fillBook();
      await setLock('UNLOCKED');
      const before = await lock();
      await finalize();
      const row = await lock();
      expect(row.lock_id).toBe(before.lock_id);
      expect(row.status).toBe('LOCKED');
      expect(row.locked_by).toBe(teacher.userId);
      expect(row.lockedNow).toBe(true);
    });

    test('UTC054 a student who left is not checked', async () => {
      await markLeft('trungnhhs000432');
      await fillBook();
      expect((await finalize()).lock.status).toBe('LOCKED');
    });

    test('UTC055 one missing score blocks', async () => {
      await fillBook({ except: ['tientdhs000421:CK'] });
      const err = await finalize().then(
        () => expect.fail('finalizeBook should refuse'),
        (e) => e,
      );
      expect(err.status).toBe(409);
      expect(err.code).toBe('MSG_GRADES_INCOMPLETE');
      expect(err.details.count).toBe(1);
      expect(err.details.students).toEqual([{ fullName: 'Trần Đăng Tiến', studentCode: 'HS000421', missing: 1 }]);
      expect(await lock()).toBe(undefined);
    });

    test('UTC056 empty book: every studying student misses 6', async () => {
      const count = await studying();
      const err = await finalize().then(
        () => expect.fail('finalizeBook should refuse'),
        (e) => e,
      );
      expect(err.code).toBe('MSG_GRADES_INCOMPLETE');
      expect(err.details.count).toBe(count);
      expect(err.details.students.every((s) => s.missing === SLOTS.length)).toBe(true);
    });

    test('UTC057 already finalized', async () => {
      await setLock('LOCKED');
      await expect(finalize()).rejects.toMatchObject({ status: 409, code: 'MSG_GRADES_FINALIZED' });
    });

    test('UTC058 subject without a structure', async () => {
      await dropStructure(); // seed-full gives every subject a structure, so this book loses its own
      await expect(finalize()).rejects.toMatchObject({ status: 409, code: 'MSG_STRUCTURE_EMPTY' });
    });

    test('UTC059 teacher who does not teach the subject', async () => {
      await expect(finalize(await actorOf('tudkgv000010', 'TEACHER'))).rejects.toMatchObject({ status: 403, code: 'MSG_GRADES_NOT_ASSIGNED' });
    });

    test('UTC060 School Manager cannot finalize', async () => {
      await expect(finalize(await actorOf('sm.binhnv', 'SCHOOL_MANAGER'))).rejects.toMatchObject({ status: 403, code: 'MSG_GRADES_NOT_ASSIGNED' });
    });

    test('UTC061 subject that does not exist', async () => {
      await expect(finalize(teacher, { ...key, subjectId: 999999 })).rejects.toMatchObject({ status: 404, code: 'MSG_SUBJECT_NOT_FOUND' });
    });
  });

  describe('unlockBook', () => {
    const unlock = async (body, book = key) => unlockBook(book, body, await actorOf('sm.binhnv', 'SCHOOL_MANAGER'), '127.0.0.1');
    async function finalized() {
      await fillBook();
      await finalizeBook(key, teacher);
    }
    const baseDetail = { className: '10A1', subject: 'Toán', semester: 2, year: '2026-2027' };
    // The book is unlocked and logged with `detail`.
    async function unlocks(body, detail) {
      await finalized();
      expect(await unlock(body)).toEqual({ status: 'UNLOCKED' });
      const log = await lastLog('GRADE_UNLOCK');
      expect(log.user_id).toBe(await userId('sm.binhnv'));
      expect(log.target_type).toBe('GRADE_BOOK');
      expect(log.detail).toEqual(detail);
    }

    test('UTC062 unlocks with a reason', async () => {
      const reason = 'Sửa điểm GK của HS000421';
      await unlocks({ reason }, { ...baseDetail, reason });
      const row = await lock();
      expect(row.status).toBe('UNLOCKED');
      expect(row.unlocked_by).toBe(await userId('sm.binhnv'));
      expect(row.unlockedNow).toBe(true);
    });

    test('UTC063 no reason', () => unlocks({}, baseDetail));
    test('UTC064 blank reason', () => unlocks({ reason: '   ' }, baseDetail));
    test('UTC065 reason of 255 characters', () => unlocks({ reason: 'a'.repeat(255) }, { ...baseDetail, reason: 'a'.repeat(255) }));

    test('UTC066 reason of 256 characters', async () => {
      await finalized();
      await expect(unlock({ reason: 'a'.repeat(256) })).rejects.toMatchObject({ status: 400, code: 'MSG_REASON_TOO_LONG' });
      expect((await lock()).status).toBe('LOCKED');
    });

    test('UTC067 reason that is not a string is ignored', () => unlocks({ reason: 123 }, baseDetail));

    const notFinalized = { status: 409, code: 'MSG_GRADES_NOT_FINALIZED' };

    test('UTC068 book never finalized', async () => {
      await expect(unlock({})).rejects.toMatchObject(notFinalized);
    });

    test('UTC069 book already unlocked', async () => {
      await setLock('UNLOCKED');
      await expect(unlock({})).rejects.toMatchObject(notFinalized);
    });

    test('UTC070 semester that does not exist', async () => {
      await finalized();
      await expect(unlock({}, { ...key, semesterId: 999999 })).rejects.toMatchObject({ status: 404, code: 'MSG_SEMESTER_NOT_FOUND' });
    });
  });
});
