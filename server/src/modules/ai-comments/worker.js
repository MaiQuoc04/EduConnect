import { pool } from '../../config/db.js';
import { env } from '../../config/env.js';
import { emitLiveChange, emitToUsers } from '../../sockets/index.js';
import { semesterComment } from './generate.js';
import { PROMPT_VERSION } from './prompts.js';

// AI-assisted comments – the queue of "generate for the class" (plan §1.3). No Redis: the queue is the table
// student_semester_comments itself (generation_status QUEUED), claimed with FOR UPDATE SKIP LOCKED so several servers
// on one database never take the same student. env.ai.concurrency calls at a time (free tier: 1, with a pause of
// env.ai.minIntervalMs between calls). Progress goes to the teacher who started the job: socket event
// "ai-comment:progress" { jobId, classId, semesterId, status, total, done, failed }.

let running = 0;
let started = false;
let wanted = false; // the server asked for the worker (scripts and tests never do)
let nextCallAt = 0;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function claimNext() {
  const { rows } = await pool.query(
    `UPDATE student_semester_comments c SET generation_status = 'RUNNING', updated_at = NOW()
     WHERE c.comment_id = (SELECT comment_id FROM student_semester_comments
                           WHERE generation_status = 'QUEUED' AND deleted_at IS NULL
                           ORDER BY comment_id FOR UPDATE SKIP LOCKED LIMIT 1)
     RETURNING c.comment_id AS "commentId", c.job_id AS "jobId", c.input_snapshot AS snapshot, c.content AS "oldContent"`,
  );
  return rows[0] ?? null;
}

// Free tier: keep a gap between two calls (requests per minute). Not needed when no key is set (template only).
async function pace() {
  if (!env.ai.geminiApiKey || !env.ai.minIntervalMs) return;
  const now = Date.now();
  const at = Math.max(now, nextCallAt);
  nextCallAt = at + env.ai.minIntervalMs;
  if (at > now) await wait(at - now);
}

export async function processItem(item) {
  try {
    await pace();
    const result = await semesterComment(item.snapshot);
    await pool.query(
      `UPDATE student_semester_comments
       SET ai_content = $2, content = $2, source = $3, model = $4, input_tokens = $5, output_tokens = $6,
           prompt_version = $7, generation_status = 'DONE', generation_error = $8, status = 'DRAFT',
           approved_by = NULL, approved_at = NULL, updated_by = NULL, updated_at = NOW()
       WHERE comment_id = $1`,
      [item.commentId, JSON.stringify(result.content), result.source, result.model, result.usage?.inputTokens ?? null,
        result.usage?.outputTokens ?? null, PROMPT_VERSION, result.fallbackReason],
    );
    await pool.query(
      `INSERT INTO comment_histories (comment_kind, comment_id, action, old_content, new_content, new_status)
       VALUES ('SEMESTER', $1, 'GENERATED', $2, $3, 'DRAFT')`,
      [item.commentId, JSON.stringify(item.oldContent ?? null), JSON.stringify(result.content)],
    );
  } catch (err) {
    console.error('[ai-comments] generation failed:', err.code ?? err.name); // no content, no student data
    await pool.query(
      `UPDATE student_semester_comments SET generation_status = 'FAILED', generation_error = $2, updated_at = NOW()
       WHERE comment_id = $1`,
      [item.commentId, String(err.code ?? err.name ?? 'ERROR').slice(0, 255)],
    );
  }
}

async function finishJob(jobId) {
  if (!jobId) return;
  const { rows } = await pool.query(
    `UPDATE ai_comment_jobs j SET
       done_count = (SELECT COUNT(*) FROM student_semester_comments WHERE job_id = j.job_id AND generation_status = 'DONE'),
       failed_count = (SELECT COUNT(*) FROM student_semester_comments WHERE job_id = j.job_id AND generation_status = 'FAILED'),
       status = CASE WHEN EXISTS (SELECT 1 FROM student_semester_comments
                                  WHERE job_id = j.job_id AND generation_status IN ('QUEUED', 'RUNNING'))
                     THEN 'RUNNING' ELSE 'DONE' END,
       finished_at = CASE WHEN EXISTS (SELECT 1 FROM student_semester_comments
                                       WHERE job_id = j.job_id AND generation_status IN ('QUEUED', 'RUNNING'))
                          THEN NULL ELSE NOW() END
     WHERE job_id = $1
     RETURNING job_id AS "jobId", class_id AS "classId", semester_id AS "semesterId", requested_by AS "requestedBy",
               status, total_count AS total, done_count AS done, failed_count AS failed`,
    [jobId],
  );
  const job = rows[0];
  if (job) {
    const { requestedBy, ...progress } = job;
    emitToUsers([requestedBy], 'ai-comment:progress', progress);
    // Live refresh (17/12/2026): the whole run is written, other open grade / comment screens read it again.
    if (job.status === 'DONE') emitLiveChange('grades');
  }
}

async function tick() {
  while (running < env.ai.concurrency) {
    const item = await claimNext();
    if (!item) return;
    running += 1;
    processItem(item)
      .then(() => finishJob(item.jobId))
      .catch((err) => console.error('[ai-comments] queue error:', err.message))
      .finally(() => {
        running -= 1;
        wakeWorker();
      });
  }
}

/** Looks for queued students now (after a job is created, or when a slot frees up). */
export function wakeWorker() {
  if (!started) {
    // A failed start (patch not run yet when the server came up) is retried at the next request.
    if (wanted) startAiCommentWorker();
    return;
  }
  tick().catch((err) => console.error('[ai-comments] queue error:', err.message));
}

/** Called once at server start (AI_WORKER=off skips it). */
export async function startAiCommentWorker() {
  if (!env.ai.worker || started) return;
  wanted = true;
  started = true;
  try {
    // A server stopped mid-job leaves RUNNING rows: they go back to the queue.
    await pool.query(
      `UPDATE student_semester_comments SET generation_status = 'QUEUED'
       WHERE generation_status = 'RUNNING' AND deleted_at IS NULL`,
    );
  } catch (err) {
    // Database without patch_v0.3_ai_comments.sql: the feature stays off, the rest of the server runs.
    console.error('[ai-comments] worker not started:', err.message);
    started = false;
    return;
  }
  setInterval(wakeWorker, 5000).unref();
  wakeWorker();
}
