// Report 5.1, sheet "utils" (FE-02, AnhNT): vietnameseNameOrder() – nameSort.js, UTC024..UTC032. The ORDER BY terms
// that sort full names the Vietnamese way (given name first, then the whole name, ICU collation "vi-VN-x-icu").
// Converted from src/utils/nameSort.test.js (node:test, port 55432) on 11/12/2026: same 9 cases, same expected
// results (docs/testing-guide.md, sections 5-7, 10 and 11).
//
// A pure function. UTC024, UTC025, UTC030..UTC032 need nothing. UTC026..UTC029 check the ORDER the terms give, so
// they need a PostgreSQL built with ICU (pre-condition "Local test DB"): they go through the local full-data database
// of `node scripts/dev-local-db.js --full` (port 55433) via tests/helpers/localDb.js, and are skipped when it is not
// running. No seed-full account, class or table is used: the names are literal VALUES of the query itself, so this
// file reads and writes no row and needed no data change in the conversion.
import { beforeAll, describe, expect, test } from 'vitest';
import { rollbackEachTest, skipReason, value } from '../../helpers/localDb.js'; // ALWAYS first
import { vietnameseNameOrder } from '@src/utils/nameSort.js';

const { pool } = await import('@src/config/db.js');

// The two terms of one column, as the function writes them.
const termsOf = (column) =>
  `substring(${column} from '(\\S+)\\s*$') COLLATE "vi-VN-x-icu", `
  + `btrim(regexp_replace(${column}, '\\s+', ' ', 'g')) COLLATE "vi-VN-x-icu"`;

describe('vietnameseNameOrder', () => {
  test('UTC024 two ORDER BY terms on an aliased column', () => {
    expect(vietnameseNameOrder('u.full_name')).toBe(
      String.raw`substring(u.full_name from '(\S+)\s*$') COLLATE "vi-VN-x-icu", `
        + String.raw`btrim(regexp_replace(u.full_name, '\s+', ' ', 'g')) COLLATE "vi-VN-x-icu"`,
    );
  });

  test('UTC025 the same two terms on a column without alias', () => {
    expect(vietnameseNameOrder('full_name')).toBe(termsOf('full_name'));
  });

  test('UTC030 a column reference with SQL after it', () => {
    // objectContaining compares the message for equality, as assert.throws({ name, message }) did.
    expect(() => vietnameseNameOrder('u.full_name; DROP TABLE users')).toThrow(
      expect.objectContaining({
        name: 'Error',
        message: 'vietnameseNameOrder: invalid column reference "u.full_name; DROP TABLE users"',
      }),
    );
  });

  test('UTC031 an empty column reference', () => {
    expect(() => vietnameseNameOrder('')).toThrow(
      expect.objectContaining({ name: 'Error', message: 'vietnameseNameOrder: invalid column reference ""' }),
    );
  });

  test('UTC032 a column reference with two dots', () => {
    expect(() => vietnameseNameOrder('public.users.full_name')).toThrow(
      expect.objectContaining({
        name: 'Error',
        message: 'vietnameseNameOrder: invalid column reference "public.users.full_name"',
      }),
    );
  });
});

// --- The order the terms give (PostgreSQL with ICU) ----------------------------------------------------------------

// The names sorted by the terms, through literal VALUES only.
async function sorted(names) {
  const values = names.map((_, i) => `($${i + 1}::text)`).join(', ');
  const { rows } = await pool.query(
    `SELECT u.full_name FROM (VALUES ${values}) AS u(full_name) ORDER BY ${vietnameseNameOrder('u.full_name')}`,
    names,
  );
  return rows.map((r) => r.full_name);
}

describe.skipIf(skipReason)('vietnameseNameOrder in PostgreSQL', () => {
  rollbackEachTest();

  beforeAll(async () => {
    expect(
      Number(await value(`SELECT COUNT(*)::int AS n FROM pg_collation WHERE collname = 'vi-VN-x-icu'`)),
    ).toBe(1);
  });

  test('UTC026 sorted by the given name', async () => {
    expect(await sorted(['Trần Bảo', 'Nguyễn Văn An'])).toEqual(['Nguyễn Văn An', 'Trần Bảo']);
  });

  test('UTC027 same given name: the whole name decides', async () => {
    expect(await sorted(['Trần An', 'Lê An'])).toEqual(['Lê An', 'Trần An']);
  });

  test('UTC028 a < ă < â', async () => {
    expect(await sorted(['Lê Ân', 'Lê An', 'Lê Ăn'])).toEqual(['Lê An', 'Lê Ăn', 'Lê Ân']);
  });

  test('UTC029 extra spaces do not change the order', async () => {
    expect(await sorted(['  Nguyễn   Văn  Bình  ', 'Nguyễn Văn An'])).toEqual(
      ['Nguyễn Văn An', '  Nguyễn   Văn  Bình  '],
    );
  });
});
