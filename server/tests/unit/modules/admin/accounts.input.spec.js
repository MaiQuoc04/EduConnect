// Report 5.1, sheet "admin" (FE-13, LinhNM): readAccountInput() – accounts.service.js, UTC001..UTC024 (UC-95 field rules).
// Pure function: no database is used; localDb.js is imported only to keep config/env.js away from .env.
// Moved from src/modules/admin/accounts.input.test.js (node:test): same cases, Vitest syntax.
import { describe, expect, test } from 'vitest';
import '../../../helpers/localDb.js'; // ALWAYS first (environment only)

const { readAccountInput } = await import('@src/modules/admin/accounts.service.js');

const read = (body) => readAccountInput(body);
const manager = (extra) => ({ fullName: 'An', roles: ['SCHOOL_MANAGER'], ...extra });
const student = (extra) => ({ fullName: 'An', roles: ['STUDENT'], student: { studentCode: 'HS000001', ...extra } });
const teacher = (extra) => ({ fullName: 'An', roles: ['TEACHER'], teacher: { teacherCode: 'GV000001', ...extra } });
// `length` characters that still form an email address.
const email = (length) => `${'a'.repeat(length - '@x.vn'.length)}@x.vn`;

const refused = (id, title, body, errors) =>
  test(`${id} ${title}`, () => {
    expect(read(body).errors).toEqual(errors);
  });

describe('readAccountInput() – accounts.service.js', () => {
  test('UTC001 student: trims the name and upper-cases the code', () => {
    const { input, errors } = read({
      fullName: '  Nguyễn   Văn An ',
      roles: ['STUDENT'],
      student: { studentCode: 'hs000123', dob: '2010-09-05', gender: 'MALE' },
    });
    expect(errors).toEqual({});
    expect(input.fullName).toBe('Nguyễn Văn An');
    expect(input.student.studentCode).toBe('HS000123');
  });

  test('UTC002 teacher: removes spaces in the code', () => {
    const { input, errors } = read({
      fullName: 'Trần Thị Bình',
      roles: ['TEACHER'],
      teacher: { teacherCode: 'gv 000042', department: 'Tổ Toán – Khoa học tự nhiên' },
    });
    expect(errors).toEqual({});
    expect(input.teacher.teacherCode).toBe('GV000042');
  });

  test('UTC003 parent: normalizes email and phone', () => {
    const { input, errors } = read({
      fullName: 'Lê Văn Cường',
      roles: ['PARENT'],
      email: ' PH.Cuong@Mail.COM ',
      phone: '+84 905 123 456',
      parent: { occupation: 'Kỹ sư' },
    });
    expect(errors).toEqual({});
    expect(input.email).toBe('ph.cuong@mail.com');
    expect(input.phone).toBe('0905123456');
  });

  test('UTC004 combinable roles, duplicate removed', () => {
    const { input, errors } = read({
      fullName: 'An',
      roles: ['TEACHER', 'PARENT', 'TEACHER'],
      phone: '0905123456',
      teacher: { teacherCode: 'GV000001' },
    });
    expect(errors).toEqual({});
    expect(input.roles).toEqual(['TEACHER', 'PARENT']);
  });

  test('UTC005 full name of 150 characters', () => {
    expect(read(manager({ fullName: 'a'.repeat(150) })).errors).toEqual({});
  });
  test('full name: Vietnamese, ethnic and hyphenated names are accepted', () => {
    for (const fullName of ['Nguyễn Thế Anh', "Ksor H'Bơr", 'Lê Hoàng-Nam', 'An', 'Lê Ý', 'Y Bhim Niê', 'Nguyễn'.normalize('NFD')]) {
      expect(read(manager({ fullName })).errors, fullName).toEqual({});
    }
  });
  test('full name: digits, other signs and fewer than 2 letters are refused', () => {
    for (const fullName of ['123', 'Nam123', '!!!', 'An@', 'An 😀', 'A', "-'.", 'An_Binh']) {
      expect(read(manager({ fullName })).errors, fullName).toEqual({ fullName: 'INVALID' });
    }
  });
  test('full name: an unchanged older name is kept, a changed one is checked', () => {
    const edit = (fullName) => readAccountInput(manager({ fullName }), { keep: { fullName: 'Học Sinh Thử 3' } }).errors;
    expect(edit('Học Sinh Thử 3')).toEqual({});
    expect(edit('Học Sinh Thử 4')).toEqual({ fullName: 'INVALID' });
  });

  refused('UTC006', 'full name of 151 characters', manager({ fullName: 'a'.repeat(151) }), { fullName: 'TOO_LONG' });
  test('UTC007 address of 500 and email of 149 characters', () => {
    expect(read(manager({ address: 'x'.repeat(500), email: email(149) })).errors).toEqual({});
  });
  refused('UTC008', 'address of 501 characters', manager({ address: 'x'.repeat(501) }), { address: 'TOO_LONG' });
  refused(
    'UTC009',
    'occupation of 101 characters',
    { fullName: 'An', roles: ['PARENT'], phone: '0905123456', parent: { occupation: 'x'.repeat(101) } },
    { occupation: 'TOO_LONG' },
  );
  refused('UTC010', 'student code with 3 digits', student({ studentCode: 'HS123' }), { studentCode: 'INVALID' });
  refused('UTC011', 'student code with 5 digits', student({ studentCode: 'HS12345' }), { studentCode: 'INVALID' });
  refused('UTC012', 'no body', undefined, { fullName: 'REQUIRED', roles: 'REQUIRED' });
  refused('UTC013', 'blank full name', manager({ fullName: '   ' }), { fullName: 'REQUIRED' });
  refused('UTC014', 'no role', { fullName: 'An', roles: [] }, { roles: 'REQUIRED' });
  refused('UTC015', 'unknown role', { fullName: 'An', roles: ['ADMIN'] }, { roles: 'INVALID' });
  refused(
    'UTC016',
    'Student stands alone',
    { fullName: 'An', roles: ['STUDENT', 'PARENT'], phone: '0905123456', student: { studentCode: 'HS000001' } },
    { roles: 'EXCLUSIVE' },
  );
  refused('UTC017', 'bad email', manager({ email: 'abc@' }), { email: 'INVALID' });
  refused('UTC018', 'bad phone', manager({ phone: '12345' }), { phone: 'INVALID' });
  refused('UTC019', 'parent without phone', { fullName: 'An', roles: ['PARENT'] }, { phone: 'REQUIRED_FOR_PARENT' });
  refused('UTC020', 'student without code', { fullName: 'An', roles: ['STUDENT'], student: {} }, { studentCode: 'REQUIRED' });
  refused('UTC021', 'bad date and gender formats', student({ dob: '05/09/2010', gender: 'NAM' }), {
    dob: 'INVALID',
    gender: 'INVALID',
  });
  refused('UTC022', 'impossible date', student({ dob: '2010-13-40' }), { dob: 'INVALID' });
  refused('UTC023', 'bad teacher code', teacher({ teacherCode: 'T0001' }), { teacherCode: 'INVALID' });
  refused('UTC024', 'department id that is not a number', teacher({ departmentId: 'abc' }), { department: 'NOT_IN_LIST' });
});
