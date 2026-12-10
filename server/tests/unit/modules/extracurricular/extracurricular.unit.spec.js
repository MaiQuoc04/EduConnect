// Report 5.1, sheet "extracurricular" (FE-07, DungTD): activityBody() – extracurricular.validation.js (UTC001..UTC016,
// pure) and registerChild() – extracurricular.service.js (UTC017..UTC025, local test database, every test rolled back).
//
// Seed-full data used (dev-local-db.js --full, 2026-2027): class 10A1 (homeroom vuhtgv000015); tientdhs000421 (father
// ph.trungtk1, one child); the twins sonpdhs000561 and dieppkhs000562 (parent ph.nampd, two children in 10A1); 11D1
// (homeroom giangtqgv000004, no child of ph.trungtk1). Activity A is inserted by each test in the 10A1 class feed
// (open, deadline in 2 days, start in 3 days); nothing is sent (registerChild sends no notification).
import { beforeEach, describe, expect, test } from 'vitest';
import { actorOf, rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js';

// Load the modules in the app's order (routes.js): the extracurricular service is part of an import cycle.
await import('@src/routes.js');
const { activityBody } = await import('@src/modules/extracurricular/extracurricular.validation.js');
const { registerChild } = await import('@src/modules/extracurricular/extracurricular.service.js');
const { pool } = await import('@src/config/db.js');

describe('activityBody() – extracurricular.validation.js', () => {
  const body = (fields = {}) => ({
    classId: '1',
    title: 'Dã ngoại Ba Vì',
    description: 'Tham quan và cắm trại một ngày.',
    location: 'Ba Vì',
    startAt: '2026-12-05T07:00',
    endAt: '2026-12-05T17:00',
    registrationDeadline: '2026-12-03T17:00',
    capacity: 20,
    ...fields,
  });
  const check = (fields, create = true) => activityBody({ body: body(fields) }, { create });
  const fails = (fields, error, create = true) =>
    expect(() => check(fields, create)).toThrow(expect.objectContaining({ status: 400, ...error }));

  test('UTC001 valid create body -> the cleaned activity', () => {
    expect(check({})).toEqual({
      classId: '1',
      stamp: undefined,
      title: 'Dã ngoại Ba Vì',
      description: 'Tham quan và cắm trại một ngày.',
      location: 'Ba Vì',
      startAt: '2026-12-05T07:00',
      endAt: '2026-12-05T17:00',
      registrationDeadline: '2026-12-03T17:00',
      capacity: 20,
    });
  });

  test('UTC002 capacity "" and endAt null -> capacity null (no limit), endAt null', () => {
    expect(check({ capacity: '', endAt: null })).toMatchObject({ capacity: null, endAt: null });
  });

  test('UTC003 update without classId, stamp "abc" -> classId undefined, stamp "abc"', () => {
    const { classId, ...rest } = body({ stamp: 'abc' });
    expect(activityBody({ body: rest }, { create: false })).toMatchObject({ classId: undefined, stamp: 'abc' });
    expect(classId).toBe('1');
  });

  test('UTC004 update with classId -> 400 MSG_INVALID_INPUT "Unknown fields." { fields: [classId] }', () => {
    fails({}, { code: 'MSG_INVALID_INPUT', message: 'Unknown fields.', details: { fields: ['classId'] } }, false);
  });

  test('UTC005 title of spaces only -> 400 MSG_ACTIVITY_TITLE { reason: EMPTY } "title is required."', () => {
    fails({ title: '   ' }, { code: 'MSG_ACTIVITY_TITLE', message: 'title is required.', details: { reason: 'EMPTY' } });
  });

  test('UTC006 title of 120 characters -> kept', () => {
    expect(check({ title: 'a'.repeat(120) }).title).toHaveLength(120);
  });

  test('UTC007 title of 121 characters -> 400 MSG_ACTIVITY_TITLE { reason: TOO_LONG, max: 120 }', () => {
    fails({ title: 'a'.repeat(121) }, { code: 'MSG_ACTIVITY_TITLE', message: 'title is too long.', details: { reason: 'TOO_LONG', max: 120 } });
  });

  test('UTC008 description of 5001 characters -> 400 MSG_ACTIVITY_DESCRIPTION { reason: TOO_LONG, max: 5000 }', () => {
    fails(
      { description: 'a'.repeat(5001) },
      { code: 'MSG_ACTIVITY_DESCRIPTION', message: 'description is too long.', details: { reason: 'TOO_LONG', max: 5000 } },
    );
  });

  test('UTC009 location "" -> 400 MSG_ACTIVITY_LOCATION { reason: EMPTY } "location is required."', () => {
    fails({ location: '' }, { code: 'MSG_ACTIVITY_LOCATION', message: 'location is required.', details: { reason: 'EMPTY' } });
  });

  test('UTC010 startAt "2026-02-30T07:00" (no such day) -> 400 MSG_INVALID_INPUT { field: startAt }', () => {
    fails({ startAt: '2026-02-30T07:00' }, { code: 'MSG_INVALID_INPUT', message: 'Invalid startAt.', details: { field: 'startAt' } });
  });

  test('UTC011 endAt = startAt -> 400 MSG_ACTIVITY_TIME { reason: END_BEFORE_START }', () => {
    fails(
      { endAt: '2026-12-05T07:00' },
      { code: 'MSG_ACTIVITY_TIME', message: 'endAt must be after startAt.', details: { reason: 'END_BEFORE_START' } },
    );
  });

  test('UTC012 registrationDeadline = startAt -> accepted', () => {
    expect(check({ registrationDeadline: '2026-12-05T07:00' }).registrationDeadline).toBe('2026-12-05T07:00');
  });

  test('UTC013 deadline one minute after the start -> 400 MSG_ACTIVITY_TIME { reason: DEADLINE_AFTER_START }', () => {
    fails(
      { registrationDeadline: '2026-12-05T07:01' },
      {
        code: 'MSG_ACTIVITY_TIME',
        message: 'The registration deadline must not be after the start.',
        details: { reason: 'DEADLINE_AFTER_START' },
      },
    );
  });

  test('UTC014 capacity 1000 -> capacity 1000', () => {
    expect(check({ capacity: 1000 }).capacity).toBe(1000);
  });

  test('UTC015 capacity 0, then 1001, then 2.5 -> 400 MSG_ACTIVITY_CAPACITY { reason: RANGE, max: 1000 } for each', () => {
    for (const capacity of [0, 1001, 2.5]) {
      fails(
        { capacity },
        { code: 'MSG_ACTIVITY_CAPACITY', message: 'Capacity must be a whole number from 1.', details: { reason: 'RANGE', max: 1000 } },
      );
    }
  });

  test('UTC016 extra field "status" -> 400 MSG_INVALID_INPUT "Unknown fields." { fields: [status] }', () => {
    fails({ status: 'OPEN' }, { code: 'MSG_INVALID_INPUT', message: 'Unknown fields.', details: { fields: ['status'] } });
  });
});

describe.skipIf(skipReason)('registerChild() – extracurricular.service.js (local test database)', () => {
  rollbackEachTest();

  const studentId = (username) =>
    value('SELECT s.student_id::text FROM students s JOIN users u ON u.user_id = s.user_id WHERE u.username = $1', [username]);
  const classId = (name) =>
    value(
      `SELECT c.class_id FROM classes c JOIN school_years sy ON sy.school_year_id = c.school_year_id
       WHERE c.class_name = $1 AND sy.year_name = '2026-2027' AND c.deleted_at IS NULL`,
      [name],
    );

  // An open activity in the class feed: deadline in 2 days, start in 3 days unless told otherwise.
  async function addActivity({ className = '10A1', capacity = 20, deadline = "NOW() + INTERVAL '2 days'", status = 'OPEN' } = {}) {
    const cls = await classId(className);
    const homeroom = await value(
      'SELECT t.user_id FROM classes c JOIN teachers t ON t.teacher_id = c.homeroom_teacher_id WHERE c.class_id = $1',
      [cls],
    );
    const postId = await value(
      `INSERT INTO posts (group_id, author_id, content, approval_status, reviewed_by, reviewed_at)
       VALUES ((SELECT group_id FROM groups WHERE class_id = $1 AND group_type = 'GENERAL' AND deleted_at IS NULL ORDER BY group_id LIMIT 1),
               $2, 'Dã ngoại', 'APPROVED', $2, NOW()) RETURNING post_id`,
      [cls, homeroom],
    );
    return String(
      await value(
        `INSERT INTO extracurricular_events (post_id, title, location, start_at, end_at, registration_deadline, capacity, status, cancelled_at)
         VALUES ($1, 'Dã ngoại Ba Vì', 'Ba Vì', NOW() + INTERVAL '3 days', NOW() + INTERVAL '3 days 8 hours', ${deadline}, $2, $3::varchar,
                 CASE WHEN $3::varchar = 'CANCELLED' THEN NOW() END)
         RETURNING event_id`,
        [postId, capacity, status],
      ),
    );
  }
  const register = async (eventId, student, status = 'REGISTERED', by = 'ph.trungtk1') =>
    pool.query(
      `INSERT INTO event_registrations (event_id, student_id, registered_by, status, registered_at, cancelled_at)
       VALUES ($1, $2, $3, $4::varchar, NOW() - INTERVAL '1 day', CASE WHEN $4::varchar = 'CANCELLED' THEN NOW() END)`,
      [eventId, await studentId(student), await userId(by), status],
    );
  const registrations = async (eventId, student) =>
    (
      await pool.query(
        `SELECT r.status, u.username AS "registeredBy", r.cancelled_at AS "cancelledAt"
         FROM event_registrations r JOIN users u ON u.user_id = r.registered_by WHERE r.event_id = $1 AND r.student_id = $2`,
        [eventId, await studentId(student)],
      )
    ).rows;

  let trungtk1;
  let nampd;
  let bao; // tientdhs000421
  let khang; // sonpdhs000561
  beforeEach(async () => {
    trungtk1 = await actorOf('ph.trungtk1', 'PARENT');
    nampd = await actorOf('ph.nampd', 'PARENT');
    bao = await studentId('tientdhs000421');
    khang = await studentId('sonpdhs000561');
  });

  test('UTC017 ph.trungtk1 registers tientdhs000421 (open, nobody registered) -> REGISTERED, registered_by ph.trungtk1', async () => {
    const A = await addActivity();
    const out = await registerChild(trungtk1, A, { studentId: bao });
    // Act result: the activity detail with tientdhs000421 REGISTERED by ph.trungtk1.
    expect(out.registrations).toEqual([expect.objectContaining({ studentId: Number(bao), status: 'REGISTERED', byMe: true })]);
    expect(await registrations(A, 'tientdhs000421')).toEqual([{ status: 'REGISTERED', registeredBy: 'ph.trungtk1', cancelledAt: null }]);
  });

  test('UTC018 tientdhs000421 already REGISTERED -> 409 MSG_ACTIVITY_ALREADY_REGISTERED', async () => {
    const A = await addActivity();
    await register(A, 'tientdhs000421');
    await expect(registerChild(trungtk1, A, { studentId: bao })).rejects.toMatchObject({ status: 409, code: 'MSG_ACTIVITY_ALREADY_REGISTERED' });
  });

  test('UTC019 registration CANCELLED earlier -> same row back to REGISTERED, cancelled_at NULL', async () => {
    const A = await addActivity();
    await register(A, 'tientdhs000421', 'CANCELLED');
    await registerChild(trungtk1, A, { studentId: bao });
    expect(await registrations(A, 'tientdhs000421')).toEqual([{ status: 'REGISTERED', registeredBy: 'ph.trungtk1', cancelledAt: null }]);
  });

  test('UTC020 capacity 1 with one child registered -> 409 MSG_ACTIVITY_FULL { capacity: 1 }', async () => {
    const A = await addActivity({ capacity: 1 });
    await register(A, 'tientdhs000421');
    await expect(registerChild(nampd, A, { studentId: khang })).rejects.toMatchObject({
      status: 409,
      code: 'MSG_ACTIVITY_FULL',
      details: { capacity: 1 },
    });
  });

  test('UTC021 capacity 2 with one child registered -> sonpdhs000561 REGISTERED (the last place)', async () => {
    const A = await addActivity({ capacity: 2 });
    await register(A, 'tientdhs000421');
    await registerChild(nampd, A, { studentId: khang });
    expect(await registrations(A, 'sonpdhs000561')).toEqual([{ status: 'REGISTERED', registeredBy: 'ph.nampd', cancelledAt: null }]);
  });

  test('UTC022 sonpdhs000561 is not a child of ph.trungtk1 -> 403 MSG_ACTIVITY_CHILD', async () => {
    const A = await addActivity();
    await expect(registerChild(trungtk1, A, { studentId: khang })).rejects.toMatchObject({ status: 403, code: 'MSG_ACTIVITY_CHILD' });
  });

  test('UTC023 registration deadline passed -> 409 MSG_ACTIVITY_CLOSED', async () => {
    const A = await addActivity({ deadline: "NOW() - INTERVAL '1 hour'" });
    await expect(registerChild(trungtk1, A, { studentId: bao })).rejects.toMatchObject({ status: 409, code: 'MSG_ACTIVITY_CLOSED' });
  });

  test('UTC024 activity CANCELLED -> 409 MSG_ACTIVITY_CANCELLED', async () => {
    const A = await addActivity({ status: 'CANCELLED' });
    await expect(registerChild(trungtk1, A, { studentId: bao })).rejects.toMatchObject({ status: 409, code: 'MSG_ACTIVITY_CANCELLED' });
  });

  test('UTC025 activity of 11D1 (no child of ph.trungtk1 there) -> 404 MSG_ACTIVITY_NOT_FOUND', async () => {
    const A = await addActivity({ className: '11D1' });
    await expect(registerChild(trungtk1, A, { studentId: bao })).rejects.toMatchObject({ status: 404, code: 'MSG_ACTIVITY_NOT_FOUND' });
  });
});
