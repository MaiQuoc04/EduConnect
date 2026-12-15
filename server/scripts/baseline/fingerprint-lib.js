// Fingerprint of the public schema: structure (columns, constraints, indexes, triggers, functions, RLS), sequence
// positions, and an md5 of every table's rows. Two databases with the same fingerprint hold the same schema and the
// same data. Read only (one REPEATABLE READ READ ONLY transaction on the client it is given).

// inTransaction: the caller already holds a REPEATABLE READ transaction (dump.js: same snapshot as the dump).
export async function takeFingerprint(c, { inTransaction = false } = {}) {
  const q = async (sql, p) => (await c.query(sql, p)).rows;
  if (!inTransaction) await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await c.query(`SET LOCAL TimeZone = 'Asia/Ho_Chi_Minh'`);
    const fp = { meta: (await q(`SELECT now()::text AS at, current_database() AS db`))[0] };
    fp.dbTimeZone = (await q(`SELECT s.setconfig FROM pg_db_role_setting s JOIN pg_database d ON d.oid = s.setdatabase
      WHERE d.datname = current_database() AND s.setrole = 0`))[0]?.setconfig?.filter((x) => x.startsWith('TimeZone=')) ?? [];
    fp.functions = await q(`SELECT p.proname, md5(pg_get_functiondef(p.oid)) AS def FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' ORDER BY 1`);
    fp.constraints = (await q(`SELECT conrelid::regclass::text || ' ' || conname || ' ' || pg_get_constraintdef(oid) AS d
      FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1`)).map((r) => r.d);
    fp.indexes = (await q(`SELECT indexdef AS d FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1`)).map((r) => r.d);
    fp.triggers = (await q(`SELECT pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text AS d FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid WHERE c.relnamespace = 'public'::regnamespace AND NOT t.tgisinternal ORDER BY 1`)).map((r) => r.d);
    fp.rlsOff = (await q(`SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
      AND NOT relrowsecurity ORDER BY 1`)).map((r) => r.relname);
    fp.policies = await q(`SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' ORDER BY 1, 2`);
    fp.otherObjects = await q(`SELECT relkind, count(*)::int n FROM pg_class WHERE relnamespace = 'public'::regnamespace GROUP BY 1 ORDER BY 1`);
    fp.sequences = [];
    for (const { relname } of await q(`SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'S' ORDER BY 1`)) {
      const [s] = await q(`SELECT last_value::text AS v, is_called FROM public."${relname}"`);
      const [o] = await q(`SELECT seqstart::text, seqincrement::text, seqmax::text, seqmin::text, seqcache::text, seqcycle, seqtypid::regtype::text AS t
        FROM pg_sequence WHERE seqrelid = $1::regclass`, [`public."${relname}"`]);
      fp.sequences.push({ relname, ...s, ...o });
    }
    for (const { relname } of await q(`SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' ORDER BY 1`)) {
      const cols = await q(`SELECT a.attname, format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull, a.attidentity,
          pg_get_expr(d.adbin, d.adrelid) AS def, a.attcollation::regcollation::text AS coll
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`, [`public."${relname}"`]);
      const [data] = await q(`SELECT count(*)::int AS rows, md5(coalesce(string_agg(r, E'\\n' ORDER BY r COLLATE "C"), '')) AS md5
        FROM (SELECT t::text AS r FROM public."${relname}" t) x`);
      fp[`table:${relname}`] = { cols, ...data };
    }
    return fp;
  } finally {
    if (!inTransaction) await c.query('ROLLBACK');
  }
}

// Returns the list of differing items (empty = identical). `meta` (time, database name) is ignored.
export function compareFingerprints(a, b) {
  const diffs = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === 'meta') continue;
    const [x, y] = [JSON.stringify(a[k]), JSON.stringify(b[k])];
    if (x !== y) {
      const rows = k.startsWith('table:') ? ` (rows ${a[k]?.rows ?? '-'} -> ${b[k]?.rows ?? '-'})` : '';
      diffs.push({ item: k, summary: `${k}${rows}`, a: x, b: y });
    }
  }
  return diffs;
}
