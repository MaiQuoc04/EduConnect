// Report 5.1, sheet "calendar" (FE-10, DungTD): eventBody() – calendar.validation.js (UTC001..UTC012, pure) and
// sendClassEventReminders() – calendar.reminders.js (UTC013..UTC018, local test database, every test rolled back).
//
// Seed-full data used (dev-local-db.js --full, 2026-2027): class 10A1 (homeroom vuhtgv000015, the event's creator), its
// studying students and their ACTIVE parents (the expected recipients are read from the database). Each reminder test inserts its own class event E of 10A1; every other event of the database is
// marked as already reminded first, so only E can be due. The email addresses of the people of 10A1 are emptied in the
// transaction, so the UC-142 email step queues nothing.
import { beforeEach, describe, expect, test } from 'vitest';
import { rollbackEachTest, skipReason, userId, value } from '../../../helpers/localDb.js';

// Load the modules in the app's order (routes.js): the calendar service is part of an import cycle.
await import('@src/routes.js');
const { eventBody } = await import('@src/modules/calendar/calendar.validation.js');
const { sendClassEventReminders } = await import('@src/modules/calendar/calendar.reminders.js');
const { pool } = await import('@src/config/db.js');

describe('eventBody() – calendar.validation.js', () => {
  const body = (fields = {}) => ({
    classId: '1',
    categoryId: '1',
    title: 'Họp phụ huynh',
    startAt: '2026-12-05T18:00',
    endAt: '2026-12-05T19:30',
    forParents: true,
    ...fields,
  });
  const check = (fields, create = true) => eventBody({ body: body(fields) }, { create });
  const fails = (fields, error, create = true) =>
    expect(() => check(fields, create)).toThrow(expect.objectContaining({ status: 400, ...error }));

  test('UTC001 valid create body -> cleaned event, flags false unless sent, viewerIds []', () => {
    expect(check({})).toMatchObject({
      classId: '1',
      subjectId: null,
      categoryId: '1',
      title: 'Họp phụ huynh',
      startAt: '2026-12-05T18:00',
      endAt: '2026-12-05T19:30',
      forStudents: false,
      forParents: true,
      forSubjectTeachers: false,
      viewerIds: [],
    });
  });

  test('UTC002 title with extra spaces, viewerIds ["5","5","7"] -> title "Kiểm tra 15 phút", viewerIds ["5","7"]', () => {
    const out = check({ title: '  Kiểm tra   15 phút  ', viewerIds: ['5', '5', '7'] });
    expect(out.title).toBe('Kiểm tra 15 phút');
    expect(out.viewerIds).toEqual(['5', '7']);
  });

  test('UTC003 update body with classId -> 400 MSG_INVALID_INPUT "Unknown fields."', () => {
    fails({}, { code: 'MSG_INVALID_INPUT', message: 'Unknown fields.' }, false);
  });

  test('UTC004 categoryId missing -> 400 MSG_EVENT_CATEGORY "categoryId is required."', () => {
    fails({ categoryId: undefined }, { code: 'MSG_EVENT_CATEGORY', message: 'categoryId is required.' });
  });

  test('UTC005 title "" -> 400 MSG_EVENT_TITLE { reason: REQUIRED } "Title is required."', () => {
    fails({ title: '' }, { code: 'MSG_EVENT_TITLE', message: 'Title is required.', details: { reason: 'REQUIRED' } });
  });

  test('UTC006 title 255 characters accepted, 256 -> 400 MSG_EVENT_TITLE { reason: TOO_LONG, max: 255 }', () => {
    expect(check({ title: 'a'.repeat(255) }).title).toHaveLength(255);
    fails({ title: 'a'.repeat(256) }, { code: 'MSG_EVENT_TITLE', message: 'Title is too long.', details: { reason: 'TOO_LONG', max: 255 } });
  });

  test('UTC007 description of 2001 characters -> 400 MSG_EVENT_DESCRIPTION { max: 2000 }', () => {
    fails({ description: 'a'.repeat(2001) }, { code: 'MSG_EVENT_DESCRIPTION', message: 'Description is too long.', details: { max: 2000 } });
  });

  test('UTC008 startAt "2026-12-05 18:00" (no T) -> 400 MSG_INVALID_DATE { field: startAt }', () => {
    fails({ startAt: '2026-12-05 18:00' }, { code: 'MSG_INVALID_DATE', message: 'startAt must be YYYY-MM-DDTHH:MM.', details: { field: 'startAt' } });
  });

  test('UTC009 endAt = startAt -> 400 MSG_EVENT_TIME { reason: END_BEFORE_START }', () => {
    fails({ endAt: '2026-12-05T18:00' }, { code: 'MSG_EVENT_TIME', message: 'endAt must be after startAt.', details: { reason: 'END_BEFORE_START' } });
  });

  test('UTC010 endAt on the next day -> 400 MSG_EVENT_TIME { reason: END_OTHER_DAY }', () => {
    fails(
      { endAt: '2026-12-06T08:00' },
      { code: 'MSG_EVENT_TIME', message: 'endAt must be on the same day as startAt.', details: { reason: 'END_OTHER_DAY' } },
    );
  });

  test('UTC011 forStudents = "yes" -> 400 MSG_INVALID_INPUT { field: forStudents }', () => {
    fails({ forStudents: 'yes' }, { code: 'MSG_INVALID_INPUT', message: 'forStudents must be true or false.', details: { field: 'forStudents' } });
  });

  test('UTC012 100 different viewerIds accepted, 101 -> 400 MSG_EVENT_VIEWERS { reason: TOO_MANY, max: 100 }', () => {
    const ids = (n) => Array.from({ length: n }, (_, i) => String(i + 1));
    expect(check({ viewerIds: ids(100) }).viewerIds).toHaveLength(100);
    fails({ viewerIds: ids(101) }, { code: 'MSG_EVENT_VIEWERS', message: 'Too many people.', details: { reason: 'TOO_MANY', max: 100 } });
  });
});

describe.skipIf(skipReason)('sendClassEventReminders() – calendar.reminders.js (local test database)', () => {
  rollbackEachTest();

  let classId;
  beforeEach(async () => {
    classId = await value(
      `SELECT c.class_id FROM classes c JOIN school_years sy ON sy.school_year_id = c.school_year_id
       WHERE c.class_name = '10A1' AND sy.year_name = '2026-2027' AND c.deleted_at IS NULL`,
    );
    await pool.query('UPDATE class_events SET reminded_at = NOW() WHERE reminded_at IS NULL');
    // No email for anyone of 10A1 (UC-142 would queue one per student / parent with an email).
    await pool.query(
      `UPDATE users SET email = NULL WHERE user_id IN (
         SELECT s.user_id FROM class_enrollments e JOIN students s ON s.student_id = e.student_id WHERE e.class_id = $1
         UNION SELECT p.user_id FROM class_enrollments e JOIN student_parents sp ON sp.student_id = e.student_id
               JOIN parents p ON p.parent_id = sp.parent_id WHERE e.class_id = $1)`,
      [classId],
    );
  });

  // Event E of 10A1 for the parents: created `created` ago (SQL interval), starts at `start` (SQL expression).
  // TOMORROW = the first minute of tomorrow (Vietnam time), which is always within the next 24 hours.
  const TOMORROW = `LEAST(NOW() + INTERVAL '1 day',
    (((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1) + TIME '00:01') AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
  const addEvent = async ({ created = '3 days', start = TOMORROW, deleted = false } = {}) =>
    value(
      `INSERT INTO class_events (class_id, category_id, title, start_at, end_at, for_parents, created_by, created_at, deleted_at)
       VALUES ($1, (SELECT category_id FROM event_categories WHERE code = 'PARENT_MEETING'), 'Họp phụ huynh cuối kỳ',
               ${start}, ${start} + INTERVAL '1 hour', TRUE, $2, NOW() - $3::interval, CASE WHEN $4::boolean THEN NOW() END)
       RETURNING event_id`,
      [classId, await userId('vuhtgv000015'), created, deleted],
    );
  const notifications = async (eventId) =>
    (
      await pool.query(
        `SELECT n.title, COUNT(r.user_id)::int AS recipients, bool_and(r.role_code = 'PARENT') AS "allParents",
                array_agg(u.username ORDER BY u.username) AS users
         FROM notifications n JOIN notification_recipients r ON r.notification_id = n.notification_id
         JOIN users u ON u.user_id = r.user_id
         WHERE n.target_type = 'CLASS_EVENT' AND n.target_id = $1 GROUP BY n.notification_id, n.title`,
        [eventId],
      )
    ).rows;
  const parentsOf10A1 = async () =>
    (
      await pool.query(
        `SELECT DISTINCT u.username FROM class_enrollments e JOIN student_parents sp ON sp.student_id = e.student_id
         JOIN parents p ON p.parent_id = sp.parent_id JOIN users u ON u.user_id = p.user_id
         WHERE e.class_id = $1 AND e.status = 'STUDYING' AND u.status = 'ACTIVE' ORDER BY 1`,
        [classId],
      )
    ).rows.map((r) => r.username);

  test('UTC013 E (parents) created 3 days ago, starts tomorrow within 24 hours -> { events 1, recipients = parents }, reminded_at set', async () => {
    const E = await addEvent();
    const parents = await parentsOf10A1();
    expect(await sendClassEventReminders()).toEqual({ events: 1, recipients: parents.length });
    const sent = await notifications(E);
    expect(sent).toEqual([{ title: 'Ngày mai – lớp 10A1: Họp phụ huynh cuối kỳ', recipients: parents.length, allParents: true, users: parents }]);
    expect(await value('SELECT reminded_at IS NOT NULL FROM class_events WHERE event_id = $1', [E])).toBe(true);
  });

  test('UTC014 same event, job run a second time -> { events 0, recipients 0 }', async () => {
    const E = await addEvent();
    await sendClassEventReminders();
    expect(await sendClassEventReminders()).toEqual({ events: 0, recipients: 0 });
    expect(await notifications(E)).toHaveLength(1);
  });

  test('UTC015 event created 3 hours before its start -> { events 0 } (less than a day ahead)', async () => {
    await addEvent({ created: '1 hour', start: "NOW() + INTERVAL '2 hours'" });
    expect(await sendClassEventReminders()).toMatchObject({ events: 0 });
  });

  test('UTC016 event starting in 25 hours -> { events 0 } (not due yet)', async () => {
    await addEvent({ start: "NOW() + INTERVAL '25 hours'" });
    expect(await sendClassEventReminders()).toMatchObject({ events: 0 });
  });

  test('UTC017 event deleted, due within the next 24 hours -> { events 0 }', async () => {
    await addEvent({ deleted: true });
    expect(await sendClassEventReminders()).toMatchObject({ events: 0 });
  });

  test('UTC018 created 3 days ago, starts in 3 hours today -> { events 1 }, title "Hôm nay – lớp …"', async () => {
    // "today" in Vietnam time: 3 hours from now, or one minute from now when that would pass midnight.
    const E = await addEvent({
      start: `CASE WHEN ((NOW() + INTERVAL '3 hours') AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
                   THEN NOW() + INTERVAL '3 hours' ELSE NOW() + INTERVAL '1 minute' END`,
    });
    expect(await sendClassEventReminders()).toMatchObject({ events: 1 });
    expect((await notifications(E))[0].title).toMatch(/^Hôm nay – lớp 10A1: /);
  });
});
