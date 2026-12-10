import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { pool } from '../../config/db.js';
import { env } from '../../config/env.js';
import { emailNotifications, htmlFor, textFor } from './notificationEmails.js';

// FE-09 UC-142 important notifications by email – pure parts (no database, no mail server): `node --test` from server/.

after(() => pool.end()); // importing the module opens the pool lazily; let the test process exit

const person = {
  userId: 14,
  fullName: 'Trần Thị Ngọc Hân',
  email: 'han@example.test',
  title: 'Lớp 10A1: huỷ hoạt động ngoại khoá – Tham quan',
  detail: 'Hoạt động dự kiến 09:00 21/12/2026 đã bị huỷ.\nĐăng ký của con không còn hiệu lực.',
};
const link = `${env.clientOrigin.replace(/\/+$/, '')}/notifications`;

describe('textFor', () => {
  test('greets by name, carries title, detail, the notification page link and the no-reply line', () => {
    const text = textFor(person);
    assert.ok(text.startsWith('Chào Trần Thị Ngọc Hân,\n'));
    assert.ok(text.includes(person.title));
    assert.ok(text.includes(person.detail));
    assert.ok(text.includes(`Xem trên EduConnect, mục Thông báo: ${link}`));
    assert.ok(text.includes('vui lòng không trả lời email này'));
  });

  test('a notification without detail has no empty detail line', () => {
    const text = textFor({ ...person, detail: null });
    assert.ok(!text.includes('null'));
    assert.ok(text.includes(`${person.title}\n\nXem trên EduConnect`));
  });
});

describe('htmlFor', () => {
  test('escapes the title, detail and name, keeps line breaks of the detail', () => {
    const html = htmlFor({ ...person, fullName: 'A <b>', title: 'T & "x"', detail: 'line 1\n<script>2</script>' });
    assert.ok(html.includes('Chào A &lt;b&gt;,'));
    assert.ok(html.includes('T &amp; &quot;x&quot;'));
    assert.ok(html.includes('line 1<br>&lt;script&gt;2&lt;/script&gt;'));
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes(`href="${link}"`));
  });
});

describe('emailNotifications', () => {
  test('ignores empty and invalid ids without throwing or touching the database', () => {
    assert.doesNotThrow(() => emailNotifications([]));
    assert.doesNotThrow(() => emailNotifications(undefined));
    assert.doesNotThrow(() => emailNotifications([null, 0, -1, 'x', 1.5]));
  });
});
