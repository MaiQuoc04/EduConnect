// Unit tests of the shared upload, step 2 (confirmUpload: POST /uploads/confirm), AnhNT 10/12/2026, business-rules §5.
// Test cases: docs/testcases-5.1-phan-cua-Anh.md, sheet uploads, "confirmUpload()", UTC001..UTC014 (one it() per row,
// named by its UTC code). confirmUpload writes no database row (the attachments row is inserted later by FE-05 / FE-06
// / FE-08 through utils/attachments.js): each test checks that the attachments table is unchanged. Not logged in
// activity_logs; UTC012..UTC014 check the console warning "[uploads] refused …" instead.
// Needs the local test database (src/testing/localDb.js, node scripts/dev-local-db.js): the size limit is read from
// system_settings (upload.max_file_mb, set to 10 by each test).
//
// Storage: localDb.js sets STORAGE_DRIVER=local (UTC001 uses it as it is). UTC002..UTC014 need "STORAGE_DRIVER =
// supabase, storage calls stubbed": each test switches env.storage.driver to supabase, points env.storage.supabaseUrl
// at a fake host and replaces globalThis.fetch with an in-memory Storage (object/info, object/authenticated, object/move,
// DELETE object/<bucket>), so utils/storage.js runs its Supabase code and no request leaves the machine. Restored after
// each test. Without the module-mocks flag, so `node --test --experimental-test-coverage <this file>` is enough.
//
// Data used: binhnv (School Manager) is "user 4" of the TC (his real user_id is looked up, never hard-coded); haltt is
// the other user of UTC007 / UTC008. The upload ticket is signed here with env.jwt.secret, purpose UPLOAD, for
// tmp/<binhnv>/abc.pdf (school-post, application/pdf, 1000 bytes, signed in 2026/11).
import assert from 'node:assert/strict';
import { after, afterEach, beforeEach, describe, it, mock } from 'node:test';
import jwt from 'jsonwebtoken';
import { actorOf, appError, rollbackEachTest, skipReason, userId, value } from '../../testing/localDb.js';

const { confirmUpload } = await import('./uploads.service.js');
const { env } = await import('../../config/env.js');
const { pool } = await import('../../config/db.js');

const MB = 1024 * 1024;
const FAKE_STORAGE = 'https://storage.test';
const BUCKET = 'attachments';

// The ticket POST /uploads/sign would have given (same fields as signUpload, same secret and purpose).
const ticketFor = (fields) =>
  jwt.sign(
    { target: 'school-post', groupId: null, mimeType: 'application/pdf', sizeBytes: 1000, year: '2026', month: '11',
      ...fields, purpose: 'UPLOAD' },
    env.jwt.secret,
    { expiresIn: '2h' },
  );

// A file of `size` bytes that starts with `start` (magic bytes), the rest spaces.
const fileOf = (start, size) => {
  const buffer = Buffer.alloc(size, 0x20);
  Buffer.from(start, 'latin1').copy(buffer);
  return buffer;
};
const pdfOf = (size) => fileOf('%PDF-1.4\n', size);

/** In-memory Supabase Storage behind fetch: objects "<bucket>/<key>" -> { body, contentType }, and every call made. */
function fakeStorage() {
  const objects = new Map();
  const calls = [];
  const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  // Storage answers some "not found" as HTTP 400 with the real status in the body.
  const missing = () => json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
  const prefix = `${FAKE_STORAGE}/storage/v1/`;
  async function fetchStub(url, { method = 'GET', body, headers = {} } = {}) {
    if (!String(url).startsWith(prefix)) throw new Error(`unexpected request to ${url}`);
    const apiPath = String(url).slice(prefix.length).split('/').map(decodeURIComponent).join('/');
    calls.push({ method, apiPath });
    if (method === 'GET' && apiPath.startsWith('object/info/')) {
      const o = objects.get(apiPath.slice('object/info/'.length));
      return o ? json(200, { size: o.body.length, content_type: o.contentType, created_at: '2026-11-20T08:00:00Z' }) : missing();
    }
    if (method === 'GET' && apiPath.startsWith('object/authenticated/')) {
      const o = objects.get(apiPath.slice('object/authenticated/'.length));
      if (!o) return missing();
      const end = Number(/bytes=0-(\d+)/.exec(headers.Range ?? '')?.[1] ?? o.body.length - 1);
      return new Response(o.body.subarray(0, end + 1), { status: 206 });
    }
    if (method === 'POST' && apiPath === 'object/move') {
      const { bucketId, sourceKey, destinationKey } = JSON.parse(body);
      const from = `${bucketId}/${sourceKey}`;
      const to = `${bucketId}/${destinationKey}`;
      if (!objects.has(from)) return missing();
      if (objects.has(to)) return json(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      objects.set(to, objects.get(from));
      objects.delete(from);
      return json(200, { message: 'Successfully moved' });
    }
    if (method === 'DELETE' && apiPath.startsWith('object/')) {
      const bucket = apiPath.slice('object/'.length);
      const removed = JSON.parse(body).prefixes.filter((k) => objects.delete(`${bucket}/${k}`)).map((name) => ({ name }));
      return json(200, removed);
    }
    throw new Error(`unexpected request ${method} ${apiPath}`);
  }
  return {
    fetchStub,
    calls,
    put: (key, body, contentType) => objects.set(`${BUCKET}/${key}`, { body, contentType }),
    has: (key) => objects.has(`${BUCKET}/${key}`),
    keys: () => [...objects.keys()].sort(),
  };
}

describe('confirmUpload', { skip: skipReason }, () => {
  rollbackEachTest({ beforeEach, afterEach, after });

  let user; // binhnv, School Manager ("user 4" of the TC)
  let tmpKey; // tmp/<binhnv>/abc.pdf
  let finalKey;
  let request; // the valid request of the TC
  let storage;
  let attachmentsBefore;
  const saved = {};
  beforeEach(async () => {
    user = await actorOf('binhnv', 'SCHOOL_MANAGER');
    tmpKey = `tmp/${user.userId}/abc.pdf`;
    finalKey = 'school-posts/2026/11/abc.pdf';
    request = { storageKey: tmpKey, fileName: 'Lịch họp.pdf', uploadTicket: ticketFor({ userId: user.userId, storageKey: tmpKey }) };
    // Upload limit 10 MB (system_settings, read by getNumberSetting through the redirected pool).
    await pool.query(`UPDATE system_settings SET setting_value = '10' WHERE setting_key = 'upload.max_file_mb'`);
    assert.equal(await value(`SELECT setting_value FROM system_settings WHERE setting_key = 'upload.max_file_mb'`), '10');
    attachmentsBefore = await value('SELECT COUNT(*) FROM attachments');
    // STORAGE_DRIVER = supabase, storage calls stubbed.
    Object.assign(saved, { driver: env.storage.driver, supabaseUrl: env.storage.supabaseUrl, fetch: globalThis.fetch });
    storage = fakeStorage();
    env.storage.driver = 'supabase';
    env.storage.supabaseUrl = FAKE_STORAGE;
    globalThis.fetch = storage.fetchStub;
  });
  afterEach(async () => {
    // confirmUpload never writes the attachments row.
    assert.equal(await value('SELECT COUNT(*) FROM attachments'), attachmentsBefore);
    env.storage.driver = saved.driver;
    env.storage.supabaseUrl = saved.supabaseUrl;
    globalThis.fetch = saved.fetch;
    mock.restoreAll();
  });

  // The console.warn calls of the test (UTC012..UTC014), first argument only.
  const captureWarnings = () => {
    const warn = mock.method(console, 'warn', () => {});
    return () => warn.mock.calls.map((c) => c.arguments[0]);
  };
  const refusedLine = (message, stored) =>
    `[uploads] refused ${tmpKey} of user ${user.userId}: ${message} (declared application/pdf, 1000 B; stored ${stored})`;

  it('UTC001 the local storage driver cannot confirm a direct upload', async () => {
    env.storage.driver = 'local'; // as set by localDb.js (STORAGE_DRIVER=local)
    assert.equal(process.env.STORAGE_DRIVER, 'local');

    await assert.rejects(
      confirmUpload(user, { storageKey: `tmp/${user.userId}/a.pdf`, fileName: 'a.pdf' }),
      appError(503, 'MSG_UPLOAD_FAILED'),
    );
    await assert.rejects(confirmUpload(user, { storageKey: `tmp/${user.userId}/a.pdf`, fileName: 'a.pdf' }), {
      message: 'Direct upload needs STORAGE_DRIVER=supabase on the server.',
    });
    assert.deepEqual(storage.calls, []);
  });

  it('UTC002 a real PDF of the announced size is moved out of tmp/', async () => {
    storage.put(tmpKey, pdfOf(1000), 'application/pdf');

    const result = await confirmUpload(user, request);

    assert.deepEqual(result, {
      storageKey: finalKey, bucket: BUCKET, fileName: 'Lịch họp.pdf', mimeType: 'application/pdf', sizeBytes: 1000,
    });
    assert.equal(storage.has(tmpKey), false);
    assert.equal(storage.has(finalKey), true);
    assert.deepEqual(storage.keys(), [`${BUCKET}/${finalKey}`]);
  });

  it('UTC003 confirming the same upload again gives the same answer and moves nothing', async () => {
    storage.put(tmpKey, pdfOf(1000), 'application/pdf');
    const first = await confirmUpload(user, request); // the earlier confirm: the object is now in its final folder
    const movesBefore = storage.calls.filter((c) => c.apiPath === 'object/move').length;
    assert.equal(movesBefore, 1);

    const again = await confirmUpload(user, request);

    assert.deepEqual(again, first);
    assert.equal(storage.calls.filter((c) => c.apiPath === 'object/move').length, movesBefore);
    assert.deepEqual(storage.keys(), [`${BUCKET}/${finalKey}`]);
  });

  it('UTC004 a System Admin is refused', async () => {
    storage.put(tmpKey, pdfOf(1000), 'application/pdf');

    await assert.rejects(confirmUpload({ ...user, activeRole: 'SYSTEM_ADMIN' }, request), appError(403, 'FORBIDDEN'));

    assert.deepEqual(storage.calls, []);
    assert.equal(storage.has(tmpKey), true);
  });

  it('UTC005 an empty file name', async () => {
    await assert.rejects(confirmUpload(user, { ...request, fileName: '' }), appError(400, 'MSG_REQUIRED'));
    await assert.rejects(confirmUpload(user, { ...request, fileName: '' }), { message: 'Please give the file name.' });
    assert.deepEqual(storage.calls, []);
  });

  it('UTC006 no storageKey', async () => {
    const { storageKey: _left, ...body } = request;

    await assert.rejects(confirmUpload(user, body), appError(400, 'MSG_REQUIRED'));
    await assert.rejects(confirmUpload(user, body), { message: 'storageKey is required.' });
    assert.deepEqual(storage.calls, []);
  });

  it("UTC007 a key in another user's folder", async () => {
    const other = await userId('haltt');
    assert.notEqual(other, user.userId);

    await assert.rejects(
      confirmUpload(user, { ...request, storageKey: `tmp/${other}/abc.pdf` }),
      appError(403, 'FORBIDDEN'),
    );
    assert.deepEqual(storage.calls, []);
  });

  it('UTC008 a key that climbs out of the own folder', async () => {
    const other = await userId('haltt');

    await assert.rejects(
      confirmUpload(user, { ...request, storageKey: `tmp/${user.userId}/../${other}/abc.pdf` }),
      appError(403, 'FORBIDDEN'),
    );
    assert.deepEqual(storage.calls, []);
  });

  it('UTC009 an invalid upload ticket', async () => {
    storage.put(tmpKey, pdfOf(1000), 'application/pdf');

    await assert.rejects(confirmUpload(user, { ...request, uploadTicket: 'abc' }), appError(400, 'MSG_UPLOAD_FAILED'));
    await assert.rejects(confirmUpload(user, { ...request, uploadTicket: 'abc' }), {
      message: 'The upload has expired. Please upload the file again.',
    });
    assert.deepEqual(storage.calls, []);
    assert.equal(storage.has(tmpKey), true);
  });

  it('UTC010 the ticket of another key', async () => {
    const otherKey = `tmp/${user.userId}/other.pdf`;
    storage.put(otherKey, pdfOf(1000), 'application/pdf');

    await assert.rejects(confirmUpload(user, { ...request, storageKey: otherKey }), appError(403, 'FORBIDDEN'));

    assert.deepEqual(storage.calls, []);
    assert.equal(storage.has(otherKey), true);
  });

  it('UTC011 nothing was uploaded', async () => {
    assert.deepEqual(storage.keys(), []);

    await assert.rejects(confirmUpload(user, request), appError(404, 'NOT_FOUND'));
    await assert.rejects(confirmUpload(user, request), {
      message: 'The uploaded file was not found. Please upload it again.',
    });
    assert.equal(storage.calls.some((c) => c.method !== 'GET'), false);
  });

  it('UTC012 a stored object of another size than announced', async () => {
    storage.put(tmpKey, pdfOf(2000), 'application/pdf');
    const warnings = captureWarnings();

    await assert.rejects(confirmUpload(user, request), appError(400, 'MSG_UPLOAD_FAILED', { reason: 'SIZE' }));

    assert.deepEqual(warnings(), [
      refusedLine('The uploaded file is not the one that was announced.', 'application/pdf, 2000 B'),
    ]);
    assert.equal(storage.has(tmpKey), false); // the temporary object is deleted
    assert.equal(storage.has(finalKey), false);
  });

  it('UTC013 a stored object whose content is not a PDF', async () => {
    storage.put(tmpKey, fileOf('hello', 1000), 'application/pdf'); // right size and Content-Type, wrong magic bytes
    const warnings = captureWarnings();

    await assert.rejects(confirmUpload(user, request), appError(400, 'MSG_UPLOAD_FAILED', { reason: 'TYPE' }));

    assert.deepEqual(warnings(), [
      refusedLine('The content of the file does not match its type.', 'application/pdf, 1000 B'),
    ]);
    assert.equal(storage.has(tmpKey), false);
    assert.equal(storage.has(finalKey), false);
  });

  it('UTC014 a stored object of 10 MB + 1 byte, announced as such', async () => {
    const size = 10 * MB + 1;
    const ticket = ticketFor({ userId: user.userId, storageKey: tmpKey, sizeBytes: size });
    storage.put(tmpKey, pdfOf(size), 'application/pdf');
    const warnings = captureWarnings();

    await assert.rejects(
      confirmUpload(user, { ...request, uploadTicket: ticket }),
      appError(400, 'MSG_FILE_TOO_LARGE', { maxMb: 10 }),
    );

    assert.deepEqual(warnings(), [
      `[uploads] refused ${tmpKey} of user ${user.userId}: The file must not be larger than 10 MB. `
        + `(declared application/pdf, ${size} B; stored application/pdf, ${size} B)`,
    ]);
    assert.equal(storage.has(tmpKey), false); // the temporary object is deleted
    assert.equal(storage.has(finalKey), false);
  });
});
