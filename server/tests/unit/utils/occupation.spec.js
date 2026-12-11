// Unit tests of the occupation rule (business-rules §3, UC-106), FE-14 Parent Management, AnhNT. Converted from
// src/utils/occupation.test.js (node:test) on 11/12/2026, same 5 cases and the same expected results
// (docs/testing-guide.md, sections 5-7 and 10). Not part of any Report 5.1 sheet
// (docs/PROMPTS-test-5.1.md, section 0), so the test names are kept as they were instead of UTC ids.
// No database: assertOccupation gets a fake client.
import { describe, expect, test } from 'vitest';
import { assertOccupation, isValidOccupation } from '@src/utils/occupation.js';

describe('isValidOccupation', () => {
  test('accepts letters with accents, spaces and , . -', () => {
    for (const value of ['Giáo viên, kế toán', 'Kỹ sư cơ-điện', 'Nội trợ', 'Bác sĩ.', '  Công   nhân  ', 'Kỹ sư'.normalize('NFD')]) {
      expect(isValidOccupation(value), value).toBe(true);
    }
  });

  test('refuses digits, other signs and fewer than 2 letters', () => {
    for (const value of ['Kỹ sư 2', '@IT', 'IT/Marketing', "Thợ may's", 'A', '-.,', '', '   ', 'Kỹ sư ①']) {
      expect(isValidOccupation(value), value).toBe(false);
    }
  });

  test('accepts an older value that breaks the rule only when it is sent back unchanged', () => {
    expect(isValidOccupation('Kỹ sư 2', 'Kỹ sư 2')).toBe(true);
    expect(isValidOccupation(' Kỹ sư  2 ', 'Kỹ sư 2')).toBe(true);
    expect(isValidOccupation('Kỹ sư 3', 'Kỹ sư 2')).toBe(false);
    expect(isValidOccupation('Kỹ sư 2', null)).toBe(false);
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

  test('does nothing for an occupation not sent, cleared or valid (no query)', async () => {
    const client = fakeClient('Kỹ sư 2');
    await assertOccupation(client, 7, undefined);
    await assertOccupation(client, 7, null);
    await assertOccupation(client, 7, 'Giáo viên');
    expect(client.calls.length).toBe(0);
  });

  test('keeps the unchanged older value and refuses a changed invalid one with field occupation', async () => {
    await assertOccupation(fakeClient('Kỹ sư 2'), 7, 'Kỹ sư 2'); // must not throw
    // details is checked for equality, not a partial match, so the error carries nothing else.
    const err = await assertOccupation(fakeClient('Kỹ sư 2'), 7, 'Kỹ sư 3').catch((e) => e);
    expect(err.code).toBe('MSG_INVALID_PARAM');
    expect(err.details).toEqual({ field: 'occupation' });
    await expect(assertOccupation(fakeClient(undefined), 7, '@IT')).rejects.toMatchObject({ code: 'MSG_INVALID_PARAM' });
  });
});
