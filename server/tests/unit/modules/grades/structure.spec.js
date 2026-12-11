// Grade structure (UC-81, FE-11, LinhNM): saveStructure() and deleteStructure() – structure.service.js.
// Weight and number of scores are whole numbers from 1 to 10 (29/11/2026); a structure with grades cannot be removed.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled back.
// Seed data used: Địa lí (DIA), grade level 10, the last semester – a book no other test file writes.
// Moved from src/modules/grades/structure.test.js (node:test): same cases, Vitest syntax.
import { describe, expect, test } from 'vitest';
import { rollbackEachTest, skipReason, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { deleteStructure, saveStructure } = await import('@src/modules/grades/structure.service.js');

describe.skipIf(skipReason)('grade structure', () => {
  rollbackEachTest();

  async function save(weight, scoreCount) {
    const key = {
      semesterId: await value('SELECT semester_id FROM semesters ORDER BY semester_id DESC LIMIT 1'),
      gradeLevelId: await value("SELECT grade_level_id FROM grade_levels WHERE grade_level_name = '10'"),
      subjectId: await value("SELECT subject_id FROM subjects WHERE subject_code = 'DIA'"),
    };
    return saveStructure(key, { components: [{ name: 'TX', weight, scoreCount }] });
  }
  // One error row, on `field`.
  const refused = (field) => ({ code: 'MSG_STRUCTURE_INVALID', details: { rows: [{ field }] } });

  test('accepts 1 and 10', async () => {
    expect((await save('1', 10)).components[0].weight).toBe(1);
    expect((await save('10', 1)).components[0].weight).toBe(10);
  });

  test('refuses any other weight', async () => {
    for (const weight of ['0', '-1', '11', '1.5', '1,5', 'abc', '']) {
      await expect(save(weight, 1), `weight "${weight}"`).rejects.toMatchObject(refused('weight'));
    }
  });

  test('refuses any other number of scores', async () => {
    for (const count of [0, -1, 11, 1.5]) {
      await expect(save('1', count), `count ${count}`).rejects.toMatchObject(refused('scoreCount'));
    }
  });

  // deleteStructure: in the same suite, because rollbackEachTest closes the pool when its suite ends.
  const keyOf = async () => ({
    semesterId: await value('SELECT semester_id FROM semesters ORDER BY semester_id DESC LIMIT 1'),
    gradeLevelId: await value("SELECT grade_level_id FROM grade_levels WHERE grade_level_name = '10'"),
    subjectId: await value("SELECT subject_id FROM subjects WHERE subject_code = 'DIA'"),
  });

  test('removes a structure without grades, then there is nothing to remove', async () => {
    const key = await keyOf();
    await saveStructure(key, { components: [{ name: 'TX', weight: '1', scoreCount: 1 }] });
    expect((await deleteStructure(key)).components).toEqual([]);
    await expect(deleteStructure(key)).rejects.toMatchObject({ code: 'MSG_STRUCTURE_EMPTY' });
  });

  test('is refused once the structure has a grade', async () => {
    const key = await keyOf();
    await saveStructure(key, { components: [{ name: 'TX', weight: '1', scoreCount: 1 }] });
    await value(
      `INSERT INTO grades (enrollment_id, component_id, score, entered_by)
       SELECT (SELECT MIN(enrollment_id) FROM class_enrollments), component_id, 8, (SELECT MIN(teacher_id) FROM teachers)
       FROM grade_components WHERE subject_id = $1 AND grade_level_id = $2 AND semester_id = $3
       RETURNING grade_id`,
      [key.subjectId, key.gradeLevelId, key.semesterId],
    );
    await expect(deleteStructure(key)).rejects.toMatchObject({ code: 'MSG_STRUCTURE_LOCKED' });
  });
});
