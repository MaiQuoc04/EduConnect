// Unit tests of the occupation rule (business-rules §3, UC-106). No database: assertOccupation gets a fake client.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertOccupation, isValidOccupation } from './occupation.js';

describe('isValidOccupation', () => {
  it('accepts letters with accents, spaces and , . -', () => {
    for (const value of ['Giáo viên, kế toán', 'Kỹ sư cơ-điện', 'Nội trợ', 'Bác sĩ.', '  Công   nhân  ', 'Kỹ sư'.normalize('NFD')]) {
      assert.equal(isValidOccupation(value), true, value);
    }
  });

  it('refuses digits, other signs and fewer than 2 letters', () => {
    for (const value of ['Kỹ sư 2', '@IT', 'IT/Marketing', "Thợ may's", 'A', '-.,', '', '   ', 'Kỹ sư ①']) {
      assert.equal(isValidOccupation(value), false, value);
    }
  });

  it('accepts an older value that breaks the rule only when it is sent back unchanged', () => {
    assert.equal(isValidOccupation('Kỹ sư 2', 'Kỹ sư 2'), true);
    assert.equal(isValidOccupation(' Kỹ sư  2 ', 'Kỹ sư 2'), true);
    assert.equal(isValidOccupation('Kỹ sư 3', 'Kỹ sư 2'), false);
    assert.equal(isValidOccupation('Kỹ sư 2', null), false);
  });
});

describe('assertOccupation', () => {
  const fakeClient = (occupation) => {
    const calls = [];
    return {
      calls,
      query: async (sql, params) => {
        calls.push(params);
        return { rows: occupation === undefined ? [] : [{ occupation }] };
      },
    };
  };

  it('does nothing for an occupation not sent, cleared or valid (no query)', async () => {
    const client = fakeClient('Kỹ sư 2');
    await assertOccupation(client, 7, undefined);
    await assertOccupation(client, 7, null);
    await assertOccupation(client, 7, 'Giáo viên');
    assert.equal(client.calls.length, 0);
  });

  it('keeps the unchanged older value and refuses a changed invalid one with field occupation', async () => {
    await assertOccupation(fakeClient('Kỹ sư 2'), 7, 'Kỹ sư 2');
    await assert.rejects(assertOccupation(fakeClient('Kỹ sư 2'), 7, 'Kỹ sư 3'), (err) => {
      assert.equal(err.code, 'MSG_INVALID_PARAM');
      assert.deepEqual(err.details, { field: 'occupation' });
      return true;
    });
    await assert.rejects(assertOccupation(fakeClient(undefined), 7, '@IT'), { code: 'MSG_INVALID_PARAM' });
  });
});
