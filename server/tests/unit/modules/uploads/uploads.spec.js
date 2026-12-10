// Report 5.1, sheet "uploads" (FE-08, AnhNT): confirmUpload() – uploads.service.js, UTC001..UTC014. The shared
// upload, step 2 (POST /uploads/confirm), business-rules §5. Needs the local test database with the full sample data
// (node scripts/dev-local-db.js --full); every test is rolled back.
// Converted from src/modules/uploads/uploads.test.js (node:test, small seed) on 11/12/2026: same 14 cases, same
// expected results (docs/testing-guide.md, sections 5-7, 10 and 11).
// confirmUpload writes no database row (the attachments row is inserted later by FE-05 / FE-06 / FE-08 through
// utils/attachments.js): each test checks that the attachments table is unchanged - a count before and after, so the
// rows seed-full already holds do not matter. Not logged in activity_logs; UTC012..UTC014 check the console warning
// "[uploads] refused …" instead. The size limit is read from system_settings (upload.max_file_mb): kept-shared.json
// already holds 10, and each test still sets it, as the old file did.
//
// Seed-full data: binhnv -> sm.binhnv (School Manager, "user 4" of the TC; the real user_id is looked up, never
// hard-coded), haltt -> sm.haltt (the other School Manager, guide table 11.2), the other user of UTC007 / UTC008 -
// only "a different user id" is needed there.
//
// Storage: localDb.js sets STORAGE_DRIVER=local (UTC001 uses it as it is). UTC002..UTC014 need "STORAGE_DRIVER =
// supabase, storage calls stubbed": each test switches env.storage.driver to supabase, points env.storage.supabaseUrl
// at a fake host and replaces globalThis.fetch with an in-memory Storage (object/info, object/authenticated, object/move,
// DELETE object/<bucket>), so utils/storage.js runs its Supabase code and no request leaves the machine. Restored after
// each test. No module mocking is needed, so `npx vitest run` on this file alone works.
// The upload ticket is signed here with env.jwt.secret, purpose UPLOAD, for tmp/<user>/abc.pdf (school-post,
// application/pdf, 1000 bytes, signed in 2026/11).
//
// Cases that checked both the error code and its message used two assert.rejects, which called confirmUpload twice;
// here one call is caught and status, code, message and details are checked on it. The expected values are unchanged.
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { actorOf, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js'; // ALWAYS first

const { confirmUpload } = await import('@src/modules/uploads/uploads.service.js');
const { env } = await import('@src/config/env.js');
const { pool } = await import('@src/config/db.js');

const MB = 1024 * 1024;
const FAKE_STORAGE = 'https://storage.test';
const BUCKET = 'attachments';
const OTHER_USER = 'sm.haltt';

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

// The error of one call, so status, code, message and details are checked without calling the service twice.
const failure = (promise) => promise.then(() => null, (e) => e);

describe.skipIf(skipReason)('confirmUpload() – uploads.service.js', () => {
  rollbackEachTest();

  let user; // sm.binhnv, School Manager ("user 4" of the TC)
  let tmpKey; // tmp/<user>/abc.pdf
  let finalKey;
  let request; // the valid request of the TC
  let storage;
  let attachmentsBefore;
  const saved = {};
  beforeEach(async () => {
    user = await actorOf('sm.binhnv', 'SCHOOL_MANAGER');
    tmpKey = `tmp/${user.userId}/abc.pdf`;
    finalKey = 'school-posts/2026/11/abc.pdf';
    request = { storageKey: tmpKey, fileName: 'Lịch họp.pdf', uploadTicket: ticketFor({ userId: user.userId, storageKey: tmpKey }) };
    // Upload limit 10 MB (system_settings, read by getNumberSetting through the redirected pool).
    await pool.query(`UPDATE system_settings SET setting_value = '10' WHERE setting_key = 'upload.max_file_mb'`);
    expect(await value(`SELECT setting_value FROM system_settings WHERE setting_key = 'upload.max_file_mb'`)).toBe('10');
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
    expect(await value('SELECT COUNT(*) FROM attachments')).toBe(attachmentsBefore);
    env.storage.driver = saved.driver;
    env.storage.supabaseUrl = saved.supabaseUrl;
    globalThis.fetch = saved.fetch;
    vi.restoreAllMocks();
  });

  // The console.warn calls of the test (UTC012..UTC014), first argument only.
  const captureWarnings = () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    return () => warn.mock.calls.map((c) => c[0]);
  };
  const refusedLine = (message, stored) =>
    `[uploads] refused ${tmpKey} of user ${user.userId}: ${message} (declared application/pdf, 1000 B; stored ${stored})`;

  test('UTC001 the local storage driver cannot confirm a direct upload', async () => {
    env.storage.driver = 'local'; // as set by localDb.js (STORAGE_DRIVER=local)
    expect(process.env.STORAGE_DRIVER).toBe('local');

    const err = await failure(confirmUpload(user, { storageKey: `tmp/${user.userId}/a.pdf`, fileName: 'a.pdf' }));
    expect(err).toMatchObject({
      status: 503, code: 'MSG_UPLOAD_FAILED', message: 'Direct upload needs STORAGE_DRIVER=supabase on the server.',
    });
    expect(storage.calls).toEqual([]);
  });

  test('UTC002 a real PDF of the announced size is moved out of tmp/', async () => {
    storage.put(tmpKey, pdfOf(1000), 'application/pdf');

    const result = await confirmUpload(user, request);

    expect(result).toEqual({
      storageKey: finalKey, bucket: BUCKET, fileName: 'Lịch họp.pdf', mimeType: 'application/pdf', sizeBytes: 1000,
    });
    expect(storage.has(tmpKey)).toBe(false);
    expect(storage.has(finalKey)).toBe(true);
    expect(storage.keys()).toEqual([`${BUCKET}/${finalKey}`]);
  });

  test('UTC003 confirming the same upload again gives the same answer and moves nothing', async () => {
    storage.put(tmpKey, pdfOf(1000), 'application/pdf');
    const first = await confirmUpload(user, request); // the earlier confirm: the object is now in its final folder
    const movesBefore = storage.calls.filter((c) => c.apiPath === 'object/move').length;
    expect(movesBefore).toBe(1);

    const again = await confirmUpload(user, request);

    expect(again).toEqual(first);
    expect(storage.calls.filter((c) => c.apiPath === 'object/move').length).toBe(movesBefore);
    expect(storage.keys()).toEqual([`${BUCKET}/${finalKey}`]);
  });

  test('UTC004 a System Admin is refused', async () => {
    storage.put(tmpKey, pdfOf(1000), 'application/pdf');

    await expect(confirmUpload({ ...user, activeRole: 'SYSTEM_ADMIN' }, request))
      .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });

    expect(storage.calls).toEqual([]);
    expect(storage.has(tmpKey)).toBe(true);
  });

  test('UTC005 an empty file name', async () => {
    const err = await failure(confirmUpload(user, { ...request, fileName: '' }));
    expect(err).toMatchObject({ status: 400, code: 'MSG_REQUIRED', message: 'Please give the file name.' });
    expect(storage.calls).toEqual([]);
  });

  test('UTC006 no storageKey', async () => {
    const { storageKey: _left, ...body } = request;

    const err = await failure(confirmUpload(user, body));
    expect(err).toMatchObject({ status: 400, code: 'MSG_REQUIRED', message: 'storageKey is required.' });
    expect(storage.calls).toEqual([]);
  });

  test("UTC007 a key in another user's folder", async () => {
    const other = await userId(OTHER_USER);
    expect(other).not.toBe(user.userId);

    await expect(confirmUpload(user, { ...request, storageKey: `tmp/${other}/abc.pdf` }))
      .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(storage.calls).toEqual([]);
  });

  test('UTC008 a key that climbs out of the own folder', async () => {
    const other = await userId(OTHER_USER);

    await expect(confirmUpload(user, { ...request, storageKey: `tmp/${user.userId}/../${other}/abc.pdf` }))
      .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(storage.calls).toEqual([]);
  });

  test('UTC009 an invalid upload ticket', async () => {
    storage.put(tmpKey, pdfOf(1000), 'application/pdf');

    const err = await failure(confirmUpload(user, { ...request, uploadTicket: 'abc' }));
    expect(err).toMatchObject({
      status: 400, code: 'MSG_UPLOAD_FAILED', message: 'The upload has expired. Please upload the file again.',
    });
    expect(storage.calls).toEqual([]);
    expect(storage.has(tmpKey)).toBe(true);
  });

  test('UTC010 the ticket of another key', async () => {
    const otherKey = `tmp/${user.userId}/other.pdf`;
    storage.put(otherKey, pdfOf(1000), 'application/pdf');

    await expect(confirmUpload(user, { ...request, storageKey: otherKey }))
      .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });

    expect(storage.calls).toEqual([]);
    expect(storage.has(otherKey)).toBe(true);
  });

  test('UTC011 nothing was uploaded', async () => {
    expect(storage.keys()).toEqual([]);

    const err = await failure(confirmUpload(user, request));
    expect(err).toMatchObject({
      status: 404, code: 'NOT_FOUND', message: 'The uploaded file was not found. Please upload it again.',
    });
    expect(storage.calls.some((c) => c.method !== 'GET')).toBe(false);
  });

  test('UTC012 a stored object of another size than announced', async () => {
    storage.put(tmpKey, pdfOf(2000), 'application/pdf');
    const warnings = captureWarnings();

    const err = await failure(confirmUpload(user, request));
    expect(err).toMatchObject({ status: 400, code: 'MSG_UPLOAD_FAILED' });
    expect(err.details).toEqual({ reason: 'SIZE' });

    expect(warnings()).toEqual([
      refusedLine('The uploaded file is not the one that was announced.', 'application/pdf, 2000 B'),
    ]);
    expect(storage.has(tmpKey)).toBe(false); // the temporary object is deleted
    expect(storage.has(finalKey)).toBe(false);
  });

  test('UTC013 a stored object whose content is not a PDF', async () => {
    storage.put(tmpKey, fileOf('hello', 1000), 'application/pdf'); // right size and Content-Type, wrong magic bytes
    const warnings = captureWarnings();

    const err = await failure(confirmUpload(user, request));
    expect(err).toMatchObject({ status: 400, code: 'MSG_UPLOAD_FAILED' });
    expect(err.details).toEqual({ reason: 'TYPE' });

    expect(warnings()).toEqual([
      refusedLine('The content of the file does not match its type.', 'application/pdf, 1000 B'),
    ]);
    expect(storage.has(tmpKey)).toBe(false);
    expect(storage.has(finalKey)).toBe(false);
  });

  test('UTC014 a stored object of 10 MB + 1 byte, announced as such', async () => {
    const size = 10 * MB + 1;
    const ticket = ticketFor({ userId: user.userId, storageKey: tmpKey, sizeBytes: size });
    storage.put(tmpKey, pdfOf(size), 'application/pdf');
    const warnings = captureWarnings();

    const err = await failure(confirmUpload(user, { ...request, uploadTicket: ticket }));
    expect(err).toMatchObject({ status: 400, code: 'MSG_FILE_TOO_LARGE' });
    expect(err.details).toEqual({ maxMb: 10 });

    expect(warnings()).toEqual([
      `[uploads] refused ${tmpKey} of user ${user.userId}: The file must not be larger than 10 MB. `
        + `(declared application/pdf, ${size} B; stored application/pdf, ${size} B)`,
    ]);
    expect(storage.has(tmpKey)).toBe(false); // the temporary object is deleted
    expect(storage.has(finalKey)).toBe(false);
  });
});
