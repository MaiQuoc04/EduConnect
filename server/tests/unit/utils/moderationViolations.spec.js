// Report 5.1, sheet "moderation" (FE-08, AnhNT): reportCategory() – utils/moderationViolations.js, UTC001..UTC006.
// The category of a violation decided from the pending reports of one content (docs/moderation-plan.md "Luồng báo
// cáo", business-rules §17). Converted from src/utils/moderationViolations.test.js (node:test) on 11/12/2026: same 6
// cases, same expected results (docs/testing-guide.md, sections 5-7, 10 and 11).
//
// A pure function, so there is no skipReason and no rollbackEachTest(): every case passes whether or not the local
// database is running, and the sheet gives Pre-conditions N/A for all six. localDb.js is still imported FIRST, and
// not for the data: loading moderationViolations.js loads students.service.js and, through it, utils/moderationRules.js,
// whose cache.start() reads the rules at import time. Without localDb.js that read would go to the database named in
// .env (the shared Supabase DB); with it, it goes to the throw-away local full-data DB on 55433 (or fails, fail-open,
// when that is not running). No account, class or table of the sample data is used. The pool is closed at the end so
// the run does not wait for its idle connection.
// The tie order comes from the exported VIOLATION_REASON_ORDER, never re-typed here.
import { afterAll, describe, expect, test } from 'vitest';
import '../../helpers/localDb.js'; // ALWAYS first

const { reportCategory, VIOLATION_REASON_ORDER } = await import('@src/utils/moderationViolations.js');
const { pool } = await import('@src/config/db.js');

afterAll(() => pool.end());

describe('reportCategory() – utils/moderationViolations.js', () => {
  test('UTC001 the reason chosen by the most reporters', () => {
    expect(reportCategory([{ reason: 'HARASSMENT', count: 3 }, { reason: 'SPAM', count: 1 }])).toBe('HARASSMENT');
  });

  test('UTC002 a tie goes to the first reason in VIOLATION_REASON_ORDER, not to the first one sent', () => {
    expect(VIOLATION_REASON_ORDER.indexOf('HARASSMENT') < VIOLATION_REASON_ORDER.indexOf('SPAM')).toBe(true);
    expect(reportCategory([{ reason: 'SPAM', count: 2 }, { reason: 'HARASSMENT', count: 2 }])).toBe('HARASSMENT');
  });

  test('UTC003 NEEDS_SUPPORT is never a violation, even when more people chose it', () => {
    expect(VIOLATION_REASON_ORDER.includes('NEEDS_SUPPORT')).toBe(false);
    expect(reportCategory([{ reason: 'NEEDS_SUPPORT', count: 5 }, { reason: 'SPAM', count: 1 }])).toBe('SPAM');
  });

  test('UTC004 only NEEDS_SUPPORT: nothing to record', () => {
    expect(reportCategory([{ reason: 'NEEDS_SUPPORT', count: 4 }])).toBe(null);
  });

  test('UTC005 no report at all', () => {
    expect(reportCategory([])).toBe(null);
  });

  test('UTC006 a reason outside the list is ignored and a count sent as text is counted', () => {
    expect(reportCategory([{ reason: 'UNKNOWN_REASON', count: 9 }, { reason: 'SPAM', count: '1' }])).toBe('SPAM');
  });
});
