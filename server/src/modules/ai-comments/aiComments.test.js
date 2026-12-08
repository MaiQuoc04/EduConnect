import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { academicLevel } from '../grades/grades.calc.js';
import { attendanceFlags, band, levelFacts, trend } from './facts.js';
import { subjectComment, semesterComment } from './generate.js';
import { checkSemesterComment, checkSubjectComment } from './guard.js';
import { LlmUnavailable, setFakeLlm } from './llm.js';
import { gradeNumber, payloadHash, semesterPayload, subjectPayload } from './payload.js';
import { semesterTemplate, subjectTemplate } from './template.js';

// AI-assisted comments – pure parts (no database, no Google): run with `node --test` from server/.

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
    assert.equal(band(9.0), 'EXCELLENT');
    assert.equal(band(8.9), 'VERY_GOOD');
    assert.equal(band(6.5), 'GOOD');
    assert.equal(band(4.9), 'WEAK');
    assert.equal(band(3.4), 'POOR');
    assert.equal(trend(7.5, 7.0), 'UP');
    assert.equal(trend(7.0, 7.4), 'STABLE');
    assert.equal(trend(6.0, 6.5), 'DOWN');
    assert.equal(trend(6.0, null), null);
  });

  test('Khá → Tốt names the subjects under 6.5 and how many more need 8.0 (Circular 22, Article 9)', () => {
    const scored = scoredOf([9.2, 6.2, 7.4, 8.1, 7.9, 8.0, 7.0, 6.6]);
    assert.equal(academicLevel(scored.map((s) => s.average)), 'FAIR');
    const f = levelFacts('FAIR', scored);
    assert.deepEqual(f.nextLevel.raiseTo6_5, ['Ngữ văn']);
    assert.equal(f.nextLevel.moreSubjectsAtLeast8, 3); // 9.2, 8.1, 8.0 are ≥ 8 → 3 more needed for 6
    assert.deepEqual(f.nextLevel.closestTo8, ['Hóa học', 'Tiếng Anh', 'Lịch sử']);
    assert.deepEqual(f.strengths, ['Toán']);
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
      assert.equal(academicLevel(avgs), lvl, `fixture ${avgs} should be ${lvl}`);
      const scored = scoredOf(avgs);
      const nl = levelFacts(lvl, scored).nextLevel;
      const [floor, high, raiseKey, , countKey] = thresholds[lvl];
      // Raise every "raise" subject to the floor, then the lowest-gap subjects under "high" to "high".
      const raised = scored.map((s) => ({ ...s, average: nl[raiseKey].includes(s.subject) ? floor : s.average }));
      const candidates = raised.filter((s) => s.average < high).sort((a, b) => b.average - a.average);
      for (const s of candidates.slice(0, nl[countKey])) s.average = high;
      const reached = academicLevel(raised.map((s) => s.average));
      assert.ok(['GOOD', 'FAIR', 'PASS', 'FAIL'].indexOf(reached) <= ['GOOD', 'FAIR', 'PASS', 'FAIL'].indexOf(next[lvl]),
        `${lvl}: after the named changes the level is ${reached}`);
    }
  });

  test('attendance flags (late > 3, excused > 3 days, unexcused ≥ 1 day, perfect)', () => {
    assert.deepEqual(attendanceFlags({ lateCount: 3, excusedDays: 3, unexcusedDays: 0, records: 9 }).flags, []);
    assert.deepEqual(attendanceFlags({ lateCount: 4, excusedDays: 4, unexcusedDays: 1, records: 9 }).flags,
      ['UNEXCUSED_ABSENCE', 'LATE_OVER_3', 'EXCUSED_OVER_3']);
    assert.equal(attendanceFlags({ lateCount: 0, excusedDays: 0, unexcusedDays: 0, records: 9 }).perfect, true);
    assert.equal(attendanceFlags({ lateCount: 0, excusedDays: 0, unexcusedDays: 0, records: 0 }).perfect, false);
  });
});

describe('payload (pseudonymized)', () => {
  test('no name, code, class or year leaves the server', () => {
    const fx = fixture([9.2, 6.2, 7.4, 8.1, 7.9, 8.0, 7.0, 6.6]);
    const p = semesterPayload(fx);
    const text = JSON.stringify(p);
    for (const secret of ['Nguyễn', 'Bình', 'HS0070', '11A2', '2026', '"70"', 'enrollment', 'studentId']) {
      assert.ok(!text.includes(secret), `payload contains ${secret}`);
    }
    assert.equal(p.student.gradeLevel, 11);
    assert.equal(p.academicLevel.label, 'Khá');
    assert.equal(p.subjects.find((s) => s.subject === 'Toán').trend, 'UP');
    assert.deepEqual(p.commentSubjects, [{ subject: 'Giáo dục thể chất', result: 'Đạt' }]);
  });

  test('no level yet → no payload; hash changes with the data', () => {
    const fx = fixture([9, 8, 7, 8, 9, 8, 7, 8]);
    fx.student.level = { 2: null };
    assert.equal(semesterPayload(fx), null);
    const a = semesterPayload(fixture([9, 8, 7, 8, 9, 8, 7, 8]));
    const b = semesterPayload(fixture([9, 8, 7, 8, 9, 8, 7, 7.9]));
    assert.notEqual(payloadHash(a), payloadHash(b));
    assert.equal(payloadHash(a), payloadHash(semesterPayload(fixture([9, 8, 7, 8, 9, 8, 7, 8]))));
    assert.equal(gradeNumber('Khối 12'), 12);
  });

  test('subject payload waits for every score', () => {
    const fx = fixture([7.5]);
    const per = fx.student.perSubject[0];
    const p = subjectPayload({ ...fx, subject: { subjectName: 'Toán' }, perSubject: per });
    assert.equal(p.average, 7.5);
    assert.equal(p.previousAverage, 7);
    per.bySemester[1].components[0].scores = [null];
    assert.equal(subjectPayload({ ...fx, subject: { subjectName: 'Toán' }, perSubject: per }), null);
  });
});

describe('guard', () => {
  const p = semesterPayload(fixture([9.2, 6.2, 7.4, 8.1, 7.9, 8.0, 7.0, 6.6]));
  const ok = { strengths: 'Em học tốt môn Toán (9,2).', improvements: 'Môn Ngữ văn em cần cố gắng hơn để đạt từ 6,5.', advice: 'Gia đình tiếp tục động viên em.' };

  test('a clean comment passes – "Ngữ văn" is not the banned word "ngu"', () => {
    assert.deepEqual(checkSemesterComment(ok, p), []);
  });
  test('negative labels, comparisons, exclamation marks and invented numbers are caught', () => {
    assert.ok(checkSemesterComment({ ...ok, advice: 'Em còn Lười  biếng.' }, p).some((x) => x.includes('lười')));
    assert.ok(checkSemesterComment({ ...ok, advice: 'Em đứng đầu lớp về Toán.' }, p).length);
    assert.ok(checkSemesterComment({ ...ok, advice: 'Cố lên em!' }, p).includes('có dấu chấm than'));
    assert.ok(checkSemesterComment({ ...ok, strengths: 'Môn Toán em được 9,7.' }, p).some((x) => x.includes('9,7')));
    assert.ok(checkSemesterComment({ ...ok, strengths: '' }, p).length);
    assert.deepEqual(checkSemesterComment({ ...ok, advice: 'Em có bước đột phá ở môn Toán.' }, p), []);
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
        assert.deepEqual(checkSemesterComment(semesterTemplate(payload), payload), [], JSON.stringify(semesterTemplate(payload)));
      }
      const fx = fixture(avgs);
      for (const per of fx.student.perSubject) {
        const sp = subjectPayload({ ...fx, subject: { subjectName: per.comment ? 'Giáo dục thể chất' : 'Toán' }, perSubject: per });
        if (sp) assert.deepEqual(checkSubjectComment(subjectTemplate(sp), sp), []);
      }
    }
  });
});

describe('generate (fake AI)', () => {
  after(() => setFakeLlm(null));
  const p = semesterPayload(fixture([9.2, 6.2, 7.4, 8.1, 7.9, 8.0, 7.0, 6.6]));
  const good = { strengths: 'Em học tốt môn Toán (9,2).', improvements: 'Môn Ngữ văn em cần cố gắng hơn.', advice: 'Gia đình tiếp tục động viên em.' };

  test('a good answer is used as it is', async () => {
    setFakeLlm(async () => ({ content: { ...good, extra: 'x' }, model: 'fake', usage: { inputTokens: 1, outputTokens: 1 } }));
    const r = await semesterComment(p);
    assert.equal(r.source, 'AI');
    assert.deepEqual(r.content, good);
  });
  test('a bad answer is rewritten once with the problems, then the template is used', async () => {
    const feedbacks = [];
    setFakeLlm(async ({ feedback }) => {
      feedbacks.push(feedback);
      return { content: { ...good, advice: 'Em lười quá!' }, model: 'fake', usage: null };
    });
    const r = await semesterComment(p);
    assert.equal(feedbacks.length, 2);
    assert.equal(feedbacks[0], null);
    assert.match(feedbacks[1], /lười/);
    assert.equal(r.source, 'TEMPLATE');
    assert.equal(r.fallbackReason, 'CHECK_FAILED');
  });
  test('AI unavailable (limit, no key, blocked) → template at once', async () => {
    let calls = 0;
    setFakeLlm(async () => {
      calls += 1;
      throw new LlmUnavailable('RATE_LIMITED');
    });
    const r = await subjectComment(subjectPayload({ ...fixture([7.5]), subject: { subjectName: 'Toán' }, perSubject: fixture([7.5]).student.perSubject[0] }));
    assert.equal(calls, 1);
    assert.equal(r.source, 'TEMPLATE');
    assert.equal(r.fallbackReason, 'RATE_LIMITED');
    assert.match(r.content.comment, /Toán/);
  });
});
