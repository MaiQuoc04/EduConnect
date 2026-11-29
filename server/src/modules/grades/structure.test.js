// Weight and number of scores of a grade structure (UC-81): whole numbers from 1 to 10 (29/11/2026).
// Needs the local test database (src/testing/localDb.js).
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { rollbackEachTest, skipReason, value } from '../../testing/localDb.js';

const { saveStructure } = await import('./structure.service.js');

// Địa lí, the last semester: not the books other test files write in parallel.
describe('saveStructure limits', { skip: skipReason }, () => {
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
});
