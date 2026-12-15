// Fingerprint of the database in the DB_* variables (see fingerprint-lib.js), or a comparison of two saved ones.
//   node scripts/baseline/fingerprint.js <out.json>            database of server/.env (or the DB_* variables)
//   node scripts/baseline/fingerprint.js --local <out.json>    the local demo database (local-db.js)
//   node scripts/baseline/fingerprint.js --compare a.json b.json
import fs from 'node:fs';
import { compareFingerprints, takeFingerprint } from './fingerprint-lib.js';

if (process.argv[2] === '--compare') {
  const [a, b] = [process.argv[3], process.argv[4]].map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const diffs = compareFingerprints(a, b);
  for (const d of diffs) console.log(`DIFF ${d.summary}\n  A: ${d.a?.slice(0, 400)}\n  B: ${d.b?.slice(0, 400)}`);
  console.log(diffs.length ? `${diffs.length} difference(s)` : `IDENTICAL (${Object.keys(a).length - 1} items compared)`);
  process.exit(diffs.length ? 2 : 0);
}

const args = process.argv.slice(2);
if (args.includes('--local')) (await import('./local-config.js')).useLocalDb(); // the local demo database (local-db.js)
const { pool } = await import('../../src/config/db.js');
const out = args.find((a) => !a.startsWith('--')) ?? 'fingerprint.json';
const c = await pool.connect();
try {
  const fp = await takeFingerprint(c);
  fs.writeFileSync(out, JSON.stringify(fp, null, 1));
  console.log(`Fingerprint of ${fp.meta.db} at ${fp.meta.at} written to ${out}`);
} finally {
  c.release();
  await pool.end();
}
