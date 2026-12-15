// FE-11 grade calculations (LinhNM): semesterAverage, yearAverage, academicLevel, roundScore, missingSlots, parseScore,
// semesterResult, yearResult, parseResult – grades.calc.js (Circular 22/2021/TT-BGDĐT, business-rules §11).
// Pure functions: no database needed.
// Moved from src/modules/grades/grades.calc.test.js (node:test): same cases, Vitest syntax.
import { describe, expect, test } from 'vitest';
import {
  academicLevel,
  completeSemesterAverage,
  missingSlots,
  parseResult,
  parseScore,
  roundScore,
  semesterAverage,
  semesterResult,
  yearAverage,
  yearResult,
} from '@src/modules/grades/grades.calc.js';

// Circular 22 structure: regular tests ×1 (4 scores), mid-term ×2, final ×3. Weights arrive as NUMERIC strings.
const C22 = [
  { componentId: 1, weight: '1.00', scoreCount: 4 },
  { componentId: 2, weight: '2.00', scoreCount: 1 },
  { componentId: 3, weight: '3.00', scoreCount: 1 },
];
const score = (componentId, attemptNo, value) => ({ componentId, attemptNo, score: value });

describe('semesterAverage', () => {
  test('matches the Circular 22 formula when every score is present', () => {
    const scores = [score(1, 1, '8.00'), score(1, 2, '7.00'), score(1, 3, '9.00'), score(1, 4, '6.00'), score(2, 1, '7.50'), score(3, 1, '8.00')];
    // (8 + 7 + 9 + 6 + 2×7.5 + 3×8) / (4 + 2 + 3) = 69 / 9
    expect(semesterAverage(C22, scores)).toBe(69 / 9);
    expect(roundScore(semesterAverage(C22, scores))).toBe(7.7);
  });

  test('uses only the scores present (missing columns)', () => {
    const scores = [score(1, 1, '8'), score(2, 1, '6')];
    expect(semesterAverage(C22, scores)).toBe((8 + 12) / 3);
  });

  test('ignores cleared scores (NULL) and scores of components not in the structure', () => {
    const scores = [score(1, 1, '10'), score(1, 2, null), score(99, 1, '0')];
    expect(semesterAverage(C22, scores)).toBe(10);
  });

  test('is null without any score', () => {
    expect(semesterAverage(C22, [])).toBe(null);
    expect(semesterAverage(C22, [score(1, 1, null)])).toBe(null);
  });

  test('follows changed weights', () => {
    const changed = C22.map((c) => (c.componentId === 3 ? { ...c, weight: '4' } : c));
    const scores = [score(1, 1, '6'), score(3, 1, '10')];
    expect(semesterAverage(changed, scores)).toBe((6 + 40) / 5);
  });

  test('counts a score of 0', () => {
    expect(semesterAverage(C22, [score(1, 1, '0'), score(1, 2, '10')])).toBe(5);
  });
});

// The average that is shown: only once every score slot is entered (lead, 15/12/2026).
describe('completeSemesterAverage', () => {
  const full = [score(1, 1, '8'), score(1, 2, '7'), score(1, 3, '9'), score(1, 4, '6'), score(2, 1, '7.5'), score(3, 1, '8')];

  test('equals semesterAverage when every score is entered', () => {
    expect(completeSemesterAverage(C22, full)).toBe(69 / 9);
  });

  test('is null while the final exam score is missing', () => {
    const noFinal = full.filter((s) => s.componentId !== 3);
    expect(semesterAverage(C22, noFinal)).not.toBeNull(); // the raw formula still has a value…
    expect(completeSemesterAverage(C22, noFinal)).toBeNull(); // …but nothing is shown
  });

  test('is null while one regular test is missing or cleared', () => {
    expect(completeSemesterAverage(C22, full.filter((s) => !(s.componentId === 1 && s.attemptNo === 4)))).toBeNull();
    expect(completeSemesterAverage(C22, full.map((s) => (s.componentId === 2 ? { ...s, score: null } : s)))).toBeNull();
  });

  test('counts a score of 0 as entered', () => {
    const zeros = full.map((s) => ({ ...s, score: '0' }));
    expect(completeSemesterAverage(C22, zeros)).toBe(0);
  });

  test('is null without a structure or without scores', () => {
    expect(completeSemesterAverage([], full)).toBeNull();
    expect(completeSemesterAverage(C22, [])).toBeNull();
  });
});

describe('yearAverage', () => {
  test('is (S1 + 2 × S2) / 3', () => {
    expect(yearAverage(6, 9)).toBe(8);
    expect(roundScore(yearAverage(7.25, 8.1))).toBe(7.8); // 7.8166…
  });
  test('is null while a semester has no average', () => {
    expect(yearAverage(8, null)).toBe(null);
    expect(yearAverage(null, 8)).toBe(null);
  });
});

describe('academicLevel (Circular 22, Article 9)', () => {
  const eight = (first, rest) => [...first, ...Array(8 - first.length).fill(rest)];
  test('GOOD: every subject >= 6.5 and at least 6 subjects >= 8.0', () => {
    expect(academicLevel(eight([8, 8, 8, 8, 8, 8], 6.5))).toBe('GOOD');
    expect(academicLevel(eight([8, 8, 8, 8, 8, 7.9], 9))).toBe('GOOD'); // 7 subjects >= 8.0
    expect(academicLevel(eight([8, 8, 8, 8, 8], 7.9))).toBe('FAIR'); // only 5 subjects >= 8.0
    expect(academicLevel(eight([10, 10, 10, 10, 10, 10, 10], 6.4))).toBe('FAIR'); // one subject below 6.5
  });
  test('FAIR: every subject >= 5.0 and at least 6 subjects >= 6.5', () => {
    expect(academicLevel(eight([6.5, 6.5, 6.5, 6.5, 6.5, 6.5], 5))).toBe('FAIR');
    expect(academicLevel(eight([9, 9, 9, 9, 9, 9, 9], 4.9))).toBe('FAIR'); // clause 3: Đạt by one subject, raised to Khá
  });
  test('PASS: at least 6 subjects >= 5.0 and none below 3.5', () => {
    expect(academicLevel(eight([5, 5, 5, 5, 5, 5], 3.5))).toBe('PASS');
    expect(academicLevel(eight([9, 9, 9, 9, 9, 9, 9], 3.4))).toBe('PASS'); // clause 3: Chưa đạt by one subject, raised to Đạt
    expect(academicLevel([9, 9, 9, 9, 9, 9, 3.4, 3.4])).toBe('FAIL'); // two subjects below 3.5
    expect(academicLevel(eight([5, 5, 5, 5, 5], 4.9))).toBe('FAIL'); // only 5 subjects >= 5.0
  });
  test('is null while a subject has no average, or without subjects', () => {
    expect(academicLevel([9, null, 9])).toBe(null);
    expect(academicLevel([])).toBe(null);
  });
  test('with fewer than 6 subjects, "at least 6" means all of them (ASSUMPTION)', () => {
    expect(academicLevel([8, 8.5, '9.0'])).toBe('GOOD');
    expect(academicLevel([8, 7.9])).toBe('FAIR');
  });
});

describe('roundScore', () => {
  test('rounds half up without binary noise', () => {
    expect(roundScore(7.85)).toBe(7.9);
    expect(roundScore(7.849)).toBe(7.8);
    expect(roundScore(8.05)).toBe(8.1);
    expect(roundScore(7.825, 2)).toBe(7.83);
    expect(roundScore(null)).toBe(null);
  });
});

describe('missingSlots', () => {
  test('lists every empty attempt of every component', () => {
    const scores = [score(1, 1, '8'), score(1, 2, '7'), score(1, 3, null), score(2, 1, '6')];
    expect(missingSlots(C22, scores)).toEqual([
      { componentId: 1, attemptNo: 3 },
      { componentId: 1, attemptNo: 4 },
      { componentId: 3, attemptNo: 1 },
    ]);
  });
  test('is empty when the grade book is complete', () => {
    const full = [score(1, 1, 1), score(1, 2, 2), score(1, 3, 3), score(1, 4, 4), score(2, 1, 0), score(3, 1, 10)];
    expect(missingSlots(C22, full)).toEqual([]);
  });
});

describe('parseScore', () => {
  test('accepts 0–10 with at most 1 decimal, dot or comma', () => {
    expect(parseScore('8')).toEqual({ ok: true, value: 8 });
    expect(parseScore('8,5')).toEqual({ ok: true, value: 8.5 });
    expect(parseScore(' 7.5 ')).toEqual({ ok: true, value: 7.5 });
    expect(parseScore('8.50')).toEqual({ ok: true, value: 8.5 });
    expect(parseScore(10)).toEqual({ ok: true, value: 10 });
    expect(parseScore('0')).toEqual({ ok: true, value: 0 });
  });
  test('treats empty as no score', () => {
    expect(parseScore('')).toEqual({ ok: true, value: null });
    expect(parseScore(null)).toEqual({ ok: true, value: null });
  });
  test('refuses anything else', () => {
    for (const bad of ['10.5', '11', '-1', 'abc', '7.25', '8,05', '8.123', '8..5', '1e1']) expect(parseScore(bad).ok, bad).toBe(false);
  });
});

test('Circular 22 rounding: 1 decimal, second decimal 5-9 rounds up', () => {
  expect(roundScore(7.94)).toBe(7.9);
  expect(roundScore(7.95)).toBe(8);
  expect(roundScore(6.42)).toBe(6.4);
  expect(roundScore(6.48)).toBe(6.5);
  expect(roundScore(7.45)).toBe(7.5);
  expect(roundScore(8.05)).toBe(8.1);
});

test('Circular 22: the level uses the rounded subject averages', () => {
  // Physics 7.966… rounds to 8.0, so it counts as a subject >= 8.0 (6 of them): GOOD, not FAIR.
  const physics = roundScore(23.9 / 3);
  expect(physics).toBe(8);
  expect(academicLevel([physics, 8, 8, 8, 8, 8, 7, 7])).toBe('GOOD');
  // Year: (HK1 6.5 + 2 × HK2 7.3) / 3 = 7.033… → 7.0
  expect(roundScore(yearAverage(6.5, 7.3))).toBe(7);
});

// Subjects assessed by comments (Circular 22/2021; FE-11 owner, 27/11/2026).
describe('comment subjects (Đạt / Chưa đạt)', () => {
  // GDTC-like structure: 2 regular assessments, mid-term, final – each Đạt / Chưa đạt.
  const COMMENT = [
    { componentId: 11, scoreCount: 2 },
    { componentId: 12, scoreCount: 1 },
    { componentId: 13, scoreCount: 1 },
  ];
  const r = (componentId, attemptNo, result) => ({ componentId, attemptNo, result });
  const allPass = [r(11, 1, 'PASS'), r(11, 2, 'PASS'), r(12, 1, 'PASS'), r(13, 1, 'PASS')];

  test('semester result: Đạt only when every assessment is present and Đạt', () => {
    expect(semesterResult(COMMENT, allPass)).toBe('PASS');
    expect(semesterResult(COMMENT, allPass.slice(0, 3))).toBe(null); // final still missing: not decided
    expect(semesterResult(COMMENT, [r(11, 1, 'FAIL')])).toBe('FAIL'); // one Chưa đạt: cannot become Đạt
    expect(semesterResult(COMMENT, [...allPass.slice(0, 3), r(13, 1, 'FAIL')])).toBe('FAIL');
    expect(semesterResult(COMMENT, [...allPass, r(99, 1, 'FAIL')])).toBe('PASS'); // another structure is ignored
    expect(semesterResult([], allPass)).toBe(null);
  });

  test('year result = semester 2 result', () => {
    expect(yearResult('PASS')).toBe('PASS');
    expect(yearResult('FAIL')).toBe('FAIL');
    expect(yearResult(null)).toBe(null);
  });

  test('missing slots count results too', () => {
    expect(missingSlots(COMMENT, allPass).length).toBe(0);
    expect(missingSlots(COMMENT, [r(11, 1, 'PASS'), r(12, 1, null)])).toEqual([
      { componentId: 11, attemptNo: 2 },
      { componentId: 12, attemptNo: 1 },
      { componentId: 13, attemptNo: 1 },
    ]);
  });

  test('parses Đ / CĐ in any spelling', () => {
    for (const t of ['Đ', 'đ', 'Đạt', 'dat', ' DAT ', 'PASS']) expect(parseResult(t)).toEqual({ ok: true, value: 'PASS' });
    for (const t of ['CĐ', 'cđ', 'Chưa đạt', 'chua  dat', 'CD', 'FAIL']) expect(parseResult(t)).toEqual({ ok: true, value: 'FAIL' });
    for (const t of ['', '  ', null, undefined]) expect(parseResult(t)).toEqual({ ok: true, value: null });
    for (const t of ['8', 'Tốt', 'x', 'Đạt rồi']) expect(parseResult(t)).toEqual({ ok: false });
  });

  test('academic level: Tốt / Khá need every comment subject Đạt', () => {
    const good = [8, 8, 8, 8, 8, 8, 7];
    expect(academicLevel(good, ['PASS', 'PASS'])).toBe('GOOD');
    expect(academicLevel(good, ['PASS', 'FAIL'])).toBe('FAIR'); // clause 3: Đạt by one comment subject, raised to Khá
    expect(academicLevel([7, 7, 7, 7, 7, 7, 5], ['PASS'])).toBe('FAIR');
    expect(academicLevel([7, 7, 7, 7, 7, 7, 5], ['FAIL'])).toBe('PASS');
  });

  test('academic level: Đạt allows at most one comment subject Chưa đạt', () => {
    expect(academicLevel([6, 6, 6, 6, 6, 6], ['FAIL', 'PASS'])).toBe('PASS');
    expect(academicLevel([6, 6, 6, 6, 6, 6], ['FAIL', 'FAIL'])).toBe('FAIL');
    expect(academicLevel([9, 9, 9, 9, 9, 9], ['FAIL', 'FAIL'])).toBe('FAIL');
  });

  test('academic level waits for every comment subject result', () => {
    expect(academicLevel([8, 8, 8, 8, 8, 8], ['PASS', null])).toBe(null);
    expect(academicLevel([8, 8, 8, 8, 8, null], ['PASS'])).toBe(null);
    expect(academicLevel([], [])).toBe(null);
    expect(academicLevel([], ['PASS'])).toBe('GOOD'); // only comment subjects (edge case)
  });
});

// Circular 22, Article 9, clause 3: one subject alone must not pull the level down two steps or more.
describe('academicLevel: one-subject adjustment', () => {
  const sevenGood = [9, 9, 9, 9, 9, 9, 9];
  const sevenFair = [7, 7, 7, 7, 7, 7, 7];

  test('one step below Tốt is not adjusted', () => {
    expect(academicLevel([...sevenGood, 6])).toBe('FAIR');
  });

  test('two or three steps below is raised by exactly one step', () => {
    expect(academicLevel([...sevenGood, 4.9])).toBe('FAIR');
    expect(academicLevel([...sevenGood, 3.4])).toBe('PASS');
    expect(academicLevel(sevenGood, ['FAIL'])).toBe('FAIR');
  });

  test('students at Khá otherwise', () => {
    expect(academicLevel(sevenFair, ['FAIL'])).toBe('PASS'); // one step: stays
    expect(academicLevel([...sevenFair, 4.9])).toBe('PASS'); // one step: stays
    expect(academicLevel([...sevenFair, 3])).toBe('PASS'); // two steps: raised from Chưa đạt
  });

  test('two subjects pulling down are not adjusted', () => {
    expect(academicLevel([9, 9, 9, 9, 9, 9, 4.9, 4.9])).toBe('PASS');
    expect(academicLevel(sevenGood, ['FAIL', 'FAIL'])).toBe('FAIL');
    expect(academicLevel([...sevenGood, 4.9], ['FAIL'])).toBe('PASS');
  });
});
