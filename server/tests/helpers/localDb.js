// Shared helper of the Vitest tests that need a database (docs/testing-guide.md, section 7).
//
// These tests only ever use the throw-away local PostgreSQL of `scripts/dev-local-db.js --full` (port 55433): the FULL
// sample data of scripts/seed-full, the same accounts, classes and timetable as the shared database. Test data is
// chosen from it (docs/testing-guide.md, section 7). The settings below OVERWRITE
// whatever is in the environment, and are set before config/env.js loads .env (dotenv never overrides a variable that
// is already set), so a test can never reach the shared Supabase database.
//
// Run: 1) node scripts/dev-local-db.js --full   (keep it running, from server/; about 1 minute to load)
//      2) npm run test:unit                      (without step 1 the database suites are skipped)
//
// Import this file first (after 'vitest'), then load the code under test with `await import('@src/...')`.
// The node:test twin of this file is src/testing/localDb.js (old tests only).
import { afterAll, afterEach, beforeEach } from 'vitest';

Object.assign(process.env, {
  DB_HOST: '127.0.0.1',
  DB_PORT: '55433',
  DB_USER: 'postgres',
  DB_PASSWORD: 'localtest',
  DB_NAME: 'educonnect',
  DB_SSL: 'false',
  STORAGE_DRIVER: 'local',
  SMTP_HOST: '',
});
process.env.JWT_SECRET ||= 'unit-test-only';

const { pool } = await import('@src/config/db.js');

// The full data has the seed-full System Admin sa.huynq; the small seed (port 55432) does not.
async function notReady() {
  try {
    const { rows } = await pool.query("SELECT 1 FROM users WHERE username = 'sa.huynq'");
    return rows.length ? false : 'the local database on 55433 does not hold the full sample data (node scripts/dev-local-db.js --full)';
  } catch {
    return 'local test database is not running (node scripts/dev-local-db.js --full)';
  }
}

/** `false` when the local full-data database is running, otherwise the reason (use with describe.skipIf). */
export const skipReason = await notReady();

const realQuery = pool.query;
const realConnect = pool.connect;

/**
 * Every test of the calling suite runs inside one transaction that is rolled back afterwards. The pool is redirected
 * to that single connection; a BEGIN / COMMIT / ROLLBACK of the code under test becomes a savepoint.
 * Call it ONCE per file, in the outermost describe (it ends the pool when the file is done).
 */
export function rollbackEachTest() {
  let client;
  let queue = Promise.resolve(); // one connection runs one query at a time

  const run = (...args) => {
    const result = queue.then(() => client.query(...args));
    queue = result.catch(() => {});
    return result;
  };

  const transactionClient = {
    query(sql, params) {
      if (sql === 'BEGIN') return run('SAVEPOINT code_under_test');
      if (sql === 'COMMIT') return run('RELEASE SAVEPOINT code_under_test');
      if (sql === 'ROLLBACK') return run('ROLLBACK TO SAVEPOINT code_under_test');
      return run(sql, params);
    },
    release() {},
  };

  beforeEach(async () => {
    client = await realConnect.call(pool);
    await client.query('BEGIN');
    pool.query = run;
    pool.connect = async () => transactionClient;
  });

  afterEach(async () => {
    pool.query = realQuery;
    pool.connect = realConnect;
    await queue;
    await client.query('ROLLBACK');
    client.release();
  });

  afterAll(() => pool.end());
}

/** First value of the first row. */
export async function value(sql, params) {
  const { rows } = await pool.query(sql, params);
  return rows[0] ? Object.values(rows[0])[0] : undefined;
}

export const userId = (username) => value('SELECT user_id FROM users WHERE username = $1', [username]);

/** Newest activity_logs row of an action: { user_id, target_type, detail } with detail parsed from its JSON text. */
export async function lastLog(action) {
  const { rows } = await pool.query(
    'SELECT user_id, target_type, detail FROM activity_logs WHERE action = $1 ORDER BY log_id DESC LIMIT 1',
    [action],
  );
  const row = rows[0];
  if (row && typeof row.detail === 'string') row.detail = JSON.parse(row.detail);
  return row;
}

/** `actor` / `req.user` of a seed account. */
export const actorOf = async (username, activeRole) => ({ userId: await userId(username), activeRole });
