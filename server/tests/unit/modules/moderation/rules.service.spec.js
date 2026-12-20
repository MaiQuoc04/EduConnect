// Report 5.1, sheet "moderation" (FE-08, AnhNT): createRule() / updateRule() UTC026..UTC032 and testRules()
// UTC033..UTC036 – rules.service.js; matchType derived from the pattern (createRule / updateRule) UTC041..UTC045 and
// previewRule() UTC046..UTC047 (20/12/2026: the client no longer sends matchType). Tab "Quy tắc", moderation phase 6, business-rules §17. Needs the local test
// database with the full sample data (node scripts/dev-local-db.js --full); every test is rolled back.
// Converted from src/modules/moderation/rules.service.test.js (node:test, small seed) on 11/12/2026: same 11 cases,
// same expected results (docs/testing-guide.md, sections 5-7, 10 and 11).
// Not a duplicate of utils/moderation.spec.js / utils/moderationCache.spec.js (matching and cache are tested there;
// here the service: checks, writes, log, refresh).
//
// Seed-full data: binhnv -> sm.binhnv (School Manager), the only account this file uses.
// The one real difference from the small seed: that seed held NO moderation rule, while seed-full holds the 95 live
// rules of the shared database (97 rows, 2 soft-deleted: "ngu", "ngu vãi"), kept by scripts/seed-full/kept-shared.json.
// So the counts are read before and after instead of assumed empty, and the patterns and sentences below were checked
// against those 95 rules with the real buildRuleIndex / checkContent: "đồ ngốc" and "kẻ xấu xa" are not among them,
// and "Bạn là đồ ngốc", "Bạn là kẻ xấu xa" and "Hôm nay lớp mình học rất vui" match none of them. That is what UTC026
// (in force at once), UTC031 (stops hiding once off), UTC032 (not refreshed) and UTC033 (exactly one rule in the
// answer) rest on, so leave those three sentences alone when editing this file.
//
// The rules a pre-condition names are still inserted by the test itself.
// The rules in force live in ONE in-memory copy for the whole process (utils/moderationRules.js, never waits for the
// database, fail-open). "In force at once" is checked on that copy (getModeration + checkContent). Since the copy
// outlives each test's rollback, a test that looks at it first brings it to a known state with refreshModerationRules()
// after inserting its own rules. UTC032 ("the rules are not refreshed") inserts a second rule straight in SQL without
// a refresh: had updateRule refreshed, the copy would know that rule.
import { beforeEach, describe, expect, test } from 'vitest';
import { actorOf, lastLog, rollbackEachTest, skipReason, value } from '../../../helpers/localDb.js'; // ALWAYS first

// students.service.js first: avoids the import cycle of utils/moderationNotify.js (see moderation.service.spec.js).
await import('@src/modules/students/students.service.js');
const { createRule, updateRule, testRules, previewRule } = await import('@src/modules/moderation/rules.service.js');
const { getModeration, refreshModerationRules } = await import('@src/utils/moderationRules.js');
const { checkContent } = await import('@src/utils/moderation.js');
const { pool } = await import('@src/config/db.js');

describe.skipIf(skipReason)('moderation rules – rules.service.js', () => {
  rollbackEachTest();

  let manager;
  beforeEach(async () => {
    manager = await actorOf('sm.binhnv', 'SCHOOL_MANAGER');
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

  describe('createRule() / updateRule() – rules.service.js', () => {
    test('UTC026 create a phrase: normalised pattern, defaults, in force at once', async () => {
      expect(await liveRules('đồ ngốc')).toBe(0);

      const rule = await createRule(manager, {
        pattern: '  Đồ   NGỐC  ', category: 'INAPPROPRIATE_LANGUAGE',
      });

      const row = await ruleRow(rule.ruleId);
      expect(row).toEqual({
        ruleId: rule.ruleId, pattern: 'đồ ngốc', matchType: 'PHRASE', accentInsensitive: false,
        category: 'INAPPROPRIATE_LANGUAGE', isActive: true, createdAt: row.createdAt, updatedAt: null,
        createdBy: manager.userId, updatedBy: null, deletedAt: null,
      });
      expect(rule).toEqual({
        ruleId: row.ruleId, pattern: 'đồ ngốc', matchType: 'PHRASE', accentInsensitive: false,
        category: 'INAPPROPRIATE_LANGUAGE', isActive: true, createdAt: row.createdAt, updatedAt: null,
      });
      // The answer waited for the refreshed rules: the copy in force already hides the phrase. No rule of seed-full
      // matches this sentence, so the new rule is the only reason it is hidden.
      expect(await hiddenNow('Bạn là đồ ngốc')).toBe(true);
      // The log holds the whole new rule, not only the op.
      expect(await lastLog('MODERATION_RULE_CHANGE')).toEqual({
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

    test('UTC027 a live rule with the same pattern already exists', async () => {
      await insertRule('đồ ngốc');
      const before = { rules: await countOf('moderation_rules'), logs: await ruleLogs() };

      await expect(createRule(manager, { pattern: 'Đồ ngốc', category: 'INAPPROPRIATE_LANGUAGE' }))
        .rejects.toMatchObject({ status: 409, code: 'MSG_RULE_DUPLICATE' });

      expect({ rules: await countOf('moderation_rules'), logs: await ruleLogs() }).toEqual(before);
      expect(await liveRules('đồ ngốc')).toBe(1);
    });

    test('UTC028 a bare region name', async () => {
      const before = { rules: await countOf('moderation_rules'), logs: await ruleLogs() };

      const err = await createRule(manager, { pattern: 'Nam Kỳ', category: 'DISCRIMINATION' })
        .then(() => null, (e) => e);
      expect(err).toMatchObject({ status: 400, code: 'MSG_RULE_REGION_NAME' });
      expect(err.details).toEqual({ field: 'pattern' });

      expect({ rules: await countOf('moderation_rules'), logs: await ruleLogs() }).toEqual(before);
    });

    test('UTC029 accent-free matching on a pattern shorter than 3 letters', async () => {
      const before = { rules: await countOf('moderation_rules'), logs: await ruleLogs() };

      const err = await createRule(manager, { pattern: 'ck', category: 'HARASSMENT', accentInsensitive: true })
        .then(() => null, (e) => e);
      expect(err).toMatchObject({ status: 400, code: 'MSG_RULE_TOO_SHORT' });
      expect(err.details).toEqual({ field: 'accentInsensitive' });

      expect({ rules: await countOf('moderation_rules'), logs: await ruleLogs() }).toEqual(before);
    });

    test('UTC030 a pattern of spaces only', async () => {
      const before = { rules: await countOf('moderation_rules'), logs: await ruleLogs() };
      const body = { pattern: '   ', category: 'VIOLENCE' };

      const err = await createRule(manager, body).then(() => null, (e) => e);
      expect(err).toMatchObject({ status: 400, code: 'MSG_REQUIRED', message: 'Please enter a word or phrase.' });
      expect(err.details).toEqual({ field: 'pattern' });

      expect({ rules: await countOf('moderation_rules'), logs: await ruleLogs() }).toEqual(before);
    });

    test('UTC031 turn a rule off: it stops hiding content at once', async () => {
      const ruleId = await insertRule('đồ ngốc');
      await refreshModerationRules();
      expect(await hiddenNow('Bạn là đồ ngốc')).toBe(true);

      const rule = await updateRule(manager, ruleId, { isActive: false });

      expect(rule.isActive).toBe(false);
      const row = await ruleRow(ruleId);
      expect(row.isActive).toBe(false);
      expect(row.updatedBy).toBe(manager.userId);
      expect(row.updatedAt).not.toBe(null);
      // No rule of seed-full matches this sentence either, so turning the one rule off is enough to show it again.
      expect(await hiddenNow('Bạn là đồ ngốc')).toBe(false);
      expect(await lastLog('MODERATION_RULE_CHANGE')).toEqual({
        user_id: manager.userId,
        target_type: 'MODERATION_RULE',
        detail: { ruleId, change: { op: 'UPDATE', isActive: { from: true, to: false } } },
      });
    });

    test('UTC032 the values it already has: no UPDATE, no log, no refresh', async () => {
      const ruleId = await insertRule('đồ ngốc');
      await refreshModerationRules();
      const before = await ruleRow(ruleId);
      const logs = await ruleLogs();
      // Written straight in SQL after the refresh: only a new refresh would put it in the copy in force.
      await insertRule('kẻ xấu xa');
      expect(await hiddenNow('Bạn là kẻ xấu xa')).toBe(false);

      const rule = await updateRule(manager, ruleId, { category: 'INAPPROPRIATE_LANGUAGE', isActive: true });

      expect(await ruleRow(ruleId)).toEqual(before); // no UPDATE: updated_at / updated_by still NULL
      expect(before.updatedAt).toBe(null);
      expect(rule).toEqual({
        ruleId, pattern: 'đồ ngốc', matchType: 'PHRASE', accentInsensitive: false, category: 'INAPPROPRIATE_LANGUAGE',
        isActive: true, createdAt: before.createdAt, updatedAt: null,
      });
      expect(await ruleLogs()).toBe(logs);
      expect(await hiddenNow('Bạn là kẻ xấu xa')).toBe(false); // the rules were not refreshed
    });

    // matchType is derived from the pattern (normalizeText gives 1 token -> WORD, more -> PHRASE), never sent.
    // "ngu" and "ngu vãi" are soft-deleted in seed-full, so they can be added again.
    test('UTC041 create "ngu" (one token) -> matchType WORD', async () => {
      const rule = await createRule(manager, { pattern: 'ngu', category: 'INAPPROPRIATE_LANGUAGE' });

      expect(rule).toMatchObject({ pattern: 'ngu', matchType: 'WORD' });
      expect((await ruleRow(rule.ruleId)).matchType).toBe('WORD');
    });

    test('UTC042 create "ngu vãi" (two tokens) -> matchType PHRASE', async () => {
      const rule = await createRule(manager, { pattern: 'ngu vãi', category: 'INAPPROPRIATE_LANGUAGE' });

      expect(rule).toMatchObject({ pattern: 'ngu vãi', matchType: 'PHRASE' });
      expect((await ruleRow(rule.ruleId)).matchType).toBe('PHRASE');
    });

    test('UTC043 create "đ.m" (glued into one token "đm") -> matchType WORD, pattern stored as typed', async () => {
      const rule = await createRule(manager, { pattern: 'đ.m', category: 'INAPPROPRIATE_LANGUAGE' });

      expect(rule).toMatchObject({ pattern: 'đ.m', matchType: 'WORD' });
    });

    test('UTC044 matchType in the body -> 400 MSG_INVALID_PARAM (matchType), nothing written', async () => {
      const before = { rules: await countOf('moderation_rules'), logs: await ruleLogs() };

      const err = await createRule(manager, { pattern: 'đồ ngốc', matchType: 'WORD', category: 'INAPPROPRIATE_LANGUAGE' })
        .then(() => null, (e) => e);
      expect(err).toMatchObject({ status: 400, code: 'MSG_INVALID_PARAM' });
      expect(err.details).toEqual({ field: 'matchType' });

      expect({ rules: await countOf('moderation_rules'), logs: await ruleLogs() }).toEqual(before);
    });

    test('UTC045 change the pattern from one word to a phrase -> matchType becomes PHRASE, in the log', async () => {
      const ruleId = await insertRule('ngu', { matchType: 'WORD' });

      const rule = await updateRule(manager, ruleId, { pattern: 'ngu vãi' });

      expect(rule).toMatchObject({ pattern: 'ngu vãi', matchType: 'PHRASE' });
      expect((await ruleRow(ruleId)).matchType).toBe('PHRASE');
      expect(await lastLog('MODERATION_RULE_CHANGE')).toEqual({
        user_id: manager.userId,
        target_type: 'MODERATION_RULE',
        detail: {
          ruleId,
          change: { op: 'UPDATE', pattern: { from: 'ngu', to: 'ngu vãi' }, matchType: { from: 'WORD', to: 'PHRASE' } },
        },
      });
    });
  });

  describe('previewRule() – rules.service.js', () => {
    test('UTC046 an empty pattern (still being typed) -> no tokens, no error', async () => {
      expect(await previewRule(manager, { pattern: '' })).toEqual({
        tokens: [], foldedTokens: [], matchType: 'PHRASE', isRegionName: false,
      });
    });

    test('UTC047 "Ngu   VÃI" -> tokens ngu + vãi, matchType PHRASE', async () => {
      expect(await previewRule(manager, { pattern: 'Ngu   VÃI' })).toEqual({
        tokens: ['ngu', 'vãi'], foldedTokens: ['ngu', 'vai'], matchType: 'PHRASE', isRegionName: false,
      });
    });
  });

  describe('testRules() – rules.service.js', () => {
    const snapshot = async () => ({
      rules: await countOf('moderation_rules'),
      violations: await countOf('moderation_violations'),
      logs: await countOf('activity_logs'),
    });

    test('UTC033 a sentence that matches a live rule', async () => {
      const ruleId = await insertRule('đồ ngốc');
      const before = await snapshot();

      const result = await testRules(manager, { text: 'Bạn là đồ ngốc' });

      // Exactly one rule: no rule of seed-full matches this sentence.
      expect(result).toEqual({
        matched: true,
        category: 'INAPPROPRIATE_LANGUAGE',
        rules: [{ ruleId, pattern: 'đồ ngốc', matchType: 'PHRASE', category: 'INAPPROPRIATE_LANGUAGE' }],
      });
      expect(await snapshot()).toEqual(before); // nothing is written
    });

    test('UTC034 a sentence that matches nothing', async () => {
      await insertRule('đồ ngốc');
      const before = await snapshot();

      expect(await testRules(manager, { text: 'Hôm nay lớp mình học rất vui' })).toEqual({
        matched: false, category: null, rules: [],
      });
      expect(await snapshot()).toEqual(before);
    });

    test('UTC035 a sentence of spaces only', async () => {
      const err = await testRules(manager, { text: '   ' }).then(() => null, (e) => e);
      expect(err).toMatchObject({ status: 400, code: 'MSG_REQUIRED', message: 'Please type a sentence.' });
      expect(err.details).toEqual({ field: 'text' });
    });

    test('UTC036 a sentence of 2001 characters', async () => {
      const err = await testRules(manager, { text: 'a'.repeat(2001) }).then(() => null, (e) => e);
      expect(err).toMatchObject({ status: 400, code: 'MSG_INVALID_PARAM' });
      expect(err.details).toEqual({ field: 'text' });
    });
  });
});
