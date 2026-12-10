import { pool } from '../../config/db.js';
import { env } from '../../config/env.js';
import { sendMail } from '../../utils/mailer.js';
import { classifyMailError } from '../attendance/attendance.emails.js';

// FE-09 UC-142 Email Important Notifications (owner: Quoc; business rules §9, last bullet, agreed 10/12/2026).
// Five personal notifications are also emailed, automatically: the class event reminder (FE-10) and the
// extracurricular "new activity", "registration deadline close", "changed" and "cancelled" (FE-07). Their code collects
// the new notification ids inside its transaction and calls emailNotifications(ids) AFTER the commit, so a rolled-back
// write emails nothing and the save / job never waits for the mail server.
// Deliberately minimal (lead, 10/12/2026): no opt-out, no record of each email, no retry; a failure is one line in the
// server log (error kind and code, never the content or the address); emails waiting when the server stops are lost –
// the notification stays in the app.

// Only these types, and only personal ones, can be emailed: a wrong call (e.g. the general "new class event"
// notification) sends nothing.
const EMAILED_TYPES = ['CLASS_EVENT', 'EXTRACURRICULAR'];

const queue = [];
let draining = false;

/** After COMMIT: email each notification of `ids` to its student / parent recipients. Never throws. */
export function emailNotifications(ids) {
  for (const id of ids ?? []) {
    const n = Number(id);
    if (Number.isInteger(n) && n > 0) queue.push(n);
  }
  if (draining || !queue.length) return;
  draining = true;
  drain()
    .catch((err) => console.error('[notification-email] sender stopped:', err?.code ?? err?.name))
    .finally(() => {
      draining = false;
      if (queue.length) emailNotifications([]);
    });
}

async function drain() {
  while (queue.length) {
    const id = queue.shift();
    let people;
    try {
      people = await recipientsOf(id);
    } catch (err) {
      console.error(`[notification-email] notification ${id} not read:`, err?.code ?? err?.name);
      continue;
    }
    for (const person of people) {
      try {
        await sendMail({ to: person.email, subject: person.title, text: textFor(person), html: htmlFor(person) });
      } catch (err) {
        const parts = [classifyMailError(err), err?.code, err?.responseCode].filter(Boolean).join(' ');
        console.error(`[notification-email] notification ${id} to user ${person.userId} failed: ${parts}`);
      }
    }
  }
}

// §9 UC-142 point 2: people who get the notification as a student or a parent, active, with an email; one per person
// (a parent of two children has one row per role anyway, a person with both roles gets one email).
async function recipientsOf(notificationId) {
  const { rows } = await pool.query(
    `SELECT DISTINCT ON (u.user_id) u.user_id AS "userId", u.full_name AS "fullName", BTRIM(u.email) AS email,
            n.title, n.detail
     FROM notifications n
     JOIN notification_recipients nr ON nr.notification_id = n.notification_id
     JOIN users u ON u.user_id = nr.user_id
     WHERE n.notification_id = $1 AND n.is_personal AND n.type = ANY($2::varchar[])
       AND nr.role_code IN ('STUDENT', 'PARENT')
       AND u.status = 'ACTIVE' AND NULLIF(BTRIM(u.email), '') IS NOT NULL
     ORDER BY u.user_id`,
    [notificationId, EMAILED_TYPES],
  );
  return rows;
}

// --- Content (§9 UC-142 point 4) --------------------------------------------------------------------------------------

const link = () => `${env.clientOrigin.replace(/\/+$/, '')}/notifications`;
const FOOTER = 'Email này được gửi tự động từ EduConnect, vui lòng không trả lời email này.';

export function textFor(p) {
  return [
    `Chào ${p.fullName},`,
    '',
    p.title,
    ...(p.detail ? [p.detail] : []),
    '',
    `Xem trên EduConnect, mục Thông báo: ${link()}`,
    '',
    FOOTER,
  ].join('\n');
}

const esc = (value) =>
  String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

export function htmlFor(p) {
  const detail = p.detail ? `<p>${esc(p.detail).replace(/\n/g, '<br>')}</p>` : '';
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222;line-height:1.5">
<p>${esc(`Chào ${p.fullName},`)}</p>
<p><strong>${esc(p.title)}</strong></p>
${detail}
<p>Xem trên EduConnect, mục <a href="${esc(link())}">Thông báo</a>.</p>
<p style="color:#777;font-size:12px">${esc(FOOTER)}</p>
</div>`;
}
