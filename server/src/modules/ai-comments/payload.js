import crypto from 'node:crypto';
import { roundScore, toNumber } from '../grades/grades.calc.js';
import { band, levelFacts, LEVEL_LABELS, trend } from './facts.js';
import { PROMPT_VERSION } from './prompts.js';

// AI-assisted comments – what is sent to the AI (proposal, AI_semester_comment_plan.md §3.1 and Phase 6).
// Pseudonymized by construction: every payload is built field by field from an ALLOW-LIST (never by spreading a
// student / class object), so no name, student code, birth date, class name, teacher name or attendance note can slip
// in. Subject names, scores, the academic level and attendance counts are the minimum needed to write a comment.
// No free text typed by people is sent (GEMINI_TIER=free: Google may use what is sent to improve its products).

const RESULT_LABELS = { PASS: 'Đạt', FAIL: 'Chưa đạt' };

// "Khối 10" / "10" -> 10 (null when the name has no number).
export function gradeNumber(gradeLevelName) {
  const m = /\d+/.exec(String(gradeLevelName ?? ''));
  return m ? Number(m[0]) : null;
}

const semesterOf = (perSubject, semesterId) => perSubject.bySemester.find((b) => String(b.semesterId) === String(semesterId));

/**
 * Semester comment payload of one student (homeroom teacher, level 2).
 * @param {object} args
 * @param {object} args.cls        loadClass() row (only gradeLevelName is read)
 * @param {object} args.semester   { semesterId, semesterNo }
 * @param {object[]} args.semesters every semester of the year (computeClass)
 * @param {object[]} args.subjects  computeClass subjects
 * @param {object} args.student     one computeClass student
 * @param {object} args.attendance  attendanceFlags() result
 * @returns {object|null} null while the student has no level for the semester (a subject without a result)
 */
export function semesterPayload({ cls, semester, semesters, subjects, student, attendance }) {
  const level = student.level?.[semester.semesterId] ?? null;
  if (!level) return null;
  const previous = semesters.find((s) => s.semesterNo === semester.semesterNo - 1) ?? null;
  const scored = [];
  const commented = [];
  for (const sub of subjects) {
    const p = student.perSubject.find((x) => String(x.subjectId) === String(sub.subjectId));
    if (!p) continue;
    const now = semesterOf(p, semester.semesterId);
    if (p.comment) {
      if (now?.result) commented.push({ subject: sub.subjectName, result: now.result });
      continue;
    }
    const average = toNumber(now?.average);
    if (average === null) continue;
    const before = previous ? toNumber(semesterOf(p, previous.semesterId)?.average) : null;
    scored.push({
      subject: sub.subjectName,
      average: roundScore(average),
      band: band(average),
      ...(before !== null ? { previousAverage: roundScore(before), trend: trend(average, before) } : {}),
    });
  }
  return {
    student: { gradeLevel: gradeNumber(cls.gradeLevelName), pronoun: 'em' },
    period: { semester: semester.semesterNo },
    academicLevel: { code: level, label: LEVEL_LABELS[level] },
    subjects: scored,
    commentSubjects: commented.map((c) => ({ subject: c.subject, result: RESULT_LABELS[c.result] })),
    facts: {
      ...levelFacts(level, scored, commented),
      decliningSubjects: scored.filter((s) => s.trend === 'DOWN').map((s) => s.subject),
      improvingSubjects: scored.filter((s) => s.trend === 'UP').map((s) => s.subject),
    },
    attendance: {
      lateCount: attendance.lateCount,
      excusedDays: attendance.excusedDays,
      unexcusedDays: attendance.unexcusedDays,
      perfect: attendance.perfect,
      flags: [...attendance.flags],
    },
  };
}

/**
 * Subject comment payload of one student (subject teacher, level 1). null until every score slot of the semester is
 * filled (the average would still move).
 */
export function subjectPayload({ cls, semester, semesters, subject, perSubject }) {
  const now = semesterOf(perSubject, semester.semesterId);
  if (!now?.components?.length) return null;
  if (now.components.some((c) => c.scores.some((v) => v === null || v === undefined))) return null;
  const previous = semesters.find((s) => s.semesterNo === semester.semesterNo - 1) ?? null;
  const base = {
    student: { gradeLevel: gradeNumber(cls.gradeLevelName), pronoun: 'em' },
    period: { semester: semester.semesterNo },
    subject: subject.subjectName,
  };
  if (perSubject.comment) {
    return {
      ...base,
      assessment: 'COMMENT',
      components: now.components.map((c) => ({ name: c.name, results: c.scores.map((r) => RESULT_LABELS[r] ?? null) })),
      result: RESULT_LABELS[now.result] ?? null,
    };
  }
  const average = roundScore(toNumber(now.average));
  const before = previous ? toNumber(semesterOf(perSubject, previous.semesterId)?.average) : null;
  return {
    ...base,
    assessment: 'SCORE',
    components: now.components.map((c) => ({ name: c.name, scores: c.scores.map((v) => toNumber(v)) })),
    average,
    band: band(average),
    ...(before !== null ? { previousAverage: roundScore(before), trend: trend(average, before) } : {}),
  };
}

// Stable hash of a payload and the prompt version: equal hash = same data, the comment needs no rewrite.
export function payloadHash(payload) {
  return crypto.createHash('sha256').update(`${PROMPT_VERSION}:${JSON.stringify(payload)}`).digest('hex');
}

// Every number a comment may quote: averages, previous averages, attendance counts, component scores, and the
// thresholds of Circular 22 the facts are expressed in (3,5 / 5,0 / 6,5 / 8,0 / 9,0).
export function allowedNumbers(payload) {
  const nums = [3.5, 5, 6.5, 8, 9];
  for (const s of payload.subjects ?? []) nums.push(s.average, s.previousAverage);
  if (payload.attendance) nums.push(payload.attendance.lateCount, payload.attendance.excusedDays, payload.attendance.unexcusedDays);
  if (payload.average !== undefined) nums.push(payload.average, payload.previousAverage);
  for (const c of payload.components ?? []) nums.push(...(c.scores ?? []));
  if (payload.period) nums.push(payload.period.semester);
  if (payload.student?.gradeLevel) nums.push(payload.student.gradeLevel);
  return new Set(nums.filter((n) => typeof n === 'number' && Number.isFinite(n)).map((n) => roundScore(n)));
}
