// UC-84 and the 1-decimal rule (Circular 22, Article 5.3b). Needs the local test database (src/testing/localDb.js).
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { actorOf, rollbackEachTest, skipReason, value } from '../../testing/localDb.js';

const { buildTemplate, previewImport } = await import('./gradeImport.service.js');
const { pool } = await import('../../config/db.js');

describe('grade import, one decimal', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  // Sinh học, 10A1, semester 2: a book no other test file writes. One score of 7.25 saved before the rule.
  async function book() {
    const year = await value("SELECT school_year_id FROM school_years WHERE year_name = '2026-2027'");
    const { rows } = await pool.query(
      "SELECT class_id, grade_level_id FROM classes WHERE class_name = '10A1' AND school_year_id = $1",
      [year],
    );
    const key = {
      classId: rows[0].class_id,
      subjectId: await value("SELECT subject_id FROM subjects WHERE subject_code = 'SINH'"),
      semesterId: await value('SELECT semester_id FROM semesters WHERE school_year_id = $1 AND semester_no = 2', [year]),
    };
    const componentId = await value(
      `INSERT INTO grade_components (subject_id, grade_level_id, semester_id, component_name, weight, score_count)
       VALUES ($1, $2, $3, 'TX', 1, 2) RETURNING component_id`,
      [key.subjectId, rows[0].grade_level_id, key.semesterId],
    );
    const user = await actorOf('lannt', 'TEACHER');
    await pool.query(
      `UPDATE teaching_assignments SET end_date = GREATEST(end_date, CURRENT_DATE + 30)
       WHERE teacher_id = (SELECT teacher_id FROM teachers WHERE user_id = $1)`,
      [user.userId],
    );
    await pool.query(
      `INSERT INTO grades (enrollment_id, component_id, attempt_no, score, entered_by)
       SELECT e.enrollment_id, $1, 1, 7.25, (SELECT teacher_id FROM teachers WHERE user_id = $3)
       FROM class_enrollments e JOIN students s ON s.student_id = e.student_id
       WHERE e.class_id = $2 AND s.student_code = 'HS2601'`,
      [componentId, key.classId, user.userId],
    );
    return { key, user };
  }

  // The downloaded template with the second score of HS2601 set to `score`.
  async function preview(score) {
    const { key, user } = await book();
    const { workbook } = await buildTemplate(key, user);
    workbook.worksheets[0].eachRow((row) => {
      if (row.getCell(2).value === 'HS2601') row.getCell(5).value = score;
    });
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    return previewImport(key, { originalname: 'diem.xlsx', buffer }, user);
  }

  it('keeps an older 2-decimal score that comes back unchanged', async () => {
    const result = await preview(8.5);
    assert.equal(result.errorCount, 0);
    assert.equal(result.changeCount, 1);
  });

  it('refuses a new score with 2 decimals', async () => {
    const result = await preview(8.25);
    assert.equal(result.errorCount, 1);
    assert.equal(result.rows.find((r) => r.studentCode === 'HS2601').errors[0].code, 'SCORE_INVALID');
  });
});
