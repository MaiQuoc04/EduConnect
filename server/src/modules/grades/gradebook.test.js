// Unit tests of applyChanges (UC-83 / UC-84), finalizeBook (UC-85) and unlockBook (UC-86).
// R5.1 Unit Test, sheet `grades`, UTC033–UTC070. Needs the local test database (src/testing/localDb.js).
//
// Book used: Toán, 10A1, semester 1 of 2026-2027. Structure TX ×1 (4 scores), GK ×2 (1), CK ×3 (1); lannt teaches it.
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { actorOf, appError, lastLog, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

const { applyChanges, finalizeBook } = await import('./gradebook.service.js');
const { unlockBook } = await import('./control.service.js');
const { pool } = await import('../../config/db.js');

const SLOTS = [['TX', 1], ['TX', 2], ['TX', 3], ['TX', 4], ['GK', 1], ['CK', 1]];

describe('grade book', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  let key; // { classId, subjectId, semesterId } of the book
  let component; // name -> component_id
  let lannt;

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
      semesterId: await value('SELECT semester_id FROM semesters WHERE school_year_id = $1 AND semester_no = 1', [year]),
    };
    const created = await pool.query(
      `INSERT INTO grade_components (subject_id, grade_level_id, semester_id, component_name, weight, score_count)
       VALUES ($1, $2, $3, 'TX', 1, 4), ($1, $2, $3, 'GK', 2, 1), ($1, $2, $3, 'CK', 3, 1)
       RETURNING component_id, component_name`,
      [key.subjectId, rows[0].grade_level_id, key.semesterId],
    );
    component = Object.fromEntries(created.rows.map((r) => [r.component_name, r.component_id]));
    lannt = await actorOf('lannt', 'TEACHER');
    // The seed assignments end in May 2027; keep lannt's current whenever the tests run.
    await pool.query(
      `UPDATE teaching_assignments SET end_date = GREATEST(end_date, CURRENT_DATE + 30)
       WHERE teacher_id = (SELECT teacher_id FROM teachers WHERE user_id = $1)`,
      [lannt.userId],
    );
  });

  // One changed cell as the grid sends it.
  const cell = async (username, name, attemptNo, score) => ({
    enrollmentId: await enrollmentId(username),
    componentId: component[name],
    attemptNo,
    score,
  });
  const save = (changes, user = lannt, book = key) => applyChanges(book, user, () => changes);

  const setScore = async (username, name, attemptNo, score) =>
    pool.query(
      `INSERT INTO grades (enrollment_id, component_id, attempt_no, score, entered_by)
       VALUES ($1, $2, $3, $4, (SELECT teacher_id FROM teachers WHERE user_id = $5))`,
      [await enrollmentId(username), component[name], attemptNo, score, lannt.userId],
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
  const history = async () =>
    (await pool.query('SELECT old_score, new_score, changed_by FROM grade_histories ORDER BY history_id')).rows;
  const gradeCount = () => value('SELECT COUNT(*) FROM grades');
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
      [key.classId, lannt.userId, Object.values(component), except],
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
      [key.classId, key.subjectId, key.semesterId, status, lannt.userId],
    );

  describe('applyChanges', () => {
    const notAssigned = appError(403, 'MSG_GRADES_NOT_ASSIGNED');

    it('UTC033 first entry: one new row, no history', async () => {
      assert.deepEqual(await save([await cell('baopg', 'TX', 1, '8')]), { changed: 1 });
      assert.deepEqual(await grade('baopg', 'TX'), { score: '8.00', enteredBy: 'lannt' });
      assert.deepEqual(await history(), []);
    });

    it('UTC034 edit (comma decimal) is logged', async () => {
      await setScore('baopg', 'TX', 1, 8);
      assert.deepEqual(await save([await cell('baopg', 'TX', 1, '8,5')]), { changed: 1 });
      assert.equal((await grade('baopg', 'TX')).score, '8.50');
      assert.deepEqual(await history(), [{ old_score: '8.00', new_score: '8.50', changed_by: lannt.userId }]);
    });

    it('UTC035 clear keeps the row and is logged', async () => {
      await setScore('baopg', 'TX', 1, 8.5);
      assert.deepEqual(await save([await cell('baopg', 'TX', 1, '')]), { changed: 1 });
      assert.equal((await grade('baopg', 'TX')).score, null);
      assert.deepEqual(await history(), [{ old_score: '8.50', new_score: null, changed_by: lannt.userId }]);
    });

    it('UTC036 same cell twice: the last value wins', async () => {
      const changes = [await cell('baopg', 'GK', 1, '7'), await cell('baopg', 'GK', 1, '9')];
      assert.deepEqual(await save(changes), { changed: 1 });
      assert.equal((await grade('baopg', 'GK')).score, '9.00');
    });

    it('UTC037 scores 0 and 10', async () => {
      const changes = [await cell('baopg', 'TX', 2, '0'), await cell('khanglm', 'TX', 2, '10')];
      assert.deepEqual(await save(changes), { changed: 2 });
      assert.equal((await grade('baopg', 'TX', 2)).score, '0.00');
      assert.equal((await grade('khanglm', 'TX', 2)).score, '10.00');
    });

    it('UTC038 same value: nothing changes', async () => {
      await setScore('baopg', 'TX', 1, 8);
      assert.deepEqual(await save([await cell('baopg', 'TX', 1, '8')]), { changed: 0 });
      assert.deepEqual(await history(), []);
    });

    it('UTC039 clearing an empty cell inserts nothing', async () => {
      assert.deepEqual(await save([await cell('baopg', 'TX', 3, '')]), { changed: 0 });
      assert.equal(await gradeCount(), 0);
    });

    it('UTC040 more than 5000 cells', async () => {
      const one = await cell('baopg', 'TX', 1, '8');
      await assert.rejects(save(Array(5001).fill(one)), appError(400, 'MSG_GRADES_TOO_MANY'));
    });

    it('UTC041 nothing to save', async () => {
      await assert.rejects(save([]), appError(400, 'MSG_GRADES_NO_CHANGE'));
    });

    const invalidScore = (id, score) =>
      it(`${id} score "${score}" is refused`, async () => {
        const change = await cell('baopg', 'TX', 1, score);
        const details = { enrollmentId: change.enrollmentId, componentId: change.componentId, attemptNo: 1 };
        await assert.rejects(save([change]), appError(400, 'MSG_SCORE_INVALID', details));
        assert.equal(await gradeCount(), 0);
      });
    invalidScore('UTC042', '10.5');
    invalidScore('UTC043', '8.123');

    it('UTC044 attempt beyond the score count', async () => {
      await assert.rejects(save([await cell('baopg', 'TX', 5, '8')]), appError(400, 'MSG_GRADES_CELL_INVALID'));
    });

    it('UTC045 student of another class', async () => {
      await assert.rejects(save([await cell('tramlnb', 'TX', 1, '8')]), appError(400, 'MSG_GRADES_CELL_INVALID'));
    });

    it('UTC046 student who left the class', async () => {
      const change = await cell('khanglm', 'TX', 1, '8');
      await markLeft('khanglm');
      await assert.rejects(save([change]), appError(409, 'MSG_GRADES_STUDENT_LEFT'));
    });

    it('UTC047 teacher who does not teach the subject', async () => {
      const maitt = await actorOf('maitt', 'TEACHER');
      await assert.rejects(save([await cell('baopg', 'TX', 1, '8')], maitt), notAssigned);
    });

    it('UTC048 School Manager cannot enter grades', async () => {
      const binhnv = await actorOf('binhnv', 'SCHOOL_MANAGER');
      await assert.rejects(save([await cell('baopg', 'TX', 1, '8')], binhnv), notAssigned);
    });

    it('UTC049 finalized book', async () => {
      await setScore('baopg', 'TX', 1, 8);
      await setLock('LOCKED');
      await assert.rejects(save([await cell('baopg', 'TX', 1, '9')]), appError(409, 'MSG_GRADES_FINALIZED'));
      assert.equal((await grade('baopg', 'TX')).score, '8.00');
    });

    it('UTC050 subject without a structure', async () => {
      const book = { ...key, subjectId: await subjectId('TIN') };
      await assert.rejects(save([await cell('baopg', 'TX', 1, '8')], lannt, book), appError(409, 'MSG_STRUCTURE_EMPTY'));
    });

    it('UTC051 class that does not exist', async () => {
      await assert.rejects(save([], lannt, { ...key, classId: 999999 }), appError(404, 'MSG_CLASS_NOT_FOUND'));
    });
  });

  describe('finalizeBook', () => {
    const finalize = (user = lannt, book = key) => finalizeBook(book, user);

    it('UTC052 locks a complete book', async () => {
      await fillBook();
      const book = await finalize();
      assert.equal(book.lock.status, 'LOCKED');
      assert.equal(book.canEdit, false);
      assert.equal(book.canFinalize, false);
      const row = await lock();
      assert.equal(row.status, 'LOCKED');
      assert.equal(row.locked_by, lannt.userId);
      assert.equal(row.lockedNow, true);
    });

    it('UTC053 locks again after an unlock, same row', async () => {
      await fillBook();
      await setLock('UNLOCKED');
      const before = await lock();
      await finalize();
      const row = await lock();
      assert.equal(row.lock_id, before.lock_id);
      assert.equal(row.status, 'LOCKED');
      assert.equal(row.locked_by, lannt.userId);
      assert.equal(row.lockedNow, true);
    });

    it('UTC054 a student who left is not checked', async () => {
      await markLeft('khanglm');
      await fillBook();
      assert.equal((await finalize()).lock.status, 'LOCKED');
    });

    it('UTC055 one missing score blocks', async () => {
      await fillBook({ except: ['baopg:CK'] });
      await assert.rejects(finalize(), (err) => {
        assert.equal(err.status, 409);
        assert.equal(err.code, 'MSG_GRADES_INCOMPLETE');
        assert.equal(err.details.count, 1);
        assert.deepEqual(err.details.students, [{ fullName: 'Phạm Gia Bảo', studentCode: 'HS2601', missing: 1 }]);
        return true;
      });
      assert.equal(await lock(), undefined);
    });

    it('UTC056 empty book: every studying student misses 6', async () => {
      const count = await studying();
      await assert.rejects(finalize(), (err) => {
        assert.equal(err.code, 'MSG_GRADES_INCOMPLETE');
        assert.equal(err.details.count, count);
        assert.ok(err.details.students.every((s) => s.missing === SLOTS.length));
        return true;
      });
    });

    it('UTC057 already finalized', async () => {
      await setLock('LOCKED');
      await assert.rejects(finalize(), appError(409, 'MSG_GRADES_FINALIZED'));
    });

    it('UTC058 subject without a structure', async () => {
      await assert.rejects(finalize(lannt, { ...key, subjectId: await subjectId('TIN') }), appError(409, 'MSG_STRUCTURE_EMPTY'));
    });

    it('UTC059 teacher who does not teach the subject', async () => {
      await assert.rejects(finalize(await actorOf('maitt', 'TEACHER')), appError(403, 'MSG_GRADES_NOT_ASSIGNED'));
    });

    it('UTC060 School Manager cannot finalize', async () => {
      await assert.rejects(finalize(await actorOf('binhnv', 'SCHOOL_MANAGER')), appError(403, 'MSG_GRADES_NOT_ASSIGNED'));
    });

    it('UTC061 subject that does not exist', async () => {
      await assert.rejects(finalize(lannt, { ...key, subjectId: 999999 }), appError(404, 'MSG_SUBJECT_NOT_FOUND'));
    });
  });

  describe('unlockBook', () => {
    const unlock = async (body, book = key) => unlockBook(book, body, await actorOf('binhnv', 'SCHOOL_MANAGER'), '127.0.0.1');
    async function finalized() {
      await fillBook();
      await finalizeBook(key, lannt);
    }
    const baseDetail = { className: '10A1', subject: 'Toán', semester: 1, year: '2026-2027' };
    // The book is unlocked and logged with `detail`.
    async function unlocks(body, detail) {
      await finalized();
      assert.deepEqual(await unlock(body), { status: 'UNLOCKED' });
      const log = await lastLog('GRADE_UNLOCK');
      assert.equal(log.user_id, await userId('binhnv'));
      assert.equal(log.target_type, 'GRADE_BOOK');
      assert.deepEqual(log.detail, detail);
    }

    it('UTC062 unlocks with a reason', async () => {
      const reason = 'Sửa điểm GK của HS2601';
      await unlocks({ reason }, { ...baseDetail, reason });
      const row = await lock();
      assert.equal(row.status, 'UNLOCKED');
      assert.equal(row.unlocked_by, await userId('binhnv'));
      assert.equal(row.unlockedNow, true);
    });

    it('UTC063 no reason', () => unlocks({}, baseDetail));
    it('UTC064 blank reason', () => unlocks({ reason: '   ' }, baseDetail));
    it('UTC065 reason of 255 characters', () => unlocks({ reason: 'a'.repeat(255) }, { ...baseDetail, reason: 'a'.repeat(255) }));

    it('UTC066 reason of 256 characters', async () => {
      await finalized();
      await assert.rejects(unlock({ reason: 'a'.repeat(256) }), appError(400, 'MSG_REASON_TOO_LONG'));
      assert.equal((await lock()).status, 'LOCKED');
    });

    it('UTC067 reason that is not a string is ignored', () => unlocks({ reason: 123 }, baseDetail));

    const notFinalized = appError(409, 'MSG_GRADES_NOT_FINALIZED');

    it('UTC068 book never finalized', async () => {
      await assert.rejects(unlock({}), notFinalized);
    });

    it('UTC069 book already unlocked', async () => {
      await setLock('UNLOCKED');
      await assert.rejects(unlock({}), notFinalized);
    });

    it('UTC070 semester that does not exist', async () => {
      await finalized();
      await assert.rejects(unlock({}, { ...key, semesterId: 999999 }), appError(404, 'MSG_SEMESTER_NOT_FOUND'));
    });
  });
});
