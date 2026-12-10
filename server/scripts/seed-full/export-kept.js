// Writes scripts/seed-full/kept-shared.json: the tables seed-full KEEPS (run.js readKeep) as they are on the database
// in server/.env (the shared one). `node scripts/dev-local-db.js --full` loads this file into its local instance before
// running seed-full, so the local full data is the same as the shared database. READ ONLY (one READ ONLY transaction).
// Only configuration, no personal data: roles, grade levels, event categories, period times, settings, moderation
// rules, the school calendar and the school years it refers to. Run again (in server/) when the lead changes them:
//   node scripts/seed-full/export-kept.js
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../../src/config/db.js';

export const KEPT_TABLES = [
  ['roles', 'role_id'], ['grade_levels', 'grade_level_id'], ['event_categories', 'category_id'], ['time_slots', 'slot_id'],
  ['system_settings', 'setting_key'], ['school_settings', 'setting_key'], ['moderation_rules', 'rule_id'],
  ['school_years', 'school_year_id'], ['school_events', 'event_id'],
];

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'kept-shared.json');
const db = await pool.connect();
try {
  await db.query('BEGIN READ ONLY');
  const data = { exportedAt: new Date().toISOString(), tables: {} };
  for (const [table, key] of KEPT_TABLES) {
    data.tables[table] = (await db.query(`SELECT * FROM "${table}" ORDER BY "${key}"`)).rows;
  }
  await db.query('ROLLBACK');
  await fs.writeFile(out, `${JSON.stringify(data, null, 1)}\n`);
  console.log(`Written ${out}:`, Object.entries(data.tables).map(([t, r]) => `${t}=${r.length}`).join('  '));
} finally {
  db.release();
  await pool.end();
}
