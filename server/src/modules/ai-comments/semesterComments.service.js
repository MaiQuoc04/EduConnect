import { pool, withTransaction } from '../../config/db.js';
import { badRequest, forbidden, notFound } from '../../utils/AppError.js';
import { logActivity } from '../../utils/activityLog.js';
import {
  assertCanViewClass,
  assertCanViewStudent,
  assertSameYear,
  conflict,
  loadClass,
  loadSemester,
  parseId,
  teacherIdOf,
} from '../grades/grades.scope.js';
import { computeClass } from '../grades/results.service.js';
import { attendanceOf } from './facts.js';
import { payloadHash, semesterPayload } from './payload.js';
import { SEMESTER_KEYS } from './prompts.js';
import { wakeWorker } from './worker.js';

// AI-assisted comments, level 2 – the homeroom teacher's semester comment per student (SCR-94 "Nhận xét học kỳ",
// UC-144; the family's view on SCR-47 is UC-145; business-rules §11).
// Who: the CURRENT homeroom teacher of the class (classes.homeroom_teacher_id) writes, generates, approves and sends;
// the School Manager reads; students / parents read only what was SENT (PUBLISHED). System Admin: never (routes).
// Generation needs every grade book of the semester finalized: the comment then states the same results the family
// sees (students / parents see finalized books only, business-rules §11).

export const PART_MAX = 400;

async function context(classIdParam, semesterIdParam, user) {
  const cls = await loadClass(pool, classIdParam);
  const semester = await loadSemester(pool, semesterIdParam);
  assertSameYear(cls, semester);
  const teacherId = user.activeRole === 'TEACHER' ? await teacherIdOf(pool, user.userId) : null;
  const homeroom = teacherId !== null && String(cls.homeroomTeacherId) === String(teacherId);
  return { cls, semester, homeroom };
}

function assertHomeroom(ctx) {
  if (!ctx.homeroom) throw forbidden('MSG_NOT_HOMEROOM', 'Only the homeroom teacher of the class can do this.');
}

// Payload per studying enrollment (null = no level yet) and whether every book of the semester is finalized.
async function classPayloads(ctx) {
  const data = await computeClass(pool, ctx.cls, { finalizedOnly: true });
  const semester = data.semesters.find((s) => String(s.semesterId) === String(ctx.semester.semesterId));
  const studying = data.students.filter((s) => s.status === 'STUDYING');
  const attendance = await attendanceOf(pool, studying.map((s) => s.enrollmentId), ctx.semester);
  const byEnrollment = new Map();
  for (const st of studying) {
    const payload = semesterPayload({
      cls: ctx.cls,
      semester,
      semesters: data.semesters,
      subjects: data.subjects,
      student: st,
      attendance: attendance.get(String(st.enrollmentId)),
    });
    byEnrollment.set(String(st.enrollmentId), { student: st, payload });
  }
  // Ready = every subject the class studies has its book of the semester finalized (LOCKED, or UNLOCKED = under a
  // correction, whose finalized scores families still see). computeClass's "provisional" cannot tell: with
  // finalizedOnly a book never finalized is simply left out.
  const { rows: locks } = await pool.query(
    `SELECT subject_id FROM grade_locks WHERE class_id = $1 AND semester_id = $2 AND status IN ('LOCKED', 'UNLOCKED')`,
    [ctx.cls.classId, ctx.semester.semesterId],
  );
  const finalized = new Set(locks.map((l) => String(l.subject_id)));
  const notFinalized = data.subjects.filter((s) => !finalized.has(String(s.subjectId))).map((s) => s.subjectName);
  return { byEnrollment, ready: data.subjects.length > 0 && !notFinalized.length, notFinalized };
}

const COMMENT_COLUMNS = `c.comment_id AS "commentId", c.enrollment_id AS "enrollmentId", c.status, c.source, c.content,
  c.generation_status AS "generationStatus", c.input_hash AS "inputHash", c.updated_at AS "updatedAt",
  c.approved_at AS "approvedAt", c.published_at AS "publishedAt"`;

async function commentsOfClass(db, classId, semesterId) {
  const { rows } = await db.query(
    `SELECT ${COMMENT_COLUMNS}
     FROM student_semester_comments c JOIN class_enrollments e ON e.enrollment_id = c.enrollment_id
     WHERE e.class_id = $1 AND c.semester_id = $2 AND c.deleted_at IS NULL`,
    [classId, semesterId],
  );
  return rows;
}

async function runningJob(db, classId, semesterId) {
  const { rows } = await db.query(
    `SELECT job_id AS "jobId", status, total_count AS total, done_count AS done, failed_count AS failed
     FROM ai_comment_jobs WHERE class_id = $1 AND semester_id = $2 AND status = 'RUNNING'`,
    [classId, semesterId],
  );
  return rows[0] ?? null;
}

/**
 * GET /grades/semester-comments/classes?schoolYearId – the classes whose semester comments this user may open:
 * a teacher's homeroom classes of the year, every class for the School Manager.
 */
export async function commentClasses(query, user) {
  const yearId = parseId(query.schoolYearId, 'NOT_FOUND', 'School year not found.');
  const teacherId = user.activeRole === 'TEACHER' ? await teacherIdOf(pool, user.userId) : null;
  if (user.activeRole === 'TEACHER' && !teacherId) return { items: [] };
  const { rows } = await pool.query(
    `SELECT c.class_id AS "classId", c.class_name AS "className", g.grade_level_name AS "gradeLevelName"
     FROM classes c JOIN grade_levels g ON g.grade_level_id = c.grade_level_id
     WHERE c.deleted_at IS NULL AND c.school_year_id = $1 AND ($2::bigint IS NULL OR c.homeroom_teacher_id = $2)
     ORDER BY g.grade_level_name, c.class_name`,
    [yearId, teacherId],
  );
  return { items: rows };
}

/** GET /grades/classes/:classId/semester-comments?semesterId – the class's comments (homeroom teacher, SM). */
export async function listClassComments(classIdParam, query, user) {
  const ctx = await context(classIdParam, query.semesterId, user);
  if (!ctx.homeroom) {
    if (user.activeRole !== 'SCHOOL_MANAGER') throw forbidden('MSG_NOT_HOMEROOM', 'Only the homeroom teacher of the class can do this.');
    await assertCanViewClass(pool, user, ctx.cls);
  }
  const { byEnrollment, ready, notFinalized } = await classPayloads(ctx);
  const rows = await commentsOfClass(pool, ctx.cls.classId, ctx.semester.semesterId);
  return {
    class: { classId: ctx.cls.classId, className: ctx.cls.className, yearName: ctx.cls.yearName },
    semester: { semesterId: ctx.semester.semesterId, semesterNo: ctx.semester.semesterNo },
    canEdit: ctx.homeroom,
    ready, // every grade book of the semester finalized
    notFinalized, // subjects whose book of the semester is not finalized yet
    job: await runningJob(pool, ctx.cls.classId, ctx.semester.semesterId),
    maxLength: PART_MAX,
    items: [...byEnrollment.entries()].map(([enrollmentId, { student, payload }]) => {
      const row = rows.find((r) => String(r.enrollmentId) === enrollmentId);
      return {
        enrollmentId: Number(enrollmentId),
        studentId: student.studentId,
        studentCode: student.studentCode,
        fullName: student.fullName,
        level: student.level[ctx.semester.semesterId] ?? null,
        hasData: payload !== null,
        comment: row
          ? {
              commentId: row.commentId,
              status: row.status,
              source: row.source,
              content: row.content,
              generationStatus: row.generationStatus,
              updatedAt: row.updatedAt,
              publishedAt: row.publishedAt,
              // Grades or attendance changed after the text was written (e.g. the School Manager unlocked a book).
              stale: Boolean(row.inputHash && payload && row.inputHash !== payloadHash(payload)),
            }
          : null,
      };
    }),
  };
}

/**
 * POST /grades/classes/:classId/semester-comments/generate { semesterId, enrollmentIds? } → 202 { jobId, total }
 * Without enrollmentIds: every studying student who has no comment yet (or whose generation failed). With them: those
 * students again (a sent comment is skipped – edit it instead).
 */
export async function startGeneration(classIdParam, body, user) {
  const ctx = await context(classIdParam, body?.semesterId, user);
  assertHomeroom(ctx);
  const { byEnrollment, ready, notFinalized } = await classPayloads(ctx);
  if (!ready) throw badRequest('MSG_BOOKS_NOT_FINALIZED', 'Every grade book of the semester must be finalized first.', { subjects: notFinalized });
  const chosen = Array.isArray(body?.enrollmentIds)
    ? new Set(body.enrollmentIds.map((id) => String(parseId(id, 'MSG_STUDENT_NOT_FOUND', 'Student not found.'))))
    : null;
  if (chosen && [...chosen].some((id) => !byEnrollment.has(id))) throw notFound('MSG_STUDENT_NOT_FOUND', 'Student not found.');

  // No daily limit on generations (lead, 19/12/2026); only one running job per class × semester (MSG_AI_JOB_RUNNING).

  const result = await withTransaction(async (client) => {
    const existing = await commentsOfClass(client, ctx.cls.classId, ctx.semester.semesterId);
    const targets = [...byEnrollment.entries()].filter(([id, { payload }]) => {
      if (!payload) return false;
      const row = existing.find((r) => String(r.enrollmentId) === id);
      if (chosen) return chosen.has(id) && row?.status !== 'PUBLISHED';
      return !row || row.generationStatus === 'FAILED';
    });
    if (!targets.length) return { jobId: null, total: 0 };

    let jobId;
    try {
      ({ rows: [{ jobId }] } = await client.query(
        `INSERT INTO ai_comment_jobs (class_id, semester_id, requested_by, total_count)
         VALUES ($1, $2, $3, $4) RETURNING job_id AS "jobId"`,
        [ctx.cls.classId, ctx.semester.semesterId, user.userId, targets.length],
      ));
    } catch (err) {
      if (err.code === '23505') throw conflict('MSG_AI_JOB_RUNNING', 'Comments are already being generated for this class.');
      throw err;
    }
    for (const [enrollmentId, { payload }] of targets) {
      await client.query(
        `INSERT INTO student_semester_comments (enrollment_id, semester_id, job_id, generation_status, input_snapshot,
                                                input_hash, status)
         VALUES ($1, $2, $3, 'QUEUED', $4, $5, 'DRAFT')
         ON CONFLICT (enrollment_id, semester_id) WHERE deleted_at IS NULL
         DO UPDATE SET job_id = EXCLUDED.job_id, generation_status = 'QUEUED', generation_error = NULL,
                       input_snapshot = EXCLUDED.input_snapshot, input_hash = EXCLUDED.input_hash, updated_at = NOW()`,
        [enrollmentId, ctx.semester.semesterId, jobId, JSON.stringify(payload), payloadHash(payload)],
      );
    }
    return { jobId, total: targets.length };
  });
  if (result.jobId) wakeWorker();
  return result;
}

/** GET /grades/ai-comment-jobs/:jobId – progress, for the teacher who started it (fallback when the socket drops). */
export async function getJob(jobIdParam, user) {
  const jobId = parseId(jobIdParam);
  const { rows } = await pool.query(
    `SELECT job_id AS "jobId", class_id AS "classId", semester_id AS "semesterId", status, total_count AS total,
            done_count AS done, failed_count AS failed
     FROM ai_comment_jobs WHERE job_id = $1 AND requested_by = $2`,
    [jobId, user.userId],
  );
  if (!rows[0]) throw notFound();
  return rows[0];
}

function readContent(raw) {
  if (!raw || typeof raw !== 'object') throw badRequest('MSG_VALIDATION', 'content is required.');
  const content = {};
  for (const key of SEMESTER_KEYS) {
    const value = raw[key] ?? '';
    if (typeof value !== 'string') throw badRequest('MSG_VALIDATION', `${key} must be text.`);
    content[key] = value.trim();
    if ([...content[key]].length > PART_MAX) throw badRequest('MSG_COMMENT_TOO_LONG', 'The comment is too long.', { max: PART_MAX });
  }
  if (!SEMESTER_KEYS.some((k) => content[k])) throw badRequest('MSG_COMMENT_EMPTY', 'The comment is empty.');
  return content;
}

const sameContent = (a, b) => SEMESTER_KEYS.every((k) => (a?.[k] ?? '') === (b?.[k] ?? ''));

/**
 * PUT /grades/classes/:classId/semester-comments/:enrollmentId { semesterId, content, approve, updatedAt }
 * Saves the homeroom teacher's text (creates it when written by hand) and, with approve: true, approves it.
 * Changing a sent comment takes it back to draft: it must be sent again.
 * ASSUMPTION (08/12/2026, to confirm): the student / parents stop seeing it until it is sent again.
 */
export async function saveComment(classIdParam, enrollmentIdParam, body, user) {
  const ctx = await context(classIdParam, body?.semesterId, user);
  assertHomeroom(ctx);
  const enrollmentId = parseId(enrollmentIdParam, 'MSG_STUDENT_NOT_FOUND', 'Student not found.');
  const content = readContent(body?.content);
  const approve = body?.approve === true;
  // Writing by hand has the same condition as generating: every grade book of the semester finalized.
  const { ready, notFinalized } = await classPayloads(ctx);
  if (!ready) throw badRequest('MSG_BOOKS_NOT_FINALIZED', 'Every grade book of the semester must be finalized first.', { subjects: notFinalized });

  return withTransaction(async (client) => {
    const { rows: enr } = await client.query(
      `SELECT 1 FROM class_enrollments WHERE enrollment_id = $1 AND class_id = $2 AND status = 'STUDYING'`,
      [enrollmentId, ctx.cls.classId],
    );
    if (!enr.length) throw notFound('MSG_STUDENT_NOT_FOUND', 'Student not found.');
    const { rows: [old] } = await client.query(
      `SELECT comment_id AS "commentId", content, status, generation_status AS "generationStatus",
              updated_at AS "updatedAt"
       FROM student_semester_comments WHERE enrollment_id = $1 AND semester_id = $2 AND deleted_at IS NULL FOR UPDATE`,
      [enrollmentId, ctx.semester.semesterId],
    );
    if (old && ['QUEUED', 'RUNNING'].includes(old.generationStatus)) {
      throw conflict('MSG_AI_JOB_RUNNING', 'This comment is being generated.');
    }
    // Optimistic lock: the screen sends the updatedAt it showed; someone (another tab) saved since → reload.
    if (old && (body?.updatedAt ?? null) !== (old.updatedAt ?? null)) {
      throw conflict('MSG_COMMENT_CHANGED', 'The comment was changed since it was opened.');
    }
    const changed = !sameContent(old?.content, content);
    if (old && !changed && !(approve && old.status === 'DRAFT')) return { commentId: old.commentId, status: old.status, updatedAt: old.updatedAt };

    const status = approve ? 'APPROVED' : changed ? 'DRAFT' : old.status;
    let row;
    if (old) {
      ({ rows: [row] } = await client.query(
        `UPDATE student_semester_comments
         SET content = $2, status = $3::varchar, updated_by = $4::bigint, updated_at = NOW(),
             source = COALESCE(source, 'MANUAL'), -- where the text started from (AI / TEMPLATE / MANUAL)
             approved_by = CASE WHEN $3::varchar = 'APPROVED' THEN $4::bigint ELSE NULL END,
             approved_at = CASE WHEN $3::varchar = 'APPROVED' THEN NOW() ELSE NULL END,
             published_at = CASE WHEN $3::varchar = 'PUBLISHED' THEN published_at ELSE NULL END,
             published_by = CASE WHEN $3::varchar = 'PUBLISHED' THEN published_by ELSE NULL END
         WHERE comment_id = $1
         RETURNING comment_id AS "commentId", status, updated_at AS "updatedAt"`,
        [old.commentId, JSON.stringify(content), status, user.userId],
      ));
    } else {
      ({ rows: [row] } = await client.query(
        `INSERT INTO student_semester_comments (enrollment_id, semester_id, content, source, status, updated_by, updated_at,
                                                approved_by, approved_at)
         VALUES ($1, $2, $3, 'MANUAL', $4::varchar, $5::bigint, NOW(), CASE WHEN $4::varchar = 'APPROVED' THEN $5::bigint END,
                 CASE WHEN $4::varchar = 'APPROVED' THEN NOW() END)
         RETURNING comment_id AS "commentId", status, updated_at AS "updatedAt"`,
        [enrollmentId, ctx.semester.semesterId, JSON.stringify(content), status, user.userId],
      ));
    }
    if (changed) {
      await client.query(
        `INSERT INTO comment_histories (comment_kind, comment_id, action, old_content, new_content, old_status, new_status, changed_by)
         VALUES ('SEMESTER', $1, 'EDITED', $2, $3, $4, $5, $6)`,
        [row.commentId, JSON.stringify(old?.content ?? null), JSON.stringify(content), old?.status ?? null, status, user.userId],
      );
    }
    if (approve) {
      await client.query(
        `INSERT INTO comment_histories (comment_kind, comment_id, action, old_status, new_status, changed_by)
         VALUES ('SEMESTER', $1, 'APPROVED', $2, 'APPROVED', $3)`,
        [row.commentId, changed ? 'DRAFT' : (old?.status ?? null), user.userId],
      );
    }
    return row;
  });
}

/**
 * POST /grades/classes/:classId/semester-comments/publish { semesterId, enrollmentIds } – sends comments not yet sent:
 * one personal notification (type GRADE) to the student and each linked parent (active accounts), like FE-12.
 * Lead decision 19/12/2026: no separate approval step – the homeroom teacher sends a draft directly (sending it is the
 * approval, so approved_by / approved_at are set at send time). APPROVED rows written before that are still sendable.
 */
export async function publishComments(classIdParam, body, user, ip) {
  const ctx = await context(classIdParam, body?.semesterId, user);
  assertHomeroom(ctx);
  const ids = Array.isArray(body?.enrollmentIds) ? body.enrollmentIds.map((id) => parseId(id, 'MSG_STUDENT_NOT_FOUND', 'Student not found.')) : [];
  if (!ids.length || ids.length > 60) throw badRequest('MSG_VALIDATION', 'enrollmentIds must be a list of 1 to 60 students.');

  const sent = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT c.comment_id AS "commentId", c.status, c.content, c.generation_status AS "generationStatus",
              e.student_id AS "studentId", u.full_name AS "fullName"
       FROM student_semester_comments c
       JOIN class_enrollments e ON e.enrollment_id = c.enrollment_id
       JOIN students s ON s.student_id = e.student_id JOIN users u ON u.user_id = s.user_id
       WHERE c.enrollment_id = ANY($1::bigint[]) AND c.semester_id = $2 AND e.class_id = $3 AND e.status = 'STUDYING'
         AND c.deleted_at IS NULL
       FOR UPDATE OF c`,
      [ids, ctx.semester.semesterId, ctx.cls.classId],
    );
    if (rows.length !== ids.length) throw notFound('MSG_STUDENT_NOT_FOUND', 'Student not found.');
    // Sendable: written (content), not being generated, not already sent.
    const sendable = (r) => ['DRAFT', 'APPROVED'].includes(r.status) && r.content && !['QUEUED', 'RUNNING'].includes(r.generationStatus);
    if (!rows.every(sendable)) throw badRequest('MSG_COMMENT_NOT_APPROVED', 'Only written comments not yet sent can be sent.');

    for (const r of rows) {
      const { rows: recipients } = await client.query(
        // The student under STUDENT, each linked parent under PARENT (notification_recipients.role_code, FE-09).
        `SELECT u.user_id, 'STUDENT' AS role_code FROM students s JOIN users u ON u.user_id = s.user_id
         WHERE s.student_id = $1 AND u.status = 'ACTIVE'
         UNION
         SELECT u.user_id, 'PARENT' FROM student_parents sp JOIN parents p ON p.parent_id = sp.parent_id
         JOIN users u ON u.user_id = p.user_id
         WHERE sp.student_id = $1 AND u.status = 'ACTIVE'`,
        [r.studentId],
      );
      let notificationId = null;
      if (recipients.length) {
        const title = `${r.fullName}: đã có nhận xét học kỳ ${ctx.semester.semesterNo} của giáo viên chủ nhiệm`;
        ({ rows: [{ id: notificationId }] } = await client.query(
          `INSERT INTO notifications (type, title, detail, is_personal, target_type, target_id, created_by)
           VALUES ('GRADE', $1, $2, TRUE, 'SEMESTER_COMMENT', $3, $4) RETURNING notification_id AS id`,
          [[...title].slice(0, 255).join(''),
            `Giáo viên chủ nhiệm lớp ${ctx.cls.className} đã gửi nhận xét học kỳ ${ctx.semester.semesterNo}, năm học ${ctx.cls.yearName}. Xem trong Kết quả học tập.`,
            r.commentId, user.userId],
        ));
        await client.query(
          `INSERT INTO notification_recipients (notification_id, user_id, role_code, student_id)
           SELECT $1, UNNEST($2::bigint[]), UNNEST($3::varchar[]), $4`,
          [notificationId, recipients.map((x) => x.user_id), recipients.map((x) => x.role_code), r.studentId],
        );
      }
      await client.query(
        `UPDATE student_semester_comments
         SET status = 'PUBLISHED', published_by = $2, published_at = NOW(), notification_id = $3, updated_at = NOW(),
             approved_by = COALESCE(approved_by, $2), approved_at = COALESCE(approved_at, NOW())
         WHERE comment_id = $1`,
        [r.commentId, user.userId, notificationId],
      );
      await client.query(
        `INSERT INTO comment_histories (comment_kind, comment_id, action, old_status, new_status, changed_by)
         VALUES ('SEMESTER', $1, 'PUBLISHED', $2, 'PUBLISHED', $3)`,
        [r.commentId, r.status, user.userId],
      );
    }
    return rows.length;
  });
  await logActivity({
    userId: user.userId,
    action: 'SEMESTER_COMMENTS_PUBLISH',
    targetType: 'CLASS',
    targetId: ctx.cls.classId,
    detail: { semesterId: ctx.semester.semesterId, count: sent },
    ip,
  });
  return { published: sent };
}

/**
 * GET /grades/students/:studentId/semester-comments?schoolYearId – the comments SENT to the student's family that
 * school year (student, linked parent, teachers of the student's classes, School Manager).
 */
export async function studentComments(studentIdParam, query, user) {
  const studentId = parseId(studentIdParam, 'MSG_STUDENT_NOT_FOUND', 'Student not found.');
  const yearId = parseId(query.schoolYearId, 'NOT_FOUND', 'School year not found.');
  await assertCanViewStudent(pool, user, studentId, yearId);
  const { rows } = await pool.query(
    `SELECT c.comment_id AS "commentId", se.semester_id AS "semesterId", se.semester_no AS "semesterNo",
            cl.class_name AS "className", c.content, c.source, c.published_at AS "publishedAt",
            pu.full_name AS "teacherName"
     FROM student_semester_comments c
     JOIN class_enrollments e ON e.enrollment_id = c.enrollment_id
     JOIN classes cl ON cl.class_id = e.class_id
     JOIN semesters se ON se.semester_id = c.semester_id
     LEFT JOIN users pu ON pu.user_id = c.published_by
     WHERE e.student_id = $1 AND cl.school_year_id = $2 AND c.status = 'PUBLISHED' AND c.deleted_at IS NULL
     ORDER BY se.semester_no`,
    [studentId, yearId],
  );
  return { items: rows };
}
