// One-off clean-up (20/12/2026): moderation_rules.match_type is now derived from the pattern (rules.service.js
// parseRule: WORD when normalizeText gives one token, PHRASE otherwise – the same split buildRuleIndex matches with).
// Rows written before that kept the type the School Manager picked, so some say WORD for a pattern of several tokens
// (or PHRASE for one token). Only the label is wrong – the matching already ignored it – but the "Kiểu khớp" column
// of the "Quy tắc" tab shows it. This script recomputes match_type for every live rule and updates the rows that
// differ, in one transaction, then prints how many it changed. Running it twice changes nothing the second time.
//
// Run in server/ (uses the database of server/.env – check which one it points to first):
//   node scripts/moderation/fix-match-type.js            show the rows that would change, write nothing
//   node scripts/moderation/fix-match-type.js --apply    update them
// On the throw-away local database instead (node scripts/dev-local-db.js running), in Git Bash:
//   DB_HOST=127.0.0.1 DB_PORT=55433 DB_USER=postgres DB_PASSWORD=localtest DB_NAME=educonnect DB_SSL=false \
//   node scripts/moderation/fix-match-type.js --apply
// No activity log: this is a data fix, not a School Manager's change. updated_at / updated_by are left alone.
import { pool, withTransaction } from '../../src/config/db.js';
import { normalizeText } from '../../src/utils/moderation.js';

const unknown = process.argv.slice(2).filter((a) => a !== '--apply');
if (unknown.length) {
  console.error(`Unknown option ${unknown.join(' ')}. Use --apply to write, nothing to only show the changes.`);
  process.exit(1);
}
const apply = process.argv.includes('--apply');

const derive = (pattern) => (normalizeText(pattern).tokens.length === 1 ? 'WORD' : 'PHRASE');

try {
  const fixed = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT rule_id AS "ruleId", pattern, match_type AS "matchType"
       FROM moderation_rules WHERE deleted_at IS NULL ORDER BY rule_id FOR UPDATE`,
    );
    const wrong = rows
      .map((r) => ({ ...r, derived: derive(r.pattern) }))
      .filter((r) => r.derived !== r.matchType);
    for (const r of wrong) {
      console.log(`rule ${r.ruleId} ${JSON.stringify(r.pattern)}: ${r.matchType} -> ${r.derived}`);
      if (apply) {
        await client.query('UPDATE moderation_rules SET match_type = $2 WHERE rule_id = $1', [r.ruleId, r.derived]);
      }
    }
    console.log(`${rows.length} live rules checked.`);
    return wrong.length;
  });
  console.log(apply ? `${fixed} rows fixed.` : `${fixed} rows would be fixed (run again with --apply to write).`);
} catch (err) {
  console.error('Fix failed, nothing was written:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
