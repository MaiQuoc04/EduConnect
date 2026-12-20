// Report 5.1, sheet "ai-comments" (UC-143..145, KhanhND): suggestSubjectComment() – subjectComments.service.js,
// UTC001..UTC008; saveSubjectComments() – subjectComments.service.js, UTC009..UTC018; startGeneration() –
// semesterComments.service.js, UTC019..UTC026; saveComment() – semesterComments.service.js, UTC027..UTC035;
// publishComments() – semesterComments.service.js, UTC036..UTC040; checkSemesterComment() – guard.js, UTC041..UTC047;
// studentSubjectComments() – subjectComments.service.js, UTC048..UTC054.
// Needs the local test database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled
// back. Nothing reaches Google: every test installs a fake AI (llm.js setFakeLlm); "no AI" = the fake answers
// NO_API_KEY, which makes the service use its built-in template.
// Seed-full data, class 10A1 of 2026-2027, semester 1 (open): 37 students studying, 11 subjects; every book has its
// regular and mid-term scores but no end-of-term score yet, and no book is finalized.
//   tientdhs000421 Trần Đăng Tiến (HS000421), parents ph.trungtk1, ph.hangtq     lydths000430 Đinh Thu Ly
//   huonglmgv000001 teaches Toán in 10A1      vuhtgv000015 homeroom teacher of 10A1
//   tudkgv000010    teaches Tiếng Anh in 10A1 dungpngv000005 teaches Ngữ văn in 10A1 (neither is homeroom)
// Inside the transaction: the missing scores (score 8, or PASS for the subjects assessed by comment), finalized books
// (grade_locks), comments, AI jobs and earlier suggestions; ph.hangtq LOCKED where a locked parent is needed.
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { actorOf, lastLog, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js';

await import('@src/routes.js');
const { suggestSubjectComment, saveSubjectComments, studentSubjectComments } = await import(
  '@src/modules/ai-comments/subjectComments.service.js'
);
const { publishComments, saveComment, startGeneration, studentComments } = await import(
  '@src/modules/ai-comments/semesterComments.service.js'
);
const { checkSemesterComment } = await import('@src/modules/ai-comments/guard.js');
const { LlmUnavailable, setFakeLlm } = await import('@src/modules/ai-comments/llm.js');
const { pool } = await import('@src/config/db.js');

const A = 'tientdhs000421';
const B = 'lydths000430';
const MATH = 'huonglmgv000001';
const HOMEROOM = 'vuhtgv000015';
const ENGLISH = 'tudkgv000010';
const LITERATURE = 'dungpngv000005';

const num = (sql, params) => value(sql, params).then(Number);
const teacher = (username) => actorOf(username, 'TEACHER');
const yearId = () => num(`SELECT school_year_id FROM school_years WHERE year_name = '2026-2027'`);
const classId = async () => num(`SELECT class_id FROM classes WHERE class_name = '10A1' AND school_year_id = $1`, [await yearId()]);
const semesterId = async () => num('SELECT semester_id FROM semesters WHERE semester_no = 1 AND school_year_id = $1', [await yearId()]);
const subjectId = (code) => num('SELECT subject_id FROM subjects WHERE subject_code = $1', [code]);
const studentId = (username) =>
  num('SELECT s.student_id FROM students s JOIN users u ON u.user_id = s.user_id WHERE u.username = $1', [username]);
const enrollment = async (username) =>
  num('SELECT enrollment_id FROM class_enrollments WHERE student_id = $1 AND class_id = $2', [await studentId(username), await classId()]);
const studyingCount = async () => num(`SELECT COUNT(*) FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`, [await classId()]);
// The subjects 10A1 studies in 2026-2027 (its class type).
const classSubjects = async () =>
  (
    await pool.query(
      `SELECT sb.subject_code FROM track_subjects ts JOIN subjects sb USING (subject_id) JOIN classes c ON c.track_id = ts.track_id
       WHERE c.class_id = $1 AND ts.school_year_id = c.school_year_id ORDER BY 1`,
      [await classId()],
    )
  ).rows.map((r) => r.subject_code);

// Every missing score of semester 1 for these subjects and students of 10A1 (all studying students when null).
async function completeScores(codes, usernames = null) {
  await pool.query(
    `INSERT INTO grades (enrollment_id, component_id, attempt_no, score, result, entered_by)
     SELECT e.enrollment_id, gc.component_id, a,
            CASE WHEN gc.assessment_type = 'COMMENT' THEN NULL ELSE 8 END,
            CASE WHEN gc.assessment_type = 'COMMENT' THEN 'PASS' END,
            (SELECT teacher_id FROM teachers WHERE user_id = $5)
     FROM class_enrollments e
     JOIN classes c ON c.class_id = e.class_id
     JOIN grade_components gc ON gc.grade_level_id = c.grade_level_id AND gc.semester_id = $2
     JOIN subjects sb ON sb.subject_id = gc.subject_id AND sb.subject_code = ANY($3::text[])
     CROSS JOIN LATERAL generate_series(1, gc.score_count) a
     WHERE e.class_id = $1 AND e.status = 'STUDYING'
       AND ($4::text[] IS NULL OR e.student_id IN (SELECT s.student_id FROM students s JOIN users u ON u.user_id = s.user_id
                                                    WHERE u.username = ANY($4::text[])))
       AND NOT EXISTS (SELECT 1 FROM grades g WHERE g.enrollment_id = e.enrollment_id AND g.component_id = gc.component_id
                         AND g.attempt_no = a)`,
    [await classId(), await semesterId(), codes, usernames, await userId(HOMEROOM)],
  );
}
async function finalize(codes) {
  for (const code of codes) {
    await pool.query(
      `INSERT INTO grade_locks (class_id, subject_id, semester_id, status, locked_by, locked_at) VALUES ($1, $2, $3, 'LOCKED', $4, NOW())`,
      [await classId(), await subjectId(code), await semesterId(), await userId(HOMEROOM)],
    );
  }
}
const historyOf = async (kind) =>
  (
    await pool.query(
      'SELECT action, old_status AS "from", new_status AS "to" FROM comment_histories WHERE comment_kind = $1 ORDER BY history_id',
      [kind],
    )
  ).rows;

const noAi = () =>
  setFakeLlm(async () => {
    throw new LlmUnavailable('NO_API_KEY');
  });
// A fake AI that always answers `text`; returns the call counter.
function fakeAi(text) {
  const calls = { n: 0 };
  setFakeLlm(async () => {
    calls.n += 1;
    return { content: { comment: text }, model: 'fake-model', usage: {} };
  });
  return calls;
}

const NOT_ASSIGNED = { status: 403, code: 'MSG_GRADES_NOT_ASSIGNED', message: 'You are not assigned to this class and subject.' };
const FINALIZED = { status: 400, code: 'MSG_GRADES_FINALIZED', message: 'The grade book is finalized.' };
const NOT_HOMEROOM = { status: 403, code: 'MSG_NOT_HOMEROOM', message: 'Only the homeroom teacher of the class can do this.' };
const STUDENT_404 = { status: 404, code: 'MSG_STUDENT_NOT_FOUND', message: 'Student not found.' };

describe.skipIf(skipReason)('ai-comments (local test database, fake AI)', () => {
  rollbackEachTest();
  beforeEach(noAi);
  afterAll(() => setFakeLlm(null));

  const bookOf = async () => ({ classId: await classId(), subjectId: await subjectId('TOAN'), semesterId: await semesterId() });
  const subjectRow = async (username = A) =>
    (
      await pool.query(
        'SELECT content, source, ai_content AS "ai", model FROM subject_comments WHERE enrollment_id = $1 AND subject_id = $2',
        [await enrollment(username), await subjectId('TOAN')],
      )
    ).rows[0];

  describe('suggestSubjectComment() – subjectComments.service.js', () => {
    const suggest = async (who, username = A) =>
      suggestSubjectComment(await bookOf(), { enrollmentId: await enrollment(username) }, await teacher(who));
    // ai_requested_by = huonglmgv000001 on n subject comments of other students, 10 minutes ago.
    async function suggestionsUsed(n) {
      await pool.query(
        `INSERT INTO subject_comments (enrollment_id, subject_id, semester_id, ai_content, ai_requested_by, ai_requested_at)
         SELECT e.enrollment_id, $2, $3, 'x', $4, NOW() - INTERVAL '10 minutes'
         FROM class_enrollments e JOIN classes c ON c.class_id = e.class_id
         WHERE c.school_year_id = $5 AND e.class_id <> $1 AND e.status = 'STUDYING'
         ORDER BY e.enrollment_id LIMIT $6`,
        [await classId(), await subjectId('TOAN'), await semesterId(), await userId(MATH), await yearId(), n],
      );
    }

    test('UTC001 no AI (NO_API_KEY), tientdhs000421 has every Toán score -> source TEMPLATE, kept in ai_content only', async () => {
      await completeScores(['TOAN'], [A]);
      const r = await suggest(MATH);
      expect(r.source).toBe('TEMPLATE');
      expect(r.suggestion.length).toBeGreaterThan(0);
      expect(await subjectRow()).toEqual({ content: null, source: null, ai: r.suggestion, model: null });
    });

    test('UTC002 the AI answers a text that passes the checks -> source AI, called once', async () => {
      await completeScores(['TOAN'], [A]);
      const text = 'Em nắm chắc kiến thức, đạt điểm trung bình 8,0. Em cần tiếp tục luyện tập đều đặn.';
      const calls = fakeAi(text);
      const r = await suggest(MATH);
      expect(r).toMatchObject({ suggestion: text, source: 'AI' });
      expect(calls.n).toBe(1);
      expect((await subjectRow()).model).toBe('fake-model');
    });

    test('UTC003 the AI answers "Em còn lười học." each time -> 2 calls, then TEMPLATE without "lười"', async () => {
      await completeScores(['TOAN'], [A]);
      const calls = fakeAi('Em còn lười học.');
      const r = await suggest(MATH);
      expect(calls.n).toBe(2);
      expect(r.source).toBe('TEMPLATE');
      expect(r.suggestion).not.toContain('lười');
    });

    test('UTC004 59 suggestions in the last hour -> the 60th is returned', async () => {
      await completeScores(['TOAN'], [A]);
      await suggestionsUsed(59);
      expect((await suggest(MATH)).suggestion.length).toBeGreaterThan(0);
    });

    test('UTC005 60 suggestions in the last hour -> 400 MSG_AI_RATE_LIMITED (details.perHour 60)', async () => {
      await completeScores(['TOAN'], [A]);
      await suggestionsUsed(60);
      await expect(suggest(MATH)).rejects.toMatchObject({
        status: 400,
        code: 'MSG_AI_RATE_LIMITED',
        message: 'Too many suggestions in the last hour.',
        details: { perHour: 60 },
      });
    });

    test('UTC006 lydths000430 has no end-of-term Toán score yet -> 400 MSG_AI_SCORES_INCOMPLETE', async () => {
      await completeScores(['TOAN'], [A]);
      await expect(suggest(MATH, B)).rejects.toMatchObject({
        status: 400,
        code: 'MSG_AI_SCORES_INCOMPLETE',
        message: 'The student does not have every score of the semester yet.',
      });
    });

    test('UTC007 tudkgv000010 (teaches Tiếng Anh, not Toán) -> 403 MSG_GRADES_NOT_ASSIGNED', async () => {
      await completeScores(['TOAN'], [A]);
      await expect(suggest(ENGLISH)).rejects.toMatchObject(NOT_ASSIGNED);
    });

    test('UTC008 Toán book of 10A1 finalized -> 400 MSG_GRADES_FINALIZED', async () => {
      await completeScores(['TOAN']);
      await finalize(['TOAN']);
      await expect(suggest(MATH)).rejects.toMatchObject(FINALIZED);
    });
  });

  describe('saveSubjectComments() – subjectComments.service.js', () => {
    const save = async (who, list) => saveSubjectComments(await bookOf(), { comments: list }, await teacher(who));
    const one = async (content, extra = {}, username = A) => [{ enrollmentId: await enrollment(username), content, ...extra }];
    async function existing(content, ai = null) {
      await pool.query(
        `INSERT INTO subject_comments (enrollment_id, subject_id, semester_id, content, source, ai_content)
         VALUES ($1, $2, $3, $4::text, CASE WHEN $4::text IS NULL THEN NULL ELSE 'MANUAL' END, $5)`,
        [await enrollment(A), await subjectId('TOAN'), await semesterId(), content, ai],
      );
    }

    test('UTC009 huonglmgv000001 saves "Em học chắc kiến thức." for tientdhs000421 -> changed 1, MANUAL, history EDITED', async () => {
      expect(await save(MATH, await one('Em học chắc kiến thức.'))).toEqual({ changed: 1 });
      expect(await subjectRow()).toMatchObject({ content: 'Em học chắc kiến thức.', source: 'MANUAL' });
      expect((await historyOf('SUBJECT')).map((h) => h.action)).toEqual(['EDITED']);
    });

    test('UTC010 the template suggestion edited, fromSuggestion = true -> source TEMPLATE', async () => {
      await existing(null, 'Gợi ý');
      expect((await save(MATH, await one('Gợi ý đã sửa', { fromSuggestion: true }))).changed).toBe(1);
      expect((await subjectRow()).source).toBe('TEMPLATE');
    });

    test('UTC011 the same comment "Tốt" again -> changed 0, no history', async () => {
      await existing('Tốt');
      expect(await save(MATH, await one('Tốt'))).toEqual({ changed: 0 });
      expect(await historyOf('SUBJECT')).toEqual([]);
    });

    test('UTC012 content "" -> changed 1, comment cleared (content and source null)', async () => {
      await existing('Tốt');
      expect((await save(MATH, await one(''))).changed).toBe(1);
      expect(await subjectRow()).toMatchObject({ content: null, source: null });
    });

    test('UTC013 content of 500 characters (maximum) -> saved', async () => {
      await save(MATH, await one('a'.repeat(500)));
      expect((await subjectRow()).content).toHaveLength(500);
    });

    test('UTC014 content of 501 characters -> 400 MSG_COMMENT_TOO_LONG (details.max 500)', async () => {
      await expect(save(MATH, await one('a'.repeat(501)))).rejects.toMatchObject({
        status: 400,
        code: 'MSG_COMMENT_TOO_LONG',
        message: 'The comment is too long.',
        details: { max: 500 },
      });
    });

    test('UTC015 comments = [] -> 400 MSG_VALIDATION', async () => {
      await expect(save(MATH, [])).rejects.toMatchObject({
        status: 400,
        code: 'MSG_VALIDATION',
        message: 'comments must be a list of 1 to 100 items.',
      });
    });

    test('UTC016 a student of 11D1 in the list -> 404 MSG_STUDENT_NOT_FOUND, nothing saved', async () => {
      const other = await num(
        `SELECT e.enrollment_id FROM class_enrollments e JOIN students s USING (student_id) JOIN users u ON u.user_id = s.user_id
         WHERE u.username = 'anbghs000418' AND e.status = 'STUDYING' AND e.class_id =
           (SELECT class_id FROM classes WHERE class_name = '11D1' AND school_year_id = $1)`,
        [await yearId()],
      );
      const before = await num('SELECT COUNT(*) FROM subject_comments');
      await expect(save(MATH, [...(await one('Tốt')), { enrollmentId: other, content: 'Tốt' }])).rejects.toMatchObject(STUDENT_404);
      expect(await num('SELECT COUNT(*) FROM subject_comments')).toBe(before);
    });

    test('UTC017 tudkgv000010 (not assigned to Toán) -> 403 MSG_GRADES_NOT_ASSIGNED', async () => {
      await expect(save(ENGLISH, await one('Tốt'))).rejects.toMatchObject(NOT_ASSIGNED);
    });

    test('UTC018 Toán book of 10A1 finalized -> 400 MSG_GRADES_FINALIZED', async () => {
      await finalize(['TOAN']);
      await expect(save(MATH, await one('Tốt'))).rejects.toMatchObject(FINALIZED);
    });
  });

  const TEXT = { strengths: 'Em học tốt môn Toán.', improvements: 'Em cần đọc thêm sách.', advice: 'Em hãy giữ thói quen tự học.' };
  // A semester comment of a student of 10A1 (DRAFT by default), last changed now.
  async function semesterComment(username, { status = 'DRAFT', generation = null, content = TEXT } = {}) {
    await pool.query(
      `INSERT INTO student_semester_comments (enrollment_id, semester_id, content, source, status, generation_status, updated_at,
                                              approved_by, approved_at, published_by, published_at)
       VALUES ($1, $2, $3, 'MANUAL', $4::varchar, $5, NOW(),
               CASE WHEN $4::varchar <> 'DRAFT' THEN $6::bigint END, CASE WHEN $4::varchar <> 'DRAFT' THEN NOW() END,
               CASE WHEN $4::varchar = 'PUBLISHED' THEN $6::bigint END, CASE WHEN $4::varchar = 'PUBLISHED' THEN NOW() END)`,
      [await enrollment(username), await semesterId(), JSON.stringify(content), status, generation, await userId(HOMEROOM)],
    );
  }
  const semesterRow = async (username = A) =>
    (
      await pool.query(
        `SELECT content, source, status, generation_status AS "generation", input_snapshot AS "snapshot",
                published_at AS "publishedAt", approved_by AS "approvedBy", updated_at AS "updatedAt"
         FROM student_semester_comments WHERE enrollment_id = $1`,
        [await enrollment(username)],
      )
    ).rows[0];
  // Every book of 10A1 in semester 1 complete and finalized, except `open`.
  async function booksReady(open = []) {
    const codes = await classSubjects();
    await completeScores(codes);
    await finalize(codes.filter((c) => !open.includes(c)));
  }

  describe('startGeneration() – semesterComments.service.js', () => {
    const generate = async (who, usernames) =>
      startGeneration(
        await classId(),
        { semesterId: await semesterId(), ...(usernames ? { enrollmentIds: await Promise.all(usernames.map(enrollment)) } : {}) },
        await teacher(who),
      );
    async function jobsToday(n, status = 'DONE') {
      await pool.query(
        `INSERT INTO ai_comment_jobs (class_id, semester_id, requested_by, total_count, status)
         SELECT $1, $2, $3, 1, $5 FROM generate_series(1, $4::int)`,
        [await classId(), await semesterId(), await userId(HOMEROOM), n, status],
      );
    }

    test('UTC019 every book finalized, no comment yet -> { jobId, total = students of 10A1 }, QUEUED DRAFTs, no name in the data', async () => {
      await booksReady();
      const r = await generate(HOMEROOM);
      expect(r.jobId).not.toBe(null);
      expect(r.total).toBe(await studyingCount());
      const row = await semesterRow();
      expect(row).toMatchObject({ status: 'DRAFT', generation: 'QUEUED' });
      const snapshot = JSON.stringify(row.snapshot);
      for (const secret of ['Trần Đăng Tiến', 'Đăng Tiến', 'HS000421', 'tientdhs000421', '10A1']) expect(snapshot).not.toContain(secret);
    });

    test('UTC020 every student of 10A1 already has a comment -> { jobId: null, total: 0 }', async () => {
      await booksReady();
      await pool.query(
        `INSERT INTO student_semester_comments (enrollment_id, semester_id, content, source, status, updated_at)
         SELECT enrollment_id, $2, $3, 'MANUAL', 'DRAFT', NOW() FROM class_enrollments WHERE class_id = $1 AND status = 'STUDYING'`,
        [await classId(), await semesterId(), JSON.stringify(TEXT)],
      );
      expect(await generate(HOMEROOM)).toEqual({ jobId: null, total: 0 });
      expect((await semesterRow()).generation).toBe(null);
    });

    test('UTC021 chosen [tientdhs000421 DRAFT, lydths000430 PUBLISHED] -> total 1, the sent comment skipped', async () => {
      await booksReady();
      await semesterComment(A);
      await semesterComment(B, { status: 'PUBLISHED' });
      expect((await generate(HOMEROOM, [A, B])).total).toBe(1);
      expect((await semesterRow(A)).generation).toBe('QUEUED');
      expect(await semesterRow(B)).toMatchObject({ generation: null, status: 'PUBLISHED' });
    });

    test('UTC022 4 generations already today -> the 5th starts', async () => {
      await booksReady();
      await jobsToday(4);
      expect((await generate(HOMEROOM)).total).toBe(await studyingCount());
    });

    test('UTC023 10 generations already today -> the 11th starts (no daily limit)', async () => {
      await booksReady();
      await jobsToday(10);
      expect((await generate(HOMEROOM)).total).toBe(await studyingCount());
    });

    test('UTC024 every book finalized except Địa lí -> 400 MSG_BOOKS_NOT_FINALIZED (details.subjects ["Địa lí"])', async () => {
      await booksReady(['DIA']);
      await expect(generate(HOMEROOM)).rejects.toMatchObject({
        status: 400,
        code: 'MSG_BOOKS_NOT_FINALIZED',
        message: 'Every grade book of the semester must be finalized first.',
        details: { subjects: ['Địa lí'] },
      });
    });

    test('UTC025 a generation of 10A1 still RUNNING -> 409 MSG_AI_JOB_RUNNING', async () => {
      await booksReady();
      await jobsToday(1, 'RUNNING');
      await expect(generate(HOMEROOM)).rejects.toMatchObject({
        status: 409,
        code: 'MSG_AI_JOB_RUNNING',
        message: 'Comments are already being generated for this class.',
      });
    });

    test('UTC026 tudkgv000010 (teaches 10A1, not homeroom) -> 403 MSG_NOT_HOMEROOM', async () => {
      await booksReady();
      await expect(generate(ENGLISH)).rejects.toMatchObject(NOT_HOMEROOM);
    });
  });

  describe('saveComment() – semesterComments.service.js', () => {
    const put = async (who, { content = {}, approve, updatedAt } = {}) =>
      saveComment(
        await classId(),
        await enrollment(A),
        {
          semesterId: await semesterId(),
          content: { ...TEXT, ...content },
          approve,
          updatedAt: updatedAt !== undefined ? updatedAt : (await semesterRow())?.updatedAt,
        },
        await teacher(who),
      );
    const TOO_LONG = { status: 400, code: 'MSG_COMMENT_TOO_LONG', message: 'The comment is too long.' };
    beforeEach(() => booksReady());

    test('UTC027 vuhtgv000015 writes the 3 parts for tientdhs000421 (no comment yet) -> DRAFT, MANUAL, history EDITED', async () => {
      expect((await put(HOMEROOM)).status).toBe('DRAFT');
      expect(await semesterRow()).toMatchObject({ source: 'MANUAL', content: TEXT });
      expect((await historyOf('SEMESTER')).map((h) => h.action)).toEqual(['EDITED']);
    });

    test('UTC028 DRAFT comment, approve = true -> APPROVED by vuhtgv000015, history DRAFT -> APPROVED', async () => {
      await semesterComment(A);
      expect((await put(HOMEROOM, { approve: true })).status).toBe('APPROVED');
      expect((await semesterRow()).approvedBy).toBe(Number(await userId(HOMEROOM)));
      expect(await historyOf('SEMESTER')).toEqual([{ action: 'APPROVED', from: 'DRAFT', to: 'APPROVED' }]);
    });

    test('UTC029 PUBLISHED comment edited -> DRAFT, published_at null, the family no longer sees it', async () => {
      await semesterComment(A, { status: 'PUBLISHED' });
      expect((await put(HOMEROOM, { content: { advice: 'Lời khuyên mới.' } })).status).toBe('DRAFT');
      expect((await semesterRow()).publishedAt).toBe(null);
      const seen = await studentComments(await studentId(A), { schoolYearId: await yearId() }, await actorOf('ph.trungtk1', 'PARENT'));
      expect(seen.items).toEqual([]);
    });

    test('UTC030 strengths of 400 characters (maximum) -> saved', async () => {
      await put(HOMEROOM, { content: { strengths: 'a'.repeat(400) } });
      expect((await semesterRow()).content.strengths).toHaveLength(400);
    });

    test('UTC031 strengths of 401 characters -> 400 MSG_COMMENT_TOO_LONG (details.max 400)', async () => {
      await expect(put(HOMEROOM, { content: { strengths: 'a'.repeat(401) } })).rejects.toMatchObject({ ...TOO_LONG, details: { max: 400 } });
    });

    test('UTC032 the 3 parts empty -> 400 MSG_COMMENT_EMPTY', async () => {
      await expect(put(HOMEROOM, { content: { strengths: '', improvements: ' ', advice: '' } })).rejects.toMatchObject({
        status: 400,
        code: 'MSG_COMMENT_EMPTY',
        message: 'The comment is empty.',
      });
    });

    test('UTC033 saved in another tab after the page was opened (older updatedAt) -> 409 MSG_COMMENT_CHANGED', async () => {
      await semesterComment(A);
      await expect(put(HOMEROOM, { content: { advice: 'Khác' }, updatedAt: '2026-12-01 08:00:00+07' })).rejects.toMatchObject({
        status: 409,
        code: 'MSG_COMMENT_CHANGED',
        message: 'The comment was changed since it was opened.',
      });
    });

    test('UTC034 the comment is being generated (QUEUED) -> 409 MSG_AI_JOB_RUNNING', async () => {
      await semesterComment(A, { generation: 'QUEUED' });
      await expect(put(HOMEROOM, { content: { advice: 'Khác' } })).rejects.toMatchObject({
        status: 409,
        code: 'MSG_AI_JOB_RUNNING',
        message: 'This comment is being generated.',
      });
    });

    test('UTC035 tudkgv000010 (not homeroom) -> 403 MSG_NOT_HOMEROOM', async () => {
      await expect(put(ENGLISH)).rejects.toMatchObject(NOT_HOMEROOM);
    });

    test('a book of the semester not finalized -> 400 MSG_BOOKS_NOT_FINALIZED, nothing saved', async () => {
      await pool.query('DELETE FROM grade_locks WHERE class_id = $1 AND semester_id = $2', [await classId(), await semesterId()]);
      await expect(put(HOMEROOM)).rejects.toMatchObject({ status: 400, code: 'MSG_BOOKS_NOT_FINALIZED' });
      expect(await semesterRow()).toBeUndefined();
    });
  });

  describe('publishComments() – semesterComments.service.js', () => {
    const publish = async (who, usernames) =>
      publishComments(
        await classId(),
        { semesterId: await semesterId(), enrollmentIds: await Promise.all(usernames.map(enrollment)) },
        await teacher(who),
        '127.0.0.1',
      );

    test('UTC036 APPROVED comment of tientdhs000421 sent -> PUBLISHED, GRADE notice to the student and ph.trungtk1 (not ph.hangtq, LOCKED), logged', async () => {
      await pool.query(`UPDATE users SET status = 'LOCKED' WHERE username = 'ph.hangtq'`);
      await semesterComment(A, { status: 'APPROVED' });
      expect(await publish(HOMEROOM, [A])).toEqual({ published: 1 });
      expect((await semesterRow()).status).toBe('PUBLISHED');
      const { rows } = await pool.query(
        `SELECT u.username, r.role_code AS "role", n.type FROM notifications n JOIN notification_recipients r USING (notification_id)
         JOIN users u ON u.user_id = r.user_id WHERE n.target_type = 'SEMESTER_COMMENT' ORDER BY u.username`,
      );
      expect(rows).toEqual([
        { username: 'ph.trungtk1', role: 'PARENT', type: 'GRADE' },
        { username: A, role: 'STUDENT', type: 'GRADE' },
      ]);
      expect((await historyOf('SEMESTER')).map((h) => h.action)).toEqual(['PUBLISHED']);
      const log = await lastLog('SEMESTER_COMMENTS_PUBLISH');
      expect(log.target_type).toBe('CLASS');
      expect(log.detail).toEqual({ semesterId: await semesterId(), count: 1 });
    });

    test('UTC037 tientdhs000421 DRAFT sent directly -> PUBLISHED, approved by vuhtgv000015, history DRAFT -> PUBLISHED', async () => {
      await semesterComment(A);
      expect(await publish(HOMEROOM, [A])).toEqual({ published: 1 });
      const row = await semesterRow();
      expect(row.status).toBe('PUBLISHED');
      expect(row.approvedBy).toBe(Number(await userId(HOMEROOM)));
      const { rows } = await pool.query(
        `SELECT old_status AS "oldStatus" FROM comment_histories WHERE comment_kind = 'SEMESTER' AND action = 'PUBLISHED'`,
      );
      expect(rows).toEqual([{ oldStatus: 'DRAFT' }]);
    });

    test('UTC038 lydths000430 has no semester comment -> 404 MSG_STUDENT_NOT_FOUND', async () => {
      await expect(publish(HOMEROOM, [B])).rejects.toMatchObject(STUDENT_404);
    });

    test('UTC039 enrollmentIds = [] -> 400 MSG_VALIDATION', async () => {
      await expect(publish(HOMEROOM, [])).rejects.toMatchObject({
        status: 400,
        code: 'MSG_VALIDATION',
        message: 'enrollmentIds must be a list of 1 to 60 students.',
      });
    });

    test('UTC040 dungpngv000005 (teaches 10A1, not homeroom) -> 403 MSG_NOT_HOMEROOM', async () => {
      await semesterComment(A, { status: 'APPROVED' });
      await expect(publish(LITERATURE, [A])).rejects.toMatchObject(NOT_HOMEROOM);
    });
  });

  describe('checkSemesterComment() – guard.js', () => {
    const DATA = {
      student: { gradeLevel: 10 },
      period: { semester: 1 },
      subjects: [
        { subject: 'Toán', average: 8.5 },
        { subject: 'Ngữ văn', average: 6.2 },
      ],
      attendance: { lateCount: 0, excusedDays: 0, unexcusedDays: 0 },
    };
    const OK = {
      strengths: 'Em học tốt môn Toán, đạt 8,5.',
      improvements: 'Em cần đọc thêm để tiến bộ môn Ngữ văn (6,2).',
      advice: 'Em hãy giữ thói quen tự học.',
    };
    const words = (n) => Array(n).fill('từ').join(' ');

    test.each([
      ['UTC041', '3 parts quoting 8,5 and 6,2', {}, []],
      ['UTC042', 'advice "Em còn lười học."', { advice: 'Em còn lười học.' }, ['dùng cụm từ không phù hợp "lười"']],
      ['UTC043', 'strengths "Em đạt 9,7 môn Toán." (not in the data)', { strengths: 'Em đạt 9,7 môn Toán.' }, ['số 9,7 không có trong dữ liệu']],
      ['UTC044', 'advice "Cố gắng lên nhé!"', { advice: 'Cố gắng lên nhé!' }, ['có dấu chấm than']],
      ['UTC045', 'advice "" (a part is missing)', { advice: '' }, ['thiếu phần "advice"']],
      ['UTC046', '130 words in all (maximum)', { strengths: words(60), improvements: words(60), advice: words(10) }, []],
      ['UTC047', '131 words in all', { strengths: words(60), improvements: words(60), advice: words(11) }, ['quá 120 từ']],
    ])('%s %s -> %j', (_id, _label, over, expected) => {
      expect(checkSemesterComment({ ...OK, ...over }, DATA)).toEqual(expected);
    });
  });

  describe('studentSubjectComments() – subjectComments.service.js', () => {
    const read = async (username, role = 'TEACHER') =>
      studentSubjectComments(await studentId(A), { schoolYearId: await yearId() }, await actorOf(username, role));
    // tientdhs000421: Toán saved by huonglmgv000001, Tiếng Anh saved by tudkgv000010, nothing else.
    beforeEach(async () => {
      await pool.query('UPDATE subject_comments SET deleted_at = NOW() WHERE enrollment_id = $1', [await enrollment(A)]);
      for (const [code, who, content] of [
        ['TOAN', MATH, 'Em học chắc kiến thức.'],
        ['ANH', ENGLISH, 'Em phát âm tốt.'],
      ]) {
        await pool.query(
          `INSERT INTO subject_comments (enrollment_id, subject_id, semester_id, content, source, ai_content, updated_by, updated_at)
           VALUES ($1, $2, $3, $4, 'MANUAL', 'gợi ý chưa lưu', $5, NOW())`,
          [await enrollment(A), await subjectId(code), await semesterId(), content, await userId(who)],
        );
      }
    });
    const contents = (r) => r.items.map((i) => i.content).sort();
    const BOTH = ['Em học chắc kiến thức.', 'Em phát âm tốt.'];

    test('UTC048 vuhtgv000015 (homeroom) -> the comments of both subjects, with the teacher, no ai_content', async () => {
      const r = await read(HOMEROOM);
      expect(contents(r)).toEqual(BOTH);
      expect(r.items.every((i) => i.teacherName && i.className === '10A1' && i.semesterNo === 1)).toBe(true);
      expect(JSON.stringify(r)).not.toContain('gợi ý chưa lưu');
    });
    test('UTC049 the School Manager -> the comments of both subjects', async () => {
      const sm = await value(
        `SELECT u.username FROM users u JOIN user_roles ur USING (user_id) JOIN roles r USING (role_id)
         WHERE r.role_code = 'SCHOOL_MANAGER' AND u.status = 'ACTIVE' ORDER BY u.user_id LIMIT 1`,
      );
      expect(contents(await read(sm, 'SCHOOL_MANAGER'))).toEqual(BOTH);
    });
    test('UTC050 Toán finalized, Tiếng Anh not -> finalized true / false', async () => {
      await finalize(['TOAN']);
      const r = await read(HOMEROOM);
      expect(r.items.find((i) => i.content === BOTH[0]).finalized).toBe(true);
      expect(r.items.find((i) => i.content === BOTH[1]).finalized).toBe(false);
    });
    test('UTC051 Tiếng Anh deleted, Toán only a suggestion (content null) -> no comment', async () => {
      await pool.query('UPDATE subject_comments SET deleted_at = NOW() WHERE enrollment_id = $1 AND subject_id = $2', [await enrollment(A), await subjectId('ANH')]);
      await pool.query('UPDATE subject_comments SET content = NULL WHERE enrollment_id = $1 AND subject_id = $2 AND deleted_at IS NULL', [await enrollment(A), await subjectId('TOAN')]);
      expect(await read(HOMEROOM)).toEqual({ items: [] });
    });
    test('UTC052 tientdhs000421 himself -> 403', async () => {
      await expect(read(A, 'STUDENT')).rejects.toMatchObject({ status: 403 });
    });
    test('UTC053 ph.trungtk1, parent of tientdhs000421 -> 403', async () => {
      await expect(read('ph.trungtk1', 'PARENT')).rejects.toMatchObject({ status: 403 });
    });
    test('UTC054 a teacher with no class of tientdhs000421 -> 404 MSG_STUDENT_NOT_FOUND', async () => {
      const other = await value(
        `SELECT u.username FROM teachers t JOIN users u USING (user_id)
         WHERE NOT EXISTS (SELECT 1 FROM teaching_assignments ta WHERE ta.teacher_id = t.teacher_id AND ta.class_id = $1)
           AND NOT EXISTS (SELECT 1 FROM classes c WHERE c.class_id = $1 AND c.homeroom_teacher_id = t.teacher_id)
         ORDER BY t.teacher_id LIMIT 1`,
        [await classId()],
      );
      await expect(read(other)).rejects.toMatchObject(STUDENT_404);
    });
  });
});
