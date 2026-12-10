-- EduConnect schema v0.3 (PostgreSQL 15+, Supabase)
-- v0.3 = v0.2 converted from MySQL to PostgreSQL (22/10/2026). Same 46 tables, columns and rules; only the syntax changed:
--   AUTO_INCREMENT -> IDENTITY, DATETIME -> TIMESTAMPTZ, ON UPDATE CURRENT_TIMESTAMP -> trigger set_updated_at,
--   inline INDEX -> CREATE INDEX, TINYINT -> SMALLINT, no backticks.
-- 27/10/2026: + password_reset_requests (47 tables). Existing database: run patch_v0.3_password_reset_requests.sql.
-- 31/10/2026: + password_reset_requests.temp_password_enc. Existing database: run
--   patch_v0.3_reset_request_password.sql.
-- 02/11/2026: departments table (FE-03 Update Teacher picks a department from it). Existing database: run
--   patch_v0.3_departments.sql.
-- 28/10/2026: address moved from parents to users (every user edits their own). Existing database: run
--   patch_v0.3_users_address.sql.
-- 01/11/2026: + setting password_reset.request_cooldown_minutes; student / teacher codes are HS / GV + 4 digits.
--   Existing database: run patch_v0.3_reset_cooldown_codes.sql.
-- 01/11/2026: + password_reset_requests.delivery (emailed resets are listed too). Existing database: run
--   patch_v0.3_reset_request_delivery.sql.
-- 02/11/2026: + class_tracks.grade_level_id (class types per grade). Existing database: run
--   patch_v0.3_class_track_grade.sql.
-- 07/11/2026: FE-06 reply, reactions, delete message: messages.reply_to_message_id, deleted_for_everyone_at / _by, tables
--   message_user_deletions and message_reactions (50 tables), setting chat.delete_for_everyone_minutes. Existing database:
--   run patch_v0.3_message_actions.sql.
-- 07/11/2026: + department_subjects (FE-03: each department owns a fixed set of subjects; 51 tables). Existing
--   database: run patch_v0.3_department_subjects.sql (approved by the lead; run on the shared DB 11/11/2026).
-- 09/11/2026: + school_posts.target_roles (FE-08: a post for some roles only, e.g. the parents of grade 10). Existing
--   database: run patch_v0.3_school_post_roles.sql.
-- 10/11/2026: + attachments.storage_key and attachments.bucket (files in Supabase Storage; private files are signed
--   from the key when read). Existing database: run patch_v0.3_attachment_storage.sql.
-- 10/11/2026: + timetables, timetable_entries (FE-10: weekly pattern of a class timetable with its date range; 53
--   tables). Existing database: run patch_v0.3_timetables.sql (approved by the lead; run on the shared DB 11/11/2026).
-- 12/11/2026: + extracurricular_events.title (FE-07: the activity's name; the feed post's text is its description).
--   Existing database: run patch_v0.3_activity_title.sql (proposed by Dung, waiting for the lead).
-- 13/11/2026: + school_events (FE-10: school calendar set by the School Manager, whole school or one grade; 54 tables).
--   Existing database: run patch_v0.3_school_events.sql (proposed by Dung, waiting for the lead).
-- 15/11/2026: + groups.leader_id (team leader), + messages.message_type / system_event / target_user_id (system lines
--   in team chats). Approved by the lead. Existing database: run patch_v0.3_team_leader_system_messages.sql.
-- 17/11/2026: + post_likes.comment_id (FE-08: a comment can be liked); the CHECK becomes "exactly one of post_id /
--   school_post_id / comment_id" (post_likes_target_check), + UNIQUE (user_id, comment_id). Existing database: run
--   patch_v0.3_comment_likes.sql.
-- 17/11/2026: + attachments.sort_order (FE-08: the author orders the files of a post; the first image is the picture of
--   the card). NULL = upload order, as before. Existing database: run patch_v0.3_attachment_order.sql.
-- 17/11/2026: + comment_reports (52 tables; FE-08: a user reports a comment, the moderator deletes it or dismisses the
--   report; shared with FE-05 because it points to the comment, not the post). Existing database: run
--   patch_v0.3_comment_reports.sql.
-- 18/11/2026: + notification_recipients.role_code (FE-09: a notification row is for one role; a user sees it only
--   under that active role; primary key (notification_id, user_id, role_code)) and the AFTER INSERT statement trigger
--   trg_notification_recipients_notify (pg_notify 'notification_recipients' with the new notification ids, delivered
--   only on COMMIT; server/src/sockets/notificationListener.js listens). Existing database: run
--   patch_v0.3_notification_roles.sql (approved by the lead 18/11/2026). Folded into this file 28/11/2026 (until then
--   only the patch had it).
-- 20/11/2026: + group_members.hidden_at (FE-06 UC-132: a member hides a 1-1 chat or a team from their conversation
--   list until something new happens in it). Existing database: run patch_v0.3_conversation_hidden.sql (approved by
--   the lead, run on the shared database 20/11/2026).
-- 21/11/2026: + school_settings (56 tables; settings the School Manager edits, first the teaching load of automatic
--   scheduling: teaching.norm, teaching.homeroom_norm, teaching.max_over, teaching.max_periods_per_day). Separate from
--   system_settings, which only the System Admin edits. Existing database: run patch_v0.3_school_settings.sql (approved
--   by the lead, run on the shared DB 21/11/2026).
-- 24/11/2026: attendance.edit_deadline_time moved from system_settings to school_settings (the School Manager edits it,
--   no longer the System Admin). Existing database: run patch_v0.3_school_settings_attendance.sql (approved by the
--   lead, run on the shared DB 27/11/2026).
-- 25/11/2026: + moderation_rules, moderation_violations, message_reports (59 tables; automatic content check of comments
--   and messages, docs/moderation-plan.md), + comments.hidden_at, + comment_reports.support_note and reason
--   NEEDS_SUPPORT, settings moderation.enabled / moderation.context_window (6 since 27/11/2026). Existing database: run
--   patch_v0.3_moderation.sql, then seed_moderation_rules.sql (first rules) (written by Anh, run on the shared DB
--   27/11/2026, kept by the lead the same day).
-- 26/11/2026: + attendances.auto_from_slot_id (FE-12: later periods of a session filled automatically from the saved
--   one, business rules §12 point 3). Existing database: run patch_v0.3_attendance_auto.sql (approved by the lead, run
--   on the shared DB 26/11/2026).
-- 27/11/2026: posts.approval_status + BLOCKED (posts_approval_status_check, now named): a group post stopped by the
--   automatic check when posted or edited, seen by its author only, never a violation (business-rules §5, §17).
--   Existing database: in patch_v0.3_moderation.sql (step 6, finds the old unnamed CHECK and replaces it).
-- 10/12/2026: + attendance_emails (60 tables in this file; FE-12 UC-141: the person saving an attendance sheet emails
--   chosen students and their parents, one row per recipient per send with its result), + activity_logs action
--   ATTENDANCE_EMAIL_SEND. Existing database: run patch_v0.3_attendance_emails.sql (approved by the lead, run on the
--   shared DB 10/12/2026).
-- 10/12/2026: + subject_comments, ai_comment_jobs, student_semester_comments, comment_histories (64 tables; FE-11
--   AI-assisted comments, merged 08/12/2026), + activity_logs action SEMESTER_COMMENTS_PUBLISH, notification target
--   SEMESTER_COMMENT. Existing database: run patch_v0.3_ai_comments.sql (run on the shared DB 08/12/2026 by Khanh,
--   checked by the lead). School Manager settings: the seed below now holds the keys the code reads since 26–27/11/2026
--   (teaching.teacher_max_week, teaching.class_max_day, teaching.class_max_week, teaching.subject_max_week,
--   class.warn_students, class.max_students); the old keys teaching.norm / homeroom_norm / max_over /
--   max_periods_per_day are no longer read (a database created before keeps them, unused; the code falls back to its
--   built-in defaults when a key is missing).
-- How to run: Supabase > SQL Editor > paste the whole file > Run (on an empty database).
-- Conventions:
--   * Soft delete everywhere (deleted_at / deleted_by). Hard delete only for: post_likes (unlike),
--     message_reactions (reaction removed), class_event_viewers, teacher_subjects, department_subjects, user_roles,
--     student_parents (unlink), expired OTPs,
--     track_subjects (subject removed from a class type before the year has grades), grade_components (replaced while
--     the structure has no grades), timetable_slots without attendance (timetable range generated again),
--     school_post_grade_targets / school_post_class_targets (audience replaced when a school post is edited).
--   * Rules marked "code" are checked in the application, not in the DB.
--   * Times are TIMESTAMPTZ; the database time zone is Asia/Ho_Chi_Minh, so NOW() and ::date follow Vietnam time.

DO $$ BEGIN
  EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'Asia/Ho_Chi_Minh');
END $$;
SET timezone TO 'Asia/Ho_Chi_Minh';

-- Replaces MySQL "ON UPDATE CURRENT_TIMESTAMP" for the tables that had it (triggers are at the end of the file).
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. USERS & ROLES (1a–1f) -----------------------------------------------------

CREATE TABLE roles (
  role_id     BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  role_code   VARCHAR(50)  NOT NULL UNIQUE,      -- SYSTEM_ADMIN, SCHOOL_MANAGER, TEACHER, STUDENT, PARENT
  description VARCHAR(255)
);

CREATE TABLE users (
  user_id              BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  username             VARCHAR(50)  NOT NULL UNIQUE,   -- generated (anhnt, anhnt2…); only SA edits
  email                VARCHAR(150) NULL UNIQUE,
  phone                VARCHAR(20)  NULL UNIQUE,       -- required for parents (code)
  password_hash        VARCHAR(255) NOT NULL,
  full_name            VARCHAR(150) NOT NULL,
  avatar_url           VARCHAR(500),
  address              VARCHAR(500) NULL,              -- the only profile field users edit themselves (UC-107)
  status               VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',  -- ACTIVE, LOCKED
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_count   INT NOT NULL DEFAULT 0,
  locked_until         TIMESTAMPTZ NULL,                   -- temporary sign-in lock
  created_at           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           TIMESTAMPTZ NULL,
  CHECK (status IN ('ACTIVE','LOCKED'))
);

-- SA and STUDENT are exclusive roles (code). Hard delete allowed.
CREATE TABLE user_roles (
  user_id     BIGINT NOT NULL,
  role_id     BIGINT NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  locked_at   TIMESTAMPTZ NULL,                 -- this one role is locked (Teacher + Parent accounts)
  locked_by   BIGINT NULL,
  PRIMARY KEY (user_id, role_id),
  FOREIGN KEY (user_id) REFERENCES users(user_id),
  FOREIGN KEY (role_id) REFERENCES roles(role_id),
  FOREIGN KEY (locked_by) REFERENCES users(user_id)
);

CREATE TABLE students (
  student_id   BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id      BIGINT NOT NULL UNIQUE,
  student_code VARCHAR(50) NOT NULL UNIQUE,
  dob          DATE,
  gender       VARCHAR(10),                       -- MALE, FEMALE, OTHER
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);

CREATE TABLE teachers (
  teacher_id   BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id      BIGINT NOT NULL UNIQUE,
  teacher_code VARCHAR(50) NOT NULL UNIQUE,
  department   VARCHAR(100),
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);

-- The parent's address is users.address (moved 28/10/2026).
CREATE TABLE parents (
  parent_id  BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id    BIGINT NOT NULL UNIQUE,
  occupation VARCHAR(100),
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);

-- Max 2 parents per student (code). Unlink = hard delete.
CREATE TABLE student_parents (
  student_id        BIGINT NOT NULL,
  parent_id         BIGINT NOT NULL,
  relationship_type VARCHAR(20) NOT NULL,         -- FATHER, MOTHER, GUARDIAN
  linked_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (student_id, parent_id),
  FOREIGN KEY (student_id) REFERENCES students(student_id),
  FOREIGN KEY (parent_id)  REFERENCES parents(parent_id)
);

-- 2. SCHOOL YEARS, SEMESTERS, CLASSES (2a–2d, MOM-05) --------------------------

-- MOM-05: no is_current; the current year is found by date.
CREATE TABLE school_years (
  school_year_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  year_name      VARCHAR(50) NOT NULL UNIQUE,     -- 2026-2027
  start_date     DATE NOT NULL,
  end_date       DATE NOT NULL
);

CREATE TABLE semesters (
  semester_id    BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  school_year_id BIGINT NOT NULL,
  semester_no    SMALLINT NOT NULL,                -- 1, 2
  start_date     DATE NOT NULL,
  end_date       DATE NOT NULL,
  status         VARCHAR(10) NOT NULL DEFAULT 'OPEN',  -- OPEN, CLOSED (closed = attendance locked)
  UNIQUE (school_year_id, semester_no),
  FOREIGN KEY (school_year_id) REFERENCES school_years(school_year_id),
  CHECK (semester_no IN (1,2)),
  CHECK (status IN ('OPEN','CLOSED'))
);

CREATE TABLE grade_levels (
  grade_level_id   BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  grade_level_name VARCHAR(50) NOT NULL UNIQUE    -- 10, 11, 12
);

CREATE TABLE subjects (
  subject_id   BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  subject_code VARCHAR(50)  NOT NULL UNIQUE,
  subject_name VARCHAR(150) NOT NULL,
  deleted_at   TIMESTAMPTZ NULL
);

-- Class types (2d): e.g. A = Maths/Physics/Chemistry focus. A type belongs to one grade (its subjects and periods
-- can differ per grade) or to every grade (grade_level_id NULL); a class only uses a type of its grade or one for
-- every grade (code). Name unique per grade without case among types not deleted; a name is not used both for
-- every grade and per grade (code). Added by patch_v0.3_class_track_grade.sql (02/11/2026).
CREATE TABLE class_tracks (
  track_id       BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  track_name     VARCHAR(100) NOT NULL,
  description    VARCHAR(255),
  grade_level_id BIGINT NULL,
  deleted_at     TIMESTAMPTZ NULL,
  FOREIGN KEY (grade_level_id) REFERENCES grade_levels(grade_level_id)
);
CREATE UNIQUE INDEX uq_class_tracks_grade_name
  ON class_tracks (COALESCE(grade_level_id, 0), lower(track_name))
  WHERE deleted_at IS NULL;

-- One set of weights per school year, copied from the previous year; locked once grades exist (code).
CREATE TABLE track_subjects (
  track_subject_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  track_id         BIGINT NOT NULL,
  subject_id       BIGINT NOT NULL,
  school_year_id   BIGINT NOT NULL,
  weight           DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  periods_per_week INT NOT NULL DEFAULT 1,
  UNIQUE (track_id, subject_id, school_year_id),
  FOREIGN KEY (track_id)       REFERENCES class_tracks(track_id),
  FOREIGN KEY (subject_id)     REFERENCES subjects(subject_id),
  FOREIGN KEY (school_year_id) REFERENCES school_years(school_year_id)
);

-- Classes are per school year (2b). No homeroom teacher = warning in UI (1c).
CREATE TABLE classes (
  class_id            BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  class_name          VARCHAR(100) NOT NULL,
  grade_level_id      BIGINT NOT NULL,
  school_year_id      BIGINT NOT NULL,
  track_id            BIGINT NOT NULL,
  homeroom_teacher_id BIGINT NULL,
  deleted_at          TIMESTAMPTZ NULL,
  UNIQUE (class_name, school_year_id),
  FOREIGN KEY (grade_level_id)      REFERENCES grade_levels(grade_level_id),
  FOREIGN KEY (school_year_id)      REFERENCES school_years(school_year_id),
  FOREIGN KEY (track_id)            REFERENCES class_tracks(track_id),
  FOREIGN KEY (homeroom_teacher_id) REFERENCES teachers(teacher_id)
);

-- Promotion = new enrollment; transfer = old row TRANSFERRED + new row (2b).
CREATE TABLE class_enrollments (
  enrollment_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id    BIGINT NOT NULL,
  class_id      BIGINT NOT NULL,
  nickname      VARCHAR(100),                     -- shown only inside the class (3e)
  status        VARCHAR(20) NOT NULL DEFAULT 'STUDYING',  -- STUDYING, TRANSFERRED, DROPPED
  enrolled_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  left_at       TIMESTAMPTZ NULL,
  UNIQUE (student_id, class_id),
  FOREIGN KEY (student_id) REFERENCES students(student_id),
  FOREIGN KEY (class_id)   REFERENCES classes(class_id),
  CHECK (status IN ('STUDYING','TRANSFERRED','DROPPED'))
);

-- 3. TEACHING (5b, 5c) ----------------------------------------------------------

-- Departments (tổ chuyên môn), added 02/11/2026 (FE-03): the list the School Manager picks from on Update Teacher
-- (UC-17), so one department is always written the same way. teachers.department stores the department NAME (no foreign
-- key yet: FE-13 create / import still accept free text). Soft delete. Existing database: patch_v0.3_departments.sql.
CREATE TABLE departments (
  department_id   BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  department_name VARCHAR(100) NOT NULL UNIQUE,
  deleted_at      TIMESTAMPTZ NULL
);

-- Subjects of a department (07/11/2026, FE-03): School Manager edits them on the Departments screen; a teacher can only
-- get subjects of their department or subjects of no department (UC-17). A subject belongs to at most one department.
-- Hard delete allowed (link row). Existing database: patch_v0.3_department_subjects.sql.
CREATE TABLE department_subjects (
  department_id BIGINT NOT NULL,
  subject_id    BIGINT NOT NULL,
  PRIMARY KEY (department_id, subject_id),
  UNIQUE (subject_id),
  FOREIGN KEY (department_id) REFERENCES departments(department_id),
  FOREIGN KEY (subject_id)    REFERENCES subjects(subject_id)
);

-- Subjects a teacher can teach (MOM-05). Hard delete allowed.
CREATE TABLE teacher_subjects (
  teacher_id BIGINT NOT NULL,
  subject_id BIGINT NOT NULL,
  PRIMARY KEY (teacher_id, subject_id),
  FOREIGN KEY (teacher_id) REFERENCES teachers(teacher_id),
  FOREIGN KEY (subject_id) REFERENCES subjects(subject_id)
);

-- Teacher must teach the subject (teacher_subjects) – code.
CREATE TABLE teaching_assignments (
  assignment_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  class_id      BIGINT NOT NULL,
  subject_id    BIGINT NOT NULL,
  teacher_id    BIGINT NOT NULL,
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  deleted_at    TIMESTAMPTZ NULL,
  FOREIGN KEY (class_id)   REFERENCES classes(class_id),
  FOREIGN KEY (subject_id) REFERENCES subjects(subject_id),
  FOREIGN KEY (teacher_id) REFERENCES teachers(teacher_id)
);

-- 4. TIMETABLE & ATTENDANCE (5a, 5b, 5d) ---------------------------------------

CREATE TABLE time_slots (
  slot_id       BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  period_number INT  NOT NULL UNIQUE,
  start_time    TIME NOT NULL,
  end_time      TIME NOT NULL
);

-- One row per period per day, generated from a weekly pattern. No substitute teaching:
-- class/subject/teacher must match teaching_assignments (code). DB blocks class and teacher clashes.
CREATE TABLE timetable_slots (
  timetable_slot_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  class_id          BIGINT NOT NULL,
  subject_id        BIGINT NOT NULL,
  teacher_id        BIGINT NOT NULL,
  slot_id           BIGINT NOT NULL,
  date            DATE NOT NULL,
  room              VARCHAR(50),
  UNIQUE (class_id, date, slot_id),
  UNIQUE (teacher_id, date, slot_id),
  FOREIGN KEY (class_id)   REFERENCES classes(class_id),
  FOREIGN KEY (subject_id) REFERENCES subjects(subject_id),
  FOREIGN KEY (teacher_id) REFERENCES teachers(teacher_id),
  FOREIGN KEY (slot_id)    REFERENCES time_slots(slot_id)
);

-- Weekly pattern of a class timetable (10/11/2026, FE-10, UC-71..73). A version is valid from start_date to
-- end_date; versions of a class never overlap (code). A change from date X ends the running version on X-1 and starts
-- a new one; timetable_slots from X are generated again (slots with attendance are kept). The teacher is not stored:
-- each generated period takes the teacher of the teaching assignment covering its date.
CREATE TABLE timetables (
  timetable_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  class_id     BIGINT NOT NULL,
  start_date   DATE NOT NULL,
  end_date     DATE NOT NULL,
  created_by   BIGINT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at   TIMESTAMPTZ NULL,
  CHECK (end_date >= start_date),
  FOREIGN KEY (class_id)   REFERENCES classes(class_id),
  FOREIGN KEY (created_by) REFERENCES users(user_id)
);
CREATE INDEX idx_timetables_class ON timetables (class_id, start_date) WHERE deleted_at IS NULL;

CREATE TABLE timetable_entries (
  timetable_id BIGINT   NOT NULL,
  weekday      SMALLINT NOT NULL,                  -- ISO: 1 = Monday ... 7 = Sunday
  slot_id      BIGINT   NOT NULL,
  subject_id   BIGINT   NOT NULL,
  room         VARCHAR(50),
  PRIMARY KEY (timetable_id, weekday, slot_id),
  CHECK (weekday BETWEEN 1 AND 7),
  FOREIGN KEY (timetable_id) REFERENCES timetables(timetable_id),
  FOREIGN KEY (slot_id)      REFERENCES time_slots(slot_id),
  FOREIGN KEY (subject_id)   REFERENCES subjects(subject_id)
);

-- Edit rules (23:59 same day, homeroom teacher excused<->unexcused until semester CLOSED, then SM) – code.
CREATE TABLE attendances (
  attendance_id     BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  enrollment_id     BIGINT NOT NULL,
  timetable_slot_id BIGINT NOT NULL,
  status            VARCHAR(30) NOT NULL,         -- PRESENT, ABSENT_EXCUSED, ABSENT_UNEXCUSED, LATE
  note              TEXT,
  taken_by          BIGINT NOT NULL,              -- users.user_id
  taken_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ NULL,
  -- 26/11/2026: NULL = recorded by a person; else the period this row was filled from automatically (later periods
  -- of the same session follow the saved one until their teacher changes the student). patch_v0.3_attendance_auto.sql
  auto_from_slot_id BIGINT NULL,
  UNIQUE (enrollment_id, timetable_slot_id),
  FOREIGN KEY (enrollment_id)     REFERENCES class_enrollments(enrollment_id),
  FOREIGN KEY (timetable_slot_id) REFERENCES timetable_slots(timetable_slot_id),
  FOREIGN KEY (taken_by)          REFERENCES users(user_id),
  CONSTRAINT fk_attendances_auto_from_slot FOREIGN KEY (auto_from_slot_id) REFERENCES timetable_slots(timetable_slot_id),
  CHECK (status IN ('PRESENT','ABSENT_EXCUSED','ABSENT_UNEXCUSED','LATE'))
);

-- Every action is logged, including the first take (old_status NULL).
CREATE TABLE attendance_histories (
  history_id    BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  attendance_id BIGINT NOT NULL,
  old_status    VARCHAR(30) NULL,
  new_status    VARCHAR(30) NOT NULL,
  reason        VARCHAR(255) NULL,
  changed_by    BIGINT NOT NULL,
  changed_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (attendance_id) REFERENCES attendances(attendance_id),
  FOREIGN KEY (changed_by)    REFERENCES users(user_id)
);

-- 10/12/2026 (UC-141, business rules §12): one row per recipient per send of the attendance email. Rows of one save
-- share attendance_id + requested_at. A recipient without an email is recorded as NO_EMAIL (email NULL); PENDING ->
-- SENT / FAILED when the background sending ends (a PENDING row left by a restart becomes FAILED / INTERRUPTED, code).
-- email / recipient_kind / relationship_type are copied at sending time. error_message is technical (System Admin);
-- the sender sees the Vietnamese text of error_code. A record: never deleted, no deleted_at. patch_v0.3_attendance_emails.sql
CREATE TABLE attendance_emails (
  attendance_email_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  attendance_id       BIGINT NOT NULL,
  recipient_user_id   BIGINT NOT NULL,              -- users.user_id of the student or the parent
  recipient_kind      VARCHAR(10) NOT NULL,         -- STUDENT, PARENT
  relationship_type   VARCHAR(20) NULL,             -- parent only: FATHER, MOTHER, GUARDIAN (from student_parents)
  email               VARCHAR(150) NULL,            -- address used; NULL = the account had no email (NO_EMAIL)
  status              VARCHAR(10) NOT NULL DEFAULT 'PENDING',   -- PENDING, SENT, FAILED, NO_EMAIL
  error_code          VARCHAR(30) NULL,             -- FAILED only
  error_message       VARCHAR(500) NULL,
  requested_by        BIGINT NOT NULL,              -- users.user_id who saved the sheet
  requested_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at        TIMESTAMPTZ NULL,             -- when SENT / FAILED was known; NO_EMAIL: = requested_at
  CONSTRAINT fk_attendance_emails_attendance FOREIGN KEY (attendance_id)     REFERENCES attendances (attendance_id),
  CONSTRAINT fk_attendance_emails_recipient  FOREIGN KEY (recipient_user_id) REFERENCES users (user_id),
  CONSTRAINT fk_attendance_emails_requester  FOREIGN KEY (requested_by)      REFERENCES users (user_id),
  CONSTRAINT attendance_emails_kind_check CHECK (
    (recipient_kind = 'STUDENT' AND relationship_type IS NULL)
    OR (recipient_kind = 'PARENT' AND relationship_type IS NOT NULL
        AND relationship_type IN ('FATHER','MOTHER','GUARDIAN'))
  ),
  CONSTRAINT attendance_emails_status_check CHECK (status IN ('PENDING','SENT','FAILED','NO_EMAIL')),
  CONSTRAINT attendance_emails_email_check CHECK ((status = 'NO_EMAIL') = (email IS NULL)),
  CONSTRAINT attendance_emails_error_check CHECK (
    (status = 'FAILED' AND error_code IS NOT NULL AND error_code IN ('INVALID_ADDRESS','DAILY_LIMIT','SERVER_UNAVAILABLE',
                                                                  'MAIL_NOT_CONFIGURED','INTERRUPTED','OTHER'))
    OR (status <> 'FAILED' AND error_code IS NULL AND error_message IS NULL)
  ),
  CONSTRAINT attendance_emails_processed_check CHECK ((status = 'PENDING') = (processed_at IS NULL))
);

-- 5. CLASS CALENDAR EVENTS (5e, 5f) --------------------------------------------

-- Fixed list loaded by SQL; no UC to edit.
CREATE TABLE event_categories (
  category_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  code        VARCHAR(30)  NOT NULL UNIQUE,
  name        VARCHAR(100) NOT NULL
);

-- subject_id NULL = general event by the homeroom teacher. Homeroom teacher and creator always see it.
CREATE TABLE class_events (
  event_id             BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  class_id             BIGINT NOT NULL,
  subject_id           BIGINT NULL,
  category_id          BIGINT NOT NULL,
  title                VARCHAR(255) NOT NULL,
  description          TEXT,
  start_at             TIMESTAMPTZ NOT NULL,
  end_at               TIMESTAMPTZ NULL,
  for_students         BOOLEAN NOT NULL DEFAULT FALSE,   -- all students of the class
  for_parents          BOOLEAN NOT NULL DEFAULT FALSE,   -- all parents of the class
  for_subject_teachers BOOLEAN NOT NULL DEFAULT FALSE,   -- all teachers of the class
  reminded_at          TIMESTAMPTZ NULL,                    -- 1-day reminder sent; cleared when time changes
  created_by           BIGINT NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           TIMESTAMPTZ NULL,
  deleted_at           TIMESTAMPTZ NULL,
  FOREIGN KEY (class_id)    REFERENCES classes(class_id),
  FOREIGN KEY (subject_id)  REFERENCES subjects(subject_id),
  FOREIGN KEY (category_id) REFERENCES event_categories(category_id),
  FOREIGN KEY (created_by)  REFERENCES users(user_id)
);

-- Specific people chosen in addition to the group ticks. Hard delete allowed.
CREATE TABLE class_event_viewers (
  event_id BIGINT NOT NULL,
  user_id  BIGINT NOT NULL,
  PRIMARY KEY (event_id, user_id),
  FOREIGN KEY (event_id) REFERENCES class_events(event_id),
  FOREIGN KEY (user_id)  REFERENCES users(user_id)
);

-- School calendar (13/11/2026, FE-10): school-wide dates set by the School Manager. grade_level_id NULL = whole
-- school, else one grade.
CREATE TABLE school_events (
  event_id       BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  school_year_id BIGINT NOT NULL,
  grade_level_id BIGINT NULL,
  title          VARCHAR(255) NOT NULL,
  description    TEXT NULL,
  location       VARCHAR(255) NULL,
  start_at       TIMESTAMPTZ NOT NULL,
  end_at         TIMESTAMPTZ NULL,
  created_by     BIGINT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by     BIGINT NULL,
  updated_at     TIMESTAMPTZ NULL,
  deleted_by     BIGINT NULL,
  deleted_at     TIMESTAMPTZ NULL,
  CHECK (end_at IS NULL OR end_at > start_at),
  FOREIGN KEY (school_year_id) REFERENCES school_years(school_year_id),
  FOREIGN KEY (grade_level_id) REFERENCES grade_levels(grade_level_id),
  FOREIGN KEY (created_by)     REFERENCES users(user_id),
  FOREIGN KEY (updated_by)     REFERENCES users(user_id),
  FOREIGN KEY (deleted_by)     REFERENCES users(user_id)
);
CREATE INDEX idx_school_events_start ON school_events (start_at) WHERE deleted_at IS NULL;

-- 6. GROUPS & CHAT (3a–3h) ------------------------------------------------------

-- class_id NULL for TEACHER_SCHOOL and DIRECT. direct_key = "smallerId_largerId" for DIRECT, else NULL.
CREATE TABLE groups (
  group_id         BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  class_id         BIGINT NULL,
  group_name       VARCHAR(255) NULL,
  group_type       VARCHAR(30)  NOT NULL,         -- GENERAL, STUDENT, PARENT, TEAM_CHAT, TEACHER_SCHOOL, DIRECT
  direct_key       VARCHAR(50)  NULL UNIQUE,
  require_approval BOOLEAN NOT NULL DEFAULT TRUE, -- post approval, on by default (6d)
  created_by       BIGINT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at       TIMESTAMPTZ NULL,
  leader_id        BIGINT NULL,                   -- TEAM_CHAT only: the team leader (15/11/2026)
  FOREIGN KEY (class_id)   REFERENCES classes(class_id),
  FOREIGN KEY (created_by) REFERENCES users(user_id),
  FOREIGN KEY (leader_id)  REFERENCES users(user_id),
  CHECK (group_type IN ('GENERAL','STUDENT','PARENT','TEAM_CHAT','TEACHER_SCHOOL','DIRECT'))
);

-- Removing / transferring = set left_at (3g). Re-joining = new row. One active row per user (code).
CREATE TABLE group_members (
  member_id    BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  group_id     BIGINT NOT NULL,
  user_id      BIGINT NOT NULL,
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  left_at      TIMESTAMPTZ NULL,
  last_read_at TIMESTAMPTZ NULL,                     -- read receipts (3d)
  hidden_at    TIMESTAMPTZ NULL,                     -- UC-132: hidden from my conversation list (DIRECT / TEAM_CHAT)
  FOREIGN KEY (group_id) REFERENCES groups(group_id),
  FOREIGN KEY (user_id)  REFERENCES users(user_id)
);

CREATE TABLE messages (
  message_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  group_id   BIGINT NOT NULL,
  sender_id  BIGINT NOT NULL,
  content    TEXT NULL,                           -- NULL when the message is only attachments
  sent_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMPTZ NULL,
  reply_to_message_id     BIGINT NULL,            -- reply, one level
  deleted_for_everyone_at TIMESTAMPTZ NULL,       -- stays as a placeholder; the API never returns its content
  deleted_for_everyone_by BIGINT NULL,
  -- 15/11/2026: a SYSTEM line of a team chat (sender_id = the member it is about): TEAM_CREATED, TEAM_RENAMED
  -- (content = the new name), MEMBER_LEFT, MEMBER_REMOVED (class change), LEADER_CHANGED (target_user_id = new leader)
  message_type   VARCHAR(10) NOT NULL DEFAULT 'TEXT',
  system_event   VARCHAR(30) NULL,
  target_user_id BIGINT NULL,
  -- 17/11/2026: the sender's random id for the message (FE-06): sending it again returns the saved message, no copy
  client_message_id UUID NULL,
  FOREIGN KEY (group_id)  REFERENCES groups(group_id),
  FOREIGN KEY (sender_id) REFERENCES users(user_id),
  FOREIGN KEY (target_user_id) REFERENCES users(user_id),
  CONSTRAINT messages_type_check CHECK (message_type IN ('TEXT', 'SYSTEM')),
  CONSTRAINT messages_system_check CHECK ((message_type = 'SYSTEM') = (system_event IS NOT NULL)),
  FOREIGN KEY (reply_to_message_id)     REFERENCES messages(message_id),
  FOREIGN KEY (deleted_for_everyone_by) REFERENCES users(user_id)
);

-- "Delete for me": one row per person who removed the message from their own view. Rows are never removed.
CREATE TABLE message_user_deletions (
  message_id BIGINT NOT NULL,
  user_id    BIGINT NOT NULL,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (message_id, user_id),
  FOREIGN KEY (message_id) REFERENCES messages(message_id),
  FOREIGN KEY (user_id)    REFERENCES users(user_id)
);

-- One reaction per person per message; removing a reaction removes the row (hard delete, like post_likes).
CREATE TABLE message_reactions (
  reaction_id   BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  message_id    BIGINT NOT NULL,
  user_id       BIGINT NOT NULL,
  reaction_code VARCHAR(10) NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (message_id, user_id),
  FOREIGN KEY (message_id) REFERENCES messages(message_id),
  FOREIGN KEY (user_id)    REFERENCES users(user_id),
  CHECK (reaction_code IN ('LIKE','LOVE','HAHA','WOW','SAD','THANKS'))
);

-- Message reports (25/11/2026, moderation): same shape as comment_reports; handled by the School Manager.
CREATE TABLE message_reports (
  report_id    BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  message_id   BIGINT NOT NULL REFERENCES messages(message_id),
  reported_by  BIGINT NOT NULL REFERENCES users(user_id),
  reason       VARCHAR(50)  NOT NULL,
  note         VARCHAR(500) NULL,
  status       VARCHAR(20)  NOT NULL DEFAULT 'PENDING',  -- PENDING, RESOLVED (hidden), DISMISSED (kept)
  support_note VARCHAR(1000) NULL,                       -- outcome of the support, required when a NEEDS_SUPPORT report is handled
  resolved_by  BIGINT NULL REFERENCES users(user_id),
  resolved_at  TIMESTAMPTZ NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at   TIMESTAMPTZ NULL,
  CONSTRAINT message_reports_message_id_reported_by_key UNIQUE (message_id, reported_by),
  CONSTRAINT message_reports_reason_check
    CHECK (reason IN ('INAPPROPRIATE_LANGUAGE','HARASSMENT','SPAM','FALSE_INFORMATION','NEEDS_SUPPORT','OTHER')),
  CONSTRAINT message_reports_status_check CHECK (status IN ('PENDING','RESOLVED','DISMISSED')),
  CONSTRAINT message_reports_resolved_check
    CHECK ((status = 'PENDING') = (resolved_at IS NULL) AND (resolved_at IS NULL) = (resolved_by IS NULL)),
  CONSTRAINT message_reports_support_check
    CHECK (reason <> 'NEEDS_SUPPORT' OR status = 'PENDING' OR support_note IS NOT NULL)
);

-- 7. GROUP FEED (6a–6e) ---------------------------------------------------------

CREATE TABLE posts (
  post_id         BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  group_id        BIGINT NOT NULL,
  author_id       BIGINT NOT NULL,
  content         TEXT NOT NULL,
  approval_status VARCHAR(20) NOT NULL DEFAULT 'APPROVED',  -- APPROVED, PENDING, REJECTED, BLOCKED (stopped by the
                                                     -- automatic check when posted / edited: author only, 27/11/2026)
  reviewed_by     BIGINT NULL,
  reviewed_at     TIMESTAMPTZ NULL,
  is_pinned       BOOLEAN NOT NULL DEFAULT FALSE,
  is_hidden       BOOLEAN NOT NULL DEFAULT FALSE,
  hidden_by       BIGINT NULL,
  hidden_at       TIMESTAMPTZ NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NULL,                  -- set by code on edit ("edited" label)
  deleted_at      TIMESTAMPTZ NULL,
  deleted_by      BIGINT NULL,
  FOREIGN KEY (group_id)    REFERENCES groups(group_id),
  FOREIGN KEY (author_id)   REFERENCES users(user_id),
  FOREIGN KEY (reviewed_by) REFERENCES users(user_id),
  FOREIGN KEY (hidden_by)   REFERENCES users(user_id),
  FOREIGN KEY (deleted_by)  REFERENCES users(user_id),
  CONSTRAINT posts_approval_status_check CHECK (approval_status IN ('APPROVED','PENDING','REJECTED','BLOCKED'))
);

-- 8. SCHOOL FEED (6f) -----------------------------------------------------------

-- No target rows = whole school.
CREATE TABLE school_posts (
  school_post_id    BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  author_id         BIGINT NOT NULL,
  title             VARCHAR(255) NOT NULL,
  content           TEXT NOT NULL,
  post_type         VARCHAR(30) NOT NULL,         -- ANNOUNCEMENT (react/comment), NEWS (view only)
  send_notification BOOLEAN NOT NULL,             -- default by type: ANNOUNCEMENT true, NEWS false (code)
  is_pinned         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ NULL,
  deleted_at        TIMESTAMPTZ NULL,
  deleted_by        BIGINT NULL,
  -- Roles that get the post inside the chosen grades / classes (STUDENT, PARENT, TEACHER); NULL = every role. School
  -- Managers see every post, the homeroom teacher of a targeted class always gets it (code).
  target_roles      VARCHAR(20)[] NULL,
  FOREIGN KEY (author_id)  REFERENCES users(user_id),
  FOREIGN KEY (deleted_by) REFERENCES users(user_id),
  CHECK (post_type IN ('ANNOUNCEMENT','NEWS')),
  CHECK (target_roles <@ ARRAY['STUDENT','PARENT','TEACHER']::VARCHAR(20)[])
);

CREATE TABLE school_post_grade_targets (
  school_post_id BIGINT NOT NULL,
  grade_level_id BIGINT NOT NULL,
  PRIMARY KEY (school_post_id, grade_level_id),
  FOREIGN KEY (school_post_id) REFERENCES school_posts(school_post_id),
  FOREIGN KEY (grade_level_id) REFERENCES grade_levels(grade_level_id)
);

CREATE TABLE school_post_class_targets (
  school_post_id BIGINT NOT NULL,
  class_id       BIGINT NOT NULL,
  PRIMARY KEY (school_post_id, class_id),
  FOREIGN KEY (school_post_id) REFERENCES school_posts(school_post_id),
  FOREIGN KEY (class_id)       REFERENCES classes(class_id)
);

-- 9. COMMENTS, LIKES, ATTACHMENTS (shared by group posts and school posts) ------

-- Exactly one of post_id / school_post_id. Multi-level replies. A comment that matches a moderation rule is hidden
-- automatically (hidden_at, 25/11/2026: only its author still sees it); the School Manager can unhide it.
CREATE TABLE comments (
  comment_id        BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  post_id           BIGINT NULL,
  school_post_id    BIGINT NULL,
  parent_comment_id BIGINT NULL,
  author_id         BIGINT NOT NULL,
  content           TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ NULL,
  deleted_at        TIMESTAMPTZ NULL,
  deleted_by        BIGINT NULL,
  -- 25/11/2026 (moderation): hidden by the automatic content check, separate from deleted_at so the School Manager
  -- can unhide it; deleting from a report still uses deleted_at
  hidden_at         TIMESTAMPTZ NULL,
  FOREIGN KEY (post_id)           REFERENCES posts(post_id),
  FOREIGN KEY (school_post_id)    REFERENCES school_posts(school_post_id),
  FOREIGN KEY (parent_comment_id) REFERENCES comments(comment_id),
  FOREIGN KEY (author_id)         REFERENCES users(user_id),
  FOREIGN KEY (deleted_by)        REFERENCES users(user_id),
  CHECK ((post_id IS NULL) <> (school_post_id IS NULL))
);

-- Like only (6a). Unlike = hard delete. Exactly one target: a group post, a school post or a comment (17/11/2026).
-- Deleting a comment (soft) leaves its likes; they are not read while the comment is deleted.
CREATE TABLE post_likes (
  like_id        BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id        BIGINT NOT NULL,
  post_id        BIGINT NULL,
  school_post_id BIGINT NULL,
  comment_id     BIGINT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, post_id),
  UNIQUE (user_id, school_post_id),
  UNIQUE (user_id, comment_id),
  FOREIGN KEY (user_id)        REFERENCES users(user_id),
  FOREIGN KEY (post_id)        REFERENCES posts(post_id),
  FOREIGN KEY (school_post_id) REFERENCES school_posts(school_post_id),
  FOREIGN KEY (comment_id)     REFERENCES comments(comment_id),
  CONSTRAINT post_likes_target_check CHECK (num_nonnulls(post_id, school_post_id, comment_id) = 1)
);

-- A report of a comment (17/11/2026). Points to the comment, so it serves both feeds (comments.post_id: FE-05 group
-- feed, comments.school_post_id: FE-08 school feed); who handles it is checked by the server (FE-08: School Manager,
-- school post comments only; FE-05: the group moderator). One report per person per comment. A report hides nothing:
-- the moderator deletes the comment (soft, RESOLVED) or keeps it (DISMISSED). The comment's author is never told who
-- reported it (code). reason codes (Vietnamese in the client): INAPPROPRIATE_LANGUAGE, HARASSMENT, SPAM,
-- FALSE_INFORMATION, NEEDS_SUPPORT (25/11/2026, "Cần được hỗ trợ"), OTHER (OTHER needs a note, code).
CREATE TABLE comment_reports (
  report_id   BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  comment_id  BIGINT NOT NULL,
  reported_by BIGINT NOT NULL,
  reason      VARCHAR(50) NOT NULL,
  note        VARCHAR(500) NULL,                      -- free text, optional
  status      VARCHAR(20) NOT NULL DEFAULT 'PENDING', -- PENDING, RESOLVED (comment deleted), DISMISSED (kept)
  resolved_by BIGINT NULL,
  resolved_at TIMESTAMPTZ NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at  TIMESTAMPTZ NULL,
  -- 25/11/2026 (moderation): outcome of the support given for a NEEDS_SUPPORT report ("Cần được hỗ trợ")
  support_note VARCHAR(1000) NULL,
  CONSTRAINT comment_reports_comment_id_fkey  FOREIGN KEY (comment_id)  REFERENCES comments(comment_id),
  CONSTRAINT comment_reports_reported_by_fkey FOREIGN KEY (reported_by) REFERENCES users(user_id),
  CONSTRAINT comment_reports_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES users(user_id),
  CONSTRAINT comment_reports_comment_id_reported_by_key UNIQUE (comment_id, reported_by),
  CONSTRAINT comment_reports_reason_check   -- + NEEDS_SUPPORT (25/11/2026, moderation)
    CHECK (reason IN ('INAPPROPRIATE_LANGUAGE','HARASSMENT','SPAM','FALSE_INFORMATION','NEEDS_SUPPORT','OTHER')),
  CONSTRAINT comment_reports_status_check CHECK (status IN ('PENDING','RESOLVED','DISMISSED')),
  CONSTRAINT comment_reports_resolved_check
    CHECK ((status = 'PENDING') = (resolved_at IS NULL) AND (resolved_at IS NULL) = (resolved_by IS NULL))
);

-- Automatic content check (25/11/2026, docs/moderation-plan.md). No table keeps a copy of the content: only
-- comment_id / message_id; the content is always read from its own table through the permission-checked path.
-- The rule list: the School Manager edits it, no deploy needed. pattern = lower case, accents kept as typed. No
-- category for self-harm content: it is never hidden automatically, only reported (NEEDS_SUPPORT).
CREATE TABLE moderation_rules (
  rule_id            BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  pattern            VARCHAR(100) NOT NULL,          -- lower case, accents kept as typed
  match_type         VARCHAR(10)  NOT NULL DEFAULT 'WORD',
  accent_insensitive BOOLEAN      NOT NULL DEFAULT FALSE,
  category           VARCHAR(30)  NOT NULL,
  is_active          BOOLEAN      NOT NULL DEFAULT TRUE,
  created_by BIGINT NULL REFERENCES users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by BIGINT NULL REFERENCES users(user_id),
  updated_at TIMESTAMPTZ NULL,
  deleted_at TIMESTAMPTZ NULL,
  CONSTRAINT moderation_rules_match_type_check CHECK (match_type IN ('WORD','PHRASE')),
  CONSTRAINT moderation_rules_category_check
    CHECK (category IN ('INAPPROPRIATE_LANGUAGE','HARASSMENT','SEXUAL','VIOLENCE','DISCRIMINATION'))
);

-- Every violation (automatic or from a report): the only source of the statistics screen. Messages need no new
-- column: hidden = messages.deleted_for_everyone_at set with deleted_for_everyone_by NULL.
CREATE TABLE moderation_violations (
  violation_id  BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  content_type  VARCHAR(20) NOT NULL,             -- SCHOOL_COMMENT, GROUP_COMMENT, MESSAGE
  comment_id    BIGINT NULL REFERENCES comments(comment_id),
  message_id    BIGINT NULL REFERENCES messages(message_id),
  author_id     BIGINT NOT NULL REFERENCES users(user_id),
  class_id      BIGINT NULL REFERENCES classes(class_id),  -- the student's class at the time of the violation
  source        VARCHAR(10) NOT NULL,             -- AUTO | REPORT
  category      VARCHAR(30) NOT NULL,
  rule_ids      BIGINT[] NULL,                    -- the rules that matched, AUTO only
  status        VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',   -- ACTIVE | UNHIDDEN
  unhidden_by   BIGINT NULL REFERENCES users(user_id),
  unhidden_at   TIMESTAMPTZ NULL,
  unhide_reason VARCHAR(500) NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT moderation_violations_target_check CHECK ((comment_id IS NULL) <> (message_id IS NULL)),
  CONSTRAINT moderation_violations_source_check CHECK (source IN ('AUTO','REPORT')),
  CONSTRAINT moderation_violations_rules_check  CHECK ((source = 'AUTO') = (rule_ids IS NOT NULL)),
  CONSTRAINT moderation_violations_status_check CHECK (status IN ('ACTIVE','UNHIDDEN')),
  CONSTRAINT moderation_violations_unhide_check
    CHECK ((status = 'UNHIDDEN') = (unhidden_at IS NOT NULL) AND (unhidden_at IS NULL) = (unhidden_by IS NULL)),
  CONSTRAINT moderation_violations_category_check
    CHECK (category IN ('INAPPROPRIATE_LANGUAGE','HARASSMENT','SEXUAL','VIOLENCE','DISCRIMINATION',
                        'SPAM','FALSE_INFORMATION','OTHER'))
);

-- Files live in cloud storage (Supabase Storage); DB keeps the URL. Images/files <= 10 MB, video <= 50 MB (code,
-- system_settings). storage_key = path inside the bucket, used to sign links to private files and to delete the file;
-- for a private bucket file_url is the unsigned object URL, for reference only. Both NULL for files not in a bucket
-- (local disk driver in development); never one without the other (attachments_storage_key_bucket_check).
CREATE TABLE attachments (
  attachment_id  BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  post_id        BIGINT NULL,
  school_post_id BIGINT NULL,
  message_id     BIGINT NULL,
  file_url       VARCHAR(500) NOT NULL,
  file_name      VARCHAR(255) NOT NULL,
  mime_type      VARCHAR(100) NOT NULL,
  size_bytes     BIGINT NOT NULL,
  uploaded_by    BIGINT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at     TIMESTAMPTZ NULL,
  storage_key    VARCHAR(500) NULL,               -- added 10/11/2026 (patch_v0.3_attachment_storage.sql)
  bucket         VARCHAR(50)  NULL,
  sort_order     SMALLINT     NULL,               -- added 17/11/2026 (patch_v0.3_attachment_order.sql): 0 = first; NULL = upload order (sorted NULLS LAST, then created_at)
  FOREIGN KEY (post_id)        REFERENCES posts(post_id),
  FOREIGN KEY (school_post_id) REFERENCES school_posts(school_post_id),
  FOREIGN KEY (message_id)     REFERENCES messages(message_id),
  FOREIGN KEY (uploaded_by)    REFERENCES users(user_id),
  CHECK (num_nonnulls(post_id, school_post_id, message_id) = 1),
  CONSTRAINT attachments_storage_key_bucket_check CHECK ((storage_key IS NULL) = (bucket IS NULL))
);

-- 10. EXTRACURRICULAR EVENTS (7d) ------------------------------------------------

-- An activity is a post in the class feed plus these details.
CREATE TABLE extracurricular_events (
  event_id              BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  post_id               BIGINT NOT NULL UNIQUE,
  title                 VARCHAR(255) NOT NULL,    -- FE-07 12/11/2026 (patch_v0.3_activity_title.sql); the post text = description
  location              VARCHAR(255),
  start_at              TIMESTAMPTZ NOT NULL,
  end_at                TIMESTAMPTZ NULL,
  registration_deadline TIMESTAMPTZ NOT NULL,
  capacity              INT NULL,                 -- NULL = unlimited; full = registration blocked (code)
  status                VARCHAR(20) NOT NULL DEFAULT 'OPEN',  -- OPEN, CANCELLED
  cancelled_at          TIMESTAMPTZ NULL,
  FOREIGN KEY (post_id) REFERENCES posts(post_id),
  CHECK (status IN ('OPEN','CANCELLED')),
  CHECK (capacity IS NULL OR capacity > 0)
);

-- One row per student; either parent may register / cancel; re-registering reuses the row.
CREATE TABLE event_registrations (
  registration_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  event_id        BIGINT NOT NULL,
  student_id      BIGINT NOT NULL,
  registered_by   BIGINT NOT NULL,                -- parent's users.user_id
  status          VARCHAR(20) NOT NULL DEFAULT 'REGISTERED',  -- REGISTERED, CANCELLED
  registered_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at    TIMESTAMPTZ NULL,
  UNIQUE (event_id, student_id),
  FOREIGN KEY (event_id)      REFERENCES extracurricular_events(event_id),
  FOREIGN KEY (student_id)    REFERENCES students(student_id),
  FOREIGN KEY (registered_by) REFERENCES users(user_id),
  CHECK (status IN ('REGISTERED','CANCELLED'))
);

-- 11. NOTIFICATIONS (7a–7c) -----------------------------------------------------

-- Content stored once. is_personal = important item shown on the personal notification page.
CREATE TABLE notifications (
  notification_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  type            VARCHAR(30)  NOT NULL,          -- SCHOOL_POST, GROUP_POST, CLASS_EVENT, EXTRACURRICULAR, ATTENDANCE, GRADE, CHAT, MAINTENANCE, SYSTEM
  title           VARCHAR(255) NOT NULL,          -- short text for the bell
  detail          TEXT NULL,                      -- detailed text for personal notifications
  is_personal     BOOLEAN NOT NULL DEFAULT FALSE,
  target_type     VARCHAR(30) NULL,               -- what opens on click: POST, SCHOOL_POST, CLASS_EVENT, EXTRACURRICULAR_EVENT, ATTENDANCE, GRADE…
  target_id       BIGINT NULL,
  created_by      BIGINT NULL,                    -- NULL = system / scheduler
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(user_id)
);

-- One row per recipient and role. Unread = read_at IS NULL (also used by "View Notification Read Status").
-- role_code (18/11/2026, FE-09): the role the row is for; a user sees it only under that active role, so someone who is
-- both teacher and parent of the same class gets two rows, each read on its own (business rules §9). Every INSERT
-- gives it (code). New rows are announced in real time by trg_notification_recipients_notify (section 14).
CREATE TABLE notification_recipients (
  notification_id BIGINT NOT NULL,
  user_id         BIGINT NOT NULL,
  role_code       VARCHAR(50) NOT NULL,           -- SYSTEM_ADMIN, SCHOOL_MANAGER, TEACHER, STUDENT, PARENT
  student_id      BIGINT NULL,                    -- child concerned, so parents can filter by child
  read_at         TIMESTAMPTZ NULL,
  PRIMARY KEY (notification_id, user_id, role_code),
  FOREIGN KEY (notification_id) REFERENCES notifications(notification_id),
  FOREIGN KEY (user_id)         REFERENCES users(user_id),
  CONSTRAINT fk_notification_recipients_role FOREIGN KEY (role_code) REFERENCES roles (role_code),
  FOREIGN KEY (student_id)      REFERENCES students(student_id)
);

-- 12. GRADES (4a–4d) -------------------------------------------------------------

-- Structure per subject x grade level x semester; locked once the semester has grades (code).
-- score_count = number of scores in the component (e.g. regular tests TX = 4).
CREATE TABLE grade_components (
  component_id   BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  subject_id     BIGINT NOT NULL,
  grade_level_id BIGINT NOT NULL,
  semester_id    BIGINT NOT NULL,
  component_name VARCHAR(100) NOT NULL,
  weight         DECIMAL(5,2) NOT NULL,
  score_count    INT NOT NULL DEFAULT 1,
  -- SCORE = scored 0–10; COMMENT = assessed by comments, each assessment Đạt / Chưa đạt (Circular 22/2021). One type
  -- per structure and per subject × grade level in a school year (code); a COMMENT component's weight is stored as 1.
  -- Added by patch_v0.3_grade_comment_subjects.sql (27/11/2026).
  assessment_type VARCHAR(10) NOT NULL DEFAULT 'SCORE',
  UNIQUE (subject_id, grade_level_id, semester_id, component_name),
  FOREIGN KEY (subject_id)     REFERENCES subjects(subject_id),
  FOREIGN KEY (grade_level_id) REFERENCES grade_levels(grade_level_id),
  FOREIGN KEY (semester_id)    REFERENCES semesters(semester_id),
  CHECK (score_count >= 1),
  CHECK (weight > 0),
  CONSTRAINT grade_components_assessment_type_check CHECK (assessment_type IN ('SCORE', 'COMMENT'))
);

-- One row per individual score (TX1, TX2…). Rows are never deleted; clearing a score = score NULL.
-- Averages are not stored; they are computed when shown.
CREATE TABLE grades (
  grade_id      BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  enrollment_id BIGINT NOT NULL,
  component_id  BIGINT NOT NULL,
  attempt_no    INT NOT NULL DEFAULT 1,
  score         DECIMAL(4,2) NULL,
  result        VARCHAR(10) NULL,                 -- PASS (Đạt) / FAIL (Chưa đạt) of a COMMENT component, else NULL
  entered_by    BIGINT NOT NULL,                  -- teachers.teacher_id
  entered_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMPTZ NULL,
  UNIQUE (enrollment_id, component_id, attempt_no),
  FOREIGN KEY (enrollment_id) REFERENCES class_enrollments(enrollment_id),
  FOREIGN KEY (component_id)  REFERENCES grade_components(component_id),
  FOREIGN KEY (entered_by)    REFERENCES teachers(teacher_id),
  CHECK (score IS NULL OR (score >= 0 AND score <= 10)),
  CHECK (attempt_no >= 1),
  CONSTRAINT grades_result_check CHECK (result IS NULL OR (result IN ('PASS', 'FAIL') AND score IS NULL))
);

-- Grade book = class x subject x semester. Teacher finalizes (UC-82); blocked if any studying student
-- is missing a score (code). School Manager unlocks (UC-83).
CREATE TABLE grade_locks (
  lock_id     BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  class_id    BIGINT NOT NULL,
  subject_id  BIGINT NOT NULL,
  semester_id BIGINT NOT NULL,
  status      VARCHAR(20) NOT NULL,               -- LOCKED, UNLOCKED
  locked_by   BIGINT NULL,
  locked_at   TIMESTAMPTZ NULL,
  unlocked_by BIGINT NULL,
  unlocked_at TIMESTAMPTZ NULL,
  UNIQUE (class_id, subject_id, semester_id),
  FOREIGN KEY (class_id)    REFERENCES classes(class_id),
  FOREIGN KEY (subject_id)  REFERENCES subjects(subject_id),
  FOREIGN KEY (semester_id) REFERENCES semesters(semester_id),
  FOREIGN KEY (locked_by)   REFERENCES users(user_id),
  FOREIGN KEY (unlocked_by) REFERENCES users(user_id),
  CHECK (status IN ('LOCKED','UNLOCKED'))
);

-- Subject, component, student and attempt are reached through grade_id (4d). First entry: old_score NULL.
CREATE TABLE grade_histories (
  history_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  grade_id   BIGINT NOT NULL,
  old_score  DECIMAL(4,2) NULL,
  new_score  DECIMAL(4,2) NULL,
  old_result VARCHAR(10) NULL,                    -- the same for the result of a COMMENT component
  new_result VARCHAR(10) NULL,
  changed_by BIGINT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (grade_id)   REFERENCES grades(grade_id),
  FOREIGN KEY (changed_by) REFERENCES users(user_id),
  CONSTRAINT grade_histories_result_check
    CHECK ((old_result IS NULL OR old_result IN ('PASS', 'FAIL')) AND (new_result IS NULL OR new_result IN ('PASS', 'FAIL')))
);

-- AI-assisted teacher comments (08/12/2026, FE-11 UC-143..UC-145, built by Khanh, approved by the lead; business
-- rules §11). Level 1 – subject teacher: one comment per enrollment × subject × semester (subject_comments). Level 2 –
-- homeroom teacher: one semester comment per enrollment × semester (student_semester_comments), generated for the
-- class by the server's in-process queue (ai_comment_jobs), edited, approved, then sent (notification type GRADE,
-- target_type SEMESTER_COMMENT). Soft delete only; every content / status change goes to comment_histories.
-- input_snapshot holds ONLY the pseudonymized data sent to the AI (no name, no code). patch_v0.3_ai_comments.sql
CREATE TABLE subject_comments (
  subject_comment_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  enrollment_id   BIGINT NOT NULL,
  subject_id      BIGINT NOT NULL,
  semester_id     BIGINT NOT NULL,
  content         TEXT NULL,                       -- what the teacher saved (≤ 500 characters, code)
  ai_content      TEXT NULL,                       -- the latest suggestion (kept to measure how much teachers edit)
  source          VARCHAR(10) NULL,                -- AI / TEMPLATE / MANUAL: where the saved text started from
  prompt_version  INT NULL,
  model           VARCHAR(60) NULL,
  ai_requested_by BIGINT NULL,                     -- users.user_id of the last suggestion (rate limit)
  ai_requested_at TIMESTAMPTZ NULL,
  updated_by      BIGINT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ NULL,
  deleted_at      TIMESTAMPTZ NULL,
  FOREIGN KEY (enrollment_id)   REFERENCES class_enrollments(enrollment_id),
  FOREIGN KEY (subject_id)      REFERENCES subjects(subject_id),
  FOREIGN KEY (semester_id)     REFERENCES semesters(semester_id),
  FOREIGN KEY (ai_requested_by) REFERENCES users(user_id),
  FOREIGN KEY (updated_by)      REFERENCES users(user_id),
  CONSTRAINT subject_comments_source_check CHECK (source IS NULL OR source IN ('AI','TEMPLATE','MANUAL'))
);
CREATE UNIQUE INDEX uq_subject_comments
  ON subject_comments (enrollment_id, subject_id, semester_id) WHERE deleted_at IS NULL;
CREATE INDEX ix_subject_comments_requests ON subject_comments (ai_requested_by, ai_requested_at);

-- One "generate for the class" request of a homeroom teacher. At most one RUNNING job per class × semester.
CREATE TABLE ai_comment_jobs (
  job_id       BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  class_id     BIGINT NOT NULL,
  semester_id  BIGINT NOT NULL,
  requested_by BIGINT NOT NULL,                    -- users.user_id
  status       VARCHAR(20) NOT NULL DEFAULT 'RUNNING',
  total_count  INT NOT NULL,
  done_count   INT NOT NULL DEFAULT 0,
  failed_count INT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at  TIMESTAMPTZ NULL,
  FOREIGN KEY (class_id)     REFERENCES classes(class_id),
  FOREIGN KEY (semester_id)  REFERENCES semesters(semester_id),
  FOREIGN KEY (requested_by) REFERENCES users(user_id),
  CONSTRAINT ai_comment_jobs_status_check CHECK (status IN ('RUNNING','DONE'))
);
CREATE UNIQUE INDEX uq_ai_comment_jobs_running
  ON ai_comment_jobs (class_id, semester_id) WHERE status = 'RUNNING';

CREATE TABLE student_semester_comments (
  comment_id        BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  enrollment_id     BIGINT NOT NULL,
  semester_id       BIGINT NOT NULL,
  job_id            BIGINT NULL,
  generation_status VARCHAR(10) NULL,              -- QUEUED / RUNNING / DONE / FAILED; NULL = written by hand
  generation_error  VARCHAR(255) NULL,
  ai_content        JSONB NULL,                    -- {"strengths","improvements","advice"} as generated
  content           JSONB NULL,                    -- the homeroom teacher's version (same keys)
  source            VARCHAR(10) NULL,              -- AI / TEMPLATE / MANUAL
  status            VARCHAR(10) NOT NULL DEFAULT 'DRAFT',
  input_snapshot    JSONB NULL,                    -- pseudonymized data the text was written from
  input_hash        CHAR(64) NULL,                 -- sha256(snapshot + prompt version): "data changed since" check
  prompt_version    INT NULL,
  model             VARCHAR(60) NULL,
  input_tokens      INT NULL,
  output_tokens     INT NULL,
  approved_by       BIGINT NULL,
  approved_at       TIMESTAMPTZ NULL,
  published_by      BIGINT NULL,
  published_at      TIMESTAMPTZ NULL,
  notification_id   BIGINT NULL,
  updated_by        BIGINT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ NULL,
  deleted_at        TIMESTAMPTZ NULL,
  FOREIGN KEY (enrollment_id)   REFERENCES class_enrollments(enrollment_id),
  FOREIGN KEY (semester_id)     REFERENCES semesters(semester_id),
  FOREIGN KEY (job_id)          REFERENCES ai_comment_jobs(job_id),
  FOREIGN KEY (approved_by)     REFERENCES users(user_id),
  FOREIGN KEY (published_by)    REFERENCES users(user_id),
  FOREIGN KEY (notification_id) REFERENCES notifications(notification_id),
  FOREIGN KEY (updated_by)      REFERENCES users(user_id),
  CONSTRAINT ssc_status_check CHECK (status IN ('DRAFT','APPROVED','PUBLISHED')),
  CONSTRAINT ssc_source_check CHECK (source IS NULL OR source IN ('AI','TEMPLATE','MANUAL')),
  CONSTRAINT ssc_generation_check CHECK (generation_status IS NULL OR generation_status IN ('QUEUED','RUNNING','DONE','FAILED'))
);
CREATE UNIQUE INDEX uq_student_semester_comments
  ON student_semester_comments (enrollment_id, semester_id) WHERE deleted_at IS NULL;
CREATE INDEX ix_ssc_queue ON student_semester_comments (comment_id) WHERE generation_status = 'QUEUED';
CREATE INDEX ix_ssc_job ON student_semester_comments (job_id);

-- Every change of a comment's content or status (like grade_histories). changed_by NULL = the server's AI worker.
CREATE TABLE comment_histories (
  history_id   BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  comment_kind VARCHAR(10) NOT NULL,               -- SUBJECT (subject_comment_id) / SEMESTER (comment_id)
  comment_id   BIGINT NOT NULL,
  action       VARCHAR(20) NOT NULL,               -- GENERATED / EDITED / APPROVED / PUBLISHED
  old_content  JSONB NULL,
  new_content  JSONB NULL,
  old_status   VARCHAR(10) NULL,
  new_status   VARCHAR(10) NULL,
  changed_by   BIGINT NULL,
  changed_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (changed_by) REFERENCES users(user_id),
  CONSTRAINT comment_histories_kind_check CHECK (comment_kind IN ('SUBJECT','SEMESTER'))
);
CREATE INDEX ix_comment_histories ON comment_histories (comment_kind, comment_id);

-- 13. SYSTEM ADMINISTRATION (7e–7h) --------------------------------------------

-- Keys are loaded by SQL; SA edits values only.
CREATE TABLE system_settings (
  setting_key   VARCHAR(100) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  description   VARCHAR(255),
  updated_by    BIGINT NULL,
  updated_at    TIMESTAMPTZ NULL,
  FOREIGN KEY (updated_by) REFERENCES users(user_id)
);

-- Settings the School Manager edits ("Cài đặt hệ thống" of the School Manager, 21/11/2026). Keys are loaded by SQL;
-- SM edits values only. Same shape as system_settings, which only the System Admin edits.
CREATE TABLE school_settings (
  setting_key   VARCHAR(100) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  description   VARCHAR(255),
  updated_by    BIGINT NULL,
  updated_at    TIMESTAMPTZ NULL,
  FOREIGN KEY (updated_by) REFERENCES users(user_id)
);

-- Never deleted. Only important actions are logged (7f).
CREATE TABLE activity_logs (
  log_id      BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id     BIGINT NULL,                        -- NULL for failed sign-in with unknown account
  action      VARCHAR(50) NOT NULL,               -- LOGIN_SUCCESS, LOGIN_FAILED, ACCOUNT_CREATE, ACCOUNT_IMPORT, ACCOUNT_LOCK, ACCOUNT_UNLOCK, PASSWORD_RESET, ROLE_CHANGE, SETTING_CHANGE, GRADE_UNLOCK, CHAT_CONTEXT_VIEW, MODERATION_ITEM_VIEW, MODERATION_UNHIDE, MESSAGE_REPORT_RESOLVE, MODERATION_RULE_CHANGE, ATTENDANCE_EMAIL_SEND
  target_type VARCHAR(30) NULL,
  target_id   BIGINT NULL,
  detail      TEXT NULL,
  ip_address  VARCHAR(45) NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);

-- Notice sent when scheduled; during start_at..end_at users cannot sign in ("system under maintenance").
-- Assumption: System Admin can still sign in; ending early = update end_at.
CREATE TABLE maintenance_announcements (
  maintenance_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  title          VARCHAR(255) NOT NULL,
  message        TEXT NOT NULL,
  start_at       TIMESTAMPTZ NOT NULL,
  end_at         TIMESTAMPTZ NOT NULL,
  created_by     BIGINT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at     TIMESTAMPTZ NULL,
  FOREIGN KEY (created_by) REFERENCES users(user_id),
  CHECK (end_at > start_at)
);

-- 6-digit OTP, 5 minutes, hashed; 5 wrong attempts invalidate it; expired rows are hard deleted.
CREATE TABLE password_reset_otps (
  otp_id        BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id       BIGINT NOT NULL,
  otp_hash      VARCHAR(255) NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  used_at       TIMESTAMPTZ NULL,
  attempt_count INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);

-- Sent from the Forgot Password screen when the user cannot use the OTP (no email, lost mailbox…).
-- SA handles any account, SM only student / parent / teacher accounts (same scope as UC-100); the handler checks
-- the person's identity outside the system, then resets with UC-100. At most one PENDING request per account.
CREATE TABLE password_reset_requests (
  request_id  BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id     BIGINT NOT NULL,
  reason      VARCHAR(500) NULL,
  temp_password_enc TEXT NULL,                         -- encrypted one-time password, shown to SA / SM; NULL once used (31/10)
  delivery    VARCHAR(10) NOT NULL DEFAULT 'SCHOOL',   -- EMAIL (sent by email) or SCHOOL (handed over by SA / SM) (01/11)
  status      VARCHAR(20) NOT NULL DEFAULT 'PENDING',  -- PENDING (waiting for sign-in), DONE (used); REJECTED = old requests
  handled_by  BIGINT NULL,
  handled_at  TIMESTAMPTZ NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id)    REFERENCES users(user_id),
  FOREIGN KEY (handled_by) REFERENCES users(user_id),
  CHECK (status IN ('PENDING','DONE','REJECTED')),
  CHECK (delivery IN ('EMAIL','SCHOOL'))
);

-- 14. INDEXES AND TRIGGERS --------------------------------------------------------

CREATE INDEX idx_group_members_group_id_user_id ON group_members (group_id, user_id);
CREATE INDEX idx_messages_group_id_sent_at ON messages (group_id, sent_at);
CREATE UNIQUE INDEX uq_messages_client_message_id
  ON messages (group_id, sender_id, client_message_id) WHERE client_message_id IS NOT NULL;
CREATE INDEX idx_notification_recipients_user_role_read ON notification_recipients (user_id, role_code, read_at);
CREATE INDEX idx_comment_reports_status ON comment_reports (status, comment_id);
-- Moderation (25/11/2026): one live row per pattern; one violation per comment / message (sending the same
-- clientMessageId again never adds a second row)
CREATE UNIQUE INDEX moderation_rules_pattern_key
  ON moderation_rules (pattern) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX moderation_violations_comment_key ON moderation_violations (comment_id) WHERE comment_id IS NOT NULL;
CREATE UNIQUE INDEX moderation_violations_message_key ON moderation_violations (message_id) WHERE message_id IS NOT NULL;
CREATE INDEX moderation_violations_author_idx ON moderation_violations (author_id, created_at DESC);
CREATE INDEX moderation_violations_time_idx   ON moderation_violations (created_at DESC) WHERE status = 'ACTIVE';
CREATE INDEX message_reports_queue_idx ON message_reports (status, created_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_activity_logs_created_at ON activity_logs (created_at);
CREATE INDEX idx_attendance_emails_attendance ON attendance_emails (attendance_id, requested_at DESC);
CREATE INDEX idx_attendance_emails_pending ON attendance_emails (requested_at) WHERE status = 'PENDING';
CREATE INDEX idx_password_reset_otps_user_id_expires_at ON password_reset_otps (user_id, expires_at);
CREATE UNIQUE INDEX uq_password_reset_requests_pending ON password_reset_requests (user_id) WHERE status = 'PENDING';

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_attendances_updated_at BEFORE UPDATE ON attendances FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_class_events_updated_at BEFORE UPDATE ON class_events FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_grades_updated_at BEFORE UPDATE ON grades FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_system_settings_updated_at BEFORE UPDATE ON system_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_school_settings_updated_at BEFORE UPDATE ON school_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Real-time notifications (18/11/2026, FE-09): after an INSERT statement on notification_recipients, pg_notify sends
-- the new notification ids ('<id>,<id>…'). PostgreSQL delivers NOTIFY only on COMMIT (nothing on ROLLBACK), so the
-- server (LISTEN, server/src/sockets/notificationListener.js) never announces a notification that does not exist.
CREATE OR REPLACE FUNCTION notify_new_notification_recipients() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ids TEXT;
BEGIN
  SELECT string_agg(DISTINCT notification_id::text, ',') INTO ids FROM new_rows;
  IF ids IS NOT NULL THEN
    PERFORM pg_notify('notification_recipients', ids);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_notification_recipients_notify AFTER INSERT ON notification_recipients
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION notify_new_notification_recipients();

-- 15. SUPABASE SECURITY -----------------------------------------------------------

-- Supabase publishes the public schema through its REST API. Our app talks to the DB only through the Node server
-- (role postgres, which bypasses RLS), so RLS is turned on with no policies: the REST API sees nothing.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- 16. SEED DATA ------------------------------------------------------------------

INSERT INTO roles (role_code, description) VALUES
  ('SYSTEM_ADMIN',   'System Admin'),
  ('SCHOOL_MANAGER', 'School Manager'),
  ('TEACHER',        'Teacher'),
  ('STUDENT',        'Student'),
  ('PARENT',         'Parent');

INSERT INTO event_categories (code, name) VALUES
  ('TEST',           'Kiểm tra'),
  ('DEADLINE',       'Hạn nộp bài'),
  ('PARENT_MEETING', 'Họp phụ huynh'),
  ('CLASS_MEETING',  'Sinh hoạt lớp'),
  ('OTHER',          'Khác');

INSERT INTO system_settings (setting_key, setting_value, description) VALUES
  ('login.max_failed_attempts',     '5',     'Wrong passwords before a temporary sign-in lock'),
  ('login.lock_minutes_step',       '5',     'Lock length added each time (minutes)'),
  ('login.lock_minutes_max',        '30',    'Maximum lock length (minutes)'),
  ('upload.max_file_mb',            '10',    'Max size for images and files (MB)'),
  ('upload.max_video_mb',           '50',    'Max size for videos (MB)'),
  ('otp.expiry_minutes',            '5',     'Password reset OTP lifetime (minutes)'),
  ('password_reset.request_cooldown_minutes', '15', 'Minimum time between two automatic resets of one account from a reset request (minutes)'),
  ('chat.delete_for_everyone_minutes', '15', 'Time allowed to delete a chat message for everyone (minutes)'),
  ('moderation.enabled',        'true', 'Scan comments and messages when they are sent'),
  ('moderation.context_window', '6',    'Messages shown before and after a reported message');

-- School Manager settings (UC-133, SCR-86). Keys and defaults = the built-in defaults of the code
-- (schoolSettings.service.js GROUPS; replaced the teacher norms 26/11/2026, subject and class size added 27/11/2026).
INSERT INTO school_settings (setting_key, setting_value, description) VALUES
  ('teaching.teacher_max_week', '25', 'Most periods a teacher teaches a week (1–25)'),
  ('teaching.class_max_day',    '7',  'Most periods a class has a day (1–7)'),
  ('teaching.class_max_week',   '38', 'Most periods a class has a week (1–42)'),
  ('teaching.subject_max_week', '10', 'Most periods of one subject a week in a class type'),
  ('class.warn_students',       '45', 'Recommended class size: above it only after a confirmation (10–60)'),
  ('class.max_students',        '55', 'Hard cap of studying students in a class (10–60, not below the recommended size)'),
  -- moved from system_settings 24/11/2026 (patch_v0.3_school_settings_attendance.sql): the School Manager edits it
  ('attendance.edit_deadline_time', '23:59', 'Subject teacher can edit attendance until this time on the same day (HH:MM)');
