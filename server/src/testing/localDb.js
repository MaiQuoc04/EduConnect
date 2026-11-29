// Shared helper of the unit tests that need a database.
//
// These tests only ever use the throw-away local PostgreSQL of scripts/dev-local-db.js. The settings below OVERWRITE
// whatever is in the environment, and are set before config/env.js loads .env (dotenv never overrides a variable that
// is already set), so a test can never reach the shared Supabase database.
//
// Run: 1) node scripts/dev-local-db.js      (keep it running, from server/)
//      2) npm test                          (without step 1 the database suites are skipped)
//
// Import this file first, then load the code under test with `await import(...)`.

Object.assign(process.env, {
  DB_HOST: '127.0.0.1',
  DB_PORT: '55432',
  DB_USER: 'postgres',
  DB_PASSWORD: 'localtest',
  DB_NAME: 'educonnect',
  DB_SSL: 'false',
  STORAGE_DRIVER: 'local',
  SMTP_HOST: '',
});
process.env.JWT_SECRET ||= 'unit-test-only';

const { pool } = await import('../config/db.js');

async function reachable() {
  try {
    await pool.query('SELECT 1 FROM users LIMIT 1');
    return true;
  } catch {
    return false;
  }
}

/** `false` when the local database is running, otherwise the reason shown for the skipped suite. */
export const skipReason = (await reachable())
  ? false
  : 'local test database is not running (node scripts/dev-local-db.js)';

const realQuery = pool.query;
const realConnect = pool.connect;

/**
 * Every test of the calling suite runs inside one transaction that is rolled back afterwards. The pool is redirected
 * to that single connection; a BEGIN / COMMIT / ROLLBACK of the code under test becomes a savepoint.
 */
export function rollbackEachTest({ beforeEach, afterEach, after }) {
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

  after(() => pool.end());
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

/** Matches an AppError by status, code and (optionally) details. */
export const appError = (status, code, details) => (err) => {
  if (err.status !== status || err.code !== code) return false;
  return details === undefined || JSON.stringify(err.details) === JSON.stringify(details);
};
