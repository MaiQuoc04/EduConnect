// Report 5.1, sheet "grades" (FE-11, LinhNM): semesterAverage() UTC001..UTC012, academicLevel() UTC013..UTC032,
// semesterResult() UTC071..UTC074, yearResult() UTC075..UTC076, parseResult() UTC077..UTC080 – grades.calc.js
// (Circular 22/2021/TT-BGDĐT, business-rules §11). One test per test case, named by its ID.
// Pure functions: no database needed. The other rows of the sheet (UTC033..UTC070) are in gradebook.spec.js.
import { describe, expect, test } from 'vitest';
import {
  academicLevel,
  parseResult,
  semesterAverage,
  semesterResult,
  yearResult,
} from '@src/modules/grades/grades.calc.js';

// C22 = the Circular 22 structure: regular tests (TX) weight 1, 4 scores; mid-term (GK) weight 2; final (CK) weight 3.
// Weights arrive from the database as NUMERIC strings.
const TX = 1;
const GK = 2;
const CK = 3;
const C22 = [
  { componentId: TX, weight: '1.00', scoreCount: 4 },
  { componentId: GK, weight: '2.00', scoreCount: 1 },
  { componentId: CK, weight: '3.00', scoreCount: 1 },
];
const score = (componentId, attemptNo, value) => ({ componentId, attemptNo, score: value });
const everySlot = (value) => [
  ...[1, 2, 3, 4].map((n) => score(TX, n, value)),
  score(GK, 1, value),
  score(CK, 1, value),
];

describe('semesterAverage() – grades.calc.js', () => {
  test('UTC001 every score present: Circular 22 formula', () => {
    const scores = [score(TX, 1, 8), score(TX, 2, 7), score(TX, 3, 9), score(TX, 4, 6), score(GK, 1, 7.5), score(CK, 1, 8)];
    expect(semesterAverage(C22, scores)).toBe(69 / 9); // (8 + 7 + 9 + 6 + 2×7.5 + 3×8) / 9
  });

  test('UTC002 only the scores present are used', () => {
    expect(semesterAverage(C22, [score(TX, 1, 8), score(GK, 1, 6)])).toBe((8 + 2 * 6) / 3);
  });

  test('UTC003 a cleared score is ignored', () => {
    expect(semesterAverage(C22, [score(TX, 1, '10'), score(TX, 2, null)])).toBe(10);
  });

  test('UTC004 follows a changed weight', () => {
    const components = C22.map((c) => (c.componentId === CK ? { ...c, weight: '4' } : c));
    expect(semesterAverage(components, [score(TX, 1, 6), score(CK, 1, 10)])).toBe(9.2); // (6 + 4×10) / 5
  });

  test('UTC005 ids compared as text, a non-numeric score is ignored', () => {
    expect(semesterAverage(C22, [score('1', 1, '8'), score(CK, 1, 'abc')])).toBe(8);
  });

  test('UTC006 no score: null', () => {
    expect(semesterAverage(C22, [])).toBeNull();
  });

  test('UTC007 every score cleared: null', () => {
    expect(semesterAverage(C22, [score(TX, 1, null), score(CK, 1, '')])).toBeNull();
  });

  test('UTC008 a score of 0 is counted', () => {
    expect(semesterAverage(C22, [score(TX, 1, 0), score(TX, 2, 10)])).toBe(5);
  });

  test('UTC009 every slot 0: 0, not null', () => {
    expect(semesterAverage(C22, everySlot(0))).toBe(0);
  });

  test('UTC010 every slot 10: 10', () => {
    expect(semesterAverage(C22, everySlot(10))).toBe(10);
  });

  test('UTC011 a score of a component not in the structure is ignored', () => {
    expect(semesterAverage(C22, [score(99, 1, 0)])).toBeNull();
  });

  test('UTC012 a component with weight 0 is ignored', () => {
    expect(semesterAverage([{ componentId: 1, weight: '0' }], [score(1, 1, 9)])).toBeNull();
  });
});

describe('academicLevel() – grades.calc.js', () => {
  test('UTC013 GOOD: all >= 6.5, 6 subjects >= 8.0', () => {
    expect(academicLevel([8, 8, 8, 8, 8, 8, 6.5, 6.5])).toBe('GOOD');
  });

  test('UTC014 FAIR: all >= 5.0, 6 subjects >= 6.5', () => {
    expect(academicLevel([6.5, 6.5, 6.5, 6.5, 6.5, 6.5, 5, 5])).toBe('FAIR');
  });

  test('UTC015 PASS: 6 subjects >= 5.0, none below 3.5', () => {
    expect(academicLevel([5, 5, 5, 5, 5, 5, 3.5, 3.5])).toBe('PASS');
  });

  test('UTC016 one subject below 3.5 alone pulls GOOD down to FAIL: raised one step to PASS (Article 9.3)', () => {
    expect(academicLevel([9, 9, 9, 9, 9, 9, 9, 3.4])).toBe('PASS');
  });

  test('UTC017 NUMERIC strings', () => {
    expect(academicLevel(['8.0', '8.0', '8.0', '8.0', '8.0', '8.0', '7.0', '6.5'])).toBe('GOOD');
  });

  test('UTC018 only 5 subjects >= 8.0: FAIR', () => {
    expect(academicLevel([8, 8, 8, 8, 8, 7.9, 7.9, 7.9])).toBe('FAIR');
  });

  test('UTC019 one subject 6.4 < 6.5: FAIR', () => {
    expect(academicLevel([10, 10, 10, 10, 10, 10, 10, 6.4])).toBe('FAIR');
  });

  test('UTC020 only 5 subjects >= 6.5: PASS', () => {
    expect(academicLevel([6.5, 6.5, 6.5, 6.5, 6.5, 6.4, 6.4, 6.4])).toBe('PASS');
  });

  test('UTC021 one subject 4.9 alone pulls GOOD down to PASS: raised one step to FAIR (Article 9.3)', () => {
    expect(academicLevel([9, 9, 9, 9, 9, 9, 9, 4.9])).toBe('FAIR');
  });

  test('UTC022 only 5 subjects >= 5.0: FAIL', () => {
    expect(academicLevel([5, 5, 5, 5, 5, 4.9, 4.9, 4.9])).toBe('FAIL');
  });

  test('UTC023 one subject 0 alone pulls GOOD down to FAIL: raised one step to PASS (Article 9.3)', () => {
    expect(academicLevel([10, 10, 10, 10, 10, 10, 10, 0])).toBe('PASS');
  });

  test('UTC024 fewer than 6 subjects, all >= 8.0: GOOD (ASSUMPTION: "at least 6" = all)', () => {
    expect(academicLevel([8, 8.5, '9.0'])).toBe('GOOD');
  });

  test('UTC025 fewer than 6 subjects, one below 8.0: FAIR', () => {
    expect(academicLevel([8, 7.9])).toBe('FAIR');
  });

  test('UTC026 a subject without average: null', () => {
    expect(academicLevel([9, null, 9])).toBeNull();
  });

  test('UTC027 no subject: null', () => {
    expect(academicLevel([])).toBeNull();
  });

  test('UTC028 a non-numeric average: null', () => {
    expect(academicLevel([9, 'abc', 9])).toBeNull();
  });

  test('UTC029 every comment subject Đạt: GOOD', () => {
    expect(academicLevel([9, 9, 9, 9, 9, 9], ['PASS', 'PASS'])).toBe('GOOD');
  });

  test('UTC030 one comment subject Chưa đạt alone pulls GOOD down to PASS: raised one step to FAIR (Article 9.3)', () => {
    expect(academicLevel([9, 9, 9, 9, 9, 9], ['PASS', 'FAIL'])).toBe('FAIR');
  });

  test('UTC031 two comment subjects Chưa đạt: FAIL', () => {
    expect(academicLevel([9, 9, 9, 9, 9, 9], ['FAIL', 'FAIL'])).toBe('FAIL');
  });

  test('UTC032 a comment subject without result yet: null', () => {
    expect(academicLevel([9, 9, 9, 9, 9, 9], ['PASS', null])).toBeNull();
  });
});

describe('semesterResult() – grades.calc.js', () => {
  const COMMENT = [{ componentId: 11, scoreCount: 2 }];
  const entry = (attemptNo, result) => ({ componentId: 11, attemptNo, result });

  test('UTC071 every assessment Đạt: PASS', () => {
    expect(semesterResult(COMMENT, [entry(1, 'PASS'), entry(2, 'PASS')])).toBe('PASS');
  });

  test('UTC072 one Chưa đạt, one missing: FAIL (can no longer become Đạt)', () => {
    expect(semesterResult(COMMENT, [entry(1, 'FAIL')])).toBe('FAIL');
  });

  test('UTC073 one Đạt, one missing: null (not decided yet)', () => {
    expect(semesterResult(COMMENT, [entry(1, 'PASS')])).toBeNull();
  });

  test('UTC074 no structure: null', () => {
    expect(semesterResult([], [])).toBeNull();
  });
});

describe('yearResult() – grades.calc.js', () => {
  test('UTC075 year result = semester 2 result', () => {
    expect(yearResult('PASS')).toBe('PASS');
  });

  test('UTC076 semester 2 without result: null', () => {
    expect(yearResult(null)).toBeNull();
  });
});

describe('parseResult() – grades.calc.js', () => {
  test('UTC077 "Đạt"', () => {
    expect(parseResult('Đạt')).toEqual({ ok: true, value: 'PASS' });
  });

  test('UTC078 "chua dat" without accents', () => {
    expect(parseResult('chua dat')).toEqual({ ok: true, value: 'FAIL' });
  });

  test('UTC079 empty cell', () => {
    expect(parseResult('')).toEqual({ ok: true, value: null });
  });

  test('UTC080 "8" is not a result', () => {
    expect(parseResult('8')).toEqual({ ok: false });
  });
});
