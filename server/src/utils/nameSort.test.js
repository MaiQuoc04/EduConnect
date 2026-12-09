// Unit tests of vietnameseNameOrder() (utils/nameSort.js): the ORDER BY terms that sort full names the Vietnamese way
// (given name first, then the whole name, ICU collation "vi-VN-x-icu"), AnhNT 10/12/2026.
// Test cases: docs/testcases-5.1-phan-cua-Anh.md, sheet utils, "vietnameseNameOrder() – nameSort.js – Anh",
// UTC024..UTC032 (one it() per row, named by its UTC code).
//
// A pure function: no localDb.js, no skipReason / rollbackEachTest. UTC026..UTC029 check the ORDER the terms give, so
// they need a PostgreSQL built with ICU (pre-condition "Local test DB"): they open ONE pg.Client of their own to the
// throw-away database of scripts/dev-local-db.js (fixed settings below, .env is never read, so this file can never
// reach the shared Supabase database), sort literal VALUES (no table is read or written), and are skipped when that
// database is not running.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { vietnameseNameOrder } from './nameSort.js';

// The two terms of one column, as the function writes them.
const termsOf = (column) =>
  `substring(${column} from '(\\S+)\\s*$') COLLATE "vi-VN-x-icu", `
  + `btrim(regexp_replace(${column}, '\\s+', ' ', 'g')) COLLATE "vi-VN-x-icu"`;

describe('vietnameseNameOrder', () => {
  it('UTC024 two ORDER BY terms on an aliased column', () => {
    assert.equal(
      vietnameseNameOrder('u.full_name'),
      String.raw`substring(u.full_name from '(\S+)\s*$') COLLATE "vi-VN-x-icu", `
        + String.raw`btrim(regexp_replace(u.full_name, '\s+', ' ', 'g')) COLLATE "vi-VN-x-icu"`,
    );
  });

  it('UTC025 the same two terms on a column without alias', () => {
    assert.equal(vietnameseNameOrder('full_name'), termsOf('full_name'));
  });

  it('UTC030 a column reference with SQL after it', () => {
    assert.throws(() => vietnameseNameOrder('u.full_name; DROP TABLE users'), {
      name: 'Error',
      message: 'vietnameseNameOrder: invalid column reference "u.full_name; DROP TABLE users"',
    });
  });

  it('UTC031 an empty column reference', () => {
    assert.throws(() => vietnameseNameOrder(''), {
      name: 'Error',
      message: 'vietnameseNameOrder: invalid column reference ""',
    });
  });

  it('UTC032 a column reference with two dots', () => {
    assert.throws(() => vietnameseNameOrder('public.users.full_name'), {
      name: 'Error',
      message: 'vietnameseNameOrder: invalid column reference "public.users.full_name"',
    });
  });
});

// --- The order the terms give (PostgreSQL with ICU) ----------------------------------------------------------------

const client = new pg.Client({
  host: '127.0.0.1', port: 55432, user: 'postgres', password: 'localtest', database: 'educonnect', ssl: false,
});
const dbSkip = await client.connect().then(
  () => false,
  () => 'local test database is not running (node scripts/dev-local-db.js)',
);

// The names sorted by the terms, through literal VALUES only.
async function sorted(names) {
  const values = names.map((_, i) => `($${i + 1}::text)`).join(', ');
  const { rows } = await client.query(
    `SELECT u.full_name FROM (VALUES ${values}) AS u(full_name) ORDER BY ${vietnameseNameOrder('u.full_name')}`,
    names,
  );
  return rows.map((r) => r.full_name);
}

describe('vietnameseNameOrder in PostgreSQL', { skip: dbSkip }, () => {
  before(async () => {
    assert.equal(
      (await client.query(`SELECT COUNT(*)::int AS n FROM pg_collation WHERE collname = 'vi-VN-x-icu'`)).rows[0].n,
      1,
    );
  });
  after(() => client.end());

  it('UTC026 sorted by the given name', async () => {
    assert.deepEqual(await sorted(['Trần Bảo', 'Nguyễn Văn An']), ['Nguyễn Văn An', 'Trần Bảo']);
  });

  it('UTC027 same given name: the whole name decides', async () => {
    assert.deepEqual(await sorted(['Trần An', 'Lê An']), ['Lê An', 'Trần An']);
  });

  it('UTC028 a < ă < â', async () => {
    assert.deepEqual(await sorted(['Lê Ân', 'Lê An', 'Lê Ăn']), ['Lê An', 'Lê Ăn', 'Lê Ân']);
  });

  it('UTC029 extra spaces do not change the order', async () => {
    assert.deepEqual(
      await sorted(['  Nguyễn   Văn  Bình  ', 'Nguyễn Văn An']),
      ['Nguyễn Văn An', '  Nguyễn   Văn  Bình  '],
    );
  });
});
