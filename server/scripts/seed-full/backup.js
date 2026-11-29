// Backs up every table of the database in server/.env to JSON files (one per table + manifest.json), before
// scripts/seed-full/run.js empties it. Read only. The files hold password hashes: keep them out of git.
//   node scripts/seed-full/backup.js [folder]     default: <home>/educonnect-db-backup/<date-time>
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { env } from '../../src/config/env.js';
import { pool } from '../../src/config/db.js';

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const dir = path.resolve(process.argv[2] ?? path.join(os.homedir(), 'educonnect-db-backup', stamp));

try {
  await fs.mkdir(dir, { recursive: true });
  const { rows: tables } = await pool.query(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`,
  );
  const manifest = { createdAt: new Date().toISOString(), database: `${env.db.host}/${env.db.database}`, tables: {} };
  for (const { name } of tables) {
    const { rows } = await pool.query(`SELECT * FROM "${name}"`);
    await fs.writeFile(path.join(dir, `${name}.json`), JSON.stringify(rows));
    manifest.tables[name] = rows.length;
  }
  await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`Backup of ${tables.length} tables written to ${dir}`);
  console.log(Object.entries(manifest.tables).map(([t, n]) => `${t}=${n}`).join('  '));
} catch (err) {
  console.error('Backup failed:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
