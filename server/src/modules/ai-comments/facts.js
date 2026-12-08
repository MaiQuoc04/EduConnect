import { roundScore, toNumber } from '../grades/grades.calc.js';

// AI-assisted comments (proposal, AI_semester_comment_plan.md §3.2): every number and every conclusion a comment may
// state is computed HERE from the rounded subject averages of FE-11 (grades.calc.js). The AI only puts them into words;
// it never decides a level, an average or which subject is weak.

export const LEVEL_LABELS = { GOOD: 'Tốt', FAIR: 'Khá', PASS: 'Đạt', FAIL: 'Chưa đạt' };

// ASSUMPTION (08/12/2026, to confirm with Quoc): score bands for the prompt only – never shown to families as words
// ("Yếu" / "Kém" are negative labels, against the tone rules). Circular 22 itself has no such scale.
export function band(average) {
  const v = toNumber(average);
  if (v === null) return null;
  if (v >= 9.0) return 'EXCELLENT';
  if (v >= 8.0) return 'VERY_GOOD';
  if (v >= 6.5) return 'GOOD';
  if (v >= 5.0) return 'AVERAGE';
  if (v >= 3.5) return 'WEAK';
  return 'POOR';
}

// Semester 2 compared with semester 1 (component names are free text, so mid-term vs final cannot be told apart).
export function trend(current, previous) {
  const a = toNumber(current);
  const b = toNumber(previous);
  if (a === null || b === null) return null;
  const diff = roundScore(a - b);
  if (diff >= 0.5) return 'UP';
  if (diff <= -0.5) return 'DOWN';
  return 'STABLE';
}

const names = (list) => list.map((s) => s.subject);
const lowestFirst = (a, b) => a.average - b.average || a.subject.localeCompare(b.subject, 'vi');
const highestFirst = (a, b) => b.average - a.average || a.subject.localeCompare(b.subject, 'vi');

/**
 * What the student would need for the next level (Circular 22, Article 9 – business-rules §11 "No overall average"):
 *   Tốt  = every subject ≥ 6.5, at least 6 subjects ≥ 8.0, every comment subject Đạt
 *   Khá  = every subject ≥ 5.0, at least 6 subjects ≥ 6.5, every comment subject Đạt
 *   Đạt  = at least 6 subjects ≥ 5.0, none below 3.5, at most one comment subject Chưa đạt
 * "At least 6" means all of them with fewer than 6 scored subjects (same ASSUMPTION as grades.calc.js).
 * @param {'GOOD'|'FAIR'|'PASS'|'FAIL'} level
 * @param {{subject: string, average: number}[]} scored rounded semester averages
 * @param {{subject: string, result: 'PASS'|'FAIL'}[]} commented
 */
export function levelFacts(level, scored, commented = []) {
  const need = Math.min(6, scored.length);
  const below = (min) => names(scored.filter((s) => s.average < min).sort(lowestFirst));
  const atLeast = (min) => scored.filter((s) => s.average >= min).length;
  const between = (lo, hi) => names(scored.filter((s) => s.average >= lo && s.average < hi).sort(highestFirst));
  const failedComment = names(commented.filter((c) => c.result === 'FAIL'));
  const strengths = names(scored.filter((s) => s.average >= 9.0).sort(highestFirst));
  const good = names(scored.filter((s) => s.average >= 8.0 && s.average < 9.0).sort(highestFirst));

  switch (level) {
    case 'GOOD':
      return { strengths, goodSubjects: good, nextLevel: null };
    case 'FAIR':
      return {
        strengths,
        goodSubjects: good,
        nextLevel: {
          target: 'Tốt',
          raiseTo6_5: below(6.5),
          moreSubjectsAtLeast8: Math.max(0, need - atLeast(8.0)),
          closestTo8: between(6.5, 8.0).slice(0, 3),
          commentSubjectsToPass: failedComment,
        },
      };
    case 'PASS':
      return {
        strengths,
        goodSubjects: good,
        nextLevel: {
          target: 'Khá',
          raiseTo5: below(5.0),
          moreSubjectsAtLeast6_5: Math.max(0, need - atLeast(6.5)),
          closestTo6_5: between(5.0, 6.5).slice(0, 3),
          commentSubjectsToPass: failedComment,
        },
      };
    case 'FAIL':
      return {
        strengths,
        goodSubjects: good,
        nextLevel: {
          target: 'Đạt',
          raiseTo3_5: below(3.5),
          moreSubjectsAtLeast5: Math.max(0, need - atLeast(5.0)),
          closestTo5: between(3.5, 5.0).slice(0, 3),
          commentSubjectsToPass: failedComment.length > 1 ? failedComment : [],
        },
      };
    default:
      return null;
  }
}

/**
 * Attendance flags of the plan (§II.3 of the request): late > 3 times or excused absence > 3 days → reminder about
 * punctuality; unexcused absence ≥ 1 day → serious reminder; nothing missed → praise.
 * ASSUMPTION (08/12/2026, to confirm with Quoc): attendance is per period; a "day" (buổi) = a date with at least one
 * absent period of that kind. Late counts periods.
 */
export function attendanceFlags({ lateCount, excusedDays, unexcusedDays, records }) {
  const flags = [];
  if (unexcusedDays >= 1) flags.push('UNEXCUSED_ABSENCE');
  if (lateCount > 3) flags.push('LATE_OVER_3');
  if (excusedDays > 3) flags.push('EXCUSED_OVER_3');
  const perfect = records > 0 && lateCount === 0 && excusedDays === 0 && unexcusedDays === 0;
  return { lateCount, excusedDays, unexcusedDays, perfect, flags };
}

// Attendance of many enrollments in one semester, by enrollment id. Notes are never read (they may hold health
// reasons – sensitive data, business-rules / Decree 13).
export async function attendanceOf(db, enrollmentIds, semester) {
  const out = new Map(enrollmentIds.map((id) => [String(id), attendanceFlags({ lateCount: 0, excusedDays: 0, unexcusedDays: 0, records: 0 })]));
  if (!enrollmentIds.length) return out;
  const { rows } = await db.query(
    `SELECT a.enrollment_id AS "enrollmentId",
            COUNT(*) FILTER (WHERE a.status = 'LATE')::int AS "lateCount",
            COUNT(DISTINCT ts.date) FILTER (WHERE a.status = 'ABSENT_EXCUSED')::int AS "excusedDays",
            COUNT(DISTINCT ts.date) FILTER (WHERE a.status = 'ABSENT_UNEXCUSED')::int AS "unexcusedDays",
            COUNT(*)::int AS records
     FROM attendances a
     JOIN timetable_slots ts ON ts.timetable_slot_id = a.timetable_slot_id
     WHERE a.enrollment_id = ANY($1::bigint[]) AND ts.date BETWEEN $2::date AND $3::date
     GROUP BY a.enrollment_id`,
    [enrollmentIds, semester.startDate, semester.endDate],
  );
  for (const r of rows) out.set(String(r.enrollmentId), attendanceFlags(r));
  return out;
}
