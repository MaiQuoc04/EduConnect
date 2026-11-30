// Weight and number of scores of a grade structure (UC-81): whole numbers from 1 to 10 (29/11/2026).
// Needs the local test database (src/testing/localDb.js).
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { rollbackEachTest, skipReason, value } from '../../testing/localDb.js';

const { deleteStructure, saveStructure } = await import('./structure.service.js');

// Địa lí, the last semester: not the books other test files write in parallel.
describe('grade structure', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  async function save(weight, scoreCount) {
    const key = {
      semesterId: await value('SELECT semester_id FROM semesters ORDER BY semester_id DESC LIMIT 1'),
      gradeLevelId: await value("SELECT grade_level_id FROM grade_levels WHERE grade_level_name = '10'"),
      subjectId: await value("SELECT subject_id FROM subjects WHERE subject_code = 'DIA'"),
    };
    return saveStructure(key, { components: [{ name: 'TX', weight, scoreCount }] });
  }
  const refused = (field) => (err) =>
    err.code === 'MSG_STRUCTURE_INVALID' && err.details.rows.length === 1 && err.details.rows[0].field === field;

  it('accepts 1 and 10', async () => {
    assert.equal((await save('1', 10)).components[0].weight, 1);
    assert.equal((await save('10', 1)).components[0].weight, 10);
  });

  it('refuses any other weight', async () => {
    for (const weight of ['0', '-1', '11', '1.5', '1,5', 'abc', '']) {
      await assert.rejects(save(weight, 1), refused('weight'), `weight "${weight}"`);
    }
  });

  it('refuses any other number of scores', async () => {
    for (const count of [0, -1, 11, 1.5]) await assert.rejects(save('1', count), refused('scoreCount'), `count ${count}`);
  });

  // deleteStructure: in the same suite, because rollbackEachTest closes the pool when its suite ends.
  const keyOf = async () => ({
    semesterId: await value('SELECT semester_id FROM semesters ORDER BY semester_id DESC LIMIT 1'),
    gradeLevelId: await value("SELECT grade_level_id FROM grade_levels WHERE grade_level_name = '10'"),
    subjectId: await value("SELECT subject_id FROM subjects WHERE subject_code = 'DIA'"),
  });

  it('removes a structure without grades, then there is nothing to remove', async () => {
    const key = await keyOf();
    await saveStructure(key, { components: [{ name: 'TX', weight: '1', scoreCount: 1 }] });
    assert.deepEqual((await deleteStructure(key)).components, []);
    await assert.rejects(deleteStructure(key), (err) => err.code === 'MSG_STRUCTURE_EMPTY');
  });

  it('is refused once the structure has a grade', async () => {
    const key = await keyOf();
    await saveStructure(key, { components: [{ name: 'TX', weight: '1', scoreCount: 1 }] });
    await value(
      `INSERT INTO grades (enrollment_id, component_id, score, entered_by)
       SELECT (SELECT MIN(enrollment_id) FROM class_enrollments), component_id, 8, (SELECT MIN(teacher_id) FROM teachers)
       FROM grade_components WHERE subject_id = $1 AND grade_level_id = $2 AND semester_id = $3
       RETURNING grade_id`,
      [key.subjectId, key.gradeLevelId, key.semesterId],
    );
    await assert.rejects(deleteStructure(key), (err) => err.code === 'MSG_STRUCTURE_LOCKED');
  });
});
