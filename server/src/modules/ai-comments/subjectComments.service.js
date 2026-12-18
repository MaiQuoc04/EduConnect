import { pool, withTransaction } from '../../config/db.js';
import { badRequest, forbidden, notFound } from '../../utils/AppError.js';
import {
  assertCanViewClass,
  assertCanViewStudent,
  assertSameYear,
  bookStatus,
  isAssigned,
  loadClass,
  loadSemester,
  loadSubject,
  parseId,
  teacherClassIds,
  teacherIdOf,
} from '../grades/grades.scope.js';
import { computeClass } from '../grades/results.service.js';
import { subjectComment } from './generate.js';
import { subjectPayload } from './payload.js';
import { PROMPT_VERSION } from './prompts.js';

// AI-assisted comments, level 1 – the subject teacher's comment per student (SCR-44 Grade Entry; UC-143,
// business-rules §11). Who: the teacher with a current assignment for the class +
// subject (same rule as entering grades, grades.scope.isAssigned); the class's teachers and the School Manager may read.
// A finalized grade book's comments are read only, like its scores. Suggestions are never saved as the comment:
// the teacher takes, edits and saves them.

export const SUBJECT_COMMENT_MAX = 500;
const SUGGESTIONS_PER_HOUR = 60;

async function context(params, user) {
  const semester = await loadSemester(pool, params.semesterId);
  const cls = await loadClass(pool, params.classId);
  const subject = await loadSubject(pool, params.subjectId);
  assertSameYear(cls, semester);
  const teacherId = user.activeRole === 'TEACHER' ? await teacherIdOf(pool, user.userId) : null;
  const assigned = await isAssigned(pool, teacherId, cls.classId, subject.subjectId);
  const locked = (await bookStatus(pool, cls.classId, subject.subjectId, semester.semesterId)) === 'LOCKED';
  return { semester, cls, subject, assigned, locked };
}

// Payload of every student of the class for this subject (null = scores not complete yet).
async function payloads(ctx) {
  const data = await computeClass(pool, ctx.cls);
  const semester = data.semesters.find((s) => String(s.semesterId) === String(ctx.semester.semesterId));
  const byEnrollment = new Map();
  for (const st of data.students) {
    const perSubject = st.perSubject.find((p) => String(p.subjectId) === String(ctx.subject.subjectId));
    byEnrollment.set(String(st.enrollmentId), {
      student: st,
      payload: perSubject && semester
        ? subjectPayload({ cls: ctx.cls, semester, semesters: data.semesters, subject: ctx.subject, perSubject })
        : null,
    });
  }
  return byEnrollment;
}

/** GET /grades/books/:classId/:subjectId/comments?semesterId – the comment of every student of the book. */
export async function listSubjectComments(params, user) {
  const ctx = await context(params, user);
  if (!ctx.assigned) await assertCanViewClass(pool, user, ctx.cls);
  const all = await payloads(ctx);
  const { rows } = await pool.query(
    `SELECT sc.enrollment_id AS "enrollmentId", sc.content, sc.source, sc.ai_content AS "aiContent",
            sc.updated_at AS "updatedAt"
     FROM subject_comments sc JOIN class_enrollments e ON e.enrollment_id = sc.enrollment_id
     WHERE e.class_id = $1 AND sc.subject_id = $2 AND sc.semester_id = $3 AND sc.deleted_at IS NULL`,
    [ctx.cls.classId, ctx.subject.subjectId, ctx.semester.semesterId],
  );
  const canEdit = ctx.assigned && !ctx.locked;
  return {
    canEdit,
    locked: ctx.locked,
    aiEnabled: true, // without an API key the suggestions come from the built-in template
    maxLength: SUBJECT_COMMENT_MAX,
    items: [...all.entries()].map(([enrollmentId, { student, payload }]) => {
      const row = rows.find((r) => String(r.enrollmentId) === enrollmentId);
      return {
        enrollmentId: Number(enrollmentId),
        studentCode: student.studentCode,
        fullName: student.fullName,
        status: student.status,
        content: row?.content ?? null,
        source: row?.content ? row.source : null,
        updatedAt: row?.updatedAt ?? null,
        // A suggestion needs every score of the semester (the average would still move otherwise).
        canSuggest: canEdit && student.status === 'STUDYING' && payload !== null,
      };
    }),
  };
}

/** POST /grades/books/:classId/:subjectId/comments/suggest?semesterId { enrollmentId } – a suggestion, not saved. */
export async function suggestSubjectComment(params, body, user) {
  const ctx = await context(params, user);
  if (!ctx.assigned) throw forbidden('MSG_GRADES_NOT_ASSIGNED', 'You are not assigned to this class and subject.');
  if (ctx.locked) throw badRequest('MSG_GRADES_FINALIZED', 'The grade book is finalized.');
  const enrollmentId = parseId(body?.enrollmentId, 'MSG_STUDENT_NOT_FOUND', 'Student not found.');
  const { rows: used } = await pool.query(
    `SELECT COUNT(*) AS n FROM subject_comments WHERE ai_requested_by = $1 AND ai_requested_at > NOW() - INTERVAL '1 hour'`,
    [user.userId],
  );
  if (used[0].n >= SUGGESTIONS_PER_HOUR) {
    throw badRequest('MSG_AI_RATE_LIMITED', 'Too many suggestions in the last hour.', { perHour: SUGGESTIONS_PER_HOUR });
  }
  const found = (await payloads(ctx)).get(String(enrollmentId));
  if (!found || found.student.status !== 'STUDYING') throw notFound('MSG_STUDENT_NOT_FOUND', 'Student not found.');
  if (!found.payload) throw badRequest('MSG_AI_SCORES_INCOMPLETE', 'The student does not have every score of the semester yet.');

  const result = await subjectComment(found.payload);
  await pool.query(
    `INSERT INTO subject_comments (enrollment_id, subject_id, semester_id, ai_content, prompt_version, model,
                                   ai_requested_by, ai_requested_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT (enrollment_id, subject_id, semester_id) WHERE deleted_at IS NULL
     DO UPDATE SET ai_content = EXCLUDED.ai_content, prompt_version = EXCLUDED.prompt_version, model = EXCLUDED.model,
                   ai_requested_by = EXCLUDED.ai_requested_by, ai_requested_at = NOW()`,
    [enrollmentId, ctx.subject.subjectId, ctx.semester.semesterId, result.content.comment, PROMPT_VERSION,
      result.source === 'AI' ? result.model : null, user.userId],
  );
  return { enrollmentId, suggestion: result.content.comment, source: result.source };
}

/**
 * PUT /grades/books/:classId/:subjectId/comments?semesterId
 * { comments: [{ enrollmentId, content, fromSuggestion }] } – save typed / taken comments; empty content clears.
 */
export async function saveSubjectComments(params, body, user) {
  const ctx = await context(params, user);
  if (!ctx.assigned) throw forbidden('MSG_GRADES_NOT_ASSIGNED', 'You are not assigned to this class and subject.');
  if (ctx.locked) throw badRequest('MSG_GRADES_FINALIZED', 'The grade book is finalized.');
  const list = Array.isArray(body?.comments) ? body.comments : null;
  if (!list?.length || list.length > 100) throw badRequest('MSG_VALIDATION', 'comments must be a list of 1 to 100 items.');
  const items = list.map((c) => {
    const enrollmentId = parseId(c?.enrollmentId, 'MSG_STUDENT_NOT_FOUND', 'Student not found.');
    if (c.content !== null && c.content !== undefined && typeof c.content !== 'string') {
      throw badRequest('MSG_VALIDATION', 'content must be text.');
    }
    const content = (c.content ?? '').trim();
    if ([...content].length > SUBJECT_COMMENT_MAX) {
      throw badRequest('MSG_COMMENT_TOO_LONG', 'The comment is too long.', { max: SUBJECT_COMMENT_MAX });
    }
    return { enrollmentId, content: content || null, fromSuggestion: c.fromSuggestion === true };
  });

  return withTransaction(async (client) => {
    const { rows: enrollments } = await client.query(
      `SELECT enrollment_id FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING' AND enrollment_id = ANY($2::bigint[])`,
      [ctx.cls.classId, items.map((i) => i.enrollmentId)],
    );
    const studying = new Set(enrollments.map((r) => String(r.enrollment_id)));
    if (items.some((i) => !studying.has(String(i.enrollmentId)))) throw notFound('MSG_STUDENT_NOT_FOUND', 'Student not found.');

    let changed = 0;
    for (const item of items) {
      const { rows: [old] } = await client.query(
        `SELECT subject_comment_id AS id, content, ai_content AS "aiContent", model FROM subject_comments
         WHERE enrollment_id = $1 AND subject_id = $2 AND semester_id = $3 AND deleted_at IS NULL FOR UPDATE`,
        [item.enrollmentId, ctx.subject.subjectId, ctx.semester.semesterId],
      );
      if ((old?.content ?? null) === item.content) continue;
      // Where the saved text started from: the last suggestion (AI or template) or the teacher's own words.
      const fromSuggestion = item.content && old?.aiContent && (item.fromSuggestion || item.content === old.aiContent);
      const source = !item.content ? null : fromSuggestion ? (old.model ? 'AI' : 'TEMPLATE') : 'MANUAL';
      const { rows: [saved] } = await client.query(
        `INSERT INTO subject_comments (enrollment_id, subject_id, semester_id, content, source, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())
         ON CONFLICT (enrollment_id, subject_id, semester_id) WHERE deleted_at IS NULL
         DO UPDATE SET content = EXCLUDED.content, source = EXCLUDED.source, updated_by = EXCLUDED.updated_by, updated_at = NOW()
         RETURNING subject_comment_id AS id`,
        [item.enrollmentId, ctx.subject.subjectId, ctx.semester.semesterId, item.content, source, user.userId],
      );
      await client.query(
        `INSERT INTO comment_histories (comment_kind, comment_id, action, old_content, new_content, changed_by)
         VALUES ('SUBJECT', $1, 'EDITED', $2, $3, $4)`,
        [saved.id, JSON.stringify(old?.content ?? null), JSON.stringify(item.content), user.userId],
      );
      changed += 1;
    }
    return { changed };
  });
}

/**
 * GET /grades/students/:studentId/subject-comments?schoolYearId – the subject comments SAVED for one student that
 * school year, every subject (SCR-47 opened by a teacher or the School Manager; read only). Teachers read the comments
 * of the classes they teach or are homeroom teacher of; never students or parents (business-rules §11). Suggestions
 * the teacher has not saved (ai_content) are not returned. finalized = the comment can no longer change.
 */
export async function studentSubjectComments(studentIdParam, query, user) {
  if (!['TEACHER', 'SCHOOL_MANAGER'].includes(user.activeRole)) throw forbidden();
  const studentId = parseId(studentIdParam, 'MSG_STUDENT_NOT_FOUND', 'Student not found.');
  const yearId = parseId(query.schoolYearId, 'NOT_FOUND', 'School year not found.');
  await assertCanViewStudent(pool, user, studentId, yearId);
  // A student who changed class has one enrollment per class: a teacher reads only those of their own classes.
  const classIds =
    user.activeRole === 'TEACHER' ? await teacherClassIds(pool, await teacherIdOf(pool, user.userId), yearId) : null;
  const { rows } = await pool.query(
    `SELECT sc.subject_comment_id AS "subjectCommentId", se.semester_id AS "semesterId", se.semester_no AS "semesterNo",
            cl.class_name AS "className", sb.subject_id AS "subjectId", sb.subject_name AS "subjectName", sc.content,
            u.full_name AS "teacherName", sc.updated_at AS "updatedAt",
            COALESCE(gl.status = 'LOCKED', FALSE) AS "finalized"
     FROM subject_comments sc
     JOIN class_enrollments e ON e.enrollment_id = sc.enrollment_id
     JOIN classes cl ON cl.class_id = e.class_id
     JOIN semesters se ON se.semester_id = sc.semester_id
     JOIN subjects sb ON sb.subject_id = sc.subject_id
     LEFT JOIN users u ON u.user_id = sc.updated_by
     LEFT JOIN grade_locks gl
       ON gl.class_id = e.class_id AND gl.subject_id = sc.subject_id AND gl.semester_id = sc.semester_id
     WHERE e.student_id = $1 AND cl.school_year_id = $2 AND cl.deleted_at IS NULL AND sc.deleted_at IS NULL
       AND sc.content IS NOT NULL AND ($3::bigint[] IS NULL OR e.class_id = ANY($3::bigint[]))
     ORDER BY se.semester_no, sb.subject_name, cl.class_name`,
    [studentId, yearId, classIds],
  );
  return { items: rows };
}
