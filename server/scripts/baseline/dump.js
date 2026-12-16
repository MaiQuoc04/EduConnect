// Dumps the whole `public` schema of the database in server/.env (structure + every row + sequence positions) into
// ONE .sql file that rebuilds it on an EMPTY database: a fresh Supabase project or a plain PostgreSQL 17.
// Read only: everything is read in one REPEATABLE READ READ ONLY transaction, so the file is one consistent moment
// even if someone writes while it runs. The file holds password hashes and personal data: never commit it.
//
//   node scripts/baseline/dump.js [output.sql]            database of server/.env
//   node scripts/baseline/dump.js --local [output.sql]    the local demo database (local-db.js)
// Also writes <output>.fingerprint.json, taken in the SAME snapshot: reset.js checks every reset against it.
//
// Written without pg_dump (not installed here): DDL comes from PostgreSQL's own pg_get_* functions, values from
// quote_nullable(), which round-trips every column type used in this schema. Load it with reset.js.
import fs from 'node:fs';
import path from 'node:path';
import { takeFingerprint } from './fingerprint-lib.js';

const args = process.argv.slice(2);
if (args.includes('--local')) (await import('./local-config.js')).useLocalDb(); // the local demo database
const { pool } = await import('../../src/config/db.js');

const stamp = new Date().toISOString().slice(0, 10);
const out = path.resolve(args.find((a) => !a.startsWith('--')) ?? `educonnect_baseline_${stamp}.sql`);
const BATCH = 500;
const STMT_END = '\n--;;\n'; // after every statement: lets reset.js send whole statements in chunks

const FETCH = 2000; // rows per round trip: one huge result (e.g. 140,000 attendance rows) gets cut by the pooler
const c = await pool.connect();
let lost = null;
c.on('error', (err) => { lost = err; }); // a dropped connection must end in the catch below, not crash the process
const fd = fs.openSync(out, 'w');
const w = (s) => fs.writeSync(fd, s);
const stmt = (s) => w(`${s.trim()}${STMT_END}`);
const q = async (sql, params) => (await c.query(sql, params)).rows;
const ident = (s) => `"${s.replace(/"/g, '""')}"`;

try {
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await c.query(`SET LOCAL TimeZone = 'Asia/Ho_Chi_Minh'`);
  // If this client disappears mid-dump (network, pooler, Ctrl+C), the server ends the transaction after 60 s instead
  // of keeping its read locks on every table – such a left-over session blocks reset.js (seen 16/12/2026).
  await c.query(`SET LOCAL idle_in_transaction_session_timeout = '60s'`);
  const [{ now, version }] = await q(`SELECT now()::text AS now, version() AS version`);

  const tables = await q(`SELECT c.oid, c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname`);
  const views = await q(`SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('v', 'm', 'p', 'f')`);
  const types = await q(`SELECT count(*)::int n FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typtype IN ('e', 'd', 'c', 'r') AND NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.reltype = t.oid)`);
  if (views[0].n || types[0].n) throw new Error('public has views/partitions/foreign tables or custom types: dump.js does not handle them yet');

  w(`-- EduConnect – baseline of the shared database (public schema: structure + data + sequence positions).
-- Taken ${now} from ${version.split(',')[0]}.
-- Run on an EMPTY database (no table in public): it refuses otherwise. One transaction: all or nothing.
-- Load or reset with: node scripts/baseline/reset.js --baseline <this file> ...  (or psql -v ON_ERROR_STOP=1 -f <this file>)
-- Contains password hashes and personal data: NEVER commit or share this file.
-- Tables: ${tables.length}.
${STMT_END}`);
  stmt(`SET client_encoding = 'UTF8';`);
  stmt(`SET standard_conforming_strings = on;`);
  stmt(`SET check_function_bodies = false;`);
  stmt(`SET TimeZone = 'Asia/Ho_Chi_Minh';`);
  stmt(`SET search_path = public, pg_catalog;`);
  stmt(`BEGIN;`);
  stmt(`DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public' AND c.relkind IN ('r', 'S', 'v', 'm', 'p')) THEN
    RAISE EXCEPTION 'public is not empty: this baseline only runs on an empty database';
  END IF;
END $$;`);
  // The shared database stores times in Vietnam time (set on the database, not the role).
  stmt(`DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET TimeZone = %L', current_database(), 'Asia/Ho_Chi_Minh'); END $$;`);

  // 1. Functions (trigger functions; plpgsql bodies are not checked against tables at creation time).
  for (const f of await q(`SELECT pg_get_functiondef(p.oid) def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' ORDER BY p.proname`)) stmt(`${f.def};`);

  // 2. Tables: columns, defaults, NOT NULL, identity (sequence name and options kept). Constraints come after the data.
  const meta = {};
  for (const t of tables) {
    const cols = await q(`SELECT a.attname, format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull, a.attidentity,
        a.attgenerated, pg_get_expr(d.adbin, d.adrelid) AS def,
        CASE WHEN a.attcollation <> 0 AND a.attcollation <> ty.typcollation THEN co.collname END AS coll,
        s.relname AS seq, sq.seqstart::text, sq.seqincrement::text, sq.seqmin::text, sq.seqmax::text, sq.seqcache::text,
        sq.seqcycle, sq.seqtypid::regtype::text AS seqtype -- ::text: db.js turns BIGINT into a JS Number (loses 2^63-1)
      FROM pg_attribute a
      JOIN pg_type ty ON ty.oid = a.atttypid
      LEFT JOIN pg_collation co ON co.oid = a.attcollation
      LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      LEFT JOIN pg_depend dp ON dp.refobjid = a.attrelid AND dp.refobjsubid = a.attnum AND dp.classid = 'pg_class'::regclass AND dp.deptype = 'i'
      LEFT JOIN pg_class s ON s.oid = dp.objid AND s.relkind = 'S'
      LEFT JOIN pg_sequence sq ON sq.seqrelid = s.oid
      WHERE a.attrelid = $1 AND a.attnum > 0 AND NOT a.attisdropped AND (dp.objid IS NULL OR s.oid IS NOT NULL)
      ORDER BY a.attnum`, [t.oid]);
    if (cols.some((x) => x.attgenerated)) throw new Error(`${t.relname}: generated columns are not handled`);
    meta[t.relname] = cols;
    const lines = cols.map((x) => {
      let l = `  ${ident(x.attname)} ${x.type}`;
      if (x.coll) l += ` COLLATE ${ident(x.coll)}`;
      if (x.attidentity) {
        // An identity sequence takes the column's type ("AS type" here is rejected as redundant): check they match.
        if (x.seqtype !== x.type) throw new Error(`${t.relname}.${x.attname}: sequence type ${x.seqtype} differs from column type ${x.type}`);
        l += ` GENERATED ${x.attidentity === 'a' ? 'ALWAYS' : 'BY DEFAULT'} AS IDENTITY (SEQUENCE NAME public.${ident(x.seq)}`
          + ` START WITH ${x.seqstart} INCREMENT BY ${x.seqincrement} MINVALUE ${x.seqmin} MAXVALUE ${x.seqmax}`
          + ` CACHE ${x.seqcache}${x.seqcycle ? ' CYCLE' : ' NO CYCLE'})`;
      } else if (x.def != null) l += ` DEFAULT ${x.def}`;
      if (x.attnotnull) l += ' NOT NULL';
      return l;
    });
    stmt(`CREATE TABLE public.${ident(t.relname)} (\n${lines.join(',\n')}\n);`);
  }
  // Sequences not owned by an identity column (none today, kept for safety).
  const loose = await q(`SELECT s.relname FROM pg_class s JOIN pg_namespace n ON n.oid = s.relnamespace
    WHERE n.nspname = 'public' AND s.relkind = 'S'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = s.oid AND d.deptype = 'i')`);
  if (loose.length) throw new Error(`sequences not tied to identity columns: ${loose.map((s) => s.relname)}`);

  // 3. Data, in physical order (same order a plain SELECT returns today), before constraints/triggers so the
  //    insert order does not matter and no trigger fires (no pg_notify storm, no updated_at rewrite).
  const counts = {};
  for (const t of tables) {
    const cols = meta[t.relname];
    const colList = cols.map((x) => ident(x.attname)).join(', ');
    const tuple = cols.map((x) => `quote_nullable(${ident(x.attname)})`).join(`, ',', `);
    // A cursor inside the same snapshot, read FETCH rows at a time.
    await c.query(`DECLARE dump_rows NO SCROLL CURSOR FOR SELECT concat('(', ${tuple}, ')') AS v FROM public.${ident(t.relname)} ORDER BY ctid`);
    w(`-- ${t.relname}\n`);
    let n = 0;
    for (;;) {
      const rows = await q(`FETCH ${FETCH} FROM dump_rows`);
      if (!rows.length) break;
      for (let i = 0; i < rows.length; i += BATCH) {
        const chunk = rows.slice(i, i + BATCH).map((r) => r.v).join(',\n');
        stmt(`INSERT INTO public.${ident(t.relname)} (${colList}) VALUES\n${chunk};`);
      }
      n += rows.length;
    }
    await c.query('CLOSE dump_rows');
    counts[t.relname] = n;
  }

  // 4. Sequence positions exactly as they are (is_called included), so the next new id is the same as today.
  for (const t of tables) for (const x of meta[t.relname]) if (x.seq) {
    const [s] = await q(`SELECT last_value::text AS v, is_called FROM public.${ident(x.seq)}`);
    stmt(`SELECT pg_catalog.setval('public.${ident(x.seq)}', ${s.v}, ${s.is_called});`);
  }

  // 5. Constraints: primary keys, unique, check, then foreign keys (names kept).
  const cons = await q(`SELECT co.conrelid::regclass::text AS tbl, co.conname, co.contype, pg_get_constraintdef(co.oid) AS def
    FROM pg_constraint co JOIN pg_namespace n ON n.oid = co.connamespace
    WHERE n.nspname = 'public' AND co.conrelid <> 0
    ORDER BY CASE co.contype WHEN 'p' THEN 1 WHEN 'u' THEN 2 WHEN 'x' THEN 3 WHEN 'c' THEN 4 WHEN 'f' THEN 5 ELSE 6 END,
             co.conrelid::regclass::text, co.conname`);
  const kinds = new Set(cons.map((x) => x.contype));
  for (const k of kinds) if (!'puxcf'.includes(k)) throw new Error(`constraint type ${k} not handled`);
  // A CHECK written as `col IN ('A', 'B')` on a VARCHAR column is printed back as
  // `(col)::text = ANY ((ARRAY['A'::character varying, ...])::text[])`, which PostgreSQL re-reads as a slightly
  // different expression (same values accepted, different stored tree – pg_dump has the same quirk). Writing it back
  // as `col IN (...)` rebuilds the original tree exactly (checked with fingerprint.js).
  const IN_LIST = /\(\((\w+)\)::text = ANY \(\(ARRAY\[((?:'(?:[^']|'')*'::character varying(?:, )?)+)\]\)::text\[\]\)\)/g;
  const toIn = (def) => def.replace(IN_LIST, (_, col, list) => `(${col} IN (${list.replace(/::character varying/g, '')}))`);
  for (const x of cons) {
    const def = x.contype === 'c' ? toIn(x.def) : x.def;
    stmt(`ALTER TABLE ONLY public.${x.tbl.replace(/^public\./, '')} ADD CONSTRAINT ${ident(x.conname)} ${def};`);
  }

  // 6. Other indexes (not created by a constraint).
  for (const x of await q(`SELECT pg_get_indexdef(i.indexrelid) AS def, ic.relname
      FROM pg_index i JOIN pg_class ic ON ic.oid = i.indexrelid JOIN pg_namespace n ON n.oid = ic.relnamespace
      WHERE n.nspname = 'public' AND NOT EXISTS (SELECT 1 FROM pg_constraint co WHERE co.conindid = i.indexrelid AND co.contype IN ('p', 'u', 'x'))
      ORDER BY ic.relname`)) stmt(`${x.def};`);

  // 7. Triggers.
  for (const x of await q(`SELECT pg_get_triggerdef(t.oid) AS def, t.tgenabled FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND NOT t.tgisinternal ORDER BY c.relname, t.tgname`)) {
    if (x.tgenabled !== 'O') throw new Error('a trigger is not in the normal enabled state: not handled');
    stmt(`${x.def};`);
  }

  // 8. Row level security, exactly as today (on for every table except the ones listed with "off").
  for (const t of tables) if (t.relrowsecurity) stmt(`ALTER TABLE public.${ident(t.relname)} ENABLE ROW LEVEL SECURITY;`);
  const pol = await q(`SELECT count(*)::int n FROM pg_policies WHERE schemaname = 'public'`);
  if (pol[0].n) throw new Error('RLS policies exist: not handled');
  w(`-- RLS off: ${tables.filter((t) => !t.relrowsecurity).map((t) => t.relname).join(', ') || '(none)'}\n`);

  // 9. Privileges of the Supabase API roles (what a Supabase project grants by default). Skipped on plain PostgreSQL.
  stmt(`DO $$ DECLARE r TEXT; BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT ALL ON ALL TABLES IN SCHEMA public TO %I', r);
      EXECUTE format('GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO %I', r);
      EXECUTE format('GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO %I', r);
    END IF;
  END LOOP;
END $$;`);
  stmt(`COMMIT;`);
  w(`-- Row counts: ${JSON.stringify(counts)}\n`);
  const fpOut = out.replace(/\.sql$/i, '') + '.fingerprint.json';
  fs.writeFileSync(fpOut, JSON.stringify(await takeFingerprint(c, { inTransaction: true }), null, 1));
  await c.query('ROLLBACK');
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`Wrote ${out}\n  and ${fpOut}\n${tables.length} tables, ${total} rows, snapshot at ${now}`);
} catch (err) {
  console.error('Dump failed, no file kept:', (lost ?? err).message);
  process.exitCode = 1;
} finally {
  fs.closeSync(fd);
  if (process.exitCode) fs.rmSync(out, { force: true }); // never leave half a baseline behind
  c.release(lost ?? undefined);
  await pool.end().catch(() => {});
}
