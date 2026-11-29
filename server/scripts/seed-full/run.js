// Resets the database in server/.env and fills it with the full sample data (plan agreed 30/11/2026).
// Kept as they are: community standards rules (moderation_rules), the school calendar (school_events) of the school
// years that stay (2025-2026, 2026-2027, 2027-2028), system and school settings, roles, grade levels, event
// categories and period times. Everything else is emptied (TRUNCATE ... RESTART IDENTITY) and built again.
// Every password is Educonnect@2026.
//
//   node scripts/seed-full/backup.js <folder>                 first: a backup of every table
//   node scripts/seed-full/run.js --backup <folder> --confirm  then: reset + seed, in ONE transaction
//
// The backup must be of this database and match its current row counts (taken just before). Without --confirm the
// script only builds the data and prints what it would write (dry run, nothing changes).
import fs from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { env } from '../../src/config/env.js';
import { pool } from '../../src/config/db.js';
import { seal } from '../../src/utils/secretBox.js';
import { buildDataset, PASSWORD, STATUS_LABELS } from './build.js';
import { makePdf, makePng, uploadAttachment } from './files.js';

const args = process.argv.slice(2);
const confirm = args.includes('--confirm');
const backupDir = args.includes('--backup') ? path.resolve(args[args.indexOf('--backup') + 1]) : null;

// Insert order (parents before children).
const ORDER = [
  'roles', 'grade_levels', 'event_categories', 'time_slots', 'users', 'user_roles', 'students', 'teachers', 'parents',
  'student_parents', 'school_years', 'semesters', 'subjects', 'departments', 'department_subjects', 'class_tracks',
  'track_subjects', 'classes', 'class_enrollments', 'teacher_subjects', 'teaching_assignments', 'timetables',
  'timetable_entries', 'timetable_slots', 'class_events', 'class_event_viewers', 'school_events', 'groups',
  'group_members', 'messages', 'message_user_deletions', 'message_reactions', 'message_reports', 'posts',
  'school_posts', 'school_post_grade_targets', 'school_post_class_targets', 'comments', 'post_likes',
  'comment_reports', 'moderation_rules', 'moderation_violations', 'attachments', 'extracurricular_events',
  'event_registrations', 'notifications', 'notification_recipients', 'grade_components', 'grades', 'grade_locks',
  'grade_histories', 'system_settings', 'school_settings', 'activity_logs', 'maintenance_announcements',
  'password_reset_otps', 'password_reset_requests',
];
const CAST = { int8: 'bigint', int4: 'integer', int2: 'smallint', numeric: 'numeric', bool: 'boolean', date: 'date', timestamptz: 'timestamptz', time: 'time', uuid: 'uuid', varchar: 'text', text: 'text', bpchar: 'text' };

async function readKeep(db) {
  const q = async (sql) => (await db.query(sql)).rows;
  const roles = await q('SELECT * FROM roles ORDER BY role_id');
  return {
    roles,
    roleId: Object.fromEntries(roles.map((r) => [r.role_code, r.role_id])),
    gradeLevels: await q('SELECT * FROM grade_levels ORDER BY grade_level_id'),
    eventCategories: await q('SELECT * FROM event_categories ORDER BY category_id'),
    timeSlots: await q('SELECT * FROM time_slots ORDER BY slot_id'),
    systemSettings: await q('SELECT * FROM system_settings ORDER BY setting_key'),
    schoolSettings: await q('SELECT * FROM school_settings ORDER BY setting_key'),
    rules: await q('SELECT * FROM moderation_rules ORDER BY rule_id'),
    schoolEvents: await q(`SELECT e.*, sy.year_name, g.grade_level_name FROM school_events e
      JOIN school_years sy ON sy.school_year_id = e.school_year_id LEFT JOIN grade_levels g ON g.grade_level_id = e.grade_level_id
      ORDER BY e.event_id`),
    managerIds: new Set((await q(`SELECT ur.user_id FROM user_roles ur JOIN roles r USING (role_id) WHERE r.role_code = 'SCHOOL_MANAGER'`)).map((r) => r.user_id)),
    adminIds: new Set((await q(`SELECT ur.user_id FROM user_roles ur JOIN roles r USING (role_id) WHERE r.role_code = 'SYSTEM_ADMIN'`)).map((r) => r.user_id)),
  };
}

async function checkBackup(db) {
  if (!backupDir) throw new Error('Give the backup folder: --backup <folder> (made by scripts/seed-full/backup.js)');
  const manifest = JSON.parse(await fs.readFile(path.join(backupDir, 'manifest.json'), 'utf8'));
  if (manifest.database !== `${env.db.host}/${env.db.database}`) throw new Error('The backup is of another database.');
  const { rows } = await db.query(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`);
  for (const { name } of rows) {
    const { rows: [{ n }] } = await db.query(`SELECT COUNT(*)::int AS n FROM "${name}"`);
    if (manifest.tables[name] !== n) throw new Error(`The backup is out of date: ${name} has ${n} rows, the backup ${manifest.tables[name]}. Take a new backup.`);
    await fs.access(path.join(backupDir, `${name}.json`));
  }
  return rows.map((r) => r.name);
}

async function columnTypes(db) {
  const { rows } = await db.query(`SELECT table_name, column_name, data_type, udt_name FROM information_schema.columns WHERE table_schema = 'public'`);
  const out = {};
  for (const r of rows) (out[r.table_name] ??= {})[r.column_name] = r.data_type === 'ARRAY' ? 'ARRAY' : r.udt_name;
  return out;
}

// Inserts rows (objects) into a table; rows are grouped by their set of columns. notification_recipients is cut so
// that one statement never carries more than 300 notifications (the NOTIFY trigger payload limit is 8000 bytes).
async function insertRows(db, table, rows, types) {
  if (!rows.length) return 0;
  const groups = new Map();
  for (const row of rows) {
    const cols = Object.keys(row).filter((k) => row[k] !== undefined).sort();
    const key = cols.join(',');
    if (!groups.has(key)) groups.set(key, { cols, rows: [] });
    groups.get(key).rows.push(row);
  }
  for (const { cols, rows: list } of groups.values()) {
    for (const c of cols) if (!types[table]?.[c]) throw new Error(`Unknown column ${table}.${c}`);
    const hasArray = cols.some((c) => types[table][c] === 'ARRAY');
    const chunks = [];
    if (table === 'notification_recipients') {
      let cur = [];
      let ids = new Set();
      for (const r of list) {
        if (!ids.has(r.notification_id) && ids.size >= 300) {
          chunks.push(cur);
          cur = [];
          ids = new Set();
        }
        ids.add(r.notification_id);
        cur.push(r);
      }
      if (cur.length) chunks.push(cur);
    } else {
      const size = hasArray ? 200 : 5000;
      for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
    }
    const colSql = cols.map((c) => `"${c}"`).join(', ');
    for (const chunk of chunks) {
      if (hasArray) {
        const params = [];
        const values = chunk.map((r) => `(${cols.map((c) => { params.push(r[c]); return `$${params.length}`; }).join(', ')})`);
        await db.query(`INSERT INTO "${table}" (${colSql}) VALUES ${values.join(', ')}`, params);
      } else {
        const params = cols.map((c) => chunk.map((r) => r[c]));
        const casts = cols.map((c, i) => `$${i + 1}::${CAST[types[table][c]] ?? 'text'}[]`).join(', ');
        await db.query(`INSERT INTO "${table}" (${colSql}) SELECT * FROM unnest(${casts})`, params);
      }
    }
  }
  return rows.length;
}

async function resetSequences(db) {
  const { rows } = await db.query(`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND is_identity = 'YES'`);
  for (const r of rows) {
    await db.query(`SELECT setval(pg_get_serial_sequence('"${r.table_name}"', '${r.column_name}'), COALESCE((SELECT MAX("${r.column_name}") FROM "${r.table_name}"), 0) + 1, false)`);
  }
}

// Attendance of 2026-2027 up to yesterday, written in SQL (about 140 000 rows). Business rules §12: the first period
// of the morning is taken by its teacher (everyone PRESENT except the exceptions); the later periods of the session
// are filled automatically from it (absent stays absent with its note, late becomes PRESENT) and marked
// auto_from_slot_id; every action has its attendance_histories row. About 40 % of the unexcused absences are switched
// to excused by the homeroom teacher with a reason. One session (12C1, last Saturday before today) is left not taken.
async function seedAttendance(db, plan) {
  const { rows: [{ skipDate }] } = await db.query(
    `SELECT (CURRENT_DATE - ((EXTRACT(ISODOW FROM CURRENT_DATE)::int + 1) % 7) - CASE WHEN EXTRACT(ISODOW FROM CURRENT_DATE) = 6 THEN 7 ELSE 0 END)::text AS "skipDate"`,
  );
  // CREATE TABLE AS takes no $n parameters: the class list goes through a temporary table, the two other values are
  // a number and a date checked here.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(skipDate)) throw new Error('Unexpected date');
  const skipClass = Number(plan.skipSession.classId);
  await db.query('CREATE TEMP TABLE att_hr (class_id bigint, user_id bigint) ON COMMIT DROP');
  await db.query('INSERT INTO att_hr SELECT * FROM unnest($1::bigint[], $2::bigint[])', [plan.y2ClassIds, plan.y2ClassIds.map((id) => plan.homeroomUser[id])]);
  await db.query(`CREATE TEMP TABLE att_plan ON COMMIT DROP AS
    WITH hr AS (SELECT * FROM att_hr),
    s AS (
      SELECT ts.timetable_slot_id AS slot_id, ts.class_id, ts.date, sl.period_number AS period, sl.start_time, t.user_id AS teacher_user
      FROM timetable_slots ts JOIN time_slots sl ON sl.slot_id = ts.slot_id JOIN teachers t ON t.teacher_id = ts.teacher_id
      WHERE ts.class_id IN (SELECT class_id FROM att_hr) AND ts.date < CURRENT_DATE AND NOT (ts.class_id = ${skipClass} AND ts.date = DATE '${skipDate}')
    ),
    f AS (SELECT DISTINCT ON (class_id, date) * FROM s ORDER BY class_id, date, period),
    roster AS (
      SELECT f.*, e.enrollment_id,
             abs(hashtext(e.enrollment_id || ':' || f.date)) % 1000 AS h,
             abs(hashtext('fix' || e.enrollment_id || ':' || f.date)) % 100 AS h2
      FROM f JOIN class_enrollments e ON e.class_id = f.class_id
       AND e.enrolled_at::date <= f.date AND (e.left_at IS NULL OR e.left_at::date > f.date)
    ),
    firsts AS (
      SELECT r.*, CASE WHEN h < 15 THEN 'LATE' WHEN h < 35 THEN 'ABSENT_EXCUSED' WHEN h < 45 THEN 'ABSENT_UNEXCUSED' ELSE 'PRESENT' END AS s0
      FROM roster r
    ),
    firsts2 AS (
      SELECT x.*, CASE WHEN s0 = 'ABSENT_UNEXCUSED' AND h2 < 40 THEN 'ABSENT_EXCUSED' ELSE s0 END AS s1,
             CASE WHEN s0 = 'ABSENT_EXCUSED' THEN (ARRAY['Ốm, phụ huynh đã báo', 'Đi khám bệnh', 'Việc gia đình, có giấy phép', 'Sốt, nghỉ theo đơn của phụ huynh'])[1 + h % 4]
                  WHEN s0 = 'LATE' THEN (ARRAY[NULL, 'Đến muộn 10 phút', NULL, 'Xe hỏng giữa đường'])[1 + h % 4] END AS note,
             hr.user_id AS homeroom_user
      FROM firsts x JOIN hr ON hr.class_id = x.class_id
    )
    SELECT row_number() OVER (ORDER BY a.date, a.class_id, a.period, a.enrollment_id) AS attendance_id, a.*
    FROM (
      SELECT p.enrollment_id, p.slot_id, p.class_id, p.date, p.period, TRUE AS is_first, p.slot_id AS first_slot_id, p.period AS first_period,
             p.s0 AS st0, p.s1 AS st1, p.note, p.teacher_user AS taken_by,
             ((p.date + p.start_time) + INTERVAL '6 minutes')::timestamptz AS taken_at, p.homeroom_user,
             p.s0 <> p.s1 AS corrected
      FROM firsts2 p
      UNION ALL
      SELECT p.enrollment_id, s.slot_id, p.class_id, p.date, s.period, FALSE, p.slot_id, p.period,
             CASE WHEN p.s0 = 'LATE' THEN 'PRESENT' ELSE p.s0 END, CASE WHEN p.s1 = 'LATE' THEN 'PRESENT' ELSE p.s1 END,
             CASE WHEN p.s1 LIKE 'ABSENT%' THEN p.note END, p.teacher_user,
             ((p.date + p.start_time) + INTERVAL '6 minutes')::timestamptz, p.homeroom_user, p.s0 <> p.s1
      FROM firsts2 p JOIN s ON s.class_id = p.class_id AND s.date = p.date AND s.period > p.period
    ) a`);
  await db.query(`ALTER TABLE att_plan ADD COLUMN corr_at timestamptz`);
  await db.query(`UPDATE att_plan SET corr_at = CASE WHEN date + 1 < CURRENT_DATE THEN ((date + 1) + TIME '10:00')::timestamptz
                                                    ELSE (date + TIME '16:00')::timestamptz END WHERE corrected`);
  const { rowCount } = await db.query(`INSERT INTO attendances (attendance_id, enrollment_id, timetable_slot_id, status, note, taken_by, taken_at, updated_at, auto_from_slot_id)
    SELECT attendance_id, enrollment_id, slot_id, st1, note, taken_by, taken_at, corr_at, CASE WHEN is_first THEN NULL ELSE first_slot_id END FROM att_plan`);
  await db.query(`INSERT INTO attendance_histories (attendance_id, old_status, new_status, reason, changed_by, changed_at)
    SELECT attendance_id, NULL, st0, CASE WHEN is_first THEN NULL ELSE 'Tự điền theo tiết ' || first_period END, taken_by, taken_at FROM att_plan
    UNION ALL
    SELECT attendance_id, st0, st1, CASE WHEN is_first THEN 'Phụ huynh đã gửi giấy xin phép' ELSE 'Tự điền theo tiết ' || first_period END, homeroom_user, corr_at
    FROM att_plan WHERE corrected
    ORDER BY 6, 1`);
  // Personal notifications (§12): the first take when not PRESENT, and the homeroom teacher's correction.
  const { rows } = await db.query(`
    SELECT a.attendance_id, a.is_first, a.st0, a.st1, a.note, a.period, a.date::text AS date, a.taken_by, a.taken_at::text AS taken_at,
           a.homeroom_user, a.corr_at::text AS corr_at, a.corrected,
           to_char(sl.start_time, 'HH24:MI') AS start, to_char(sl.end_time, 'HH24:MI') AS end, sb.subject_name, c.class_name,
           u.full_name, s.student_id, u.user_id AS student_user, u.status = 'ACTIVE' AS student_active,
           COALESCE((SELECT array_agg(pu.user_id) FROM student_parents sp JOIN parents p ON p.parent_id = sp.parent_id
                     JOIN users pu ON pu.user_id = p.user_id AND pu.status = 'ACTIVE' WHERE sp.student_id = s.student_id), '{}') AS parent_users
    FROM att_plan a
    JOIN timetable_slots ts ON ts.timetable_slot_id = a.slot_id JOIN time_slots sl ON sl.slot_id = ts.slot_id
    JOIN subjects sb ON sb.subject_id = ts.subject_id JOIN classes c ON c.class_id = a.class_id
    JOIN class_enrollments e ON e.enrollment_id = a.enrollment_id JOIN students s ON s.student_id = e.student_id
    JOIN users u ON u.user_id = s.user_id
    WHERE a.is_first AND (a.st0 <> 'PRESENT' OR a.corrected)
    ORDER BY a.taken_at, a.attendance_id`);
  return { rows, inserted: rowCount, skipDate };
}

function attendanceNotifications(rows, startId, today) {
  const notes = [];
  const recipients = [];
  let id = startId;
  const dmy = (d) => d.split('-').reverse().join('/');
  const toTs = (pgTs) => `${pgTs.slice(0, 19)}+07`;
  const readAt = (at) => {
    const age = (Date.parse(`${today}T07:00:00+07:00`) - Date.parse(`${at.slice(0, 10)}T${at.slice(11, 19)}+07:00`)) / 86400000;
    const p = age > 14 ? 0.9 : age > 4 ? 0.7 : 0.3;
    return Math.random() < p ? at : null;
  };
  const add = (r, n) => {
    id += 1;
    notes.push({ notification_id: id, type: 'ATTENDANCE', is_personal: true, target_type: 'ATTENDANCE', target_id: r.attendance_id, ...n });
    const people = [...(r.student_active ? [{ u: r.student_user, role: 'STUDENT' }] : []), ...r.parent_users.map((u) => ({ u, role: 'PARENT' }))];
    for (const p of people) recipients.push({ notification_id: id, user_id: p.u, role_code: p.role, student_id: r.student_id, read_at: readAt(n.created_at) });
  };
  for (const r of rows) {
    const where = `tiết ${r.period} – ${r.subject_name}, ngày ${dmy(r.date)}`;
    if (r.st0 !== 'PRESENT') {
      add(r, {
        title: `${r.full_name}: ${STATUS_LABELS[r.st0]} ${where}`,
        detail: `Học sinh ${r.full_name} (lớp ${r.class_name}) được ghi nhận “${STATUS_LABELS[r.st0]}” ${where} (${r.start}–${r.end}).${r.note ? ` Ghi chú của giáo viên: ${r.note}` : ''}`,
        created_by: r.taken_by, created_at: toTs(r.taken_at),
      });
    }
    if (r.corrected) {
      add(r, {
        title: `${r.full_name}: điểm danh ${where} đổi thành ${STATUS_LABELS[r.st1]}`,
        detail: `Điểm danh của học sinh ${r.full_name} (lớp ${r.class_name}) ${where} (${r.start}–${r.end}) đã được cập nhật từ “${STATUS_LABELS[r.st0]}” thành “${STATUS_LABELS[r.st1]}”. Lý do: Phụ huynh đã gửi giấy xin phép.`,
        created_by: r.homeroom_user, created_at: toTs(r.corr_at),
      });
    }
  }
  return { notes, recipients };
}

async function main() {
  const db = await pool.connect();
  try {
    const tables = await checkBackup(db);
    const keep = await readKeep(db);
    const { rows: [{ today }] } = await db.query('SELECT CURRENT_DATE::text AS today');
    console.log(`Database ${env.db.host}/${env.db.database}, today ${today}. Kept: ${keep.rules.length} rules, ${keep.schoolEvents.length} school events (before filtering by year), ${keep.systemSettings.length} + ${keep.schoolSettings.length} settings.`);
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    const data = buildDataset({ today, keep, passwordHash, sealTemp: seal });
    const sizes = [...data.tables].map(([t, r]) => `${t}=${r.length}`).join('  ');
    console.log(`Built: ${sizes}`);
    console.log('Counts:', data.counts);
    for (const [table, rows] of data.tables) {
      for (const row of rows) {
        for (const [col, v] of Object.entries(row)) {
          if ((typeof v === 'string' && v.includes('NaN')) || (typeof v === 'number' && !Number.isFinite(v))) throw new Error(`Bad value in ${table}.${col}: ${v}`);
        }
      }
    }
    if (!confirm) {
      console.log('Dry run: nothing was written. Add --confirm to reset and seed.');
      return;
    }

    // Files first (outside the transaction: if it fails later, clean them with scripts/clean-orphan-uploads.js).
    let done = 0;
    const byId = new Map(data.tables.get('attachments').map((r) => [r.attachment_id, r]));
    for (const { id, file } of data.attachmentsToUpload) {
      const buffer = file.ext === '.pdf' ? makePdf(file.lines) : makePng(file.seed ?? id);
      const saved = await uploadAttachment(file.folder, buffer, file.ext);
      Object.assign(byId.get(id), { file_url: saved.fileUrl, storage_key: saved.storageKey, bucket: saved.bucket, size_bytes: buffer.length });
      done += 1;
    }
    console.log(`Uploaded ${done} files (${env.storage.driver}).`);

    const types = await columnTypes(db);
    await db.query('BEGIN');
    await db.query("SET LOCAL statement_timeout = '20min'");
    await db.query("SET LOCAL TIME ZONE 'Asia/Ho_Chi_Minh'");
    await db.query(`TRUNCATE TABLE ${tables.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);
    for (const table of ORDER) {
      const rows = data.tables.get(table) ?? [];
      const t0 = Date.now();
      await insertRows(db, table, rows, types);
      if (rows.length > 2000) console.log(`  ${table}: ${rows.length} rows (${Date.now() - t0} ms)`);
    }
    for (const t of data.tables.keys()) if (!ORDER.includes(t)) throw new Error(`Table ${t} is not in the insert order`);
    await resetSequences(db);
    const att = await seedAttendance(db, data.attendancePlan);
    const maxN = (await db.query('SELECT COALESCE(MAX(notification_id), 0)::bigint AS m FROM notifications')).rows[0].m;
    const an = attendanceNotifications(att.rows, Number(maxN), today);
    await insertRows(db, 'notifications', an.notes, types);
    await insertRows(db, 'notification_recipients', an.recipients, types);
    await resetSequences(db);
    console.log(`Attendance: ${att.inserted} rows (session not taken: class ${data.attendancePlan.skipSession.classId}, ${att.skipDate}), ${an.notes.length} attendance notifications.`);

    // Checks before COMMIT
    const check = async (label, sql) => {
      const { rows: [r] } = await db.query(sql);
      if (Number(r.n) !== 0) throw new Error(`Check failed: ${label} (${r.n})`);
    };
    await check('class over the hard cap', `SELECT COUNT(*) AS n FROM (SELECT class_id FROM class_enrollments WHERE status = 'STUDYING' GROUP BY class_id HAVING COUNT(*) > 55) x`);
    await check('teacher in two homerooms of one year', `SELECT COUNT(*) AS n FROM (SELECT homeroom_teacher_id, school_year_id FROM classes WHERE homeroom_teacher_id IS NOT NULL GROUP BY 1, 2 HAVING COUNT(*) > 1) x`);
    await check('slot teacher without assignment', `SELECT COUNT(*) AS n FROM timetable_slots ts WHERE NOT EXISTS (SELECT 1 FROM teaching_assignments ta WHERE ta.class_id = ts.class_id AND ta.subject_id = ts.subject_id AND ta.teacher_id = ts.teacher_id AND ts.date BETWEEN ta.start_date AND ta.end_date AND ta.deleted_at IS NULL)`);
    await check('subject not in the class type', `SELECT COUNT(*) AS n FROM teaching_assignments ta JOIN classes c ON c.class_id = ta.class_id WHERE NOT EXISTS (SELECT 1 FROM track_subjects s WHERE s.track_id = c.track_id AND s.subject_id = ta.subject_id AND s.school_year_id = c.school_year_id)`);
    await check('more than 2 parents', `SELECT COUNT(*) AS n FROM (SELECT student_id FROM student_parents GROUP BY 1 HAVING COUNT(*) > 2) x`);
    await check('more than 3 pinned posts', `SELECT COUNT(*) AS n FROM (SELECT group_id FROM posts WHERE is_pinned AND deleted_at IS NULL GROUP BY 1 HAVING COUNT(*) > 3) x`);
    await check('teaching without teacher_subjects', `SELECT COUNT(*) AS n FROM teaching_assignments ta WHERE NOT EXISTS (SELECT 1 FROM teacher_subjects x WHERE x.teacher_id = ta.teacher_id AND x.subject_id = ta.subject_id)`);
    await db.query('COMMIT');

    const { rows: counts } = await db.query(`SELECT relname AS t, n_live_tup AS n FROM pg_stat_user_tables ORDER BY relname`);
    console.log('Done. Approximate rows:', counts.map((r) => `${r.t}=${r.n}`).join('  '));
    console.log(`Password of every account: ${PASSWORD}`);
    console.log('Demo accounts:', JSON.stringify(data.demo, null, 2));
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    console.error('FAILED, nothing was changed in the database:', err.message);
    process.exitCode = 1;
  } finally {
    db.release();
    await pool.end();
  }
}

await main();
