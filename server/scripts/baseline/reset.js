// Resets a database to a baseline made by dump.js: after a demo, every row, status and sequence is back exactly as it
// was when the baseline was taken (so the same demo script can be played again, with the same new ids).
//
//   Local demo database (local-db.js):
//     node scripts/baseline/reset.js --local --baseline <baseline.sql>
//   Any other database (the shared Supabase one at a meeting) – every server using it must be stopped first:
//     node scripts/baseline/reset.js --baseline <baseline.sql> --target <host>:<port>/<database> --servers-stopped
//
// How: ONE transaction drops everything in public, runs the baseline file and commits. If anything fails, it rolls
// back and the database stays as it was before the command. Then the result is compared with the baseline's
// fingerprint (<baseline>.fingerprint.json, next to the .sql): the reset counts as done only if it says IDENTICAL.
// Storage files are not touched: the app never deletes stored files of existing rows, so a demo only leaves unused
// new files behind (server/scripts/clean-orphan-uploads.js removes them if needed).
import fs from 'node:fs';
import { LOCAL_TARGET, useLocalDb } from './local-config.js';
import { compareFingerprints, takeFingerprint } from './fingerprint-lib.js';

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const local = args.includes('--local');
const baseline = opt('--baseline');
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};

if (!baseline) fail('Usage: reset.js --local --baseline <file.sql>   or   reset.js --baseline <file.sql> --target <host>:<port>/<db> --servers-stopped');
if (local) useLocalDb();
const { env } = await import('../../src/config/env.js');
const actual = `${env.db.host}:${env.db.port}/${env.db.database}`;
const target = local ? LOCAL_TARGET : opt('--target');
if (!target) fail('Say which database to reset: --local, or --target <host>:<port>/<database>.');
if (target !== actual) fail(`Refused: --target ${target} but the DB_* variables point at ${actual}`);
if (!local && !args.includes('--servers-stopped')) {
  fail(`Refused: ${actual} is not the local demo database. Stop EVERY server that uses it (VPS, each member's
npm run dev), then add --servers-stopped.`);
}

const sql = fs.readFileSync(baseline, 'utf8');
const fpFile = baseline.replace(/\.sql$/, '.fingerprint.json');
if (!fs.existsSync(fpFile)) fail(`Missing ${fpFile}: the fingerprint of the baseline is needed to check the reset.`);
const expected = JSON.parse(fs.readFileSync(fpFile, 'utf8'));
const parts = sql.split('\n--;;\n');
if (!sql.startsWith('-- EduConnect – baseline') || parts.filter((p) => p.trim() === 'COMMIT;').length !== 1
  || parts.at(-2)?.trim() !== 'COMMIT;') {
  fail(`${baseline} is not a baseline written by dump.js (or it was edited).`);
}

const { pool } = await import('../../src/config/db.js');
const c = await pool.connect();
c.on('notice', () => {}); // the file's own BEGIN inside our transaction only raises a warning
const started = Date.now();
let committed = false;
try {
  // A running EduConnect server keeps one connection that LISTENs for notifications: refuse while one is there.
  const servers = (await c.query(`SELECT pid, client_addr::text AS addr, backend_start::text AS since FROM pg_stat_activity
    WHERE datname = current_database() AND pid <> pg_backend_pid() AND query ILIKE 'LISTEN notification_recipients%'`)).rows;
  if (servers.length) {
    fail(`Refused: ${servers.length} EduConnect server(s) still connected to ${actual} (since ${servers.map((s) => s.since).join(', ')}).
Stop them (Ctrl+C on npm run dev, pm2 stop on the VPS), wait a few seconds, then run this again.`);
  }

  console.log(`Resetting ${actual} to ${baseline}`);
  await c.query('BEGIN');
  await c.query(`SET LOCAL lock_timeout = '15s'`);
  // Everything in public (not the schema itself, which keeps Supabase's default privileges), extension objects excluded.
  await c.query(`DO $$ DECLARE r RECORD; BEGIN
    FOR r IN SELECT c.oid::regclass AS name, c.relkind FROM pg_class c
             WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
               AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e') LOOP
      EXECUTE format(CASE r.relkind WHEN 'v' THEN 'DROP VIEW IF EXISTS %s CASCADE' WHEN 'm' THEN 'DROP MATERIALIZED VIEW IF EXISTS %s CASCADE'
        WHEN 'f' THEN 'DROP FOREIGN TABLE IF EXISTS %s CASCADE' ELSE 'DROP TABLE IF EXISTS %s CASCADE' END, r.name);
    END LOOP;
    FOR r IN SELECT c.oid::regclass AS name FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'S'
               AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e') LOOP
      EXECUTE format('DROP SEQUENCE IF EXISTS %s CASCADE', r.name);
    END LOOP;
    FOR r IN SELECT p.oid::regprocedure AS name FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
               AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') LOOP
      EXECUTE format('DROP ROUTINE IF EXISTS %s CASCADE', r.name);
    END LOOP;
    FOR r IN SELECT t.oid::regtype AS name FROM pg_type t WHERE t.typnamespace = 'public'::regnamespace AND t.typtype IN ('e', 'd', 'c', 'r')
               AND NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.reltype = t.oid)
               AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = t.oid AND d.deptype = 'e') LOOP
      EXECUTE format('DROP TYPE IF EXISTS %s CASCADE', r.name);
    END LOOP;
  END $$`);

  // The baseline file, in chunks of whole statements. Its COMMIT (last statement) commits the drop and the load together.
  const CHUNK = 4 * 1024 * 1024;
  let buf = '';
  let sent = 0;
  for (const p of parts) {
    buf += `${p}\n`;
    if (buf.length >= CHUNK) {
      await c.query(buf);
      sent += buf.length;
      buf = '';
      process.stdout.write(`\r  ${(sent / 1048576).toFixed(1)} / ${(sql.length / 1048576).toFixed(1)} MB`);
    }
  }
  await c.query(buf);
  committed = true;
  console.log(`\n  loaded in ${((Date.now() - started) / 1000).toFixed(1)} s, checking…`);

  const diffs = compareFingerprints(expected, await takeFingerprint(c));
  if (diffs.length) {
    for (const d of diffs) console.error(`  DIFF ${d.summary}`);
    console.error(`RESET NOT IDENTICAL to the baseline (${diffs.length} difference(s)). Do not demo on it; run the reset again.`);
    process.exitCode = 3;
  } else {
    console.log(`IDENTICAL to the baseline taken ${expected.meta.at}. Done in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
    console.log('Now start the server(s) again; everyone reloads the page and signs in again if asked.');
  }
} catch (err) {
  if (!committed) {
    await c.query('ROLLBACK').catch(() => {});
    console.error(`\nReset failed, NOTHING changed (rolled back): ${err.message}`);
  } else console.error(`\nReset committed but the check failed: ${err.message}. Run fingerprint.js --compare by hand.`);
  process.exitCode = 1;
} finally {
  c.release();
  await pool.end();
}
