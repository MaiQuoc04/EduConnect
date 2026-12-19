// DEVELOPMENT ONLY – throw-away local PostgreSQL for testing endpoints that WRITE data (UC-10, UC-11…), so tests
// never touch the shared Supabase database. No Docker and no PostgreSQL install needed.
//
// Setup (once; --no-save keeps package.json unchanged, run it again after a plain `npm install`):
//   npm install --no-save embedded-postgres@17.2.0-beta.15
// Start (from server/; about 1 minute to load; keeps running until Ctrl+C, then stops and deletes the database):
//   node scripts/dev-local-db.js            schema v0.3 + the FULL sample data (scripts/seed-full), port 55433
// This is the only sample data of the project: the same accounts, classes and timetable as the shared database, also
// used by the Vitest tests (tests/helpers/localDb.js). The old small seed (accounts lannt, baopg, huynq…) was deleted
// on 15/12/2026; do not bring it back. `--full` is still accepted and changes nothing.
// Point a server at it WITHOUT editing .env (dotenv never overrides variables already set), e.g. in Git Bash:
//   DB_HOST=127.0.0.1 DB_PORT=55433 DB_USER=postgres DB_PASSWORD=localtest DB_NAME=educonnect DB_SSL=false \
//   STORAGE_DRIVER=local SMTP_HOST= PORT=5099 node src/server.js
//
// This script can only ever write to its own temporary instance: seed-full runs in child processes that do load .env,
// but with every DB_* variable set to this instance first (see seedFull).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const unknown = process.argv.slice(2).filter((a) => a !== '--full');
if (unknown.length) {
  console.error(`Unknown option ${unknown.join(' ')}. The local database always holds the full sample data (seed-full); there is no other mode.`);
  process.exit(1);
}
// DEV_DB_PORT: another port when 55433 is taken (Anh, kept from develop).
const PORT = Number(process.env.DEV_DB_PORT) || 55433;
const PASSWORD = 'localtest';
const DATABASE = 'educonnect';
const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoDatabaseDir = path.resolve(scriptsDir, '../../database');
const dataDir = path.join(os.tmpdir(), `educonnect-dev-pg-${process.pid}`);
const filesDir = path.join(os.tmpdir(), `educonnect-dev-files-${process.pid}`); // backup + attachment files of seed-full

let EmbeddedPostgres;
try {
  ({ default: EmbeddedPostgres } = await import('embedded-postgres'));
} catch {
  console.error('embedded-postgres is not installed. Run: npm install --no-save embedded-postgres@17.2.0-beta.15');
  process.exit(1);
}

// Puts the tables seed-full keeps in the state of seed-full/kept-shared.json. Roles, grade levels, event
// categories and period times are replaced only when they differ from what the schema file creates.
async function loadKept(db) {
  const { tables } = JSON.parse(fs.readFileSync(path.join(scriptsDir, 'seed-full', 'kept-shared.json'), 'utf8'));
  const keys = { roles: 'role_id', grade_levels: 'grade_level_id', event_categories: 'category_id', time_slots: 'slot_id' };
  const replace = [];
  for (const [table, key] of Object.entries(keys)) {
    const { rows: [{ same }] } = await db.query(
      `SELECT COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY "${key}") FROM "${table}" t), '[]') =
              (SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x."${key}"), '[]') FROM jsonb_populate_recordset(NULL::"${table}", $1) x) AS same`,
      [JSON.stringify(tables[table])],
    );
    if (!same) replace.push(table);
  }
  replace.push('system_settings', 'school_settings', 'moderation_rules', 'school_years', 'school_events');
  await db.query('BEGIN');
  await db.query(`TRUNCATE ${replace.map((t) => `"${t}"`).join(', ')} CASCADE`);
  // The kept rows say who changed them, by user id of the shared database. run.js gives these rows to a seed-full School
  // Manager / System Admin and empties users, so the ids only have to exist until then: placeholder accounts.
  const userIds = new Set(Object.values(tables).flat().flatMap((r) => [r.created_by, r.updated_by, r.deleted_by]).filter((id) => id != null));
  await db.query(
    `INSERT INTO users (user_id, username, password_hash, full_name)
     SELECT id, 'placeholder.' || id, '-', 'Placeholder' FROM unnest($1::bigint[]) AS id`,
    [[...userIds]],
  );
  for (const table of Object.keys(tables)) {
    if (!replace.includes(table)) continue;
    await db.query(`INSERT INTO "${table}" OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_recordset(NULL::"${table}", $1)`, [JSON.stringify(tables[table])]);
  }
  await db.query('COMMIT');
  console.log(`Kept tables from kept-shared.json (replaced: ${replace.join(', ')}).`);
}

// Runs scripts/seed-full/backup.js then run.js --confirm in child processes whose DB_* variables point at
// this instance (dotenv never overrides variables already set, so server/.env is not used for the database).
function seedFull() {
  const childEnv = {
    ...process.env,
    DB_HOST: '127.0.0.1', DB_PORT: String(PORT), DB_USER: 'postgres', DB_PASSWORD: PASSWORD, DB_NAME: DATABASE,
    DB_SSL: 'false', DB_SSL_CA: '', STORAGE_DRIVER: 'local', UPLOAD_DIR: path.join(filesDir, 'uploads'),
    JWT_SECRET: process.env.JWT_SECRET || 'local-seed-only',
  };
  // Guard: seed-full empties the database it is given – never anything but this local instance.
  if (childEnv.DB_HOST !== '127.0.0.1' || childEnv.DB_PORT !== String(PORT)) throw new Error(`seed-full may only run on 127.0.0.1:${PORT}, the throw-away instance this script just started`);
  const run = (script, args) => {
    const r = spawnSync(process.execPath, [path.join(scriptsDir, 'seed-full', script), ...args], {
      cwd: path.resolve(scriptsDir, '..'), env: childEnv, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    });
    if (r.status !== 0) {
      console.error(r.stdout);
      throw new Error(`seed-full/${script} failed`);
    }
    return r.stdout;
  };
  const backup = path.join(filesDir, 'backup');
  run('backup.js', [backup]);
  const out = run('run.js', ['--backup', backup, '--confirm']);
  const done = out.split('\n').filter((l) => /^(Database|Attendance|Uploaded)/.test(l));
  console.log(done.join('\n'));
}

const epg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: PASSWORD,
  port: PORT,
  persistent: false, // the data folder is deleted on stop
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'timezone=Asia/Ho_Chi_Minh'],
});

async function stop() {
  console.log('Stopping and deleting the local database…');
  await epg.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(filesDir, { recursive: true, force: true });
  process.exit(0);
}

await epg.initialise();
await epg.start();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
await epg.createDatabase(DATABASE);

const client = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', password: PASSWORD, database: DATABASE });
await client.connect();
await client.query(fs.readFileSync(path.join(repoDatabaseDir, 'educonnect_schema_v0.3.sql'), 'utf8'));
// The tables seed-full keeps come from the shared database (snapshot seed-full/kept-shared.json, written by
// seed-full/export-kept.js); seed-full then empties everything else and builds the full data.
await loadKept(client);
await client.end();
seedFull();
const check = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', password: PASSWORD, database: DATABASE });
await check.connect();
const { rows: [{ users, classes }] } = await check.query(
  'SELECT (SELECT COUNT(*)::int FROM users) AS users, (SELECT COUNT(*)::int FROM classes) AS classes',
);
await check.end();
console.log(`Full sample data: ${users} accounts, ${classes} classes.`);
console.log(`READY: local PostgreSQL on 127.0.0.1:${PORT}, database ${DATABASE} (data in ${dataDir}). Ctrl+C to stop.`);
setInterval(() => {}, 1 << 30);
