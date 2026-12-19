# Iteration plan – who builds what

Source: team decisions of 10/10 and 20/10/2026 (Report 2 v1.1, Project Tracking v1.2). Code due at the end of each
iteration. UC details: `docs/use-cases.md`; rules: `docs/business-rules.md`. Do not move work between iterations or
people on your own – ask the team lead (Quoc).

## How to use this file (for the agent)
- When asked "build my It1 work" or "build FE-xx", take the UC list below and build them **in this order**
  (UC order; a UC that depends on another one comes after it, e.g. "view list" before "update").
- Only build UCs of the feature you were asked about. If a UC needs data owned by another FE that is not built yet,
  use seed data or a minimal read-only query and mark it `// ASSUMPTION:`; do not build the other FE.
- One branch per FE: `feature/fe-xx-<short-name>` from `develop`.

## Summary

Code due dates: It1 30/10, It2 13/11, It3 **25/11 10:00** (moved from 27/11 on 24/11/2026 so that the Report 5 test
rounds finish before the reports are due at the end of 26/11 – see "Report 5 test schedule" under Current status).

| Iteration | Dates | Quoc | Anh | Dung | Khanh | Linh |
|---|---|---|---|---|---|---|
| Iteration 1 | 19/10 – 30/10/2026 | FE-01 | FE-02 | FE-03 | FE-04 | FE-13 |
| Iteration 2 | 02/11 – 13/11/2026 | review | FE-08, FE-14 | FE-10 timetable | FE-05, FE-06 | testing, integration |
| Iteration 3 | 16/11 – 25/11/2026 | FE-09, FE-12 | – | FE-10 calendar, FE-07 | – | FE-11 |

FE-10 is split: timetable in It2, class calendar in It3. It2 changed by the lead on 03/11/2026: Anh takes FE-08 School
Feed and FE-14 Parent Management (follows FE-02), Khanh takes FE-05 Group Feed and FE-06 Messaging (follow FE-04
groups; FE-06 moved back from It3). FE-05 and FE-08 are built separately; code they share (posts, comments,
reactions, attachments) is merged into one place after both are on `develop`.

## Current status (read first; update after every merge, schema patch or new decision)
- **Semester comments sent without a separate approval step (19/12/2026, lead decision, on `develop`):** SCR-94
  has no "Đã duyệt" tab and no "Duyệt" / "Lưu và duyệt" buttons; the homeroom teacher ticks drafts (one by one, or
  "Chọn tất cả … nhận xét chưa gửi" for the list on screen) and sends them; the client sends in batches of 60.
  `publishComments` accepts written comments not yet sent (`DRAFT`, and `APPROVED` rows written earlier) that are not
  being generated, and sets `approved_by` / `approved_at` at send time; the history row keeps the real old status. The
  save API still accepts `approve` (not used by the screen). No schema change (`APPROVED` stays in the CHECK).
  business-rules §11, UC-144 (use-cases.md) and SCR-94 (screens.md) reworded. Test UTC037 changed (was "APPROVED +
  DRAFT -> MSG_COMMENT_NOT_APPROVED", now "DRAFT sent directly"): **Report 5.1 row UTC037 of FE-11 must be updated
  (Linh / Khanh)**; R3/R4 text about "approve" for UC-144 / SCR-94 owed by the FE-11 owners. Each student without a
  comment (or whose generation failed) has a "Soạn bằng AI" button (same API with one `enrollmentIds`). The limit of 5
  generations per class × semester per day is removed (server check, rule §11; test UTC023 now "11th generation
  starts", **Report 5.1 rows UTC022 / UTC023 of FE-11 to update**); the 60 subject-comment suggestions per teacher per
  hour (UC-143) stay. Also the left menu groups collapse
  (`AppLayout.jsx`, `styles.css`): all collapsed except the group of the page opened (direct URL, or the landing page
  after sign-in), not remembered across reloads. Checked: ai-comments Vitest 67/67, HTTP save → publish draft → re-send
  refused on the local DB, client build; not yet clicked through in a browser.
- **Live refresh on every screen (17/12/2026, lead, commit `d0de896` on `develop`):** after a successful write
  (POST/PUT/PATCH/DELETE, status < 400) the new middleware `server/src/middlewares/liveChanges.js` (mounted in
  `routes.js`) sends Socket.io `live:changed { topic }` to every signed-in user, topic = first path segment under
  `/api/v1` (`students`, `grades`, `timetable`…); auth, account, notifications, uploads, conversations, posts and
  school posts are skipped (they already have their own events), and so are read-only POSTs (`/preview`, `/check`,
  `/export`…). The tab that made the change is left out (header `X-Socket-Id`, set in `api/client.js` from
  `SocketContext`). The AI comment worker sends `grades` when a job is done. Client: `hooks/useLiveVersion.js`
  (`useLiveVersion(topics, { paused })` returns a counter added to effect deps; `useLiveReload`; topic groups `LIVE.*`),
  wired into about 60 pages; paused while a form has unsaved edits, so nobody's typing is overwritten. No schema, API or
  business-rule change. Checked: 12/12 cases with a test server and 2 sockets, client build, server Vitest; not yet
  clicked through in a browser.
- **Student date of birth at least 15, dates as dd/mm/yyyy (16/12/2026, lead, commit `9a54bd3` on `develop`):**
  a student's DOB must be at least 15 years before today, with no upper age (was 10–30); checked in SQL
  (`CURRENT_DATE - make_interval(years => 15)`) in UC-95 create, account edit, UC-96 import (`checkStudentDobs` in
  `admin/accounts.service.js`) and UC-09; business-rules §4 updated. Every date field in the client now uses the new
  `components/DateInput.jsx` (`DateInput` / `DateTimeInput`): typed and shown as dd/mm/yyyy, picker button, value
  still `YYYY-MM-DD` to the API. Note: 64 of 630 students on the shared DB are under 15 (one born 2030) – data not
  changed; editing such an account now asks for a valid DOB.

- **One sample data set only: seed-full (15/12/2026, lead; branch `chore/seed-full-only` `2cef5bd`, merged into
  `develop` 19/12/2026, merge commit `06c248f`):** the small seed is deleted
  (`database/educonnect_seed_small_v0.3.sql`, `server/scripts/generate-seed-small.js`, `npm run seed:generate:small`, the
  fixtures and the 55432 / `--bare` modes of `dev-local-db.js`, `server/src/testing/localDb.js`). `node
  scripts/dev-local-db.js` (port 55433) always loads the full data and no longer needs the small seed as a first step;
  `--full` is accepted and changes nothing. Accounts such as `lannt`, `baopg`, `huynq` no longer exist anywhere: older
  entries below and older reports that name them are history (old name → real account: testing-guide 11.2). Checked: same
  64 tables and row counts as the former `--full`; 879/879 Vitest pass (run on a copy of the repo in an ASCII path), the 2
  old `node:test` files pass. No schema, API or business-rule change. `sample_auto_schedule.sql`,
  `sample_grade_11_12.sql` and `sample_fe07_activities.sql` (Dung) were written for the small seed and are marked
  OBSOLETE. Owed: Reports 5.2 (15 security cases) and 5.4 still name old accounts. Merge conflict (only
  `dev-local-db.js`): kept the branch's one-mode start (unknown options refused) plus Anh's `DEV_DB_PORT` override from
  develop, so the port is `DEV_DB_PORT` or 55433. After the merge: Vitest 336 pass / 555 skipped without the local DB,
  the 2 old `node:test` files 25/25.

- **Subject comments shown on SCR-47 (19/12/2026, Khanh, `ea52198` + `43bf289` on `feature/fe-05-group-feed`, merged
  into `develop` 19/12/2026, merge commit `059ef23`):**
  a student's results page opened by a teacher of the class or the School Manager now lists the saved subject comments
  (UC-143) of every subject, read only (`GET /grades/students/:studentId/subject-comments`); students and parents are
  refused. SCR-94 has a link “Xem kết quả” to that page. No schema or business-rule change (§11 already lets them
  read); the comments are still not sent to the AI. Still owed: Report 5.1 rows UTC048..UTC054 (sheet `ai-comments`).

- **Production moved to a new domain (15/12/2026, Anh):** frontend `https://educonnectt.io.vn` (Vercel), backend
  `https://api.educonnectt.io.vn` (VPS); the old domain `educonnect.info.vn` is dropped. See DEPLOY.md "Đổi tên miền".
- **Branch `docs/r3-alignment` merged into `develop` (13/12/2026, lead; 2 commits `2d39c54`, `9d4e7c7` of 10/12,
  pushed then but not merged until 13/12; docs + removal of one orphan client file – no server, API or schema change).
  Only conflict: this file (both sides added entries here); the two entries below are the branch's, now marked merged.**
- **UC-125 Look Up Teacher Schedule removed (10/12/2026, lead decision; merged 13/12/2026 with `docs/r3-alignment`,
  commit `9d4e7c7`):** the lookup was taken
  out of the code on 24/11 (PR #18) because it duplicated the weekly schedule on Teacher Detail (UC-16). Docs:
  `docs/use-cases.md` row marked removed (like UC-89), `docs/permissions.md` row dropped, business rules §10 and
  CLAUDE.md updated. Code clean-up: the orphan `client/src/pages/timetable/TeacherScheduleLookup.jsx` (imported
  nowhere, called the removed `getTeacherWeek`) deleted with its `.tsl*` CSS in `timetable.css`; client build OK, JS
  bundle unchanged (the file was never bundled). Still owed: Report 2 / Report 3 (UC-125 in the lists and the School Manager use case diagram).
- **Five more doc rows aligned with the code (10/12/2026, lead, docs only – found while checking Report 3; merged
  13/12/2026 with `docs/r3-alignment`, commit `2d39c54`):** `docs/use-cases.md` UC-35 (only the team leader adds and removes members, since 17/11 – the row
  still said nobody does), UC-78 (class event rules per category approved 30/11, no longer "proposed"), UC-97 (one
  account page per type), UC-99 renamed **Update Account Information** (the Report 3 name), UC-101 + business rules §1
  (locking ONE role of a Teacher + Parent account, merged 29/11 in `aea2ce8`, was missing from the docs). Also permissions + UC-145: teachers of the
  class see sent semester comments on the student's results (`studentComments`). Report 3
  follows the repo numbering UC-141..UC-145 (lead, 10/12). Also business rules §1 / UC-99: since 29/11 only Teacher and Parent combine (School Manager stands alone). The HĐTN-to-homeroom exception of business rules §4
  (Dung, 29/11, merged in PR #32) was approved by the lead on 10/12 and is no longer "proposed".

- **FE-10 timetable grid UI merged into `develop` (11/12/2026, lead, merge commit `6132001`):**
  `fix/fe-10-timetable-grid-ui` (Dung, 2 commits; no conflicts; client only – no server, API, schema or business-rule
  change). `268da12` defect fix: `client/src/api/timetables.js` `savePeriodTimes()` now sends `breaks`, so a changed
  "Nghỉ sau tiết" on the period times screen is saved (before, the preview showed it but the server kept the old
  break; the server already accepted `breaks`; found by R5.2 FE-10 ITC001, IT-D15). `18d003e` UI: thicker grid lines on
  the week timetable, teaching schedule, editors and auto draft grid, thicker frames on the class calendar; auto draft
  grid: full frame on the selected / swap cell, equal cell heights (subject 2 lines, teacher 1 line, tooltip), last
  check result and error list stay dimmed while re-checking (screen-reader "Đang kiểm tra lại…", `aria-busy`), swap hint
  keeps its line, so the grid no longer jumps. Checked before the merge: client `npm run build` passes on the branch;
  not clicked through in a browser.
- **Dung's Vitest tests and pinned-lesson fix merged into `develop` (11/12/2026, lead, merge commit `99df253`):**
  `test/vitest-dungtd` (Dung, 3 commits; no conflicts; no schema, API or business-rule change).
  - `57305ab` defect fix in `timetable.auto.solver.js`: the every-500-iterations retry of unplaced lessons
    (`tryPlace` / `repair`, which try every cell) now skips pinned lessons, so a Chào cờ / Sinh hoạt lớp lesson that
    cannot take its fixed cell stays unplaced as `FIXED_SLOT` instead of being moved to another cell (found by R5.1
    UTC006). Consistent with the construction step, the swap search and `repair`, which never move a pinned lesson.
  - `d0fde9f`: Dung's 3 old `node:test` files moved to Vitest with the same cases (`calendar.slots` 20,
    `timetable.auto.solver` 7, `timetable.quota` 11) and the old files deleted – Dung's part of testing-guide
    section 10 is done (guide's list updated 11/12; 27 old files left in `src/`).
  - `16b509b`: 107 R5.1 Vitest cases on seed-full – teacher UTC001-020, extracurricular UTC001-025, timetable
    UTC001-044, calendar UTC001-018. Database suites only through `tests/helpers/localDb.js` (127.0.0.1:55433,
    rolled back, skipped without the full local DB); the reminder test empties the 10A1 emails in its transaction so
    UC-142 sends nothing.
  - Checked by the lead before the merge (temporary worktree, no local DB): Vitest 149 pass, 120 skipped (DB suites),
    0 fail (269 = 124 + 38 moved + 107 new); `node --test` 116 pass, 4 fail only because the worktree had no
    `server/.env` (`Missing environment variable DB_HOST`, other members' old files). The 120 DB cases not run by the
    lead (dev-local-db needs an ASCII path).
- **Linh's Vitest move and R5.1 grade tests merged into `develop` (11/12/2026, lead, merge commit `be5228d`):**
  `test/vitest-linhnm` (Linh, 3 commits `e93cd7d`, `6a143c9`, `3d72db2`; no conflicts; test files only – nothing in
  `src/` outside the deleted tests, no schema, API, docs or business-rule change).
  - Her 9 old `node:test` files moved to `tests/unit/` on seed-full accounts (`sa.huynq`, `sm.binhnv`,
    `tientdhs000421`, 10A1 of 2026-2027…) with the same number of cases – accountImport 18, accounts.input 10, addRole
    19, roleLock 9, gradeImport 2, gradebook 37, grades.calc 32, structure 5, username 12 – and the old files deleted:
    Linh's part of testing-guide section 10 is done (18 old files left in `src/`: Quoc 2, Anh 14, Khanh 2).
  - New `grades.calc.unit.spec.js`: 42 pure R5.1 grade cases (UTC001-032, UTC071-080); `planUsernames` renumbered
    UTC033-044.
  - Database suites import `tests/helpers/localDb.js` before `config/db.js` (127.0.0.1:55433 only, rolled back,
    skipped without the full local DB); `accounts.input.spec.js` is pure and imports the helper only for the
    environment.
  - Checked by the lead before the merge (temporary worktree, no local DB): the branch alone 149 pass, 179 skipped,
    0 fail; merged with `develop` (not committed) 250 pass, 223 skipped, 0 fail (473 tests). The DB cases not run by
    the lead (dev-local-db needs an ASCII path).
- **Anh's Vitest move merged into `develop` (12/12/2026, Anh, PR #43 `4acab3c` from `test/vitest-anhnt`; merged on
  GitHub, not reviewed by the lead before the merge; tests and docs only – no code in `src/` outside the deleted tests,
  no schema, API or business-rule change):**
  - Her 14 old `node:test` files moved to `tests/unit/` on seed-full accounts, same cases, old files deleted (one
    commit per file group, each with its account mapping and the fixtures built inside the test transaction):
    `moderation.service` 18, `rules.service` 11, `violations.service` 5, `schoolposts` 16, `uploads` 14, `linkParent`
    9, `promoteStudents` 11, `transferStudent` 13, `enrollmentDrop` 29, `moderationViolations` 6, and the pure utils
    `moderation` 27, `moderationCache` 7, `nameSort` 9, `occupation` 5. Anh's run (11/12, both local DBs):
    `npm test` 249 `node:test` + 304 Vitest, 0 failed.
  - Docs: `docs/PROMPTS-test-5.1.md` rewritten for Vitest and seed-full (testing-guide section 10 step 5 done; its
    count "16 files left" predates the Dung / Linh merges), `docs/testcases-5.1-phan-cua-Anh.md` aligned with the
    seed-full data (135 rows of AnhNT, Round 3 = Passed 11/12/2026), `DEPLOY.md` sections 3.1, 3.3, 4 rewritten as
    done (remaining items are VPS / Vercel settings only).
  - Testing-guide section 10: Anh's part done; **4 old files left in `src/`**: Quoc `attendanceEmails`,
    `notificationEmails`; Khanh `aiComments`, `classSize`. When they move, `test:legacy` goes and `npm test` becomes
    Vitest only.
  - **Lead to decide:** `moderation.spec.js`, `moderationCache.spec.js` and `occupation.spec.js` (FE-08 / FE-14) have
    no row in Report 5.1; adding rows changes its Number of TCs.
- **Khanh's Vitest move and R5.1 tests merged into `develop` (13/12/2026, lead, merge commit `8c438d9`):** commit
  `f4eb60a` on `feature/fe-05-group-feed` (Khanh; no conflicts; test files only – nothing in `src/` outside the deleted
  tests, no schema, API or business-rule change).
  - His 2 old `node:test` files moved to `tests/unit/` with the same number of cases (`aiComments` 13, `classSize` 11)
    and the old files deleted: Khanh's part of testing-guide section 10 is done.
  - New R5.1 specs on seed-full (FE-04/05/06, AI comments), one test per UTC ID: `comments` 40, `createClass` 24,
    `saveTrackSubjects` 19, `conversations` 35, `teams` 31, `posts` 39, `closeSemester` 7.
  - Checked by the lead before the merge (temporary worktree = `develop` + the commit, full local DB on 55433 running):
    Vitest 877 pass, 2 fail (879). The 2 failures are Quoc's, not Khanh's, and fail the same way on `develop` alone:
    `auth.unit.spec.js` UTC014 and `changePassword.spec.js` UTC009, both on the temporary-password account
    `ducnkhs000426` ("Incorrect sign-in name or password"). Probably the local 55433 data changed by an earlier run
    (not checked yet): **owed (Quoc)** – recreate it with `node scripts/dev-local-db.js --full` and run them again.
  - **2 old files left in `src/`**, both Quoc's: `attendanceEmails`, `notificationEmails`. When they move,
    `test:legacy` goes, `npm test` becomes Vitest only and `src/testing/localDb.js` is deleted.

- **Main workflows for the presentation (11/12/2026, lead; docs only, not committed yet):** four swimlane activity
  diagrams drawn in draw.io, vertical lanes, flow top to bottom, decisions taken from the business rules (not error
  paths), one English copy for the slides and one Vietnamese copy, each `.drawio` + `.png` in `docs/`:
  **W1 Start the school year** (`W1 Start the school year EN` / `W1 Khoi tao nam hoc v2 VI`; **redrawn 14/12/2026 after
  the review `docs/Nhận xét luồng chính.txt`**, waiting for the lead's OK: fork at the start: school year → class types
  with subjects and periods → classes ‖ new users? → accounts, link / unlink parents?; join → homeroom teachers; fork:
  place students, looped (promote a class or keep back / add one or many / move one to another class) ‖ auto-schedule? → settings → system draft →
  review → edit by hand or run again → apply, else assign teachers → enter the weekly timetable → limits and clash
  check → save ‖ grade structure; sign-in starts as soon as the accounts exist, only "see class / timetable" waits for
  the join),
  **W2 Moderate community content** (`W2 Moderate community content EN` / `W2 Kiem duyet noi dung v2 VI`; **redrawn 14/12/2026 after the same review**,
  waiting for the lead's OK: rules → what to send? → three paths; post: breaks a rule? → the author edits or deletes (a held post never
  goes to the teacher), approval on? → homeroom approves or rejects → edit or delete, shown on the feed; comment and message share
  the check: auto-hide → School Manager unhides a wrong hit; else reported by another member? → message: School Manager
  hide / keep, comment: homeroom teacher delete / keep; Student and Parent share one lane), **W3 One semester** (`W3 One semester EN` / `W3 Vong doi mot hoc ky v2 VI`; **redrawn 14/12/2026 after the same review**, waiting for the
  lead's OK: fork into grades (enter → every score entered? → finalize → correction? → School Manager unlocks → enter
  again; asking for the unlock is outside the system, so not drawn) and attendance, looped over every period of the
  semester (filled from an earlier period? → check / take → save, the system fills the later periods of the same session
  → email the family? → student and parents → absent or late? → notice → family gave a reason? → homeroom marks
  excused); join → automatic draft comments → draft OK? → approve and send → family reads), **W4 Life in the class
  groups** (`W4 Life in the class groups EN` / `W4 Hoat dong trong nhom lop VI`, **redrawn 14/12/2026 after the same
  review**, waiting for the lead's OK; 4 lanes School Manager | Teacher | Student / Parent | Homeroom Teacher (lane
  "Subject Teacher" renamed "Teacher" and given its own start + "join the class groups" into the same fork – lead,
  17/12/2026, files `…_17-12.drawio/.png` in `docs/final/`, posting stays in the Student / Parent lane), one fork after
  "join the class groups": chat: group or team / one person → share a class?; post: approval on? →
  homeroom reviews → approve? → members notified, comment; extracurricular: homeroom posts an activity → notice →
  student or parent? → student views it / parent: deadline reminder if not registered → register (the
  "register the child?" and "still open?" decisions dropped – lead, 17/12/2026) → cancel the registration? (before
  the deadline) → homeroom cancels the activity → registered parents get a cancel notice, or exports the sign-up list; class event: teacher creates → notice + reminder a
  day before → everyone read? → see who has not read (UC-68, no reminder button); end: School Manager promotes at year
  end → year over, the old class groups turn read only (students and parents stay in them and can still read; code kept,
  `business-rules.md` §4 split into transfer = leaves / promotion = stays – lead, 14/12/2026). No transfer in W4 (lead, 14/12/2026; it is in W1).
  R5.3 follows these diagrams since v2.2 (below). Generators of W1–W4
  and the old versions are local only, in `docs/final/drafts/`). Earlier drafts (Claude
  Desktop handoff `docs/EduConnect workflow handoff.md`, `wf.py`, the old `W1/W2/W3 … VI.png`) are superseded.
- **R5.3 System Test v2.2 (15/12/2026, lead with Claude):** rewritten after the final W1–W4 diagrams: 28 scenarios, 85
  cases (W1 29, W2 20, W3 20, W4 16). Added W1-026..029, W2-018..021, W3-018..020, W4-016..018; removed W2-012; W4-014/015
  (transfer) are now W1-027/028; IDs are never reused. The 30 new / changed cases run through the API on a throw-away full-data
  DB on 15/12: all passed, no product defect; the other 55 keep their 13/12 results. Local files (not in git):
  `docs/final/drafts/Report 5.3_System Test_FRs_15-12.xlsx`, notes `R5.3_run_15-12.md`. Owed: the lead uploads it over the
  Drive copy (v2.0); Rounds 2 and 3 on the screens (W1 Khanh, W2 Dung, W3 Anh, W4 Linh); Report 5.0 still says 19 scenarios /
  74 cases.
- **R5.3 System Test v2.0 run through the API (13/12/2026, lead with Claude):** the 74 workflow cases (W1 25, W2 17,
  W3 17, W4 15) run on `develop` 7501f92 against a throw-away full-data DB, checked on the API answers and the
  database: 74/74 passed, no product defect. Results and notes (local, not in git): `docs/final/drafts/R5.3_run_13-12.md`
  / `.csv`; the Drive sheet is still Pending (read only for the connector) – copy them over. Case text findings corrected in v2.2.
  Screen texts and layout still to be looked at on the screens.

- **Vitest data = shared DB data (11/12/2026, lead; merged into `develop` 11/12/2026: branch `chore/vitest-full-data` (`9c9df9b`, `98939b9`), merge commit `8c524df`, pushed; on `develop` `npm test` 429/429 old + 124/124 Vitest pass with both local DBs running):** `node scripts/dev-local-db.js --full` starts a second throw-away local PostgreSQL on **port 55433** with the full sample data: schema v0.3 + small seed, then the tables seed-full keeps are set from `server/scripts/seed-full/kept-shared.json` (roles, grade levels, event categories, period times, system/school settings, 97 moderation rules, 63 school events, 4 school years – a READ-ONLY export of the shared DB by the new `scripts/seed-full/export-kept.js`), then `seed-full/backup.js` + `run.js --confirm` run in child processes whose DB_* point at 127.0.0.1:55433 (hard guard; uploads go to a temp folder). Default mode (55432, small seed) unchanged for the old `node:test` files. `tests/helpers/localDb.js` now uses 55433 and skips unless `sa.huynq` exists. Compared with the shared DB (read only, 11/12): the 1444 seed-full users, teachers, parents, semesters, 10A1 teaching assignments and system settings are identical; the shared DB also holds team test data added after the 30/11 seed (63 imported students, school year 2028-2029, class 10D2 deleted, subject CDTOAN, a few transfers/drops, 10A1 students already enrolled in 11A1 of 2027-2028), which the tests do not rely on. Quoc's 124 R5.1 specs rewritten on seed-full accounts (sa.huynq, sm.binhnv, tientdhs000421, lydths000430, ducnkhs000426, vuhtgv000015, vutngv000006, ph.minhnq, ph.trungtk1, ph.nampd, 10A1 teachers tudkgv000010 / dungpngv000005); signIn UTC008/009 follow the shared lock settings (3 attempts, 4 minutes). 124/124 pass on 11/12; the Excel draft's Pre-conditions / Input / Expected and Round 1 (11/12/2026) updated. Guide section 3 and 7 (data rule), new section 11 (step-by-step conversion of an old small-seed test: mapping table small seed → seed-full, SQL, AI-agent prompt) and CLAUDE.md updated: members switch to seed-full accounts when they move their old tests. New read-only `scripts/seed-full/check-accounts.js <usernames>` compares accounts on the shared DB with the local full data. The small seed stays until every old `node:test` file is moved (18 old files still use it via `src/testing/localDb.js`).
- **Unit tests move to Vitest (10/12/2026, lead; step 1 merged into `develop` 10/12/2026 by the lead: branch `chore/vitest-setup` (`096c5b4`, `e279c14`), merge commit `2c5622f`, pushed; on `develop` `npm test` 429/429 old + 124/124 Vitest pass):** rules and plan in `docs/testing-guide.md`. Tool: Vitest 4.1.12 + `@vitest/ui` + `@vitest/coverage-v8` 4.1.12 + `vite` 7.3.8 (exact versions, devDependencies, MIT; Node >= 20.19 in `engines`). `server/.npmrc` sets `legacy-peer-deps=true` (without it npm 10.9 crashes with "reading 'edgesOut'" on the optional peers of Vite). New tests live in `server/tests/unit/<same path as src>/*.spec.js`, helper `server/tests/helpers/localDb.js`, alias `@src`, files run one after the other (one local DB). `npm test` = `node --test` (the 30 old files in `src/`, 429 tests) then `vitest run`; also `test:unit`, `test:legacy`, `test:watch`, `test:ui`, `test:coverage`, `test:report` (junit.xml). Quoc's 7 R5.1 files (124 cases) are the reference specs. Checked 10/12 on the local DB: 429/429 + 124/124 pass; with the DB stopped 48 pass and 76 skip; junit and coverage reports written (`server/coverage/`, `server/test-results/` git-ignored). README and CLAUDE.md point to the guide. **Owed after the merge:** each owner moves their own old `node:test` files to `tests/unit/` (same name, `.spec.js`, same cases) and deletes the old ones (list per owner in guide section 10); then `npm test` becomes Vitest only. Note: `npm install` removes the `--no-save` `embedded-postgres`; run `npm install --no-save embedded-postgres@17.2.0-beta.15` again.
- **Repo docs aligned with the running code (10/12/2026, lead, docs, schema file and code comments only – no logic,
  API or shared DB change; branch `docs/align-docs-with-code`, commit `c0c9721`, merged into `develop` 10/12/2026 by
  the lead, merge commit `c688ab3`, pushed):** after a check of `develop` `dfef637` against the docs, so that the
  repo docs can be the reference for the R1–R7 fixes.
  - **New numbers (lead):** UC-140 Record / Undo Student Leaving (FE-02, code since 30/11) now has its row;
    AI-assisted comments (FE-11, merged 08/12) = **UC-143** Write Subject Comments, **UC-144** Prepare and Send
    Semester Comments, **UC-145** View Semester Comments, sub-feature "AI-assisted Comments"; **SCR-94** Semester
    Comments (/grades/semester-comments), **SCR-95** Sent Notifications (/notifications/sent, UC-68, running since
    18/11 without a number). SCR-44 / SCR-47 descriptions mention the comments.
  - `docs/business-rules.md`: §11 new bullet "AI-assisted comments" (who, limits 500 / 400 characters, 60 suggestions
    an hour, 5 generations a day per class × semester, every book finalized first, DRAFT → APPROVED → PUBLISHED,
    pseudonymized payload, output checks, template fallback, `comment_histories`); §4 "Leaving the school" now
    describes UC-140 (was "no separate use case"); §12 UC-141 status (client merged, patch run); §13 log actions
    `ENROLLMENT_DROP`, `ENROLLMENT_DROP_UNDO`, `SEMESTER_COMMENTS_PUBLISH`; §14 hard delete of
    `school_post_grade_targets` / `school_post_class_targets` (code since 07/11); §15 storage question marked settled.
  - `docs/permissions.md`: rows for UC-143 / UC-144 / UC-145 (+ notes 34, 35); "Attendance statistics" split into
    school-wide (UC-94, School Manager only, as `/attendances/stats`) and the class report (UC-93, teachers).
  - `docs/screens.md`: "(planned)" removed from SCR-4 and SCR-51..56 (merged 18/11). `docs/use-cases.md`: UC-28 class
    size follows §4 (recommended 45 / hard cap 55, settings) instead of "max 45".
  - `database/educonnect_schema_v0.3.sql`: the 4 AI tables folded in (copied from `patch_v0.3_ai_comments.sql`) →
    **64 tables**; the `school_settings` seed now holds the keys the code reads (`teaching.teacher_max_week` 25,
    `class_max_day` 7, `class_max_week` 38, `subject_max_week` 10, `class.warn_students` 45, `class.max_students` 55)
    instead of the unused `teaching.norm` / `homeroom_norm` / `max_over` / `max_periods_per_day` (the shared DB keeps
    its old rows, unused; nothing run there); header statuses of the attendance-deadline, moderation and
    attendance-email patches corrected to "run"; hard-delete list completed. **Checked:** the schema file + small seed
    load on an empty PostgreSQL 17 (embedded-postgres started from an ASCII temp folder): 64 tables, RLS on every one,
    the 7 `school_settings` keys.
  - Patch headers: `patch_v0.3_attendance_emails.sql` and `patch_v0.3_ai_comments.sql` say "run on the shared DB"
    (the AI one no longer says "NOT approved"; it notes `AI_semester_comment_plan.md` is not in the repo).
  - Counts: CLAUDE.md (UC-01..UC-145, SCR-1..SCR-95, 64 tables, hard-delete list), README (64 tables),
    `server/scripts/check-db.js` (expected 64). Code comments only: "proposal" → UC / SCR numbers in
    `routes.js`, `App.jsx`, `navigation.js`, `.env.example`, `ai-comments/aiComments.routes.js`,
    `subjectComments.service.js`, `semesterComments.service.js`, and the grades pages `SemesterCommentsPage.jsx`,
    `SubjectCommentsDialog.jsx`, `SemesterCommentCard.jsx`, `GradeResultsPage.jsx`, `GradeEntryPage.jsx`
    (**Khanh / Linh:** comment lines only). Server `npm test` and client `npm run build` pass after the change.
  - Owed by the owners in R3 / R4: UC-140 (Anh), UC-143..UC-145 + SCR-94 + 4 tables (Khanh / Linh, FE-11), SCR-95
    (Quoc), the `school_settings` keys in R4 (Dung).

- **FE-09 UC-142 merged into `develop` (10/12/2026, lead, merge commit `7caba28`):** `feature/fe-09-notifications`
  (Quoc, 1 commit `1cf8035`; no conflicts with `develop` after PR #40). On `7caba28`: server `npm test` 203/203 pass
  without the local DB (the DB suites skip); the server routes and both reminder jobs load. Not started against the
  shared DB on purpose: the hourly reminder job now sends real emails to the students and parents there. No client
  change, no schema change. Details below.
- **UC-142 important notifications by email (10/12/2026, lead decision, Quoc, branch `feature/fe-09-notifications`,
  merged `7caba28`):** the
  class event reminder and the four extracurricular notifications (new, deadline close, changed, cancelled) are also
  emailed, automatically, to their STUDENT / PARENT recipients with an email (one per person per notification). Not
  emailed: attendance (UC-141), the semester comment, everything else. Deliberately minimal (close to the defence): no
  opt-out, no per-email record, no screen, no retry, no daily-limit handling; failures only in the server log; **no
  schema change**. Docs: business-rules §9 (last bullet), use-cases UC-142 (FE-09), permissions row + note 33.
  - Code: new `modules/notifications/notificationEmails.js` – `emailNotifications(ids)` after the commit, in-process
    queue, one email per STUDENT / PARENT recipient (active, with email), only personal `CLASS_EVENT` /
    `EXTRACURRICULAR` notifications (any other id sends nothing), failure = one log line `[notification-email] …`
    with the error kind of UC-141's `classifyMailError`. In Dung's modules only: `notify()` (FE-07) and
    `notifyAudience()` (FE-10) take an optional `emails` array and push the new notification id; the five callers
    (`createActivity`, `updateActivity`, `cancelActivity`, `sendActivityDeadlineReminders`, `sendClassEventReminders`)
    pass it and call `emailNotifications` after their transaction. Return values unchanged.
  - Checked on a throw-away local DB (SMTP off → printed mails, `CLIENT_ORIGIN` link): new activity → the parents and
    a student with an email, not the homeroom teacher, not people without email; changed / cancelled → the registered
    parent only; deadline reminder → the unregistered parent only; class event reminder → students and parents, not
    the teachers among its 6 recipients; job run again → nothing; a general notification id → nothing; unreachable
    SMTP → one `SERVER_UNAVAILABLE ESOCKET` log line per recipient. Unit tests `notificationEmails.test.js` (4) + the
    UC-141 ones: 25/25. Full `npm test` not run (no test imports the changed modules). Note: importing
    `notifications.jobs.js` alone hits the old FEED_COLUMNS import cycle (same on the committed code); the server
    start order is fine.
  - Owed: R3/R4 rows (UC-142).
  - Note: the class event reminder is sent once per event (`reminded_at`), within 24 h before it starts; "Hôm nay" /
    "Ngày mai" is only its label, so one email per event.

- **FE-02 / FE-08 Report 5.1 unit tests merged into `develop` (10/12/2026, PR #40 `1da7645`, Anh, branch
  `feature/fe-02-enrollment-drop`, 2 commits `273efc0`, `af6364e`; tests and docs only – nothing in `src/` or
  `scripts/` changed, no DB change):** ten new test files for the 112 test cases of Report 5.1, each `it()` named with
  its UTC id – students `transferStudent` (UTC001-013), `promoteStudents` (UTC014-024), `linkParent` (UTC025-033);
  schoolposts `createSchoolPost` / `resolveAudience` (UTC001-016); uploads `confirmUpload` (UTC001-014); moderation
  report / rule / violation functions (UTC001-040); utils `vietnameseNameOrder` (UTC024-032). They use
  `src/testing/localDb.js` (one rolled-back transaction per test on the dev-local-db database), so without the local DB
  they skip. Anh's run: 393/393 with `node --test --test-concurrency=1`. New docs: `docs/testcases-5.1-phan-cua-Anh.md`
  (the 170 rows of the five sheets, exported from Report 5.1) and `docs/PROMPTS-test-5.1.md` (prompt playbook).

- **FE-12 attendance email merged into `develop` (10/12/2026, lead, merge commit `6581ee9`):**
  `feature/fe-12-attendance` (Quoc, 2 commits `8900c4c` server + schema patch + docs, `2eb2aa5` client; no
  conflicts). New UC-141 "Email Attendance to Family" –
  a "Gửi email" checkbox per student on the attendance sheets (SCR-52 / SCR-56 / SCR-57); on saving, the student and
  linked parents with an email get the period's status, the teacher's note and the semester figures; per-address
  results with the error kind on the sheet. Rules in business-rules §12 (last bullet), permissions note 32, activity
  log `ATTENDANCE_EMAIL_SEND`. Schema patch written 10/12/2026:
  `database/patch_v0.3_attendance_emails.sql` (new table `attendance_emails`, one row per recipient per send; folded
  into `educonnect_schema_v0.3.sql`, 60 tables there). Checked on a throw-away local PostgreSQL 17: runs twice
  without error, RLS on, 13 CHECK cases as expected; the full schema file + small seed load on an empty DB.
  **On the shared DB:** the first run (10/12/2026) did not take effect – after the merge the server logged
  `[attendance-email] start-up cleanup failed: 42P01` and `attendance_emails` did not exist; the agent ran the patch
  again at the lead's request (10/12/2026, after the merge `6581ee9`): table there, RLS on, 3 indexes (with the PK),
  5 CHECKs.
  - Server (10/12/2026): new `attendance.emails.js` (queue rows in the save transaction, in-process sender after
    COMMIT, error kinds, start-up cleanup → `INTERRUPTED`, socket `attendance:email` { lessonId } to the sender);
    `PUT /attendances/lessons/:lessonId` takes `emailEnrollmentIds` and answers `saved.emails` { students, recipients,
    queued, noEmail }; the sheet gives each student `email` { available, last }; new `GET
    /attendances/lessons/:lessonId/emails?enrollmentId=` (sends with each recipient's result, no technical message).
    `utils/mailer.js` now returns nodemailer's info (callers unchanged). New error codes for `client/src/messages.js`:
    `MSG_ATTENDANCE_EMAIL_LIST`, `MSG_ATTENDANCE_EMAIL_NOT_RECORDED`; email error kinds `INVALID_ADDRESS`,
    `DAILY_LIMIT`, `SERVER_UNAVAILABLE`, `MAIL_NOT_CONFIGURED`, `INTERRUPTED`, `OTHER`.
  - Checked on a throw-away local DB: unit tests `attendanceEmails.test.js` (21); `npm test` 313/313 with the
    dev-local-db fixtures; e2e as School Manager – first take + 2 ticks (2 SENT, 2 NO_EMAIL, locked parent left out,
    activity log row), email-only save without reason, change without reason still refused, unreachable SMTP →
    `SERVER_UNAVAILABLE` with the save kept, a PENDING row at start → `INTERRUPTED`.
  - Note: `scripts/dev-local-db.js` cannot start on a path with Vietnamese letters (PostgreSQL's initdb on Windows,
    e.g. "Đồ án"); clone the repo into an ASCII path to use it.
  - UC number: UC-140 is FE-02's Record / Undo Student Leaving (code since 30/11), so the email is **UC-141**.
  - Client (10/12/2026): `AttendanceSheet.jsx` (used by SCR-56 and SCR-52; SCR-57's "Điểm danh" opens it) – a
    "Gửi email" tick under each student's name (disabled "Chưa có email" when nobody of the family has one), the
    latest send as a line that opens the results, "Email đã gửi" in the footer for the whole period, saving with only
    ticks (no reason; the reason field says when it is needed), toast with the number of people emailed / without
    email; the line updates on the socket event, or every 5 s while emails are waiting. New
    `AttendanceEmailDialog.jsx` (reuses FE-13's `Dialog`): each send, each recipient with "Đã gửi" / "Gửi lỗi" + the
    Vietnamese reason / "Chưa có email". `messages.js`: the two new codes and `ATTENDANCE_EMAIL_ERRORS`.
    Checked: `npm run build`; headless Chrome against a throw-away local DB as School Manager (desktop 1400 px and
    phone 390 px): tick, save, email-only save, dialog, unreachable SMTP shown as "Gửi lỗi – Không kết nối được máy chủ
    email". Not checked in the browser as a teacher / homeroom teacher (same component, modes from the server).
  - Owed: the R3/R4 report rows (UC-141); a browser check as a teacher / homeroom teacher on `develop`.

- **FE-05 merged into `develop` (08/12/2026, lead, merge commit `7bf738b`):** `feature/fe-05-group-feed` (Khanh,
  3 commits `474f4e3`, `fc2d38a`, `6bae1c9`; no conflicts). **The lead approved every decision of Khanh in these
  commits** (business-rules §5 change and the AI comments proposal). No `npm test`, client build or browser check
  recorded after the merge yet.
  - **Subject teachers post without approval (FE-05, `474f4e3`):** in a class feed (GENERAL group) a member with active
    role TEACHER posts and edits at once, as with approval off (`posts.service.js` `postsWithoutApproval`, used by
    `createPost` / `updatePost`; list returns `group.approvalExempt`); only students' and parents' posts wait for the
    homeroom teacher. Editing a hidden post still sends it to `PENDING`. Teacher group unchanged. business-rules §5
    updated; SCR-36 / SCR-38 hint and button follow the rule.
  - **AI-assisted teacher comments (new module `server/src/modules/ai-comments/`, `fc2d38a` + `6bae1c9`):** level 1 –
    "Nhận xét môn học" dialog on SCR-44 (`SubjectCommentsDialog.jsx`), one comment per student × subject × semester,
    "Gợi ý" asks Gemini (or the built-in template when no key) and the teacher edits and saves; level 2 – "Nhận xét học
    kỳ" (`/grades/semester-comments`, SCR-47, menu for TEACHER and SCHOOL_MANAGER): the homeroom teacher generates
    drafts for the whole class (PostgreSQL queue with `SKIP LOCKED`, in-process worker, progress over Socket.io), edits,
    approves and publishes; students / parents get a GRADE notification and a card on their report card
    (`SemesterCommentCard.jsx`). Only once every grade book of the semester is finalized; a "stale" flag when data
    change later. Facts are computed in code; the payload sent to the AI is pseudonymized (no name, code or class) and
    the output is checked (banned labels, comparisons, exclamation marks, invented numbers; one rewrite, then the
    template). Endpoints under `/api/v1/grades`: `books/:classId/:subjectId/comments` (GET, PUT, POST `.../suggest`),
    `semester-comments/classes`, `classes/:classId/semester-comments` (GET, POST `generate` / `publish`, PUT
    `:enrollmentId`), `ai-comment-jobs/:jobId`, `students/:studentId/semester-comments`. Unit tests:
    `aiComments.test.js`.
  - **Schema patch run on the shared DB (Khanh, 08/12/2026):** `database/patch_v0.3_ai_comments.sql` adds 4 tables
    (`subject_comments`, `ai_comment_jobs`, `student_semester_comments`, `comment_histories`, RLS on); first tested by
    Khanh on the throw-away local DB, then run on Supabase. Checked by the lead the same day (read only): the 4 tables
    exist on the shared DB. `database/educonnect_schema_v0.3.sql` (53 tables) does not contain these tables yet.
  - **Gemini call checked (lead, 08/12/2026):** one call of `llm.js writeJson` with fake data (no student data) on the
    free tier, model `gemini-3.5-flash-lite`, answered valid JSON in about 12 s. The full UI flow (subject comment
    suggestion, class semester comments) not yet clicked through.
  - **Setup for every developer:** `npm install` in `server/` (new dependency `@google/genai`); new `.env` variables in
    `server/.env.example`: `GEMINI_API_KEY` (empty = templates only, nothing sent to Google), `GEMINI_TIER=free`
    (Google may use what is sent – seed / fake data only), `GEMINI_MODEL`, `AI_CONCURRENCY`, `AI_MIN_INTERVAL_MS`,
    `AI_WORKER`.
  - **Follow-ups owed:** add the 4 tables to the schema file; Khanh to update the patch
    header and the commit wording that still say "proposal, NOT approved by the team lead"; the patch and
    `.env.example` point to `AI_semester_comment_plan.md`, which is not in the repository; no UC / SCR rows yet in
    `docs/use-cases.md` / `docs/screens.md` for the subject and semester comments (lead to number them).

- **Graduated students (FE-02 / FE-14, Anh, 07/12/2026, decided by Anh, branch `feature/fe-02-enrollment-drop`,
  merged into `develop` 07/12/2026 by PR #39 `dd0a66a`, no DB change, no new endpoint):** a student whose latest enrollment is `STUDYING` in grade 12 of an ended year
  with nothing after it has **graduated** (derived, business-rules §4; one SQL fragment `graduationOf` in
  `students.service.js`). UC-11 from a grade-12 class: nobody chosen beforehand, only "Ở lại lớp 12" / "Không lên lớp",
  the rest graduate (`summary.graduating`), nothing chosen → `MSG_PROMOTE_NOTHING`; grades 10 / 11 unchanged
  (`MSG_PROMOTE_INCOMPLETE`; an empty request still `MSG_INVALID_PARAM`, now answered by the service). UC-07
  `placement=GRADUATED`, `UNASSIGNED` leaves graduates out, the default list shows them after the students with a class
  (`graduated`, `className`, `schoolYearName`). UC-08 history / UC-105 children / `findCurrentEnrollments` return
  `graduated`; UC-140 `dropStudent` refuses a graduate's row (`MSG_STUDENT_GRADUATED`). Client: SCR-07, SCR-08, SCR-10,
  SCR-11, link-child dialog. Docs: business-rules §4, UC-07 / UC-11, SCR-7 / 8 / 11. On the local test DB: server
  `npm test` 268/269 – the 1 failure is `classes/classSize.test.js` (FE-04), which loads `config/env.js` without the
  local DB helper and stops at "Missing environment variable DB_HOST" when no `.env` is read; with the local DB
  variables it passes 11/11. Client build passes. **Khanh (FE-04, not changed):** creating / importing a class with a
  graduated student still says "use promotion" (`ROW_STUDENT_PREVIOUS_YEAR` treats every STUDYING student of the
  previous year alike); a graduate coming back would need that rule to use `graduationOf`. `docs/use-cases.md` has no
  UC-140 row yet (the code uses UC-140 since 30/11/2026) – the lead to add it.
- **"Nghỉ học" on the promotion screen (FE-02, Anh, 07/12/2026, decided by Anh, same branch, merged by PR #39; client, docs
  only – no server, API or DB change):** on SCR-11 the UC-140 choice "Không lên lớp" is now "Nghỉ học" in every grade
  (row choice, count line, confirmation, result, rules box; internal values `LEAVE` / `notPromoted` / `DROPPED`
  unchanged). A "Nghỉ học" row shows under its reason field that it takes effect as soon as it is confirmed (groups
  left, off the attendance list from today – left out when the source year has ended, `yearState`; account not
  locked); the SCR-08 "Ghi nhận nghỉ học" dialog uses the same sentence (`leavingNotice` in `enrollmentView.js`).
  Grade 12: a fixed hint "trượt tốt nghiệp → Ở lại lớp 12". The confirmation lists the students leaving today (up to
  10 names) in a paragraph of its own. Also fixed: the "already in the destination year" hint of SCR-11 counted a
  graduated student's old grade-12 class (the UC-07 list returns it since the change above), so graduates could not be
  chosen. Docs: business-rules §4, UC-11, SCR-8 / SCR-11 (no UC-140 row to change, see above). Local DB: server
  `npm test` 279/279, client build passes, SCR-11 checked in a browser for 11D1 (2026-2027) and 12X1 (2025-2026).

- **FE-11 and FE-10 merged into `develop` (30/11/2026, lead):** `feature/fe-11-grade-management` (Linh, 2 commits:
  delete a grade structure that has no grades – `DELETE /grades/structures/:semesterId/:gradeLevelId/:subjectId`, hard
  delete of `grade_components` under the save lock, `MSG_STRUCTURE_LOCKED` / `MSG_STRUCTURE_EMPTY`; a saved structure
  opens read only, "edit" on request – UC-81) fast-forwarded to `678225e`; then `feature/fe-10-event-rules` (Dung,
  3 commits: class event time rules per category, required audience, no duplicate tests / meetings, school calendar
  reminder, `GET /class-events/classes/:classId/day` – UC-78, UC-79, SCR-40, SCR-42; business rules §10) merged as
  `de10b53`. **The §10 rules were approved by the lead as written** (incl. ASSUMPTIONs 07:00–21:00, free windows of
  at least 30 minutes, meetings of at least 15 minutes). On `de10b53`: server `npm test` 147/147, client build passes;
  not clicked through in a browser. No schema change. Demo note: a "Kiểm tra" event must now sit on lessons of its
  subject in the class timetable.
- **Shared DB: every bell notification deleted (30/11/2026, lead's request, data only, no schema change):** hard
  `DELETE` of all rows of `notification_recipients` (29,080) and `notifications` (1,871: ATTENDANCE 1519, GROUP_POST
  227, CLASS_EVENT 96, SYSTEM 11, SCHOOL_POST 9, EXTRACURRICULAR 6, CHAT 2, MAINTENANCE 1) in one transaction, no
  backup; both tables counted 0 afterwards. `class_events.reminded_at` kept (24 events still marked reminded). Side
  effect: the extracurricular deadline reminder (JOB-02) finds earlier reminders in `notifications`, so an activity
  whose deadline is within 24 hours gets its reminder once more.

- **Team chat: current school year only (FE-04 UC-35, work done by Anh 29/11/2026, branch
  `fix/fe-08-report-attachments`, merged into `develop` 29/11/2026 by PR #33 `92c2724`, defect fix, no DB change):** `teamClasses` allowed every year not ended,
  so a student already placed in next year's class (UC-11) saw two classes and could make a team with next year's
  class. Now only classes of the current year (FE-02 `resolveSchoolYearId`, §4) are offered; POST /groups/teams with
  another year's class → 409 `MSG_TEAM_NOT_CURRENT_YEAR` (an ended year keeps `MSG_SCHOOL_YEAR_ENDED`); an existing
  team of next year's class → candidates / add members 409 (chat, rename, leave unchanged); the form shows "Bạn chưa có
  lớp nào trong năm học hiện tại để tạo team." when no class is left. **Khanh (FE-04 files touched):**
  `server/src/modules/groups/teams.service.js` (`teamClasses`, `createTeam`, `assertCurrentYearTeam` in
  `listTeamCandidates` / `addTeamMembers`), `client/src/pages/groups/TeamCreatePanel.jsx`; plus `client/src/messages.js`.

- **Report attachments for the School Manager (Anh, 29/11/2026, branch `fix/fe-08-report-attachments`, merged into
  `develop` 29/11/2026 by PR #33 `92c2724` with all four changes below, defect fix, no DB change):** a reported message showed only its file names. Now `moderation.service.js`
  `reportFilesOf` / `withReportFiles` add `attachments: [{ attachmentId, fileName, mimeType, sizeBytes, url }]` after
  the query (links signed for 600 s, never logged) to the reported message, the 6 + 6 window and
  `/violations/:id/content`; client `pages/moderation/ReportFiles.jsx` ("full" for the reported / violating message,
  "names" for the messages around it). Chat (FE-06) and `utils/attachments.js` unchanged. business-rules §17,
  SCR-92 / SCR-88 and moderation-plan updated.
  Same branch, second change (29/11/2026, no DB change, no new endpoint): menu number on "Báo cáo bình luận nhóm" for
  homeroom teachers (`pages/groupfeed/useGroupReportsBadge.js`, `pendingCount` of GET /group-comment-reports, highlighted
  for "Cần được hỗ trợ"; still no bell – 5f1e3db stands); a new "Cần được hỗ trợ" report in the TEACHER group notifies
  every School Manager (`notifySupportRequest` kind `TEACHER_COMMENT`); bell icon for `CHAT` notifications.
  **Khanh:** small additions in `posts.service.js` `reportComment` (notification after COMMIT, teacher group only) and
  `GroupCommentReportsPage.jsx` (`announceModerationChange()` after a decision). **Quốc:** `LINK_SQL` gains
  `TEACHER_COMMENT_REPORT` → `/moderation?tab=comments&source=teacher`; `notificationShared.js` KIND gains `CHAT`.
  Same branch, third change (Anh 29/11/2026, no DB change, no new endpoint, **reverses 5f1e3db –
  confirmed by the lead 14/12/2026**): a bell notification for whoever handles a new report – every School Manager (messages, school post and
  teacher group comments), the class's homeroom teacher (class feed comments) – one "Có báo cáo mới" per round of
  reports and one "Có báo cáo cần được hỗ trợ" (`moderationNotify.notifyNewReport`, replaces `notifySupportRequest`);
  marked read for everyone (never deleted) once nothing is pending (`markReportNotificationsRead`, in
  `resolveMessageReport`, `commentReports.resolveReport` and `resolvePendingReports`), then FE-09's `notification:read`.
  Business-rules §5 ("No notification to the moderator when a report arrives" replaced) and §17, moderation-plan updated.
  **Khanh:** `posts.service.js` `reportComment` – the TEACHER_COMMENT call becomes one `notifyNewReport` call for class
  and teacher groups. **Quốc:** `LINK_SQL` gains `GROUP_COMMENT_REPORT` → `/group-comment-reports`.
  Same branch, fourth change (FE-05 work done by Anh 29/11/2026, no DB change, no new endpoint): group post files can be
  reordered on SCR-36 / SCR-38 (the school feed's sortable `AttachmentPicker`, `cover="media"`); the first image or
  video is the post's cover file – cards get `coverFile: { url, mimeType } | null` (`summarizeAttachments(..., {
  withCover: true })`; `firstImageUrl` unchanged) and show a muted video player when it is a video. UC-39 accepts
  `attachmentOrder` with the school feed's checks (moved unchanged to `utils/requestParsers.js attachmentOrderList`;
  `attachmentOrderOf` moved to `AttachmentPicker.jsx`); a new order counts as a change of files (back to PENDING when
  approval is on). School feed behaviour unchanged. **Khanh (FE-05 files touched):** `posts.controller.js` (update),
  `posts.service.js` (`decorate`, `updatePost`, `orderedFileIds`), `GroupPostFormPage.jsx`, `groupFeedShared.jsx`
  (`CardCover`), `GroupFeed.css`, `api/groupPosts.js` (`updateGroupPost`).

- **School year visibility (Khanh, 29/11/2026, branch `feature/fe-05-group-feed`, not merged, needs the
  lead's OK):** UC-20 no school year ending before today (`MSG_SCHOOL_YEAR_PAST`); Students and Parents only see a
  school year once the year before has ended (`groupAccess.js` `yearReachedSql`, used by `groupScopeSql`,
  `activeMemberIds` and the 1-1 reach in `direct.service.js`), default year in My Groups = the newest they see; last
  year's groups stay read only from the day after `end_date` (no setting; option "lock deadline" not taken).
  business-rules §4 / §6 updated. No schema change. 26 checks passed on the throw-away local DB; server `npm test`
  218/218 on a fresh local test DB; client build OK.
  Not touched: UC-11 promotion (Anh) – the rule only hides next year, it does not block promoting early.

- **Three branches merged into `develop` (29/11/2026, by the lead, pushed; all changes of Dung and Linh accepted):**
  merged in this order with `--no-ff`, no conflicts. Checked by the lead before the merge on the combined result:
  server `npm test` 114/114 pass (the 6 suites that need the local test DB – grade book, saveStructure limits,
  importAccounts, addRole, lock one role, planUsernames – were SKIPPED: `dev-local-db.js` failed at initdb on this
  machine, this time also from an ASCII path), every server module loads, client `npm run build` passes; not clicked
  through in a browser.
  - **FE-10 (Dung) `feature/fe-10-period-times-week-editor`, merge `448a041`:** UC-122 / SCR-81 the School Manager sets
    the break after each period in the "Nghỉ sau tiết" column (0–30 minutes, ASSUMPTION; the last period of a session
    has none); SCR-28 / SCR-30 editor week by week with the week picker of "Xem theo tuần" (shows the timetable in
    force in the chosen week); auto scheduling screen without the "HK này" / "Phòng" columns, class type on each class
    chip, one "Tiết/tuần" column per class type. Docs: business-rules §10, screens SCR-30 / SCR-81, UC-122. No schema
    change.
  - **FE-11 (Linh) `feature/fe-11-grade-management`, merge `54af408`:** UC-81 weight and number of scores are whole
    numbers 1–10 (errors under the input, Circular 22 note removed); unit tests of `applyChanges`, `finalizeBook`,
    `unlockBook` (R5.1) with the shared helper `server/src/testing/localDb.js`; `patch_v0.3_grade_comment_subjects.sql`
    header now records that Linh ran it on the shared DB on 27/11/2026. No schema change.
  - **FE-13 (Linh) `feature/fe-13-system-administration`, merge `aea2ce8`:** UC-101 lock ONE role of a Teacher + Parent
    account (new `RoleLockButtons` / `LockNotice` on the account page, shows who locked it, when and why; `utils/roleLock.js`);
    only the Teacher and Parent roles may be combined (UC-99); full name rule `utils/fullName.js` (letters, spaces and
    ' - . with at least 2 letters; an unchanged older name is still accepted) on UC-95 / UC-96 / UC-99 and on the
    student (UC-09, FE-02) and parent (UC-106, FE-14) updates; unit tests of `readAccountInput`, `importAccounts`,
    `addRole`, `planUsernames`, role lock. It also touches FE-01 / sockets: `getRoles` leaves out locked roles,
    `requireAuth` is now async and ends a session whose active role was locked (`AUTH_INVALID`), the socket handshake
    refuses it too (lock state cached 10 s per user, cleared on lock / unlock).
  - **Schema:** `educonnect_schema_v0.3.sql` has `user_roles.locked_at` / `locked_by` (FK `users`).
    **`database/patch_v0.3_role_lock.sql` approved and run on the shared DB 29/11/2026 by the lead:** the columns were
    **already there before** (`locked_at` TIMESTAMPTZ NULL, `locked_by` BIGINT NULL, FK `user_roles_locked_by_fkey`;
    276 `user_roles` rows, 1 role already locked), although the patch header says "NOT YET RUN" – who ran it first is
    not recorded (Linh to confirm and update the patch header). The run changed nothing (`ADD COLUMN IF NOT EXISTS`).
    `roleLock.js` reads the column through `to_jsonb`, so a database without the patch still works (nothing locked).
  - Owed: run the 6 DB test suites on a working local test DB; Linh / Dung add the new behaviour to their R3–R5 parts
    (Quoc's R5.2 / 5.3 FE-01 sign-in and role switch cases may get a locked-role case).

- **business-rules.md aligned with the code (28/11/2026, lead, docs only):** §5 pin limit 5 → **3** pinned posts per
  group (code `MAX_PINNED = 3` since 17/11, agreed by Khanh and Anh; `MSG_PIN_LIMIT` says 3); §11 `grade_histories` keeps
  only changes of an existing score / result (edit or clear), not first entries (`gradebook.service.js` `applyChanges`).
  Found while checking R3 v2 I.3.3 / V.1 against the repo; R3 BR-37 / GBR-13 and 7 other rows get replacement text
  (local `docs/final/drafts/R3_v2_paste_BusinessRules_28-11.html`).

- **Schema file: `notification_recipients.role_code` folded in (28/11/2026, lead, not committed yet):**
  `patch_v0.3_notification_roles.sql` (FE-09, run on the shared DB 18/11) was never copied into
  `educonnect_schema_v0.3.sql`, so a database built from the schema file alone had no `role_code` and no real-time
  trigger. The schema file now has the column (NOT NULL, FK `roles.role_code`), the primary key
  (notification_id, user_id, role_code), index `idx_notification_recipients_user_role_read`, the function
  `notify_new_notification_recipients()` and trigger `trg_notification_recipients_notify`; the patch header says it is
  only for databases created before; `server/scripts/dev-local-db.js` no longer runs the patch. Shared DB untouched.
  **Not yet tested on a fresh database:** `dev-local-db.js` cannot start on this machine because the repo path has
  non-ASCII characters ("Đồ án" breaks initdb of embedded-postgres) – to test from an ASCII path.

- **FE-11 sub-feature renamed "Academic Results" (28/11/2026, lead decision, docs only):** ranking is gone (UC-89 /
  SCR-48 removed 23/11), so the sub-feature of UC-88, UC-89 (removed) and UC-128 in `docs/use-cases.md` is now
  "Academic Results" instead of "Results & Ranking" (Linh's proposal in `docs/report-fixes-fe11-linh.md` item 5).
  Owed (Linh): R3 III.11.3 heading and the I.4.2 rows of UC-88 / UC-128.

- **All ASSUMPTIONs approved by the lead (27/11/2026, decision, no code change):** every `ASSUMPTION` up to
  `develop` `9716357` is the agreed behaviour – about 178 in `server/src` + `client/src` (list:
  `git grep -n "ASSUMPTION" 9716357 -- server/src client/src`), 22 in business-rules.md, 1 in the seed; noted at the
  top of business-rules.md. They include, among others: earliest attendance deadline 12:00 on SCR-86 (the default
  stays 23:59), chat message 2000 characters, 10 files per post / message, drafts kept 30 days, the FE-11 "to
  confirm" grade rules, the FE-06 direct chat questions Q1/Q2/Q6/Q9/Q10, copying class types refused as a whole when
  over the period limits. The `// ASSUMPTION:` marks stay in the code (owners may reword them). Owed by each owner:
  describe the ones of their FE in R3–R5. Three leftovers fixed the same day by the lead (comments / docs only):
  `schoolSettings.service.js` now names UC-133 / SCR-86; `students.service.js` notes that `WARN_STUDENT_HAS_NO_CLASS`
  is translated by the three pages that receive it (no `messages.js` entry needed); `database/README-storage.md`
  avatar path = `avatars/<uuid>.<ext>` as `utils/storage.js` does.

- **Attendance deadline patch approved (27/11/2026, lead):** `patch_v0.3_school_settings_attendance.sql` (Dung, 24/11)
  is approved: it moves `attendance.edit_deadline_time` from `system_settings` to `school_settings` (value kept,
  default 23:59; the School Manager may set 12:00–23:59 on SCR-86). App behaviour is the same before and after it.
  **RUN on the shared DB 27/11/2026 by the lead for Dung:** before – `system_settings` 23:59, no `school_settings`
  row; after – `system_settings` row gone, `school_settings` `attendance.edit_deadline_time` = 23:59 (FE-12
  `deadlineTime()` reads it from there). The moderation notice: the chat box already shows one line (`CHAT_MODERATION_NOTE`, `utils/moderation.js`,
  Anh) – "Tin nhắn được kiểm tự động … Ban giám hiệu có thể xem nội dung hội thoại liên quan."; comments and group
  posts show none before something is hidden or blocked. **Decided by the lead 27/11/2026: kept as it is** – the
  line stays on the chat box only; no such line under comments or the post form.

- **FE-02 promotion selects (29/11/2026, Anh, `fix/fe-02-promote-selects`; NOT merged; defect fix, client only – no
  server, API, schema or data change):** UC-11 / SCR-11 offered every later school year and every grade, so a wrong
  choice was only refused (MSG_NOT_NEXT_SCHOOL_YEAR, MSG_SCHOOL_YEAR_ENDED) or SKIPPED (SKIP_GRADE_NOT_ALLOWED) after
  "Lên lớp". Now "Năm học đích" holds only the year right after the source year (first `start_date` after it) and only
  if it has not ended; "Năm học nguồn" only years whose next year has not ended (default the current year, else the
  nearest usable one – ASSUMPTION: nearest in year order, the earlier on a tie); none → steps 2–3 hidden with a link to
  "Năm học & học kỳ". "Lớp đích" offers "Khối <n+1> – Lên lớp" then "Khối <n> – Ở lại lớp" (grade 12: only "Ở lại lớp"
  with a caption); next grade = grade name + 1 like `promoteStudents`, offered only if it exists in FE-04's
  `GET /classes/grade-levels` (read only, new client helper `getGradeLevelOptions` in `api/students.js`). A missing
  grade in the destination year shows "Năm học … chưa có lớp khối …" with a link to "Lớp & nhóm"; a new source class
  clears destination classes of a grade it cannot go to. `TargetClassPicker` gets an optional `gradeGroups` prop
  (UC-10 unchanged). Checked on the local DB: helpers on the real API data (4 years incl. ended 2024–2025 / 2025–2026),
  picker options per grade, a real promotion 10A1 → 11A1 (4) + 10A1 (2, repeating): 6 promoted, 0 skipped; client
  build passes; not clicked through in a browser. Docs: screens SCR-11, business-rules §4. Same branch, also fixed:
  "Chọn tất cả" ticked nobody – UC-07 for the destination year also lists students with no class that year
  (`className` null), so every student counted as "already in the destination year"; only rows with a class count
  now (checked in a browser with Playwright on the local DB: 21 / 21, a student already placed stays unticked,
  promotion of 20 succeeded).
  - **Name / occupation validation (29/11/2026, same branch, NOT merged; defect fix, no schema or data change):**
    UC-09 / UC-106 forms check the full name with the exact rule of `utils/fullName.js` and the parent's occupation
    when leaving the field (then at every key), with the reason (digit, other sign, fewer than 2 letters, length);
    an unchanged older value that breaks the rule is not blocked, only an amber warning. New
    `client/src/utils/personText.js` (same regexes as the server files). Server (FE-14): new
    `server/src/utils/occupation.js` (+ unit tests), called in `updateParent` → 400 `MSG_INVALID_PARAM`
    `{ field: 'occupation' }`. **Still without the occupation rule:** UC-108 (parent edits own occupation, FE-01,
    Quoc) and the occupation of FE-13's account creation / import / UC-99 (Linh) – please call
    `utils/occupation.js` there too.

- **FE-02 enrollment status labels after a promotion (27/11/2026, Anh, `fix/fe-02-enrollment-status-label`;
  merged into `develop` 27/11/2026 by Anh on GitHub, PR #26, merge `12f65a9` – reviewed by the lead before the merge:
  server `npm test` 87/87 and client build pass on the merge result, not clicked through in a browser; defect fix,
  no schema or data change):** UC-11 keeps the old year's enrollment `STUDYING` (business-rules §4, unchanged), so
  SCR-08 showed "Đang học" in two years and "Từ <date>" for a year not started. Now the label follows
  the school year: "Đã xếp lớp" (not started; "Bắt đầu <first day>", "Xếp lớp ngày <date>"), "Đang học" (current),
  "Đã hoàn thành" (ended; until its last day). Server `students.service.js` only adds fields: `yearState`
  (`UPCOMING` | `CURRENT` | `ENDED`, from `CURRENT_DATE`), `schoolYearStart`, `schoolYearEnd` on `enrollmentHistory`
  and on `findCurrentEnrollments`, `yearState` on each UC-07 list row. Client: new `pages/students/enrollmentView.js`,
  used by SCR-08, SCR-07, the transfer page's history and the promotion roster. FE-14 (also Anh): `parents.service.js`
  UC-105 children get `yearState`, and `ParentDetailPage.jsx` (SCR-10, child card) uses the same rule for its chip
  ("Đã xếp lớp" / "Đã hoàn thành"; no chip while studying in the current year, as before).

- **FE-09 `COMMENT_REPORT` link goes straight to the moderation tab (27/11/2026, Quoc, on `develop`, server only, no
  schema change):** after PR #25 the "Cần được hỗ trợ" notification on a school post comment opens
  `/moderation?tab=comments&source=school` (`notifications.service.js` `LINK_SQL`) instead of the old
  `/comment-reports`, which only redirected there. Tested on the local throw-away DB: a NEEDS_SUPPORT report on a
  school post comment gives the School Manager that link.

- **FE-10 class week limit: default 38 kept – approved by the lead 27/11/2026 (decision only, no logic change):** the
  most periods a class has a week (SCR-86, UC-133, `teaching.class_max_week`) stays **38 by default** (5 days × 7 +
  3; Công văn 4567 sets no weekly cap). The School Manager may set it up to 7 × 6 = **42** (already enforced by
  `schoolSettings.service.js` and SCR-86). The `ASSUMPTION` mark is removed: `timetable.constants.js` comment
  (it also says 38 is not the highest value, unlike the other defaults) and business rules §10. Still owed by Dung:
  R5 cases 5.1–5.3 rewritten for the period limits + 1 FE-10 case + 1 subject-week case (warning only), R3 10.1.11
  "id pending" → UC-133 / SCR-86 with a screenshot, R4 table `school_settings`.

- **FE-08 comment reports in "Quy chuẩn cộng đồng" (27/11/2026, Anh, `feature/fe-08-moderation-comment-reports`
  `c52dd7d`; merged into `develop` 27/11/2026 by Anh on GitHub, PR #25, merge `3ad1b46` – reviewed by the lead
  afterwards, see "Lead review" at the end of this entry):** client only – no server, API or schema change. School Manager: one moderation item in the menu ("Báo
  cáo bình luận" and "Báo cáo bình luận nhóm" removed); `/moderation` gets tab 5 "Báo cáo bình luận"
  (`?tab=comments&source=school|teacher`) with school post comments (`/comment-reports`) and teacher group comments
  (`/group-comment-reports`), exact merged paging under "Tất cả"; menu badge = message + comment reports waiting,
  highlighted on any "Cần được hỗ trợ" (existing APIs, `pageSize=1`). `/comment-reports` and, for the School Manager,
  `/group-comment-reports` redirect to the tab. `pages/schoolfeed/CommentReportsPage.jsx` removed (its card and dialog
  are now `pages/schoolfeed/CommentReportCard.jsx`). Docs: screens.md SCR-83/84/91, permissions.md note 31,
  business-rules §5 / §17, moderation-plan.md tab 5. Tested on the local throw-away DB.
  - **Khanh:** `GroupCommentReportsPage.jsx` (FE-05) only had its card and delete dialog moved into the shared
    `CommentReportCard.jsx` (same markup, ids `gcr-*`, same texts); behaviour for homeroom teachers unchanged.
  - **Quoc (FE-09):** the `COMMENT_REPORT` notification link should now be `/moderation?tab=comments` (today
    `/comment-reports`, which still works through the client redirect).
  - **Recalled / deleted by the author after a report (27/11/2026, same branch, merged with PR #25; server + client, no schema
    change, no new endpoint):** business-rules §17. A message recalled by its sender after a report: "Xác nhận vi phạm"
    (action HIDE) writes the REPORT violation without touching the message, tells the sender (new text,
    `moderationNotify.notifyContentHidden` `alreadyRemoved`), log detail `alreadyRemoved: true`; "Không vi phạm" (KEEP)
    dismisses. A comment its author deletes keeps its pending reports; queue item flag `deletedByAuthorAfterReport`;
    DELETE = "Xác nhận vi phạm" (violation + notice, no second delete), DISMISS = "Không vi phạm". Files:
    `modules/moderation/moderation.service.js`, `utils/commentReports.js` (shared with FE-05: `findReportedComment`,
    `STILL_THERE`, `listReports`, `resolvePendingReports`, `resolveReport`), `utils/moderationNotify.js`,
    `schoolposts.service.js`, client `MessageReportsTab.jsx`, `CommentReportCard.jsx`, both comment report pages.
    Tested on the local throw-away DB; `npm test` 87/87.
    - **Khanh:** `posts.service.js` – `deleteComment` unchanged (only a comment line: `resolvePendingReports` itself now
      skips a comment deleted by its author), `resolveGroupCommentReport` sends the new notice when
      `violationConfirmed` and returns that flag. `GroupCommentReportsPage.jsx`: the toast comes from the shared
      `decisionToast`; the card shows the pill and the two buttons for such a comment. Homeroom teachers now see, in
      their queue, class comments the author deleted after a report.
  - **System Admin settings page (27/11/2026, same branch, merged with PR #25):** the "Khác" group is gone – only the keys in
    `META` are shown and sent; `moderation.enabled` / `moderation.context_window` added to `NOT_ON_PAGE` (not listed,
    `PATCH` refuses them with `MSG_SETTINGS_INVALID` / `UNKNOWN`); values in the DB unchanged. **Linh:** touches
    `SystemSettingsPage.jsx` and `settings.service.js` (FE-13).
  - **Lead review (27/11/2026, on `develop` `b01e99d`):** server `npm test` 87/87, client build passes. Checked:
    a sender's recall / an author's delete no longer closes the reports (`resolvePendingReports` reads
    `deleted_by = author_id` inside the same transaction as the delete; a moderator's delete still closes them);
    "Xác nhận vi phạm" on such content writes one REPORT violation and touches nothing else; NEEDS_SUPPORT-only reports
    still refuse HIDE / DELETE; `listReports` `$1` is the status as the code says; the System Admin page now matches the
    rule that moderation settings stay fixed in the DB (no one edits them in the app). No blocker. Notes: (1) a new
    `system_settings` key now only shows on the System Admin page after it gets a `META` entry (Linh, FE-13);
    (2) FE-09 link for `COMMENT_REPORT` – done 27/11/2026 by the lead, see the FE-09 entry at the top;
    (3) not clicked through in a browser by the lead. Owed by Anh: Change Log and R3/R4/R5 for tab 5 and the
    "violation or not" decision.

- **FE-04 SCR-23 "Loại lớp áp dụng" as a summary + pop-up (27/11/2026, Khanh, client only, on
  `feature/fe-05-group-feed` `af73107`, with docs `75ae9df` – parent chat label per child, SCR-26 / SCR-35 wording;
  merged into `develop` 27/11/2026 by the lead, merge `e6ddb70`; UC-22):** with one class type
  per grade (20/11) a subject could show 12 chips
  in its row. The cell now reads "12 loại lớp (Khối 10–12) · Xem chi tiết" (grades in number order; "Khối 10, 12" when
  they do not follow each other; still "Chưa thiết lập cho năm học này" when the subject has no type that year).
  "Xem chi tiết" opens a pop-up (`subjects/SubjectScopePopover.jsx`) with the types grouped by grade and their
  periods per week, the filtered type in bold, and a link to SCR-70 for the same year; it does not open SCR-24, and
  closes on outside click, Esc, ✕, scroll, or when the year / filters change. Other columns, row click and filters
  unchanged. **No API or schema change.** Client `npm run build` passes (also on the merge result, lead check);
  not yet clicked through in a browser. Nit: a type with no grade goes under "Khác" in the pop-up and is left out of
  the grades in the summary.

- **FE-11 academic level needs every subject the class studies (27/11/2026, Linh, `feature/fe-11-grade-management`
  `681dcbc`, with `f0f1e63` / `e84d094` – comment subjects say "lần đánh giá" / "kết quả", not "điểm"; merged into
  `develop` 27/11/2026 by the lead, merge `73f7bef`; UC-85, UC-88):** before, a subject of the class type with no grade structure was
  skipped, so a class studying 11 subjects with only 2 configured already got a level. Now the subject list is every
  subject of the class type for the year (`track_subjects`); one without a structure shows "–" and leaves the level
  empty. A class type with no subjects set keeps the old rule. business-rules §11. No schema change, server only.
  Rule change after the R5 submission – **approved by the lead 27/11/2026, with Linh's plan below**.
  Tested on the local DB: `npm test` 87/87, level scenario 11/11, student result screen checked. Lead check of the
  merge result: server `npm test` 87/87, client `npm run build` passes; on the shared DB every subject of a class type
  already has a grade structure (14 subjects, read-only check), so no level disappears on the current data.
  Owed (Linh): R3 academic level wording; R5.3 SYS-BF11-017/-018/-022/-023 preconditions, then run them again.

- **FE-09 links for the moderation notifications (27/11/2026, Quoc; owed from PR #24; committed to `develop`
  `f3cb5c0`):** `notifications.service.js`
  `LINK_SQL` + `CHAT` → `/chat/<groupId>` (author's "message hidden / shown again"), `MESSAGE_REPORT` →
  `/moderation?tab=reports` and `COMMENT_REPORT` → `/comment-reports` (School Managers' "Cần được hỗ trợ"); before,
  these bell rows opened nothing. Server only, no schema change. Tested on the local throw-away DB: a hidden message,
  a NEEDS_SUPPORT message report and a NEEDS_SUPPORT school comment report each return the right `link` in
  `GET /notifications`.

- **FE-11 subjects assessed by comments – Đạt / Chưa đạt (27/11/2026, Linh, `feature/fe-11-grade-management`, merged
  into `develop` 27/11/2026 by the lead, merge `2a3a48e`):** SM chooses per structure "Điểm số"
  or "Nhận xét"; a comment book has Đạt / Chưa đạt cells (entry, import with
  a drop-down, export, finalize, unlock, history); semester result = every assessment Đạt, year = semester 2; the
  academic level adds "every comment subject Đạt" (Tốt, Khá) and "at most one Chưa đạt" (Đạt) – Circular 22 Article 9.
  Same commit line: every period's level uses every subject of the year (fix of 27/11). business-rules §11. Rule and
  schema change after the R5 submission – **approved by the lead 27/11/2026**.
  - **DB: `patch_v0.3_grade_comment_subjects.sql` (+ `educonnect_schema_v0.3.sql`).** Adds
    `grade_components.assessment_type` (default SCORE), `grades.result`, `grade_histories.old_result / new_result` with
    CHECKs; existing rows stay scored. **Run on the shared Supabase DB 27/11/2026 by Linh** (confirmed by Linh; the lead
    checked read-only that the 4 columns exist).
  - Tested on the local DB: `npm test` 53/53 (7 new calc tests), comment scenario 31/31 (structure type and mismatch,
    copy, entry, history, DB check, finalize, import / template / export, class and student results, levels, finalized
    view during a correction), FE-11 regression 45/45. Lead check of the merge result (`develop` + FE-11): server
    `npm test` 87/87, client `npm run build` passes.
  - Owed (Linh): Change Log rows and the R3 / R4 / R5 parts for UC-81..UC-88 (comment subjects, academic level).

- **FE-01 sign-in lands on the role's home page after "Đăng xuất" (27/11/2026, Quoc, client only; UC-01, UC-03,
  UC-117):** before, signing out left the open page in the router state (`ProtectedRoute` `from`), so the next
  sign-in – possibly another person on the same browser – reopened that page. Now `signOut()` marks the session as
  signed out by the user and `ProtectedRoute` does not remember the page: sign-in goes to `HOME_BY_ROLE` (SA
  `/admin/students`, every other role SCR-02 `/school-feed`, unchanged). A link opened while signed out or an expired
  session still opens that page after sign-in (path + query now); a page not for the active role goes to the home
  page (existing `roles` check). Home pages and the active role at sign-in (`roles[0]`) are unchanged. Change after the
  R5 submission – **decided by the lead 27/11/2026**; client `npm run build` passes.

- **Parent linking fixes (27/11/2026, Anh, FE-02 / FE-14; defect fixes from testing; branch `fix/fe-02-parent-link`,
  commit 9060e4b, merged into `develop` 27/11/2026 by Anh on GitHub (PR #23, merge 259669a; checked by the lead
  afterwards 27/11) – the same change is 16e5c7f on
  `feature/report-auto`):** SCR-08 parent card links to SCR-13 (0 parents "Liên kết phụ huynh", 1 parent "Liên kết
  thêm phụ huynh", 2 parents the caption "Đã đủ 2 phụ huynh."); UC-13 from the parent's side on SCR-10 ("Liên kết con"
  dialog, `LinkChildDialog.jsx`: search students with `GET /students?q=`, same `POST /students/:id/parents`, server
  unchanged); the disabled "⋯ Bảo mật & quyền" menus removed from SCR-08 / SCR-10 (FE-13's "Tài khoản đăng nhập" card
  already does it); SCR-13 back button label "Quay lại". Client only, no schema change, client build passes.

- **Parent List search widened (27/11/2026, Anh, FE-14, branch `feature/report-auto`, merged into `develop` 27/11
  with PR #24, merge `71bee53`):** UC-104 /
  SCR-69 `GET /parents?q=` – a phone-like q still matches the phone only (SCR-13 lookup unchanged); any other q
  matches the parent's name, username, email, or a linked child's name / student code (business-rules §16). Only
  `parents.service.js` `buildParentFilter` (its one caller is `listParents`) and the SCR-69 placeholder / help line.
  No schema change, no new index. Tested on the local throw-away DB.

- **FE-13 6-digit codes + FE-01 password checklist merged into `develop` (27/11/2026, Linh,
  `feature/fe-13-system-administration`, merge `fc56271`; server `npm test` 46/46 pass):**
  - `672b246` (UC-95, UC-96, UC-99): student / teacher code = `HS` / `GV` + **6 digits** (`HS000123`); the 4-digit
    codes already in the data stay valid and are kept when the account is edited; templates, messages and business
    rules §3 updated. Rule change after the R5 submission – **approved by the lead 27/11/2026** (Linh's proposal).
    Bug found in review: the code inputs still had `maxLength={6}`, so `HS000001` (8 characters) could not be
    typed – SA could not create a student / teacher on the form, add the teacher role or change a code (import was
    fine). **Fixed** by Linh in `00ee924` (`maxLength={8}` in `CreateAccountPage.jsx` ×2, `AddRoleDialog.jsx`,
    `EditAccountPage.jsx` ×2), merged into `develop` 27/11, merge `3cec642`; client `npm run build` passes.
  - `a355573` (UC-01, UC-05, FE-01 SCR-34): on the forced change "Khác mật khẩu cũ gần nhất" is checked while typing
    against the temporary password (kept in memory only, `utils/temporaryPassword.js`); a rule the client cannot
    check shows "(kiểm tra khi lưu)" and is not counted.

- **FE-12 automatic filling of the later periods (26/11/2026, lead decision, Quoc; committed to `develop` 27/11,
  `e707d10`, after the R5 submission):** saving a period saves the later periods of the same class, day and session at once (absent stays
  with its note, late → present, a student not on the source list → present), per student up to the first later period
  where a person recorded that student; rows marked `attendances.auto_from_slot_id`; an unchanged save keeps them
  automatic, a change of status or note by a person clears it; history reason "Tự điền theo tiết N"; automatic rows
  notify nothing, a person's change on one says "… từ tiết N". Replaces the draft prefill of 23/11 (kept only for
  sessions without automatic rows, same copy rule). business-rules §12 point 3 rewritten.
  - **DB:** `patch_v0.3_attendance_auto.sql` (+ `educonnect_schema_v0.3.sql`) approved and **run on the shared DB
    26/11/2026** (column `auto_from_slot_id` BIGINT NULL + FK checked after the run; existing 11 rows untouched, all
    NULL = recorded by a person). Old server code ignores the column, so the code can be merged whenever ready.
  - Tested on the local DB (`auto.mjs`, 30 checks: the four lead cases, unchanged save, correction flowing on, stop at
    a person's row, note-only change, afternoon separate); server `npm test` 24/24, client build OK.
  - **FE-09 fix (26/11/2026, same working tree):** the child chips of SCR-04 showed the class of a school year that has
    not started (a student promoted early, UC-11: HS2602 "11A1" instead of 10A1; 8 students on the shared DB); the
    class is now that of the latest started school year, a future one only when there is no other.
  - **Reports owed (Quoc):** R3 BF-12 main steps, UC-90 normal flow / postconditions, SCR-56 notice, BR-40 / GBR on
    notifications; R4 II.1.2 explanation + sequence UC-90 (fillLaterPeriods step), I.3 attendances (new column);
    R5.1 UTC-ATT cases for the automatic filling.

- **Content moderation – "Quy chuẩn cộng đồng" (25/11/2026, Anh, FE-08; branch `feature/report-auto`, **merged
  into `develop` 27/11/2026 15:24 by Anh on GitHub (PR #24, merge `71bee53`) before the lead's review**; after the
  merge `develop` passes server `npm test` 80/80 and client `npm run build`; every phase tested on the local
  throw-away DB):** comments
  and chat messages are checked when sent and hidden at once when they match a rule; message reports with the new
  reason "Cần được hỗ trợ" (also for comment reports, FE-08 and FE-05); the School Manager's page `/moderation`
  (violators, by class, rules, message reports) with logged reads of reported chats and of hidden content, unhide,
  Excel export. Rules: business rules §17 (+ §1, §5, §13); permissions 26–30; UC-134..UC-139; SCR-87..SCR-93; design
  and reasons in `docs/moderation-plan.md`.
  - **DB:** `database/patch_v0.3_moderation.sql` (3 tables – `moderation_rules`, `moderation_violations`,
    `message_reports` – `comments.hidden_at`, `comment_reports.support_note` and reason `NEEDS_SUPPORT`, settings
    `moderation.enabled` / `moderation.context_window`; 59 tables) and `database/seed_moderation_rules.sql` (94 rules,
    generated by `server/scripts/moderation/build-seed.js`, never edited by hand) – **run on Supabase 27/11/2026 by Anh** (checked: 94
    rules, 2 settings, RLS on the 3 tables, `comments.hidden_at`, `comment_reports.support_note`, both CHECKs).
    Both are safe to run twice (tested). Order on deploy: patch, then seed, **then** pull / restart (the code reads
    `comments.hidden_at` on every comment read). `educonnect_schema_v0.3.sql` already has the definitions.
  - **Touches other features (additions only; FE-05 / FE-06 parts reviewed and accepted by Khanh, told the lead
    27/11/2026):** FE-05 `posts.service.js` / `posts.controller.js`
    (viewerId, hidden comment, supportNote), FE-06 `conversations.service.js` (check in `sendMessage`, `isModerated`,
    sender reads own hidden message) and chat client (hidden bubble, report dialog, `message:restored`), shared
    `utils/feedInteractions.js`, `utils/commentReports.js`, `components/CommentThread.jsx`, `AppLayout.jsx` (menu badge).
    `openChat` and `messageActions.service.js` unchanged.
  - **Coordination needed (Việc cần phối hợp):**
    - FE-09 (Quoc): links for the new notification target types `CHAT` (hidden / shown again message → the chat),
      `MESSAGE_REPORT` and `COMMENT_REPORT` (support request → the School Manager's queues); today clicking them opens
      nothing (`notifications.service.js` LINK_SQL).
    - `server/scripts/check-db.js` still prints "expected 47 tables"; it is 59 with the moderation patch.
    - `utils/moderationRules.js` loads the rules when imported (importing `routes.js` sends one SELECT to the DB in
      `.env`); to fix: a `startModeration()` called from `server.js`.
    - No terms-of-use page exists in the repo; `docs/moderation-plan.md` proposes a notice ("Bình luận và tin nhắn được
      kiểm tự động… Ban giám hiệu có thể xem nội dung hội thoại liên quan…") – to be decided by the lead. Today only the
      line under the chat box says the messages are checked.
  - **Group posts blocked when posted (27/11/2026, Anh, same branch, merged with PR #24):** the text of a group post (FE-05)
    is checked when created and on every saved edit (not the moderator's own posts, not FE-07 activity posts, not
    files); a match is saved as `posts.approval_status = 'BLOCKED'`, seen by its author only (with `moderation:
    { category, terms }`), no notification, not a violation; edited clean it is posted as a new post (business rules
    §5, §17; UC-38 / UC-39; `docs/moderation-plan.md` "Bài đăng nhóm"). DB: step 6 of `patch_v0.3_moderation.sql`
    (CHECK of `posts.approval_status` + `BLOCKED`, now named `posts_approval_status_check`; tested twice on the local
    DB from an unnamed CHECK). Code: additions in FE-05 `posts.service.js` (accepted by Khanh 27/11: `createPost`,
    `updatePost`, `openPost`, `decorate`, `listPosts` hidden view / counter, `moderate`), `utils/moderationRules.js`
    (`moderationTermsOf`), `utils/commentReports.js` (no excerpt of a BLOCKED post in the report queue), client
    `GroupPostFormPage.jsx`, `groupFeedShared.jsx`, `GroupFeed.css`, `utils/moderation.js`. Tested on the local
    throw-away DB (10 cases + report queue + switch off); `npm test` 55/55, client build passes.
  - **Message reports and hidden content (27/11/2026, Anh, same branch):** the School Manager sees only the reported
    message by default; "Xem hội thoại xung quanh" shows 6 messages before + 6 after, with a required reason, every
    view logged (`CHAT_CONTEXT_VIEW`); the full-chat view was removed. The "Đã xử lý" tab shows the School Manager's
    decision, who took it and when, the support note and every context view. The author of hidden content sees the
    placeholder with a "Xem" button (business rules §17; `docs/moderation-plan.md` "Luồng báo cáo").
  - **Lead review after the merge (27/11/2026, Quoc):** read the routes, `moderation.service.js`, `rules.service.js`,
    the patch and the changes in FE-05 `posts.service.js` / FE-06 `conversations.service.js`. Every route is School
    Manager only (report: chat members), checked again in the service by the active role; System Admin gets no
    content; SQL uses placeholders only; rules are soft deleted; hidden comments are filtered (`hidden_at`) in the
    comment lists and counts; no copy of the content in the new tables. Checked read-only on Supabase: 59 tables, the
    3 new tables, `comments.hidden_at`, `comment_reports.support_note`, `posts_approval_status_check` with `BLOCKED`,
    94 rules, both settings. No blocking bug found. Notes:
    - It changes agreed rules (CLAUDE.md, permissions note 3, business rules: the School Manager may read chat content
      through a report / violation) and ran a schema patch on the shared DB **without the lead's OK**; the patch
      header said "NOT run on the shared database yet" – corrected by the lead 27/11 to "RUN … 27/11/2026" after a
      read-only check (3 tables, RLS, columns, both CHECKs, 2 settings; 95 live rules, the seed has 94).
    - CLAUDE.md still says "53 tables" (59 now); `check-db.js` says 47.
  - **Approved by the lead 27/11/2026: kept in `develop`** as a change after the R5 submission (patch and seed already
    run 27/11). Anh's documents for it stay as written and are now the agreed rules: business rules §17 (+ §1, §5,
    §13), CLAUDE.md (School Manager reads chat content only through a report / violation), permissions 26–30,
    UC-134..UC-139, SCR-87..SCR-93, `docs/moderation-plan.md`. Owed: Change Log rows and R3 / R4 / R5 parts for
    UC-134..UC-139 (Anh), FE-09 links for the new notification types (Quoc, done `f3cb5c0`). Anh's two proposals for
    Khanh (notify the homeroom teacher of a group comment "Cần được hỗ trợ" report; refuse recalling a reported
    message) are **dropped by the lead 27/11/2026** – business rules §17 stay as written.
  - PR #22 (`chore/deploy-config`, Anh, merge `5c9b5ab`, by Anh on GitHub 27/11): `DEPLOY.md` only (+74 lines, no
    secret in it – `JWT_SECRET=<…>` placeholder).

- **Report 5 test schedule (decided 24/11/2026, lead):** reports R1–R7 are due at the **end of 26/11/2026**, so the
  last test round is run just before that and everything else is planned backwards from it. "Round" means a run of
  the whole set of Report 5 test cases (Round 2 and 3 re-run the failed cases plus the main flows after the fixes),
  not an iteration.

  | When | Work |
  |---|---|
  | 24/11 | Test plan 5.0 and the frames of 5.1–5.5 (done, on Drive) |
  | 24/11 evening – 25/11 10:00 | Everyone writes the test cases in their own sheets (FE for 5.1 / 5.2, BF for 5.3 / 5.5) |
  | **25/11 10:00** | **It3 code due (code freeze for testing):** after this only fixes of defects found by the test rounds are merged; a feature merged later gets N/A with a note |
  | 25/11 10:00 – 12:00 | Test case review (Quoc) |
  | 25/11 13:00 – 20:00 | Round 1: UT + IT on the local test DB, ST (BF-01..BF-12) and NFR (5.4) |
  | 25/11 20:00 – 26/11 08:00 | Fix the Critical / Major defects of Round 1 (feature owner) |
  | 26/11 08:00 – 12:00 | Round 2: failed cases + main flows again |
  | 26/11 13:00 – 17:00 | Round 3 (last round) + acceptance scripts SC-01..SC-12 |
  | 26/11 17:00 – end of day | Quoc fills 5.0 II.3 from the Test Statistics sheets; reports submitted |
  | Weeks 13–14 | Only revising and finishing Reports 6 and 7; no code or test changes |

- **FE-10 / FE-03 period limits replace the teacher norms (26/11/2026, Dung, `feature/fe-10-system-limits` on top of
  `feature/fe-10-timetable-quota`, merged into `develop` 27/11, merge `72ebd65`; changes business rules §10 – approved by
  the lead 27/11/2026 after the R5 submission because the business rules needed it; client build and server `npm test`
  (35/35) pass. Class week: default 38, highest 42 – approved by the lead 27/11/2026 (see the entry at the top). Owed
  (Dung): R3/R4/R5 parts on the norms and UC-133):** "Cài đặt hệ thống"
  (SCR-86) now has three school-wide values instead of the norms: most periods a teacher teaches a week (25), most
  periods a class has a day (7, Công văn 4567) and a week (38). New `school_settings` keys `teaching.teacher_max_week`,
  `teaching.class_max_day`, `teaching.class_max_week` (rows written on the first save, no schema change); the old
  rows `teaching.norm`, `teaching.homeroom_norm`, `teaching.max_over`, `teaching.max_periods_per_day` are no longer
  read (lead may soft-clean them later). Checked by automatic scheduling (weekly cap, grid day / week, `GRID_DAY_LIMIT`,
  `GRID_WEEK_LIMIT`; soft rules S1 and S4 removed; afternoon may now have up to 5 periods), every class timetable save
  (`MSG_TIMETABLE_CLASS_LIMIT`; editor and Excel import) and the teaching assignment SCR-19
  (`MSG_TEACHER_OVER_WEEK_LIMIT`). The timetable editor gets the class limits and refuses a period that breaks one
  when it is picked. FE-03 / FE-10 test cases about the norms (5.1–5.3) need updating (Dung).
  27/11/2026: built-in "nên dạy" 17 periods a week, homeroom teacher 13 (Thông tư 05/2025, not a setting) – warning
  only (auto scheduling loads / `OVER_NORM`, SCR-19 notice after saving).
  27/11/2026: a subject over its periods per week (`feature/fe-10-timetable-quota`) is now a warning only – editor
  warning + "Quay lại sửa / Vẫn lưu" on save, server returns `overQuota`, import shows it; class and teacher limits
  still block.

- **FE-10 periods per week enforced (26/11/2026, Dung, `feature/fe-10-timetable-quota`, merged with `feature/fe-10-system-limits`
  27/11, merge `72ebd65`; changes business rule §10 "shown but not enforced"):** a subject can no longer get more periods in a class
  timetable than its class type allows (`track_subjects.periods_per_week`). Server: `saveVersion` refuses the pattern
  with `MSG_TIMETABLE_OVER_QUOTA` (400, `details.items`), so the editor (UC-71 / UC-73), the Excel import (UC-72, the
  class is reported with the message) and the automatic scheduling apply are all covered; pure check in
  `timetable.quota.js` with unit tests (`timetable.quota.test.js`). Client (SCR-28 / SCR-30): picking a subject that
  already has its periods, or saving a pattern over the quota, opens a blocking dialog with one OK button; the server
  error opens the same dialog. Fewer periods are still allowed. Merged after Round 3, so FE-10 / BF-04 test cases
  need one more case each (Dung).

- **FE-13 / FE-02 fixes merged into `develop` (26/11/2026, Linh, `feature/fe-13-system-administration`, merge
  `822d3bc`; client `npm run build` and server `npm test` (24/24) pass):**
  - `ff65dda` (UC-103): the maintenance form with an end before the start returns `BEFORE_START` instead of a 500
    (the overlap check uses `GREATEST(start, end)` as the upper bound of `tstzrange`).
  - `21500d6` (UC-07, SCR student list, FE-02 page): every student is listed by default (students without a class
    this year first, then the classes); the "Chưa xếp lớp" checkbox became one more choice of the enrollment status
    select; the API takes `placement=ASSIGNED | UNASSIGNED` (the old `unassigned=true` still works); the search also
    matches the username. Merged after Round 3 (26/11 17:00), so the UC-07 test cases written for the checkbox need
    checking against the new select. Tell Anh (FE-02 owner). Left over: `.student-list-toggle` in `StudentListPage.css` is unused.

- **FE-08 `baaa3a5` merged into `develop` (25/11/2026, Quoc, merge `e6f8833`):** Anh's commit of 19/11 removes
  "Qua anh, chị, em" from linking a parent to a student (FE-02 page `UpdateStudentRelationshipPage`); only the phone
  lookup remains. Client only.

- **FE-04 class size and period limits as School Manager settings (27/11/2026, Khanh, `feature/fe-05-group-feed`,
  merged into `develop` 27/11, merge `0726f80`, server `npm test` 46/46 pass; tell Anh (FE-02 UC-10 / UC-11) and Dung
  (SCR-86) their code changed; lead agreed: change after the code freeze, warning 45 / hard cap 55, Khanh also edits FE-10 SCR-86 and
  FE-02 UC-10 / UC-11, HĐTN counts in the week):**
  - SCR-86 (`school-settings`): `teaching.subjectMaxWeek` (default 10, 1–12, ≤ classMaxWeek) and a new group
    `classes` (`warnStudents` 45, `maxStudents` 55, 10–60, warn ≤ max); `GET /school-settings/impact` lists
    what is above a lowered limit (the page asks before saving). New keys are new `school_settings` rows written on
    the first save (no schema change, no patch; defaults until then). Not added to the default rows of
    `educonnect_schema_v0.3.sql` (the 26/11 keys are not there either) – for the lead.
  - Class size (`classes/classSize.js` `checkClassSize`): UC-28 create / add, UC-27 import (warning rows
    `WARN_CLASS_OVER_RECOMMENDED`), UC-10, UC-11; body flag `confirmOverWarning`; 409 `MSG_CLASS_OVER_WARNING`.
    `MAX_CLASS_SIZE` removed. GET /classes returns `sizeLimits` (cards / table labels).
  - SCR-70 (UC-26): periods per subject ≤ `subjectMaxWeek`, total ≤ `classMaxWeek` (`MSG_TRACK_PERIODS_TOTAL`),
    copy year refused above the limits (`MSG_TRACK_COPY_OVER_LIMIT`, ASSUMPTION – question 6 not answered).
  - Tests: `npm test` 46/46 (11 new in `classSize.test.js`); API checked on the throw-away local DB (settings,
    impact, add students, transfer, promotion, track save, copy). Client `npm run build` passes.

- **FE-04 SCR-70 periods message (26/11/2026, Khanh, on `feature/fe-05-group-feed`, merged into `develop` 26/11, merge
  `cef24c8`; merged after Round 3, so the UC-26 test cases may need the new messages):** a wrong
  "Số tiết/tuần" now shows its reason under the box (empty / not a whole number / 0 / above 10; an empty box only
  after leaving it or a save attempt), the column header shows "(1–10)", saving with wrong values names the subjects
  ("Còn n môn …") and focuses the first one, the footer total notes the rows it skips. Client only; the server rule
  (`MSG_TRACK_PERIODS_RANGE`, 1–10) is unchanged.

- **FE-10 School Manager settings + FE-07 fix merged into `develop` (24/11/2026, Quoc; client `npm run build` and
  server `npm test` (21/21) pass):**
  - `fix/fe-07-registration-list` (Dung, PR #16, merge `a9a5324`): UC-56 / UC-57 registration list and export no
    longer fail without a search (the accent parameters `$3` / `$4` are sent only with a search).
  - `feature/fe-10-school-settings` (Dung, PR #17, merge `8dbaec9`): School Manager "Cài đặt hệ thống" (`/school-settings`: teaching
    load of automatic scheduling + **attendance edit deadline**, so the FE-13 gap is closed), automatic scheduling
    draft edited by hand / teacher change in the cell editor / teacher load cards (details in Dung's entries below).
    Conflict in `client/src/navigation.js` resolved: FE-13's "Quản lý tài khoản" group kept, Dung's comment on
    "Quản trị hệ thống". FE-12 `attendance.scope.js` reads the deadline through `attendanceDeadline()` (2 lines, reviewed).
  - **DB:** `school_settings` on the shared DB (read-only check 24/11: the 4 `teaching.*` rows; no attendance row
    yet). `patch_v0.3_school_settings_attendance.sql` **still proposed, not run** – the app works without it
    (`school_settings` first, then the `system_settings` value 23:59; a School Manager save writes into
    `school_settings`).
  - **Open (lead):** approve / run that patch; Dung's `// ASSUMPTION:` earliest deadline 12:00.
  - **Numbers given (24/11/2026, lead):** UC-133 Configure School Settings, SCR-86 School Settings (use-cases.md,
    screens.md, permissions.md; SCR-85 Update Contact Information of FE-13 added to screens.md, it was only in R3).
    Owed (Dung): replace "id pending" in R3 10.1.11 and in the UC / screen lists, add the screenshot; add the
    `school_settings` table to R4 I.3 (56 tables). Owed (Linh): R4 I.2 lists 22 packages, now 23 (`school-settings`).
  - Still not merged: `feature/fe-08-school-feed` (`baaa3a5`, Anh, 19/11) – merged 25/11, `e6f8833`.

- **FE-13 merged into `develop` (24/11/2026, Quoc, `feature/fe-13-system-administration`, merge `a9c656e`;
  client `npm run build` and server `npm test` (21/21) pass; Linh's work of 22–24/11 below):** School Manager manages student / teacher / parent accounts, "Thêm vai trò", menu "Quản lý tài khoản",
  System Admin profile pages, settings changes. No schema change; `patch_v0.3_class_periods_settings_remove.sql`
  already run (read-only check 24/11: both `timetable.class_periods_*` rows gone). Scope checked on the server
  (`admin/scope.js`, `assertScope`): School Manager is refused on accounts with the SM / SA role, edits only email and
  phone, exports per type, never adds the SM role. Touches FE-02 / FE-03 / FE-14 pages (one import and a few lines
  each) – tell Anh and Dung. **Gap closed 24/11 by the FE-10 settings merge (above); before it** nobody could
  edit `attendance.edit_deadline_time` (FE-12 still reads it).

- **FE-13 roles: one role at creation, "Thêm vai trò" afterwards (24/11/2026, Linh, option 2; business rules §1,
  permissions 25):** SCR-61 has no role picker – an account is created with the role of its page, like an import row
  (`POST /admin/accounts` answers `ONE_ROLE` for two roles). New `POST /admin/accounts/:id/roles` adds a combinable role
  with its profile (teacher code + department; parent occupation + phone when missing), joins the school teacher group
  for Teacher / School Manager and logs `ROLE_CHANGE`; roles are never removed (no schema change). Button "Thêm vai trò"
  on SCR-60 (System Admin: Teacher, Parent, School Manager) and in the account card of the teacher / parent detail pages
  (School Manager: Teacher, Parent; not on accounts with the School Manager role, where the card now says why). Fixes
  the gap "a teacher created or imported earlier could never become a parent". Tested on the local DB (20 checks).
  No new use case: "Thêm vai trò" is part of UC-99 Update Account Information. SRS: UC list (UC-95, UC-99), UC-95 step 2, SCR-60, SCR-61, permission matrix, GBR-01.
- **FE-13 accounts for the School Manager (23/11/2026, Linh, supervisor's request; business rules §3, permissions 1, 20, 24):**
  School Manager creates, imports and exports student, teacher and parent accounts with FE-13's API and pages
  (`/admin/accounts` routes opened to SM with the scope checked in `admin/scope.js`): buttons on the student and parent
  lists (FE-02 / FE-14: "Xuất tài khoản", "Nhập từ file", "Thêm"), "Thêm giáo viên" on the teacher list (FE-03 keeps
  UC-115 / UC-116); card "Tài khoản đăng nhập" (email / phone edit, reset, lock) on the student and parent detail pages,
  email / phone edit added to the teacher card (shared `AccountSecurityActions`). Export per account type (columns of
  its import template + class / children + account columns). Changes in other members' files are one import and one
  line each, plus the hints that said email / phone are System Admin only. No schema change. **Tell Anh and Dung.**
- **FE-13 menu "Quản lý tài khoản" (23/11/2026, Linh):** the four account pages (Học sinh, Giáo viên, Phụ huynh, Quản lý
  nhà trường) form their own menu group; "Tài khoản người dùng" (list of every account) removed, `/admin/accounts`
  redirects to `/admin/students`, the System Admin home. Fifth page "Quản trị hệ thống" (`/admin/system-admins`): System
  Admin accounts listed, edited, locked / unlocked and reset like the others (as in Google Workspace, Moodle), never
  created there (`npm run seed:admin`, business rules §3); locking one's own account stays refused.
- **FE-13 "Cài đặt hệ thống" without the attendance deadline (23/11/2026, Linh):** `attendance.edit_deadline_time`
  is hidden from UC-102 (not listed, not editable by System Admin). No DB change: the row stays and FE-12 still reads
  it. **Follow-up owed (Dung):** edit it on the School Manager's settings page (`/school-settings`).
- **FE-13 settings `timetable.class_periods_min` / `_max` dropped (23/11/2026, Linh):** added 22/11 and removed the next
  day. **DB: `patch_v0.3_class_periods_settings_remove.sql` (deletes the 2 rows) – run on the shared DB 23/11 by Linh.**
- **FE-13 System Admin profile pages (22/11/2026, Linh, `feature/fe-13-system-administration`, merged into `develop` 24/11;
  supervisor's request):** menu "Hồ sơ học sinh", "Hồ sơ giáo viên", "Hồ sơ phụ huynh", "Quản lý nhà trường"
  (`/admin/students|teachers|parents|school-managers`): the UC-97 list with the role fixed, "Thêm" (UC-95, role fixed,
  other combinable roles can be added) and "Nhập từ file" (UC-96, type fixed). "Tài khoản người dùng" keeps the list
  of every account without create / import. UC-99 widened: `PUT /admin/accounts/:id` (was `/identifiers`) changes the
  username and the fields of the import file only. No schema change; FE-02 / FE-03 / FE-14 code untouched. SRS
  (UC-95, 96, 99, SCR-59, 61, 62, 76) to update.

- **Deploy config merged into `develop` (23/11/2026, Quoc, `chore/deploy-config` by Anh, merge `544f60e`; client
  `npm run build` and server `npm test` (21/21) pass on `develop`):** target Vercel (client) + VPS with nginx and pm2
  (server) + Supabase (DB and Storage); guide in `DEPLOY.md` (Vietnamese). Client reads `VITE_API_URL` /
  `VITE_SOCKET_URL` at build time (`api/client.js`, `SocketContext.jsx`; empty or unset = same origin through the
  Vite proxy, so development is unchanged), `client/.env.example`, `client/vercel.json` (SPA rewrite to
  `index.html`). Server: `trust proxy` `true` → `1` (one nginx hop, so clients cannot forge `req.ip` in
  `activity_logs`, §13). No schema change.
  - **Owed in `DEPLOY.md` (Anh):** §3.1 / §3.3 / §4 still say "PHẢI SỬA CODE" and quote the old code, though this
    branch already made those changes; it says Node listens only on `127.0.0.1`, but `server.listen(env.port)` listens
    on every interface (safe while `ufw` keeps port 5000 closed; fix the sentence or bind to `127.0.0.1` in
    production). At deploy time, check the shared DB for old `/uploads/...` URLs, which break once files are served
    from Supabase only.
  - Still not merged (23/11): `feature/fe-08-school-feed` (`baaa3a5`, 19/11), `feature/fe-10-school-settings`
    (`d474b16`, 23/11), `feature/fe-13-system-administration` (`f32bfbe`, 23/11), `fix/fe-07-registration-list`
    (`d0db83b`, 21/11).

- **FE-12 prefill merged into `develop` (23/11/2026, Quoc, `feature/fe-12-attendance`, merge `23e4d9f`; build and
  `npm test` pass on `develop`):** a period
  not taken yet opens prefilled from the nearest earlier taken period of the same day and session (statuses and
  notes copied as they are); the period is taken only when its teacher saves it (business rules §12 point 3). Server:
  `getSheet` returns `prefill` (`attendance.service.js`, `MORNING_LAST_PERIOD` in `attendance.constants.js`); client:
  `AttendanceSheet.jsx` drafts from it and shows "Đã điền sẵn theo tiết …". No schema change, notifications
  unchanged. Tested on the local DB: 15 API steps (no prefill for the first period of a session, nearest earlier
  taken period wins, late / notes copied as is, still "not taken" and in the SM's list until saved, afternoon never
  copies the morning, notifications as before). Client build passes.

- **FE-11 no overall average and no ranking (23/11/2026, Linh, `feature/fe-11-grade-management`, merged into
  `develop` 23/11; supervisor's request; business rules §11):** Circular 22 has no average of all subjects and does not compare students, so
  `overallAverage` / `rankStudents` are gone; each student gets an academic level Tốt / Khá / Đạt / Chưa đạt per
  semester and year (`academicLevel`, Article 9, unit tested). SCR-47 shows a "Kết quả học tập" column / boxes instead
  of "ĐTB chung" and "Hạng"; SCR-48 Class Ranking and its menu item removed (`/grades/ranking` redirects). No schema
  change. **Open:** subjects assessed by comments (Đạt / Chưa đạt), conduct and the titles Học sinh Giỏi / Xuất sắc
  need schema changes – to agree with the lead. SRS: UC-88, UC-89, SCR-47, SCR-48 to update.
- **FE-03 / FE-07 / FE-10 clean-up (24/11/2026, Dung, `fix/fe-10-calendar-one-class`, PR #18, merged into `develop` 25/11, merge `1928cdb`):** class calendar
  (UC-76): a student sees their own class, no "Tất cả lớp" picker (teachers and parents keep it); always-shown
  reminder notes removed from Dung's pages (calendar, timetable views / editor, period times, school settings,
  extracurricular form and registration list, teacher list, teaching assignment); duplicates removed: the teacher
  schedule lookup on SCR-19 (same as the weekly schedule on Teacher Detail, UC-16; endpoint
  `GET /timetables/teachers/:teacherId/week` removed) and the version list inside the timetable editor (the history page
  UC-124 stays, linked from the editor). No schema change. **Closed 10/12/2026 (lead):** UC-125 marked removed in use-cases.md, its
  permissions.md row dropped; R2 / R3 to follow.
- **FE-10 automatic scheduling fix (25/11/2026, Dung, `fix/fe-10-auto-fixed-busy`, merged into `develop` 25/11, merge
  `e464504`; also removes the "Thông báo tự động" note from the class event form, SCR-40/42):** the HĐTN of the fixed cells
  (Chào cờ, Sinh hoạt lớp) no longer goes to a teacher who teaches a class outside the run at a fixed cell (found when
  re-taking the R3 screenshots: 12D1 got the teacher who has Chào cờ in 10A1, so its two fixed lessons could not be
  placed). Pre-check: teachers busy at a fixed cell are not counted for `FIXED_TEACHERS`; new blocking error
  `FIXED_TEACHER_BUSY` for a kept assignment. Solver unit tests added (`timetable.auto.solver.test.js`).
- **FE-10 School Manager settings (21/11/2026, Dung, `feature/fe-10-school-settings`, merged into `develop` 24/11):** new page
  "Cài đặt hệ thống" for the School Manager (`/school-settings`, menu "Quản trị hệ thống"; `GET` / `PUT
  /api/v1/school-settings`, module `server/src/modules/school-settings`). First group, moved from part "4. Giáo viên"
  of automatic scheduling (SCR-80): teacher norm, homeroom teacher norm, periods over the norm, periods a day.
  Automatic scheduling reads them on every run and apply (no longer in the request) and shows them read only; the
  busy teachers list stays on SCR-80. **DB: `patch_v0.3_school_settings.sql` (new table `school_settings`, 4 rows
  17 / 13 / 4 / 4) – approved by the lead, run on the shared DB 21/11 by Dung; 56 tables.** Schema file updated, so
  `scripts/dev-local-db.js` gets the table and its rows. Separate from `system_settings` (System Admin only, UC-102).
  **Owed:** UC / SCR id for the page (lead), use-cases.md / screens.md / permissions.md rows, SRS screen description.
- **Attendance deadline moved to the School Manager settings (24/11/2026, Dung, `feature/fe-10-school-settings`,
  not merged yet; PROPOSED):** "Giờ cuối giáo viên bộ môn được sửa điểm danh trong ngày" (`attendance.edit_deadline_time`,
  §12) is now edited by the School Manager in "Cài đặt hệ thống" (group "Điểm danh", time 12:00–23:59, default 23:59)
  instead of the System Admin. FE-12 `deadlineTime()` (`attendance.scope.js`, Quoc's module – one function changed)
  reads `school_settings` first, then the old `system_settings` row, then 23:59, so nothing changes before the patch.
  **DB: `patch_v0.3_school_settings_attendance.sql` (copies the value into `school_settings`, deletes the
  `system_settings` row so the SA screen stops showing it) – approved and run 27/11/2026, see the top entry.** Schema
  file updated.
  Open: the earliest time 12:00 is an assumption; the SA page label for the key (Linh, `SystemSettingsPage.jsx`) can be
  removed after the patch.
- **FE-10 automatic scheduling: draft edited by hand before "Áp dụng" (21/11/2026, Dung, same branch, not merged
  yet):** on SCR-80 the School Manager can move a lesson (click or drag onto another cell of the class = swap), put
  another subject in a cell or leave it empty, and change the teacher of a class and subject (qualified teachers
  only in the list). Every change is checked again by `POST /api/v1/timetables/auto/check` (nothing saved;
  `timetable.auto.review.js`): the same hard rules as `/auto/apply` (errors block "Áp dụng") and the soft rules S1–S9 /
  GAP (warnings with their weights), each with its cell, shown on the grids and in "Cần chú ý"; undo and "Về bản
  gốc". `/auto/run` also returns this review, the subjects of each class and when each teacher is busy (other classes
  / marked). **No schema change.** `/auto/apply` unchanged (still re-checks everything).
- **FE-04 / FE-06 follow-ups merged into `develop` (21/11/2026, Quoc, `feature/fe-05-group-feed`, merge `7eb509b`;
  client `npm run build` and server `npm test` (20/20) pass on `develop`):** six commits of Khanh, 20–21/11.
  - **FE-04 class types per grade only** (UC-26, SCR-70, business rules §4): no more "every grade" type, tab and
    option "Mọi khối" removed, `createTrack` / `updateTrack` need a grade (`MSG_TRACK_GRADE_REQUIRED`), "Thêm loại
    lớp" hidden once the selected school year has grades. **DB: `patch_v0.3_class_track_split_all_grades.sql`
    (data only) – run on the shared DB 20/11 by Khanh** (each old every-grade type split into one per grade, new
    ids 33–40, subjects copied, classes moved). Read-only check 21/11: no active type without a grade.
  - **FE-06 unread badge** on "Trò chuyện" in the menu (`GET /conversations/unread-count`, `useChatUnread.js`).
  - **FE-06 UC-132 Hide Conversation** (proposed by Khanh, approved by the lead 20/11; business rules §6): a member
    hides a 1-1 chat or a team from their own list until something new happens in it; class groups and the teacher
    group cannot be hidden. **DB: `patch_v0.3_conversation_hidden.sql` (`group_members.hidden_at TIMESTAMPTZ NULL`)
    – run on the shared DB 20/11 by Khanh;** read-only check 21/11: column there, **55 tables**. Schema file updated,
    so `scripts/dev-local-db.js` gets the column.
  - Follow-up on the small seed ("Khối A–D" with no grade): dropped, the small seed was deleted on 15/12/2026.
  - Not yet clicked through in a browser on `develop`. Still not merged: `feature/fe-08-school-feed` `baaa3a5` (see
    below).

- **FE-05 group feed comment likes and reports merged into `develop` (20/11/2026, Quoc,
  `feature/fe-05-group-feed`, merge `f55d990`; client `npm run build` and server `npm test` (20/20) pass on
  `develop`):** Khanh's 19/11 work (details under "Merged so far", 19/11 entry). **No schema change** (uses
  `comment_likes` / `comment_reports`, already on the shared DB). Comment-removed notifications go through Anh's
  `utils/commentReports.js` `notifyCommentRemoved`, which already writes `role_code` (FE-09), so it works on the
  shared DB. Shared code touched: `components/CommentThread.jsx` (hides "Báo cáo" only when a node has
  `canReport` false; FE-08 unchanged); business rules §5 and `permissions.md` updated. Use cases UC-129..UC-131 and
  screen SCR-84 "Báo cáo bình luận nhóm" (`groupfeed/GroupCommentReportsPage.jsx`) added by the lead 20/11. Not yet clicked through in a browser on
  `develop`. **Not merged yet:** `feature/fe-08-school-feed` has one new commit after its 18/11 merge (`baaa3a5`, Anh,
  19/11, "Bo lien ket phu huynh bang anh chi em" – removes linking a parent through a sibling), waiting for review.

- **FE-09 Notifications merged into `develop` (18/11/2026, Quoc, `feature/fe-09-notifications`, merge `fd1f42c`;
  build and `npm test` pass on `develop`):** UC-67..UC-69. **Everyone: pull `develop`** – since the patch, code
  without FE-09 cannot write notifications on the shared DB.
  - **DB: `patch_v0.3_notification_roles.sql` (approved by the lead 18/11) – run on the shared DB 18/11 by Quoc
    (481 old rows filled, none left without a role; PK, FK, index and trigger checked; a rolled-back insert sends no
    NOTIFY).** Adds
    `notification_recipients.role_code` (NOT NULL, FK roles, PK `(notification_id, user_id, role_code)`, old rows
    filled once by rule) and the statement trigger `trg_notification_recipients_notify` (`pg_notify` on commit).
    **Run it on the shared DB at the moment FE-09 is merged** – code without `role_code` can no longer write
    notifications afterwards; then everyone pulls `develop`. `scripts/dev-local-db.js` now applies it.
  - Server: `modules/notifications` (`/notifications`: list, unread count, read, read all, UC-68 `/sent`),
    `sockets/notificationListener.js` (LISTEN → `notification:new`), `notifications.jobs.js` (UC-69 hourly, env
    `REMINDER_JOB`), `config/db.js` exports `connectionConfig`, `config/env.js` `reminderJob`.
  - **Other members' code touched (one change each: the role of every recipient row; lead's OK 18/11):**
    `schoolposts.service.js` (Anh: `recipientsSql(..., { withRole })`), `utils/commentReports.js` (Anh: every role of
    the author but SA), `calendar.service.js` (Dung: `AUDIENCE_SQL` returns `role_code`; picked viewers get the roles
    they have in the class), `extracurricular.service.js` (Dung: PARENT / STUDENT), `maintenance.service.js` (Linh:
    one row per role), `accountControl.service.js` (Linh: SCHOOL_MANAGER). Mine: `auth.service.js`,
    `attendance.service.js`. Also (lead 18/11): `schoolposts.service.js` no longer notifies the author;
    `posts.service.js` (Khanh: calls in create / update / review – `notifyGroupPost` when a post comes onto the feed,
    `notifyPostPending` when it waits for approval, `notifyPostReviewed` on approve / reject) for the group feed
    notifications (`modules/notifications/groupPostNotifications.js`; new target types `POST_PENDING`, `POST_REVIEW`).
  - Client: bell in the top bar (`components/NotificationBell.jsx`), SCR-04 `/notifications`, UC-68
    `/notifications/sent` (teacher), menu "Thông báo" / "Thông báo đã gửi".
  - Tested on the local DB: 31 API steps (roles kept apart for a teacher who is also a parent, real-time push through
    LISTEN/NOTIFY, read per role, read all, reminder sent once, UC-68 list / detail / other teacher 404 / SM 403,
    deleted event hidden, maintenance per role). Server `npm test` and client `npm run build` pass. Not yet clicked
    through in a browser.

- **FE-12 Attendance merged into `develop` (18/11/2026, Quoc, `feature/fe-12-attendance`, merge `f90be11`; build and
  `npm test` pass on `develop`):** server
  `modules/attendance` mounted at `/attendances` (UC-90..UC-94: day view, sheet, save with the edit windows, history,
  class report + Excel, student / parent view, school statistics + periods not taken + Excel; personal ATTENDANCE
  notifications written straight into `notifications` + `notification_recipients`). Client `pages/attendance/`
  (SCR-56 / SCR-52 `/attendance`, SCR-53..55 `/attendance` for student / parent, SCR-51 `/attendance/stats`,
  `/attendance/students/:id`), menu section "Điểm danh", button "Điểm danh" in the teaching schedule lesson detail
  (Dung's SCR-57, one link). **No schema change.** Details agreed with the lead and the assumptions to confirm:
  business rules §12. Tested on the local DB: 63 API steps (scope, windows, deadline setting, homeroom switch, closed
  semester, SM entry of a missed period, notifications incl. a locked parent skipped, reports, statistics, exports);
  `npm test` and client `npm run build` pass. Not yet clicked through in a browser.
  Substitute check (local DB, 18/11): SM reassigns a (class, subject) for today only (UC-18) → its periods without
  attendance move to the new teacher, who can take them; the replaced teacher only views them (403
  `MSG_ATTENDANCE_VIEW_ONLY` on save); periods already taken stay with the teacher who took them (§10).
  Review 18/11 (lead): homeroom switch also ends with the school year; leave guard on the class attendance page;
  no stale-sheet check (§12 "Decided after the first review"). **Owed to FE-09:** a click on an ATTENDANCE
  notification (`target_type` ATTENDANCE, `target_id` = attendance_id, `student_id` set) must open `/attendance` on
  that child; no real-time push of attendance notifications yet.

- **Docs aligned with the code (18/11/2026, lead):** features already built without a use case got **UC-117..UC-128**
  (`use-cases.md`: switch role, post approval on/off, report / handle / like school post comments, period times,
  automatic scheduling, timetable history, teacher schedule lookup, manage / view school calendar, export grade book),
  pages without a screen number got **SCR-74..SCR-83** (`screens.md`; SCR-4 and SCR-51..56 marked planned until FE-09 /
  FE-12 are built) and `permissions.md` got the matching rows (notes 21–22). Existing UC / SCR numbers unchanged.
  Final reports R1–R7 due 26/11/2026; the drafts live on Drive (Project Reports), not in the repo.
- **20/11/2026 (lead):** the group feed comment likes and reports (FE-05, merged 19/11) got **UC-129..UC-131** and
  **SCR-84** Group Comment Reports; `permissions.md` rows reference them. Context diagram v2 drawn from the code
  (on Drive, folder Context Diagram).

Last updated: 18/11/2026 – three branches merged into `develop`, one merge each: FE-10 Schedule (Dung,
`feature/fe-10-class-calendar`: UC-70..UC-75 timetables, UC-76..UC-80 class calendar, school calendar, period times,
automatic scheduling, timetable history, teacher schedule lookup; it contains `feature/fe-10-timetable`, which needs no
merge of its own), FE-07 Extracurricular (Dung, UC-50..UC-57) and FE-08 follow-ups (Anh: comment likes, comment
reports, pin limit 3 for both feeds, attachment order and cover picture, drafts, closing item #3). Every feature
branch on the remote is now in `develop`. Patches `school_events`, `activity_title`, `attachment_order`,
`comment_likes`, `comment_reports` found on the shared DB (read-only check 18/11: **55 tables**). Build and
`npm test` pass after each merge.
Decided 18/11/2026 (lead, before FE-12): FE-12 Attendance is built before FE-09; why the homeroom teacher keeps
excused ↔ unexcused until the semester closes, and attendance notifications (student + parents, one per period,
on the first non-present take and every status change) – business rules §9 / §12. School feed (lead, 18/11): ANNOUNCEMENT shown
as "Bài đăng", two tabs Bài đăng / Tin tức without "Tất cả" (§8), and a post opens in a pop-up (OK for Anh's
`feature/fe-08-school-feed`, which already has the pop-up and the longer card text). **Owed:** the two tabs and the
"Bài đăng" wording on top of Anh's branch once it is merged (Quoc's first version was taken out of the FE-12 branch to
avoid a second pop-up); whether "Hiển thị thêm" shows the whole post or Anh's 1,000 characters + "Đọc toàn bài" is
still to settle with Anh.
Also 18/11, **merged into `develop`** (Anh, `feature/fe-08-school-feed`, merge `7b8a420`): the school feed follows the FE-05 group feed where
both use the shared `components/feed/` – post pop-up, longer card text from UC-58, shared `FeedKind` /
`FeedConfirmDialog` / `excerptOf`, label colour fix for both feeds. No schema change. The pop-up was
OK'd by the lead 18/11 (the SCR-05 page stays for notifications and old links); details under "Merged so far" and "Follow-ups owed".
Before: 17/11/2026 – FE-11 Grade Management (It3, Linh) merged into `develop` (UC-81..UC-89, no schema
change) and FE-13 follow-ups merged (setting `chat.delete_for_everyone_minutes` checked 1–1440, `utils/excel.js`
shared helpers, new Teachers / School Managers join the TEACHER_SCHOOL group). Linh's FE-11 assumptions accepted by
the lead and written into business rules §11 (rounding per Circular 22, students / parents see finalized books only,
export, multi-subject copy, `grade_components` hard delete §14); TEACHER_SCHOOL auto-join in §4.
Before: 11/11/2026 – FE-05 Group Feed, FE-08 School Feed, FE-14 Parent Management and the shared storage merged
(one merge of `feature/fe-05-group-feed`); FE-03 additions merged (UC-114..UC-116, assignments by date range); patches
`department_subjects`, `school_post_roles`, `attachment_storage` on the shared DB; videos 1–50 MB (lead, §13).
51 tables in `develop` (53 on the shared DB with FE-10), 116 use cases, 73 screens. It2 left: FE-10 timetable (Dung).
Notes from the FE-05 branch (Khanh, 11/11): FE-05 Group Feed started on `feature/fe-05-group-feed`, FE-08 branch merged into it to
reuse `feedInteractions.js` / `CommentThread.jsx`; lead agreed the FE-05 post-state rules, business rules §5:
rejected / hidden / unhide / edit back to pending / max 5 pins / approval switch / no SM approval in classes / 5,000
characters). FE-05 server done (`modules/posts`, UC-36..UC-46 + `PUT /groups/:groupId/post-approval`, signals
`post:changed` / `post:comment` / `post:comment-deleted` / `feed:settings`; new shared `utils/requestParsers.js`),
tested on the local DB. FE-05 client done: `pages/groupfeed/` (SCR-35 feed with tabs Bảng tin / Bài của tôi /
Chờ duyệt / Đã ẩn, SCR-36/38 one form, SCR-37 detail, mobile layout), approval switch on SCR-21 (`canSetApproval` on
GET /groups/:id). Two backward-compatible additions in FE-08 shared client code (Anh to confirm): `useLike(..., requests)`
and `CommentThread canWrite` (read-only comments). Not yet clicked through in a browser. Note: `dev-local-db.js` cannot start from a folder whose path has
accents (initdb fails on "Đồ Án"); copy `server/` + `database/` to an ASCII path to run it.
Before: 07/11/2026 (FE-06 Messaging merged with UC-110..UC-113, patch run on the shared DB; FE-13 departments
merged (It1 item #2 done); lead accepted Khanh's FE-06 decisions and assumptions (business rules §6) and the 1–1440
min range of `chat.delete_for_everyone_minutes`;
It2: Anh FE-08 + FE-14, Khanh FE-05 + FE-06).

- **Shared DB (Supabase):** schema v0.3 + `patch_v0.3_password_reset_requests.sql` (27/10) +
  `patch_v0.3_users_address.sql` (28/10: `users.address` added, `parents.address` dropped) +
  `patch_v0.3_reset_request_password.sql` (31/10: `password_reset_requests.temp_password_enc`) +
  `patch_v0.3_reset_cooldown_codes.sql` (01/11: reset cooldown setting, GV / HS codes padded to 4 digits) +
  `patch_v0.3_reset_request_delivery.sql` (01/11: `password_reset_requests.delivery`) +
  `patch_v0.3_departments.sql` (FE-03, already run before review; kept by the lead 02/11: table `departments`) +
  `patch_v0.3_class_track_grade.sql` (FE-04, run by Khanh 02/11 before approval; accepted 03/11:
  `class_tracks.grade_level_id`) +
  `patch_v0.3_message_actions.sql` (FE-06, run by Khanh 07/11 after the lead's OK: reply, delete, reactions) +
  `patch_v0.3_department_subjects.sql` (FE-03, run by Dung 11/11 after the lead's OK: table `department_subjects`
  with the starting list, business rules §4) +
  `patch_v0.3_school_post_roles.sql` (FE-08, Anh: column `school_posts.target_roles`) +
  `patch_v0.3_attachment_storage.sql` (storage, Anh: `attachments.storage_key` / `bucket` + check). Both checked on the
  shared DB by the lead 11/11 +
  `patch_v0.3_timetables.sql` (FE-10, run by Dung 11/11 after the lead's OK: tables `timetables` – version of a class
  timetable with its date range – and `timetable_entries` – weekly pattern). **53 tables** (with FE-10 merged;
  54 with the proposed `patch_v0.3_school_events.sql`).
  **+ `patch_v0.3_team_leader_system_messages.sql` (FE-04 / FE-06, run by Khanh 15/11 after the lead's OK):**
  `groups.leader_id` (the 5 active teams got their leader) and `messages.message_type` / `system_event` /
  `target_user_id` with two checks. **Code on `feature/fe-05-group-feed` needs it; branches without that code are
  not affected** (new columns only, with defaults).
  **+ found on the shared DB 18/11 (read-only check by the lead; the code merged 18/11 needs them):**
  `patch_v0.3_school_events.sql` (FE-10: table `school_events`), `patch_v0.3_activity_title.sql` (FE-07:
  `extracurricular_events.title`), `patch_v0.3_attachment_order.sql` (FE-08: `attachments.sort_order`),
  `patch_v0.3_comment_likes.sql` (FE-08: `post_likes.comment_id` + target check), `patch_v0.3_comment_reports.sql`
  (FE-08: table `comment_reports`). **55 tables** on the shared DB.
- **Sample data added to the shared DB (03/11, Anh, accepted by the lead 03/11), through the app API (UC-96, UC-14, UC-28),
  no SQL:** 90 student accounts `HS7001..HS7090` (no class yet), 90 parent accounts with phones
  `0977000001..0977000090` (all with `must_change_password`), 65 links (HS7001–7020 two parents, HS7021–7045 one,
  HS7046–7090 none; parents `0977000066..0977000090` not linked), 6 empty classes of 2027-2028 with their groups
  (10A1, 10A2, 10D1, 11A1, 11C1, 12A1). Accounts are never deleted (business rules §3): to remove the set, lock them
  or ask the lead; ids are in Anh's manifest file.
- **develop:**
  - FE-01 complete for It1 (merged 01/11): UC-01..UC-06, UC-107 Update Address, UC-108 Update Occupation,
    UC-109 View Child Profile, password reset request with sign-in name + full name check; forced password change
    after a temporary password asks only for the new password (01/11); the requests page lists emailed resets too
    ("sent by email" / "to hand over", 01/11).
  - FE-13 (Linh) merged 01/11 with the team lead's decisions applied: automatic reset from a request (email or
    SA / SM read the password), cooldown setting, role-based usernames, HS / GV + 4-digit codes, phone format,
    no SA creation from screens, settings ranges, UC numbers fixed. UC-95..UC-103 built; "View Activity Log"
    removed (log kept in the DB only).
  - FE-03 (Dung) merged 03/11: UC-15..UC-19 (teacher list / detail / update with the departments list, homeroom
    assignment, teaching assignment), all server code in `server/src/modules/teacher/`
    (`/teachers`, `/homeroom-assignments`, `/teaching-assignments`). Stray files removed at merge time.
  - FE-04 (Khanh) merged 03/11: UC-20..UC-35 (school years and semesters with reopen, subjects, class types per
    grade, create / import classes for students not in a class the previous year, groups, members, nickname, teams
    with leave), `syncClassTeachers` in `server/src/modules/classes/classGroups.js` (tested by the lead in a
    rolled-back transaction), all FE-04 screen numbers per `screens.md`.
  - FE-02 (Anh) merged 03/11: UC-07..UC-14 (student list / detail / update with address, transfer with reopening
    of an old enrollment, promotion with the next-year / grade / 45 / ended-year checks, parent links, UC-14 import),
    finished by the lead (see "FE-02 (Anh)" below). No schema change.
  - FE-13 (Linh) commit "select a specialized department/team" merged 07/11 (create / import accounts pick a
    department, `admin/departments.js`).
  - FE-03 additions (Dung) merged 11/11: UC-114 Manage Departments, UC-115 Export Teacher List, UC-116 Import
    Teachers, UC-18 teaching assignments by date range, teacher list / detail fixes (details in "FE-03 additions" below).
  - FE-06 (Khanh) merged 07/11: UC-47 Chat in Group, UC-48 View Conversation List, UC-49 Send Private Message,
    UC-110..UC-113 message actions, UC-35 teacher teams; module `server/src/modules/conversations/`, screens in
    `client/src/pages/chat/`. Needs `patch_v0.3_message_actions.sql` (run on the shared DB 07/11).
  - FE-05 Group Feed (Khanh), FE-08 School Feed + FE-14 Parent Management + shared storage (Anh) merged 11/11, all
    through `feature/fe-05-group-feed` (it contains `feature/fe-08-school-feed`, `feature/fe-14-parent-management`
    and `feature/storage-supabase`). Details below.
  - FE-11 Grade Management (Linh, It3) merged 17/11: UC-81..UC-89, module `server/src/modules/grades/` (mounted at
    `/grades`, unit tests with `npm test` in `server/`), screens in `client/src/pages/grades/` (SCR-25, SCR-44,
    SCR-47, SCR-48, SCR-68). Extras: grade book export to Excel, UC-82 copy to several subjects. No schema change.
  - FE-13 follow-ups (Linh) merged 17/11: `chat.delete_for_everyone_minutes` in the settings `RULES` (1–1440) and on
    the settings screen; account import / export use the shared `utils/excel.js` (`loadTemplateSheet`,
    `templateHeaderKey`, `workbookBuffer`); new Teacher / School Manager accounts join the TEACHER_SCHOOL group
    (`server/src/modules/admin/schoolGroup.js`, also used by UC-116).
  - FE-10 Schedule (Dung) merged 18/11 (`feature/fe-10-class-calendar`, contains `feature/fe-10-timetable`): module
    `server/src/modules/timetables/` and `calendar/`, screens SCR-27 / SCR-19 / SCR-39..42, school calendar
    `/school-events`, teacher schedule lookup for the School Manager. Also touches FE-03 (search for teachers on the
    teaching assignment screen, "Tra lịch dạy giáo viên" button). Sample files `sample_auto_schedule.sql`,
    `sample_grade_11_12.sql`, `sample_fill_assignments.sql`, `sample_school_events.sql` (demo only).
  - FE-07 Extracurricular (Dung) merged 18/11: UC-50..UC-57, `/extracurricular-events`, `pages/extracurricular/`, an
    activity card in the class feed (3 small FE-05 hooks in `posts.service.js`). Sample `sample_fe07_activities.sql`.
  - FE-08 follow-ups (Anh) merged 18/11: comment likes, comment reports (`/comment-reports`, menu "Báo cáo bình
    luận"), pin limit 3 (FE-05 too), attachment order and cover picture (`AttachmentPicker`, `setAttachmentOrder`),
    school post drafts, long posts cut with FE-05's `excerptOf`, closing item #3.
  - **18/11 (Anh, merged 18/11 `7b8a420`): school feed in line with the group feed** (only what both feeds share; nothing
    of FE-05's approval / hiding / "Bài của tôi", and nothing of FE-08 removed). Tested on the local DB with headless
    Chrome (1440 / 768 / 390 px), FE-05 and FE-06 checked again; `npm run build` passes.
    - Shared `components/feed/` (only additions, plus one colour fix): `excerptOf` moved here from
      `groupFeedShared.jsx`; `openOnClick` ignores a click that ends a text selection (FE-05's check); `FeedKind` (the
      frame of FE-05's `PostKind`, words passed in); `FeedConfirmDialog` (copy of FE-05's, plus `aria-describedby`);
      `FeedPostDialog` + `FeedPostDialogClose` (the shell of FE-05's `PostDialog`; Esc inside a nested dialog only
      closes that dialog); CSS `.feed-text` / `.feed-more` (FE-05's `.gf-more`; on a phone a 44px tap height without
      moving the text) and `.feed-post-dialog*` (copy of `.gf-post-dialog*`).
    - **Label colour fix (changes FE-05 too):** `.feed-kind` lost to `.label-upper` (styles.css is bundled after
      feed.css), so "THÔNG BÁO", "BÀI VIẾT" and "ĐÃ GHIM" were grey; now `.label-upper.feed-kind` is ink. The
      pending / rejected / hidden / news colours are unchanged. Also the label in FE-05's post form preview.
    - UC-58 `contentPreview`: the first **1,000** characters **with line breaks** (was 300, white space collapsed) +
      `contentTruncated`. "Hiển thị thêm" now opens up to 1,000 characters, then "Đọc toàn bài". ASSUMPTION: not the
      whole post as FE-05 (school posts have no length limit). Page of 10 long posts: 7.7 kB → 15.4 kB; short posts
      unchanged. The "Có nội dung mới" signature does not include the content, so it needs no change.
    - Post pop-up: a card opens the post over the feed (`?post=<id>` next to `q` / `tab` / `page`; Back closes it, a
      copied link opens it). `SchoolPostDetail.jsx` (content) is shared by the pop-up and the SCR-05 page
      (`SchoolPostDetailPage.jsx`, kept for notifications and old links). Room `schoolpost:<id>` joined while the
      pop-up is open; delete closes it; edit comes back to it; not found shows inside it. ASSUMPTION: the list is read
      again once when the pop-up closes (not after every like). A post saved on SCR-31 still opens on the SCR-05 page.
    - FE-08 own CSS now: search, pin colour and limit, news padding, the card text's white space, the audience line.
      `.sf-more` / `.sf-text` and the page's own `DeleteDialog` removed. Cards have `aria-label`.
  - **FE-05 attachments (12/11, Khanh; merged with `feature/fe-05-group-feed`).** Group posts take files like
    school posts: upload target `post` (folder `posts/`), `POST /groups/:groupId/posts` and `PATCH /posts/:postId`
    accept `attachments` (and `removeAttachmentIds` on edit), `GET /posts/attachment-limits`, posts carry
    `attachmentCount` / `firstImageUrl` in lists and `attachments` in the detail; deleting a post soft deletes its
    files; a change of files is an edit (§5: may go back to PENDING). ASSUMPTION: at most 10 files per post, as FE-08.
    New shared helpers in `utils/attachments.js` (`summarizeAttachments`, `readUploadedFiles`, `changeAttachments`:
    the FE-08 logic its comment proposed to share; FE-08 code untouched, Anh may switch to them) and
    `utils/requestParsers.js` (`uploadedFiles`, `idList`). Client: FE-08 `AttachmentPicker` / `AttachmentList` on
    SCR-36/38 and SCR-37, first picture + file count on SCR-35. Tested on the local DB with local storage (24 steps +
    the FE-05 suite); the browser → Supabase upload itself was not run (shared bucket).
    Also: **draft of a new group post** (client only, `pages/groupfeed/postDraft.js`): text + uploaded files saved in
    the browser's localStorage per account and group while typing, restored when the form opens again, removed when
    the post is sent or "Huỷ" → "Bỏ bản nháp"; the feed's composer says "Tiếp tục bản nháp". ASSUMPTION: kept 30 days.
    No schema change; a draft does not follow the user to another device.
  - **FE-06 chat attachments (12/11, Khanh; merged with `feature/fe-05-group-feed`).** Upload target `message`
    (folder `messages/<groupId>/`, only that chat's files accepted); `POST /conversations/:groupId/messages` takes
    `attachments`; a message may be files only (`messages.content` NULL, as the schema says); every message carries
    `attachments` (one query per page, links signed for one hour), quotes and the conversation list carry
    `attachmentCount`; a message deleted for everyone hides its files (§6). `GET /conversations/attachment-limits`.
    ASSUMPTION: at most 10 files per message. New shared helper `listAttachmentsOf` in `utils/attachments.js`. Client:
    📎 button and picture paste in the composer (FE-08 upload queue), files in the bubble (`pages/chat/MessageFiles.jsx`),
    expired links re-read per message; `ChatThread` is now keyed by group (a new chat starts with an empty composer).
    Tested on the local DB with local storage (17 steps + the FE-05 suites).
  - **14/11 (Khanh, not committed yet): one look for both feeds.** New shared `client/src/components/feed/`
    (`Feed.jsx`: FeedTabs, FeedSkeleton, FeedEmpty, FeedError, FeedPager, FeedCardImage, FeedPanel, NewContentPill,
    useNewContent, openOnClick; `feed.css`: `.feed-*` cards, tabs, side panels, states, pager, reading canvas
    `.feed-article*`), values taken from the FE-08 screens. FE-08 `SchoolFeedPage` / `SchoolPostDetailPage` now use it
    (same look; their CSS keeps only search, pin colour, news padding and the audience line) – checked by Anh 18/11:
    true until 17/11, then the long-post rules copied `.gf-more`; cleaned up 18/11 (see the 18/11 entry above).
    FE-05 rebuilt on it: cards with a kind line (Bài viết / Đã ghim / Chờ duyệt / Đã bị từ chối / Đã ẩn + left bar),
    pager (10 per page), "Có nội dung mới — Tải lại" pill, right column "Bài đã ghim" + "Duyệt bài" (15/11: the
    "Bài đã ghim" panel was dropped – pinned posts already lead the feed with the "Đã ghim" kind line – so the right
    column keeps only "Duyệt bài"); SCR-37 as the
    school reading canvas with the actions at the top; SCR-36/38 in the school form shell (`SchoolPostForm.css`
    `.spf-*`) with a live preview; confirm dialogs in the `.sf-dialog` style.
  - **14/11 (Khanh, not committed yet): FE-05 pop-up and long posts.** A click on a card opens the post in a pop-up
    over the feed (`PostDialog.jsx`, address `?post=<id>`: Back closes it, a copied link opens it); the SCR-37 page
    stays for old links (both show `PostDetail.jsx`). Editing from the pop-up comes back to it. Cards cut posts after
    about 280 characters or 6 lines with "Hiển thị thêm" / "Ẩn bớt".
  - **15/11 (Khanh): team leader and system lines** (lead OK; business-rules §4 / §6, UC-35, permissions). Server:
    `groups/teamEvents.js` (system lines, leader hand-over when the system takes the leader out, real-time
    `message:new` / `group:changed` / `group:removed`), `teams.service.js` (leader on create, "đã tạo nhóm" line,
    `POST /groups/:id/leave { newLeaderId }` with 409 `MSG_TEAM_LEADER_MUST_TRANSFER`, `PUT /groups/:id/leader`,
    `PATCH /groups/:id` rename), chat API returns `type` / `event` / `targetName`, system lines cannot be answered /
    reacted to / deleted. `syncClassTeachers` (FE-04) and the transfer in `students.service.js` (**FE-02, Anh: one
    call added**) write "không còn trong nhóm" lines and hand the leadership over. Client: `groups/TeamActions.jsx`
    (rename, hand over, leave with the new-leader picker) on SCR-21 and in the chat header "⋮", "Trưởng nhóm" chip,
    system lines centred in the chat. Tested on the local DB (25 steps + the chat / feed suites).
  - **17/11 (Khanh): chat sending, drafts, connection** (business-rules §6 "Sending, drafts, connection"). Server:
    `clientMessageId` (no second copy when sent again; works without the column until the patch runs), NFC text,
    `GET /conversations/:id/messages?after=<id>`, `conversations/chatSignals.js` (`signalWhenSaved`: group:removed /
    group:changed / `chat:access-changed`, sent once the caller's transaction is saved) used by `syncClassTeachers`
    (class groups) and `teamEvents.afterRemovedFromTeams` (team lines and removals now in real time, the FE-02 call
    unchanged). Client: outbox with "Đang gửi…" / "Thử lại" / "Sửa" / "Xoá", ordered send queue, 15 s / 20 s
    timeouts (`NETWORK_TIMEOUT`), per-chat drafts (`chat/chatDraft.js`, "Bản nháp:" in the list), connection bar and
    catch-up on every socket `connect` (`useSocketStatus`), "↓ n tin nhắn mới", read only when the end is on screen.
    **DB: `patch_v0.3_message_client_id.sql` approved by the lead and run on the shared DB 17/11 (column + unique
    index checked; old messages keep NULL).** Tested on the
    local DB (17 new steps, with and without the column, + the del / act / files / team suites).
  - **17/11 (Khanh): group members** (business-rules §4, permissions, UC-32 / UC-33; Khanh's decision). Class groups:
    nobody removes anyone (403 `MSG_GROUP_MEMBER_CLASS_FIXED`), only the School Manager adds missing people of the
    class (the homeroom teacher no longer adds or removes). Teams: the leader adds (same class / teachers, active, up to
    50) and removes members through the same routes (`/groups/:id/candidates`, `POST|DELETE /groups/:id/members`),
    system lines `MEMBER_ADDED` / `MEMBER_KICKED`, real time (group:changed / group:removed). New flags
    `canAddMembers` / `canRemoveMembers`; adding and removing on the Members tab (SCR-22). No schema change. Tested on the
    local DB (28 steps + the team / chat suites).
  - **19/11 (Khanh; merged into `develop` 20/11, merge `f55d990`): group feed comment likes and reports, as the
    school feed** (business-rules §5, permissions;
    Khanh's decision). Server (FE-05, with Anh's shared `utils/feedInteractions.js` / `utils/commentReports.js`, no
    schema change): `PUT|DELETE /posts/:postId/comments/:commentId/like`, `POST …/report` (not the moderator: 403
    `MSG_MODERATOR_CANNOT_REPORT`; the moderator's own comments cannot be reported: 403 `MSG_CANNOT_REPORT_MODERATOR`, node
    `canReport` false, CommentThread hides the button – opt-in, FE-08 unchanged), comment list with `likeCount` / `likedByMe` / `reportedByMe`, `post.can.report`,
    deleting from the thread closes pending reports, `GET /group-comment-reports` + `PATCH …/:commentId { action }`
    (homeroom teacher: their class GENERAL feeds of open years; School Manager: the teacher group; `moderates` false
    for others), author notified on delete (`notifyCommentRemoved`, opens the post pop-up). Client: CommentThread gets
    `like` / `report`, new page `groupfeed/GroupCommentReportsPage.jsx` (same screen as FE-08's, menu "Báo cáo bình
    luận nhóm", teachers and School Manager). Tested on the local DB (33 steps + FE-05 suite + npm test).
  - **17/11 (Anh; merged into `develop` 18/11): comment reports** (FE-08 first, shared
    core for FE-05). Agreed before building: comments are still only deleted, never hidden (§5); the author of a
    deleted comment gets a notification written straight into `notifications` + `notification_recipients` (§9, FE-09
    not built yet); nobody learns who reported (no API returns a reporter's id or name, not even to the School Manager).
    - **DB: `patch_v0.3_comment_reports.sql` – found on the shared DB 18/11 (read-only check).** Table
      `comment_reports` (52 tables): `comment_id`, `reported_by`, `reason` (INAPPROPRIATE_LANGUAGE / HARASSMENT / SPAM /
      FALSE_INFORMATION / OTHER), `note` (≤ 500, needed for OTHER), `status` PENDING / RESOLVED / DISMISSED,
      `resolved_by` / `resolved_at`, `deleted_at`, UNIQUE `(comment_id, reported_by)`, RLS on. Tied to the comment, not
      the post, so FE-05 needs no schema change. Schema file updated. Runs twice without error.
    - Shared core `server/src/utils/commentReports.js` (data only, no permission check, like `feedInteractions.js`):
      `parseReportInput`, `reportComment`, `withReportedByMe`, `findReportedComment`, `listReports` (one item per
      comment with the report count, reasons, notes and the post; `source` SCHOOL_POST / GROUP_POST / ALL, `groupIds`
      required for group comments), `countPendingReports`, `resolvePendingReports`, `resolveReport` (DELETE = soft
      delete + every pending report RESOLVED, DISMISS = DISMISSED), `notifyCommentRemoved`.
    - FE-08 endpoints: `POST /school-posts/:id/comments/:commentId/report` (Teacher / Student / Parent within the
      post's audience, else 404; own comment 400 `MSG_CANNOT_REPORT_OWN_COMMENT`; deleted comment 404; reporting again
      200 and nothing changes; School Manager 403 – they delete directly, UC-66). `GET /comment-reports` and
      `PATCH /comment-reports/:commentId { action }`: School Manager only, **school post comments only** (§1: a group
      comment is 404 and never listed); a second decision 409 `MSG_REPORT_ALREADY_HANDLED`. DELETE sends the author a
      personal notification (`type` SCHOOL_POST, target the post, `is_personal` TRUE, names nobody) after COMMIT, plus
      `schoolpost:comment-deleted`. UC-66 delete now also closes the comment's pending reports.
    - Client: "Báo cáo" / "Đã báo cáo" in `CommentThread` only when the page passes `api.report` (FE-08 passes it except
      for a School Manager; FE-05 does not, so its threads are unchanged); dialog with reason + note. New screen
      `/comment-reports` (`pages/schoolfeed/CommentReportsPage.jsx`, menu "Báo cáo bình luận", School Manager only):
      tabs Chờ xử lý / Đã xoá bình luận / Đã bỏ qua, pager, "Xoá bình luận" with confirmation, "Bỏ qua".
    - Tested on the local DB: 64 API steps (permissions, audience 404, own comment, UNIQUE, three reporters → one item,
      delete / dismiss / notification text, group comment hidden from the School Manager, FE-08 / FE-05 / FE-06
      regressions) and 27 browser steps at 1440 / 768 / 390 px; `npm run build` passes.
    - Waiting for the lead: screen number (proposed **SCR-74 "Báo cáo bình luận"**), wording for business rules
      §5 / §8 / §9, the three new error codes (list below).
- **Not merged yet:** nothing (18/11: every feature branch on the remote is in `develop`).
  - FE-14 Parent Management (Anh, It2) – merged 11/11: UC-104 parent list, UC-105 parent detail with the linked
    children, UC-106 update profile (`fullName`, `occupation`, `address` only; login identifiers are not touched).
    Server `server/src/modules/parents/` (`GET /parents`, `GET /parents/:parentId`, `PATCH /parents/:parentId`,
    School Manager only). The UC-13 screen now uses `GET /parents`; the temporary `GET /students/parents/lookup`
    and `lookupParentByPhone` were removed 17/11 (closing item #3, merged 18/11).
  - FE-08 School Feed (Anh, It2) – merged 11/11: UC-58..UC-66 (all 9 UC), screens SCR-02 School Feed, SCR-05
    School Post Detail, SCR-31 Create School Post, SCR-06 Update School Post. The school feed is the home screen
    (`HOME_BY_ROLE`) and the first menu item of every role except System Admin. Layout per Stitch: three tabs
    Tất cả / Thông báo / Tin tức (changed 18/11 by the lead: two tabs Bài đăng / Tin tức, business rules §8); the "Lịch sắp tới của trường" column shows the FE-10 school calendar (Dung, 13/11).
    Comments are a tree (top-level newest first, replies oldest first; `utils/feedInteractions.js`
    `listComments`, shared with FE-05). Attachments: built 11/11 on the shared storage layer (Supabase Storage, UC-60..UC-62).
  - FE-08 real time (approved by the lead 09/11): room `schoolpost:<id>` (client sends `schoolpost:join` /
    `schoolpost:leave`, checked with UC-59's rule), events `schoolpost:comment` and `schoolpost:comment-deleted`
    (to the room) and `schoolpost:changed` (to `user:<id>` of every reader). Signals carry ids only; the client
    reloads through the API. No event for likes. Sent after COMMIT. Khanh's chat part of `sockets/index.js` is
    unchanged.
  - FE-08 role audience (approved by the lead 09/11): `school_posts.target_roles` (STUDENT / PARENT / TEACHER),
    multiplied with the grade / class targets; NULL = every role. In the code, the homeroom teacher of a targeted
    class or grade always gets the post (`homeroomMatchSql`, marked "Decision 2" in `schoolposts.service.js`). Needs `patch_v0.3_school_post_roles.sql` (run on the shared DB, see above).
- **FE-03 review (02/11):** endpoints work and the client builds. Lead decisions: keep the `departments` table;
  Dung's assumptions became business rules §4 "Teachers" (homeroom max 1 class per year, no new assignment for a
  locked teacher, assignments never back-dated, at least one subject per teacher, no empty pair while lessons
  remain); screen numbers are fixed by the lead after all It1 branches are merged.
- **FE-04 review (03/11):** lead decisions written into business rules §4 (school years, subjects, class types per
  grade with `grade_level_id`, every weight 1, classes max 45 students, UC-28 adds students without a class,
  nickname, teams: members picked at creation, anyone can leave, no admin; semester reopen; homeroom removes
  students / parents only; class group membership follows the class) and in UC-21 / UC-26 / UC-28 / UC-35.
- **FE-02 review (03/11):** UC-07..UC-13 built, UC-14 missing (built afterwards, see "Follow-ups owed"). Lead decisions in business rules §4 ("Who puts a
  student in a class", "Students") and §16 (search, name order): promotion is the only way for previous-year
  students, transfer same year and grade, create class / import only for students with no enrollment the previous
  year, no "drop out" use case (lock the account), SM edits a student's address, Anh's assumptions accepted, anyone
  coming back to a group gets the old row back. Shared accent-insensitive search `server/src/utils/search.js` (from
  Dung's helpers; FE-13 account list and FE-03 teacher list use it, 03/11).
- **FE-06 decision (04/11, changed the same day by Khanh; accepted by the lead 07/11):** business rules §4 are back to
  "anyone coming back sees the whole history", feed and chat; the earlier version (a member coming back sees only
  new messages) is dropped. Still in §6: a first-time member sees the chat only from when they joined. The chat counts
  from the earliest `joined_at` of all the person's rows in the group, because UC-32 adds someone back with a new
  row while FE-02 / FE-04 reopen the old one. `joined_at` is no longer reset, so FE-02 `joinClassGroups` needs no
  change. The group feed (FE-05) always shows its whole history.
- **Teacher teams (lead OK 05/11, Khanh; UC-35, business rules §4):** a teacher creates a team with no class from the
  teachers of the teacher group (filter by department). No schema change (`groups.class_id` is already nullable).
  `POST /groups/teams` takes `source: 'TEACHER_SCHOOL'`; `GET /groups` adds `teacherTeams`. Listed under "Toàn trường".
- **FE-06 message actions (lead OK 07/11, Khanh):** UC-110 Reply, UC-111 React, UC-112 Insert Emoji, UC-113 Delete
  Message (for everyone within `chat.delete_for_everyone_minutes`, default 15, or for me), business rules §4, §6,
  merged 07/11. Patch `database/patch_v0.3_message_actions.sql` (50 tables) ran on the shared DB 07/11.
  113 use cases. Moderator removal of other people's messages: not built (Khanh 07/11). Setting range 1–1440 min
  agreed by the lead 07/11 (business rules §13); the settings screen part is Linh's (see "Follow-ups owed").
  Chat screens show nobody's phone or email (Khanh 07/11, accepted by the lead 07/11).
- **FE-06 assumptions accepted by the lead 07/11 (Khanh, 04/11; now business rules §6, still marked
  `// ASSUMPTION:` in `server/src/modules/conversations/`):** Q1 two people no longer in reach (transfer, promotion, assignment ended):
  the old 1-1 chat stays readable, sending is closed (`MSG_DIRECT_OUT_OF_SCOPE`); Q2 locked accounts are not listed
  and cannot be written to (`MSG_DIRECT_LOCKED`), old chats stay readable; Q5 a message has at most 2000 characters;
  Q6 1-1 chats show full names, never the class nickname; Q7 who one may write to follows the active role; Q9 a
  teacher may also write to the teacher group members (teachers, School Managers); Q10 a 1-1 chat is listed under
  every role of its two members (not System Admin), sending is checked with the active role. Also: a 1-1
  chat is not listed for anyone until it has a message (Khanh, 05/11); Q3 (no `CHAT` notifications until FE-09) stays
  as proposed; Q4: messages cannot be edited, deleting follows UC-113 (lead OK 07/11). A student who transfers back
  to a class does not rejoin its teams
  automatically (only GENERAL + STUDENT), so the old team's chat stays closed to them; they can create a new team.
- **Numbering changes (01/11):** UC-104 View Activity Log and SCR-64 Activity Log removed; UC-105..UC-110 became
  UC-104..UC-109 and SCR-65..SCR-71 became SCR-64..SCR-70; then SCR-71 Password Reset Requests (FE-13) was added.
  109 use cases, 71 screens.
- **Use cases added after the plan:** UC-107 Update Address (User, 28/10), UC-108 Update Occupation (Parent, 29/10),
  UC-109 View Child Profile (Parent, 01/11), all FE-01 (Quoc, It1).
- **Closing It1 (lead, 04/11/2026).** Every It1 use case is on `develop` (FE-01, FE-02, FE-03, FE-04, FE-13) once
  `fix/it1-follow-ups` is merged. It1 is closed when the items below are done; they run alongside It2.

  | # | Work left from It1 | Owner | When |
  |---|---|---|---|
  | 1 | Merge `fix/it1-follow-ups` (FE-03 group sync, FE-03 screen numbers – details below) | Quoc | 04/11 |
  | 2 | FE-13 departments: create / import pick from the `departments` list (details below) | Linh | **done**, merged 07/11 (the follow-up patch is still open) |
  | 3 | Replace the temporary `GET /students/parents/lookup` with FE-14 UC-104 | Anh | **done**, merged 18/11: SCR-13 uses `GET /parents` since 11/11; route, `lookupParent`, `findParentByPhone` and the client's `lookupParentByPhone` removed, no error code left unused |
  | 4 | Shared Excel reading `utils/excel.js` for UC-96 / UC-14 / UC-27 (It2 clean-up, after the features merge) | Linh | It2 clean-up |
  | 5 | Decide: who adds a new department (SQL only today, or a screen for SM / SA) | Quoc | **decided 07/11**: School Manager, Departments screen (UC-114, FE-03, merged 11/11) |
  | 6 | Decide: the empty test school years on the shared DB (2025-2026, 2028-2029, 2030-2031; no classes; `school_years` has no `deleted_at`) – keep or remove | Quoc | 07/11 |
  | 7 | Decide: daily job to sync class groups when an assignment ends later (see "Open" below; proposal: FE-09, It3) | Quoc | before It3 |

- **FE-03 additions (Dung, 07/11, agreed with the lead; merged into `develop` 11/11):** UC-114 Manage Departments (`/departments`, SCR-72), UC-115 Export Teacher List
  (`GET /teachers/export`), UC-116 Import Teachers (`/teachers/import…`, SCR-73, reuses FE-13's
  `accountImport.service.js`), teaching assignments with start and end dates and history by range (UC-18,
  `GET /teaching-assignments?from=&to=`, `PUT` body `{ startDate, endDate }`; `date` is still read as the start).
  Rules in business rules §4 "Teachers". Touches FE-13 files (Linh, please review): `admin/departments.js`
  (department names compared with FE-03's `departmentKey`, so "Tổ Toán - Tin" typed with "-" matches "Tổ Toán – Tin")
  and `pages/admin/ImportAccountsPage.jsx` (optional `config` prop; System Admin page unchanged).
- **FE-10 class calendar (Dung, It3, started 10/11; merged 18/11):** server done in `server/src/modules/calendar/` (`/class-events`:
  list by range, detail, options, people of a class, create / update / delete; rules and ASSUMPTIONS in business rules
  §10). No schema change (tables already in v0.3). Screens SCR-39..42 built from the Stitch export 11/11 (`/calendar`, `/calendar/events/new`, `/calendar/events/:id`, `…/edit`, menu "Lịch lớp"). The 1-day reminder
  is `sendClassEventReminders()` (`calendar.reminders.js`): **FE-09 (Quoc) – please call it from the UC-69 job**.
  FE-07 (built on the FE-05 class feed) merged 18/11.
- **Follow-ups owed:**
  - **Linh – R3 / R4 after the FE-11 change (lead's review 23/11/2026):** 16 items (UC-89 / SCR-48 still listed,
    SCR-47 fields, UC-85 postconditions, GBR-31, new GBR-43, R4 package table and IV.4, one code comment) in
    `docs/report-fixes-fe11-linh.md`. Edit the Drive copies in "Nháp"; tick the items when done.
  - FE-08 school feed sync (18/11, Anh): pop-up **OK'd by the lead and merged**. Still owed on top of it (Quoc or
    Anh): two tabs Bài đăng / Tin tức without "Tất cả" and "Bài đăng" instead of "Thông báo" for ANNOUNCEMENT (§8);
    to settle with Anh: "Hiển thị thêm" = whole post or 1,000 characters + "Đọc toàn bài".
  - FE-05 (Khanh), after the FE-08 sync is merged – move to the shared `components/feed/` (no rush, nothing breaks
    meanwhile):
    - **Bug:** in `PostDialog`, Esc in the "Xoá bài?" / "Ẩn bài?" confirmation closes the pop-up too (its `onCancel`
      does not check `e.target === e.currentTarget`). Using `FeedPostDialog` fixes it.
    - `.gf-more` / `.gf-text` → `.feed-more` / `.feed-text` (note: `.gf-more` on a phone is 40px high, the shared
      one 44px).
    - Import `excerptOf` from `components/feed/Feed.jsx` and delete it from `groupFeedShared.jsx`.
    - `PostDialog` on `FeedPostDialog` + `FeedPostDialogClose`, then delete `.gf-post-dialog*` (keep the "⋮" menu
      rules of the pop-up in `GroupFeed.css`).
    - `PostKind` on `FeedKind`; `FeedConfirmDialog` from `Feed.jsx` with `quoteClassName="gf-dialog-quote"`.
    - Optional: the card click with the shared `openOnClick` (it now has the text-selection check).
  - After the 18/11 merges (lead): `client/src/messages.js` declares `MSG_INVALID_INPUT` and `MSG_SEMESTER_NOT_FOUND`
    twice (already on `develop` before 18/11; the second one wins) – keep one text each. Delete the remote branch
    `feature/fe-10-timetable` (fully inside `feature/fe-10-class-calendar`). Record who ran the five patches found on
    the shared DB 18/11.
  - FE-10 (Dung, It2): the timetable uses the date ranges of `teaching_assignments` – a period's teacher is the one
    whose assignment covers that date (no substitute teaching outside an assignment).
  - FE-13 (Linh): pull `develop` and continue from it; do not run SQL patches on the shared DB before the lead
    approves them.
  - **Done, merged 17/11.** FE-13 (Linh), after FE-06 (owed since 07/11): the setting `chat.delete_for_everyone_minutes` is listed on the
    settings screen with its English description and no check. (1) `server/src/modules/admin/settings.service.js`:
    add `'chat.delete_for_everyone_minutes': { type: 'int', min: 1, max: 1440 }` to `RULES` (business rules §13).
    (2) `client/src/pages/admin/SystemSettingsPage.jsx`: add it to `META` (group "Tin nhắn", label "Thời gian được thu
    hồi tin nhắn với mọi người", unit "phút"). Test on the local DB: set 1, send a message, after 1 minute "delete for
    everyone" is refused (`MSG_DELETE_EXPIRED`); 0, 2000 and "abc" are refused; a `SETTING_CHANGE` row is logged;
    `npm run build` passes. FE-06 already reads the value on every request (falls back to 15 if it is not a number).
  - FE-06 (Khanh), owed since the 07/11 merge: (1) chat attachments (business rules §5: images / files ≤ 10 MB,
    video ≤ 50 MB) are not built yet; they come with the upload code shared with FE-05 (see the FE-05 / FE-08 note
    at the top). (2) The `// ASSUMPTION:` comments in `server/src/modules/conversations/` still say "until the lead
    decides" / "to be confirmed"; reword them as accepted 07/11 (business rules §6).
  - FE-02 (Anh) – merged 03/11. The lead's list was done on the branch, all tested on the throw-away local DB
    (`dev-local-db.js`), nothing written to the shared DB:
    - Done: `develop` merged in. UC-09 edits the address (`users.address`, max 500, cleared when empty, as UC-107).
      Parent lookup uses `utils/phone.js`; the student list search uses `utils/search.js`; unaccent fallback and
      `database/2026-10-26_enable_unaccent.sql` deleted, root `package-lock.json` deleted. Class groups: coming back
      reopens the latest old row (`joinClassGroups`, used by UC-10 / UC-11 / UC-13 / UC-14). UC / SCR references
      fixed (UC-104 / UC-105, SCR-11). Promotion screen and Student List class filter use FE-04's `GET /school-years`
      and `GET /classes`; the temporary `GET /students/promote/options` is removed (the temporary parent lookup
      `GET /students/parents/lookup` stays until FE-14 UC-104 exists). Test students of `dev-local-db.js` now use
      `HS` + 4 digits (`HS9003..HS9017`).
    - Done: UC-14 Import Parent–Student Links. Server `students/parentLinkImport.service.js`:
      `GET /students/parent-links/template`, `POST /students/parent-links/preview`, `POST /students/parent-links/import`
      (School Manager only); preview and import check the same file with the same function, import locks the
      students and saves every valid row in one transaction. One link path with UC-13: `saveParentLinks` in
      `students.service.js` (it does not check the limits; UC-13 checks one link, UC-14 the whole file in row order).
      Client: page `/students/parent-links/import` (SCR-07 button), same wizard as FE-13's Import Accounts, plus a
      confirmation dialog and the student / parent names on every row.
    - Tests passed: every UC-14 case of the lead's list (valid file, mixed file, unknown code / phone, phone of a
      non-parent account, wrong relationship, link exists, third parent, same pair twice, `+84 905 000 041`, no
      valid row, 501 rows, file not from the template), plus preview = import row by row, cumulative 2-parent count,
      preview writes nothing, rollback on a forced error, old group rows reopened, UC-13 unchanged, 403 for teacher /
      student / parent / SA and 401 without a token. UC-09 address set / cleared; parent lookup `+84…`, `0905.000.041`
      found, 11 digits invalid; "bao" finds "Bảo", "%" matches only a literal %. Client: `npm run build` passes; UI
      checked at 1440 / 768 / 390 px.
    - Lead decisions on Anh's questions (03/11), done by the lead on the branch:
      - Sample data on the shared DB accepted (see "Sample data" above).
      - Transfer back to a class already studied in that year **reopens the old enrollment** (`STUDYING`, `left_at`
        cleared, its grades and attendance come back); `UNIQUE (student_id, class_id)` stays, no schema change;
        `MSG_CLASS_ALREADY_ENROLLED` removed. The transfer screen lets such a class be picked ("đã từng học").
      - Now enforced (business rules §4): UC-11 only from the school year right before the destination
        (`MSG_NOT_NEXT_SCHOOL_YEAR`), destination not ended (`MSG_SCHOOL_YEAR_ENDED`), next or same grade
        (`SKIP_GRADE_NOT_ALLOWED`, per student), target class max 45 (`MSG_CLASS_FULL`, whole call refused); UC-10
        refuses an ended year and a full class. FE-04's `lockOpenYear`, `MAX_CLASS_SIZE` and `previousYearSql` are
        reused.
      - FE-02 error codes moved into `client/src/messages.js`; the pages keep only texts that depend on the screen
        (`MSG_INVALID_PARAM`, `WARN_*`, UC-14 row texts). The link page's phone check is `0` + 9 digits like
        `utils/phone.js`.
      - UC-14 `// ASSUMPTION:`s accepted. Moving UC-96's file reading into `utils/excel.js` waits until the It2
        clean-up (shared code is merged after the features are on `develop`).
      - Tested by the lead on the shared DB inside rolled-back transactions (nothing kept): transfer A → B → A
        reopens the same enrollment and its group rows, one `STUDYING` row; full class and ended year refused for
        UC-10 / UC-11; UC-11 from a year that is not the one right before refused; 10 → 11 and 10 → 10 promoted,
        10 → 12 skipped; plus the API checks (401 / 403, list search, parent lookup, UC-14 template / preview,
        link path). `npm run build` passes.
    - Left after the merge: FE-14 (Anh) replaces the temporary `GET /students/parents/lookup` with UC-104 (done
      17/11, closing item #3); the `utils/excel.js` clean-up with FE-13 in It2 (done, merged 17/11).
  - FE-14 (Anh, It2 since 03/11): uses UC-104..UC-106; a parent's address is `users.address`, occupation stays
    `parents.occupation`.
  - FE-08 / FE-14 (Anh), owed since 09/11 (both merged 11/11):
    - Done 17/11, merged 18/11 (closing item #3): the temporary `GET /students/parents/lookup` (`students.routes.js`,
      `lookupParent` in `students.controller.js`, `findParentByPhone` in `students.service.js`) and the client's
      `lookupParentByPhone` removed. Tested on the local DB: the old route gives 404; SCR-13 phone lookup through
      `GET /parents` (10 digits, +84, dots) still shows the parent's name before linking; UC-12 / UC-13 / UC-14 and
      FE-14 unchanged (regression suite 215/215); `npm run build` passes.
    - Error codes not in `client/src/messages.js` yet, waiting for the lead's OK (checked in the code 09/11; the
      pages keep their own texts meanwhile):
      - FE-08: `MSG_AUDIENCE_REQUIRED`, `MSG_CANNOT_PIN_NEWS`, `MSG_CANNOT_REACT_NEWS`, `MSG_CANNOT_COMMENT_NEWS`,
        `MSG_SCHOOL_POST_NOT_FOUND`, `MSG_GRADE_NOT_FOUND`, `MSG_COMMENT_NOT_FOUND`, `MSG_INVALID_PARENT_COMMENT`,
        `MSG_PARENT_COMMENT_DELETED`, `MSG_FIELD_NOT_EDITABLE`, `MSG_NO_FIELDS_TO_UPDATE`; comment reports (17/11):
        `MSG_CANNOT_REPORT_OWN_COMMENT`, `MSG_REPORT_ALREADY_HANDLED`, `MSG_REPORT_NOT_FOUND`.
      - FE-14: `MSG_FIELD_NOT_EDITABLE`, `MSG_NO_FIELDS_TO_UPDATE` (also thrown by FE-02 UC-09).
      - `MSG_INVALID_PARAM` (both) stays a screen text, as for FE-02.
    - `CLAUDE.md` says to push with ``io.to(`group:${id}`)``, but `sockets/index.js` has no `group:<id>` room: only
      `user:<id>` (joined automatically) and, since FE-08, `schoolpost:<id>` (joined by the client).
    - Import cycle `sockets/index.js` ↔ `schoolposts.service.js` (the socket imports `assertCanSeeSchoolPost`, the
      service imports `emitToUsers` / `emitToSchoolPost`). It works (both are only used at run time), but Khanh
      should know before adding top-level code to `sockets/index.js`.
    - It2 clean-up (with closing item #4): `TARGETABLE_ROLES` is declared twice (`schoolposts.service.js` and
      `client/src/pages/schoolfeed/schoolFeedShared.jsx`); `client/src/pages/schoolfeed/leaveGuard.jsx` is a copy of
      the `useLeaveGuard` in `pages/students/UpdateStudentPage.jsx`; the query checks `optionalString`,
      `optionalInt`, `optionalEnum`, `rejectUnknownKeys` are copied from `students.controller.js` into
      `parents.controller.js`.
    - Khanh (FE-05) can pull from `feature/fe-08-school-feed`: `server/src/utils/feedInteractions.js` (likes and
      comment tree rows) and `client/src/components/CommentThread.jsx` (+ `.css`; gets its API calls and live
      signals as props).
  - FE-05 (Khanh), after the comment reports are merged (17/11, optional until the lead decides): group comment
    reports with `utils/commentReports.js` (how-to in its header comment): report route checked with the §5 rules,
    a queue for the homeroom teacher / group moderator with `source: 'GROUP_POST'` and **their own `groupIds`**, call
    `resolvePendingReports` after a comment is deleted from the thread, pass `api.report` to `CommentThread`.
  - Done by the lead 04/11 (branch `fix/it1-follow-ups`):
    - Group sync for FE-03 saves: `homeroom.service.js` (UC-19) and `teaching.service.js` (UC-18) call
      `syncClassTeachers(conn, classId)` for every class they change, in the same transaction, after saving.
      Tested through the API on the shared DB inside a rolled-back transaction: new homeroom joins the 3 groups
      (one row each, also when already a subject teacher there); previous homeroom leaves STUDENT + PARENT and keeps
      GENERAL while still teaching; new subject teacher joins GENERAL only; a refused save (409) changes no group.
    - FE-03 screen numbers follow `screens.md`: SCR-14 Teacher List, SCR-15 Teacher Detail, SCR-17 Update Teacher,
      SCR-18 Homeroom Assignment, SCR-19 Teaching Assignment (comments and screen badges only).
  - Open (lead to decide): a teacher whose assignment ends on a later date stays in GENERAL after that date until
    the class is synced again (no daily job); an assignment starting later counts from the day it is saved (rule:
    "current or future assignment"). Option: a daily job in FE-09 (It3) that calls `syncClassTeachers` for classes
    whose assignments ended yesterday.
  - FE-13 (Linh) – departments (closing item #2) – **done, merged 07/11** (`server/src/modules/admin/departments.js`
    reuses `findActiveDepartments`; SA reads the list with `GET /admin/accounts/department-options`). Still open: the
    patch in the last point below. The original task:
    Before, UC-17 (FE-03) picked the department from the `departments`
    list, but account create (UC-96 single) and import (UC-96 / UC-97 file) still take free text into
    `teachers.department` (only max 100 is checked), so one department can be spelled several ways and is then missing
    from the UC-17 list. On the shared DB 04/11: one teacher has "Toán - Tin", which is not in the list.
    - Server: account create accepts only a department of the list or none (by id, or by name compared ignoring case
      and accents); the import marks a row whose department is not in the list as an error (new row code, Vietnamese
      text in `messages.js`). Store the list's spelling.
    - A read endpoint for System Admin in the admin module (`GET /teachers/department-options` is School Manager only);
      reuse FE-03's `findActiveDepartments` (`teacher.queries.js`), do not copy the SQL.
    - Client: the "Tổ chuyên môn" field of Create Account becomes a select; the import template help lists the
      departments.
    - Tests: create with a listed department / none / an unknown one; import with "to toan – khoa hoc tu nhien"
      (matched), "Toán - Tin" (row refused); SA can read the list, SM / teacher cannot use the admin endpoint.
    - Then a patch (lead approves before it runs): fix the names not in the list (e.g. "Toán - Tin") and add the
      foreign key / `department_id`. Do not run SQL on the shared DB before the lead approves.

## Iteration 1 (19/10 – 30/10/2026)

### Quoc: FE-01 Personal Account (9 UC)

Also: seed data for the shared DB (school year, semesters, subjects, classes, sample accounts).

| ID | Use case | Actor |
|---|---|---|
| UC-01 | Sign In | User |
| UC-02 | Reset Forgotten Password | User, Email Service |
| UC-03 | Sign Out | User |
| UC-04 | View Profile | User |
| UC-05 | Change Password | User |
| UC-06 | Change Avatar | User |
| UC-107 | Update Address | User |
| UC-108 | Update Occupation | Parent |
| UC-109 | View Child Profile | Parent |

### Anh: FE-02 Student Management (8 UC)

| ID | Use case | Actor |
|---|---|---|
| UC-07 | View Student List | School Manager |
| UC-08 | View Student Detail | School Manager |
| UC-09 | Update Student | School Manager |
| UC-10 | Transfer Student | School Manager |
| UC-11 | Promote Students | School Manager |
| UC-12 | View Student's Parents | School Manager |
| UC-13 | Link / Unlink Parent–Student | School Manager |
| UC-14 | Import Parent–Student Links | School Manager |

### Dung: FE-03 Teacher Management (5 UC)

| ID | Use case | Actor |
|---|---|---|
| UC-15 | View Teacher List | School Manager |
| UC-16 | View Teacher Detail | School Manager |
| UC-17 | Update Teacher | School Manager |
| UC-18 | Assign Teaching Classes & Subjects | School Manager |
| UC-19 | Assign Homeroom Teacher | School Manager |

### Khanh: FE-04 Class & Group Management (16 UC)

| ID | Use case | Actor |
|---|---|---|
| UC-20 | Manage School Years | School Manager |
| UC-21 | Manage Semesters | School Manager |
| UC-22 | View Subject List | School Manager |
| UC-23 | View Subject Detail | School Manager |
| UC-24 | Create Subject | School Manager |
| UC-25 | Update Subject | School Manager |
| UC-26 | Manage Class Types | School Manager |
| UC-27 | Import Class List | School Manager |
| UC-28 | Create Class Group | School Manager |
| UC-29 | View Group List | Teacher, Student, Parent, School Manager |
| UC-30 | View Group Detail | Teacher, Student, Parent, School Manager |
| UC-31 | View Group Members | Teacher, Student, Parent, School Manager |
| UC-32 | Add Group Member | School Manager, Homeroom Teacher |
| UC-33 | Remove Group Member | School Manager, Homeroom Teacher |
| UC-34 | Set Student Nickname | Homeroom Teacher |
| UC-35 | Create Team Chat | Teacher, Student, Parent |

### Linh: FE-13 System Administration (9 UC)

| ID | Use case | Actor |
|---|---|---|
| UC-95 | Create Account | System Admin |
| UC-96 | Import Accounts | System Admin |
| UC-97 | View Account List | System Admin |
| UC-98 | Export Account List | System Admin |
| UC-99 | Update Login Identifiers | System Admin |
| UC-100 | Reset Password | System Admin, School Manager |
| UC-101 | Lock / Unlock Account | System Admin, School Manager |
| UC-102 | Configure System Settings | System Admin |
| UC-103 | Post Maintenance Announcement | System Admin |

## Iteration 2 (02/11 – 13/11/2026)

### Anh: FE-08 School Feed (9 UC)

Built separately from FE-05; shared feed code is merged after both are on `develop`.

| ID | Use case | Actor |
|---|---|---|
| UC-58 | View School Feed & News | Teacher, Student, Parent, School Manager |
| UC-59 | View School Post Detail | Teacher, Student, Parent, School Manager |
| UC-60 | Create School Post | School Manager |
| UC-61 | Update School Post | School Manager |
| UC-62 | Delete School Post | School Manager |
| UC-63 | Pin / Unpin School Post | School Manager |
| UC-64 | React to School Post | Teacher, Student, Parent, School Manager |
| UC-65 | Comment on School Post | Teacher, Student, Parent, School Manager |
| UC-66 | Delete School Post Comment | School Manager |

### Anh: FE-14 Parent Management (3 UC)

Reuses FE-02 parent–student linking (UC-12..14), do not duplicate it. Start after FE-02 is merged.

| ID | Use case | Actor |
|---|---|---|
| UC-104 | View Parent List | School Manager |
| UC-105 | View Parent Detail | School Manager |
| UC-106 | Update Parent Information | School Manager |

### Khanh: FE-05 Group Feed (11 UC)

Built separately from FE-08; shared feed code is merged after both are on `develop`.

| ID | Use case | Actor |
|---|---|---|
| UC-36 | View Group Feed | Teacher, Student, Parent, School Manager (teacher group) |
| UC-37 | View Post Detail | Teacher, Student, Parent, School Manager (teacher group) |
| UC-38 | Create Post | Teacher, Student, Parent, School Manager (teacher group) |
| UC-39 | Edit Own Post | Teacher, Student, Parent, School Manager (teacher group) |
| UC-40 | Delete Own Post | Teacher, Student, Parent, School Manager (teacher group) |
| UC-41 | Comment on Post | Teacher, Student, Parent, School Manager (teacher group) |
| UC-42 | Delete Comment | Teacher, Student, Parent, School Manager |
| UC-43 | React to Post | Teacher, Student, Parent, School Manager (teacher group) |
| UC-44 | Pin / Unpin Post | Homeroom Teacher (class), School Manager (teacher group) |
| UC-45 | Hide Post / Delete Comment | Homeroom Teacher (class), School Manager (teacher group) |
| UC-46 | Approve / Reject Post | Homeroom Teacher (class), School Manager (teacher group) |

### Khanh: FE-06 Messaging (7 UC)

Moved from It2 to It3 on 20/10, back to It2 for Khanh on 03/11 (builds on the FE-04 groups, teams and chat shell).

| ID | Use case | Actor |
|---|---|---|
| UC-47 | Chat in Group | Teacher, Student, Parent, School Manager (teacher group) |
| UC-48 | View Conversation List | Teacher, Student, Parent, School Manager |
| UC-49 | Send Private Message | Teacher, Student, Parent, School Manager (teacher group) |
| UC-110 | Reply to Message | Teacher, Student, Parent, School Manager (teacher group) |
| UC-111 | React to Message | Teacher, Student, Parent, School Manager (teacher group) |
| UC-112 | Insert Emoji | Teacher, Student, Parent, School Manager (teacher group) |
| UC-113 | Delete Message | Teacher, Student, Parent, School Manager (teacher group) |

### Dung: FE-10 Schedule Management (6 UC)

Timetable part only (UC-70..75).

| ID | Use case | Actor |
|---|---|---|
| UC-70 | View Timetable Management | School Manager |
| UC-71 | Create Class Timetable | School Manager |
| UC-72 | Import Class Timetable | School Manager |
| UC-73 | Update Class Timetable | School Manager |
| UC-74 | View Class Timetable | Teacher, Student, Parent |
| UC-75 | View Teaching Schedule | Teacher |

### Linh: Testing and integration of It1 + It2 features.

### Quoc: Review.

## Iteration 3 (16/11 – 25/11/2026)

### Dung: FE-10 Schedule Management (5 UC)

Class calendar (UC-76..80) + job: class event reminder 1 day before. Moved from It2 on 20/10.

| ID | Use case | Actor |
|---|---|---|
| UC-76 | View Class Calendar | Teacher, Student, Parent |
| UC-77 | View Calendar Event Detail | Teacher, Student, Parent |
| UC-78 | Create Calendar Event | Teacher |
| UC-79 | Update Calendar Event | Teacher (event creator) |
| UC-80 | Delete Calendar Event | Teacher (event creator) |

Added 13/11/2026 at Dung's request (no UC ids yet – the lead decides; business rules §10):
- **Period times** (School Manager): start of each session + one period length, breaks unchanged – `/timetables/period-times`.
- **Automatic scheduling** (17/11, School Manager): "Xếp tự động" on SCR-27 – teaching assignment + timetable of a
  semester as a draft, applied with the SCR-19 / UC-71 code (business rules §10). Sample data: sample_auto_schedule.sql (grade 10) and
  sample_grade_11_12.sql (grades 11 and 12, 17/11), sample_fill_assignments.sql (18/11: fills the missing teaching
  assignments of the current year so every teacher has classes; then "Chỉ xếp tiết" per grade makes the timetables).
- **Timetable history** (17/11, School Manager): "Lịch sử" per class on SCR-27 – every saved timetable kept (old ones
  soft-deleted, never edited), what replaced what, periods held, CSV export. No schema change (business rules §10).
- **School calendar** (School Manager manages, everyone reads): `/school-events`, the "Lịch sắp tới của trường" column
  of the school feed and the class calendar. Needs `patch_v0.3_school_events.sql` (found on the shared DB 18/11).

### Dung: FE-07 Extracurricular Event Management (8 UC)

| ID | Use case | Actor |
|---|---|---|
| UC-50 | Create Event | Homeroom Teacher |
| UC-51 | Update Event | Homeroom Teacher |
| UC-52 | Cancel Event | Homeroom Teacher |
| UC-53 | View Event Detail | Homeroom Teacher, Student, Parent |
| UC-54 | Register Child for Event | Parent |
| UC-55 | Cancel Child Registration | Parent |
| UC-56 | View Registration List | Homeroom Teacher |
| UC-57 | Export Registration List | Homeroom Teacher |

Status: merged into `develop` 18/11 (built by Dung from 12/11 on `feature/fe-07-extracurricular`) – module
`server/src/modules/extracurricular/` (`/api/v1/extracurricular-events`), client `client/src/pages/extracurricular/`
(menu "Ngoại khoá"; SCR-66 form with live preview, SCR-67 registration list from Stitch; detail page for UC-53).
`database/patch_v0.3_activity_title.sql` (new column `extracurricular_events.title`, found on the shared DB 18/11) – until it
runs, the API answers 503 `MSG_ACTIVITY_NOT_READY` and the feed works as before. Rules and ASSUMPTIONs: business
rules §7 "As built". Follow-ups: FE-09 (Quoc) calls `sendActivityDeadlineReminders()` from the UC-69 job; FE-05
(Khanh) – `posts.service.js` now adds `activity` to posts and refuses edit / delete of an activity's post (3 small
hooks, marked FE-07).

### Quoc: FE-09 Notifications (3 UC)

| ID | Use case | Actor |
|---|---|---|
| UC-67 | View Notifications | User |
| UC-68 | View Notification Read Status | Teacher |
| UC-69 | Send Event Reminders | Scheduler |

### Quoc: FE-12 Attendance Management (5 UC)

| ID | Use case | Actor |
|---|---|---|
| UC-90 | Take Attendance | Teacher |
| UC-91 | Edit Attendance | Homeroom Teacher, School Manager |
| UC-92 | View Student Attendance | Student, Parent |
| UC-93 | View Class Attendance | Teacher |
| UC-94 | View School Attendance Statistics | School Manager |

### Linh: FE-11 Grade Management (9 UC)

| ID | Use case | Actor |
|---|---|---|
| UC-81 | Configure Grade Structure | School Manager |
| UC-82 | Copy Grade Structure | School Manager |
| UC-83 | Enter Grades | Teacher |
| UC-84 | Import Grades | Teacher |
| UC-85 | Finalize Grades | Teacher |
| UC-86 | Unlock Grades | School Manager |
| UC-87 | View Grade Change History | School Manager |
| UC-88 | View Grades | Teacher, Student, Parent, School Manager |
| UC-89 | View Class Ranking | Teacher, Student, Parent, School Manager |

Total: 113 use cases.
