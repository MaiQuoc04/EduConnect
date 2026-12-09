// Unit tests of reportCategory() (utils/moderationViolations.js): the category of a violation decided from the
// pending reports of one content, AnhNT 10/12/2026, docs/moderation-plan.md "Luồng báo cáo", business-rules §17.
// Test cases: docs/testcases-5.1-phan-cua-Anh.md, sheet moderation, "reportCategory()", UTC001..UTC006 (one it() per
// row, named by its UTC code). A pure function: no skipReason, no rollbackEachTest.
// localDb.js is still imported FIRST: loading moderationViolations.js loads students.service.js and, through it,
// utils/moderationRules.js, whose cache.start() reads the rules at import time. Without localDb.js that read would go
// to the database of .env (the shared Supabase DB); with it, it goes to the throw-away local DB (or fails, fail-open,
// when that is not running). The pool is closed at the end so the run does not wait for its idle connection.
// The tie order comes from the exported VIOLATION_REASON_ORDER, never re-typed here.
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import '../testing/localDb.js';

const { reportCategory, VIOLATION_REASON_ORDER } = await import('./moderationViolations.js');
const { pool } = await import('../config/db.js');

after(() => pool.end());

describe('reportCategory', () => {
  it('UTC001 the reason chosen by the most reporters', () => {
    assert.equal(reportCategory([{ reason: 'HARASSMENT', count: 3 }, { reason: 'SPAM', count: 1 }]), 'HARASSMENT');
  });

  it('UTC002 a tie goes to the first reason in VIOLATION_REASON_ORDER, not to the first one sent', () => {
    assert.equal(
      VIOLATION_REASON_ORDER.indexOf('HARASSMENT') < VIOLATION_REASON_ORDER.indexOf('SPAM'),
      true,
    );
    assert.equal(reportCategory([{ reason: 'SPAM', count: 2 }, { reason: 'HARASSMENT', count: 2 }]), 'HARASSMENT');
  });

  it('UTC003 NEEDS_SUPPORT is never a violation, even when more people chose it', () => {
    assert.equal(VIOLATION_REASON_ORDER.includes('NEEDS_SUPPORT'), false);
    assert.equal(reportCategory([{ reason: 'NEEDS_SUPPORT', count: 5 }, { reason: 'SPAM', count: 1 }]), 'SPAM');
  });

  it('UTC004 only NEEDS_SUPPORT: nothing to record', () => {
    assert.equal(reportCategory([{ reason: 'NEEDS_SUPPORT', count: 4 }]), null);
  });

  it('UTC005 no report at all', () => {
    assert.equal(reportCategory([]), null);
  });

  it('UTC006 a reason outside the list is ignored and a count sent as text is counted', () => {
    assert.equal(reportCategory([{ reason: 'UNKNOWN_REASON', count: 9 }, { reason: 'SPAM', count: '1' }]), 'SPAM');
  });
});
