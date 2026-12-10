// Checks that the seed-full accounts a test uses are the same on the shared database (server/.env) as on the local
// full-data database (node scripts/dev-local-db.js --full, port 55433): docs/testing-guide.md, section 11.
// READ ONLY on the shared database (one READ ONLY transaction). Prints SAME or the differences, per account.
//   node scripts/seed-full/check-accounts.js tientdhs000421 vuhtgv000015 ph.nampd
import pg from 'pg';
import { pool } from '../../src/config/db.js';

const usernames = process.argv.slice(2);
if (!usernames.length) {
  console.error('Give the usernames: node scripts/seed-full/check-accounts.js <username> [<username> ...]');
  process.exit(1);
}

// One row per fact about an account: its fields, its roles, its children / parents, its classes (STUDYING) and the
// classes it is homeroom teacher of. Classes are named "<class> <year>", never by id.
const FACTS = `
  SELECT u.username, 'user' AS kind,
         concat_ws(' | ', u.full_name, COALESCE(u.email, 'no email'), COALESCE(u.phone, 'no phone'), u.status,
                   CASE WHEN u.must_change_password THEN 'must change password' END) AS fact
  FROM users u WHERE u.username = ANY($1)
  UNION ALL
  SELECT u.username, 'role', r.role_code || CASE WHEN ur.locked_at IS NOT NULL THEN ' (locked)' ELSE '' END
  FROM users u JOIN user_roles ur ON ur.user_id = u.user_id JOIN roles r ON r.role_id = ur.role_id
  WHERE u.username = ANY($1)
  UNION ALL
  SELECT pu.username, 'child', su.username
  FROM users pu JOIN parents p ON p.user_id = pu.user_id JOIN student_parents sp ON sp.parent_id = p.parent_id
  JOIN students s ON s.student_id = sp.student_id JOIN users su ON su.user_id = s.user_id
  WHERE pu.username = ANY($1)
  UNION ALL
  SELECT su.username, 'parent', pu.username
  FROM users su JOIN students s ON s.user_id = su.user_id JOIN student_parents sp ON sp.student_id = s.student_id
  JOIN parents p ON p.parent_id = sp.parent_id JOIN users pu ON pu.user_id = p.user_id
  WHERE su.username = ANY($1)
  UNION ALL
  SELECT u.username, 'class', c.class_name || ' ' || sy.year_name || ' ' || e.status
  FROM users u JOIN students s ON s.user_id = u.user_id JOIN class_enrollments e ON e.student_id = s.student_id
  JOIN classes c ON c.class_id = e.class_id JOIN school_years sy ON sy.school_year_id = c.school_year_id
  WHERE u.username = ANY($1)
  UNION ALL
  SELECT u.username, 'homeroom', c.class_name || ' ' || sy.year_name
  FROM users u JOIN teachers t ON t.user_id = u.user_id JOIN classes c ON c.homeroom_teacher_id = t.teacher_id
  JOIN school_years sy ON sy.school_year_id = c.school_year_id
  WHERE u.username = ANY($1) AND c.deleted_at IS NULL`;

const local = new pg.Client({ host: '127.0.0.1', port: 55433, user: 'postgres', password: 'localtest', database: 'educonnect' });
const shared = await pool.connect();
try {
  await local.connect();
  await shared.query('BEGIN READ ONLY');
  const read = async (db) => new Set((await db.query(FACTS, [usernames])).rows.map((r) => `${r.username}\t${r.kind}\t${r.fact}`));
  const [a, b] = [await read(shared), await read(local)];
  await shared.query('ROLLBACK');
  for (const name of usernames) {
    const mine = (set) => [...set].filter((f) => f.startsWith(`${name}\t`));
    const onlyShared = mine(a).filter((f) => !b.has(f));
    const onlyLocal = mine(b).filter((f) => !a.has(f));
    if (!mine(b).length) console.log(`${name}: NOT in the local full data (not a seed-full account)`);
    else if (!onlyShared.length && !onlyLocal.length) console.log(`${name}: SAME`);
    else {
      console.log(`${name}: DIFFERENT`);
      for (const f of onlyShared) console.log(`  shared only: ${f.split('\t').slice(1).join(': ')}`);
      for (const f of onlyLocal) console.log(`  local only : ${f.split('\t').slice(1).join(': ')}`);
    }
  }
} catch (err) {
  console.error(err.message.includes('ECONNREFUSED') ? 'The local full-data database is not running (node scripts/dev-local-db.js --full).' : err.message);
  process.exitCode = 1;
} finally {
  shared.release();
  await pool.end();
  await local.end().catch(() => {});
}
