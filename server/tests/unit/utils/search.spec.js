// Report 5.1, sheet "utils" (shared, QuocMDB): containsPattern() – search.js, UTC013..UTC023.
// Pure function: no database needed.
import { describe, expect, test } from 'vitest';
import { containsPattern } from '@src/utils/search.js';

const label = (args) =>
  args.map((a) => JSON.stringify(typeof a === 'string' && a.length > 20 ? `${a.slice(0, 5)}…` : a)).join(', ');

describe('containsPattern() – search.js', () => {
  test.each([
    ['UTC013', ['Nguyễn'], '%nguyen%'],
    ['UTC014', ['  Văn  '], '%van%'],
    ['UTC015', ['ĐỨC'], '%duc%'],
    ['UTC016', ['50%'], '%50\\%%'],
    ['UTC017', ['a_b'], '%a\\_b%'],
    ['UTC018', [''], null],
    ['UTC019', ['   '], null],
    ['UTC020', [null], null],
    ['UTC021', [123], null],
    ['UTC022', ['a'.repeat(150)], `%${'a'.repeat(100)}%`],
    ['UTC023', ['Nguyễn', 5], '%nguye%'],
  ].map(([id, args, expected]) => [id, label(args), args, expected]))(
    '%s containsPattern(%s)',
    (_id, _label, args, expected) => {
      expect(containsPattern(...args)).toBe(expected);
    },
  );
});
