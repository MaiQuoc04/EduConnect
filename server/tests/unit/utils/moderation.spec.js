// Unit tests for the automatic content check (moderation phase 1, docs/moderation-plan.md "Kiểm thử và chỉ số"),
// FE-08 School Feed, AnhNT. Converted from src/utils/moderation.test.js (node:test) on 11/12/2026, same 27 cases and
// the same expected results (docs/testing-guide.md, sections 5-7 and 10).
// Not part of any Report 5.1 sheet: checkContent / normalizeText / buildRuleIndex are not among the 45 listed
// functions (docs/PROMPTS-test-5.1.md, section 0), so the test names are kept as they were instead of UTC ids.
// Pure functions: no database. The rules used here are declared in this file on purpose.
import { describe, expect, test } from 'vitest';
import { performance } from 'node:perf_hooks';
import { CATEGORIES, buildRuleIndex, checkContent, normalizeText } from '@src/utils/moderation.js';

let nextId = 1;
const rule = (pattern, category, { matchType = 'WORD', accentInsensitive = false, isActive = true, ruleId } = {}) => ({
  ruleId: ruleId ?? nextId++,
  pattern,
  matchType,
  accentInsensitive,
  category,
  isActive,
});

const R = {
  dm: rule('đm', 'INAPPROPRIATE_LANGUAGE', { accentInsensitive: true, ruleId: 2 }),
  vcl: rule('vcl', 'INAPPROPRIATE_LANGUAGE', { accentInsensitive: true, ruleId: 7 }),
  ngu: rule('ngu', 'HARASSMENT', { ruleId: 11 }),
  xong: rule('xong', 'INAPPROPRIATE_LANGUAGE', { ruleId: 12 }), // only to prove "xoong" is not collapsed to it
  cave: rule('cave', 'SEXUAL', { ruleId: 13 }),
  dan: rule('đần', 'HARASSMENT', { ruleId: 14 }), // accent-sensitive: "dan" (dân, dán) must not match
  khonNan: rule('khốn nạn', 'HARASSMENT', { matchType: 'PHRASE', accentInsensitive: true, ruleId: 15 }),
  gietMay: rule('giết mày', 'VIOLENCE', { matchType: 'PHRASE', ruleId: 16 }),
  off: rule('cút', 'HARASSMENT', { isActive: false, ruleId: 17 }),
};
const index = buildRuleIndex(Object.values(R));
const check = (text) => checkContent(text, index);
const assertHit = (text, ruleId) => {
  const result = check(text);
  expect(result.matched, `expected a match for ${JSON.stringify(text)}`).toBe(true);
  if (ruleId !== undefined) expect(result.ruleIds, `expected rule ${ruleId} for ${JSON.stringify(text)}`).toContain(ruleId);
};
const assertClean = (text) => {
  const result = check(text);
  expect(result, `unexpected match for ${JSON.stringify(text)}`).toEqual({ matched: false, ruleIds: [], category: null });
};

describe('normalizeText', () => {
  test('returns tokens and accent-free tokens of the same length and order', () => {
    const { tokens, foldedTokens } = normalizeText('Đi HỌC đúng giờ nhé');
    expect(tokens).toEqual(['đi', 'học', 'đúng', 'giờ', 'nhé']);
    expect(foldedTokens).toEqual(['di', 'hoc', 'dung', 'gio', 'nhe']);
  });

  test('treats NFD input like NFC', () => {
    expect(normalizeText('Học'.normalize('NFD')).tokens).toEqual(['học']);
  });

  test('keeps numbers out and number-only chunks untouched', () => {
    expect(normalizeText('phòng 104').tokens).toEqual(['phòng']);
  });
});

describe('checkContent – inserted characters', () => {
  test('glues runs of one-letter words', () => {
    for (const text of ['đ.m', 'đ m', 'd_m', 'Đ . M thật', 'nói thế đ-m-m-m luôn']) assertHit(text, R.dm.ruleId);
  });

  test('does not match a list like "a, b, c" with an unrelated rule', () => {
    assertClean('Chọn đáp án a, b, c hoặc d');
    assertClean('a, b, c');
  });

  test('keeps a lone one-letter word as it is', () => {
    expect(normalizeText('dạ ạ vâng').tokens).toEqual(['dạ', 'ạ', 'vâng']);
  });

  test('never glues an accented one-letter word, and lets it end the run', () => {
    expect(normalizeText('đ m à').tokens).toEqual(['đm', 'à']);
    assertHit('đ m à', R.dm.ruleId);
    assertHit('nói thế đ m ạ', R.dm.ruleId);
    expect(normalizeText('đ.m').tokens).toEqual(['đm']); // "đ" itself still joins
    expect(normalizeText('đ à m').tokens).toEqual(['đ', 'à', 'm']);
    expect(normalizeText('ừ ừ ok').tokens).toEqual(['ừ', 'ừ', 'ok']);
    expect(normalizeText('à mà mai học gì').tokens).toEqual(['à', 'mà', 'mai', 'học', 'gì']);
    expect(normalizeText('ơ, ừ, à, ờ').tokens).toEqual(['ơ', 'ừ', 'à', 'ờ']);
    assertClean('ừ ừ ok');
    assertClean('à mà mai học gì');
  });
});

describe('checkContent – repeated letters', () => {
  test('collapses a letter repeated three times or more', () => {
    assertHit('đmmmm', R.dm.ruleId);
    assertHit('vcllll luôn', R.vcl.ruleId);
    assertHit('VCLLLLLL', R.vcl.ruleId);
  });

  test('keeps a letter repeated exactly twice', () => {
    assertClean('Mẹ mua cái xoong mới');
    expect(normalizeText('xoong').tokens).toEqual(['xoong']);
  });
});

describe('checkContent – digits used as letters', () => {
  test('replaces look-alike digits inside a chunk that mixes letters and digits', () => {
    assertHit('đồ c4ve', R.cave.ruleId);
    assertHit('C4V3 à', R.cave.ruleId);
    expect(normalizeText('ng@ c4ve').tokens).toEqual(['nga', 'cave']);
  });

  test('compares a token with a replaced character against the accent-free form of every rule', () => {
    // "giết mày" and "đần" are accent-sensitive rules, yet whoever swaps digits in cannot type the accents.
    assertHit('Gi3t m4y', R.gietMay.ruleId);
    assertHit('tao gi3t m4y', R.gietMay.ruleId);
    assertHit('gi3t mày', R.gietMay.ruleId); // the unreplaced token keeps its accent-sensitive comparison
    assertHit('giết m4y', R.gietMay.ruleId);
    assertHit('mày đ4n thế', R.dan.ruleId);
    assertHit('m@y ngu', R.ngu.ruleId);
  });

  test('compares a replaced token without accents only when it has 3 characters or more', () => {
    // Accent-sensitive rules whose accent-free forms are what school shorthand turns into: "ta", "ce", "eh", "kio".
    const local = buildRuleIndex([
      rule('tà', 'INAPPROPRIATE_LANGUAGE', { ruleId: 1 }),
      rule('cế', 'INAPPROPRIATE_LANGUAGE', { ruleId: 2 }),
      rule('ếh', 'INAPPROPRIATE_LANGUAGE', { ruleId: 3 }),
      rule('lồn', 'INAPPROPRIATE_LANGUAGE', { ruleId: 4 }),
      rule('địt', 'SEXUAL', { ruleId: 5 }),
      rule('giết mày', 'VIOLENCE', { matchType: 'PHRASE', ruleId: 6 }),
    ]);
    const hit = (text) => checkContent(text, local).ruleIds;
    expect(hit('t4 học bù tiết 3')).toEqual([]); // "t4" -> "ta": 2 characters
    expect(hit('ôn thi vào c3')).toEqual([]); // "c3" -> "ce"
    expect(hit('nộp bài trước 23h59')).toEqual([]); // "23h59" -> "eh"
    expect(hit('l0n')).toEqual([4]);
    expect(hit('đ1t')).toEqual([5]);
    expect(hit('Gi3t m4y')).toEqual([6]);
    expect(hit('tà')).toEqual([1]); // typed as is, the exact comparison is unchanged
  });

  test('keeps the old behaviour for tokens without a replacement', () => {
    assertClean('giet may'); // accent-sensitive rule, typed without accents, no digit: not matched
    assertClean('gi3t may'); // "may" had no replacement, so it must still match "mày" with its accent
    assertClean('người dân 4 phương'); // "4" stands alone (number-only chunk): nothing is replaced
    assertClean('dan4'); // "dan4" -> "dana", not "dan"
  });

  test('leaves room and class numbers alone', () => {
    assertClean('Họp ở phòng 104 lúc 14h');
    assertClean('Học sinh lớp 10A1 nộp bài');
    expect(normalizeText('phòng 104').tokens).toEqual(['phòng']);
  });
});

describe('checkContent – accents', () => {
  test('matches the accent-free form when accentInsensitive = true', () => {
    assertHit('đồ khốn nạn', R.khonNan.ruleId);
    assertHit('do khon nan', R.khonNan.ruleId);
    assertHit('dm', R.dm.ruleId);
  });

  test('does not match the accent-free form when accentInsensitive = false', () => {
    assertHit('mày đần thế', R.dan.ruleId);
    assertClean('người dân địa phương');
    assertClean('may dan the');
  });
});

describe('checkContent – no substring match', () => {
  test('does not match a harmless word that contains a forbidden word', () => {
    assertHit('mày ngu thế', R.ngu.ruleId);
    assertClean('Nguồn tài liệu ở thư viện');
    assertClean('Bạn ấy là người Nguyễn Văn A');
    assertClean('Em ngủ sớm nhé'); // "ngu" is accent-sensitive
    assertClean('đmx với vclx không phải từ cấm');
  });
});

describe('checkContent – phrases', () => {
  test('matches a phrase in order', () => {
    assertHit('tao giết mày đấy', R.gietMay.ruleId);
    assertHit('Giết... mày!', R.gietMay.ruleId);
  });

  test('does not match scattered or reversed words', () => {
    assertClean('mày giết con muỗi chưa');
    assertClean('giết thời gian cùng mày');
    assertClean('khốn khổ vì nạn kẹt xe');
  });
});

describe('checkContent – category priority', () => {
  test('returns the most severe category', () => {
    const result = check('đm tao giết mày');
    expect(result.matched).toBe(true);
    expect(result.ruleIds).toEqual([R.dm.ruleId, R.gietMay.ruleId]);
    expect(result.category).toBe('VIOLENCE');
  });

  test('has no self-harm category', () => {
    expect(CATEGORIES).toEqual(['VIOLENCE', 'SEXUAL', 'DISCRIMINATION', 'HARASSMENT', 'INAPPROPRIATE_LANGUAGE']);
    assertClean('Dạo này mệt quá, chán chẳng muốn làm gì');
  });
});

describe('checkContent – inactive rules', () => {
  test('ignores a rule with isActive = false', () => {
    assertClean('cút đi');
  });
});

describe('checkContent – odd input', () => {
  test('never throws and never matches', () => {
    for (const value of [null, undefined, 42, 0, '', '   ', '\n\t', '😀😂🔥', '👍 👍', {}, [], true]) {
      expect(checkContent(value, index)).toEqual({ matched: false, ruleIds: [], category: null });
    }
  });

  test('copes with a missing index or odd rules', () => {
    expect(checkContent('đm', undefined)).toEqual({ matched: false, ruleIds: [], category: null });
    const odd = buildRuleIndex([null, {}, rule('', 'HARASSMENT'), rule('x', 'SELF_HARM'), rule('y', 'HARASSMENT', { matchType: 'REGEX' })]);
    expect(checkContent('x y', odd).matched).toBe(false);
    expect(checkContent('x', buildRuleIndex(null)).matched).toBe(false);
  });

  test('counts the rules skipped for broken data in index.skipped', () => {
    const odd = buildRuleIndex([
      null, // not a rule
      { pattern: 'abc', matchType: 'WORD', category: 'HARASSMENT' }, // no ruleId
      rule('   ', 'HARASSMENT'), // empty pattern after normalization
      rule('😀', 'HARASSMENT'), // no letters at all
      rule('x', 'SELF_HARM'), // unknown category
      rule('y', 'HARASSMENT', { matchType: 'REGEX' }), // unknown match type
      rule('cút', 'HARASSMENT', { isActive: false }), // inactive: left out, but not broken
      rule('ổn', 'HARASSMENT', { ruleId: 'abc' }), // non-numeric id
      rule('ngu', 'HARASSMENT'), // fine
    ]);
    expect(odd.skipped).toBe(7);
    expect(index.skipped).toBe(0);
    expect(buildRuleIndex(null).skipped).toBe(0);
    expect(buildRuleIndex([]).skipped).toBe(0);
  });
});

describe('checkContent – ruleIds', () => {
  test('returns unique ids in ascending order when a rule matches several times', () => {
    const result = check('vcl vcl đm vcl đ.m');
    expect(result.ruleIds).toEqual([2, 7]);
    expect(result.category).toBe('INAPPROPRIATE_LANGUAGE');
  });
});

describe('checkContent – performance', () => {
  test('checks a 2,000-character message against 500 rules in under 5 ms on average', () => {
    const letters = 'abcdeghiklmnopqrstuvxyđ';
    const randomWord = (seed) => {
      let word = '';
      for (let i = 0; i < 3 + (seed % 5); i += 1) word += letters[(seed * 7 + i * 13) % letters.length];
      return `${word}${seed}`.replace(/\d/g, '') + letters[seed % letters.length];
    };
    const rules = Array.from({ length: 500 }, (_, i) =>
      rule(i % 3 === 0 ? `${randomWord(i)} ${randomWord(i + 1)}` : randomWord(i), CATEGORIES[i % CATEGORIES.length], {
        matchType: i % 3 === 0 ? 'PHRASE' : 'WORD',
        accentInsensitive: i % 2 === 0,
        ruleId: 1000 + i,
      }),
    );
    const bigIndex = buildRuleIndex(rules);
    const base = 'Chiều nay lớp 10A1 học bù môn Toán ở phòng 104, các em nhớ mang máy tính và vở bài tập nhé. ';
    const text = base.repeat(Math.ceil(2000 / base.length)).slice(0, 2000);
    expect(text.length).toBe(2000);

    checkContent(text, bigIndex); // warm up
    const runs = 100;
    const start = performance.now();
    for (let i = 0; i < runs; i += 1) checkContent(text, bigIndex);
    const average = (performance.now() - start) / runs;
    expect(average < 5, `average ${average.toFixed(3)} ms`).toBe(true);
  });
});
