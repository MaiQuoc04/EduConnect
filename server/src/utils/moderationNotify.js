import { pool, withTransaction } from '../config/db.js';
import { emitToUsers } from '../sockets/index.js';
import { FEED_COLUMNS } from './feedInteractions.js';

// Notification to the author of content hidden by the automatic check (moderation phase 3, docs/moderation-plan.md
// "Luồng tự động" > "Người viết thấy gì"). Same shape as utils/commentReports.js notifyCommentRemoved: one
// notifications row + one notification_recipients row per role of the author (every role but SYSTEM_ADMIN).
//
// The text NEVER quotes the hidden content: notifications.detail is stored in the database, and no table may keep a
// copy of content that broke the rules (docs/moderation-plan.md "Thiết kế dữ liệu"). It names the place and the
// category only.
//
// Built for every content type of moderation_violations.content_type: comments (phase 3) and chat messages (phase 4,
// entry MESSAGE). Each entry gives its own bell row (type / target) and place.
//
// Phase 5: the same notice after a School Manager hid a reported message (source REPORT). 29/11/2026: notifyNewReport
// – the people who handle a report get a bell notification for each new round of reports (and for "Cần được hỗ
// trợ"), without the content and without the reporter; markReportNotificationsRead marks those read once handled.

/**
 * Vietnamese name of each category, as the author reads it (same words as the client's moderation labels). The first
 * five come from the rules (automatic check); SPAM / FALSE_INFORMATION / OTHER only from a report decision
 * (moderation_violations_category_check).
 */
export const CATEGORY_LABELS = Object.freeze({
  VIOLENCE: 'bạo lực, đe doạ',
  SEXUAL: 'nội dung tình dục',
  DISCRIMINATION: 'kỳ thị',
  HARASSMENT: 'xúc phạm, quấy rối',
  INAPPROPRIATE_LANGUAGE: 'ngôn từ thô tục',
  SPAM: 'spam, quảng cáo',
  FALSE_INFORMATION: 'thông tin sai sự thật',
  OTHER: 'vi phạm khác',
});

const PLACE_LENGTH = 120;
const shorten = (text, max) => {
  const chars = [...String(text ?? '').replace(/\s+/g, ' ').trim()];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : chars.join('');
};

// Per content type: what the bell row is (type / target_type, as notifyCommentRemoved) and where the content was.
const KINDS = Object.freeze({
  SCHOOL_COMMENT: {
    column: FEED_COLUMNS.SCHOOL_POST,
    noun: 'Bình luận',
    removed: 'đã xoá', // alreadyRemoved (27/11/2026): what the author did to it before the decision
    advice: 'Vui lòng giữ lời lẽ phù hợp khi bình luận.',
    type: 'SCHOOL_POST',
    targetType: 'SCHOOL_POST',
    async place(client, postId) {
      const { rows } = await client.query('SELECT title FROM school_posts WHERE school_post_id = $1', [postId]);
      return `trong bài “${shorten(rows[0]?.title, PLACE_LENGTH)}” trên bảng tin trường`;
    },
  },
  GROUP_COMMENT: {
    column: FEED_COLUMNS.GROUP_POST,
    noun: 'Bình luận',
    removed: 'đã xoá',
    advice: 'Vui lòng giữ lời lẽ phù hợp khi bình luận.',
    type: 'GROUP_POST',
    targetType: 'POST',
    async place(client, postId) {
      const { rows } = await client.query(
        `SELECT gr.group_name AS "groupName"
         FROM posts p JOIN groups gr ON gr.group_id = p.group_id
         WHERE p.post_id = $1`,
        [postId],
      );
      const groupName = rows[0]?.groupName;
      return `trong một bài viết của nhóm ${groupName ? `“${shorten(groupName, PLACE_LENGTH)}”` : 'lớp'}`;
    },
  },
  // Phase 4 (25/11/2026): a chat message. postTarget = { column: 'group_id', id: <the chat's group id> }.
  // ASSUMPTION: type 'CHAT' (listed in notifications.type, no chat notification exists yet in the repo) and
  // target_type 'CHAT' with the group id. notifications.service.js (FE-09) has no link for 'CHAT' yet, so the bell row
  // opens nothing until FE-09 adds '/chat/<groupId>'; the text says everything the author needs.
  MESSAGE: {
    column: 'group_id',
    noun: 'Tin nhắn',
    removed: 'đã thu hồi',
    advice: 'Vui lòng giữ lời lẽ phù hợp khi nhắn tin.',
    type: 'CHAT',
    targetType: 'CHAT',
    async place(client, groupId, authorId) {
      const { rows } = await client.query(
        `SELECT g.group_type AS "groupType", g.group_name AS "groupName",
                (SELECT pu.full_name FROM group_members pm JOIN users pu ON pu.user_id = pm.user_id
                 WHERE pm.group_id = g.group_id AND pm.user_id <> $2
                 ORDER BY pm.member_id LIMIT 1) AS "peerName"
         FROM groups g WHERE g.group_id = $1`,
        [groupId, authorId],
      );
      const { groupType, groupName, peerName } = rows[0] ?? {};
      // A 1-1 chat has no name of its own: it is "the chat with <the other person>" (as the conversation list shows).
      if (groupType === 'DIRECT') {
        return peerName ? `trong cuộc trò chuyện với ${shorten(peerName, PLACE_LENGTH)}` : 'trong một cuộc trò chuyện riêng';
      }
      return groupName ? `trong nhóm “${shorten(groupName, PLACE_LENGTH)}”` : 'trong một nhóm trò chuyện';
    },
  },
});

const inTransaction = (db, fn) => (db === pool ? withTransaction(fn) : fn(db));

/**
 * Tells the author that their content was hidden by the automatic check. Call it AFTER the COMMIT that saved the
 * content, fire and forget with .catch (a failed notification never undoes the save).
 *   is_personal TRUE, created_by NULL (the system decided, not a person).
 * @param {{ contentType: 'SCHOOL_COMMENT' | 'GROUP_COMMENT' | 'MESSAGE', authorId: number,
 *   postTarget: { column: string, id: number }, category: string, source?: 'AUTO' | 'REPORT' }} input
 *   postTarget: the post of a comment ({ column: 'school_post_id' | 'post_id', id }), or the chat of a message
 *   ({ column: 'group_id', id })
 *   source (phase 5): 'REPORT' when a School Manager hid it after reports – the text then says so instead of "the
 *   system hid it". It never mentions a "Cần được hỗ trợ" report or who reported.
 *   alreadyRemoved (27/11/2026): the author recalled the message / deleted the comment AFTER it was reported and the
 *   moderator confirmed the violation – nothing was hidden, so the text says it was confirmed instead ("Tin nhắn bạn
 *   đã thu hồi … được xác nhận vi phạm quy chuẩn cộng đồng (<loại>)."). The other texts are unchanged.
 * @returns {Promise<number>} the notification id
 */
export async function notifyContentHidden(
  { contentType, authorId, postTarget, category, source = 'AUTO', alreadyRemoved = false },
  db = pool,
) {
  const kind = KINDS[contentType];
  if (!kind) throw new Error(`moderationNotify: unknown content type ${contentType}`); // programming error
  if (postTarget?.column !== kind.column) throw new Error(`moderationNotify: ${contentType} needs a ${kind.column} target`);
  const label = CATEGORY_LABELS[category];
  if (!label) throw new Error(`moderationNotify: unknown category ${category}`);
  return inTransaction(db, async (client) => {
    const where = await kind.place(client, postTarget.id, authorId);
    const how = source === 'REPORT' ? 'đã bị ẩn sau khi được báo cáo và xem xét' : 'đã được hệ thống tự động ẩn';
    const title = alreadyRemoved ? `${kind.noun} của bạn được xác nhận vi phạm` : `${kind.noun} của bạn đã bị ẩn`;
    const detail = alreadyRemoved
      ? `${kind.noun} bạn ${kind.removed} ${where} được xác nhận vi phạm quy chuẩn cộng đồng (${label}). ${kind.advice}`
      : `${kind.noun} của bạn ${where} ${how} vì vi phạm quy chuẩn cộng đồng: ${label}. ${kind.advice}`;
    const { rows } = await client.query(
      `INSERT INTO notifications (type, title, detail, is_personal, target_type, target_id, created_by, created_at)
       VALUES ($1, $2, $3, TRUE, $4, $5, NULL, NOW())
       RETURNING notification_id AS "notificationId"`,
      [kind.type, title, detail, kind.targetType, postTarget.id],
    );
    const { notificationId } = rows[0];
    // As notifyCommentRemoved (FE-09, 18/11/2026): content does not store the role it was written under, so the
    // author gets the notice under each of their roles that can read feeds (every role but SYSTEM_ADMIN).
    await client.query(
      `INSERT INTO notification_recipients (notification_id, user_id, role_code, student_id, read_at)
       SELECT $1, ur.user_id, r.role_code, NULL, NULL
       FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
       WHERE ur.user_id = $2 AND r.role_code <> 'SYSTEM_ADMIN'`,
      [notificationId, authorId],
    );
    return notificationId;
  });
}

/**
 * Tells the author that their content hidden by the automatic check is shown again after the School Manager's review
 * (phase 6, POST /moderation/violations/:id/unhide). Same shape as notifyContentHidden (one notifications row, one
 * recipient row per role but SYSTEM_ADMIN, created_by NULL), and never the content. Call it AFTER the COMMIT, fire and
 * forget.
 * @param {{ contentType: 'SCHOOL_COMMENT' | 'GROUP_COMMENT' | 'MESSAGE', authorId: number,
 *   postTarget: { column: string, id: number } }} input as notifyContentHidden
 * @returns {Promise<number>} the notification id
 */
export async function notifyContentRestored({ contentType, authorId, postTarget }, db = pool) {
  const kind = KINDS[contentType];
  if (!kind) throw new Error(`moderationNotify: unknown content type ${contentType}`); // programming error
  if (postTarget?.column !== kind.column) throw new Error(`moderationNotify: ${contentType} needs a ${kind.column} target`);
  return inTransaction(db, async (client) => {
    const where = await kind.place(client, postTarget.id, authorId);
    const title = `${kind.noun} của bạn đã được hiển thị lại`;
    const detail = `${kind.noun} của bạn ${where} đã được hiển thị lại sau khi xem xét.`;
    const { rows } = await client.query(
      `INSERT INTO notifications (type, title, detail, is_personal, target_type, target_id, created_by, created_at)
       VALUES ($1, $2, $3, TRUE, $4, $5, NULL, NOW())
       RETURNING notification_id AS "notificationId"`,
      [kind.type, title, detail, kind.targetType, postTarget.id],
    );
    const { notificationId } = rows[0];
    await client.query(
      `INSERT INTO notification_recipients (notification_id, user_id, role_code, student_id, read_at)
       SELECT $1, ur.user_id, r.role_code, NULL, NULL
       FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
       WHERE ur.user_id = $2 AND r.role_code <> 'SYSTEM_ADMIN'`,
      [notificationId, authorId],
    );
    return notificationId;
  });
}

// --- Reports: the handler's bell (phase 5; every new report since 29/11/2026) ---------------------------------------

// Each source of reports (Anh 29/11/2026, business-rules §5 / §17): who handles it, where the content is (as the handler
// reads it: never the content, never anything that names the reporter – a 1-1 chat is only "một cuộc trò chuyện
// riêng", its other member IS the reporter), and the bell row (target_type; notifications.service.js LINK_SQL opens the
// queue). target_id is the message id / the comment id.
const SM_ROLE = 'SCHOOL_MANAGER';
const REPORT_SOURCES = Object.freeze({
  MESSAGE: {
    table: 'message_reports',
    column: 'message_id',
    targetType: 'MESSAGE_REPORT',
    noun: 'một tin nhắn',
    queue: 'hàng đợi báo cáo tin nhắn',
    payload: (id) => ({ messageId: id }),
    recipients: managers,
    async place(client, messageId) {
      const { rows } = await client.query(
        `SELECT g.group_type AS "groupType", g.group_name AS "groupName"
         FROM messages m JOIN groups g ON g.group_id = m.group_id WHERE m.message_id = $1`,
        [messageId],
      );
      const { groupType, groupName } = rows[0] ?? {};
      if (groupType === 'DIRECT' || !groupName) return 'trong một cuộc trò chuyện riêng';
      return `trong nhóm “${shorten(groupName, PLACE_LENGTH)}”`;
    },
  },
  SCHOOL_COMMENT: {
    table: 'comment_reports',
    column: 'comment_id',
    targetType: 'COMMENT_REPORT',
    noun: 'một bình luận',
    queue: 'hàng đợi báo cáo bình luận',
    payload: (id) => ({ commentId: id }),
    recipients: managers,
    async place(client, commentId) {
      const { rows } = await client.query(
        `SELECT sp.title FROM comments c JOIN school_posts sp ON sp.school_post_id = c.school_post_id
         WHERE c.comment_id = $1`,
        [commentId],
      );
      return `trong bài “${shorten(rows[0]?.title, PLACE_LENGTH)}” trên bảng tin trường`;
    },
  },
  // A comment in the school's teacher group (TEACHER_SCHOOL): the School Manager's, in "Quy chuẩn cộng đồng" › Báo cáo
  // bình luận (teacher source).
  TEACHER_COMMENT: {
    table: 'comment_reports',
    column: 'comment_id',
    targetType: 'TEACHER_COMMENT_REPORT',
    noun: 'một bình luận',
    queue: 'trang Quy chuẩn cộng đồng, tab Báo cáo bình luận',
    payload: (id) => ({ commentId: id }),
    recipients: managers,
    place: groupOfComment('trong nhóm giáo viên'),
  },
  // A comment in a class feed (GENERAL): the class's CURRENT homeroom teacher, under the TEACHER role (29/11/2026,
  // reverses commit 5f1e3db). A class without one: nobody is told (logged).
  GROUP_COMMENT: {
    table: 'comment_reports',
    column: 'comment_id',
    targetType: 'GROUP_COMMENT_REPORT',
    noun: 'một bình luận',
    queue: 'Báo cáo bình luận nhóm',
    payload: (id) => ({ commentId: id }),
    async recipients(client, commentId) {
      const { rows } = await client.query(
        `SELECT DISTINCT t.user_id AS "userId", 'TEACHER' AS role
         FROM comments c
         JOIN posts p ON p.post_id = c.post_id
         JOIN groups g ON g.group_id = p.group_id AND g.group_type = 'GENERAL'
         JOIN classes cl ON cl.class_id = g.class_id AND cl.deleted_at IS NULL
         JOIN teachers t ON t.teacher_id = cl.homeroom_teacher_id
         JOIN user_roles ur ON ur.user_id = t.user_id
         JOIN roles r ON r.role_id = ur.role_id AND r.role_code = 'TEACHER'
         WHERE c.comment_id = $1`,
        [commentId],
      );
      return rows;
    },
    place: groupOfComment('trong nhóm'),
  },
});

// Every School Manager, under that role (as before).
async function managers(client) {
  const { rows } = await client.query(
    `SELECT ur.user_id AS "userId", '${SM_ROLE}' AS role
     FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
     WHERE r.role_code = '${SM_ROLE}'`,
  );
  return rows;
}

// "<prefix> “<group name>”" for a group feed comment.
function groupOfComment(prefix) {
  return async (client, commentId) => {
    const { rows } = await client.query(
      `SELECT g.group_name AS "groupName"
       FROM comments c JOIN posts p ON p.post_id = c.post_id JOIN groups g ON g.group_id = p.group_id
       WHERE c.comment_id = $1`,
      [commentId],
    );
    const groupName = rows[0]?.groupName;
    return groupName ? `${prefix} “${shorten(groupName, PLACE_LENGTH)}”` : prefix;
  };
}

const NEEDS_SUPPORT = 'NEEDS_SUPPORT';

/**
 * A report was just created (call AFTER its COMMIT, fire and forget with .catch): tells the people who handle it
 * (REPORT_SOURCES[kind].recipients), Anh 29/11/2026 (business-rules §5 / §17):
 *   - ONE notification per round of waiting: only when this report is the FIRST pending report of the content (no
 *     pending report before it) → "Có báo cáo mới". A report added while others wait sends nothing; after the
 *     content was handled, a new report starts a new round;
 *   - "Cần được hỗ trợ": its own notification "Có báo cáo cần được hỗ trợ" for the FIRST pending NEEDS_SUPPORT report of
 *     the round; when that report is also the first of the round, only this one is sent (no "Có báo cáo mới");
 *   - type 'SYSTEM', is_personal TRUE, created_by NULL (FE-09 shows a creator: there is none), target_type of the
 *     source, target_id = the content; never the content, never the reporter. One notification_recipients row per
 *     handler (role_code as REPORT_SOURCES says). FE-09's listener sends 'notification:new' after the COMMIT;
 *   - then 'moderation:report' { messageId | commentId } to every handler for EVERY new report (their menu numbers
 *     are read again at once), notification or not;
 *   - the REPORTER (reported_by of this report) is left out of both (29/11/2026); nobody left → no notifications row.
 * The rounds are read from the report table, so a report already closed meanwhile (decided before this ran) sends
 * nothing. "First" = oldest by created_at, then report id (two reports at the same time: only the first one sends).
 * @param {{ kind: 'MESSAGE' | 'SCHOOL_COMMENT' | 'TEACHER_COMMENT' | 'GROUP_COMMENT', id: number, reportId: number,
 *   reason: string }} input
 * @returns {Promise<{ sent: Array<'NEW' | 'SUPPORT'>, recipientIds: number[] }>}
 */
export async function notifyNewReport({ kind, id, reportId, reason }, db = pool) {
  const source = REPORT_SOURCES[kind];
  if (!source) throw new Error(`moderationNotify: unknown report kind ${kind}`); // programming error
  const result = await inTransaction(db, async (client) => {
    // The reporter is never told about their own report (29/11/2026): e.g. a School Manager who reports a message.
    const { rows: reporter } = await client.query(
      `SELECT reported_by AS "reportedBy" FROM ${source.table} WHERE report_id = $1`,
      [reportId],
    );
    const reporterId = reporter[0]?.reportedBy;
    const people = (await source.recipients(client, id)).filter((p) => p.userId !== reporterId);
    if (!people.length) {
      console.warn(`[moderation] report on ${kind} #${id}: nobody to tell (no handler, or only the reporter), no notification`);
      return { sent: [], recipientIds: [] };
    }
    const { rows: pending } = await client.query(
      `SELECT report_id AS "reportId", reason FROM ${source.table}
       WHERE ${source.column} = $1 AND status = 'PENDING' AND deleted_at IS NULL
       ORDER BY created_at, report_id`,
      [id],
    );
    const mine = pending.findIndex((r) => r.reportId === Number(reportId));
    const sent = [];
    if (mine >= 0) {
      const firstOfRound = mine === 0;
      const firstSupport = reason === NEEDS_SUPPORT && pending.findIndex((r) => r.reason === NEEDS_SUPPORT) === mine;
      if (firstSupport) sent.push('SUPPORT');
      else if (firstOfRound) sent.push('NEW');
    }
    if (sent.length) {
      const where = await source.place(client, id);
      const support = sent[0] === 'SUPPORT';
      const title = support ? 'Có báo cáo cần được hỗ trợ' : 'Có báo cáo mới';
      const detail = support
        ? `Có báo cáo “Cần được hỗ trợ” về ${source.noun} ${where}. Vui lòng mở ${source.queue} để xem và ghi nhận kết quả hỗ trợ.`
        : `Có báo cáo mới về ${source.noun} ${where}. Vui lòng mở ${source.queue} để xem xét.`;
      const { rows } = await client.query(
        `INSERT INTO notifications (type, title, detail, is_personal, target_type, target_id, created_by, created_at)
         VALUES ('SYSTEM', $1, $2, TRUE, $3, $4, NULL, NOW())
         RETURNING notification_id AS "notificationId"`,
        [title, detail, source.targetType, id],
      );
      await client.query(
        `INSERT INTO notification_recipients (notification_id, user_id, role_code, student_id, read_at)
         SELECT $1, u.user_id, u.role, NULL, NULL
         FROM unnest($2::bigint[], $3::varchar[]) AS u(user_id, role)`,
        [rows[0].notificationId, people.map((p) => p.userId), people.map((p) => p.role)],
      );
    }
    return { sent, recipientIds: [...new Set(people.map((p) => p.userId))] };
  });
  emitToUsers(result.recipientIds, 'moderation:report', source.payload(id));
  return result;
}

// The bell rows about the reports of one content: a message has one kind, a comment one of three (its feed).
const READ_TYPES = Object.freeze({
  message_reports: ['MESSAGE_REPORT'],
  comment_reports: ['COMMENT_REPORT', 'TEACHER_COMMENT_REPORT', 'GROUP_COMMENT_REPORT'],
});

/**
 * Rule 4 (Anh 29/11/2026): once a content has NO pending report left – whatever closed them (hide / keep, delete /
 * dismiss, confirmed violation / no violation, "Ghi nhận", resolvePendingReports when someone else deleted the comment)
 * – every handler's bell rows about its reports are marked READ (read_at = NOW() where still NULL). Nothing is deleted
 * or hidden: they stay in the list (ALIVE_SQL keeps them). Call it inside the transaction that closed the reports, with
 * its client; while a report is still pending it does nothing.
 * After the transaction, FE-09's 'notification:read' { role, notificationIds } goes to each user touched (their bell
 * and unread count reload).
 * ASSUMPTION: "after the transaction" = when the pool gets the client back (pool 'release' event: withTransaction
 * releases it after COMMIT or ROLLBACK), so callers in FE-05 / FE-08 need no extra step. After a ROLLBACK nothing was
 * marked and the event only makes the clients read their (unchanged) count again.
 * @param {import('pg').PoolClient | import('pg').Pool} db
 * @param {{ kind: 'MESSAGE' | 'SCHOOL_COMMENT' | 'TEACHER_COMMENT' | 'GROUP_COMMENT' | 'COMMENT', id: number }} input
 *   kind: MESSAGE for a message, anything else for a comment (the three comment kinds are marked together)
 * @returns {Promise<number>} how many recipient rows were marked
 */
export async function markReportNotificationsRead(db, { kind, id }) {
  const table = kind === 'MESSAGE' ? 'message_reports' : 'comment_reports';
  const column = kind === 'MESSAGE' ? 'message_id' : 'comment_id';
  const { rows } = await db.query(
    `UPDATE notification_recipients r SET read_at = NOW()
     FROM notifications n
     WHERE n.notification_id = r.notification_id AND r.read_at IS NULL
       AND n.target_type = ANY($2::varchar[]) AND n.target_id = $1
       AND NOT EXISTS (SELECT 1 FROM ${table} x WHERE x.${column} = $1 AND x.status = 'PENDING' AND x.deleted_at IS NULL)
     RETURNING r.user_id AS "userId", r.role_code AS role, r.notification_id AS "notificationId"`,
    [id, READ_TYPES[table]],
  );
  if (rows.length) afterRelease(db, () => announceRead(rows));
  return rows.length;
}

// FE-09's "notification:read" (notifications.service.js announceRead), one per user and role.
function announceRead(rows) {
  const byTarget = new Map();
  for (const { userId, role, notificationId } of rows) {
    const key = `${userId}:${role}`;
    if (!byTarget.has(key)) byTarget.set(key, { userId, role, notificationIds: [] });
    byTarget.get(key).notificationIds.push(notificationId);
  }
  for (const { userId, role, notificationIds } of byTarget.values()) {
    emitToUsers([userId], 'notification:read', { role, notificationIds });
  }
}

// Runs fn once the transaction of `db` is over: right away for the pool (no transaction), else when the pool gets
// this client back (see the ASSUMPTION above).
function afterRelease(db, fn) {
  const run = () => {
    try {
      fn();
    } catch (err) {
      console.error('[moderation] read signal not sent:', err?.message);
    }
  };
  if (db === pool || typeof db.release !== 'function') {
    setImmediate(run);
    return;
  }
  const onRelease = (_err, released) => {
    if (released !== db) return;
    pool.off('release', onRelease);
    run();
  };
  // One short-lived listener per closing transaction in progress: more than Node's default 10 at once is normal.
  if (pool.getMaxListeners() < 100) pool.setMaxListeners(100);
  pool.on('release', onRelease);
}
