import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { pool } from '../../config/db.js';
import { classifyMailError, htmlFor, readEmailTicks, textFor } from './attendance.emails.js';

// FE-12 UC-141 attendance email – pure parts (no database, no mail server): run with `node --test` from server/.

after(() => pool.end()); // importing the module opens the pool lazily; let the test process exit

describe('readEmailTicks', () => {
  test('missing or empty means no email', () => {
    assert.deepEqual(readEmailTicks({}), []);
    assert.deepEqual(readEmailTicks({ emailEnrollmentIds: null }), []);
    assert.deepEqual(readEmailTicks({ emailEnrollmentIds: [] }), []);
  });
  test('ids as numbers or numeric strings', () => {
    assert.deepEqual(readEmailTicks({ emailEnrollmentIds: [3, '7'] }), [3, 7]);
  });
  test('refuses duplicates, bad ids and non-lists', () => {
    for (const bad of [[1, 1], [0], [-2], ['x'], [1.5], 'abc', { a: 1 }]) {
      assert.throws(() => readEmailTicks({ emailEnrollmentIds: bad }), { code: 'MSG_ATTENDANCE_EMAIL_LIST' });
    }
    assert.throws(() => readEmailTicks({ emailEnrollmentIds: Array.from({ length: 201 }, (_, i) => i + 1) }), {
      code: 'MSG_ATTENDANCE_EMAIL_LIST',
    });
  });
});

describe('classifyMailError', () => {
  const cases = [
    [{ code: 'EAUTH', responseCode: 535, response: '535-5.7.8 Username and Password not accepted' }, 'MAIL_NOT_CONFIGURED'],
    [new Error('SMTP_HOST is not configured'), 'MAIL_NOT_CONFIGURED'],
    [{ code: 'EMESSAGE', responseCode: 550, response: '550-5.4.5 Daily user sending limit exceeded.' }, 'DAILY_LIMIT'],
    [{ code: 'EENVELOPE', responseCode: 421, response: '421 4.7.0 Try again later, closing connection. rate limited' }, 'DAILY_LIMIT'],
    [{ code: 'EENVELOPE', responseCode: 550, response: '550-5.1.1 The email account that you tried to reach does not exist.' }, 'INVALID_ADDRESS'],
    [{ code: 'EENVELOPE', message: 'No recipients defined' }, 'INVALID_ADDRESS'],
    [{ code: 'EMESSAGE', responseCode: 553, response: '553 sorry, that recipient address is not allowed' }, 'INVALID_ADDRESS'],
    [{ code: 'ECONNECTION', message: 'connect ECONNREFUSED 1.2.3.4:587' }, 'SERVER_UNAVAILABLE'],
    [{ code: 'ETIMEDOUT', message: 'Connection timeout' }, 'SERVER_UNAVAILABLE'],
    [{ code: 'EDNS', message: 'getaddrinfo ENOTFOUND smtp.example' }, 'SERVER_UNAVAILABLE'],
    [{ code: 'EMESSAGE', responseCode: 451, response: '451 4.3.0 Temporary server error' }, 'SERVER_UNAVAILABLE'],
    [{ code: 'EMESSAGE', responseCode: 552, response: '552 5.3.4 Message size exceeds fixed limit' }, 'OTHER'],
    [new Error('something else'), 'OTHER'],
    [undefined, 'OTHER'],
  ];
  for (const [err, kind] of cases) {
    test(`${err?.code ?? err?.message ?? 'nothing'} ${err?.responseCode ?? ''} -> ${kind}`, () => {
      assert.equal(classifyMailError(err), kind);
    });
  }
});

describe('email content', () => {
  const content = {
    studentName: 'Nguyễn Văn <An>',
    className: '10A1',
    date: '2026-12-10',
    period: 3,
    start: '08:40',
    end: '09:25',
    subjectName: 'Toán',
    teacherName: 'Trần Thị Bình',
    statusLabel: 'Vắng không phép',
    note: 'Không báo trước',
    semesterNo: 1,
    yearName: '2026-2027',
    countedAt: '10/12/2026 09:30',
    figures: { records: 120, late: 2, excused: 1, unexcused: 3, presentRate: 96.7 },
    link: 'http://localhost:5173/attendance',
  };

  test('student and parent greetings', () => {
    assert.match(textFor({ kind: 'STUDENT' }, content), /^Chào em Nguyễn Văn <An>,/);
    assert.match(textFor({ kind: 'PARENT' }, content), /^Kính gửi phụ huynh em Nguyễn Văn <An>,/);
  });

  test('period, note and figures, calm tone', () => {
    const text = textFor({ kind: 'PARENT' }, content);
    for (const part of [
      '- Ngày: 10/12/2026',
      '- Tiết: 3 (08:40–09:25)',
      '- Môn học: Toán',
      '- Giáo viên: Trần Thị Bình',
      '- Trạng thái: Vắng không phép',
      '- Ghi chú của giáo viên: Không báo trước',
      'Chuyên cần học kỳ 1 năm học 2026-2027 (tính đến 10/12/2026 09:30):',
      '- Số tiết đã điểm danh: 120',
      '- Đi muộn: 2',
      '- Vắng có phép: 1',
      '- Vắng không phép: 3',
      '- Tỷ lệ có mặt: 96,7%',
      'http://localhost:5173/attendance',
    ]) {
      assert.ok(text.includes(part), part);
    }
    assert.ok(!text.includes('!'), 'no exclamation marks');
  });

  test('no note line without a note; no rate without records', () => {
    const text = textFor({ kind: 'STUDENT' }, { ...content, note: null, figures: { ...content.figures, presentRate: null } });
    assert.ok(!text.includes('Ghi chú'));
    assert.ok(text.includes('- Tỷ lệ có mặt: chưa có số liệu'));
  });

  test('html escapes names and notes', () => {
    const html = htmlFor({ kind: 'PARENT' }, { ...content, note: '<script>x</script>' });
    assert.ok(html.includes('Nguyễn Văn &lt;An&gt;'));
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(!html.includes('<script>'));
  });
});
