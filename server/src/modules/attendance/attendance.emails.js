import { pool } from '../../config/db.js';
import { env } from '../../config/env.js';
import { badRequest } from '../../utils/AppError.js';
import { logActivity } from '../../utils/activityLog.js';
import { sendMail } from '../../utils/mailer.js';
import { STATUS_LABELS } from './attendance.constants.js';
import { COUNT_COLUMNS, rate } from './attendance.reports.js';

// FE-12 UC-141 Email Attendance to Family (owner: Quoc; business rules §12, last bullet, agreed 10/12/2026).
// The person saving a sheet ticks students; on saving, the student and each linked parent with an active account get
// one email (status of the period, the teacher's note, semester figures). Flow:
//   1. queueEmails() – inside the save transaction: one attendance_emails row per recipient (PENDING, or NO_EMAIL when
//      the account has no email). Rolled back with the save.
//   2. after COMMIT, enqueueSend() hands the PENDING ids to the in-process sender (no Redis, like the AI worker); the
//      save never waits for the mail server.
//   3. the sender builds the email when it sends it (figures counted then), sends one at a time, stores SENT / FAILED
//      with the error kind, then tells the sender's open pages (socket "attendance:email" { lessonId }).
// A PENDING row left by a restart becomes FAILED / INTERRUPTED when the server starts (startAttendanceEmailWorker).
// ASSUMPTION: one API server per database (as today). A second server starting would mark the first one's waiting
// rows INTERRUPTED; nothing is ever sent twice.

export const EMAIL_ERRORS = [
  'INVALID_ADDRESS',
  'DAILY_LIMIT',
  'SERVER_UNAVAILABLE',
  'MAIL_NOT_CONFIGURED',
  'INTERRUPTED',
  'OTHER',
];
const MAX_TICKED = 200; // same limit as the records of one sheet

// --- Input -----------------------------------------------------------------------------------------------------------

// body.emailEnrollmentIds: optional list of enrollment ids ticked "Gửi email" (each once). [] / missing = no email.
export function readEmailTicks(body) {
  const list = body?.emailEnrollmentIds;
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || list.length > MAX_TICKED) {
    throw badRequest('MSG_ATTENDANCE_EMAIL_LIST', 'The students to email must be a list.');
  }
  const seen = new Set();
  for (const value of list) {
    const id = Number(value);
    if (!Number.isInteger(id) || id < 1 || seen.has(id)) {
      throw badRequest('MSG_ATTENDANCE_EMAIL_LIST', 'Each student to email must appear once.');
    }
    seen.add(id);
  }
  return [...seen];
}

// --- Recipients ------------------------------------------------------------------------------------------------------

// The student and every linked parent whose account is active (§12 UC-141 point 3), with their email (NULL = none).
// Same people as the in-app notification (notifyStudent). Student first, then parents by name.
const RECIPIENTS_SQL = `
  SELECT u.user_id AS "userId", u.full_name AS "fullName", 'STUDENT' AS kind, NULL::varchar AS "relationshipType",
         NULLIF(BTRIM(u.email), '') AS email, 0 AS ord
  FROM students s JOIN users u ON u.user_id = s.user_id
  WHERE s.student_id = $1 AND u.status = 'ACTIVE'
  UNION ALL
  SELECT u.user_id, u.full_name, 'PARENT', sp.relationship_type, NULLIF(BTRIM(u.email), ''), 1
  FROM student_parents sp JOIN parents p ON p.parent_id = sp.parent_id JOIN users u ON u.user_id = p.user_id
  WHERE sp.student_id = $1 AND u.status = 'ACTIVE'`;

/**
 * Inside the save transaction, after the statuses are written: one row per recipient of each ticked student.
 * `rows` = the sheet rows after the save (enrollmentId, studentId, attendanceId). A ticked student must be on the
 * sheet and have a record of this period. Returns the PENDING ids (for enqueueSend) and the counts for the answer.
 */
export async function queueEmails(client, { rows, enrollmentIds, actorId }) {
  const summary = { students: 0, recipients: 0, queued: 0, noEmail: 0, pendingIds: [] };
  if (!enrollmentIds.length) return summary;
  const byId = new Map(rows.map((r) => [Number(r.enrollmentId), r]));
  for (const id of enrollmentIds) {
    const row = byId.get(id);
    if (!row) throw badRequest('MSG_ATTENDANCE_NOT_IN_CLASS', 'A student is not on this period’s list.');
    if (!row.attendanceId) {
      throw badRequest('MSG_ATTENDANCE_EMAIL_NOT_RECORDED', 'Only a student recorded in this period can be emailed.');
    }
  }
  // One moment for the whole save: the rows of one send share attendance_id + requested_at (NOW() of the transaction).
  for (const id of enrollmentIds) {
    const row = byId.get(id);
    const { rows: people } = await client.query(`${RECIPIENTS_SQL} ORDER BY ord, "fullName", "userId"`, [row.studentId]);
    summary.students += 1;
    for (const p of people) {
      const { rows: ins } = await client.query(
        `INSERT INTO attendance_emails (attendance_id, recipient_user_id, recipient_kind, relationship_type, email,
                                        status, requested_by, requested_at, processed_at)
         VALUES ($1, $2, $3, $4, $5, CASE WHEN $5::varchar IS NULL THEN 'NO_EMAIL' ELSE 'PENDING' END, $6, NOW(),
                 CASE WHEN $5::varchar IS NULL THEN NOW() END)
         RETURNING attendance_email_id AS "id", status`,
        [row.attendanceId, p.userId, p.kind, p.relationshipType, p.email, actorId],
      );
      summary.recipients += 1;
      if (ins[0].status === 'PENDING') {
        summary.queued += 1;
        summary.pendingIds.push(Number(ins[0].id));
      } else {
        summary.noEmail += 1;
      }
    }
  }
  return summary;
}

// After COMMIT: log the send (business rules §13, no content) and start sending. Never throws: the save is done.
export async function afterCommit({ lessonId, actorId, summary }) {
  if (!summary.students) return;
  try {
    await logActivity({
      userId: actorId,
      action: 'ATTENDANCE_EMAIL_SEND',
      targetType: 'TIMETABLE_SLOT',
      targetId: lessonId,
      detail: { students: summary.students, recipients: summary.recipients, noEmail: summary.noEmail },
    });
  } catch (err) {
    console.error('[attendance-email] activity log failed:', err.code ?? err.name);
  }
  enqueueSend(summary.pendingIds);
}

// --- Background sender ------------------------------------------------------------------------------------------------

const queue = [];
const queued = new Set(); // ids waiting in this process (kept out of the start-up cleanup)
let draining = false;

export function enqueueSend(ids) {
  for (const id of ids) {
    if (queued.has(id)) continue;
    queued.add(id);
    queue.push(id);
  }
  if (!draining) {
    draining = true;
    drain()
      .catch((err) => console.error('[attendance-email] sender stopped:', err.code ?? err.name))
      .finally(() => {
        draining = false;
        if (queue.length) enqueueSend([]);
      });
  }
}

async function drain() {
  const cache = new Map(); // attendance_id -> built content, for the recipients of one student in a row
  const touchedBy = new Map(); // requested_by -> Set(lessonId), told at the end of each batch
  while (queue.length) {
    const id = queue.shift();
    try {
      const item = await loadItem(id);
      if (!item) continue; // already handled (e.g. marked INTERRUPTED)
      let content = cache.get(item.attendanceId);
      if (!content) {
        content = await buildContent(item.attendanceId);
        cache.set(item.attendanceId, content);
      }
      const result = await deliver(item, content);
      await pool.query(
        `UPDATE attendance_emails SET status = $2, error_code = $3, error_message = $4, processed_at = NOW()
         WHERE attendance_email_id = $1 AND status = 'PENDING'`,
        [id, result.status, result.errorCode ?? null, result.errorMessage ?? null],
      );
      if (!touchedBy.has(item.requestedBy)) touchedBy.set(item.requestedBy, new Set());
      touchedBy.get(item.requestedBy).add(content.lessonId);
    } catch (err) {
      // The database itself failed: the row stays PENDING and becomes INTERRUPTED at the next start.
      console.error('[attendance-email] could not handle a row:', err.code ?? err.name);
    } finally {
      queued.delete(id);
    }
    if (!queue.length) {
      // Loaded here, not at the top: sockets/index.js pulls in FE-08 modules that import back into the route tree.
      const { emitToUsers } = await import('../../sockets/index.js');
      for (const [userId, lessons] of touchedBy) {
        for (const lessonId of lessons) emitToUsers([userId], 'attendance:email', { lessonId });
      }
      touchedBy.clear();
      cache.clear();
    }
  }
}

async function loadItem(id) {
  const { rows } = await pool.query(
    `SELECT ae.attendance_email_id AS "id", ae.attendance_id AS "attendanceId", ae.email, ae.recipient_kind AS kind,
            ae.requested_by AS "requestedBy", u.full_name AS "recipientName"
     FROM attendance_emails ae JOIN users u ON u.user_id = ae.recipient_user_id
     WHERE ae.attendance_email_id = $1 AND ae.status = 'PENDING'`,
    [id],
  );
  return rows[0] ?? null;
}

async function deliver(item, content) {
  if (!env.mail.host && env.isProduction) {
    return { status: 'FAILED', errorCode: 'MAIL_NOT_CONFIGURED', errorMessage: 'SMTP_HOST is not configured' };
  }
  try {
    const info = await sendMail({
      to: item.email,
      subject: content.subject,
      text: textFor(item, content),
      html: htmlFor(item, content),
    });
    // The server took the message but refused the only address (no exception from nodemailer in that case).
    if (info && Array.isArray(info.rejected) && info.rejected.length && !(info.accepted ?? []).length) {
      return { status: 'FAILED', errorCode: 'INVALID_ADDRESS', errorMessage: technical({ response: info.response }) };
    }
    return { status: 'SENT' };
  } catch (err) {
    return { status: 'FAILED', errorCode: classifyMailError(err), errorMessage: technical(err) };
  }
}

/**
 * Error kind of a failed send (§12 UC-141 point 5), from nodemailer's error: `code` (ECONNECTION, ETIMEDOUT, EAUTH,
 * EENVELOPE…), `responseCode` (SMTP reply code) and `response` (SMTP reply text).
 */
export function classifyMailError(err) {
  const code = String(err?.code ?? '');
  const reply = Number(err?.responseCode) || 0;
  const text = `${err?.response ?? ''} ${err?.message ?? ''}`;
  if (code === 'EAUTH' || code === 'ECONFIG' || /SMTP_HOST is not configured/.test(text)) return 'MAIL_NOT_CONFIGURED';
  // Sending quota of the mail account (Gmail: "550 5.4.5 Daily user sending limit exceeded", "421 4.7.0 … rate").
  if (/\b5\.4\.5\b|\b4\.7\.0\b.*(limit|rate)|sending (quota|limit)|daily .*limit|quota exceeded/i.test(text)) return 'DAILY_LIMIT';
  // The address: unknown mailbox / bad syntax (5.1.x), or refused recipients without a reply code.
  if (
    code === 'EENVELOPE' ||
    /\b5\.1\.\d\b/.test(text) ||
    ([501, 550, 551, 553].includes(reply) && /recipient|mailbox|address|user/i.test(text))
  ) {
    return 'INVALID_ADDRESS';
  }
  if (
    ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN'].includes(code) ||
    (reply >= 400 && reply < 500)
  ) {
    return 'SERVER_UNAVAILABLE';
  }
  return 'OTHER';
}

// The technical message kept for the System Admin (never shown to the sender): code, reply code and reply text.
function technical(err) {
  const parts = [err?.code, err?.responseCode, err?.response ?? err?.message].filter((p) => p !== undefined && p !== null && p !== '');
  return [...parts.join(' ')].slice(0, 500).join('') || null;
}

// --- Content ----------------------------------------------------------------------------------------------------------

const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const percent = (value) => (value === null ? 'chưa có số liệu' : `${String(value).replace('.', ',')}%`);

/**
 * What the email of one attendance row says, read when it is sent (§12 UC-141 point 4): the period, its status and
 * the teacher's note (attendances.note; the reason of a homeroom / School Manager change is not included), and the
 * student's figures for the semester of that period, every class of the student, automatic rows included (as UC-92).
 */
export async function buildContent(attendanceId) {
  const { rows } = await pool.query(
    `SELECT a.status, a.note, e.student_id AS "studentId", su.full_name AS "studentName", c.class_name AS "className",
            ts.timetable_slot_id AS "lessonId", to_char(ts."date", 'YYYY-MM-DD') AS "date",
            sl.period_number AS "period", to_char(sl.start_time, 'HH24:MI') AS "start", to_char(sl.end_time, 'HH24:MI') AS "end",
            sj.subject_name AS "subjectName", tu.full_name AS "teacherName",
            se.semester_no AS "semesterNo", to_char(se.start_date, 'YYYY-MM-DD') AS "semesterStart",
            to_char(se.end_date, 'YYYY-MM-DD') AS "semesterEnd", sy.year_name AS "yearName",
            to_char(NOW(), 'DD/MM/YYYY HH24:MI') AS "countedAt"
     FROM attendances a
     JOIN class_enrollments e ON e.enrollment_id = a.enrollment_id
     JOIN students s ON s.student_id = e.student_id JOIN users su ON su.user_id = s.user_id
     JOIN timetable_slots ts ON ts.timetable_slot_id = a.timetable_slot_id
     JOIN time_slots sl ON sl.slot_id = ts.slot_id
     JOIN classes c ON c.class_id = ts.class_id
     JOIN subjects sj ON sj.subject_id = ts.subject_id
     JOIN teachers t ON t.teacher_id = ts.teacher_id JOIN users tu ON tu.user_id = t.user_id
     JOIN school_years sy ON sy.school_year_id = c.school_year_id
     LEFT JOIN semesters se ON se.school_year_id = c.school_year_id AND ts."date" BETWEEN se.start_date AND se.end_date
     WHERE a.attendance_id = $1`,
    [attendanceId],
  );
  const r = rows[0];
  if (!r) throw new Error('attendance row not found');
  let totals = { records: 0, present: 0, late: 0, excused: 0, unexcused: 0 };
  if (r.semesterStart) {
    const { rows: t } = await pool.query(
      `SELECT ${COUNT_COLUMNS('a')}
       FROM attendances a
       JOIN class_enrollments e ON e.enrollment_id = a.enrollment_id
       JOIN timetable_slots ts ON ts.timetable_slot_id = a.timetable_slot_id
       WHERE e.student_id = $1 AND ts."date" BETWEEN $2::date AND $3::date`,
      [r.studentId, r.semesterStart, r.semesterEnd],
    );
    totals = t[0];
  }
  return {
    ...r,
    statusLabel: STATUS_LABELS[r.status] ?? r.status,
    subject: `Điểm danh tiết ${r.period} ngày ${dmy(r.date)} – ${r.studentName}`,
    figures: {
      records: Number(totals.records),
      late: Number(totals.late),
      excused: Number(totals.excused),
      unexcused: Number(totals.unexcused),
      presentRate: rate(totals),
    },
    link: `${env.clientOrigin.replace(/\/+$/, '')}/attendance`,
  };
}

const greeting = (item, c) =>
  item.kind === 'STUDENT' ? `Chào em ${c.studentName},` : `Kính gửi phụ huynh em ${c.studentName},`;

const periodLines = (c) => [
  ['Ngày', dmy(c.date)],
  ['Tiết', `${c.period} (${c.start}–${c.end})`],
  ['Môn học', c.subjectName],
  ['Giáo viên', c.teacherName],
  ['Trạng thái', c.statusLabel],
  ...(c.note ? [['Ghi chú của giáo viên', c.note]] : []),
];

const figureLines = (c) => [
  ['Số tiết đã điểm danh', String(c.figures.records)],
  ['Đi muộn', String(c.figures.late)],
  ['Vắng có phép', String(c.figures.excused)],
  ['Vắng không phép', String(c.figures.unexcused)],
  ['Tỷ lệ có mặt', percent(c.figures.presentRate)],
];

const semesterTitle = (c) =>
  c.semesterNo ? `Chuyên cần học kỳ ${c.semesterNo} năm học ${c.yearName} (tính đến ${c.countedAt})` : null;

export function textFor(item, c) {
  const lines = [
    greeting(item, c),
    '',
    `Nhà trường gửi kết quả điểm danh của học sinh ${c.studentName}, lớp ${c.className}:`,
    ...periodLines(c).map(([k, v]) => `- ${k}: ${v}`),
  ];
  const title = semesterTitle(c);
  if (title) lines.push('', `${title}:`, ...figureLines(c).map(([k, v]) => `- ${k}: ${v}`));
  lines.push(
    '',
    `Xem chi tiết trên EduConnect, mục Điểm danh: ${c.link}`,
    '',
    'Email này được gửi tự động từ EduConnect, vui lòng không trả lời email này.',
  );
  return lines.join('\n');
}

const esc = (value) =>
  String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const table = (pairs) =>
  `<table style="border-collapse:collapse;margin:8px 0 16px">${pairs
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 16px 4px 0;color:#555">${esc(k)}</td><td style="padding:4px 0"><strong>${esc(v)}</strong></td></tr>`,
    )
    .join('')}</table>`;

export function htmlFor(item, c) {
  const title = semesterTitle(c);
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222;line-height:1.5">
<p>${esc(greeting(item, c))}</p>
<p>Nhà trường gửi kết quả điểm danh của học sinh <strong>${esc(c.studentName)}</strong>, lớp ${esc(c.className)}:</p>
${table(periodLines(c))}
${title ? `<p>${esc(title)}:</p>${table(figureLines(c))}` : ''}
<p>Xem chi tiết trên EduConnect, mục <a href="${esc(c.link)}">Điểm danh</a>.</p>
<p style="color:#777;font-size:12px">Email này được gửi tự động từ EduConnect, vui lòng không trả lời email này.</p>
</div>`;
}

// --- Sheet: results ---------------------------------------------------------------------------------------------------

/**
 * Per student of a period: whether anybody of the family can get an email (the checkbox is disabled otherwise) and
 * the latest send (when, how many sent / failed / waiting / without email).
 * Returns { available: Map studentId -> boolean, last: Map enrollmentId -> latest send counts }.
 */
export async function emailStateOf(db, lessonId, studentIds) {
  if (!studentIds.length) return { available: new Map(), last: new Map() };
  const { rows: avail } = await db.query(
    `SELECT s.student_id AS "studentId",
            (u.status = 'ACTIVE' AND NULLIF(BTRIM(u.email), '') IS NOT NULL)
            OR EXISTS (SELECT 1 FROM student_parents sp JOIN parents p ON p.parent_id = sp.parent_id
                       JOIN users pu ON pu.user_id = p.user_id
                       WHERE sp.student_id = s.student_id AND pu.status = 'ACTIVE'
                         AND NULLIF(BTRIM(pu.email), '') IS NOT NULL) AS available
     FROM students s JOIN users u ON u.user_id = s.user_id
     WHERE s.student_id = ANY($1::bigint[])`,
    [studentIds],
  );
  const { rows: last } = await db.query(
    `SELECT DISTINCT ON (a.enrollment_id) a.enrollment_id AS "enrollmentId", ae.requested_at AS "requestedAt",
            COUNT(*) FILTER (WHERE ae.status = 'SENT') OVER w AS sent,
            COUNT(*) FILTER (WHERE ae.status = 'FAILED') OVER w AS failed,
            COUNT(*) FILTER (WHERE ae.status = 'PENDING') OVER w AS pending,
            COUNT(*) FILTER (WHERE ae.status = 'NO_EMAIL') OVER w AS "noEmail"
     FROM attendance_emails ae JOIN attendances a ON a.attendance_id = ae.attendance_id
     WHERE a.timetable_slot_id = $1
     WINDOW w AS (PARTITION BY ae.attendance_id, ae.requested_at)
     ORDER BY a.enrollment_id, ae.requested_at DESC`,
    [lessonId],
  );
  return { available: new Map(avail.map((r) => [Number(r.studentId), r.available])), last: new Map(last.map((r) => [Number(r.enrollmentId), r])) };
}

// GET /attendances/lessons/:lessonId/emails?enrollmentId= – every send of the period, newest first, grouped by
// student and save, with each recipient's result. No technical message: the error kind is mapped to Vietnamese.
export async function lessonEmails(db, lessonId, query) {
  const enrollmentId = query?.enrollmentId ? Number(query.enrollmentId) : null;
  if (enrollmentId !== null && (!Number.isInteger(enrollmentId) || enrollmentId < 1)) {
    throw badRequest('MSG_ATTENDANCE_EMAIL_LIST', 'Invalid student.');
  }
  const { rows } = await db.query(
    `SELECT a.enrollment_id AS "enrollmentId", su.full_name AS "studentName", s.student_code AS "studentCode",
            ae.requested_at AS "requestedAt", ru.full_name AS "requestedByName",
            ae.attendance_email_id AS "id", u.full_name AS "recipientName", ae.recipient_kind AS "recipientKind",
            ae.relationship_type AS "relationshipType", ae.email, ae.status, ae.error_code AS "errorCode",
            ae.processed_at AS "processedAt"
     FROM attendance_emails ae
     JOIN attendances a ON a.attendance_id = ae.attendance_id
     JOIN class_enrollments e ON e.enrollment_id = a.enrollment_id
     JOIN students s ON s.student_id = e.student_id JOIN users su ON su.user_id = s.user_id
     JOIN users u ON u.user_id = ae.recipient_user_id
     JOIN users ru ON ru.user_id = ae.requested_by
     WHERE a.timetable_slot_id = $1 AND ($2::bigint IS NULL OR a.enrollment_id = $2)
     ORDER BY ae.requested_at DESC, su.full_name, a.enrollment_id, (ae.recipient_kind = 'PARENT'), u.full_name, ae.attendance_email_id`,
    [lessonId, enrollmentId],
  );
  const sends = [];
  const index = new Map();
  for (const r of rows) {
    const key = `${r.enrollmentId}|${r.requestedAt}`;
    let send = index.get(key);
    if (!send) {
      send = {
        enrollmentId: r.enrollmentId,
        studentName: r.studentName,
        studentCode: r.studentCode,
        requestedAt: r.requestedAt,
        requestedByName: r.requestedByName,
        recipients: [],
      };
      index.set(key, send);
      sends.push(send);
    }
    send.recipients.push({
      id: r.id,
      name: r.recipientName,
      kind: r.recipientKind,
      relationshipType: r.relationshipType,
      email: r.email,
      status: r.status,
      errorCode: r.errorCode,
      processedAt: r.processedAt,
    });
  }
  return { items: sends };
}

// --- Start-up -------------------------------------------------------------------------------------------------------

// Called once when the server starts: rows still PENDING were left by a stop or a crash (§12 UC-141 point 5).
export async function startAttendanceEmailWorker() {
  try {
    const { rowCount } = await pool.query(
      `UPDATE attendance_emails SET status = 'FAILED', error_code = 'INTERRUPTED',
              error_message = 'The server stopped before this email was sent.', processed_at = NOW()
       WHERE status = 'PENDING' AND NOT (attendance_email_id = ANY($1::bigint[]))`,
      [[...queued]],
    );
    if (rowCount) console.log(`[attendance-email] ${rowCount} waiting email(s) marked as interrupted`);
  } catch (err) {
    // e.g. patch_v0.3_attendance_emails.sql not run on this database yet: only this feature is affected.
    console.error('[attendance-email] start-up cleanup failed:', err.code ?? err.name);
  }
}
