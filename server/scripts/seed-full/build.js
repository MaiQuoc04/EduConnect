// Builds the whole sample dataset in memory (explicit ids, so every foreign key is known before inserting).
// Attendance rows are not built here: run.js generates them in SQL from the timetable (too many rows for JS).
import crypto from 'node:crypto';
import { baseUsername } from '../../src/utils/username.js';
import { addDays, dmy, isoWeekday, makeRandom, ts } from './rand.js';
import { address, familyOf, OCCUPATIONS, personName } from './names.js';
import * as C from './content.js';

export const PASSWORD = 'Educonnect@2026';
const EMAIL_DOMAIN = 'educonnect.test';

const ID_COL = {
  roles: 'role_id', grade_levels: 'grade_level_id', event_categories: 'category_id', time_slots: 'slot_id',
  users: 'user_id', students: 'student_id', teachers: 'teacher_id', parents: 'parent_id', school_years: 'school_year_id',
  semesters: 'semester_id', subjects: 'subject_id', class_tracks: 'track_id', track_subjects: 'track_subject_id',
  classes: 'class_id', class_enrollments: 'enrollment_id', departments: 'department_id',
  teaching_assignments: 'assignment_id', timetables: 'timetable_id', timetable_slots: 'timetable_slot_id',
  class_events: 'event_id', school_events: 'event_id', groups: 'group_id', group_members: 'member_id',
  messages: 'message_id', message_reactions: 'reaction_id', message_reports: 'report_id', posts: 'post_id',
  school_posts: 'school_post_id', comments: 'comment_id', post_likes: 'like_id', comment_reports: 'report_id',
  moderation_rules: 'rule_id', moderation_violations: 'violation_id', attachments: 'attachment_id',
  extracurricular_events: 'event_id', event_registrations: 'registration_id', notifications: 'notification_id',
  grade_components: 'component_id', grades: 'grade_id', grade_locks: 'lock_id', grade_histories: 'history_id',
  activity_logs: 'log_id', maintenance_announcements: 'maintenance_id', password_reset_requests: 'request_id',
};

class Store {
  constructor() {
    this.tables = new Map();
    this.seq = {};
  }
  add(table, row) {
    const idCol = ID_COL[table];
    if (idCol) {
      if (row[idCol] == null) row[idCol] = (this.seq[table] = (this.seq[table] ?? 0) + 1);
      else this.seq[table] = Math.max(this.seq[table] ?? 0, row[idCol]);
    }
    if (!this.tables.has(table)) this.tables.set(table, []);
    this.tables.get(table).push(row);
    return idCol ? row[idCol] : row;
  }
  rows(table) {
    return this.tables.get(table) ?? [];
  }
}

// ---------- fixed plan ----------
const SUBJECTS = [
  ['TOAN', 'Toán'], ['VAN', 'Ngữ văn'], ['ANH', 'Tiếng Anh'], ['SU', 'Lịch sử'], ['GDTC', 'Giáo dục thể chất'],
  ['QPAN', 'Giáo dục quốc phòng và an ninh'], ['HDTN', 'Hoạt động trải nghiệm, hướng nghiệp'], ['LY', 'Vật lí'],
  ['HOA', 'Hoá học'], ['SINH', 'Sinh học'], ['DIA', 'Địa lí'], ['KTPL', 'Giáo dục kinh tế và pháp luật'],
  ['TIN', 'Tin học'], ['CN', 'Công nghệ'],
];
const DEPARTMENTS = [
  ['Tổ Toán – Khoa học tự nhiên', ['TOAN', 'LY', 'HOA', 'SINH', 'TIN', 'CN']],
  ['Tổ Ngữ văn – Khoa học xã hội', ['VAN', 'SU', 'DIA', 'KTPL']],
  ['Tổ Ngoại ngữ – Thể chất', ['ANH', 'GDTC', 'QPAN']],
];
// Periods per week of each class type (the agreed sample of the shared DB, 27/11/2026). Same for every grade.
const TRACKS = [
  { letter: 'A', name: 'Khối A', description: 'Tự nhiên – trọng tâm Toán, Vật lí, Hoá học',
    periods: { TOAN: 4, VAN: 3, ANH: 3, SU: 2, GDTC: 2, QPAN: 1, HDTN: 3, LY: 3, HOA: 3, SINH: 2, DIA: 1 } },
  { letter: 'B', name: 'Khối B', description: 'Tự nhiên – trọng tâm Toán, Hoá học, Sinh học',
    periods: { TOAN: 4, VAN: 3, ANH: 3, SU: 2, GDTC: 2, QPAN: 1, HDTN: 3, LY: 2, HOA: 3, SINH: 3, DIA: 2 } },
  { letter: 'C', name: 'Khối C', description: 'Xã hội – trọng tâm Ngữ văn, Lịch sử, Địa lí',
    periods: { TOAN: 3, VAN: 4, ANH: 3, SU: 3, GDTC: 2, QPAN: 1, HDTN: 3, DIA: 3, KTPL: 2, TIN: 2, CN: 2 } },
  { letter: 'D', name: 'Khối D', description: 'Ngôn ngữ – trọng tâm Toán, Ngữ văn, Tiếng Anh',
    periods: { TOAN: 4, VAN: 4, ANH: 4, SU: 2, GDTC: 2, QPAN: 1, HDTN: 3, LY: 2, DIA: 2, KTPL: 2, TIN: 2 } },
];
const COMMENT_SUBJECTS = new Set(['GDTC', 'HDTN']);
const TX_COUNT = { TOAN: 4, VAN: 4, ANH: 4, QPAN: 2, GDTC: 3, HDTN: 3 };
// Teachers by subjects (department = the first subject's department).
const TEACHER_PLAN = [
  ['TOAN'], ['TOAN'], ['TOAN', 'TIN'], ['TOAN'], ['VAN'], ['VAN'], ['VAN'], ['VAN'], ['ANH'], ['ANH'], ['ANH'], ['ANH'],
  ['SU'], ['SU'], ['GDTC'], ['GDTC', 'QPAN'], ['QPAN'], ['LY'], ['LY'], ['LY', 'CN'], ['HOA'], ['HOA'], ['SINH'],
  ['SINH'], ['DIA'], ['DIA'], ['KTPL'], ['KTPL'], ['TIN'], ['TIN'], ['CN'],
];
const STATUS_LABELS = { PRESENT: 'Có mặt', LATE: 'Đi muộn', ABSENT_EXCUSED: 'Vắng có phép', ABSENT_UNEXCUSED: 'Vắng không phép' };
export { STATUS_LABELS };

export function buildDataset({ today, keep, passwordHash, sealTemp }) {
  const rand = makeRandom(20261130);
  const S = new Store();
  const yesterday = addDays(today, -1);
  const ago = (days, time = '09:00') => ts(addDays(today, -days), time);
  const ahead = (days, time = '09:00') => ts(addDays(today, days), time);
  const randTime = (from = 7, to = 21) => `${String(rand.int(from, to)).padStart(2, '0')}:${String(rand.int(0, 59)).padStart(2, '0')}`;
  const tsLess = (a, b) => a < b; // same format 'YYYY-MM-DD HH:MM:SS+07' → string order is time order

  // ---------- 1. reference data kept as it is ----------
  for (const r of keep.roles) S.add('roles', { ...r });
  for (const r of keep.gradeLevels) S.add('grade_levels', { ...r });
  for (const r of keep.eventCategories) S.add('event_categories', { ...r });
  for (const r of keep.timeSlots) S.add('time_slots', { ...r });
  const gradeId = Object.fromEntries(keep.gradeLevels.map((g) => [g.grade_level_name, g.grade_level_id]));
  const categoryId = Object.fromEntries(keep.eventCategories.map((c) => [c.code, c.category_id]));
  const slotByPeriod = Object.fromEntries(keep.timeSlots.map((s) => [s.period_number, s]));

  // ---------- 2. school years, semesters ----------
  const YEARS = [
    { name: '2025-2026', start: '2025-09-05', end: '2026-05-31', sem: [['2025-09-05', '2026-01-17', 'CLOSED'], ['2026-01-19', '2026-05-31', 'CLOSED']] },
    { name: '2026-2027', start: '2026-09-05', end: '2027-05-31', sem: [['2026-09-05', '2027-01-16', 'OPEN'], ['2027-01-18', '2027-05-31', 'OPEN']] },
    { name: '2027-2028', start: '2027-09-05', end: '2028-05-31', sem: [['2027-09-05', '2028-01-15', 'OPEN'], ['2028-01-17', '2028-05-31', 'OPEN']] },
  ];
  for (const y of YEARS) {
    y.id = S.add('school_years', { year_name: y.name, start_date: y.start, end_date: y.end });
    y.semesters = y.sem.map(([start, end, status], i) => ({
      no: i + 1, start, end,
      id: S.add('semesters', { school_year_id: y.id, semester_no: i + 1, start_date: start, end_date: end, status }),
    }));
  }
  const [Y1, Y2, Y3] = YEARS;

  // ---------- 3. subjects, departments ----------
  const subj = {};
  SUBJECTS.forEach(([code, name]) => {
    subj[code] = { code, name, id: S.add('subjects', { subject_code: code, subject_name: name }) };
  });
  const deptOf = {};
  for (const [name, codes] of DEPARTMENTS) {
    const id = S.add('departments', { department_name: name });
    for (const code of codes) {
      S.add('department_subjects', { department_id: id, subject_id: subj[code].id });
      deptOf[code] = name;
    }
  }

  // ---------- 4. class types per grade, subjects per year ----------
  const trackId = {}; // `${grade}-${letter}`
  for (const g of ['10', '11', '12']) {
    for (const t of TRACKS) {
      const id = S.add('class_tracks', { track_name: t.name, description: t.description, grade_level_id: gradeId[g] });
      trackId[`${g}-${t.letter}`] = id;
      for (const y of YEARS) {
        for (const [code, periods] of Object.entries(t.periods)) {
          S.add('track_subjects', { track_id: id, subject_id: subj[code].id, school_year_id: y.id, weight: '1.00', periods_per_week: periods });
        }
      }
    }
  }

  // ---------- 5. accounts ----------
  const users = new Map(); // user_id -> info
  let phoneSeq = { teacher: 120001, student: 880001, parent: 350001 };
  const usedParentNames = new Map();
  function addUser({ fullName, username, roles, email = true, phone = null, status = 'ACTIVE', mustChange = false, createdAt, addr = null, gender = null }) {
    const id = S.add('users', {
      username, email: email ? `${username}@${EMAIL_DOMAIN}` : null, phone, password_hash: passwordHash, full_name: fullName,
      address: addr, status, must_change_password: mustChange, failed_login_count: 0, created_at: createdAt,
    });
    for (const role of roles) {
      S.add('user_roles', { user_id: id, role_id: keep.roleId[role], assigned_at: createdAt });
    }
    const info = { id, fullName, username, roles: new Set(roles), status, gender, createdAt, email: !!email, phone };
    users.set(id, info);
    return info;
  }

  const admins = [
    addUser({ fullName: 'Nguyễn Quốc Huy', username: 'sa.huynq', roles: ['SYSTEM_ADMIN'], phone: '0905000001', createdAt: '2025-08-01 08:00:00+07' }),
    addUser({ fullName: 'Lê Thị Hồng', username: 'sa.honglt', roles: ['SYSTEM_ADMIN'], phone: '0905000002', createdAt: '2025-08-01 08:05:00+07' }),
  ];
  const managers = [
    addUser({ fullName: 'Nguyễn Văn Bình', username: 'sm.binhnv', roles: ['SCHOOL_MANAGER'], phone: '0905000011', createdAt: '2025-08-02 08:00:00+07', addr: '45 Lê Lợi, Phường Hải Châu, TP. Đà Nẵng' }),
    addUser({ fullName: 'Lê Thị Thu Hà', username: 'sm.haltt', roles: ['SCHOOL_MANAGER'], phone: '0905000012', createdAt: '2025-08-02 08:10:00+07', addr: '12 Hoàng Diệu, Phường Hải Châu, TP. Đà Nẵng' }),
  ];
  const [SM1, SM2] = managers;
  const [SA1, SA2] = admins;

  // Teachers
  const teachers = [];
  let teacherSeq = 0;
  function addTeacher(subjects, { createdAt = '2025-08-10 08:30:00+07', status = 'ACTIVE', spare = false } = {}) {
    teacherSeq += 1;
    const gender = rand.chance(0.65) ? 'FEMALE' : 'MALE';
    const fullName = personName(rand, gender);
    const code = `GV${String(teacherSeq).padStart(6, '0')}`;
    const u = addUser({
      fullName, username: `${baseUsername(fullName)}${code.toLowerCase()}`, roles: ['TEACHER'],
      phone: `0912${String(phoneSeq.teacher++).padStart(6, '0')}`, createdAt, status, addr: address(rand), gender,
    });
    const id = S.add('teachers', { user_id: u.id, teacher_code: code, department: deptOf[subjects[0]] });
    const t = { id, user: u, subjects: [...subjects], code, spare, load: {}, homeroomOf: {} };
    for (const code2 of subjects) S.add('teacher_subjects', { teacher_id: id, subject_id: subj[code2].id });
    teachers.push(t);
    return t;
  }
  for (const plan of TEACHER_PLAN) addTeacher(plan);
  const lockedTeacher = addTeacher(['VAN'], { status: 'LOCKED' }); // taught in 2025-2026, left the school in June 2026
  const spareTeachers = [
    addTeacher(['TOAN'], { createdAt: '2026-11-20 09:00:00+07', spare: true }),
    addTeacher(['ANH'], { createdAt: '2026-11-20 09:05:00+07', spare: true }),
  ];
  const teacherByUser = new Map(teachers.map((t) => [t.user.id, t]));

  // Students per cohort (K24 graduated in 2026; K27 started grade 10 in 2026)
  let studentSeq = 0;
  const students = [];
  function addStudent({ birthYear, createdAt, email = rand.chance(0.45), mustChange = false, status = 'ACTIVE', family = null, gender = null }) {
    studentSeq += 1;
    const g = gender ?? (rand.chance(0.5) ? 'MALE' : 'FEMALE');
    const fullName = personName(rand, g, family);
    const code = `HS${String(studentSeq).padStart(6, '0')}`;
    const addr = address(rand);
    const u = addUser({
      fullName, username: `${baseUsername(fullName)}${code.toLowerCase()}`, roles: ['STUDENT'], email,
      phone: rand.chance(0.35) ? `0388${String(phoneSeq.student++).padStart(6, '0')}` : null,
      createdAt, status, mustChange, addr, gender: g,
    });
    const dob = `${birthYear}-${String(rand.int(1, 12)).padStart(2, '0')}-${String(rand.int(1, 28)).padStart(2, '0')}`;
    const id = S.add('students', { user_id: u.id, student_code: code, dob, gender: g });
    const st = { id, user: u, code, addr, ability: Math.max(4.2, Math.min(9.6, rand.normal(6.9, 1.05))), aff: {}, parents: [], enrollments: [] };
    students.push(st);
    return st;
  }
  const cohorts = { K24: [], K25: [], K26: [], K27: [] };
  const COHORT_INFO = { K24: [2008, '2025-08-20 09:00:00+07'], K25: [2009, '2025-08-20 09:00:00+07'], K26: [2010, '2025-08-20 09:00:00+07'], K27: [2011, '2026-08-18 09:00:00+07'] };
  const SIZES = [35, 36, 34, 35];
  for (const k of Object.keys(cohorts)) {
    const [birthYear, createdAt] = COHORT_INFO[k];
    for (let c = 0; c < 4; c += 1) {
      const list = [];
      for (let i = 0; i < SIZES[c]; i += 1) list.push(addStudent({ birthYear, createdAt }));
      cohorts[k].push(list);
    }
  }
  // Twins in 10A1 (2026-2027): one parent with two children in the same class.
  const twinFamily = 'Phạm';
  const twins = [
    addStudent({ birthYear: 2011, createdAt: '2026-08-18 09:00:00+07', family: twinFamily, gender: 'MALE' }),
    addStudent({ birthYear: 2011, createdAt: '2026-08-18 09:00:00+07', family: twinFamily, gender: 'FEMALE' }),
  ];
  twins[1].user.address = twins[0].addr;
  cohorts.K27[0].push(...twins);
  // New students not in any class yet (UC-28 / UC-27 can place them).
  const newcomers = Array.from({ length: 4 }, () => addStudent({ birthYear: 2011, createdAt: ago(5, '10:00') }));
  // A few first sign-ins still owed.
  cohorts.K27[1][3].user.mustChange = true;
  cohorts.K27[2][7].user.mustChange = true;

  // Parents
  const parents = [];
  function addParent({ gender, family, occupationOf = null, createdAt, addr, rel }) {
    const fullName = personName(rand, gender, family);
    const base = `ph.${baseUsername(fullName)}`;
    const n = usedParentNames.get(base) ?? 0;
    usedParentNames.set(base, n + 1);
    const username = n === 0 ? base : `${base}${n}`;
    const u = addUser({
      fullName, username, roles: ['PARENT'], email: rand.chance(0.55), phone: `0935${String(phoneSeq.parent++).padStart(6, '0')}`,
      createdAt, addr, gender,
    });
    const id = S.add('parents', { user_id: u.id, occupation: occupationOf ?? rand.pick(OCCUPATIONS) });
    const p = { id, user: u, children: [], rel };
    parents.push(p);
    return p;
  }
  const link = (st, p, rel, at) => {
    S.add('student_parents', { student_id: st.id, parent_id: p.id, relationship_type: rel, linked_at: at });
    st.parents.push(p);
    p.children.push(st);
  };
  const allStudents = students.filter((s) => !newcomers.includes(s));
  const familyPool = [];
  for (const st of [...allStudents, ...newcomers]) {
    const at = st.user.createdAt.replace('09:00:00', '10:30:00');
    if (twins[1] === st) { // twins share the parents of the first twin
      for (const p of twins[0].parents) link(st, p, p.rel, at);
      continue;
    }
    // Siblings in another cohort share the parents (about 1 student in 20).
    const sibling = familyPool.length > 30 && rand.chance(0.05) ? rand.pick(familyPool) : null;
    if (sibling && sibling.parents.length && familyOf(sibling.user.fullName) === familyOf(st.user.fullName) && sibling !== st) {
      for (const p of sibling.parents) link(st, p, p.rel, at);
      continue;
    }
    const kind = st === twins[0] ? 'BOTH' : rand.weighted([['BOTH', 52], ['MOTHER', 30], ['FATHER', 13], ['GUARDIAN', 3], ['NONE', 2]]);
    const fam = familyOf(st.user.fullName);
    if (kind === 'BOTH' || kind === 'FATHER') link(st, addParent({ gender: 'MALE', family: fam, createdAt: at, addr: st.addr, rel: 'FATHER' }), 'FATHER', at);
    if (kind === 'BOTH' || kind === 'MOTHER') link(st, addParent({ gender: 'FEMALE', family: null, createdAt: at, addr: st.addr, rel: 'MOTHER' }), 'MOTHER', at);
    if (kind === 'GUARDIAN') link(st, addParent({ gender: rand.chance(0.5) ? 'MALE' : 'FEMALE', family: fam, occupationOf: 'Hưu trí', createdAt: at, addr: st.addr, rel: 'GUARDIAN' }), 'GUARDIAN', at);
    if (st.parents.length) familyPool.push(st);
  }
  // Teacher who is also a parent (Teacher + Parent roles) of a grade 10 student of 2026-2027.
  const dualTeacher = teachers[5]; // a Ngữ văn teacher
  {
    const child = cohorts.K27[2].find((s) => s.parents.length === 1 && s.parents[0].rel === 'FATHER')
      ?? cohorts.K27[2].find((s) => s.parents.length === 1);
    S.add('user_roles', { user_id: dualTeacher.user.id, role_id: keep.roleId.PARENT, assigned_at: '2026-08-19 15:00:00+07' });
    dualTeacher.user.roles.add('PARENT');
    const pid = S.add('parents', { user_id: dualTeacher.user.id, occupation: 'Giáo viên' });
    const p = { id: pid, user: dualTeacher.user, children: [], rel: 'MOTHER' };
    parents.push(p);
    link(child, p, dualTeacher.user.gender === 'MALE' ? 'FATHER' : 'MOTHER', '2026-08-19 15:05:00+07');
    dualTeacher.childOf = child;
  }
  const lockedParent = parents.find((p) => p.children.length === 1 && p.children[0].parents.length === 2 && p.user.id > parents[40].user.id);
  lockedParent.user.status = 'LOCKED';

  // ---------- 6. classes and enrollments ----------
  const classes = [];
  function addClass(year, grade, letter, createdAt) {
    const name = `${grade}${letter}1`;
    const id = S.add('classes', { class_name: name, grade_level_id: gradeId[grade], school_year_id: year.id, track_id: trackId[`${grade}-${letter}`], homeroom_teacher_id: null });
    const track = TRACKS.find((t) => t.letter === letter);
    const c = { id, name, grade, letter, year, track, createdAt, students: [], homeroom: null, assign: {}, groups: {}, room: null };
    classes.push(c);
    return c;
  }
  const LETTERS = ['A', 'B', 'C', 'D'];
  const enroll = (st, c, { at, status = 'STUDYING', leftAt = null, nickname = null } = {}) => {
    const id = S.add('class_enrollments', { student_id: st.id, class_id: c.id, nickname, status, enrolled_at: at, left_at: leftAt });
    const e = { id, st, c, at, status, leftAt };
    st.enrollments.push(e);
    c.students.push(e);
    return e;
  };
  const byKey = {};
  for (const y of YEARS) {
    const created = y === Y1 ? '2025-08-10 08:00:00+07' : y === Y2 ? '2026-08-10 08:00:00+07' : ago(5, '09:30');
    for (const g of ['10', '11', '12']) LETTERS.forEach((l) => { byKey[`${y.name}-${g}${l}`] = addClass(y, g, l, created); });
  }
  let room = 101;
  for (const c of classes.filter((x) => x.year === Y2)) c.room = `P.${room++}`;
  room = 101;
  for (const c of classes.filter((x) => x.year === Y1)) c.room = `P.${room++}`;
  const cls = (year, name) => byKey[`${year.name}-${name.slice(0, 2)}${name[2]}`];

  const Y1_ENROLL = '2025-08-20 09:00:00+07';
  const Y2_PROMOTE = '2026-08-15 09:00:00+07';
  const Y2_IMPORT = '2026-08-18 09:30:00+07';
  LETTERS.forEach((l, i) => {
    for (const st of cohorts.K24[i]) enroll(st, cls(Y1, `12${l}1`), { at: Y1_ENROLL });
    for (const st of cohorts.K25[i]) enroll(st, cls(Y1, `11${l}1`), { at: Y1_ENROLL });
    for (const st of cohorts.K26[i]) enroll(st, cls(Y1, `10${l}1`), { at: Y1_ENROLL });
  });
  const repeater = cohorts.K25[1][5]; // repeats grade 11 in 2026-2027
  LETTERS.forEach((l, i) => {
    for (const st of cohorts.K25[i]) if (st !== repeater) enroll(st, cls(Y2, `12${l}1`), { at: Y2_PROMOTE });
    for (const st of cohorts.K26[i]) enroll(st, cls(Y2, `11${l}1`), { at: Y2_PROMOTE });
    for (const st of cohorts.K27[i]) enroll(st, cls(Y2, `10${l}1`), { at: Y2_IMPORT });
  });
  enroll(repeater, cls(Y2, '11B1'), { at: Y2_PROMOTE });
  repeater.ability = 4.6;
  // Transfer inside 2026-2027: 11C1 -> 11D1 on 12/10/2026.
  const TRANSFER_AT = '2026-10-12 10:15:00+07';
  const transferred = cohorts.K26[2][4];
  {
    const old = transferred.enrollments.find((e) => e.c.year === Y2);
    old.status = 'TRANSFERRED';
    old.leftAt = TRANSFER_AT;
    const row = S.rows('class_enrollments').find((r) => r.enrollment_id === old.id);
    row.status = 'TRANSFERRED';
    row.left_at = TRANSFER_AT;
    enroll(transferred, cls(Y2, '11D1'), { at: TRANSFER_AT });
  }
  // A student who left the school (account locked, enrollment DROPPED) on 02/11/2026.
  const DROP_AT = '2026-11-02 08:00:00+07';
  const dropped = cohorts.K27[3][10];
  {
    const e = dropped.enrollments[0];
    e.status = 'DROPPED';
    e.leftAt = DROP_AT;
    const row = S.rows('class_enrollments').find((r) => r.enrollment_id === e.id);
    row.status = 'DROPPED';
    row.left_at = DROP_AT;
    dropped.user.status = 'LOCKED';
  }
  // Nicknames set by the homeroom teacher (3 per class of the current year).
  for (const c of classes.filter((x) => x.year === Y2)) {
    for (const e of rand.sample(c.students.filter((x) => x.status === 'STUDYING'), 3)) {
      S.rows('class_enrollments').find((r) => r.enrollment_id === e.id).nickname = rand.pick(C.NICKNAMES);
    }
  }
  const studying = (c) => c.students.filter((e) => e.status === 'STUDYING');

  // ---------- 7. homeroom teachers, teaching assignments ----------
  const regular = teachers.filter((t) => !t.spare && t !== lockedTeacher);
  function planYear(year) {
    const yc = classes.filter((c) => c.year === year);
    const pool = year === Y1 ? [...regular, lockedTeacher] : regular;
    const load = new Map(pool.map((t) => [t, 0]));
    // Homerooms: one per class, never the QPAN-only teacher.
    const candidates = rand.shuffle(pool.filter((t) => t !== lockedTeacher && !(t.subjects.length === 1 && t.subjects[0] === 'QPAN')));
    if (year === Y1) candidates.unshift(lockedTeacher);
    yc.forEach((c, i) => {
      const t = candidates[i];
      c.homeroom = t;
      t.homeroomOf[year.name] = c;
      load.set(t, load.get(t) + c.track.periods.HDTN);
      S.rows('classes').find((r) => r.class_id === c.id).homeroom_teacher_id = t.id;
    });
    // Subjects: the homeroom teacher takes their own subject in their class when possible, else the least loaded.
    for (const c of yc) {
      for (const [code, periods] of Object.entries(c.track.periods)) {
        let t;
        if (code === 'HDTN') t = c.homeroom;
        else if (c.homeroom.subjects.includes(code)) t = c.homeroom;
        else {
          const able = pool.filter((x) => x.subjects.includes(code));
          t = able.sort((a, b) => load.get(a) - load.get(b) || a.id - b.id)[0];
        }
        load.set(t, load.get(t) + periods);
        c.assign[code] = t;
      }
    }
    for (const [t, l] of load) {
      t.load[year.name] = l;
      if (l > 25) throw new Error(`Teacher ${t.code} has ${l} periods in ${year.name}`);
    }
    // HĐTN goes to the homeroom teacher: it is one of their subjects (business-rules §4).
    for (const c of yc) {
      const t = c.homeroom;
      if (!t.subjects.includes('HDTN')) {
        t.subjects.push('HDTN');
        S.add('teacher_subjects', { teacher_id: t.id, subject_id: subj.HDTN.id });
      }
    }
  }
  planYear(Y1);
  planYear(Y2);
  const y2Classes = classes.filter((c) => c.year === Y2);
  const pattern = schedule(rand, y2Classes);
  const assignments = []; // { c, code, t, start, end }
  for (const c of classes.filter((x) => x.year !== Y3)) {
    for (const [code, t] of Object.entries(c.assign)) assignments.push({ c, code, t, start: c.year.start, end: c.year.end });
  }
  // Ngữ văn of 12C1 changes teacher from 16/11/2026 (saved on 13/11): history kept as two assignments.
  const changeClass = cls(Y2, '12C1');
  const vanOld = changeClass.assign.VAN;
  // The new teacher must be free in every Ngữ văn period of 12C1 (no clash in the generated periods).
  const vanCells = [...pattern.get(changeClass)].filter(([, code]) => code === 'VAN').map(([cell]) => cell);
  const busyAt = (t, cell) => y2Classes.some((x) => pattern.get(x).has(cell) && x.assign[pattern.get(x).get(cell)] === t);
  const vanNew = regular.filter((t) => t.subjects.includes('VAN') && t !== vanOld && vanCells.every((cell) => !busyAt(t, cell)))
    .sort((a, b) => a.load[Y2.name] - b.load[Y2.name])[0];
  if (!vanNew) throw new Error('No Ngữ văn teacher is free for the 12C1 change');
  {
    const a = assignments.find((x) => x.c === changeClass && x.code === 'VAN');
    a.end = '2026-11-15';
    assignments.push({ c: changeClass, code: 'VAN', t: vanNew, start: '2026-11-16', end: Y2.end, savedAt: '2026-11-13 10:20:00+07' });
  }
  for (const a of assignments) {
    a.id = S.add('teaching_assignments', { class_id: a.c.id, subject_id: subj[a.code].id, teacher_id: a.t.id, start_date: a.start, end_date: a.end });
  }
  const teacherOn = (c, code, date) => assignments.find((a) => a.c === c && a.code === code && a.start <= date && date <= a.end)?.t;

  // ---------- 8. timetables (2026-2027, semester I) ----------
  const TT_START = '2026-09-07';
  const TT_END = Y2.semesters[0].end;
  const roomFor = (c, code) => (code === 'TIN' ? 'Phòng máy 1' : code === 'GDTC' || code === 'QPAN' ? 'Sân thể dục' : c.room);
  const tables = []; // { c, start, end, entries }
  for (const c of y2Classes) {
    const created = '2026-09-01 15:00:00+07';
    if (c.name === '10A1') {
      // A change saved on 19/10/2026 08:00 from that day: the first version is kept for 07/09–18/10 (history, §10).
      const changed = '2026-10-19 08:00:00+07';
      const second = swapTwo(rand, pattern, c, y2Classes);
      const orig = S.add('timetables', { class_id: c.id, start_date: TT_START, end_date: TT_END, created_by: SM1.id, created_at: created, deleted_at: changed });
      const kept = S.add('timetables', { class_id: c.id, start_date: TT_START, end_date: '2026-10-18', created_by: SM1.id, created_at: created });
      const next = S.add('timetables', { class_id: c.id, start_date: '2026-10-19', end_date: TT_END, created_by: SM2.id, created_at: changed });
      addEntries(orig, c, pattern.get(c));
      addEntries(kept, c, pattern.get(c));
      addEntries(next, c, second);
      tables.push({ c, start: TT_START, end: '2026-10-18', cells: pattern.get(c) }, { c, start: '2026-10-19', end: TT_END, cells: second });
    } else {
      const id = S.add('timetables', { class_id: c.id, start_date: TT_START, end_date: TT_END, created_by: SM1.id, created_at: created });
      addEntries(id, c, pattern.get(c));
      tables.push({ c, start: TT_START, end: TT_END, cells: pattern.get(c) });
    }
  }
  function addEntries(timetableId, c, cells) {
    for (const [key, code] of cells) {
      const [weekday, period] = key.split('-').map(Number);
      S.add('timetable_entries', { timetable_id: timetableId, weekday, slot_id: slotByPeriod[period].slot_id, subject_id: subj[code].id, room: roomFor(c, code) });
    }
  }
  const slotsByClassDate = new Map();
  for (const tt of tables) {
    for (let d = tt.start; d <= tt.end; d = addDays(d, 1)) {
      const wd = isoWeekday(d);
      if (wd === 7) continue;
      for (const [key, code] of tt.cells) {
        const [weekday, period] = key.split('-').map(Number);
        if (weekday !== wd) continue;
        const t = teacherOn(tt.c, code, d);
        const id = S.add('timetable_slots', { class_id: tt.c.id, subject_id: subj[code].id, teacher_id: t.id, slot_id: slotByPeriod[period].slot_id, date: d, room: roomFor(tt.c, code) });
        const k = `${tt.c.id}|${d}`;
        if (!slotsByClassDate.has(k)) slotsByClassDate.set(k, []);
        slotsByClassDate.get(k).push({ id, period, code, t });
      }
    }
  }

  // ---------- 9. groups and members ----------
  const members = new Map(); // groupId -> [{ userId, joinedAt, leftAt, kind, memberId }]
  const groupInfo = new Map();
  function addGroup({ classId = null, name, type, createdBy, createdAt, requireApproval = true, leaderId = null, directKey = null, deletedAt = null }) {
    const id = S.add('groups', { class_id: classId, group_name: name, group_type: type, direct_key: directKey, require_approval: requireApproval, created_by: createdBy, created_at: createdAt, leader_id: leaderId, deleted_at: deletedAt });
    members.set(id, []);
    groupInfo.set(id, { id, name, type, classId, createdAt });
    return id;
  }
  function join(groupId, userId, joinedAt, kind, leftAt = null) {
    const list = members.get(groupId);
    if (list.some((m) => m.userId === userId && !m.leftAt)) return null;
    const m = { groupId, userId, joinedAt, leftAt, kind, lastReadAt: null, hiddenAt: null };
    list.push(m);
    return m;
  }
  const activeAt = (groupId, at) => members.get(groupId).filter((m) => m.joinedAt <= at && (!m.leftAt || m.leftAt > at));

  const teacherGroup = addGroup({ name: 'Giáo viên toàn trường', type: 'TEACHER_SCHOOL', createdBy: SM1.id, createdAt: '2025-08-12 08:00:00+07' });
  for (const sm of managers) join(teacherGroup, sm.id, '2025-08-12 08:00:00+07', 'SM');
  for (const t of teachers) join(teacherGroup, t.user.id, t.user.createdAt < '2025-08-12' ? '2025-08-12 08:00:00+07' : t.user.createdAt, 'TEACHER');

  for (const c of classes) {
    c.groups.GENERAL = addGroup({ classId: c.id, name: c.name, type: 'GENERAL', createdBy: SM1.id, createdAt: c.createdAt });
    c.groups.STUDENT = addGroup({ classId: c.id, name: `${c.name} – Học sinh`, type: 'STUDENT', createdBy: SM1.id, createdAt: c.createdAt });
    c.groups.PARENT = addGroup({ classId: c.id, name: `${c.name} – Phụ huynh`, type: 'PARENT', createdBy: SM1.id, createdAt: c.createdAt });
    if (c.year === Y3) continue;
    const teacherAt = c.year === Y1 ? '2025-08-25 14:00:00+07' : '2026-08-25 14:00:00+07';
    for (const g of ['GENERAL', 'STUDENT', 'PARENT']) join(c.groups[g], c.homeroom.user.id, teacherAt, 'HOMEROOM');
    for (const a of assignments.filter((x) => x.c === c)) join(c.groups.GENERAL, a.t.user.id, a.savedAt ?? teacherAt, 'TEACHER');
    for (const e of c.students) {
      const leftAt = e.status === 'STUDYING' ? null : e.leftAt;
      join(c.groups.GENERAL, e.st.user.id, e.at, 'STUDENT', leftAt);
      join(c.groups.STUDENT, e.st.user.id, e.at, 'STUDENT', leftAt);
      for (const p of e.st.parents) {
        // A parent leaves the class groups only when no other child still studies there.
        const other = c.students.some((x) => x !== e && x.status === 'STUDYING' && x.st.parents.includes(p));
        const pLeft = leftAt && !other ? leftAt : null;
        const at = p.user.createdAt > e.at ? p.user.createdAt : e.at;
        for (const g of ['GENERAL', 'PARENT']) {
          const existing = members.get(c.groups[g]).find((m) => m.userId === p.user.id && !m.leftAt);
          if (existing) {
            if (existing.kind === 'TEACHER' || existing.kind === 'HOMEROOM') existing.alsoParent = true;
            continue;
          }
          join(c.groups[g], p.user.id, at, 'PARENT', pLeft);
        }
      }
    }
  }

  // ---------- helpers: notifications ----------
  const notifications = [];
  function notify({ type, title, detail = null, personal = false, targetType, targetId, createdBy = null, at, recipients, readProb = null }) {
    const id = S.add('notifications', { type, title: [...title].slice(0, 255).join(''), detail, is_personal: personal, target_type: targetType, target_id: targetId, created_by: createdBy, created_at: at });
    const seen = new Set();
    const age = (Date.parse(`${today}T07:00:00+07:00`) - Date.parse(at.replace(' ', 'T').replace('+07', '+07:00'))) / 86400000;
    const p = readProb ?? (age > 14 ? 0.9 : age > 4 ? 0.7 : 0.3);
    for (const r of recipients) {
      const key = `${r.userId}|${r.role}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const read = rand.chance(p) ? addMinutesTs(at, rand.int(5, 60 * 30)) : null;
      S.add('notification_recipients', { notification_id: id, user_id: r.userId, role_code: r.role, student_id: r.studentId ?? null, read_at: read && read < ts(today, '07:00') ? read : null });
    }
    notifications.push(id);
    return id;
  }
  const roleOfKind = { HOMEROOM: 'TEACHER', TEACHER: 'TEACHER', STUDENT: 'STUDENT', PARENT: 'PARENT', SM: 'SCHOOL_MANAGER' };
  const activeUser = (id) => users.get(id).status === 'ACTIVE';
  const feedRecipients = (groupId, at, exceptId) => activeAt(groupId, at)
    .filter((m) => m.userId !== exceptId && activeUser(m.userId))
    .flatMap((m) => {
      const out = [{ userId: m.userId, role: roleOfKind[m.kind] }];
      if (m.alsoParent) out.push({ userId: m.userId, role: 'PARENT' });
      return out;
    });
  const rolesOf = (userId) => [...users.get(userId).roles].filter((r) => r !== 'SYSTEM_ADMIN');

  // ---------- 10. chats ----------
  const messages = [];
  function say(groupId, senderId, content, at, extra = {}) {
    const id = S.add('messages', {
      group_id: groupId, sender_id: senderId, content, sent_at: at, message_type: 'TEXT',
      client_message_id: crypto.randomUUID(), reply_to_message_id: extra.replyTo ?? null,
      deleted_for_everyone_at: extra.deletedAt ?? null, deleted_for_everyone_by: extra.deletedBy ?? null,
    });
    const m = { id, groupId, senderId, at, content };
    messages.push(m);
    return m;
  }
  function system(groupId, actorId, event, at, { content = null, target = null } = {}) {
    const id = S.add('messages', { group_id: groupId, sender_id: actorId, content, sent_at: at, message_type: 'SYSTEM', system_event: event, target_user_id: target });
    messages.push({ id, groupId, senderId: actorId, at, system: true });
    return id;
  }
  // Times spread from a start, a few minutes to a few days apart, never after yesterday evening.
  function timeline(start, count, { minGap = 3, maxGap = 600, end = ts(yesterday, '21:30') } = {}) {
    const out = [];
    let t = start;
    for (let i = 0; i < count; i += 1) {
      t = addMinutesTs(t, rand.int(minGap, maxGap));
      const hour = Number(t.slice(11, 13));
      if (hour < 6 || hour > 22) t = `${addDays(t.slice(0, 10), hour > 22 ? 1 : 0)} 0${rand.int(6, 9)}:${String(rand.int(0, 59)).padStart(2, '0')}:00+07`;
      if (t > end) break;
      out.push(t);
    }
    return out;
  }
  const pickMember = (groupId, kinds, at) => {
    const list = activeAt(groupId, at).filter((m) => kinds.includes(m.kind) && activeUser(m.userId));
    return list.length ? rand.pick(list).userId : null;
  };
  function react(m, groupId) {
    const pool = activeAt(groupId, m.at).filter((x) => x.userId !== m.senderId);
    for (const r of rand.sample(pool, rand.int(1, Math.min(4, pool.length)))) {
      S.add('message_reactions', { message_id: m.id, user_id: r.userId, reaction_code: rand.pick(['LIKE', 'LIKE', 'LOVE', 'HAHA', 'WOW', 'THANKS']), created_at: addMinutesTs(m.at, rand.int(1, 120)) });
    }
  }

  // Class chats (current year: full; last year: a short history)
  for (const c of classes.filter((x) => x.year !== Y3)) {
    const current = c.year === Y2;
    const g = c.groups.GENERAL;
    const start = current ? '2026-08-26 19:00:00+07' : '2025-08-26 19:00:00+07';
    const lines = current ? C.CHAT_GENERAL : C.CHAT_GENERAL.slice(0, 6);
    const times = timeline(start, lines.length, { maxGap: current ? 4000 : 9000, end: current ? ts(yesterday, '21:30') : '2026-05-20 21:00:00+07' });
    times.forEach((at, i) => {
      const [kind, text] = lines[i];
      const sender = kind === 'HOMEROOM' ? c.homeroom.user.id : pickMember(g, [kind], at);
      if (!sender) return;
      const m = say(g, sender, text, at);
      if (rand.chance(0.25)) react(m, g);
    });
    // Student chat
    const sg = c.groups.STUDENT;
    const sLines = current ? rand.sample(C.CHAT_STUDENT, rand.int(12, C.CHAT_STUDENT.length)) : rand.sample(C.CHAT_STUDENT, 6);
    let prev = null;
    timeline(current ? '2026-09-06 18:00:00+07' : '2025-09-06 18:00:00+07', sLines.length, { maxGap: current ? 5000 : 12000, end: current ? ts(yesterday, '22:00') : '2026-05-25 21:00:00+07' })
      .forEach((at, i) => {
        const sender = pickMember(sg, ['STUDENT'], at);
        if (!sender) return;
        const m = say(sg, sender, sLines[i], at, { replyTo: prev && rand.chance(0.2) ? prev.id : null });
        if (rand.chance(0.3)) react(m, sg);
        prev = m;
      });
    // Parent chat
    const pg = c.groups.PARENT;
    const pLines = current ? C.CHAT_PARENT : C.CHAT_PARENT.slice(0, 4);
    timeline(current ? '2026-08-27 20:00:00+07' : '2025-08-27 20:00:00+07', pLines.length, { maxGap: current ? 7000 : 15000, end: current ? ts(yesterday, '21:00') : '2026-05-25 21:00:00+07' })
      .forEach((at, i) => {
        const homeroomTurn = /cô sẽ|nhắc con ôn tập/.test(pLines[i]);
        const sender = homeroomTurn ? c.homeroom.user.id : pickMember(pg, ['PARENT'], at);
        if (sender) say(pg, sender, pLines[i], at);
      });
  }
  // Teacher group chat
  timeline('2026-09-02 16:00:00+07', C.CHAT_TEACHER_GROUP.length, { maxGap: 9000 }).forEach((at, i) => {
    const sender = i === 0 || i === 2 ? SM1.id : pickMember(teacherGroup, ['TEACHER'], at);
    const m = say(teacherGroup, sender, C.CHAT_TEACHER_GROUP[i], at);
    if (rand.chance(0.3)) react(m, teacherGroup);
  });

  // A message recalled by its sender (delete for everyone, within the time limit) in 10A1 – Học sinh.
  const c10A1 = cls(Y2, '10A1');
  {
    const g = c10A1.groups.STUDENT;
    const sender = studying(c10A1)[2].st.user.id;
    const at = ago(3, '20:15');
    say(g, sender, 'Mình gửi nhầm, xin lỗi mọi người.', at, { deletedAt: addMinutesTs(at, 1), deletedBy: sender });
    // "Delete for me" by two students
    const someone = messages.filter((m) => m.groupId === g && !m.system).slice(0, 2);
    for (const m of someone) S.add('message_user_deletions', { message_id: m.id, user_id: studying(c10A1)[5].st.user.id, deleted_at: ago(2, '21:00') });
  }
  // Files sent in chats
  const attachmentsToUpload = [];
  function attach(row, file) {
    const id = S.add('attachments', { ...row, file_url: 'PENDING', storage_key: null, bucket: null });
    attachmentsToUpload.push({ id, file });
    return id;
  }
  {
    const g = c10A1.groups.GENERAL;
    const at = ago(6, '19:40');
    const m = say(g, c10A1.homeroom.user.id, 'Cô gửi lịch kiểm tra giữa kỳ của lớp.', at);
    attach({ message_id: m.id, file_name: 'lich-kiem-tra-giua-ky-10A1.pdf', mime_type: 'application/pdf', size_bytes: 0, uploaded_by: m.senderId, created_at: at },
      { folder: `messages/${g}`, ext: '.pdf', lines: ['Lich kiem tra giua ky I - Lop 10A1', 'Toan: 02/11/2026', 'Ngu van: 04/11/2026', 'Tieng Anh: 06/11/2026'] });
    const sg = c10A1.groups.STUDENT;
    const m2 = say(sg, studying(c10A1)[1].st.user.id, null, ago(4, '21:10'));
    attach({ message_id: m2.id, file_name: 'anh-bang-ghi-bai.png', mime_type: 'image/png', size_bytes: 0, uploaded_by: m2.senderId, created_at: m2.at }, { folder: `messages/${sg}`, ext: '.png', seed: 11 });
  }

  // Moderation: a message hidden automatically, message reports (pending, support, resolved, dismissed).
  const ruleId = (pattern) => {
    const r = keep.rules.find((x) => x.pattern === pattern && !x.deleted_at);
    if (!r) throw new Error(`Moderation rule "${pattern}" not found in the kept rules`);
    return r.rule_id;
  };
  const c11A1 = cls(Y2, '11A1');
  const c12D1 = cls(Y2, '12D1');
  const violations = [];
  function violation(row) {
    const id = S.add('moderation_violations', row);
    violations.push(id);
    return id;
  }
  function hiddenNotice({ type, targetType, targetId, authorId, noun, where, category, at, report = false }) {
    const label = { HARASSMENT: 'Xúc phạm, quấy rối', INAPPROPRIATE_LANGUAGE: 'Ngôn từ thô tục', VIOLENCE: 'Bạo lực, đe doạ', SPAM: 'Spam' }[category] ?? category;
    const how = report ? 'đã bị ẩn sau khi được báo cáo và xem xét' : 'đã được hệ thống tự động ẩn';
    const advice = noun === 'Tin nhắn' ? 'Vui lòng giữ lời lẽ phù hợp khi nhắn tin.' : 'Vui lòng giữ lời lẽ phù hợp khi bình luận.';
    notify({ type, title: `${noun} của bạn đã bị ẩn`, detail: `${noun} của bạn ${where} ${how} vì vi phạm quy chuẩn cộng đồng: ${label}. ${advice}`,
      personal: true, targetType, targetId, at, recipients: rolesOf(authorId).map((role) => ({ userId: authorId, role })) });
  }
  {
    const g = c11A1.groups.STUDENT;
    const author = studying(c11A1)[7].st.user.id;
    const at = ago(9, '21:05');
    const m = say(g, author, C.HIDDEN_MESSAGE, at, { deletedAt: at, deletedBy: null });
    violation({ content_type: 'MESSAGE', message_id: m.id, author_id: author, class_id: c11A1.id, source: 'AUTO', category: 'HARASSMENT', rule_ids: [ruleId('câm mồm')], status: 'ACTIVE', created_at: at });
    hiddenNotice({ type: 'CHAT', targetType: 'CHAT', targetId: g, authorId: author, noun: 'Tin nhắn', where: `trong nhóm ${c11A1.name} – Học sinh`, category: 'HARASSMENT', at });
  }
  const reportNotice = ({ support, kind, targetId, at, to }) => {
    const src = {
      MESSAGE: ['MESSAGE_REPORT', 'một tin nhắn', 'hàng đợi báo cáo tin nhắn'],
      SCHOOL: ['COMMENT_REPORT', 'một bình luận', 'hàng đợi báo cáo bình luận'],
      GROUP: ['GROUP_COMMENT_REPORT', 'một bình luận', 'Báo cáo bình luận nhóm'],
    }[kind];
    notify({ type: 'SYSTEM', title: support ? 'Có báo cáo cần được hỗ trợ' : 'Có báo cáo mới',
      detail: support ? `Có báo cáo “Cần được hỗ trợ” về ${src[1]}. Vui lòng mở ${src[2]} để xem và ghi nhận kết quả hỗ trợ.`
        : `Có báo cáo mới về ${src[1]}. Vui lòng mở ${src[2]} để xem xét.`,
      personal: true, targetType: src[0], targetId, at, recipients: to, readProb: 0 });
  };
  const smRecipients = managers.map((m) => ({ userId: m.id, role: 'SCHOOL_MANAGER' }));
  {
    const g = c12D1.groups.STUDENT;
    const st = studying(c12D1).map((e) => e.st.user.id);
    // pending SPAM, reported by two students
    const spam = say(g, st[3], C.REPORTED_MESSAGES.spam, ago(2, '20:30'));
    S.add('message_reports', { message_id: spam.id, reported_by: st[8], reason: 'SPAM', status: 'PENDING', created_at: ago(2, '20:45') });
    S.add('message_reports', { message_id: spam.id, reported_by: st[11], reason: 'SPAM', note: 'Quảng cáo kiếm tiền trong nhóm lớp', status: 'PENDING', created_at: ago(1, '07:10') });
    reportNotice({ kind: 'MESSAGE', targetId: spam.id, at: ago(2, '20:45'), to: smRecipients });
    // pending NEEDS_SUPPORT
    const sup = say(g, st[14], C.REPORTED_MESSAGES.support, ago(1, '22:10'));
    S.add('message_reports', { message_id: sup.id, reported_by: st[15], reason: 'NEEDS_SUPPORT', note: 'Bạn ấy dạo này rất buồn, mong nhà trường quan tâm', status: 'PENDING', created_at: ago(1, '22:30') });
    reportNotice({ kind: 'MESSAGE', support: true, targetId: sup.id, at: ago(1, '22:30'), to: smRecipients });
    // resolved: hidden after the report (REPORT violation)
    const rude = say(g, st[20], C.REPORTED_MESSAGES.rude, ago(8, '19:00'));
    const resolvedAt = ago(7, '09:30');
    S.rows('messages').find((r) => r.message_id === rude.id).deleted_for_everyone_at = resolvedAt;
    S.add('message_reports', { message_id: rude.id, reported_by: st[21], reason: 'HARASSMENT', status: 'RESOLVED', resolved_by: SM1.id, resolved_at: resolvedAt, created_at: ago(8, '19:20') });
    violation({ content_type: 'MESSAGE', message_id: rude.id, author_id: st[20], class_id: c12D1.id, source: 'REPORT', category: 'HARASSMENT', rule_ids: null, status: 'ACTIVE', created_at: resolvedAt });
    hiddenNotice({ type: 'CHAT', targetType: 'CHAT', targetId: g, authorId: st[20], noun: 'Tin nhắn', where: `trong nhóm ${c12D1.name} – Học sinh`, category: 'HARASSMENT', at: resolvedAt, report: true });
    S.add('activity_logs', { user_id: SM1.id, action: 'CHAT_CONTEXT_VIEW', target_type: 'MESSAGE', target_id: rude.id, detail: JSON.stringify({ reportMessageId: rude.id, groupId: g, reason: 'Xác minh ngữ cảnh trước khi xử lý báo cáo' }), ip_address: '10.0.0.21', created_at: ago(7, '09:20') });
    S.add('activity_logs', { user_id: SM1.id, action: 'MESSAGE_REPORT_RESOLVE', target_type: 'MESSAGE', target_id: rude.id, detail: JSON.stringify({ messageId: rude.id, action: 'HIDE', hasSupportNote: false, alreadyRemoved: false }), ip_address: '10.0.0.21', created_at: resolvedAt });
    // dismissed (kept)
    const kept = messages.find((m) => m.groupId === g && !m.system && m.senderId !== st[2]);
    if (kept) {
      S.add('message_reports', { message_id: kept.id, reported_by: st[2], reason: 'OTHER', note: 'Bạn ấy nhắn sai thông tin lịch học', status: 'DISMISSED', resolved_by: SM2.id, resolved_at: ago(15, '10:00'), created_at: ago(16, '20:00') });
      S.add('activity_logs', { user_id: SM2.id, action: 'MESSAGE_REPORT_RESOLVE', target_type: 'MESSAGE', target_id: kept.id, detail: JSON.stringify({ messageId: kept.id, action: 'KEEP', hasSupportNote: false, alreadyRemoved: false }), ip_address: '10.0.0.22', created_at: ago(15, '10:00') });
    }
  }

  // Teams
  function team({ c = null, name, creator, others, createdAt, lines, extra = () => {} }) {
    const id = addGroup({ classId: c?.id ?? null, name, type: 'TEAM_CHAT', createdBy: creator, createdAt, requireApproval: false, leaderId: creator });
    join(id, creator, createdAt, 'MEMBER');
    for (const u of others) join(id, u, createdAt, 'MEMBER');
    system(id, creator, 'TEAM_CREATED', createdAt);
    const all = [creator, ...others];
    let last = createdAt;
    timeline(createdAt, lines.length, { maxGap: 2500 }).forEach((at, i) => {
      const m = say(id, rand.pick(all), lines[i], at);
      if (rand.chance(0.3)) react(m, id);
      last = at;
    });
    extra(id, all, last);
    return id;
  }
  const s11A1 = studying(c11A1).map((e) => e.st.user.id);
  team({ c: c11A1, name: 'Nhóm thuyết trình Lịch sử', creator: s11A1[0], others: s11A1.slice(1, 5), createdAt: '2026-10-05 19:30:00+07', lines: C.CHAT_TEAM,
    extra: (id, all, last) => {
      const at = addMinutesTs(last, 60);
      system(id, all[4], 'MEMBER_LEFT', at);
      members.get(id).find((m) => m.userId === all[4]).leftAt = at;
    } });
  const s12D1 = studying(c12D1).map((e) => e.st.user.id);
  team({ c: c12D1, name: 'Nhóm ôn thi', creator: s12D1[1], others: s12D1.slice(2, 7), createdAt: '2026-09-20 20:00:00+07', lines: rand.sample(C.CHAT_TEAM, 8),
    extra: (id, all, last) => {
      system(id, all[2], 'TEAM_RENAMED', addMinutesTs(last, 30), { content: 'Nhóm ôn thi Toán' });
      S.rows('groups').find((r) => r.group_id === id).group_name = 'Nhóm ôn thi Toán';
      system(id, all[0], 'LEADER_CHANGED', addMinutesTs(last, 90), { target: all[3] });
      S.rows('groups').find((r) => r.group_id === id).leader_id = all[3];
      // One member hid the team after the last line (UC-132).
      members.get(id).find((m) => m.userId === all[5]).hiddenAt = addMinutesTs(last, 200);
    } });
  const p10A1 = [...new Set(studying(c10A1).flatMap((e) => e.st.parents).filter((p) => p.user.status === 'ACTIVE').map((p) => p.user.id))];
  team({ c: c10A1, name: 'Ban đại diện phụ huynh 10A1', creator: p10A1[0], others: p10A1.slice(1, 5), createdAt: '2026-09-12 20:30:00+07', lines: C.CHAT_PARENT.slice(0, 7) });
  const mathDept = teachers.filter((t) => deptOf[t.subjects[0]] === DEPARTMENTS[0][0] && t.user.status === 'ACTIVE' && !t.spare).map((t) => t.user.id);
  team({ name: 'Tổ Toán – Khoa học tự nhiên', creator: mathDept[0], others: mathDept.slice(1, 9), createdAt: '2026-09-03 15:00:00+07', lines: ['Họp tổ chiều thứ Năm lúc 15h30 nhé các thầy cô.', 'Đã nhận ạ.', 'Mỗi thầy cô chuẩn bị một đề kiểm tra cuối kỳ để tổ thống nhất.', 'Tôi gửi đề Vật lí khối 11 rồi.', 'Cảm ơn thầy.', 'Tuần sau dự giờ lớp 10A1 tiết 3 thứ Ba.'] });
  const c10B1old = cls(Y1, '10B1');
  team({ c: c10B1old, name: 'Team Hoá học', creator: c10B1old.students[0].st.user.id, others: c10B1old.students.slice(1, 4).map((e) => e.st.user.id), createdAt: '2025-10-10 19:00:00+07', lines: C.CHAT_TEAM.slice(0, 6).map((x) => x) });

  // 1-1 chats
  function direct(a, b, dialogue, start, { hiddenBy = null } = {}) {
    const [x, y] = a < b ? [a, b] : [b, a];
    const times = timeline(start, dialogue.length, { minGap: 2, maxGap: 240 });
    if (!times.length) return null;
    const id = addGroup({ name: null, type: 'DIRECT', createdBy: a, createdAt: times[0], requireApproval: true, directKey: `${x}_${y}` });
    join(id, a, times[0], 'DIRECT');
    join(id, b, times[0], 'DIRECT');
    times.forEach((at, i) => {
      const m = say(id, dialogue[i][0] === 'A' ? a : b, dialogue[i][1], at);
      if (rand.chance(0.2)) react(m, id);
    });
    if (hiddenBy) members.get(id).find((m) => m.userId === hiddenBy).hiddenAt = addMinutesTs(times.at(-1), 300);
    return id;
  }
  const D = C.DIRECT_DIALOGUES;
  const parentOf = (c, i = 0) => studying(c).map((e) => e.st.parents.find((p) => p.user.status === 'ACTIVE' && p !== undefined)).filter(Boolean)[i];
  direct(c10A1.homeroom.user.id, parentOf(c10A1, 3).user.id, D.TEACHER_PARENT, ago(10, '19:00'));
  direct(parentOf(c11A1, 2).user.id, c11A1.assign.TOAN.user.id, D.PARENT_TEACHER, ago(6, '20:00'));
  direct(studying(c10A1)[4].st.user.id, studying(c10A1)[9].st.user.id, D.STUDENT_STUDENT, ago(2, '19:30'));
  direct(s12D1[10], s12D1[12], D.STUDENT_STUDENT, ago(12, '20:00'), { hiddenBy: s12D1[12] });
  direct(c11A1.assign.SU.user.id, s11A1[6], D.TEACHER_STUDENT, ago(4, '18:00'));
  direct(regular[0].user.id, regular[4].user.id, D.TEACHER_TEACHER, ago(8, '16:30'));
  direct(SM1.id, regular[12].user.id, D.MANAGER_TEACHER, ago(5, '08:30'));
  direct(SM2.id, c12D1.homeroom.user.id, D.MANAGER_TEACHER, ago(3, '14:00'));
  { // the teacher-parent writes as a parent to their child's homeroom teacher
    const childClass = dualTeacher.childOf.enrollments.find((e) => e.c.year === Y2).c;
    if (childClass.homeroom !== dualTeacher) direct(dualTeacher.user.id, childClass.homeroom.user.id, D.PARENT_TEACHER, ago(7, '20:30'));
  }
  // An old 1-1 chat of last year (a graduate and their homeroom teacher): still readable, sending closed.
  const c12A1old = cls(Y1, '12A1');
  direct(c12A1old.students[0].st.user.id, c12A1old.homeroom.user.id, D.TEACHER_STUDENT.map(([w, t]) => [w === 'A' ? 'B' : 'A', t]), '2026-04-10 19:00:00+07');

  // Read receipts: most members read to the end, some are behind (unread counts), a few never opened the chat.
  const lastByGroup = new Map();
  for (const m of messages) {
    if (!lastByGroup.has(m.groupId) || lastByGroup.get(m.groupId) < m.at) lastByGroup.set(m.groupId, m.at);
  }
  const groupTimes = new Map();
  for (const m of messages) {
    if (!groupTimes.has(m.groupId)) groupTimes.set(m.groupId, []);
    groupTimes.get(m.groupId).push(m.at);
  }
  for (const [gid, list] of members) {
    const times = (groupTimes.get(gid) ?? []).sort();
    for (const m of list) {
      const mine = times.filter((t) => t >= m.joinedAt && (!m.leftAt || t <= m.leftAt));
      if (!mine.length) continue;
      const r = rand.next();
      if (r < 0.68) m.lastReadAt = addMinutesTs(mine.at(-1), rand.int(1, 300));
      else if (r < 0.92) m.lastReadAt = mine[Math.floor(mine.length * rand.next())];
      if (m.lastReadAt && m.lastReadAt > ts(today, '06:30')) m.lastReadAt = ts(today, '06:30');
    }
  }
  for (const list of members.values()) {
    for (const m of list) {
      S.add('group_members', { group_id: m.groupId, user_id: m.userId, joined_at: m.joinedAt, left_at: m.leftAt, last_read_at: m.lastReadAt, hidden_at: m.hiddenAt });
    }
  }

  // ---------- 11. group feeds ----------
  const postInfo = new Map();
  function post({ groupId, authorId, content, at, status = 'APPROVED', reviewer = null, reviewedAt = null, pinned = false, hidden = null, updatedAt = null, files = [], notifyMembers = true, moderatorPost = false }) {
    const id = S.add('posts', {
      group_id: groupId, author_id: authorId, content, approval_status: status, reviewed_by: status === 'APPROVED' || status === 'REJECTED' ? reviewer ?? authorId : null,
      reviewed_at: status === 'APPROVED' || status === 'REJECTED' ? reviewedAt ?? at : null, is_pinned: pinned, is_hidden: !!hidden,
      hidden_by: hidden?.by ?? null, hidden_at: hidden?.at ?? null, created_at: at, updated_at: updatedAt,
    });
    const g = groupInfo.get(groupId);
    const author = users.get(authorId);
    files.forEach((f, i) => attach({ post_id: id, file_name: f.name, mime_type: f.ext === '.pdf' ? 'application/pdf' : 'image/png', size_bytes: 0, uploaded_by: authorId, created_at: at, sort_order: files.length > 1 ? i : null },
      { folder: `posts/${at.slice(0, 4)}/${at.slice(5, 7)}`, ext: f.ext, seed: f.seed, lines: f.lines }));
    const info = { id, groupId, authorId, at: reviewedAt ?? at, status, hidden: !!hidden };
    postInfo.set(id, info);
    const excerpt = excerptOf(content, 80);
    if (status === 'APPROVED' && notifyMembers) {
      notify({ type: 'GROUP_POST', title: `${author.fullName} đăng bài mới trong nhóm ${g.name}: ${excerpt}`, targetType: 'POST', targetId: id, createdBy: authorId, at: reviewedAt ?? at, recipients: feedRecipients(groupId, reviewedAt ?? at, authorId) });
    }
    if (!moderatorPost && (status === 'APPROVED' || status === 'REJECTED') && reviewer && reviewer !== authorId) {
      const ok = status === 'APPROVED';
      notify({ type: 'GROUP_POST', title: `Bài viết của bạn trong nhóm ${g.name} ${ok ? 'đã được duyệt' : 'chưa được duyệt'}`,
        detail: ok ? `Bài viết “${excerptOf(content, 120)}” đã được duyệt và hiện trên bảng tin nhóm ${g.name}.`
          : `Bài viết “${excerptOf(content, 120)}” đã bị từ chối nên không hiện trên bảng tin nhóm ${g.name}. Bạn có thể sửa bài trong mục Bài của tôi để gửi duyệt lại.`,
        personal: true, targetType: 'POST_REVIEW', targetId: id, createdBy: reviewer, at: reviewedAt ?? at,
        recipients: feedRecipients(groupId, reviewedAt ?? at, null).filter((r) => r.userId === authorId) });
    }
    if (status === 'PENDING') {
      const mods = g.type === 'TEACHER_SCHOOL' ? smRecipients : [{ userId: classes.find((c) => c.id === g.classId).homeroom.user.id, role: 'TEACHER' }];
      notify({ type: 'GROUP_POST', title: `Bài chờ duyệt trong nhóm ${g.name}: ${author.fullName}`,
        detail: `${author.fullName} gửi một bài viết chờ duyệt trong nhóm ${g.name}: “${excerptOf(content, 300)}” Mở bài để duyệt hoặc từ chối (tab Chờ duyệt của bảng tin nhóm).`,
        personal: true, targetType: 'POST_PENDING', targetId: id, createdBy: authorId, at, recipients: mods, readProb: 0 });
    }
    return id;
  }
  function comment({ postId = null, schoolPostId = null, parent = null, authorId, content, at, hiddenAt = null, deleted = null }) {
    return S.add('comments', { post_id: postId, school_post_id: schoolPostId, parent_comment_id: parent, author_id: authorId, content, created_at: at, hidden_at: hiddenAt, deleted_at: deleted?.at ?? null, deleted_by: deleted?.by ?? null });
  }
  const likePost = (userIds, key, id, at) => {
    for (const u of userIds) S.add('post_likes', { user_id: u, [key]: id, created_at: addMinutesTs(at, rand.int(5, 3000)) });
  };
  // Comments, replies, likes for a visible post.
  function discuss(postId, groupId, at, { many = false } = {}) {
    const pool = activeAt(groupId, at).filter((m) => activeUser(m.userId));
    const n = many ? rand.int(3, 7) : rand.int(0, 4);
    const made = [];
    for (let i = 0; i < n; i += 1) {
      const m = rand.pick(pool);
      const text = m.kind === 'PARENT' ? rand.pick(C.COMMENTS_PARENT) : m.kind === 'STUDENT' ? rand.pick(C.COMMENTS_STUDENT) : rand.pick(C.COMMENTS_TEACHER);
      const cAt = addMinutesTs(at, rand.int(10, 2500));
      if (cAt > ts(today, '06:30')) continue;
      const parent = made.length && rand.chance(0.3) ? rand.pick(made) : null;
      const id = comment({ postId, parent: parent?.id ?? null, authorId: m.userId, content: text, at: cAt });
      made.push({ id, at: cAt, authorId: m.userId });
      if (rand.chance(0.35)) likePost(rand.sample(pool, rand.int(1, 3)).map((x) => x.userId), 'comment_id', id, cAt);
    }
    likePost(rand.sample(pool, rand.int(2, Math.min(18, pool.length))).map((x) => x.userId), 'post_id', postId, at);
    return made;
  }
  const IMG = (seed, name) => ({ ext: '.png', seed, name });
  for (const c of y2Classes) {
    const g = c.groups.GENERAL;
    const hr = c.homeroom.user.id;
    const st = studying(c).map((e) => e.st.user.id);
    const idx = y2Classes.indexOf(c);
    // Homeroom posts (auto-approved), the first pinned
    const hrPosts = rand.sample(C.HOMEROOM_POSTS, 3);
    hrPosts.forEach((text, i) => {
      const at = ago(70 - i * 25 - idx, `${rand.int(7, 20)}:${String(rand.int(10, 59))}`);
      const id = post({ groupId: g, authorId: hr, content: text, at, pinned: i === 0, moderatorPost: true,
        files: i === 1 && idx % 3 === 0 ? [IMG(idx * 3 + 1, 'hinh-hoat-dong-lop.png'), IMG(idx * 3 + 2, 'hinh-hoat-dong-lop-2.png')] : [] });
      discuss(id, g, at, { many: i === 0 });
    });
    // Subject teacher post (approved by the homeroom teacher)
    {
      const code = rand.pick(Object.keys(c.assign).filter((k) => c.assign[k] !== c.homeroom && k !== 'HDTN'));
      const author = c.assign[code].user.id;
      const at = ago(20 - (idx % 7), '16:20');
      const id = post({ groupId: g, authorId: author, content: rand.pick(C.SUBJECT_TEACHER_POSTS), at, reviewer: hr, reviewedAt: addMinutesTs(at, 90) });
      discuss(id, g, at);
    }
    // Student posts
    rand.sample(C.STUDENT_POSTS, 3).forEach((text, i) => {
      const at = ago(45 - i * 13 - (idx % 5), `${rand.int(18, 21)}:${String(rand.int(10, 59))}`);
      const id = post({ groupId: g, authorId: rand.pick(st), content: text, at, reviewer: hr, reviewedAt: addMinutesTs(at, rand.int(30, 600)),
        files: i === 0 && idx % 2 === 0 ? [IMG(50 + idx, 'de-cuong.png')] : [], updatedAt: i === 2 && idx === 3 ? addMinutesTs(at, 15) : null });
      discuss(id, g, at);
    });
    // Parent post
    {
      const pUser = parentOf(c, idx % 5)?.user.id;
      if (pUser) {
        const at = ago(15 + (idx % 6), '20:40');
        const id = post({ groupId: g, authorId: pUser, content: rand.pick(C.PARENT_POSTS), at, reviewer: hr, reviewedAt: addMinutesTs(at, 300) });
        discuss(id, g, at);
      }
    }
    // Waiting for approval (two posts in half of the classes)
    if (idx % 2 === 0) {
      post({ groupId: g, authorId: st[idx % st.length], content: rand.pick(C.STUDENT_POSTS), at: ago(1, '20:15'), status: 'PENDING' });
      const pUser = parentOf(c, 1)?.user.id;
      if (pUser) post({ groupId: g, authorId: pUser, content: rand.pick(C.PARENT_POSTS), at: ago(0, '06:10'), status: 'PENDING' });
    }
    // Rejected
    if (idx % 3 === 1) post({ groupId: g, authorId: st[(idx + 4) % st.length], content: rand.pick(C.REJECTED_POSTS), at: ago(9, '21:00'), status: 'REJECTED', reviewer: hr, reviewedAt: ago(8, '07:30') });
  }
  // A hidden post (10A1) and a post not posted because of the community standards (11A1, BLOCKED: author only).
  {
    const author = studying(c10A1)[12].st.user.id;
    const at = ago(11, '21:40');
    post({ groupId: c10A1.groups.GENERAL, authorId: author, content: 'Ai muốn mua lại sách tham khảo cũ thì nhắn mình, giá rẻ.', at, reviewer: c10A1.homeroom.user.id, reviewedAt: ago(11, '22:00'), hidden: { by: c10A1.homeroom.user.id, at: ago(10, '07:15') }, notifyMembers: true });
    post({ groupId: c11A1.groups.GENERAL, authorId: s11A1[9], content: C.BLOCKED_POST, at: ago(1, '19:50'), status: 'BLOCKED', notifyMembers: false });
  }
  // Comment moderation in class feeds: hidden automatically, reports (pending, support, deleted, dismissed).
  {
    const target = [...postInfo.values()].find((p) => p.groupId === c10A1.groups.GENERAL && p.status === 'APPROVED' && !p.hidden);
    const author = studying(c10A1)[15].st.user.id;
    const at = ago(5, '21:12');
    const cid = comment({ postId: target.id, authorId: author, content: C.HIDDEN_COMMENT, at, hiddenAt: at });
    violation({ content_type: 'GROUP_COMMENT', comment_id: cid, author_id: author, class_id: c10A1.id, source: 'AUTO', category: 'HARASSMENT', rule_ids: [ruleId('đồ ngu')], status: 'ACTIVE', created_at: at });
    hiddenNotice({ type: 'GROUP_POST', targetType: 'POST', targetId: target.id, authorId: author, noun: 'Bình luận', where: `trong nhóm ${c10A1.name}`, category: 'HARASSMENT', at });
    // NEEDS_SUPPORT report (homeroom teacher handles it)
    const sAuthor = studying(c10A1)[18].st.user.id;
    const sAt = ago(2, '22:05');
    const sid = comment({ postId: target.id, authorId: sAuthor, content: C.SUPPORT_COMMENT, at: sAt });
    S.add('comment_reports', { comment_id: sid, reported_by: studying(c10A1)[19].st.user.id, reason: 'NEEDS_SUPPORT', note: 'Bạn ấy có vẻ đang gặp chuyện buồn', status: 'PENDING', created_at: ago(2, '22:20') });
    reportNotice({ kind: 'GROUP', support: true, targetId: sid, at: ago(2, '22:20'), to: [{ userId: c10A1.homeroom.user.id, role: 'TEACHER' }] });
  }
  {
    const target = [...postInfo.values()].find((p) => p.groupId === c11A1.groups.GENERAL && p.status === 'APPROVED' && p.authorId !== c11A1.homeroom.user.id);
    const pAt = ago(3, '20:30');
    const cid = comment({ postId: target.id, authorId: s11A1[11], content: C.REPORTED_COMMENTS[1], at: pAt });
    S.add('comment_reports', { comment_id: cid, reported_by: s11A1[12], reason: 'SPAM', status: 'PENDING', created_at: ago(3, '20:50') });
    S.add('comment_reports', { comment_id: cid, reported_by: s11A1[13], reason: 'SPAM', status: 'PENDING', created_at: ago(2, '06:50') });
    reportNotice({ kind: 'GROUP', targetId: cid, at: ago(3, '20:50'), to: [{ userId: c11A1.homeroom.user.id, role: 'TEACHER' }] });
    // deleted after a report
    const dAt = ago(12, '21:00');
    const did = comment({ postId: target.id, authorId: s11A1[14], content: C.REPORTED_COMMENTS[0], at: dAt, deleted: { at: ago(11, '07:20'), by: c11A1.homeroom.user.id } });
    S.add('comment_reports', { comment_id: did, reported_by: s11A1[15], reason: 'HARASSMENT', status: 'RESOLVED', resolved_by: c11A1.homeroom.user.id, resolved_at: ago(11, '07:20'), created_at: ago(12, '21:30') });
    notify({ type: 'GROUP_POST', title: 'Bình luận của bạn đã bị xoá', detail: `Bình luận của bạn trong nhóm ${c11A1.name} đã bị người kiểm duyệt xoá sau khi được báo cáo.`, personal: true, targetType: 'POST', targetId: target.id, createdBy: c11A1.homeroom.user.id, at: ago(11, '07:20'), recipients: [{ userId: s11A1[14], role: 'STUDENT' }] });
    // dismissed
    const kAt = ago(18, '19:30');
    const kid = comment({ postId: target.id, authorId: s11A1[16], content: C.REPORTED_COMMENTS[2], at: kAt });
    S.add('comment_reports', { comment_id: kid, reported_by: s11A1[17], reason: 'FALSE_INFORMATION', status: 'DISMISSED', resolved_by: c11A1.homeroom.user.id, resolved_at: ago(17, '07:00'), created_at: ago(18, '20:00') });
  }
  // Teacher group feed
  C.TEACHER_GROUP_POSTS.forEach((text, i) => {
    const bySm = i % 3 === 0;
    const author = bySm ? rand.pick(managers).id : rand.pick(regular).user.id;
    const at = ago(60 - i * 8, '15:30');
    const id = post({ groupId: teacherGroup, authorId: author, content: text, at, pinned: i === 0, reviewer: bySm ? author : SM1.id, reviewedAt: bySm ? at : addMinutesTs(at, 120), moderatorPost: bySm });
    discuss(id, teacherGroup, at);
  });
  post({ groupId: teacherGroup, authorId: regular[8].user.id, content: C.TEACHER_GROUP_PENDING, at: ago(1, '16:45'), status: 'PENDING' });
  // Last year's class feeds: a short history (read only now)
  for (const c of classes.filter((x) => x.year === Y1)) {
    const at = `2025-${rand.pick(['10', '11', '12'])}-${String(rand.int(10, 28)).padStart(2, '0')} 19:30:00+07`;
    const id = post({ groupId: c.groups.GENERAL, authorId: c.homeroom.user.id, content: rand.pick(C.HOMEROOM_POSTS), at, moderatorPost: true });
    discuss(id, c.groups.GENERAL, at);
    const at2 = `2026-0${rand.int(2, 4)}-${String(rand.int(10, 28)).padStart(2, '0')} 20:00:00+07`;
    const id2 = post({ groupId: c.groups.GENERAL, authorId: c.students[rand.int(0, 20)].st.user.id, content: rand.pick(C.STUDENT_POSTS), at: at2, reviewer: c.homeroom.user.id, reviewedAt: addMinutesTs(at2, 200) });
    discuss(id2, c.groups.GENERAL, at2);
  }

  // ---------- extracurricular activities (FE-07) ----------
  function activity({ c, spec, postedAt, start, end, deadline, status = 'OPEN', cancelledAt = null, registered = 0, cancelled = 0 }) {
    const hr = c.homeroom.user.id;
    const postId = S.add('posts', { group_id: c.groups.GENERAL, author_id: hr, content: spec.desc, approval_status: 'APPROVED', reviewed_by: hr, reviewed_at: postedAt, created_at: postedAt });
    postInfo.set(postId, { id: postId, groupId: c.groups.GENERAL, authorId: hr, at: postedAt, status: 'APPROVED' });
    const eventId = S.add('extracurricular_events', { post_id: postId, title: spec.title, location: spec.location, start_at: start, end_at: end, registration_deadline: deadline, capacity: spec.capacity, status, cancelled_at: cancelledAt });
    const kids = studying(c).filter((e) => e.st.parents.some((p) => p.user.status === 'ACTIVE'));
    const chosen = rand.sample(kids, registered + cancelled);
    const regAt = (i) => addMinutesTs(postedAt, 60 * (i + 2));
    chosen.forEach((e, i) => {
      const parent = e.st.parents.find((p) => p.user.status === 'ACTIVE');
      const isCancelled = i >= registered;
      S.add('event_registrations', { event_id: eventId, student_id: e.st.id, registered_by: parent.user.id, status: isCancelled ? 'CANCELLED' : 'REGISTERED', registered_at: regAt(i), cancelled_at: isCancelled ? addMinutesTs(regAt(i), 1440) : null });
    });
    // "Registration opened": parents (with the child) and students of the class
    const recipients = [];
    for (const e of studying(c)) {
      if (activeUser(e.st.user.id)) recipients.push({ userId: e.st.user.id, role: 'STUDENT', studentId: e.st.id });
      for (const p of e.st.parents) if (activeUser(p.user.id) && p.user.id !== hr) recipients.push({ userId: p.user.id, role: 'PARENT', studentId: e.st.id });
    }
    const detail = `${spec.title} – ${spec.location}, bắt đầu ${start.slice(11, 16)} ngày ${dmy(start.slice(0, 10))}. Hạn đăng ký: ${deadline.slice(11, 16)} ngày ${dmy(deadline.slice(0, 10))}.`;
    notify({ type: 'EXTRACURRICULAR', title: `Lớp ${c.name}: hoạt động ngoại khoá mới – ${spec.title}`, detail: `${detail} Phụ huynh đăng ký cho con trên EduConnect trước hạn.`, personal: true, targetType: 'EXTRACURRICULAR_EVENT', targetId: eventId, createdBy: hr, at: postedAt, recipients });
    if (status === 'CANCELLED') {
      const reg = chosen.slice(0, registered).map((e) => ({ userId: e.st.parents.find((p) => p.user.status === 'ACTIVE').user.id, role: 'PARENT', studentId: e.st.id }));
      notify({ type: 'EXTRACURRICULAR', title: `Lớp ${c.name}: huỷ hoạt động ngoại khoá – ${spec.title}`, detail: `Hoạt động ${spec.title} đã được huỷ.`, personal: true, targetType: 'EXTRACURRICULAR_EVENT', targetId: eventId, createdBy: hr, at: cancelledAt, recipients: reg });
    }
    discuss(postId, c.groups.GENERAL, postedAt);
    return eventId;
  }
  const [A_MUSEUM, A_STEM, A_TRIP, A_BLOOD, A_POTTERY] = C.ACTIVITIES;
  activity({ c: c10A1, spec: A_STEM, postedAt: ago(4, '15:00'), start: ahead(14, '07:30'), end: ahead(14, '11:00'), deadline: ahead(7, '21:00'), registered: 12, cancelled: 2 });
  activity({ c: c11A1, spec: A_MUSEUM, postedAt: '2026-10-12 16:00:00+07', start: '2026-10-24 07:00:00+07', end: '2026-10-24 11:30:00+07', deadline: '2026-10-20 21:00:00+07', registered: 25, cancelled: 1 });
  activity({ c: c12D1, spec: A_TRIP, postedAt: ago(6, '17:00'), start: '2026-12-26 06:30:00+07', end: '2026-12-26 18:00:00+07', deadline: '2026-12-18 21:00:00+07', registered: 18 });
  activity({ c: cls(Y2, '11C1'), spec: A_POTTERY, postedAt: '2026-11-02 15:00:00+07', start: '2026-11-21 07:30:00+07', end: '2026-11-21 16:00:00+07', deadline: '2026-11-15 21:00:00+07', status: 'CANCELLED', cancelledAt: '2026-11-13 09:00:00+07', registered: 6 });
  activity({ c: cls(Y2, '12A1'), spec: { ...A_BLOOD, capacity: 5 }, postedAt: ago(3, '10:00'), start: ahead(10, '07:30'), end: ahead(10, '11:00'), deadline: ahead(5, '17:00'), registered: 5 });

  // ---------- 12. school feed (FE-08) ----------
  const currentClasses = y2Classes;
  function audienceOf(sp) {
    // { userId, role } of everyone the post reaches (current year), the author excluded later.
    const inClasses = sp.classes ? currentClasses.filter((c) => sp.classes.includes(c.name))
      : sp.grades ? currentClasses.filter((c) => sp.grades.includes(c.grade)) : currentClasses;
    const roles = sp.roles ?? ['STUDENT', 'PARENT', 'TEACHER'];
    const out = [];
    for (const c of inClasses) {
      out.push({ userId: c.homeroom.user.id, role: 'TEACHER' }); // the homeroom teacher of a targeted class always gets it
      if (roles.includes('TEACHER')) for (const t of Object.values(c.assign)) out.push({ userId: t.user.id, role: 'TEACHER' });
      for (const e of studying(c)) {
        if (roles.includes('STUDENT')) out.push({ userId: e.st.user.id, role: 'STUDENT' });
        if (roles.includes('PARENT')) for (const p of e.st.parents) out.push({ userId: p.user.id, role: 'PARENT' });
      }
    }
    if (!sp.grades && !sp.classes && roles.includes('TEACHER')) for (const t of teachers) out.push({ userId: t.user.id, role: 'TEACHER' });
    for (const m of managers) out.push({ userId: m.id, role: 'SCHOOL_MANAGER' });
    return out.filter((r) => activeUser(r.userId));
  }
  const schoolPosts = [];
  C.SCHOOL_POSTS.forEach((sp, i) => {
    const author = i % 3 === 2 ? SM2 : SM1;
    const at = sp.year === '2025-2026' ? '2026-05-30 09:00:00+07' : ago(sp.past ?? (8 - i), '08:00');
    const notifyIt = sp.type === 'ANNOUNCEMENT';
    const id = S.add('school_posts', { author_id: author.id, title: sp.title, content: sp.content, post_type: sp.type, send_notification: notifyIt, is_pinned: !!sp.pinned, created_at: at, target_roles: sp.roles ?? null });
    for (const g of sp.grades ?? []) S.add('school_post_grade_targets', { school_post_id: id, grade_level_id: gradeId[g] });
    for (const name of sp.classes ?? []) S.add('school_post_class_targets', { school_post_id: id, class_id: cls(Y2, name).id });
    if (i === 0) attach({ school_post_id: id, file_name: 'lich-kiem-tra-cuoi-hk1-2026-2027.pdf', mime_type: 'application/pdf', size_bytes: 0, uploaded_by: author.id, created_at: at, sort_order: null },
      { folder: `school-posts/${at.slice(0, 4)}/${at.slice(5, 7)}`, ext: '.pdf', lines: ['Lich kiem tra cuoi hoc ky I - Nam hoc 2026-2027', 'Khoi 10, 11, 12: 28/12/2026 - 09/01/2027', 'Hoc sinh co mat truoc 15 phut.'] });
    if (sp.type === 'NEWS' && i % 2 === 0) attach({ school_post_id: id, file_name: 'tin-tuc.png', mime_type: 'image/png', size_bytes: 0, uploaded_by: author.id, created_at: at, sort_order: null }, { folder: `school-posts/${at.slice(0, 4)}/${at.slice(5, 7)}`, ext: '.png', seed: 90 + i });
    const audience = audienceOf(sp).filter((r) => r.userId !== author.id);
    if (notifyIt) notify({ type: 'SCHOOL_POST', title: sp.title, targetType: 'SCHOOL_POST', targetId: id, createdBy: author.id, at, recipients: audience });
    schoolPosts.push({ id, sp, at, audience });
    if (sp.type === 'ANNOUNCEMENT') {
      const pool = audience.filter((r) => r.role !== 'SCHOOL_MANAGER');
      for (let k = 0; k < rand.int(1, 5); k += 1) {
        const r = rand.pick(pool);
        const cAt = addMinutesTs(at, rand.int(20, 3000));
        if (cAt < ts(today, '06:30')) comment({ schoolPostId: id, authorId: r.userId, content: rand.pick(C.SCHOOL_COMMENTS), at: cAt });
      }
      likePost([...new Set(rand.sample(pool, rand.int(5, 30)).map((r) => r.userId))], 'school_post_id', id, at);
    }
  });
  {
    // Hidden automatically on a school post, and one unhidden after review; a pending report.
    const sp = schoolPosts[2];
    const author = sp.audience.find((r) => r.role === 'STUDENT').userId;
    const at = ago(4, '21:30');
    const cid = comment({ schoolPostId: sp.id, authorId: author, content: 'Giải năm nay chán vcl, không muốn đăng ký.', at, hiddenAt: at });
    violation({ content_type: 'SCHOOL_COMMENT', comment_id: cid, author_id: author, class_id: studentClass(author), source: 'AUTO', category: 'INAPPROPRIATE_LANGUAGE', rule_ids: [ruleId('vcl')], status: 'ACTIVE', created_at: at });
    hiddenNotice({ type: 'SCHOOL_POST', targetType: 'SCHOOL_POST', targetId: sp.id, authorId: author, noun: 'Bình luận', where: `ở bài đăng “${sp.sp.title}”`, category: 'INAPPROPRIATE_LANGUAGE', at });
    const author2 = sp.audience.filter((r) => r.role === 'STUDENT')[5].userId;
    const at2 = ago(10, '20:00');
    const cid2 = comment({ schoolPostId: sp.id, authorId: author2, content: 'Đội mình quyết tâm đánh chết mày luôn ở trận chung kết cầu lông.', at: at2 });
    const vid = violation({ content_type: 'SCHOOL_COMMENT', comment_id: cid2, author_id: author2, class_id: studentClass(author2), source: 'AUTO', category: 'VIOLENCE', rule_ids: [ruleId('đánh chết mày')], status: 'UNHIDDEN', unhidden_by: SM1.id, unhidden_at: ago(9, '08:30'), unhide_reason: 'Cách nói vui trong thi đấu thể thao, không có ý đe doạ', created_at: at2 });
    S.add('activity_logs', { user_id: SM1.id, action: 'MODERATION_ITEM_VIEW', target_type: 'MODERATION_VIOLATION', target_id: vid, detail: JSON.stringify({ violationId: vid }), ip_address: '10.0.0.21', created_at: ago(9, '08:25') });
    S.add('activity_logs', { user_id: SM1.id, action: 'MODERATION_UNHIDE', target_type: 'MODERATION_VIOLATION', target_id: vid, detail: JSON.stringify({ violationId: vid, reason: 'Cách nói vui trong thi đấu thể thao, không có ý đe doạ' }), ip_address: '10.0.0.21', created_at: ago(9, '08:30') });
    notify({ type: 'SCHOOL_POST', title: 'Bình luận của bạn đã được hiển thị lại', detail: `Bình luận của bạn ở bài đăng “${sp.sp.title}” đã được hiển thị lại sau khi xem xét.`, personal: true, targetType: 'SCHOOL_POST', targetId: sp.id, at: ago(9, '08:30'), recipients: rolesOf(author2).map((role) => ({ userId: author2, role })) });
    // pending report on a school post comment (School Manager's queue)
    const rp = schoolPosts[0];
    const rAuthor = rp.audience.filter((r) => r.role === 'PARENT')[3].userId;
    const rAt = ago(1, '21:00');
    const rid = comment({ schoolPostId: rp.id, authorId: rAuthor, content: 'Lịch thi sát Tết quá, nhà trường làm việc thiếu suy nghĩ.', at: rAt });
    S.add('comment_reports', { comment_id: rid, reported_by: rp.audience.filter((r) => r.role === 'PARENT')[8].userId, reason: 'OTHER', note: 'Lời lẽ thiếu tôn trọng nhà trường', status: 'PENDING', created_at: ago(1, '21:30') });
    reportNotice({ kind: 'SCHOOL', targetId: rid, at: ago(1, '21:30'), to: smRecipients });
  }
  function studentClass(userId) {
    const st = students.find((s) => s.user.id === userId);
    return st?.enrollments.find((e) => e.c.year === Y2 && e.status === 'STUDYING')?.c.id ?? null;
  }

  // ---------- 13. class events (FE-10) ----------
  for (const c of y2Classes) {
    const idx = y2Classes.indexOf(c);
    const plan = [
      { spec: C.CLASS_EVENTS[0], day: -20 + idx }, { spec: C.CLASS_EVENTS[3], day: -26 + (idx % 4) },
      { spec: C.CLASS_EVENTS[1], day: 1 + (idx % 3) }, { spec: C.CLASS_EVENTS[2], day: 6 + (idx % 5) },
      { spec: idx % 2 ? C.CLASS_EVENTS[5] : C.CLASS_EVENTS[6], day: 9 + (idx % 4) },
      { spec: C.CLASS_EVENTS[4], day: 34 + (idx % 3) },
    ];
    for (const { spec, day } of plan) {
      let date = addDays(today, day);
      if (isoWeekday(date) === 7) date = addDays(date, 1);
      if (spec.subject && !c.track.periods[spec.subject]) continue;
      const teacher = spec.subject ? teacherOn(c, spec.subject, date) : c.homeroom;
      if (!teacher) continue;
      const start = ts(date, spec.cat === 'PARENT_MEETING' ? '08:00' : spec.cat === 'DEADLINE' ? '21:00' : '07:50');
      const end = spec.cat === 'DEADLINE' ? null : ts(date, spec.cat === 'PARENT_MEETING' ? '10:00' : '08:35');
      const createdAt = ts(addDays(date, -rand.int(3, 8)), '17:00');
      const forStudents = spec.cat !== 'PARENT_MEETING';
      const forParents = spec.cat === 'PARENT_MEETING' || spec.cat === 'TEST';
      const forTeachers = spec.cat === 'PARENT_MEETING';
      const reminded = start < ts(today, '07:00') ? ts(addDays(date, -1), '08:00') : null;
      const id = S.add('class_events', { class_id: c.id, subject_id: spec.subject ? subj[spec.subject].id : null, category_id: categoryId[spec.cat], title: spec.title, description: spec.desc,
        start_at: start, end_at: end, for_students: forStudents, for_parents: forParents, for_subject_teachers: forTeachers, reminded_at: reminded, created_by: teacher.user.id, created_at: createdAt });
      const recipients = [];
      for (const e of studying(c)) {
        if (forStudents && activeUser(e.st.user.id)) recipients.push({ userId: e.st.user.id, role: 'STUDENT' });
        if (forParents) for (const p of e.st.parents) if (activeUser(p.user.id)) recipients.push({ userId: p.user.id, role: 'PARENT', studentId: e.st.id });
      }
      if (forTeachers) for (const t of Object.values(c.assign)) if (t !== teacher) recipients.push({ userId: t.user.id, role: 'TEACHER' });
      if (teacher !== c.homeroom) recipients.push({ userId: c.homeroom.user.id, role: 'TEACHER' });
      // One person picked by hand (an absent student's parent, for a test).
      if (spec.cat === 'DEADLINE') {
        const p = studying(c)[0].st.parents.find((x) => activeUser(x.user.id));
        if (p) {
          S.add('class_event_viewers', { event_id: id, user_id: p.user.id });
          recipients.push({ userId: p.user.id, role: 'PARENT', studentId: studying(c)[0].st.id });
        }
      }
      const vn = `${start.slice(11, 16)} ${dmy(date)}`;
      notify({ type: 'CLASS_EVENT', title: `Lớp ${c.name}: ${spec.title}`, detail: `Sự kiện mới lúc ${vn}.`, targetType: 'CLASS_EVENT', targetId: id, createdBy: teacher.user.id, at: createdAt, recipients: recipients.filter((r) => r.userId !== teacher.user.id) });
      if (reminded) notify({ type: 'CLASS_EVENT', title: `Ngày mai – lớp ${c.name}: ${spec.title}`, detail: `${spec.title} lúc ${vn}.`, personal: true, targetType: 'CLASS_EVENT', targetId: id, at: reminded, recipients: recipients.filter((r) => r.userId !== teacher.user.id) });
    }
  }

  // ---------- 14. grades (FE-11) ----------
  const components = {}; // `${semesterId}-${grade}-${code}` -> [{ id, name, count, weight }]
  for (const y of [Y1, Y2]) {
    for (const sem of y.semesters) {
      for (const g of ['10', '11', '12']) {
        for (const code of Object.keys(subj)) {
          const usedByGrade = TRACKS.some((t) => t.periods[code]);
          if (!usedByGrade) continue;
          const comment = COMMENT_SUBJECTS.has(code);
          const list = [
            { name: 'Thường xuyên', weight: '1.00', count: TX_COUNT[code] ?? 3 },
            { name: 'Giữa kỳ', weight: comment ? '1.00' : '2.00', count: 1 },
            { name: 'Cuối kỳ', weight: comment ? '1.00' : '3.00', count: 1 },
          ];
          components[`${sem.id}-${g}-${code}`] = list.map((x) => ({
            ...x, comment,
            id: S.add('grade_components', { subject_id: subj[code].id, grade_level_id: gradeId[g], semester_id: sem.id, component_name: x.name, weight: x.weight, score_count: x.count, assessment_type: comment ? 'COMMENT' : 'SCORE' }),
          }));
        }
      }
    }
  }
  const round25 = (v) => Math.round(Math.max(0, Math.min(10, v)) * 4) / 4;
  const scoreFor = (st, code, spread = 0.8) => {
    if (st.aff[code] === undefined) st.aff[code] = rand.normal(0, 0.7);
    return round25(rand.normal(st.ability + st.aff[code], spread));
  };
  const gradeRows = [];
  function enterGrades(e, sem, code, { upto = 'ALL', at, teacher }) {
    const list = components[`${sem.id}-${e.c.grade}-${code}`];
    for (const comp of list) {
      let n = comp.count;
      if (upto !== 'ALL') {
        if (comp.name === 'Thường xuyên') n = Math.min(comp.count, upto.tx);
        else if (comp.name === 'Giữa kỳ') n = upto.mid ? 1 : 0;
        else n = 0;
      }
      for (let k = 1; k <= n; k += 1) {
        const enteredAt = typeof at === 'function' ? at(comp.name, k) : at;
        const row = { enrollment_id: e.id, component_id: comp.id, attempt_no: k, entered_by: teacher.id, entered_at: enteredAt };
        if (comp.comment) Object.assign(row, { score: null, result: rand.chance(0.97) ? 'PASS' : 'FAIL' });
        else Object.assign(row, { score: scoreFor(e.st, code, comp.name === 'Thường xuyên' ? 1.0 : 0.8).toFixed(2), result: null });
        row.grade_id = S.add('grades', row);
        gradeRows.push({ row, e, code, comp, teacher });
      }
    }
  }
  // 2025-2026: complete and finalized
  for (const c of classes.filter((x) => x.year === Y1)) {
    for (const sem of Y1.semesters) {
      for (const code of Object.keys(c.track.periods)) {
        const t = c.assign[code];
        const semStart = sem.start;
        const at = (name, k) => ts(addDays(semStart, name === 'Thường xuyên' ? 20 + k * 22 : name === 'Giữa kỳ' ? 60 : 120), '20:00');
        for (const e of c.students) enterGrades(e, sem, code, { at, teacher: t });
        const lockAt = ts(addDays(sem.end, -3), '16:00');
        S.add('grade_locks', { class_id: c.id, subject_id: subj[code].id, semester_id: sem.id, status: 'LOCKED', locked_by: t.user.id, locked_at: lockAt });
      }
    }
  }
  // One book of last year unlocked by the School Manager for a correction (UC-86), then one score changed.
  {
    const c = cls(Y1, '11A1');
    const sem = Y1.semesters[1];
    const lock = S.rows('grade_locks').find((r) => r.class_id === c.id && r.subject_id === subj.TOAN.id && r.semester_id === sem.id);
    Object.assign(lock, { status: 'UNLOCKED', unlocked_by: SM1.id, unlocked_at: '2026-06-08 09:00:00+07' });
    S.add('activity_logs', { user_id: SM1.id, action: 'GRADE_UNLOCK', target_type: 'GRADE_BOOK', target_id: lock.lock_id, detail: JSON.stringify({ className: '11A1', subject: 'Toán', semester: 2, year: '2025-2026', reason: 'Giáo viên nhập nhầm điểm cuối kỳ của một học sinh' }), ip_address: '10.0.0.21', created_at: '2026-06-08 09:00:00+07' });
    const g = gradeRows.find((x) => x.e.c === c && x.code === 'TOAN' && x.comp.name === 'Cuối kỳ' && x.comp.id === components[`${sem.id}-11-TOAN`][2].id);
    const old = g.row.score;
    g.row.score = round25(Number(old) + 1).toFixed(2);
    g.row.updated_at = '2026-06-08 15:30:00+07';
    S.add('grade_histories', { grade_id: g.row.grade_id, old_score: old, new_score: g.row.score, changed_by: c.assign.TOAN.user.id, changed_at: '2026-06-08 15:30:00+07' });
  }
  // 2026-2027 semester I so far: 2–3 regular scores and (most subjects) the mid-term.
  for (const c of y2Classes) {
    const sem = Y2.semesters[0];
    for (const code of Object.keys(c.track.periods)) {
      const upto = { tx: rand.chance(0.4) ? 3 : 2, mid: !['GDTC', 'QPAN'].includes(code) || rand.chance(0.5) };
      const at = (name, k) => ts(name === 'Thường xuyên' ? addDays('2026-09-05', 14 + k * 21) : '2026-11-12', '20:30');
      for (const e of c.students) {
        if (e.status === 'TRANSFERRED') { enterGrades(e, sem, code, { upto: { tx: 1, mid: false }, at, teacher: c.assign[code] }); continue; }
        if (e.status === 'DROPPED') { enterGrades(e, sem, code, { upto: { tx: 2, mid: false }, at, teacher: c.assign[code] }); continue; }
        const teacher = teacherOn(c, code, '2026-11-12') ?? c.assign[code];
        enterGrades(e, sem, code, { upto, at, teacher });
      }
    }
  }
  // Corrections of this semester (each logged in grade_histories).
  for (const g of rand.sample(gradeRows.filter((x) => x.e.c.year === Y2 && !x.comp.comment && x.row.score !== null), 40)) {
    const old = g.row.score;
    const neu = round25(Number(old) + rand.pick([-1, -0.5, 0.5, 1, 1.5])).toFixed(2);
    if (neu === old) continue;
    const at = addMinutesTs(g.row.entered_at, rand.int(60, 4000));
    if (at > ts(today, '06:00')) continue;
    g.row.score = neu;
    g.row.updated_at = at;
    S.add('grade_histories', { grade_id: g.row.grade_id, old_score: old, new_score: neu, changed_by: g.teacher.user.id, changed_at: at });
  }

  // ---------- 15. accounts administration, logs ----------
  // Locked teacher (June 2026): the School Managers were notified.
  S.add('activity_logs', { user_id: SM1.id, action: 'ACCOUNT_LOCK', target_type: 'USER', target_id: lockedTeacher.user.id, detail: JSON.stringify({ by: 'SCHOOL_MANAGER', username: lockedTeacher.user.username, reason: 'Giáo viên chuyển công tác' }), ip_address: '10.0.0.21', created_at: '2026-06-15 10:00:00+07' });
  notify({ type: 'SYSTEM', title: `Tài khoản giáo viên ${lockedTeacher.user.fullName} đã bị khoá`, detail: null, personal: true, targetType: 'USER', targetId: lockedTeacher.user.id, createdBy: SM1.id, at: '2026-06-15 10:00:00+07', recipients: [{ userId: SM2.id, role: 'SCHOOL_MANAGER' }] });
  S.add('activity_logs', { user_id: SM2.id, action: 'ACCOUNT_LOCK', target_type: 'USER', target_id: dropped.user.id, detail: JSON.stringify({ by: 'SCHOOL_MANAGER', username: dropped.user.username, reason: 'Học sinh chuyển trường' }), ip_address: '10.0.0.22', created_at: DROP_AT });
  S.add('activity_logs', { user_id: SA1.id, action: 'ACCOUNT_LOCK', target_type: 'USER', target_id: lockedParent.user.id, detail: JSON.stringify({ by: 'SYSTEM_ADMIN', username: lockedParent.user.username, reason: 'Phụ huynh yêu cầu tạm khoá tài khoản' }), ip_address: '10.0.0.11', created_at: ago(20, '14:00') });
  S.add('activity_logs', { user_id: SA1.id, action: 'ACCOUNT_IMPORT', target_type: 'USER', detail: JSON.stringify({ type: 'STUDENT', fileName: 'hoc-sinh-2025-2026.xlsx', created: cohorts.K24.flat().length + cohorts.K25.flat().length + cohorts.K26.flat().length, skipped: 0 }), ip_address: '10.0.0.11', created_at: '2025-08-20 09:00:00+07' });
  S.add('activity_logs', { user_id: SA1.id, action: 'ACCOUNT_IMPORT', target_type: 'USER', detail: JSON.stringify({ type: 'STUDENT', fileName: 'hoc-sinh-khoi-10-2026.xlsx', created: cohorts.K27.flat().length, skipped: 0 }), ip_address: '10.0.0.11', created_at: '2026-08-18 09:00:00+07' });
  S.add('activity_logs', { user_id: SA2.id, action: 'ACCOUNT_IMPORT', target_type: 'USER', detail: JSON.stringify({ type: 'PARENT', fileName: 'phu-huynh-2026.xlsx', created: parents.length - 1, skipped: 0 }), ip_address: '10.0.0.12', created_at: '2026-08-18 10:30:00+07' });
  S.add('activity_logs', { user_id: SM1.id, action: 'ACCOUNT_IMPORT', target_type: 'USER', detail: JSON.stringify({ type: 'TEACHER', fileName: 'giao-vien.xlsx', created: TEACHER_PLAN.length + 1, skipped: 0 }), ip_address: '10.0.0.21', created_at: '2025-08-10 08:30:00+07' });
  for (const t of spareTeachers) S.add('activity_logs', { user_id: SM1.id, action: 'ACCOUNT_CREATE', target_type: 'USER', target_id: t.user.id, detail: JSON.stringify({ username: t.user.username, roles: ['TEACHER'] }), ip_address: '10.0.0.21', created_at: t.user.createdAt });
  for (const s of newcomers) S.add('activity_logs', { user_id: SM2.id, action: 'ACCOUNT_CREATE', target_type: 'USER', target_id: s.user.id, detail: JSON.stringify({ username: s.user.username, roles: ['STUDENT'] }), ip_address: '10.0.0.22', created_at: s.user.createdAt });
  S.add('activity_logs', { user_id: SA1.id, action: 'ROLE_CHANGE', target_type: 'USER', target_id: dualTeacher.user.id, detail: JSON.stringify({ added: 'PARENT', roles: ['TEACHER', 'PARENT'] }), ip_address: '10.0.0.11', created_at: '2026-08-19 15:00:00+07' });

  // Password reset requests: one waiting to be handed over (no email), one sent by email, older ones done.
  {
    const noEmail = cohorts.K27[0].find((s) => !s.user.email && s.user.status === 'ACTIVE' && !twins.includes(s));
    noEmail.user.mustChange = true;
    const reqAt = ago(0, '06:20');
    const rid = S.add('password_reset_requests', { user_id: noEmail.user.id, reason: 'Em quên mật khẩu và không có email', temp_password_enc: sealTemp(PASSWORD), delivery: 'SCHOOL', status: 'PENDING', created_at: reqAt });
    S.add('activity_logs', { user_id: noEmail.user.id, action: 'PASSWORD_RESET', target_type: 'USER', target_id: noEmail.user.id, detail: JSON.stringify({ by: 'REQUEST', delivery: 'SCHOOL' }), ip_address: '113.161.20.45', created_at: reqAt });
    notify({ type: 'SYSTEM', title: `Yêu cầu cấp lại mật khẩu: ${noEmail.user.fullName}`, detail: `Tài khoản ${noEmail.user.username} (không có email) yêu cầu cấp lại mật khẩu. Hệ thống đã tạo mật khẩu dùng một lần; xác minh danh tính rồi bàn giao cho người dùng. Lý do: Em quên mật khẩu và không có email`,
      personal: true, targetType: 'PASSWORD_RESET_REQUEST', targetId: rid, at: reqAt, readProb: 0,
      recipients: [...admins.map((a) => ({ userId: a.id, role: 'SYSTEM_ADMIN' })), ...smRecipients] });
    const withEmail = parents.find((p) => p.user.email && p.user.status === 'ACTIVE' && p.children.length === 1 && p.user.id % 7 === 3);
    withEmail.user.mustChange = true;
    S.add('password_reset_requests', { user_id: withEmail.user.id, reason: null, delivery: 'EMAIL', status: 'PENDING', created_at: ago(1, '20:05') });
    for (const [i, p] of parents.filter((x) => x.user.status === 'ACTIVE' && !x.user.email).slice(10, 14).entries()) {
      const at = ago(30 - i * 6, '19:00');
      const rid2 = S.add('password_reset_requests', { user_id: p.user.id, reason: 'Quên mật khẩu', delivery: 'SCHOOL', status: 'DONE', handled_by: null, handled_at: addMinutesTs(at, 600), created_at: at });
      S.add('activity_logs', { user_id: p.user.id, action: 'PASSWORD_RESET', target_type: 'USER', target_id: p.user.id, detail: JSON.stringify({ by: 'REQUEST', delivery: 'SCHOOL' }), ip_address: '14.232.10.7', created_at: at });
      S.add('activity_logs', { user_id: p.user.id, action: 'PASSWORD_RESET', target_type: null, target_id: null, detail: JSON.stringify({ step: 'DONE' }), ip_address: '14.232.10.7', created_at: addMinutesTs(at, 600) });
      notify({ type: 'SYSTEM', title: `Yêu cầu cấp lại mật khẩu: ${p.user.fullName}`, detail: `Tài khoản ${p.user.username} (không có email) yêu cầu cấp lại mật khẩu.`, personal: true, targetType: 'PASSWORD_RESET_REQUEST', targetId: rid2, at, readProb: 1,
        recipients: [...admins.map((a) => ({ userId: a.id, role: 'SYSTEM_ADMIN' })), ...smRecipients] });
    }
    for (const [i, t] of regular.slice(14, 17).entries()) S.add('activity_logs', { user_id: SM2.id, action: 'PASSWORD_RESET', target_type: 'USER', target_id: t.user.id, detail: JSON.stringify({ by: 'SCHOOL_MANAGER', username: t.user.username }), ip_address: '10.0.0.22', created_at: ago(40 - i * 9, '10:30') });
  }

  // Maintenance window (past), every account was notified.
  {
    const start = '2026-10-25 22:00:00+07';
    const end = '2026-10-25 23:30:00+07';
    const id = S.add('maintenance_announcements', { title: 'Nâng cấp máy chủ', message: 'Hệ thống tạm dừng để nâng cấp máy chủ và cơ sở dữ liệu. Vui lòng lưu công việc trước thời gian bảo trì.', start_at: start, end_at: end, created_by: SA1.id, created_at: '2026-10-22 09:00:00+07' });
    const recipients = [];
    for (const u of users.values()) {
      if (u.createdAt > '2026-10-22') continue;
      for (const role of u.roles) recipients.push({ userId: u.id, role });
    }
    notify({ type: 'MAINTENANCE', title: 'Bảo trì hệ thống: Nâng cấp máy chủ', detail: 'Từ 22:00 25/10/2026 đến 23:30 25/10/2026. Hệ thống tạm dừng để nâng cấp máy chủ và cơ sở dữ liệu. Vui lòng lưu công việc trước thời gian bảo trì.', targetType: 'MAINTENANCE', targetId: id, createdBy: SA1.id, at: '2026-10-22 09:00:00+07', recipients, readProb: 0.8 });
  }

  // Sign-ins of the last two weeks
  const signIns = [...users.values()].filter((u) => u.status === 'ACTIVE');
  for (const u of rand.sample(signIns, 260)) {
    for (let k = 0; k < rand.int(1, 4); k += 1) {
      S.add('activity_logs', { user_id: u.id, action: 'LOGIN_SUCCESS', ip_address: `113.161.${rand.int(1, 250)}.${rand.int(1, 250)}`, created_at: ago(rand.int(0, 14), randTime(6, 22)).replace(`${today} `, `${yesterday} `) });
    }
  }
  for (const u of rand.sample(signIns, 18)) S.add('activity_logs', { user_id: u.id, action: 'LOGIN_FAILED', detail: JSON.stringify({ failed: 1 }), ip_address: `14.232.${rand.int(1, 250)}.${rand.int(1, 250)}`, created_at: ago(rand.int(1, 14), randTime()) });
  for (let k = 0; k < 5; k += 1) S.add('activity_logs', { user_id: null, action: 'LOGIN_FAILED', detail: JSON.stringify({ identifier: 'unknown' }), ip_address: `171.244.${rand.int(1, 250)}.${rand.int(1, 250)}`, created_at: ago(rand.int(1, 14), randTime()) });

  // must_change_password written last (some were set after the users were added)
  for (const u of users.values()) {
    const row = S.rows('users').find((r) => r.user_id === u.id);
    row.must_change_password = !!u.mustChange;
    row.status = u.status;
    if (u.address !== undefined && u.address !== null) row.address = u.address;
  }

  // ---------- 16. kept data: rules, school calendar, settings ----------
  const mapUser = (id) => (id == null ? null : keep.managerIds.has(id) ? SM1.id : keep.adminIds.has(id) ? SA1.id : SM1.id);
  for (const r of keep.rules) S.add('moderation_rules', { ...r, created_by: r.created_by == null ? null : mapUser(r.created_by), updated_by: r.updated_by == null ? null : mapUser(r.updated_by) });
  const yearByName = Object.fromEntries(YEARS.map((y) => [y.name, y.id]));
  const keptEvents = keep.schoolEvents.filter((e) => yearByName[e.year_name]);
  for (const e of keptEvents) {
    S.add('school_events', { school_year_id: yearByName[e.year_name], grade_level_id: e.grade_level_name ? gradeId[e.grade_level_name] : null, title: e.title, description: e.description, location: e.location,
      start_at: e.start_at, end_at: e.end_at, created_by: SM1.id, created_at: e.created_at, updated_by: e.updated_by == null ? null : SM1.id, updated_at: e.updated_at, deleted_by: e.deleted_by == null ? null : SM1.id, deleted_at: e.deleted_at });
  }
  for (const s of keep.systemSettings) S.add('system_settings', { ...s, updated_by: s.updated_by == null ? null : SA1.id });
  for (const s of keep.schoolSettings) S.add('school_settings', { ...s, updated_by: s.updated_by == null ? null : SM1.id });

  // ---------- summary of demo accounts ----------
  const firstStudying = (c) => studying(c).find((e) => activeUser(e.st.user.id) && !e.st.user.mustChange && e.st.parents.length);
  const demo = {
    systemAdmins: admins.map((a) => a.username),
    schoolManagers: managers.map((m) => m.username),
    homeroom10A1: c10A1.homeroom.user.username,
    subjectTeacher11A1Math: c11A1.assign.TOAN.user.username,
    teacherAlsoParent: dualTeacher.user.username,
    student10A1: firstStudying(c10A1).st.user.username,
    parentOfTwins10A1: twins[0].parents[0]?.user.username,
    student12D1: firstStudying(c12D1).st.user.username,
    parent12D1: firstStudying(c12D1).st.parents[0].user.username,
    graduate2026: c12A1old.students[0].st.user.username,
    lockedTeacher: lockedTeacher.user.username,
    newStudentsWithoutClass: newcomers.map((s) => s.user.username),
  };
  const counts = { users: users.size, teachers: teachers.length, students: students.length, parents: parents.length, classes: classes.length, keptSchoolEvents: keptEvents.length };
  return { tables: S.tables, attachmentsToUpload, demo, counts, attendancePlan: { y2ClassIds: y2Classes.map((c) => c.id), skipSession: { classId: cls(Y2, '12C1').id }, homeroomUser: Object.fromEntries(y2Classes.map((c) => [c.id, c.homeroom.user.id])) } };
}

// ---------- helpers ----------
function excerptOf(content, max) {
  const flat = String(content ?? '').replace(/\s+/g, ' ').trim();
  const chars = [...flat];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : flat;
}

export function addMinutesTs(text, minutes) {
  const d = new Date(Date.parse(text.replace(' ', 'T').replace(/\+07$/, '+07:00')) + minutes * 60000 + 7 * 3600000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:00+07`;
}

// Weekly pattern for every class: Monday–Saturday mornings (periods 1–5). Chào cờ (Monday 1) and Sinh hoạt lớp
// (Friday 5) are HĐTN; no teacher in two classes at once; at most 2 periods of a subject a day; a teacher at most 4
// periods a day. Returns Map(class -> Map('weekday-period' -> subject code)).
function schedule(rand, classes) {
  const CELLS = [];
  for (let d = 1; d <= 6; d += 1) for (let p = 1; p <= 5; p += 1) CELLS.push(`${d}-${p}`);
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const grid = new Map(classes.map((c) => [c, new Map()]));
    const busy = new Map(); // teacherId|cell
    const perDay = new Map(); // teacherId|day
    const subjDay = new Map(); // classId|code|day
    const can = (c, code, cell) => {
      const t = c.assign[code];
      const day = cell.split('-')[0];
      return !grid.get(c).has(cell) && !busy.has(`${t.id}|${cell}`) && (perDay.get(`${t.id}|${day}`) ?? 0) < 4
        && (subjDay.get(`${c.id}|${code}|${day}`) ?? 0) < 2;
    };
    const place = (c, code, cell) => {
      const t = c.assign[code];
      const day = cell.split('-')[0];
      grid.get(c).set(cell, code);
      busy.set(`${t.id}|${cell}`, c);
      perDay.set(`${t.id}|${day}`, (perDay.get(`${t.id}|${day}`) ?? 0) + 1);
      subjDay.set(`${c.id}|${code}|${day}`, (subjDay.get(`${c.id}|${code}|${day}`) ?? 0) + 1);
    };
    const unplace = (c, cell) => {
      const code = grid.get(c).get(cell);
      const t = c.assign[code];
      const day = cell.split('-')[0];
      grid.get(c).delete(cell);
      busy.delete(`${t.id}|${cell}`);
      perDay.set(`${t.id}|${day}`, perDay.get(`${t.id}|${day}`) - 1);
      subjDay.set(`${c.id}|${code}|${day}`, subjDay.get(`${c.id}|${code}|${day}`) - 1);
      return code;
    };
    const lessons = [];
    for (const c of classes) {
      place(c, 'HDTN', '1-1');
      place(c, 'HDTN', '5-5');
      for (const [code, n] of Object.entries(c.track.periods)) {
        for (let k = 0; k < (code === 'HDTN' ? n - 2 : n); k += 1) lessons.push({ c, code });
      }
    }
    const loadOf = (l) => [...classes].reduce((s, c) => s + Object.entries(c.track.periods).filter(([k]) => c.assign[k] === l.c.assign[l.code]).reduce((a, [, n]) => a + n, 0), 0);
    const order = rand.shuffle(lessons).map((l) => ({ l, w: loadOf(l) + rand.next() })).sort((a, b) => b.w - a.w).map((x) => x.l);
    let ok = true;
    for (const { c, code } of order) {
      const free = rand.shuffle(CELLS.filter((cell) => can(c, code, cell)));
      // Prefer the first four periods (empty cells go to the end of the morning).
      free.sort((a, b) => (a.endsWith('-5') ? 1 : 0) - (b.endsWith('-5') ? 1 : 0));
      if (free.length) {
        place(c, code, free[0]);
        continue;
      }
      // One-step repair: move a lesson of this class to a free cell, then take its place.
      let repaired = false;
      const empty = CELLS.filter((cell) => !grid.get(c).has(cell));
      for (const cell of rand.shuffle([...grid.get(c).keys()])) {
        if (cell === '1-1' || cell === '5-5') continue;
        const other = unplace(c, cell);
        if (can(c, code, cell)) {
          const target = empty.find((e) => can(c, other, e) && e !== cell);
          if (target) {
            place(c, code, cell);
            place(c, other, target);
            repaired = true;
            break;
          }
        }
        place(c, other, cell);
      }
      if (!repaired) {
        ok = false;
        break;
      }
    }
    if (ok) return grid;
  }
  throw new Error('Could not build a timetable without clashes');
}

// A second version of a class pattern: two lessons of the class swap places when no teacher clash appears.
function swapTwo(rand, pattern, c, classes) {
  const cells = new Map(pattern.get(c));
  const teacherBusy = (t, cell) => classes.some((x) => x !== c && pattern.get(x).has(cell) && x.assign[pattern.get(x).get(cell)] === t);
  const keys = rand.shuffle([...cells.keys()].filter((k) => k !== '1-1' && k !== '5-5'));
  for (let i = 0; i < keys.length; i += 1) {
    for (let j = i + 1; j < keys.length; j += 1) {
      const a = cells.get(keys[i]);
      const b = cells.get(keys[j]);
      if (a === b) continue;
      if (!teacherBusy(c.assign[a], keys[j]) && !teacherBusy(c.assign[b], keys[i])) {
        const da = keys[j].split('-')[0];
        const db = keys[i].split('-')[0];
        const countDay = (code, day) => [...cells].filter(([k, v]) => v === code && k.split('-')[0] === day).length;
        if (countDay(a, da) >= 2 || countDay(b, db) >= 2) continue;
        cells.set(keys[i], b);
        cells.set(keys[j], a);
        return cells;
      }
    }
  }
  return cells;
}
