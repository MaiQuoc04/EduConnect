// Report 5.1, sheet "utils" (shared, QuocMDB): checkPasswordRules() – password.js, UTC001..UTC012.
// Pure function: no database needed.
import { describe, expect, test } from 'vitest';
import { checkPasswordRules } from '@src/utils/password.js';

const who = { username: 'quanghahs000424', phone: '0388880149' };
const short = (password) => (password.length > 20 ? `${password.slice(0, 12)}… (${password.length})` : password);

describe('checkPasswordRules() – password.js', () => {
  test.each([
    ['UTC001', 'Abcd@123', who, []],
    ['UTC002', 'Abc@123', who, ['LENGTH']],
    ['UTC003', 'Abcd@123'.repeat(4), who, []],
    ['UTC004', `${'Abcd@123'.repeat(4)}x`, who, ['LENGTH']],
    ['UTC005', 'abcd@123', who, ['UPPERCASE']],
    ['UTC006', 'ABCD@123', who, ['LOWERCASE']],
    ['UTC007', 'Abcd@efg', who, ['DIGIT']],
    ['UTC008', 'Abcd1234', who, ['SPECIAL']],
    ['UTC009', 'Quanghahs000424@', who, ['NO_IDENTIFIER']],
    ['UTC010', 'Xy@0388880149', who, ['NO_IDENTIFIER']],
    ['UTC011', 'Quanghahs000424@', {}, []],
    ['UTC012', 'abc', who, ['LENGTH', 'UPPERCASE', 'DIGIT', 'SPECIAL']],
  ].map(([id, password, user, expected]) => [id, short(password), password, user, expected]))(
    '%s "%s" -> %j',
    (_id, _label, password, user, expected) => {
      expect(checkPasswordRules(password, user)).toEqual(expected);
    },
  );
});
