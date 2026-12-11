// Unit tests for the in-memory moderation rules (moderation phase 4, step 0): nothing a request does may wait for a
// load of the rules. FE-08 School Feed, AnhNT. Converted from src/utils/moderationCache.test.js (node:test) on
// 11/12/2026, same 7 cases and the same expected results (docs/testing-guide.md, sections 5-7 and 10).
// Not part of any Report 5.1 sheet (docs/PROMPTS-test-5.1.md, section 0), so the test names are kept as they were
// instead of UTC ids. The loader is injected and the clock is a parameter: no database, no fake timers.
import { describe, expect, test } from 'vitest';
import { buildRuleIndex } from '@src/utils/moderation.js';
import { createModerationCache } from '@src/utils/moderationCache.js';

const RULES = [
  { ruleId: 1, pattern: 'giết mày', matchType: 'PHRASE', accentInsensitive: false, category: 'VIOLENCE', isActive: true },
  { ruleId: 2, pattern: 'vcl', matchType: 'WORD', accentInsensitive: true, category: 'INAPPROPRIATE_LANGUAGE', isActive: true },
];
const COPY = { enabled: true, index: buildRuleIndex(RULES) };
const NOT_HIDDEN = { hidden: false, category: null, ruleIds: [] };

// A promise we settle by hand; never settled = a load that hangs forever.
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Loader whose every call returns the next promise from `answers` (a value, an Error, or a deferred).
function scriptedLoader(answers) {
  const calls = [];
  const load = () => {
    const answer = answers[calls.length] ?? deferred(); // past the script: hang
    calls.push(answer);
    if (answer instanceof Error) return Promise.reject(answer);
    if (answer?.promise) return answer.promise;
    return Promise.resolve(answer);
  };
  return { load, calls };
}

const quietLogger = () => {
  const lines = { warn: [], error: [] };
  return { lines, logger: { warn: (...a) => lines.warn.push(a.join(' ')), error: (...a) => lines.error.push(a.join(' ')) } };
};
const flush = () => new Promise((resolve) => setImmediate(resolve)); // let settled promises run their callbacks

describe('moderation cache – never waits for a load', () => {
  test('answers at once while the very first load hangs: the check is off, logged once, one load only', async () => {
    const hanging = deferred();
    const { load, calls } = scriptedLoader([hanging]);
    const { lines, logger } = quietLogger();
    const cache = createModerationCache({ load, logger });
    for (let i = 0; i < 5; i += 1) {
      const result = cache.moderate('tao giết mày'); // synchronous: it cannot be waiting for anything
      expect(result).toEqual(NOT_HIDDEN);
    }
    expect(cache.get()).toEqual({ enabled: false, index: null });
    await flush();
    expect(calls.length, 'one load at a time').toBe(1);
    expect(lines.warn.length, 'the "not loaded yet" line is written once').toBe(1);
  });

  test('keeps checking with the old copy while a reload of an expired copy hangs', async () => {
    let clock = 0;
    const hanging = deferred();
    const { load, calls } = scriptedLoader([COPY, hanging]);
    const cache = createModerationCache({ load, now: () => clock, maxAgeMs: 1000, logger: quietLogger().logger });
    cache.start();
    await flush();
    expect(cache.moderate('tao giết mày').hidden).toBe(true);
    clock = 5000; // the copy is now too old: a reload starts in the background and hangs
    const started = performance.now();
    for (let i = 0; i < 20; i += 1) {
      expect(cache.moderate('tao giết mày')).toEqual({ hidden: true, category: 'VIOLENCE', ruleIds: [1] });
    }
    expect(performance.now() - started < 50, 'twenty checks did not wait for the hanging load').toBe(true);
    await flush();
    expect(calls.length, 'the expired copy started exactly one background load').toBe(2);
  });

  test('a hanging load does not block several requests sent together (like comments in their transactions)', async () => {
    const { load } = scriptedLoader([COPY, deferred()]);
    const cache = createModerationCache({ load, logger: quietLogger().logger });
    cache.start();
    await flush();
    cache.invalidate(); // the reload hangs
    const outcome = await Promise.race([
      Promise.all(['vcl', 'giết mày nhé', 'chào cả lớp'].map(async (t) => cache.moderate(t))),
      new Promise((resolve) => setTimeout(() => resolve('timeout'), 200)),
    ]);
    expect(outcome).not.toBe('timeout');
    expect(outcome.map((r) => r.hidden)).toEqual([true, true, false]);
  });
});

describe('moderation cache – invalidate', () => {
  test('keeps serving the current copy until the new one has arrived, then uses the new one', async () => {
    const next = deferred();
    const { load } = scriptedLoader([COPY, next]);
    const cache = createModerationCache({ load, logger: quietLogger().logger });
    cache.start();
    await flush();
    cache.invalidate();
    expect(cache.moderate('vcl').hidden, 'old copy still serves').toBe(true);
    next.resolve({ enabled: true, index: buildRuleIndex([]) }); // the School Manager removed every rule
    await flush();
    await flush();
    expect(cache.moderate('vcl').hidden, 'new copy in use').toBe(false);
  });

  test('a load started before invalidate never replaces the newer one, and a fresh load follows it', async () => {
    const old = deferred();
    const { load, calls } = scriptedLoader([old, { enabled: false, index: buildRuleIndex([]) }]);
    const cache = createModerationCache({ load, logger: quietLogger().logger });
    cache.start(); // load #1 hangs for now
    cache.invalidate(); // a rule changed while #1 runs: #1 is from before the change
    await flush();
    expect(calls.length, 'still one load at a time').toBe(1);
    old.resolve(COPY); // #1 answers late with the old rules
    await flush();
    await flush();
    await flush();
    expect(calls.length, 'a new load started once #1 ended').toBe(2);
    expect(cache.get(), 'the newer answer (#2) is in use').toEqual({ enabled: false, index: cache.get().index });
    expect(cache.moderate('vcl').hidden).toBe(false);
  });
});

describe('moderation cache – failures', () => {
  test('keeps the copy after a failed reload and tries again only after retryMs', async () => {
    let clock = 0;
    const { load, calls } = scriptedLoader([COPY, new Error('database down'), COPY]);
    const { lines, logger } = quietLogger();
    const cache = createModerationCache({ load, now: () => clock, maxAgeMs: 1000, retryMs: 60000, logger });
    cache.start();
    await flush();
    clock = 2000;
    cache.get(); // expired: reload #2 fails
    await flush();
    await flush();
    expect(lines.error.length).toBe(1);
    expect(cache.moderate('vcl').hidden, 'the previous copy stays in use').toBe(true);
    clock = 30000;
    cache.get();
    await flush();
    expect(calls.length, 'no new attempt before retryMs').toBe(2);
    clock = 62001;
    cache.get();
    await flush();
    expect(calls.length, 'tried again after retryMs').toBe(3);
  });

  test('never throws when the check itself fails', () => {
    const broken = { get exact() { throw new Error('broken index'); }, folded: {} };
    const { lines, logger } = quietLogger();
    const cache = createModerationCache({ load: async () => ({ enabled: true, index: broken }), logger });
    return (async () => {
      cache.start();
      await flush();
      expect(cache.moderate('vcl')).toEqual(NOT_HIDDEN);
      expect(lines.error.length).toBe(1);
    })();
  });
});
