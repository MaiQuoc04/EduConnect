import { pool, withTransaction } from '../../config/db.js';
import { AppError, badRequest, notFound } from '../../utils/AppError.js';
import { logActivity } from '../../utils/activityLog.js';
import { assertFullName } from '../../utils/fullName.js';
import { vietnameseNameOrder } from '../../utils/nameSort.js';
import { containsPattern, VI_TRANSLATE } from '../../utils/search.js';
// FE-04 (merged): one place for the class-size limit, the ended-year check and "the school year just before".
import { lockOpenYear, previousYearSql } from '../classes/classes.service.js';
import { checkClassSize } from '../classes/classSize.js';
import { afterRemovedFromTeams } from '../groups/teamEvents.js';

// FE-02 Student Management (owner: Anh). SQL lives here; the controller validates the query first.
// resolveSchoolYearId, enrollmentsOfYear and buildStudentFilter are shared by UC-07..UC-14.
//
// Schema v0.3: users, students, class_enrollments, school_years and grade_levels have no deleted_at; classes and
// class_tracks do. Accounts are never deleted, only LOCKED (business-rules §3).

// --- School year -----------------------------------------------------------------------------------------------

// Returns the school_year_id to work in, or null when no school year exists yet (callers return an empty result).
// - schoolYearId given: it must exist.
// - classId given without schoolYearId: the class's own school year (classes are per school year, §4).
// - otherwise the current year. school_years has no is_current column (decision MOM-05), so it is found by date:
//   1. the year with CURRENT_DATE BETWEEN start_date AND end_date;
//   2. none (e.g. summer break between two years): the latest year that has already started;
//   3. every year is in the future: the earliest one.
//   Business-rules §4 "School years" (agreed 03/11/2026): the latest that has started; before any has started,
//   the earliest – the same choice as FE-04 resolveYear (years never overlap, so step 1 is step 2).
export async function resolveSchoolYearId({ schoolYearId, classId } = {}, db = pool) {
  if (schoolYearId) {
    const { rows } = await db.query('SELECT school_year_id FROM school_years WHERE school_year_id = $1', [schoolYearId]);
    if (!rows[0]) throw badRequest('MSG_SCHOOL_YEAR_NOT_FOUND', 'The school year does not exist.');
    return rows[0].school_year_id;
  }
  if (classId) {
    const { rows } = await db.query(
      'SELECT school_year_id FROM classes WHERE class_id = $1 AND deleted_at IS NULL',
      [classId],
    );
    if (!rows[0]) throw badRequest('MSG_CLASS_NOT_FOUND', 'The class does not exist.');
    return rows[0].school_year_id;
  }
  const { rows } = await db.query(
    `SELECT school_year_id FROM school_years
     ORDER BY (CURRENT_DATE BETWEEN start_date AND end_date) DESC,      -- 1. current year
              (start_date <= CURRENT_DATE) DESC,                        -- 2. else a year that has started…
              CASE WHEN start_date <= CURRENT_DATE THEN start_date END DESC, -- …the latest of them
              start_date ASC                                            -- 3. else the earliest future year
     LIMIT 1`,
  );
  return rows[0]?.school_year_id ?? null;
}

// --- Graduated students ----------------------------------------------------------------------------------------

/**
 * Business-rules §4 "Graduated" (Anh, 07/12/2026): a derived state, no column. A student has GRADUATED when their
 * latest enrollment (by the start_date of its school year) is STUDYING in a class of grade 12, that school year has
 * ended (end_date < CURRENT_DATE) and they have no enrollment in a later school year. Repeating grade 12 (an
 * enrollment next year), leaving (DROPPED) or still being in the year means "not graduated"; a transfer inside the
 * grade-12 year counts the class the student studies in (a year's STUDYING row comes first, as in enrollmentsOfYear).
 * Graduating is not an action: the end of the school year is enough. The account stays ACTIVE (locking is the
 * School Manager's choice, UC-101) and parent links stay.
 *
 * The ONE place this rule is written: a subquery (no alias) giving one row for a graduated student and none
 * otherwise. `student` is an SQL expression of the student_id (a column such as s.student_id, or a placeholder).
 * Columns: enrollment_id, class_id, class_name, school_year_id, year_name, start_date (of the graduation year).
 * Used as `LEFT JOIN LATERAL ${graduationOf('s.student_id')} g ON TRUE` or `EXISTS (SELECT 1 FROM ... g ...)`.
 * Soft-deleted classes are ignored, as everywhere in FE-02.
 */
export function graduationOf(student) {
  return `(SELECT last.enrollment_id, last.class_id, last.class_name, last.school_year_id, last.year_name, last.start_date
     FROM (SELECT ce.enrollment_id, ce.status, c.class_id, c.class_name, gl.grade_level_name,
                  gsy.school_year_id, gsy.year_name, gsy.start_date, gsy.end_date
           FROM class_enrollments ce
           JOIN classes c ON c.class_id = ce.class_id
           JOIN grade_levels gl ON gl.grade_level_id = c.grade_level_id
           JOIN school_years gsy ON gsy.school_year_id = c.school_year_id
           WHERE ce.student_id = ${student} AND c.deleted_at IS NULL
           ORDER BY gsy.start_date DESC, (ce.status = 'STUDYING') DESC, ce.enrolled_at DESC, ce.enrollment_id DESC
           LIMIT 1) last
     WHERE last.status = 'STUDYING' AND last.grade_level_name = '12' AND last.end_date < CURRENT_DATE)`;
}

// Graduated "as of" school year $1: the graduation year started before that year (a student who left school before
// the year on screen). Needs the alias g of graduationOf.
const GRADUATED_BEFORE_YEAR = `g.start_date < (SELECT vy.start_date FROM school_years vy WHERE vy.school_year_id = $1)`;

// --- Enrollments and filters -----------------------------------------------------------------------------------

/**
 * SQL subquery (aliased `e`) of the enrollments in school year $1 that a student list shows.
 * The caller's params must already hold the school_year_id at $1; a status value is pushed onto params.
 *
 * - No status: one row per student = their current enrollment of the year (the STUDYING one, otherwise the
 *   latest). A student who transferred 10A1 -> 10A2 is listed once, under 10A2.
 * - status = TRANSFERRED / DROPPED / STUDYING: every enrollment of the year with that status. A student who
 *   transferred twice appears once per class they left, so School Manager sees which class each move came from;
 *   with classId as well this gives the students who left that very class. (A student has at most one STUDYING
 *   enrollment per year, business-rules §4, so STUDYING still gives one row per student.)
 *
 * Columns: e.enrollment_id, e.student_id, e.class_id, e.status.
 */
export function enrollmentsOfYear(params, { status } = {}) {
  if (status) {
    params.push(status);
    return `(SELECT ce.enrollment_id, ce.student_id, ce.class_id, ce.status
     FROM class_enrollments ce
     JOIN classes yc ON yc.class_id = ce.class_id
     WHERE yc.school_year_id = $1 AND yc.deleted_at IS NULL AND ce.status = $${params.length}) e`;
  }
  return `(SELECT DISTINCT ON (ce.student_id) ce.enrollment_id, ce.student_id, ce.class_id, ce.status
     FROM class_enrollments ce
     JOIN classes yc ON yc.class_id = ce.class_id
     WHERE yc.school_year_id = $1 AND yc.deleted_at IS NULL
     ORDER BY ce.student_id, (ce.status = 'STUDYING') DESC, ce.enrolled_at DESC, ce.enrollment_id DESC) e`;
}

/**
 * Builds the WHERE conditions of the student filters. Pushes the values onto params (placeholders continue from
 * params.length) and returns the conditions joined with AND, or 'TRUE' when there are none.
 *
 * Alias contract – the surrounding query MUST name its tables:
 *   s = students, u = users (always needed: q, accountStatus), c = classes (needed only when classId is given).
 * The enrollment status filter is not here: it has to be applied inside enrollmentsOfYear (see there).
 *
 * @param {{ q?: string, classId?: number, accountStatus?: string }} filters
 * @param {unknown[]} params
 */
export function buildStudentFilter({ q, classId, accountStatus } = {}, params) {
  const conditions = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };
  // Business-rules §16: "contains", ignoring case and Vietnamese accents ("bao" finds "Bảo"), with the shared
  // utils/search.js; % and _ typed by the user are matched literally.
  const pattern = containsPattern(q);
  if (pattern) {
    const p = add(pattern);
    const from = add(VI_TRANSLATE.from);
    const to = add(VI_TRANSLATE.to);
    const fold = (column) => `lower(translate(${column}, ${from}, ${to}))`;
    // Name, student code or username (FE-13 owner, 26/11/2026: SM looks a new account up by the username SA
    // handed over, e.g. "lannths8989").
    conditions.push(`(${fold('u.full_name')} LIKE ${p} OR lower(s.student_code) LIKE ${p} OR lower(u.username) LIKE ${p})`);
  }
  if (classId) conditions.push(`c.class_id = ${add(classId)}`);
  if (accountStatus) conditions.push(`u.status = ${add(accountStatus)}`);
  return conditions.length ? conditions.join(' AND ') : 'TRUE';
}

// --- UC-07 -----------------------------------------------------------------------------------------------------

// Where a school year stands today, on the DB's Vietnam calendar (27/11/2026, display only – business-rules §4): a
// STUDYING enrollment of a year not started yet is shown "Đã xếp lớp", of an ended year "Đã hoàn thành". The data is
// not changed (UC-11 leaves the old year's row STUDYING). sy = school_years.
const YEAR_STATE = `CASE WHEN sy.start_date > CURRENT_DATE THEN 'UPCOMING'
                         WHEN sy.end_date < CURRENT_DATE THEN 'ENDED' ELSE 'CURRENT' END`;
// The same for the year a list is read in ($1 = its id): one value for every row.
const LIST_YEAR_STATE = `(SELECT ${YEAR_STATE} FROM school_years sy WHERE sy.school_year_id = $1) AS "yearState"`;

const STUDENT_COLUMNS = `s.student_id AS "studentId", u.user_id AS "userId", s.student_code AS "studentCode",
            u.full_name AS "fullName", u.username AS "username", u.avatar_url AS "avatarUrl", s.dob, s.gender,
            u.email, u.phone`;
const PARENT_COUNT = `(SELECT COUNT(*) FROM student_parents sp WHERE sp.student_id = s.student_id) AS "parentCount"`;

// UC-07 View Student List (School Manager): search by name / student code / username, filter by class, enrollment
// status, account status and placement, within one school year. An empty list is a normal result (the UI shows MSG01).
// email / phone are returned because only School Manager calls this (business-rules §6, permissions note 2);
// hide them if another role is ever allowed here.
// placement (FE-13 owner, 26/11/2026): by default EVERY student is listed – those with a class this year and those
// without one yet (accounts SA just created) – so a new account is never hidden. 'ASSIGNED' = only students with a
// class this year, 'UNASSIGNED' = only those without (the old `unassigned=true`). A class or an enrollment status
// filter needs an enrollment, so it lists assigned students only.
// Graduated students (business-rules §4, Anh 07/12/2026, graduationOf): graduated before the year listed ($1) means
// left school, not "to be put in a class": UNASSIGNED leaves them out, ALL lists them AFTER the students with a class
// (graduated: true, className / schoolYearName = their last grade-12 class and its year), 'GRADUATED' lists only them.
// Every row has graduated and schoolYearName (null unless graduated).
export async function listStudents({ q, classId, schoolYearId, status, accountStatus, unassigned, placement, page, pageSize }) {
  const mode = unassigned || placement === 'UNASSIGNED' ? 'UNASSIGNED'
    : placement === 'GRADUATED' ? 'GRADUATED'
      : placement === 'ASSIGNED' || classId || status ? 'ASSIGNED' : 'ALL';
  const yearId = await resolveSchoolYearId({ schoolYearId, classId });
  if (!yearId) return { items: [], page, pageSize, total: 0 };

  if (classId) {
    const { rows } = await pool.query(
      'SELECT 1 FROM classes WHERE class_id = $1 AND school_year_id = $2 AND deleted_at IS NULL',
      [classId, yearId],
    );
    if (!rows[0]) throw badRequest('MSG_CLASS_NOT_FOUND', 'The class does not exist in this school year.');
  }

  const params = [yearId];
  const notGraduated = 'FALSE AS graduated, NULL::text AS "schoolYearName"';
  let from;
  let columns;
  let orderBy;
  if (mode === 'UNASSIGNED') {
    // Students with an account but no enrollment in the year. business-rules §3: SA creates accounts first and
    // SM imports classes afterwards (UC-27 needs the accounts to exist), so there is always a period when
    // students have an account but no class; SM uses this list to see who has not been imported yet. Students who
    // graduated before this year have nothing to be placed in, so they are left out (07/12/2026).
    from = `students s
     JOIN users u ON u.user_id = s.user_id
     WHERE NOT EXISTS (SELECT 1 FROM class_enrollments ce JOIN classes yc ON yc.class_id = ce.class_id
                       WHERE ce.student_id = s.student_id AND yc.school_year_id = $1 AND yc.deleted_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM ${graduationOf('s.student_id')} g WHERE ${GRADUATED_BEFORE_YEAR})`;
    columns = `${STUDENT_COLUMNS},
            NULL::bigint AS "classId", NULL::text AS "className", NULL::text AS "gradeLevelName",
            NULL::text AS "trackName", NULL::text AS "enrollmentStatus", u.status AS "accountStatus", ${PARENT_COUNT},
            ${LIST_YEAR_STATE}, ${notGraduated}`;
    orderBy = `${vietnameseNameOrder('u.full_name')}, s.student_id`;
  } else if (mode === 'GRADUATED') {
    // Only the students who graduated before the year listed, the latest graduation year first (07/12/2026).
    from = `students s
     JOIN users u ON u.user_id = s.user_id
     JOIN LATERAL ${graduationOf('s.student_id')} g ON ${GRADUATED_BEFORE_YEAR}
     WHERE TRUE`;
    columns = `${STUDENT_COLUMNS},
            NULL::bigint AS "classId", g.class_name AS "className", NULL::text AS "gradeLevelName",
            NULL::text AS "trackName", NULL::text AS "enrollmentStatus", u.status AS "accountStatus", ${PARENT_COUNT},
            ${LIST_YEAR_STATE}, TRUE AS graduated, g.year_name AS "schoolYearName"`;
    orderBy = `g.start_date DESC, g.class_name, ${vietnameseNameOrder('u.full_name')}, s.student_id`;
  } else if (mode === 'ALL') {
    // Every student: the current enrollment of the year when there is one (one row per student, see
    // enrollmentsOfYear), else no class. Students without a class come first: they are the School Manager's
    // to-do (put them into a class), then the classes in order, then the students who graduated before this year
    // (no class either, but nothing to do – 07/12/2026).
    from = `students s
     JOIN users u ON u.user_id = s.user_id
     LEFT JOIN ${enrollmentsOfYear(params)} ON e.student_id = s.student_id
     LEFT JOIN classes c ON c.class_id = e.class_id
     LEFT JOIN grade_levels gl ON gl.grade_level_id = c.grade_level_id
     LEFT JOIN class_tracks t ON t.track_id = c.track_id
     LEFT JOIN LATERAL ${graduationOf('s.student_id')} g ON c.class_id IS NULL AND ${GRADUATED_BEFORE_YEAR}
     WHERE TRUE`;
    columns = `${STUDENT_COLUMNS},
            c.class_id AS "classId", COALESCE(c.class_name, g.class_name) AS "className",
            gl.grade_level_name AS "gradeLevelName",
            t.track_name AS "trackName", e.status AS "enrollmentStatus", u.status AS "accountStatus", ${PARENT_COUNT},
            ${LIST_YEAR_STATE}, (g.enrollment_id IS NOT NULL) AS graduated, g.year_name AS "schoolYearName"`;
    orderBy = `CASE WHEN c.class_id IS NOT NULL THEN 1 WHEN g.enrollment_id IS NOT NULL THEN 2 ELSE 0 END,
              c.class_name, g.start_date DESC, g.class_name, ${vietnameseNameOrder('u.full_name')}, s.student_id`;
  } else {
    // class_tracks.deleted_at is not filtered: a class keeps showing the type it was created with.
    from = `${enrollmentsOfYear(params, { status })}
     JOIN students s ON s.student_id = e.student_id
     JOIN users u ON u.user_id = s.user_id
     JOIN classes c ON c.class_id = e.class_id
     JOIN grade_levels gl ON gl.grade_level_id = c.grade_level_id
     JOIN class_tracks t ON t.track_id = c.track_id
     WHERE TRUE`;
    columns = `${STUDENT_COLUMNS},
            c.class_id AS "classId", c.class_name AS "className", gl.grade_level_name AS "gradeLevelName",
            t.track_name AS "trackName", e.status AS "enrollmentStatus", u.status AS "accountStatus", ${PARENT_COUNT},
            ${LIST_YEAR_STATE}, ${notGraduated}`;
    orderBy = `c.class_name, ${vietnameseNameOrder('u.full_name')}, s.student_id, e.enrollment_id`;
  }
  const where = buildStudentFilter({ q, classId, accountStatus }, params);

  // Run one after the other: the Supabase Free pooler allows DB_POOL_MAX=3 per developer (README §6).
  const { rows: countRows } = await pool.query(`SELECT COUNT(*) AS total FROM ${from} AND ${where}`, params);
  const { rows: items } = await pool.query(
    `SELECT ${columns}
     FROM ${from} AND ${where}
     ORDER BY ${orderBy}
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize],
  );
  return { items, page, pageSize, total: countRows[0].total };
}

// --- UC-08 -----------------------------------------------------------------------------------------------------

// UC-08 View Student Detail (School Manager): profile, class history and linked parents. Read only: editing is
// UC-09, transfer / promotion UC-10 / UC-11, parent links UC-12..UC-14, and reset password / lock / unlock belong to
// FE-13 (business-rules §2) – this only returns the account state the screen needs to show those buttons.
// Queries run one after the other (DB_POOL_MAX=3, README §6). Viewing is not logged (business-rules §13).
// The "student" object of UC-08, also returned by UC-09 so the client uses one shape. Throws 404 when missing.
// address lives on users (business-rules §3); School Manager edits it in UC-09 (business-rules §4 "Students").
async function findStudent(studentId, db = pool) {
  // lockedUntil is the automatic temporary sign-in lock (business-rules §3), not the manual LOCKED status.
  // ASSUMPTION: a lock that has already expired is returned as null, so the UI never shows a past lock.
  const { rows: studentRows } = await db.query(
    `SELECT s.student_id AS "studentId", u.user_id AS "userId", s.student_code AS "studentCode",
            u.full_name AS "fullName", u.username AS "username", u.avatar_url AS "avatarUrl", s.dob, s.gender,
            u.email, u.phone, u.address, u.status AS "accountStatus", u.must_change_password AS "mustChangePassword",
            CASE WHEN u.locked_until > NOW() THEN u.locked_until END AS "lockedUntil", u.created_at AS "createdAt"
     FROM students s
     JOIN users u ON u.user_id = s.user_id
     WHERE s.student_id = $1`,
    [studentId],
  );
  const student = studentRows[0];
  if (!student) throw notFound('MSG_STUDENT_NOT_FOUND', 'The student does not exist.');
  return student;
}

/**
 * Current enrollment of each student: same school year and same choice (STUDYING first, else the latest) as the
 * UC-07 list. Shared by UC-08 (one student) and FE-14 UC-105 (the children of a parent).
 * Returns a Map studentId -> enrollment; a student with no class this year yet (business-rules §3), or every student
 * when no school year exists, is simply missing from the Map. Two queries, one after the other (DB_POOL_MAX=3).
 */
export async function findCurrentEnrollments(studentIds, db = pool) {
  if (!studentIds.length) return new Map();
  const yearId = await resolveSchoolYearId({}, db);
  if (!yearId) return new Map();
  const params = [yearId];
  const enrollments = enrollmentsOfYear(params);
  params.push(studentIds);
  // ASSUMPTION: homeroom teacher name is FE-03 data (Dung); read with a minimal join, null when the class has
  // none (business-rules §4).
  const { rows } = await db.query(
    `SELECT e.student_id AS "studentId",
            ce.enrollment_id AS "enrollmentId", c.class_id AS "classId", c.class_name AS "className",
            gl.grade_level_name AS "gradeLevelName", t.track_name AS "trackName", ce.nickname,
            ce.status, ce.enrolled_at AS "enrolledAt", ce.left_at AS "leftAt",
            sy.school_year_id AS "schoolYearId", sy.year_name AS "schoolYearName",
            sy.start_date AS "schoolYearStart", sy.end_date AS "schoolYearEnd", ${YEAR_STATE} AS "yearState",
            hu.full_name AS "homeroomTeacherName",
            EXISTS (SELECT 1 FROM ${graduationOf('e.student_id')} g WHERE g.enrollment_id = e.enrollment_id) AS graduated
     FROM ${enrollments}
     JOIN class_enrollments ce ON ce.enrollment_id = e.enrollment_id
     JOIN classes c ON c.class_id = e.class_id
     JOIN grade_levels gl ON gl.grade_level_id = c.grade_level_id
     JOIN class_tracks t ON t.track_id = c.track_id
     JOIN school_years sy ON sy.school_year_id = c.school_year_id
     LEFT JOIN teachers ht ON ht.teacher_id = c.homeroom_teacher_id
     LEFT JOIN users hu ON hu.user_id = ht.user_id
     WHERE e.student_id = ANY($${params.length}::bigint[])`,
    params,
  );
  return new Map(rows.map(({ studentId, ...enrollment }) => [studentId, enrollment]));
}

/**
 * The last class of each GRADUATED student (graduationOf, business-rules §4, 07/12/2026), for screens that show "Đã
 * ra trường · 12D1 · 2026–2027" when the student has no class in the current year (FE-14 UC-105).
 * Returns a Map studentId -> { enrollmentId, classId, className, schoolYearId, schoolYearName }.
 */
export async function findGraduations(studentIds, db = pool) {
  if (!studentIds.length) return new Map();
  const { rows } = await db.query(
    `SELECT s.student_id AS "studentId", g.enrollment_id AS "enrollmentId", g.class_id AS "classId",
            g.class_name AS "className", g.school_year_id AS "schoolYearId", g.year_name AS "schoolYearName"
     FROM students s
     JOIN LATERAL ${graduationOf('s.student_id')} g ON TRUE
     WHERE s.student_id = ANY($1::bigint[])`,
    [studentIds],
  );
  return new Map(rows.map(({ studentId, ...graduation }) => [studentId, graduation]));
}

export async function getStudentDetail(studentId) {
  const student = await findStudent(studentId);

  // null when the student has no class this year yet (business-rules §3) or no school year exists.
  const currentEnrollment = (await findCurrentEnrollments([studentId])).get(studentId) ?? null;

  // Class history: every enrollment of every year, newest first. A transfer leaves a TRANSFERRED row next to the
  // new one and a promotion adds a row in the next year (business-rules §4), so a year can have several rows.
  // The nickname is left out: it only means something inside its class (§4) and is shown in currentEnrollment.
  // As in UC-07, class_tracks.deleted_at is not filtered; soft-deleted classes are left out (business-rules §14).
  // graduated (07/12/2026): true on the grade-12 row of a student who graduated (graduationOf); the client shows
  // "Đã ra trường" there and does not work it out itself.
  const { rows: enrollmentHistory } = await pool.query(
    `SELECT ce.enrollment_id AS "enrollmentId", sy.school_year_id AS "schoolYearId", sy.year_name AS "schoolYearName",
            c.class_id AS "classId", c.class_name AS "className",
            gl.grade_level_name AS "gradeLevelName", t.track_name AS "trackName", ce.status,
            ce.enrolled_at AS "enrolledAt", ce.left_at AS "leftAt",
            sy.start_date AS "schoolYearStart", sy.end_date AS "schoolYearEnd", ${YEAR_STATE} AS "yearState",
            (ce.enrollment_id IS NOT DISTINCT FROM g.enrollment_id) AS graduated
     FROM class_enrollments ce
     JOIN classes c ON c.class_id = ce.class_id
     JOIN grade_levels gl ON gl.grade_level_id = c.grade_level_id
     JOIN class_tracks t ON t.track_id = c.track_id
     JOIN school_years sy ON sy.school_year_id = c.school_year_id
     LEFT JOIN LATERAL ${graduationOf('$1')} g ON TRUE
     WHERE ce.student_id = $1 AND c.deleted_at IS NULL
     ORDER BY sy.start_date DESC, ce.enrolled_at DESC, ce.enrollment_id DESC`,
    [studentId],
  );

  const parents = await findStudentParents(studentId);

  return { student, currentEnrollment, enrollmentHistory, parents };
}

// --- UC-12 -----------------------------------------------------------------------------------------------------

export const MAX_PARENTS_PER_STUDENT = 2; // business-rules §3

// Parents linked to a student, oldest link first; empty when none is linked yet. Shared by UC-08, UC-12 and UC-13.
// Locked parent accounts stay in the list (accounts are never deleted, only LOCKED, business-rules §3).
// ASSUMPTION: otherChildrenCount (the parent's other linked children, this student excluded) is not required by
// the documents; it lets School Manager see on SCR-12 that a parent has several children (business-rules §3).
// address lives on users (moved from parents by the team lead on Supabase); the response field keeps its name.
export async function findStudentParents(studentId, db = pool) {
  const { rows } = await db.query(
    `SELECT p.parent_id AS "parentId", pu.user_id AS "userId", pu.full_name AS "fullName",
            pu.avatar_url AS "avatarUrl", pu.phone, pu.email, sp.relationship_type AS "relationshipType",
            p.occupation, pu.address, pu.status AS "accountStatus", sp.linked_at AS "linkedAt",
            (SELECT COUNT(*) FROM student_parents osp
             WHERE osp.parent_id = sp.parent_id AND osp.student_id <> sp.student_id) AS "otherChildrenCount"
     FROM student_parents sp
     JOIN parents p ON p.parent_id = sp.parent_id
     JOIN users pu ON pu.user_id = p.user_id
     WHERE sp.student_id = $1
     ORDER BY sp.linked_at, p.parent_id`,
    [studentId],
  );
  return rows;
}

// UC-12 View Student's Parents (School Manager), SCR-12. Read only: link / unlink is UC-13. A lighter read than
// UC-08: only the header of the student and their parents. Not logged (business-rules §13).
// className is the class of the current enrollment, chosen as in UC-07 / UC-08; null when the student has no
// class this year or no school year exists (then $1 is NULL and the LEFT JOIN finds nothing).
export async function getStudentParents(studentId, db = pool) {
  const params = [await resolveSchoolYearId({}, db)];
  const enrollments = enrollmentsOfYear(params);
  params.push(studentId);
  const { rows } = await db.query(
    `SELECT s.student_id AS "studentId", s.student_code AS "studentCode", u.full_name AS "fullName",
            u.avatar_url AS "avatarUrl", c.class_name AS "className"
     FROM students s
     JOIN users u ON u.user_id = s.user_id
     LEFT JOIN ${enrollments} ON e.student_id = s.student_id
     LEFT JOIN classes c ON c.class_id = e.class_id
     WHERE s.student_id = $${params.length}`,
    params,
  );
  const student = rows[0];
  if (!student) throw notFound('MSG_STUDENT_NOT_FOUND', 'The student does not exist.');

  const parents = await findStudentParents(studentId, db);
  return { student, parents, canLinkMore: parents.length < MAX_PARENTS_PER_STUDENT };
}

// --- UC-13 -----------------------------------------------------------------------------------------------------

export const RELATIONSHIP_TYPES = ['FATHER', 'MOTHER', 'GUARDIAN']; // student_parents.relationship_type has no CHECK

// Classes whose groups a parent link concerns: every class the student is STUDYING in whose school year has not
// ended yet. Usually one class; two after a promotion (UC-11 keeps last year's enrollment STUDYING) until the old
// year ends. ASSUMPTION: a year that has ended is left out because its groups are read only (business-rules §4),
// and a later year the student was already promoted into is included, so a parent linked in the summer still
// reaches the new class. Soft-deleted classes are ignored as everywhere in FE-02.
// Same rule for many students at once (UC-14): rows { student_id, class_id, class_name }.
async function activeClassesOfStudents(client, studentIds) {
  const { rows } = await client.query(
    `SELECT ce.student_id, c.class_id, c.class_name
     FROM class_enrollments ce
     JOIN classes c ON c.class_id = ce.class_id
     JOIN school_years sy ON sy.school_year_id = c.school_year_id
     WHERE ce.student_id = ANY($1::bigint[]) AND ce.status = 'STUDYING' AND c.deleted_at IS NULL
       AND sy.end_date >= CURRENT_DATE
     ORDER BY sy.start_date, c.class_id, ce.student_id`,
    [studentIds],
  );
  return rows;
}

const activeClassesOfStudent = (client, studentId) => activeClassesOfStudents(client, [studentId]);

// Same "no class" warning for link and unlink: the link itself is saved, only the groups are not touched.
// Warning code WARN_STUDENT_HAS_NO_CLASS (approved by the lead 27/11/2026): each page that receives it has its own
// Vietnamese text (LinkChildDialog, ImportParentLinksPage, UpdateStudentRelationshipPage), so messages.js needs none.
const NO_CLASS_WARNING = {
  code: 'WARN_STUDENT_HAS_NO_CLASS',
  message: 'The student is not studying in any class; no class group was changed.',
  details: {},
};

// The one link path shared by UC-13 (one link) and UC-14 (a whole file), inside the caller's transaction
// (business-rules §4: "A new link adds the parent to GENERAL + PARENT of the child's current class, as UC-13 does").
// links: [{ studentId, parentId, parentUserId, relationshipType }]. One INSERT for every link (unnest), then each
// parent joins the GENERAL and PARENT groups of the classes their child studies in (joinClassGroups: an old row is
// reopened, a new row only for someone never in the group; a group they are already active in is skipped).
// It does NOT check the limits (link already there, at most 2 parents): the caller checks them, because only the
// caller sees the whole request – UC-13 one link, UC-14 every row of the file (existing links + earlier rows).
// Callers lock the students first (FOR UPDATE), so the checks and this write see the same links.
// Returns the warnings: a student with no class, a class with missing groups (details hold the student / class).
export async function saveParentLinks(client, links) {
  if (!links.length) return [];
  await client.query(
    `INSERT INTO student_parents (student_id, parent_id, relationship_type, linked_at)
     SELECT l.student_id, l.parent_id, l.relationship_type, NOW()
     FROM unnest($1::bigint[], $2::bigint[], $3::text[]) AS l(student_id, parent_id, relationship_type)`,
    [links.map((l) => l.studentId), links.map((l) => l.parentId), links.map((l) => l.relationshipType)],
  );

  const studentIds = [...new Set(links.map((l) => l.studentId))];
  const classRows = await activeClassesOfStudents(client, studentIds);
  const warnings = [];
  for (const studentId of studentIds) {
    if (!classRows.some((row) => row.student_id === studentId)) {
      warnings.push({ ...NO_CLASS_WARNING, details: { ...NO_CLASS_WARNING.details, studentId } });
    }
  }
  // One joinClassGroups call per class, with every parent linked to a child of that class.
  const classes = new Map();
  for (const row of classRows) {
    if (!classes.has(row.class_id)) classes.set(row.class_id, { className: row.class_name, parents: new Map() });
    for (const link of links) {
      if (link.studentId === row.student_id) classes.get(row.class_id).parents.set(link.parentUserId, 'PARENT');
    }
  }
  for (const [classId, { className, parents }] of classes) {
    const { warnings: classWarnings } = await joinClassGroups(client, classId, parents);
    for (const warning of classWarnings) warnings.push({ ...warning, details: { ...warning.details, classId, className } });
  }
  return warnings;
}

// Locks the student row (404 when missing) and returns the student's user_id. Every UC-13 call, UC-10 / UC-11 and
// UC-140 lock it first, so links of the same student, and a link racing a transfer, run one after the other.
async function lockStudent(client, studentId) {
  const { rows } = await client.query('SELECT user_id FROM students WHERE student_id = $1 FOR UPDATE', [studentId]);
  if (!rows[0]) throw notFound('MSG_STUDENT_NOT_FOUND', 'The student does not exist.');
  return rows[0].user_id;
}

// UC-13 Link Parent–Student (School Manager), SCR-13. Adds one student_parents row and puts the parent into the
// GENERAL and PARENT groups of the student's class(es) (business-rules §4), in one transaction. No account is
// created or changed (UC-13 postcondition). Returns the UC-12 shape plus warnings.
// Not logged: parent links are not in the activity_logs list (business-rules §13).
// ASSUMPTION: a LOCKED parent account can be linked; the documents do not forbid it (locked accounts keep their
// data, business-rules §3). Two parents with the same relationshipType are allowed (not forbidden either).
export async function linkParent(studentId, parentId, relationshipType) {
  return withTransaction(async (client) => {
    await lockStudent(client, studentId);

    const { rows: parentRows } = await client.query(
      `SELECT p.user_id,
              EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
                      WHERE ur.user_id = p.user_id AND r.role_code = 'PARENT') AS "hasParentRole"
       FROM parents p WHERE p.parent_id = $1`,
      [parentId],
    );
    const parent = parentRows[0];
    if (!parent) throw badRequest('MSG_PARENT_NOT_FOUND', 'The parent does not exist.');
    if (!parent.hasParentRole) throw badRequest('MSG_USER_NOT_PARENT', 'This account is not a parent account.');

    // The student row lock above already serialises links of one student; FOR UPDATE on the links themselves also
    // stops an unlink of the same rows from interleaving. Checked here so the INSERT never raises 23505.
    const { rows: links } = await client.query(
      'SELECT parent_id FROM student_parents WHERE student_id = $1 FOR UPDATE',
      [studentId],
    );
    if (links.some((link) => link.parent_id === parentId)) {
      throw badRequest('MSG_LINK_ALREADY_EXISTS', 'This parent is already linked to the student.');
    }
    if (links.length >= MAX_PARENTS_PER_STUDENT) {
      throw badRequest('MSG_MAX_PARENTS_REACHED', `A student can have at most ${MAX_PARENTS_PER_STUDENT} parents.`,
        { max: MAX_PARENTS_PER_STUDENT });
    }

    // Shared with UC-14: the link and the class groups (the limits were checked just above).
    const warnings = await saveParentLinks(client, [
      { studentId, parentId, parentUserId: parent.user_id, relationshipType },
    ]);

    return { ...(await getStudentParents(studentId, client)), warnings };
  });
}

// UC-13 Unlink Parent–Student (School Manager). HARD delete of the student_parents row (business-rules §14 lists
// it as an exception to soft delete), and the parent leaves the GENERAL and PARENT groups of the student's class(es)
// (left_at, row kept, §6) unless another of their children still studies in that class. One transaction.
// The parent account is not touched (UC-13 postcondition). Not logged (business-rules §13).
export async function unlinkParent(studentId, parentId) {
  return withTransaction(async (client) => {
    await lockStudent(client, studentId);

    const { rows: deleted } = await client.query(
      `DELETE FROM student_parents sp USING parents p
       WHERE p.parent_id = sp.parent_id AND sp.student_id = $1 AND sp.parent_id = $2
       RETURNING p.user_id`,
      [studentId, parentId],
    );
    if (!deleted[0]) throw badRequest('MSG_LINK_NOT_FOUND', 'This link does not exist.');

    // Groups are checked after the DELETE, so the sibling test only sees the parent's remaining children.
    const classes = await activeClassesOfStudent(client, studentId);
    const warnings = classes.length ? [] : [NO_CLASS_WARNING];
    for (const { class_id: classId, class_name: className } of classes) {
      await leaveParentClassGroups(client, { classId, parentUserIds: [deleted[0].user_id], exceptStudentId: studentId });
      for (const warning of await classGroupWarnings(client, classId, ['PARENT'])) {
        warnings.push({ ...warning, details: { ...warning.details, classId, className } });
      }
    }

    return { ...(await getStudentParents(studentId, client)), warnings };
  });
}

// --- UC-09 -----------------------------------------------------------------------------------------------------

// Whitelist of the columns UC-09 may write, by table. The UPDATE is built only from these entries (never from the
// body's keys); the controller has already rejected every other field. Login identifiers, password, account
// status / lock fields and student_code are deliberately absent (business-rules §3, UC-99).
const EDITABLE_COLUMNS = {
  users: {
    key: 'user_id',
    columns: {
      fullName: { column: 'full_name', type: 'varchar' },
      address: { column: 'address', type: 'varchar' },
    },
  },
  students: {
    key: 'student_id',
    columns: { dob: { column: 'dob', type: 'date' }, gender: { column: 'gender', type: 'varchar' } },
  },
};

// UPDATE for one table with only the fields present in changes, or null when none of them is. The row is written
// only if a value really differs (IS DISTINCT FROM), so an unchanged save does not fire users' set_updated_at.
function buildUpdate(table, keyValue, changes) {
  const { key, columns } = EDITABLE_COLUMNS[table];
  const params = [keyValue];
  const sets = [];
  const differs = [];
  for (const [field, { column, type }] of Object.entries(columns)) {
    if (!Object.hasOwn(changes, field)) continue;
    params.push(changes[field]);
    sets.push(`${column} = $${params.length}::${type}`);
    differs.push(`${column} IS DISTINCT FROM $${params.length}::${type}`);
  }
  if (!sets.length) return null;
  return {
    sql: `UPDATE ${table} SET ${sets.join(', ')} WHERE ${key} = $1 AND (${differs.join(' OR ')})`,
    params,
  };
}

// Business-rules §4 "Students" (agreed 03/11/2026): the date of birth gives an age of 10–30 today (this also
// rules out a date in the future). Compared in SQL so "today" is the Vietnam date (CLAUDE.md).
const MIN_STUDENT_AGE_YEARS = 10;
const MAX_STUDENT_AGE_YEARS = 30;

// UC-09 Update Student (School Manager): full name and address (users), date of birth and gender (students). Returns the same
// "student" object as UC-08. Not logged: profile edits are not in the activity_logs list (business-rules §13).
// Decided 2026-10-27: LOCKED accounts and students who left school can still be edited; student_code is never
// changed here (it is the matching key of the class import, UC-27).
export async function updateStudent(studentId, changes) {
  if (changes.dob) {
    const { rows } = await pool.query(
      `SELECT $1::date BETWEEN CURRENT_DATE - make_interval(years => $3::int)
                           AND CURRENT_DATE - make_interval(years => $2::int) AS ok`,
      [changes.dob, MIN_STUDENT_AGE_YEARS, MAX_STUDENT_AGE_YEARS],
    );
    if (!rows[0].ok) {
      throw badRequest('MSG_INVALID_PARAM', 'The date of birth is not plausible for a student.', { field: 'dob' });
    }
  }

  // users and students are written together or not at all.
  return withTransaction(async (client) => {
    // FOR UPDATE: two School Managers saving the same student at once are applied one after the other.
    const { rows } = await client.query('SELECT user_id FROM students WHERE student_id = $1 FOR UPDATE', [studentId]);
    if (!rows[0]) throw notFound('MSG_STUDENT_NOT_FOUND', 'The student does not exist.');
    await assertFullName(client, rows[0].user_id, changes.fullName);

    for (const update of [buildUpdate('users', rows[0].user_id, changes), buildUpdate('students', studentId, changes)]) {
      if (update) await client.query(update.sql, update.params);
    }
    return findStudent(studentId, client);
  });
}

// --- UC-10 -----------------------------------------------------------------------------------------------------

// Class groups a member is added to in the new class, by member type (business-rules §4: GENERAL feed + chat,
// STUDENT chat, PARENT chat). The groups themselves belong to FE-04 (UC-27 creates them on class import); UC-10 and
// UC-11 only read groups and write group_members, and never create a group.
const JOIN_GROUP_TYPES = { STUDENT: ['GENERAL', 'STUDENT'], PARENT: ['GENERAL', 'PARENT'] };

// UC-10 Transfer Student (School Manager): move a student to another class of the SAME school year and the SAME
// grade level (business-rules §4; grade level: team decision 2026-10-27). The old enrollment is never moved to the new class nor deleted: grades and attendances
// point at its enrollment_id, so it becomes TRANSFERRED (left_at = NOW()) and a new STUDYING enrollment is added.
// Everything runs in one transaction: enrollments and group memberships change together or not at all.
// Not logged: transfers are not in the activity_logs list (business-rules §13).
//
// Back to a class already left this year (11D1 -> 11A1 -> 11D1): class_enrollments keeps UNIQUE (student_id,
// class_id), so the old enrollment is reopened (STUDYING, left_at NULL) instead of a new one (lead, 03/11/2026).
// Also refused: a school year that has ended (MSG_SCHOOL_YEAR_ENDED) and a full class (MSG_CLASS_FULL). Class size
// (27/11/2026, FE-04 classSize.js): above the recommended size only with confirmOverWarning (MSG_CLASS_OVER_WARNING).
export async function transferStudent(studentId, toClassId, { confirmOverWarning = false } = {}) {
  return withTransaction(async (client) => {
    // Lock the student first: two School Managers transferring the same student run one after the other, and the
    // second one then finds the new enrollment instead of creating another one.
    const { rows: studentRows } = await client.query(
      'SELECT user_id FROM students WHERE student_id = $1 FOR UPDATE',
      [studentId],
    );
    if (!studentRows[0]) throw notFound('MSG_STUDENT_NOT_FOUND', 'The student does not exist.');
    const studentUserId = studentRows[0].user_id;

    // ASSUMPTION: the year being worked on is the current school year, found as in UC-07 / UC-08
    // (resolveSchoolYearId); the body has no schoolYearId, a transfer happens inside the running year.
    const yearId = await resolveSchoolYearId({}, client);
    const { rows: fromRows } = yearId
      ? await client.query(
        `SELECT ce.enrollment_id, ce.class_id, c.class_name, c.school_year_id, c.grade_level_id, gl.grade_level_name
         FROM class_enrollments ce
         JOIN classes c ON c.class_id = ce.class_id
         JOIN grade_levels gl ON gl.grade_level_id = c.grade_level_id
         WHERE ce.student_id = $1 AND ce.status = 'STUDYING' AND c.school_year_id = $2 AND c.deleted_at IS NULL
         ORDER BY ce.enrolled_at DESC, ce.enrollment_id DESC
         FOR UPDATE OF ce`,
        [studentId, yearId],
      )
      : { rows: [] };
    const from = fromRows[0];
    if (!from) {
      throw badRequest('MSG_NO_ACTIVE_ENROLLMENT', 'The student is not studying in any class this school year.');
    }

    // FOR SHARE: the target class cannot be soft-deleted while the transfer runs.
    const { rows: toRows } = await client.query(
      `SELECT c.class_id, c.class_name, c.school_year_id, c.grade_level_id, gl.grade_level_name
       FROM classes c
       JOIN grade_levels gl ON gl.grade_level_id = c.grade_level_id
       WHERE c.class_id = $1 AND c.deleted_at IS NULL
       FOR SHARE OF c`,
      [toClassId],
    );
    const to = toRows[0];
    if (!to) throw badRequest('MSG_CLASS_NOT_FOUND', 'The class does not exist.');
    if (to.class_id === from.class_id) {
      throw badRequest('MSG_TRANSFER_SAME_CLASS', 'The student is already studying in this class.');
    }
    if (to.school_year_id !== from.school_year_id) {
      throw badRequest('MSG_TRANSFER_DIFFERENT_YEAR',
        'The class belongs to another school year. Use student promotion (UC-11) to move to a new school year.');
    }
    // Team decision 2026-10-27 (not in business-rules.md yet): a transfer stays within the same grade level;
    // moving up a grade is UC-11. Checked after the school year so a class of another year gets the promotion hint.
    if (to.grade_level_id !== from.grade_level_id) {
      throw badRequest('MSG_TRANSFER_DIFFERENT_GRADE_LEVEL',
        'The class is in another grade level. A transfer stays within the same grade level.',
        { currentGradeLevel: from.grade_level_name, targetGradeLevel: to.grade_level_name });
    }
    // Business-rules §4: a school year that has ended is read only (lockOpenYear, FE-04: 409 MSG_SCHOOL_YEAR_ENDED).
    await lockOpenYear(client, from.school_year_id);
    // Business-rules §4: class size settings (warning / hard cap, FE-04 checkClassSize).
    const { rows: [{ size }] } = await client.query(
      `SELECT COUNT(*) AS size FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`,
      [to.class_id],
    );
    await checkClassSize([{ classId: to.class_id, className: to.class_name, current: size, adding: 1 }], { confirmOverWarning });

    // 1. Close the old enrollment (kept, with its grades and attendances). 2. Open the new one – or, back to a class
    // the student already studied in this year, reopen that enrollment (business-rules §4, lead 03/11/2026:
    // UNIQUE (student_id, class_id) stays; the earlier grades and attendances of that class come back with it).
    const { rows: [fromEnrollment] } = await client.query(
      `UPDATE class_enrollments SET status = 'TRANSFERRED', left_at = NOW()
       WHERE enrollment_id = $1
       RETURNING enrollment_id AS "enrollmentId", class_id AS "classId", status, left_at AS "leftAt"`,
      [from.enrollment_id],
    );
    const { rows: [reopened] } = await client.query(
      `UPDATE class_enrollments SET status = 'STUDYING', left_at = NULL
       WHERE student_id = $1 AND class_id = $2
       RETURNING enrollment_id AS "enrollmentId", class_id AS "classId", status, enrolled_at AS "enrolledAt"`,
      [studentId, to.class_id],
    );
    const toEnrollment = reopened
      ? { ...reopened, reopened: true }
      : (({ studentId: _studentId, ...row }) => ({ ...row, reopened: false }))(
        (await insertEnrollments(client, [{ studentId, classId: to.class_id }]))[0]);

    // BR-05: exactly one STUDYING enrollment in the year. Cannot fail after the checks above unless the data was
    // already broken (two STUDYING rows); then everything is rolled back instead of being saved half right.
    const { rows: [{ studying }] } = await client.query(
      `SELECT COUNT(*) AS studying FROM class_enrollments ce JOIN classes c ON c.class_id = ce.class_id
       WHERE ce.student_id = $1 AND ce.status = 'STUDYING' AND c.school_year_id = $2 AND c.deleted_at IS NULL`,
      [studentId, from.school_year_id],
    );
    if (studying !== 1) throw new Error(`UC-10: student ${studentId} would have ${studying} STUDYING enrollments`);

    const { leftGroups, joinedGroups, warnings } = await moveClassGroups(client, {
      studentId, studentUserId, fromClassId: from.class_id, toClassId: to.class_id,
    });

    return {
      student: await findStudent(studentId, client),
      fromEnrollment: { ...fromEnrollment, className: from.class_name },
      toEnrollment: { ...toEnrollment, className: to.class_name },
      groupChanges: { leftGroups, joinedGroups },
      warnings,
    };
  });
}

const GROUP_MEMBER_COLUMNS = `g.group_id AS "groupId", g.group_type AS "groupType", g.group_name AS "groupName",
            gm.user_id AS "userId"`;

// Group memberships of a transfer, inside the transfer's transaction (business-rules §6: transferring sets
// group_members.left_at and keeps the row; coming back to a group reopens that row, see joinClassGroups).
// Groups that do not exist are not created (FE-04); a warning is returned instead.
async function moveClassGroups(client, { studentId, studentUserId, fromClassId, toClassId }) {
  // ASSUMPTION: business-rules §6 only names the student. Their linked parents (student_parents) follow them:
  // they leave the old class's GENERAL and PARENT groups and join the new class's GENERAL and PARENT groups.
  const parentUserIds = await linkedParentUserIds(client, studentId);
  const { leftGroups } = await leaveClassGroups(client, { studentId, studentUserId, parentUserIds, classId: fromClassId });

  const memberTypeByUser = new Map([[studentUserId, 'STUDENT']]);
  for (const parentUserId of parentUserIds) memberTypeByUser.set(parentUserId, 'PARENT');
  const { joinedGroups, warnings } = await joinClassGroups(client, toClassId, memberTypeByUser);

  return { leftGroups, joinedGroups, warnings };
}

// user_id of every parent linked to the student (student_parents), in user_id order.
async function linkedParentUserIds(client, studentId) {
  const { rows } = await client.query(
    `SELECT p.user_id FROM student_parents sp JOIN parents p ON p.parent_id = sp.parent_id
     WHERE sp.student_id = $1 ORDER BY p.user_id`,
    [studentId],
  );
  return rows.map((row) => row.user_id);
}

// A student stops studying in a class (UC-10 transfer, UC-140 leaving): inside the caller's transaction, the student
// leaves every group of the class and the linked parents leave its GENERAL and PARENT groups (left_at, rows kept,
// business-rules §4 / §6). Returns leftGroups with the memberType of each row.
async function leaveClassGroups(client, { studentId, studentUserId, parentUserIds, classId }) {
  // Student: leaves every group of the class.
  // ASSUMPTION: this includes TEAM_CHAT groups of the class (teams have "members from one class", §4).
  const { rows: studentLeft } = await client.query(
    `UPDATE group_members gm SET left_at = NOW()
     FROM groups g
     WHERE g.group_id = gm.group_id AND g.class_id = $1 AND g.deleted_at IS NULL
       AND gm.user_id = $2 AND gm.left_at IS NULL
     RETURNING ${GROUP_MEMBER_COLUMNS}`,
    [classId, studentUserId],
  );
  // FE-04 (15/11/2026): in the class's teams, a "… không còn trong nhóm" line, the leadership handed over when the
  // student led the team, and a team left empty is closed (business-rules §4). Shown at the next read.
  await afterRemovedFromTeams(client, studentLeft.filter((row) => row.groupType === 'TEAM_CHAT'));

  // Parents: leave GENERAL and PARENT, unless another of their children still studies in that class.
  const parentsLeft = await leaveParentClassGroups(client, { classId, parentUserIds, exceptStudentId: studentId });

  const memberType = (userId) => (userId === studentUserId ? 'STUDENT' : 'PARENT');
  return { leftGroups: [...studentLeft, ...parentsLeft].map((row) => ({ ...row, memberType: memberType(row.userId) })) };
}

// Parents leave the GENERAL and PARENT groups of one class (left_at, row kept, business-rules §6), unless another of
// their children (not exceptStudentId) still studies in that class. Shared by UC-10 (the child moves out) and UC-13
// (the link is removed). Returns the rows closed.
// ASSUMPTION: the sibling exception is not in the documents; without it the parent would be cut off from the
// other child's class.
// A parent who also teaches the class (Teacher + Parent, business-rules §1) stays in its GENERAL group: they are
// its homeroom teacher (classes.homeroom_teacher_id) or have a teaching assignment for it. They still leave the
// PARENT group, which is for parents only. Teachers, classes and teaching_assignments are only read here.
// ASSUMPTION: an assignment counts while it is not soft-deleted and has not ended (end_date >= CURRENT_DATE); one
// that starts later still counts (the teacher is about to teach the class), one that has ended does not.
async function leaveParentClassGroups(client, { classId, parentUserIds, exceptStudentId }) {
  if (!parentUserIds.length) return [];
  const { rows } = await client.query(
    `UPDATE group_members gm SET left_at = NOW()
     FROM groups g
     WHERE g.group_id = gm.group_id AND g.class_id = $1 AND g.deleted_at IS NULL
       AND g.group_type IN ('GENERAL', 'PARENT')
       AND gm.user_id = ANY($2::bigint[]) AND gm.left_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM parents p
                       JOIN student_parents sp ON sp.parent_id = p.parent_id
                       JOIN class_enrollments ce ON ce.student_id = sp.student_id
                       WHERE p.user_id = gm.user_id AND sp.student_id <> $3
                         AND ce.class_id = $1 AND ce.status = 'STUDYING')
       AND NOT (g.group_type = 'GENERAL'
                AND EXISTS (SELECT 1 FROM teachers t
                            WHERE t.user_id = gm.user_id
                              AND (EXISTS (SELECT 1 FROM classes c
                                           WHERE c.class_id = $1 AND c.homeroom_teacher_id = t.teacher_id)
                                   OR EXISTS (SELECT 1 FROM teaching_assignments ta
                                              WHERE ta.class_id = $1 AND ta.teacher_id = t.teacher_id
                                                AND ta.deleted_at IS NULL AND ta.end_date >= CURRENT_DATE))))
     RETURNING ${GROUP_MEMBER_COLUMNS}`,
    [classId, parentUserIds, exceptStudentId],
  );
  return rows;
}

// Adds members to the class groups of one class (shared by UC-10, UC-11 and UC-13), inside the caller's transaction.
// memberTypeByUser: Map userId -> 'STUDENT' | 'PARENT' (one entry per user, so a parent of two children moving to
// the same class is added once). Only the groups that really exist are used (UC-27 may not have run, or the class
// was created by hand); a (user, group) pair that already has an active row is skipped. Never creates a group
// (FE-04) and never touches other classes' groups. Returns the rows joined (with memberType and restored) and the
// warnings.
// Business-rules §4 (agreed 03/11/2026): someone coming back to a group (e.g. transferred back to an old class, or a
// parent linked again) gets their old row back – their latest row of that group has left_at cleared, so they see
// the whole history again – instead of a new row; a new row is only added for someone never in that group. Same
// rule as FE-04's syncClassTeachers (classes/classGroups.js).
async function joinClassGroups(client, classId, memberTypeByUser) {
  // (user, group type) pairs to join.
  const userIds = [];
  const groupTypes = [];
  for (const [userId, memberType] of memberTypeByUser) {
    for (const type of JOIN_GROUP_TYPES[memberType]) {
      userIds.push(userId);
      groupTypes.push(type);
    }
  }
  // The (group, user) pairs wanted in the existing groups of the class that have no active row yet.
  const wanted = `wanted AS (
       SELECT DISTINCT g.group_id, w.user_id
       FROM unnest($2::bigint[], $3::text[]) AS w(user_id, group_type)
       JOIN groups g ON g.group_type = w.group_type AND g.class_id = $1 AND g.deleted_at IS NULL
       WHERE NOT EXISTS (SELECT 1 FROM group_members x
                         WHERE x.group_id = g.group_id AND x.user_id = w.user_id AND x.left_at IS NULL))`;
  const params = [classId, userIds, groupTypes];
  const summary = (cte) => `SELECT g.group_id AS "groupId", g.group_type AS "groupType", g.group_name AS "groupName",
            a.user_id AS "userId"
     FROM ${cte} a JOIN groups g ON g.group_id = a.group_id`;

  // 1. Back to a group they left: reopen their latest row (older data may hold several rows per person).
  const { rows: restored } = await client.query(
    `WITH ${wanted},
     back AS (
       UPDATE group_members m SET left_at = NULL
       FROM wanted w
       WHERE m.group_id = w.group_id AND m.user_id = w.user_id
         AND m.member_id = (SELECT MAX(x.member_id) FROM group_members x
                            WHERE x.group_id = w.group_id AND x.user_id = w.user_id)
       RETURNING m.group_id, m.user_id
     )
     ${summary('back')}`,
    params,
  );
  // 2. Never in that group: a new row.
  const { rows: added } = await client.query(
    `WITH ${wanted},
     added AS (
       INSERT INTO group_members (group_id, user_id, joined_at)
       SELECT w.group_id, w.user_id, NOW() FROM wanted w
       WHERE NOT EXISTS (SELECT 1 FROM group_members x WHERE x.group_id = w.group_id AND x.user_id = w.user_id)
       RETURNING group_id, user_id
     )
     ${summary('added')}`,
    params,
  );

  const joined = [
    ...restored.map((row) => ({ ...row, restored: true })),
    ...added.map((row) => ({ ...row, restored: false })),
  ].sort((a, b) => a.userId - b.userId || a.groupId - b.groupId);
  return {
    joinedGroups: joined.map((row) => ({ ...row, memberType: memberTypeByUser.get(row.userId) })),
    warnings: await classGroupWarnings(client, classId, new Set(memberTypeByUser.values())),
  };
}

// Warnings for the class groups that members of these types need but that do not exist (FE-04 creates them).
// Warnings are { code, message, details } like errors; the client maps the code to Vietnamese.
async function classGroupWarnings(client, classId, memberTypes) {
  const { rows: typeRows } = await client.query(
    `SELECT DISTINCT group_type FROM groups
     WHERE class_id = $1 AND deleted_at IS NULL AND group_type IN ('GENERAL', 'STUDENT', 'PARENT')`,
    [classId],
  );
  const existingTypes = typeRows.map((row) => row.group_type);
  const neededTypes = ['GENERAL', 'STUDENT', 'PARENT']
    .filter((type) => [...memberTypes].some((memberType) => JOIN_GROUP_TYPES[memberType].includes(type)));
  const missingGroupTypes = neededTypes.filter((type) => !existingTypes.includes(type));
  if (!existingTypes.length) {
    return [{
      code: 'WARN_CLASS_HAS_NO_GROUPS',
      message: 'The class has no class groups yet; nobody was added to or removed from a group.',
      details: { missingGroupTypes },
    }];
  }
  if (missingGroupTypes.length) {
    return [{
      code: 'WARN_CLASS_GROUPS_MISSING',
      message: 'Some class groups of the class do not exist yet; nobody was added to or removed from them.',
      details: { missingGroupTypes },
    }];
  }
  return [];
}

// New STUDYING enrollments, one INSERT for every row (shared by UC-10 and UC-11). rows: [{ studentId, classId }].
// A future column (e.g. the proposed enrollment_type) is one more field in rows, one more unnest array and one more
// column here. Returns the new rows in no particular order.
async function insertEnrollments(client, rows) {
  const { rows: inserted } = await client.query(
    `INSERT INTO class_enrollments (student_id, class_id, status, enrolled_at)
     SELECT w.student_id, w.class_id, 'STUDYING', NOW()
     FROM unnest($1::bigint[], $2::bigint[]) AS w(student_id, class_id)
     RETURNING enrollment_id AS "enrollmentId", student_id AS "studentId", class_id AS "classId", status,
               enrolled_at AS "enrolledAt"`,
    [rows.map((row) => row.studentId), rows.map((row) => row.classId)],
  );
  return inserted;
}

// --- UC-11 -----------------------------------------------------------------------------------------------------

// Business-rules §4 "Who puts a student in a class" (agreed 03/11/2026): at most 200 students per call. A whole
// grade is promoted in a few calls (the screen sends one class at a time).
export const MAX_PROMOTE_STUDENTS = 200;

// UC-11 Promote Students (School Manager): enrol students of one school year into classes of a LATER school year.
// Unlike UC-10 (business-rules §4), the old enrollment is left exactly as it is (STUDYING, left_at NULL): it is the
// history of the old year. Only a new STUDYING enrollment is added; users and students are not changed. BR-05 (one
// STUDYING enrollment per school year) still holds because the two rows are in different years.
// Business-rules §4 "Who puts a student in a class" (lead, 03/11/2026), checked here:
// - the destination year is the one right after the source year (MSG_NOT_NEXT_SCHOOL_YEAR) and has not ended
//   (MSG_SCHOOL_YEAR_ENDED, FE-04 lockOpenYear);
// - a student goes to the next grade or stays in the same grade (repeating), else SKIP_GRADE_NOT_ALLOWED;
// - a target class never goes over the class size hard cap (MSG_CLASS_FULL, FE-04 checkClassSize): the whole request
//   is refused, School Manager picks another class or fewer students; above the recommended size the request needs
//   confirmOverWarning (MSG_CLASS_OVER_WARNING lists every class concerned).
//
// groups: [{ toClassId, studentIds }] and notPromoted: [{ studentId, reason }] (already validated by the controller: no
// student twice, at most MAX_PROMOTE_STUDENTS together). A whole-request problem (school year / class / a student of
// the source class left without a decision) is a 400; a student who does not qualify is SKIPPED in the results and
// does not stop the others (UC-11 alternative flow). One transaction for the whole request: every promoted and every
// left student is written, or none (a skipped student is a normal result, not a rollback).
//
// UC-140 (AnhNT 30/11/2026, business-rules §4): every STUDYING student of the source class gets exactly one decision –
// promoted (a class of the next grade), repeating (a class of the same grade) or not promoted (notPromoted: recorded as
// leaving, the same path as dropStudent). A student already enrolled in the destination year needs none. Otherwise
// MSG_PROMOTE_INCOMPLETE lists the students missing and nothing is written. Before 30/11/2026 a student who was not
// ticked was simply not sent and stayed STUDYING in the old year with no trace (then looked "Đã hoàn thành").
// Grade 12 source class (Anh 07/12/2026, business-rules §4 "Graduated"): no decision is required – only the students
// who stay in grade 12 (groups, into a grade-12 class) or leave (notPromoted) are sent, the others graduate when the
// year ends (summary.graduating counts them). Nothing sent at all → MSG_PROMOTE_NOTHING. Grades 10 and 11 unchanged.
//
// Class groups: students join GENERAL + STUDENT of the new class, their parents GENERAL + PARENT. The old class's
// memberships of promoted students are NOT closed (no left_at): last year's groups become read only (business-rules
// §4), their members can still read them. ASSUMPTION: "read only" is derived from the school year having ended – the
// schema has no column for it and none is added here (to confirm with the team lead). A student who is not promoted
// leaves the old class's groups at once (recordLeaving).
// Not logged: promotion is not in the activity_logs list (business-rules §13); each student recorded as leaving is
// (ENROLLMENT_DROP, after COMMIT). actor: { actorId, ip } of the School Manager, for that log.
export async function promoteStudents(
  { fromSchoolYearId, toSchoolYearId, fromClassId, groups, notPromoted = [], confirmOverWarning = false },
  actor = {},
) {
  const outcome = await withTransaction(async (client) => {
    await resolveSchoolYearId({ schoolYearId: fromSchoolYearId }, client);
    await resolveSchoolYearId({ schoolYearId: toSchoolYearId }, client);
    const { rows: [{ inOrder }] } = await client.query(
      `SELECT t.start_date > f.start_date AS "inOrder"
       FROM school_years f, school_years t WHERE f.school_year_id = $1 AND t.school_year_id = $2`,
      [fromSchoolYearId, toSchoolYearId],
    );
    if (!inOrder) {
      throw badRequest('MSG_INVALID_YEAR_ORDER', 'The destination school year must start after the source school year.');
    }
    const { rows: [{ previousId }] } = await client.query(`SELECT ${previousYearSql('$1')} AS "previousId"`,
      [toSchoolYearId]);
    if (previousId !== fromSchoolYearId) {
      throw badRequest('MSG_NOT_NEXT_SCHOOL_YEAR',
        'Students are promoted only from the school year right before the destination school year.');
    }
    await lockOpenYear(client, toSchoolYearId);
    // The source year is NOT checked with lockOpenYear: an ended source year is the usual case (summer), and recording
    // a student as leaving only closes a row that already exists in it (business-rules §4, UC-140 exception).

    // Source class: must exist in the source year. FOR NO KEY UPDATE: a transfer into it (UC-10 takes the target class
    // FOR SHARE) waits until this promotion is saved, so the roster checked below stays the class's roster.
    const { rows: [fromClass] } = await client.query(
      `SELECT c.class_id, c.class_name, gl.grade_level_name FROM classes c
       JOIN grade_levels gl ON gl.grade_level_id = c.grade_level_id
       WHERE c.class_id = $1 AND c.school_year_id = $2 AND c.deleted_at IS NULL
       FOR NO KEY UPDATE OF c`,
      [fromClassId, fromSchoolYearId],
    );
    if (!fromClass) {
      throw badRequest('MSG_CLASS_NOT_FOUND', 'The source class does not exist in the source school year.', { fromClassId });
    }
    // Grade 12 (business-rules §4, Anh 07/12/2026): only the students who stay in grade 12 (groups) or leave
    // (notPromoted) are sent; everyone else graduates when the year ends – nothing is written for them.
    const lastGrade = fromClass.grade_level_name === '12';
    if (!groups.length && !notPromoted.length) {
      if (lastGrade) {
        throw badRequest('MSG_PROMOTE_NOTHING',
          'No student stays in grade 12 or leaves; the others graduate when the school year ends, nothing to save.');
      }
      // Grades 10 and 11: the same answer as before 07/12/2026 (it was checked in the controller).
      throw badRequest('MSG_INVALID_PARAM', 'Invalid value for "groups".', { field: 'groups' });
    }

    // Target classes: must exist, not be soft-deleted and belong to the destination year. FOR SHARE: none of them
    // can be soft-deleted while the promotion runs.
    const classIds = [...new Set(groups.map((group) => group.toClassId))];
    const { rows: classRows } = await client.query(
      `SELECT c.class_id, c.class_name, gl.grade_level_name FROM classes c
       JOIN grade_levels gl ON gl.grade_level_id = c.grade_level_id
       WHERE c.class_id = ANY($1::bigint[]) AND c.school_year_id = $2 AND c.deleted_at IS NULL
       FOR SHARE OF c`,
      [classIds, toSchoolYearId],
    );
    const classNameById = new Map(classRows.map((row) => [row.class_id, row.class_name]));
    const gradeByClass = new Map(classRows.map((row) => [row.class_id, Number(row.grade_level_name)]));
    const missingClassIds = classIds.filter((id) => !classNameById.has(id));
    if (missingClassIds.length) {
      throw badRequest('MSG_CLASS_NOT_FOUND', 'The class does not exist in the destination school year.',
        { classIds: missingClassIds });
    }

    // Requested students in request order, each with its target class; then the students not promoted.
    const requested = groups.flatMap((group) => group.studentIds.map((studentId) => ({ studentId, toClassId: group.toClassId })));
    const requestedIds = requested.map((item) => item.studentId);
    const notPromotedIds = notPromoted.map((item) => item.studentId);

    // The STUDYING students of the source class (every one of them needs a decision).
    const rosterOf = async () => (await client.query(
      `SELECT student_id FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING' ORDER BY student_id`,
      [fromClassId],
    )).rows.map((row) => row.student_id);
    const firstRoster = await rosterOf();
    const studentIds = [...new Set([...requestedIds, ...notPromotedIds, ...firstRoster])];

    // Lock the students first, in student_id order (two School Managers promoting overlapping lists cannot
    // deadlock), as UC-10 does: a transfer of the same student waits, and the queries below then see its result.
    const { rows: studentRows } = await client.query(
      `SELECT s.student_id, s.user_id, s.student_code, u.full_name
       FROM students s JOIN users u ON u.user_id = s.user_id
       WHERE s.student_id = ANY($1::bigint[])
       ORDER BY s.student_id
       FOR UPDATE OF s`,
      [studentIds],
    );
    const studentById = new Map(studentRows.map((row) => [row.student_id, row]));
    // Read again under the locks: a transfer out of the class that was running has been saved by now.
    const roster = await rosterOf();

    // Source enrollment = the STUDYING one of the source year, locked in student_id order. A student with several
    // (broken data, BR-05) uses the latest, as UC-10 does.
    // ASSUMPTION (team decision 2026-10-27, not in business-rules.md yet): only STUDYING counts. A student whose
    // enrollment of the source year is DROPPED, or TRANSFERRED with no STUDYING row after it, is skipped; a
    // student who transferred inside the source year is promoted from the class they study in now.
    const { rows: sourceRows } = await client.query(
      `SELECT ce.enrollment_id, ce.student_id, ce.class_id, c.class_name, gl.grade_level_name
       FROM class_enrollments ce
       JOIN classes c ON c.class_id = ce.class_id
       JOIN grade_levels gl ON gl.grade_level_id = c.grade_level_id
       WHERE ce.student_id = ANY($1::bigint[]) AND ce.status = 'STUDYING'
         AND c.school_year_id = $2 AND c.deleted_at IS NULL
       ORDER BY ce.student_id, ce.enrolled_at DESC, ce.enrollment_id DESC
       FOR UPDATE OF ce`,
      [studentIds, fromSchoolYearId],
    );
    const sourceByStudent = new Map();
    for (const row of sourceRows) if (!sourceByStudent.has(row.student_id)) sourceByStudent.set(row.student_id, row);

    // Enrollments the students already have in the destination year (any status: a student who already studied,
    // transferred or dropped there is not promoted again), and in the target classes themselves (UNIQUE
    // (student_id, class_id): checked here so the INSERT never raises 23505).
    // ASSUMPTION: enrollments in soft-deleted classes are ignored, as everywhere else in FE-02.
    const { rows: targetYearRows } = await client.query(
      `SELECT DISTINCT ce.student_id FROM class_enrollments ce JOIN classes c ON c.class_id = ce.class_id
       WHERE ce.student_id = ANY($1::bigint[]) AND c.school_year_id = $2 AND c.deleted_at IS NULL`,
      [studentIds, toSchoolYearId],
    );
    const enrolledInTargetYear = new Set(targetYearRows.map((row) => row.student_id));

    // UC-140: one decision for every STUDYING student of the source class, except those already in the destination
    // year. Checked before anything is written. Not for grade 12: the students left out graduate (07/12/2026).
    const decided = new Set([...requestedIds, ...notPromotedIds]);
    const undecided = roster.filter((studentId) => !decided.has(studentId) && !enrolledInTargetYear.has(studentId));
    if (undecided.length && !lastGrade) {
      throw badRequest('MSG_PROMOTE_INCOMPLETE',
        'Every student studying in the source class must be promoted, kept in the same grade or recorded as not promoted.',
        { studentIds: undecided });
    }

    const { rows: sameClassRows } = await client.query(
      `SELECT ce.student_id, ce.class_id FROM class_enrollments ce
       JOIN unnest($1::bigint[], $2::bigint[]) AS w(student_id, class_id)
         ON w.student_id = ce.student_id AND w.class_id = ce.class_id`,
      [requestedIds, requested.map((item) => item.toClassId)],
    );
    const sameClass = new Set(sameClassRows.map((row) => `${row.student_id}:${row.class_id}`));

    const baseOf = (studentId) => {
      const student = studentById.get(studentId);
      return { studentId, studentCode: student?.student_code ?? null, fullName: student?.full_name ?? null };
    };
    const skipOf = (base) => (reason, message, details) => ({ ...base, status: 'SKIPPED', reason, message, ...(details && { details }) });

    // Decide per student. SKIPPED is checked in this order, so each student gets the first reason that applies.
    const decisions = requested.map(({ studentId, toClassId }) => {
      const student = studentById.get(studentId);
      const base = baseOf(studentId);
      const skip = skipOf(base);
      if (!student) return skip('SKIP_STUDENT_NOT_FOUND', 'The student does not exist.');
      const source = sourceByStudent.get(studentId);
      if (!source) {
        return skip('SKIP_NO_ACTIVE_ENROLLMENT', 'The student is not studying in any class of the source school year.');
      }
      // Grade names are 10, 11, 12 (grade_levels): the next grade or the same one (repeating a year).
      const fromGrade = Number(source.grade_level_name);
      const toGrade = gradeByClass.get(toClassId);
      if (toGrade !== fromGrade && toGrade !== fromGrade + 1) {
        return skip('SKIP_GRADE_NOT_ALLOWED', 'A student goes to the next grade or stays in the same grade.',
          { fromGradeLevel: source.grade_level_name, toGradeLevel: String(toGrade) });
      }
      if (enrolledInTargetYear.has(studentId)) {
        return skip('SKIP_ALREADY_ENROLLED', 'The student already has an enrollment in the destination school year.');
      }
      // Cannot happen after the check above while the target class is in the destination year; kept as the guard
      // of UNIQUE (student_id, class_id).
      if (sameClass.has(`${studentId}:${toClassId}`)) {
        return skip('SKIP_CLASS_ENROLLMENT_EXISTS', 'The student has already been enrolled in this class.');
      }
      return { ...base, status: 'PROMOTED', toClassId, userId: student.user_id, fromClassName: source.class_name };
    });
    const toPromote = decisions.filter((decision) => decision.status === 'PROMOTED');

    // Students not promoted (UC-140). ASSUMPTION: only a student STUDYING in the source class itself can be recorded
    // as leaving here (anyone else is SKIP_NO_ACTIVE_ENROLLMENT), and not one already enrolled in the destination year
    // (SKIP_ALREADY_ENROLLED) – closing the old year's row of a student placed next year would be a contradiction.
    const leavingDecisions = notPromoted.map(({ studentId, reason }) => {
      const student = studentById.get(studentId);
      const skip = skipOf(baseOf(studentId));
      if (!student) return skip('SKIP_STUDENT_NOT_FOUND', 'The student does not exist.');
      const source = sourceByStudent.get(studentId);
      if (!source || source.class_id !== fromClassId) {
        return skip('SKIP_NO_ACTIVE_ENROLLMENT', 'The student is not studying in the source class.');
      }
      if (enrolledInTargetYear.has(studentId)) {
        return skip('SKIP_ALREADY_ENROLLED', 'The student already has an enrollment in the destination school year.');
      }
      return { ...baseOf(studentId), status: 'DROPPED', userId: student.user_id, leaveReason: reason, fromClassName: source.class_name };
    });
    const toDrop = leavingDecisions.filter((decision) => decision.status === 'DROPPED');

    // Class size settings (FE-04 checkClassSize), counting the students promoted into each class now.
    const { rows: sizeRows } = await client.query(
      `SELECT class_id, COUNT(*) AS size FROM class_enrollments
       WHERE class_id = ANY($1::bigint[]) AND status = 'STUDYING' GROUP BY class_id`,
      [classIds],
    );
    const sizeByClass = new Map(sizeRows.map((row) => [row.class_id, row.size]));
    await checkClassSize(classIds.map((classId) => ({
      classId,
      className: classNameById.get(classId),
      current: sizeByClass.get(classId) ?? 0,
      adding: toPromote.filter((decision) => decision.toClassId === classId).length,
    })), { confirmOverWarning });

    const warnings = [];
    const enrollmentIdByStudent = new Map();
    if (toPromote.length) {
      const inserted = await insertEnrollments(client,
        toPromote.map(({ studentId, toClassId }) => ({ studentId, classId: toClassId })));
      for (const row of inserted) enrollmentIdByStudent.set(row.studentId, row.enrollmentId);

      // BR-05 in the destination year. Cannot fail after the checks above; if the data was already broken,
      // everything is rolled back instead of being saved half right.
      const { rows: brokenRows } = await client.query(
        `SELECT ce.student_id FROM class_enrollments ce JOIN classes c ON c.class_id = ce.class_id
         WHERE ce.student_id = ANY($1::bigint[]) AND ce.status = 'STUDYING'
           AND c.school_year_id = $2 AND c.deleted_at IS NULL
         GROUP BY ce.student_id HAVING COUNT(*) > 1`,
        [toPromote.map((decision) => decision.studentId), toSchoolYearId],
      );
      if (brokenRows.length) {
        throw new Error(`UC-11: students ${brokenRows.map((row) => row.student_id)} would have several STUDYING enrollments`);
      }

      // Class groups of each target class: the promoted students and their linked parents (same ASSUMPTION as
      // UC-10: parents follow their child). Old classes' memberships are left as they are (see above).
      const { rows: parentRows } = await client.query(
        `SELECT sp.student_id, p.user_id FROM student_parents sp JOIN parents p ON p.parent_id = sp.parent_id
         WHERE sp.student_id = ANY($1::bigint[]) ORDER BY p.user_id`,
        [toPromote.map((decision) => decision.studentId)],
      );
      for (const classId of classIds) {
        const promotedHere = toPromote.filter((decision) => decision.toClassId === classId);
        if (!promotedHere.length) continue;
        const memberTypeByUser = new Map(promotedHere.map((decision) => [decision.userId, 'STUDENT']));
        const promotedIds = new Set(promotedHere.map((decision) => decision.studentId));
        for (const row of parentRows) {
          if (promotedIds.has(row.student_id) && !memberTypeByUser.has(row.user_id)) {
            memberTypeByUser.set(row.user_id, 'PARENT');
          }
        }
        const { warnings: classWarnings } = await joinClassGroups(client, classId, memberTypeByUser);
        const className = classNameById.get(classId);
        for (const warning of classWarnings) {
          warnings.push({ ...warning, details: { ...warning.details, classId, className } });
        }
      }
    }

    // UC-140: the students not promoted, one after the other (a parent of two of them leaves the class groups only
    // with the second one). The old class's missing-group warnings are not passed on: nobody had to join there.
    const droppedByStudent = new Map();
    for (const decision of toDrop) {
      droppedByStudent.set(decision.studentId, await recordLeaving(client, {
        studentId: decision.studentId, studentUserId: decision.userId, schoolYearId: fromSchoolYearId,
      }));
    }

    const results = [
      ...decisions.map(({ toClassId, userId, ...decision }) => (decision.status === 'PROMOTED'
        ? { ...decision, toClassName: classNameById.get(toClassId), enrollmentId: enrollmentIdByStudent.get(decision.studentId) }
        : decision)),
      ...leavingDecisions.map(({ userId, leaveReason, ...decision }) => (decision.status === 'DROPPED'
        ? { ...decision, enrollmentId: droppedByStudent.get(decision.studentId).enrollment.enrollmentId }
        : decision)),
    ];
    return {
      response: {
        summary: {
          total: results.length,
          promoted: toPromote.length,
          notPromoted: toDrop.length,
          skipped: results.length - toPromote.length - toDrop.length,
          // Grade 12 only: the STUDYING students of the source class with no decision (they graduate at the end of
          // the year), counted like the check above (students already in the destination year are not counted).
          ...(lastGrade && { graduating: undecided.length }),
        },
        results,
        warnings,
      },
      drops: toDrop.map((decision) => ({
        studentId: decision.studentId,
        reason: decision.leaveReason ?? null,
        enrollment: droppedByStudent.get(decision.studentId).enrollment,
      })),
    };
  });
  for (const drop of outcome.drops) logLeaving('ENROLLMENT_DROP', drop, actor);
  return outcome.response;
}

// --- UC-140 ----------------------------------------------------------------------------------------------------

// UC-140 Record / Undo Student Leaving (School Manager; AnhNT 30/11/2026, business-rules §4). No schema change:
// class_enrollments.status already allows DROPPED (v0.3 CHECK); the reason is only written to activity_logs.
// Recording a student as leaving is allowed in a school year that has ended – a deliberate exception to "an ended
// year is read only": it only closes a row that already exists, creates nothing in that year, and grades and
// attendance are not touched. So lockOpenYear is not called.

// The core of UC-140 inside the caller's transaction (dropStudent and promoteStudents' notPromoted); the caller has
// locked the student row. The first half of transferStudent: the STUDYING enrollment of the year becomes DROPPED
// (left_at = NOW(), row kept with its grades and attendance), the student leaves every group of that class (teams
// included: system line, leadership handed over, empty team closed) and the linked parents leave its GENERAL and
// PARENT groups (unless another child still studies there; a parent who teaches the class keeps GENERAL).
// Without the group step a student who left would still read the class feed and chat (members are read from
// group_members.left_at, groups.service.js). Returns { enrollment, leftGroups, warnings }.
async function recordLeaving(client, { studentId, studentUserId, schoolYearId }) {
  const { rows: fromRows } = schoolYearId
    ? await client.query(
      `SELECT ce.enrollment_id, ce.class_id, c.class_name, c.school_year_id
       FROM class_enrollments ce
       JOIN classes c ON c.class_id = ce.class_id
       WHERE ce.student_id = $1 AND ce.status = 'STUDYING' AND c.school_year_id = $2 AND c.deleted_at IS NULL
       ORDER BY ce.enrolled_at DESC, ce.enrollment_id DESC
       FOR UPDATE OF ce`,
      [studentId, schoolYearId],
    )
    : { rows: [] };
  const from = fromRows[0];
  if (!from) {
    throw badRequest('MSG_NO_ACTIVE_ENROLLMENT', 'The student is not studying in any class this school year.');
  }

  const { rows: [enrollment] } = await client.query(
    `UPDATE class_enrollments SET status = 'DROPPED', left_at = NOW()
     WHERE enrollment_id = $1
     RETURNING enrollment_id AS "enrollmentId", class_id AS "classId", status, left_at AS "leftAt"`,
    [from.enrollment_id],
  );

  const parentUserIds = await linkedParentUserIds(client, studentId);
  const { leftGroups } = await leaveClassGroups(client, { studentId, studentUserId, parentUserIds, classId: from.class_id });
  const memberTypes = parentUserIds.length ? ['STUDENT', 'PARENT'] : ['STUDENT'];
  const warnings = (await classGroupWarnings(client, from.class_id, memberTypes))
    .map((warning) => ({ ...warning, details: { ...warning.details, classId: from.class_id, className: from.class_name } }));

  return {
    enrollment: { ...enrollment, className: from.class_name, schoolYearId: from.school_year_id },
    leftGroups,
    warnings,
  };
}

// Business-rules §13 (UC-140): ENROLLMENT_DROP / ENROLLMENT_DROP_UNDO, written after COMMIT through the pool and not
// awaited (fire-and-forget): a failed log never undoes a saved change. reason only for ENROLLMENT_DROP.
function logLeaving(action, { studentId, reason, enrollment }, { actorId = null, ip = null } = {}) {
  logActivity({
    userId: actorId,
    action,
    targetType: 'ENROLLMENT',
    targetId: enrollment.enrollmentId,
    detail: {
      studentId,
      classId: enrollment.classId,
      schoolYearId: enrollment.schoolYearId,
      ...(action === 'ENROLLMENT_DROP' && { reason: reason ?? null }),
    },
    ip,
  }).catch((err) => console.error(`[students] ${action} log for enrollment #${enrollment.enrollmentId} not written:`, err?.message));
}

// UC-140 Record Student Leaving: the student's STUDYING enrollment of schoolYearId (default: the current year,
// resolveSchoolYearId) becomes DROPPED and the student and parents leave the class groups (recordLeaving).
// reason (optional, ≤ 255) goes to activity_logs only. Returns { student, enrollment, leftGroups, warnings }.
// A graduated student's grade-12 row (graduationOf, 07/12/2026) is refused with MSG_STUDENT_GRADUATED: nothing is
// written or logged. ASSUMPTION: only dropStudent refuses it – promoteStudents' notPromoted still records a grade-12
// student as leaving in the summer, when the year has ended but the School Manager is deciding who stays.
export async function dropStudent(studentId, { schoolYearId, reason } = {}, actor = {}) {
  const result = await withTransaction(async (client) => {
    const studentUserId = await lockStudent(client, studentId);
    const yearId = await resolveSchoolYearId({ schoolYearId }, client);
    const { rows: [graduation] } = await client.query(
      `SELECT g.class_name FROM ${graduationOf('$1::bigint')} g WHERE g.school_year_id = $2`,
      [studentId, yearId],
    );
    if (graduation) {
      throw badRequest('MSG_STUDENT_GRADUATED', 'The student graduated in this school year and cannot be recorded as leaving.',
        { className: graduation.class_name });
    }
    const { enrollment, leftGroups, warnings } = await recordLeaving(client, { studentId, studentUserId, schoolYearId: yearId });
    return { student: await findStudent(studentId, client), enrollment, leftGroups, warnings };
  });
  logLeaving('ENROLLMENT_DROP', { studentId, reason, enrollment: result.enrollment }, actor);
  return result;
}

// UC-140 Undo Student Leaving: a DROPPED enrollment of this student becomes STUDYING again (left_at cleared) and the
// student (STUDENT) and linked parents (PARENT) get their old class group rows back (joinClassGroups reopens the
// latest row instead of adding one). Teams are not rejoined: the student was taken out of them like in a transfer.
// Refused while the student studies in another class of the same year (BR-05): 409 MSG_ALREADY_STUDYING.
// ASSUMPTION: the class size is not checked – undoing puts back a student the class had before. An ended year is
// allowed, like recording the leaving. An enrollment that is not this student's (or of a soft-deleted class) is
// MSG_INVALID_PARAM (field enrollmentId).
export async function restoreStudent(studentId, { enrollmentId }, actor = {}) {
  const result = await withTransaction(async (client) => {
    const studentUserId = await lockStudent(client, studentId);
    const { rows: [target] } = await client.query(
      `SELECT ce.enrollment_id, ce.status, ce.class_id, c.class_name, c.school_year_id
       FROM class_enrollments ce
       JOIN classes c ON c.class_id = ce.class_id
       WHERE ce.enrollment_id = $1 AND ce.student_id = $2 AND c.deleted_at IS NULL
       FOR UPDATE OF ce`,
      [enrollmentId, studentId],
    );
    if (!target) {
      throw badRequest('MSG_INVALID_PARAM', 'This enrollment does not belong to the student.', { field: 'enrollmentId' });
    }
    if (target.status !== 'DROPPED') {
      throw badRequest('MSG_ENROLLMENT_NOT_DROPPED', 'The enrollment is not recorded as left.');
    }
    const { rows: [other] } = await client.query(
      `SELECT c.class_name FROM class_enrollments ce JOIN classes c ON c.class_id = ce.class_id
       WHERE ce.student_id = $1 AND ce.status = 'STUDYING' AND c.school_year_id = $2 AND c.deleted_at IS NULL
         AND ce.enrollment_id <> $3
       LIMIT 1`,
      [studentId, target.school_year_id, enrollmentId],
    );
    if (other) {
      throw new AppError(409, 'MSG_ALREADY_STUDYING', 'The student studies in another class of this school year.',
        { className: other.class_name });
    }

    const { rows: [enrollment] } = await client.query(
      `UPDATE class_enrollments SET status = 'STUDYING', left_at = NULL
       WHERE enrollment_id = $1
       RETURNING enrollment_id AS "enrollmentId", class_id AS "classId", status, enrolled_at AS "enrolledAt"`,
      [enrollmentId],
    );

    const memberTypeByUser = new Map([[studentUserId, 'STUDENT']]);
    for (const parentUserId of await linkedParentUserIds(client, studentId)) memberTypeByUser.set(parentUserId, 'PARENT');
    const { joinedGroups, warnings } = await joinClassGroups(client, target.class_id, memberTypeByUser);

    return {
      student: await findStudent(studentId, client),
      enrollment: { ...enrollment, className: target.class_name, schoolYearId: target.school_year_id },
      joinedGroups,
      warnings: warnings.map((w) => ({ ...w, details: { ...w.details, classId: target.class_id, className: target.class_name } })),
    };
  });
  logLeaving('ENROLLMENT_DROP_UNDO', { studentId, enrollment: result.enrollment }, actor);
  return result;
}
