// Grade import (UC-84, FE-11, LinhNM): previewImport() – gradeImport.service.js, the 1-decimal rule (Circular 22,
// Article 5.3b). Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled back.
// Seed data: seed-full (same as the shared DB since 30/11/2026): Sinh học (SINH), class 10A1 of 2026-2027, semester 2
// (emptied and its structure replaced in the test), teacher nhihhgv000024, student HS000421.
// Moved from src/modules/grades/gradeImport.test.js (node:test): same cases, Vitest syntax.
import { describe, expect, test } from 'vitest';
import { actorOf, rollbackEachTest, skipReason, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { buildTemplate, previewImport } = await import('@src/modules/grades/gradeImport.service.js');
const { pool } = await import('@src/config/db.js');

describe.skipIf(skipReason)('grade import, one decimal', () => {
  rollbackEachTest();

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
    // seed-full already has a structure for this book (the shared DB may also have grades in it): empty it and
    // replace the structure with one TX column of 2 scores.
    const old = [rows[0].grade_level_id, key.subjectId, key.semesterId];
    const ofBook = 'SELECT component_id FROM grade_components WHERE grade_level_id = $1 AND subject_id = $2 AND semester_id = $3';
    await pool.query(`DELETE FROM grade_histories WHERE grade_id IN (SELECT grade_id FROM grades WHERE component_id IN (${ofBook}))`, old);
    await pool.query(`DELETE FROM grades WHERE component_id IN (${ofBook})`, old);
    await pool.query('DELETE FROM grade_locks WHERE class_id = $1 AND subject_id = $2 AND semester_id = $3', [
      key.classId,
      key.subjectId,
      key.semesterId,
    ]);
    await pool.query('DELETE FROM grade_components WHERE subject_id = $1 AND grade_level_id = $2 AND semester_id = $3', [
      key.subjectId,
      rows[0].grade_level_id,
      key.semesterId,
    ]);
    const componentId = await value(
      `INSERT INTO grade_components (subject_id, grade_level_id, semester_id, component_name, weight, score_count)
       VALUES ($1, $2, $3, 'TX', 1, 2) RETURNING component_id`,
      [key.subjectId, rows[0].grade_level_id, key.semesterId],
    );
    const user = await actorOf('nhihhgv000024', 'TEACHER');
    await pool.query(
      `UPDATE teaching_assignments SET end_date = GREATEST(end_date, CURRENT_DATE + 30)
       WHERE teacher_id = (SELECT teacher_id FROM teachers WHERE user_id = $1)`,
      [user.userId],
    );
    await pool.query(
      `INSERT INTO grades (enrollment_id, component_id, attempt_no, score, entered_by)
       SELECT e.enrollment_id, $1, 1, 7.25, (SELECT teacher_id FROM teachers WHERE user_id = $3)
       FROM class_enrollments e JOIN students s ON s.student_id = e.student_id
       WHERE e.class_id = $2 AND s.student_code = 'HS000421'`,
      [componentId, key.classId, user.userId],
    );
    return { key, user };
  }

  // The downloaded template with the second score of HS000421 set to `score`.
  async function preview(score) {
    const { key, user } = await book();
    const { workbook } = await buildTemplate(key, user);
    workbook.worksheets[0].eachRow((row) => {
      if (row.getCell(2).value === 'HS000421') row.getCell(5).value = score;
    });
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    return previewImport(key, { originalname: 'diem.xlsx', buffer }, user);
  }

  test('keeps an older 2-decimal score that comes back unchanged', async () => {
    const result = await preview(8.5);
    expect(result.errorCount).toBe(0);
    expect(result.changeCount).toBe(1);
  });

  test('refuses a new score with 2 decimals', async () => {
    const result = await preview(8.25);
    expect(result.errorCount).toBe(1);
    expect(result.rows.find((r) => r.studentCode === 'HS000421').errors[0].code).toBe('SCORE_INVALID');
  });
});
