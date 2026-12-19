# EduConnect – guide for AI coding agents

EduConnect is a web app for **one Vietnamese high school** (capstone project SEP490-G39). Official project title
(use it verbatim on slides, reports and diagrams, never a paraphrase): **"EduConnect – A Web-based Community and
Communication Platform for High Schools"**. Team: Quoc (lead), Anh, Dung, Khanh, Linh. **UI text is Vietnamese** (full
diacritics, calm tone, no exclamation marks – see the Stitch "Ink & Paper" design). Code, comments and API messages
stay in English; the client maps each API error `code` to Vietnamese in `client/src/messages.js`.

## Read before coding
1. `docs/business-rules.md` – **all agreed business rules**. They override any "usual" assumption. Never invent a
   rule; if something is not covered, stop and ask.
2. `docs/use-cases.md` – the use cases (UC-01..UC-145, UC-89 and UC-125 removed) by feature. Reference UC IDs in code comments and PRs.
3. `docs/permissions.md` – who can do what, per role. Enforce it on the **server**.
4. `docs/screens.md` – the screens (SCR-1..SCR-95, SCR-48 removed).
5. `database/educonnect_schema_v0.3.sql` – the database (64 tables, PostgreSQL). Comments in the file explain each
   rule. **Sample data: only the full data of `server/scripts/seed-full`** (see "Local database" below).
6. `docs/iteration-plan.md` – who builds what, and its **Current status** section (what is merged, which DB patches
   ran, follow-ups owed). Read it first; update it whenever something is merged, patched or decided.

## Stack and commands
- `server/`: Node.js ≥ 20, Express 5 (ES modules), `pg` (node-postgres, hand-written SQL, **no ORM**), JWT, Socket.io.
  - `npm run dev` (port 5000, `node --watch`), `npm run db:check`, `npm run seed:admin -- <user> "<name>" <password>`
- `client/`: React 19 + Vite + React Router 7 + axios. `npm run dev` (port 5173, proxies `/api` and `/socket.io`).
- Database: PostgreSQL 17 on Supabase (shared, via the Session pooler with SSL; time zone Asia/Ho_Chi_Minh). The app
  only talks to the DB through the Node server; RLS is on with no policies, so Supabase's REST API sees nothing.
  Config in `server/.env` (see `.env.example`). **Never print, log, commit or hard-code secrets** (`.env`, `*.pem`,
  passwords, JWT secret).

## Server structure (follow the `modules/auth` example)
```
server/src/
  config/      env.js (reads .env), db.js (pool, withTransaction)
  middlewares/ auth.js (requireAuth, requireRole), errorHandler.js
  utils/       AppError.js, settings.js (system_settings), activityLog.js
  modules/<feature>/  <feature>.routes.js -> .controller.js -> .service.js   (SQL lives in the service)
  sockets/     index.js (Socket.io, JWT auth, room "user:<id>")
  routes.js    mounts every module under /api/v1 (lists the owner of each FE)
```
- REST under `/api/v1`, plural nouns (`/students`, `/classes/:id/members`). JSON in camelCase; DB columns snake_case
  (alias in SQL **with double quotes**: `full_name AS "fullName"` – unquoted names are lower-cased by PostgreSQL).
- Errors: `throw badRequest('MSGxx', 'Message')` etc. from `utils/AppError.js`; response shape is always
  `{ code, message, details? }`. Express 5 forwards errors from async handlers – no try/catch needed in routes.
- Validate input in the controller/service before touching the DB; use `$1, $2…` placeholders only (no string-built
  SQL). `const { rows } = await pool.query(sql, params)`; new ids with `INSERT … RETURNING <id>`.
- Values from `db.js`: BIGINT ids and `COUNT(*)` are numbers; DATE / TIMESTAMPTZ are strings in Vietnam time
  (`"2026-10-21"`, `"2026-10-21 08:30:00+07"`); NUMERIC stays a string. Duplicate key error code: `23505`.
- Several writes that must succeed together (e.g. grade + grade history, post + attachments) → `withTransaction`.
- Log important actions with `logActivity` (list in business-rules §13).
- Push real-time events with `io.to(\`user:${id}\`)` / `io.to(\`group:${id}\`)`.

## Rules that are easy to get wrong
- **Soft delete everywhere**: no `DELETE` on business tables; `UPDATE ... SET deleted_at = NOW()`; every `SELECT`
  adds `deleted_at IS NULL`. Hard delete only: `post_likes`, `message_reactions`, `class_event_viewers`, `teacher_subjects`, `department_subjects`, `user_roles`,
  `timetable_slots` without attendance when a timetable range is regenerated (FE-10),
  `student_parents`, expired OTPs, `track_subjects` (subject removed from a class type before grades exist),
  `grade_components` (replaced while the grade structure has no grades),
  `school_post_grade_targets` / `school_post_class_targets` (audience of a school post replaced when it is edited).
- **Permissions use the active role** (`req.user.activeRole`), plus data scope: "homeroom teacher" = the teacher in
  `classes.homeroom_teacher_id`; teachers only see classes in their `teaching_assignments`; parents only their linked
  children (`student_parents`); students only themselves. `ProtectedRoute` on the client is only for navigation.
- System Admin never sees content (feeds, chats, grades, school posts). School Manager never sees class feeds/chats –
  except, deliberately, through a report or a violation (the reported message alone; 6 + 6 messages around it only
  with a reason, logged – never more; one piece of hidden content, logged): business-rules §17 (moderation,
  `modules/moderation`).
- Class events (FE-10) and extracurricular activities (FE-07) are different things and different tables.
- Grades: one row per score (`attempt_no`), averages computed not stored, finalized grade books are read only until
  SM unlocks, every change goes to `grade_histories`.
- Attendance: edit windows (23:59 same day / homeroom excused↔unexcused until semester closed / SM after) and every
  action goes to `attendance_histories`.
- Notifications: one `notifications` row + one `notification_recipients` row per recipient.
- Times: store with `NOW()`; compare times in SQL, not in JS (`NOW() + make_interval(mins => $1::int)`,
  `INTERVAL '1 day'`, `CURRENT_DATE`).

## Client conventions
- Call the API only through `src/api/client.js` (adds the token, normalises errors to `{ code, message }`).
- Auth state and role switching: `src/context/AuthContext.jsx` (`useAuth()`).
- One folder per feature under `src/pages/<feature>/` when it grows; add routes in `App.jsx` wrapped in
  `ProtectedRoute roles={[...]}` and the menu entry in `src/navigation.js` (set the role's landing page in
  `HOME_BY_ROLE` when its main screen exists).
- Reuse the shared pieces: `components/Icon` (Material Symbols), `Avatar`, `PasswordInput`, `useToast()`, the
  CSS classes in `styles.css` (`card`, `btn btn-primary`, `field`/`input`, `pill`, `stamp`, `notice`, `dl`, `table`).
  Server: `middlewares/upload.js` (`uploadSingle`), `utils/storage.js` (`saveFile`), `utils/mailer.js`
  (`sendMail`), `utils/password.js` (password rules), `utils/phone.js` (phone format), `utils/search.js`
  (accent-insensitive search), `utils/nameSort.js` (Vietnamese name order, arrives with FE-02).
- Styling: plain CSS with the tokens in `styles.css` ("Ink & Paper" purple ink, light background). Student / parent
  screens listed in `docs/screens.md` also need a mobile layout. No dashboard.

## Working rules for the agent
- Do not change scope, feature names, UC IDs, table or column names on your own. If the schema must change, propose
  the SQL change and wait for the team lead; schema changes go into `database/` first.
- Keep changes small and inside the feature you were asked about; do not refactor other members' modules.
- Mark anything you had to assume with `// ASSUMPTION:` and mention it in your summary.
- Unit tests: follow `docs/testing-guide.md` (Vitest, files `server/tests/unit/<same path as src>/*.spec.js`, one
  `test` per Report 5.1 row named by its UTC ID, `expect` assertions). Do not add new `node:test` files in `src/`.
  Test data: real seed-full accounts / classes chosen by the trait the case needs; what the data lacks is set up inside
  the test transaction (guide section 7).
  Moving an old `src/**/*.test.js` (only the member's own, list in guide section 10): same name with `.spec.js` under
  `tests/unit/`, same cases, syntax changed and data switched to seed-full accounts; delete the old file in the same
  commit only once the new one has the same number of tests and they pass.
- **Local database (decided by the lead 15/12/2026, final):** test endpoints that WRITE data on the throw-away local DB,
  never on the shared Supabase DB: `node scripts/dev-local-db.js` in `server/` (port 55433). It always holds the **full
  sample data (seed-full)**, the same accounts as the shared DB. **There is no other sample data.** The old small seed was
  deleted: never recreate it, and never use its accounts (`lannt`, `longhv`, `maitt`, `baopg`, `khanglm`, `toanpv`,
  `huynq`, `binhnv`…) in code, tests, reports or examples, even when an older document still shows them. Real accounts:
  `sa.huynq` (System Admin), `sm.binhnv` (School Manager), `vuhtgv000015` (homeroom teacher of 10A1), `tudkgv000010`
  (subject teacher of 10A1), `vutngv000006` (Teacher + Parent), `tientdhs000421` (student of 10A1), `ph.trungtk1` (the
  student's parent); old name → real account: `docs/testing-guide.md` section 11.2.
- Before finishing: run the server and exercise the endpoint you changed; run `npm run build` in `client/` if you
  touched the client.
- Git: branch `feature/fe-xx-<short-name>` from `develop`, PR into `develop`. Never commit `.env` or `*.pem`.
