// AI-assisted comments (UC-143..145, KhanhND) – pure parts: facts.js, payload.js, guard.js, template.js, generate.js
// with a fake AI (llm.js setFakeLlm). No database, nothing reaches Google. Moved from
// src/modules/ai-comments/aiComments.test.js (node:test, 13 tests) to Vitest on 11/12/2026, same cases.
import { afterAll, describe, expect, test } from 'vitest';
import { academicLevel } from '@src/modules/grades/grades.calc.js';
import { attendanceFlags, band, levelFacts, trend } from '@src/modules/ai-comments/facts.js';
import { subjectComment, semesterComment } from '@src/modules/ai-comments/generate.js';
import { checkSemesterComment, checkSubjectComment } from '@src/modules/ai-comments/guard.js';
import { LlmUnavailable, setFakeLlm } from '@src/modules/ai-comments/llm.js';
import { gradeNumber, payloadHash, semesterPayload, subjectPayload } from '@src/modules/ai-comments/payload.js';
import { semesterTemplate, subjectTemplate } from '@src/modules/ai-comments/template.js';


const SUBJECTS = ['Toán', 'Ngữ văn', 'Tiếng Anh', 'Vật lí', 'Hóa học', 'Sinh học', 'Lịch sử', 'Địa lí'];
const scoredOf = (avgs) => avgs.map((average, i) => ({ subject: SUBJECTS[i], average }));

// A computeClass()-shaped student with the given semester-2 averages (semester 1 = same minus 0.5) and attendance.
function fixture(avgs, { comment = 'PASS', attendance = { lateCount: 0, excusedDays: 0, unexcusedDays: 0, records: 50 } } = {}) {
  const semesters = [{ semesterId: 1, semesterNo: 1 }, { semesterId: 2, semesterNo: 2 }];
  const subjects = [
    ...avgs.map((_, i) => ({ subjectId: i + 1, subjectName: SUBJECTS[i], assessmentType: 'SCORE' })),
    { subjectId: 99, subjectName: 'Giáo dục thể chất', assessmentType: 'COMMENT' },
  ];
  const perSubject = [
    ...avgs.map((a, i) => ({
      subjectId: i + 1,
      comment: false,
      bySemester: [
        { semesterId: 1, average: a - 0.5, components: [{ name: 'TX', scores: [a - 0.5] }] },
        { semesterId: 2, average: a, components: [{ name: 'TX', scores: [a] }] },
      ],
    })),
    { subjectId: 99, comment: true, bySemester: [{ semesterId: 2, result: comment, components: [{ name: 'ĐG', scores: [comment] }] }] },
  ];
  const level = academicLevel(avgs, [comment]);
  const student = {
    enrollmentId: 7, studentId: 70, studentCode: 'HS0070', fullName: 'Nguyễn Văn Bình', status: 'STUDYING',
    perSubject, level: { 2: level },
  };
  return {
    cls: { className: '11A2', gradeLevelName: 'Khối 11', yearName: '2026-2027' },
    semester: semesters[1],
    semesters,
    subjects,
    student,
    attendance: attendanceFlags(attendance),
  };
}

describe('facts', () => {
  test('band and trend', () => {
    expect(band(9.0)).toBe('EXCELLENT');
    expect(band(8.9)).toBe('VERY_GOOD');
    expect(band(6.5)).toBe('GOOD');
    expect(band(4.9)).toBe('WEAK');
    expect(band(3.4)).toBe('POOR');
    expect(trend(7.5, 7.0)).toBe('UP');
    expect(trend(7.0, 7.4)).toBe('STABLE');
    expect(trend(6.0, 6.5)).toBe('DOWN');
    expect(trend(6.0, null)).toBe(null);
  });

  test('Khá → Tốt names the subjects under 6.5 and how many more need 8.0 (Circular 22, Article 9)', () => {
    const scored = scoredOf([9.2, 6.2, 7.4, 8.1, 7.9, 8.0, 7.0, 6.6]);
    expect(academicLevel(scored.map((s) => s.average))).toBe('FAIR');
    const f = levelFacts('FAIR', scored);
    expect(f.nextLevel.raiseTo6_5).toEqual(['Ngữ văn']);
    expect(f.nextLevel.moreSubjectsAtLeast8).toBe(3); // 9.2, 8.1, 8.0 are ≥ 8 → 3 more needed for 6
    expect(f.nextLevel.closestTo8).toEqual(['Hóa học', 'Tiếng Anh', 'Lịch sử']);
    expect(f.strengths).toEqual(['Toán']);
  });

  test('raising the named subjects really reaches the target level', () => {
    const cases = [
      [[7.0, 6.8, 5.5, 6.7, 6.9, 7.2, 6.6, 6.5], 'FAIR'],
      [[5.2, 4.8, 6.0, 5.0, 5.5, 3.6, 5.1, 6.6], 'PASS'],
      [[3.0, 4.0, 5.2, 5.0, 4.4, 6.0, 4.8, 3.9], 'FAIL'],
    ];
    const thresholds = { FAIR: [6.5, 8.0, 'raiseTo6_5', 'closestTo8', 'moreSubjectsAtLeast8'],
      PASS: [5.0, 6.5, 'raiseTo5', 'closestTo6_5', 'moreSubjectsAtLeast6_5'],
      FAIL: [3.5, 5.0, 'raiseTo3_5', 'closestTo5', 'moreSubjectsAtLeast5'] };
    const next = { FAIR: 'GOOD', PASS: 'FAIR', FAIL: 'PASS' };
    for (const [avgs, lvl] of cases) {
      expect(academicLevel(avgs), `fixture ${avgs} should be ${lvl}`).toBe(lvl);
      const scored = scoredOf(avgs);
      const nl = levelFacts(lvl, scored).nextLevel;
      const [floor, high, raiseKey, , countKey] = thresholds[lvl];
      // Raise every "raise" subject to the floor, then the lowest-gap subjects under "high" to "high".
      const raised = scored.map((s) => ({ ...s, average: nl[raiseKey].includes(s.subject) ? floor : s.average }));
      const candidates = raised.filter((s) => s.average < high).sort((a, b) => b.average - a.average);
      for (const s of candidates.slice(0, nl[countKey])) s.average = high;
      const reached = academicLevel(raised.map((s) => s.average));
      expect(['GOOD', 'FAIR', 'PASS', 'FAIL'].indexOf(reached),
        `${lvl}: after the named changes the level is ${reached}`).toBeLessThanOrEqual(['GOOD', 'FAIR', 'PASS', 'FAIL'].indexOf(next[lvl]));
    }
  });

  test('attendance flags (late > 3, excused > 3 days, unexcused ≥ 1 day, perfect)', () => {
    expect(attendanceFlags({ lateCount: 3, excusedDays: 3, unexcusedDays: 0, records: 9 }).flags).toEqual([]);
    expect(attendanceFlags({ lateCount: 4, excusedDays: 4, unexcusedDays: 1, records: 9 }).flags).toEqual(
      ['UNEXCUSED_ABSENCE', 'LATE_OVER_3', 'EXCUSED_OVER_3']);
    expect(attendanceFlags({ lateCount: 0, excusedDays: 0, unexcusedDays: 0, records: 9 }).perfect).toBe(true);
    expect(attendanceFlags({ lateCount: 0, excusedDays: 0, unexcusedDays: 0, records: 0 }).perfect).toBe(false);
  });
});

describe('payload (pseudonymized)', () => {
  test('no name, code, class or year leaves the server', () => {
    const fx = fixture([9.2, 6.2, 7.4, 8.1, 7.9, 8.0, 7.0, 6.6]);
    const p = semesterPayload(fx);
    const text = JSON.stringify(p);
    for (const secret of ['Nguyễn', 'Bình', 'HS0070', '11A2', '2026', '"70"', 'enrollment', 'studentId']) {
      expect(text, `payload contains ${secret}`).not.toContain(secret);
    }
    expect(p.student.gradeLevel).toBe(11);
    expect(p.academicLevel.label).toBe('Khá');
    expect(p.subjects.find((s) => s.subject === 'Toán').trend).toBe('UP');
    expect(p.commentSubjects).toEqual([{ subject: 'Giáo dục thể chất', result: 'Đạt' }]);
  });

  test('no level yet → no payload; hash changes with the data', () => {
    const fx = fixture([9, 8, 7, 8, 9, 8, 7, 8]);
    fx.student.level = { 2: null };
    expect(semesterPayload(fx)).toBe(null);
    const a = semesterPayload(fixture([9, 8, 7, 8, 9, 8, 7, 8]));
    const b = semesterPayload(fixture([9, 8, 7, 8, 9, 8, 7, 7.9]));
    expect(payloadHash(a)).not.toBe(payloadHash(b));
    expect(payloadHash(a)).toBe(payloadHash(semesterPayload(fixture([9, 8, 7, 8, 9, 8, 7, 8]))));
    expect(gradeNumber('Khối 12')).toBe(12);
  });

  test('subject payload waits for every score', () => {
    const fx = fixture([7.5]);
    const per = fx.student.perSubject[0];
    const p = subjectPayload({ ...fx, subject: { subjectName: 'Toán' }, perSubject: per });
    expect(p.average).toBe(7.5);
    expect(p.previousAverage).toBe(7);
    per.bySemester[1].components[0].scores = [null];
    expect(subjectPayload({ ...fx, subject: { subjectName: 'Toán' }, perSubject: per })).toBe(null);
  });
});

describe('guard', () => {
  const p = semesterPayload(fixture([9.2, 6.2, 7.4, 8.1, 7.9, 8.0, 7.0, 6.6]));
  const ok = { strengths: 'Em học tốt môn Toán (9,2).', improvements: 'Môn Ngữ văn em cần cố gắng hơn để đạt từ 6,5.', advice: 'Gia đình tiếp tục động viên em.' };

  test('a clean comment passes – "Ngữ văn" is not the banned word "ngu"', () => {
    expect(checkSemesterComment(ok, p)).toEqual([]);
  });
  test('negative labels, comparisons, exclamation marks and invented numbers are caught', () => {
    expect(checkSemesterComment({ ...ok, advice: 'Em còn Lười  biếng.' }, p).some((x) => x.includes('lười'))).toBe(true);
    expect(checkSemesterComment({ ...ok, advice: 'Em đứng đầu lớp về Toán.' }, p).length).toBeGreaterThan(0);
    expect(checkSemesterComment({ ...ok, advice: 'Cố lên em!' }, p)).toContain('có dấu chấm than');
    expect(checkSemesterComment({ ...ok, strengths: 'Môn Toán em được 9,7.' }, p).some((x) => x.includes('9,7'))).toBe(true);
    expect(checkSemesterComment({ ...ok, strengths: '' }, p).length).toBeGreaterThan(0);
    expect(checkSemesterComment({ ...ok, advice: 'Em có bước đột phá ở môn Toán.' }, p)).toEqual([]);
  });
  test('the built-in templates always pass the checks', () => {
    const fixtures = [
      [9.2, 9.0, 8.5, 8.1, 8.0, 8.8, 7.0, 6.6],
      [9.2, 6.2, 7.4, 8.1, 7.9, 8.0, 7.0, 6.6],
      [5.2, 4.8, 6.0, 5.0, 5.5, 3.6, 5.1, 6.6],
      [3.0, 4.0, 5.2, 5.0, 4.4, 6.0, 4.8, 3.9],
    ];
    const attendances = [
      { lateCount: 0, excusedDays: 0, unexcusedDays: 0, records: 50 },
      { lateCount: 5, excusedDays: 4, unexcusedDays: 2, records: 50 },
    ];
    for (const avgs of fixtures) {
      for (const attendance of attendances) {
        const payload = semesterPayload(fixture(avgs, { attendance, comment: avgs[0] < 4 ? 'FAIL' : 'PASS' }));
        expect(checkSemesterComment(semesterTemplate(payload), payload), JSON.stringify(semesterTemplate(payload))).toEqual([]);
      }
      const fx = fixture(avgs);
      for (const per of fx.student.perSubject) {
        const sp = subjectPayload({ ...fx, subject: { subjectName: per.comment ? 'Giáo dục thể chất' : 'Toán' }, perSubject: per });
        if (sp) expect(checkSubjectComment(subjectTemplate(sp), sp)).toEqual([]);
      }
    }
  });
});

describe('generate (fake AI)', () => {
  afterAll(() => setFakeLlm(null));
  const p = semesterPayload(fixture([9.2, 6.2, 7.4, 8.1, 7.9, 8.0, 7.0, 6.6]));
  const good = { strengths: 'Em học tốt môn Toán (9,2).', improvements: 'Môn Ngữ văn em cần cố gắng hơn.', advice: 'Gia đình tiếp tục động viên em.' };

  test('a good answer is used as it is', async () => {
    setFakeLlm(async () => ({ content: { ...good, extra: 'x' }, model: 'fake', usage: { inputTokens: 1, outputTokens: 1 } }));
    const r = await semesterComment(p);
    expect(r.source).toBe('AI');
    expect(r.content).toEqual(good);
  });
  test('a bad answer is rewritten once with the problems, then the template is used', async () => {
    const feedbacks = [];
    setFakeLlm(async ({ feedback }) => {
      feedbacks.push(feedback);
      return { content: { ...good, advice: 'Em lười quá!' }, model: 'fake', usage: null };
    });
    const r = await semesterComment(p);
    expect(feedbacks.length).toBe(2);
    expect(feedbacks[0]).toBe(null);
    expect(feedbacks[1]).toMatch(/lười/);
    expect(r.source).toBe('TEMPLATE');
    expect(r.fallbackReason).toBe('CHECK_FAILED');
  });
  test('AI unavailable (limit, no key, blocked) → template at once', async () => {
    let calls = 0;
    setFakeLlm(async () => {
      calls += 1;
      throw new LlmUnavailable('RATE_LIMITED');
    });
    const r = await subjectComment(subjectPayload({ ...fixture([7.5]), subject: { subjectName: 'Toán' }, perSubject: fixture([7.5]).student.perSubject[0] }));
    expect(calls).toBe(1);
    expect(r.source).toBe('TEMPLATE');
    expect(r.fallbackReason).toBe('RATE_LIMITED');
    expect(r.content.comment).toMatch(/Toán/);
  });
});
