// Unit tests of the rules of the automatic content check (tab "Quy tắc", moderation phase 6, FE-08, business-rules
// §17): createRule / updateRule and testRules of modules/moderation/rules.service.js, AnhNT 10/12/2026.
// Test cases: docs/testcases-5.1-phan-cua-Anh.md, sheet moderation, createRule() / updateRule() UTC026..UTC032 and
// testRules() UTC033..UTC036 (one it() per row, named by its UTC code). Not a duplicate of utils/moderation.test.js /
// utils/moderationCache.test.js (matching and cache are tested there; here the service: checks, writes, log, refresh).
// Needs the local test database (src/testing/localDb.js, node scripts/dev-local-db.js).
//
// Data used: the seed has no moderation rule; the rules a pre-condition names are inserted by the test itself.
// binhnv is the School Manager.
//
// The rules in force live in ONE in-memory copy for the whole process (utils/moderationRules.js, never waits for the
// database, fail-open). "In force at once" is checked on that copy (getModeration + checkContent). Since the copy
// outlives each test's rollback, a test that looks at it first brings it to a known state with refreshModerationRules()
// after inserting its own rules. UTC032 ("the rules are not refreshed") inserts a second rule straight in SQL without
// a refresh: had updateRule refreshed, the copy would know that rule.
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { actorOf, appError, lastLog, rollbackEachTest, skipReason, value } from '../../testing/localDb.js';

// students.service.js first: avoids the import cycle of utils/moderationNotify.js (see moderation.service.test.js).
await import('../students/students.service.js');
const { createRule, updateRule, testRules } = await import('./rules.service.js');
const { getModeration, refreshModerationRules } = await import('../../utils/moderationRules.js');
const { checkContent } = await import('../../utils/moderation.js');
const { pool } = await import('../../config/db.js');

describe('moderation rules', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  let manager;
  beforeEach(async () => {
    manager = await actorOf('binhnv', 'SCHOOL_MANAGER');
  });

  // A rule written straight in SQL (a pre-condition), not through the service.
  const insertRule = (pattern, { matchType = 'PHRASE', category = 'INAPPROPRIATE_LANGUAGE', isActive = true } = {}) =>
    value(
      `INSERT INTO moderation_rules (pattern, match_type, accent_insensitive, category, is_active, created_by)
       VALUES ($1, $2, FALSE, $3, $4, $5) RETURNING rule_id`,
      [pattern, matchType, category, isActive, manager.userId],
    );
  const ruleRow = async (ruleId) =>
    (await pool.query(
      `SELECT rule_id AS "ruleId", pattern, match_type AS "matchType", accent_insensitive AS "accentInsensitive",
              category, is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt",
              created_by AS "createdBy", updated_by AS "updatedBy", deleted_at AS "deletedAt"
       FROM moderation_rules WHERE rule_id = $1`,
      [ruleId],
    )).rows[0];
  const liveRules = (pattern) => value('SELECT COUNT(*) FROM moderation_rules WHERE pattern = $1 AND deleted_at IS NULL', [pattern]);
  const countOf = (table) => value(`SELECT COUNT(*) FROM ${table}`);
  // Does the copy of the rules in force (what comments and messages are checked with) hide this text?
  const hiddenNow = async (text) => checkContent(text, (await getModeration()).index).matched;
  const ruleLogs = () => value(`SELECT COUNT(*) FROM activity_logs WHERE action = 'MODERATION_RULE_CHANGE'`);

  describe('createRule / updateRule', () => {
    it('UTC026 create a phrase: normalised pattern, defaults, in force at once', async () => {
      assert.equal(await liveRules('đồ ngốc'), 0);

      const rule = await createRule(manager, {
        pattern: '  Đồ   NGỐC  ', matchType: 'PHRASE', category: 'INAPPROPRIATE_LANGUAGE',
      });

      const row = await ruleRow(rule.ruleId);
      assert.deepEqual(row, {
        ruleId: rule.ruleId, pattern: 'đồ ngốc', matchType: 'PHRASE', accentInsensitive: false,
        category: 'INAPPROPRIATE_LANGUAGE', isActive: true, createdAt: row.createdAt, updatedAt: null,
        createdBy: manager.userId, updatedBy: null, deletedAt: null,
      });
      assert.deepEqual(rule, {
        ruleId: row.ruleId, pattern: 'đồ ngốc', matchType: 'PHRASE', accentInsensitive: false,
        category: 'INAPPROPRIATE_LANGUAGE', isActive: true, createdAt: row.createdAt, updatedAt: null,
      });
      // The answer waited for the refreshed rules: the copy in force already hides the phrase.
      assert.equal(await hiddenNow('Bạn là đồ ngốc'), true);
      // The log holds the whole new rule, not only the op.
      assert.deepEqual(await lastLog('MODERATION_RULE_CHANGE'), {
        user_id: manager.userId,
        target_type: 'MODERATION_RULE',
        detail: {
          ruleId: rule.ruleId,
          change: {
            op: 'CREATE', pattern: 'đồ ngốc', matchType: 'PHRASE', category: 'INAPPROPRIATE_LANGUAGE',
            accentInsensitive: false, isActive: true,
          },
        },
      });
    });

    it('UTC027 a live rule with the same pattern already exists', async () => {
      await insertRule('đồ ngốc');
      const before = { rules: await countOf('moderation_rules'), logs: await ruleLogs() };

      await assert.rejects(
        createRule(manager, { pattern: 'Đồ ngốc', matchType: 'PHRASE', category: 'INAPPROPRIATE_LANGUAGE' }),
        appError(409, 'MSG_RULE_DUPLICATE'),
      );

      assert.deepEqual({ rules: await countOf('moderation_rules'), logs: await ruleLogs() }, before);
      assert.equal(await liveRules('đồ ngốc'), 1);
    });

    it('UTC028 a bare region name', async () => {
      const before = { rules: await countOf('moderation_rules'), logs: await ruleLogs() };

      await assert.rejects(
        createRule(manager, { pattern: 'Nam Kỳ', matchType: 'WORD', category: 'DISCRIMINATION' }),
        appError(400, 'MSG_RULE_REGION_NAME', { field: 'pattern' }),
      );

      assert.deepEqual({ rules: await countOf('moderation_rules'), logs: await ruleLogs() }, before);
    });

    it('UTC029 accent-free matching on a pattern shorter than 3 letters', async () => {
      const before = { rules: await countOf('moderation_rules'), logs: await ruleLogs() };

      await assert.rejects(
        createRule(manager, { pattern: 'ck', matchType: 'WORD', category: 'HARASSMENT', accentInsensitive: true }),
        appError(400, 'MSG_RULE_TOO_SHORT', { field: 'accentInsensitive' }),
      );

      assert.deepEqual({ rules: await countOf('moderation_rules'), logs: await ruleLogs() }, before);
    });

    it('UTC030 a pattern of spaces only', async () => {
      const before = { rules: await countOf('moderation_rules'), logs: await ruleLogs() };
      const body = { pattern: '   ', matchType: 'WORD', category: 'VIOLENCE' };

      await assert.rejects(createRule(manager, body), appError(400, 'MSG_REQUIRED', { field: 'pattern' }));
      await assert.rejects(createRule(manager, body), { message: 'Please enter a word or phrase.' });

      assert.deepEqual({ rules: await countOf('moderation_rules'), logs: await ruleLogs() }, before);
    });

    it('UTC031 turn a rule off: it stops hiding content at once', async () => {
      const ruleId = await insertRule('đồ ngốc');
      await refreshModerationRules();
      assert.equal(await hiddenNow('Bạn là đồ ngốc'), true);

      const rule = await updateRule(manager, ruleId, { isActive: false });

      assert.equal(rule.isActive, false);
      const row = await ruleRow(ruleId);
      assert.equal(row.isActive, false);
      assert.equal(row.updatedBy, manager.userId);
      assert.notEqual(row.updatedAt, null);
      assert.equal(await hiddenNow('Bạn là đồ ngốc'), false);
      assert.deepEqual(await lastLog('MODERATION_RULE_CHANGE'), {
        user_id: manager.userId,
        target_type: 'MODERATION_RULE',
        detail: { ruleId, change: { op: 'UPDATE', isActive: { from: true, to: false } } },
      });
    });

    it('UTC032 the values it already has: no UPDATE, no log, no refresh', async () => {
      const ruleId = await insertRule('đồ ngốc');
      await refreshModerationRules();
      const before = await ruleRow(ruleId);
      const logs = await ruleLogs();
      // Written straight in SQL after the refresh: only a new refresh would put it in the copy in force.
      await insertRule('kẻ xấu xa');
      assert.equal(await hiddenNow('Bạn là kẻ xấu xa'), false);

      const rule = await updateRule(manager, ruleId, { category: 'INAPPROPRIATE_LANGUAGE', isActive: true });

      assert.deepEqual(await ruleRow(ruleId), before); // no UPDATE: updated_at / updated_by still NULL
      assert.equal(before.updatedAt, null);
      assert.deepEqual(rule, {
        ruleId, pattern: 'đồ ngốc', matchType: 'PHRASE', accentInsensitive: false, category: 'INAPPROPRIATE_LANGUAGE',
        isActive: true, createdAt: before.createdAt, updatedAt: null,
      });
      assert.equal(await ruleLogs(), logs);
      assert.equal(await hiddenNow('Bạn là kẻ xấu xa'), false); // the rules were not refreshed
    });
  });

  describe('testRules', () => {
    const snapshot = async () => ({
      rules: await countOf('moderation_rules'),
      violations: await countOf('moderation_violations'),
      logs: await countOf('activity_logs'),
    });

    it('UTC033 a sentence that matches a live rule', async () => {
      const ruleId = await insertRule('đồ ngốc');
      const before = await snapshot();

      const result = await testRules(manager, { text: 'Bạn là đồ ngốc' });

      assert.deepEqual(result, {
        matched: true,
        category: 'INAPPROPRIATE_LANGUAGE',
        rules: [{ ruleId, pattern: 'đồ ngốc', matchType: 'PHRASE', category: 'INAPPROPRIATE_LANGUAGE' }],
      });
      assert.deepEqual(await snapshot(), before); // nothing is written
    });

    it('UTC034 a sentence that matches nothing', async () => {
      await insertRule('đồ ngốc');
      const before = await snapshot();

      assert.deepEqual(await testRules(manager, { text: 'Hôm nay lớp mình học rất vui' }), {
        matched: false, category: null, rules: [],
      });
      assert.deepEqual(await snapshot(), before);
    });

    it('UTC035 a sentence of spaces only', async () => {
      await assert.rejects(testRules(manager, { text: '   ' }), appError(400, 'MSG_REQUIRED', { field: 'text' }));
      await assert.rejects(testRules(manager, { text: '   ' }), { message: 'Please type a sentence.' });
    });

    it('UTC036 a sentence of 2001 characters', async () => {
      await assert.rejects(
        testRules(manager, { text: 'a'.repeat(2001) }),
        appError(400, 'MSG_INVALID_PARAM', { field: 'text' }),
      );
    });
  });
});
