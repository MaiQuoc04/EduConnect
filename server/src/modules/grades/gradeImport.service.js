import ExcelJS from 'exceljs';
import { badRequest, forbidden } from '../../utils/AppError.js';
import { conflict } from './grades.scope.js';
import { assertXlsx, readSheet } from '../../utils/excel.js';
import { parseResult, parseScore } from './grades.calc.js';
import { applyChanges, getBook } from './gradebook.service.js';

// Subjects assessed by comments (27/11/2026): a COMMENT book has Đạt / Chưa đạt in its cells instead of scores.
const RESULT_LONG = { PASS: 'Đạt', FAIL: 'Chưa đạt' };
const isComment = (book) => book.assessmentType === 'COMMENT';
// The value of one cell as written in the file: the score, or Đạt / Chưa đạt.
const cellValue = (entry) => (entry.result ? RESULT_LONG[entry.result] : entry.score);

// FE-11 (owner: Linh) – UC-84 Import Grades: the teacher downloads the grade book of a class × subject × semester as
// Excel (filled with the current scores), edits it and uploads it. Preview first; the import is all or nothing.
// ASSUMPTION (FE-11 owner, 10/11/2026, to confirm): an empty score cell keeps the current score; clearing a score is
// done on the grade entry screen (UC-83).

const MAX_ROWS = 200;
const CODE_HEADER = 'Mã học sinh';

// Column header of one score: "TX 1", "TX 2"… when the component has several scores, else its name ("GK").
const scoreHeader = (component, attemptNo) =>
  component.scoreCount > 1 ? `${component.name} ${attemptNo}` : component.name;

function scoreColumns(components) {
  const columns = [];
  for (const c of components) {
    for (let a = 1; a <= c.scoreCount; a += 1) {
      columns.push({ key: `s_${c.componentId}_${a}`, header: scoreHeader(c, a), componentId: c.componentId, attemptNo: a });
    }
  }
  return columns;
}

const slug = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

// Import needs the same rights as UC-83: assigned teacher, book not finalized, structure configured.
function assertEditable(book) {
  if (!book.assigned) throw forbidden('MSG_GRADES_NOT_ASSIGNED', 'You are not assigned to teach this subject in this class.');
  if (book.lock.status === 'LOCKED') {
    throw conflict('MSG_GRADES_FINALIZED', 'These grades are finalized. Ask the School Manager to unlock them.');
  }
  if (!book.components.length) throw conflict('MSG_STRUCTURE_EMPTY', 'This subject has no grade structure yet.');
}

// UC-84 step 1: the template = the grade book of the studying students, with their current scores.
export async function buildTemplate(params, user) {
  const book = await getBook(params, user);
  assertEditable(book);
  const columns = scoreColumns(book.components);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Diem');
  sheet.columns = [
    { header: 'STT', key: 'no', width: 6 },
    { header: CODE_HEADER, key: 'code', width: 14 },
    { header: 'Họ và tên', key: 'name', width: 28 },
    ...columns.map((c) => ({ header: c.header, key: c.key, width: 9 })),
  ];
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', xSplit: 3, ySplit: 1 }];
  book.students
    .filter((s) => s.status === 'STUDYING')
    .forEach((s, i) => {
      const row = { no: i + 1, code: s.studentCode, name: s.fullName };
      for (const sc of s.scores) {
        if (sc.score !== null || sc.result) row[`s_${sc.componentId}_${sc.attemptNo}`] = cellValue(sc);
      }
      sheet.addRow(row);
    });
  // COMMENT book: a drop-down Đạt / Chưa đạt in every result cell of the students' rows.
  if (isComment(book)) {
    const lastRow = sheet.rowCount;
    columns.forEach((_, i) => {
      for (let r = 2; r <= lastRow; r += 1) {
        sheet.getCell(r, 4 + i).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: ['"Đạt,Chưa đạt"'],
          showErrorMessage: true,
          errorTitle: 'Kết quả không hợp lệ',
          error: 'Chọn Đạt hoặc Chưa đạt.',
        };
      }
    });
  }

  const help = workbook.addWorksheet('Huong dan');
  help.getColumn(1).width = 110;
  [
    `Sổ điểm ${book.subject.subjectName} – lớp ${book.class.className} – học kỳ ${book.semester.semesterNo}, năm học ${book.semester.yearName}`,
    'Không đổi tên, thứ tự hay xoá các cột tiêu đề. Có thể xoá các cột STT, Họ và tên.',
    ...(isComment(book)
      ? [
          'Môn đánh giá bằng nhận xét: mỗi ô chọn hoặc ghi Đạt hoặc Chưa đạt.',
          'Ô để trống: giữ nguyên kết quả đang có. Muốn xoá một kết quả, hãy xoá trên màn hình Nhập điểm.',
          'Chỉ học sinh đang học trong lớp mới được nhập; mã học sinh phải đúng với danh sách lớp.',
          `Các cột đánh giá: ${book.components.map((c) => `${c.name} (${c.scoreCount} lần)`).join('; ')}.`,
        ]
      : [
          'Điểm từ 0 đến 10, tối đa 1 chữ số thập phân (dấu chấm hoặc dấu phẩy), ví dụ 8 hoặc 7,5.',
          'Ô để trống: giữ nguyên điểm đang có. Muốn xoá một điểm, hãy xoá trên màn hình Nhập điểm.',
          'Chỉ học sinh đang học trong lớp mới được nhập; mã học sinh phải đúng với danh sách lớp.',
          `Các cột điểm: ${book.components.map((c) => `${c.name} (hệ số ${c.weight}, ${c.scoreCount} lần)`).join('; ')}.`,
        ]),
  ].forEach((line, i) => {
    help.addRow([line]).font = i === 0 ? { bold: true, size: 13 } : {};
  });

  const filename = `diem-${slug(book.class.className)}-${slug(book.subject.subjectCode)}-hk${book.semester.semesterNo}.xlsx`;
  return { workbook, filename };
}

// Export of a grade book (SCR-44 / SCR-68): every student of the class with each score, the semester average and a
// note (left the class / missing scores). For reading and printing – to change scores use the import template above.
// Allowed to everyone who can view the book (assigned teacher, the class's teachers, School Manager), finalized or not.
const BOOK_STATUS_TEXT = { OPEN: 'Chưa chốt', LOCKED: 'Đã chốt', UNLOCKED: 'Đã mở khoá' };

function vnNow() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return { text: `${p.hour}:${p.minute} ${p.day}/${p.month}/${p.year}`, stamp: `${p.year}${p.month}${p.day}` };
}

export async function buildExport(params, user) {
  const book = await getBook(params, user);
  if (!book.components.length) throw conflict('MSG_STRUCTURE_EMPTY', 'This subject has no grade structure yet.');
  const columns = scoreColumns(book.components);
  const now = vnNow();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('So diem');
  const lastCol = 3 + columns.length + 2;

  sheet.addRow([`Sổ điểm ${book.subject.subjectName} – Lớp ${book.class.className} – Học kỳ ${book.semester.semesterNo}, năm học ${book.semester.yearName}`]);
  sheet.getRow(1).font = { bold: true, size: 14 };
  sheet.addRow([`Trạng thái: ${BOOK_STATUS_TEXT[book.lock.status] ?? book.lock.status} · Xuất lúc ${now.text}`]);
  sheet.addRow([
    isComment(book)
      ? `Đánh giá bằng nhận xét (Đ = Đạt, CĐ = Chưa đạt): ${book.components.map((c) => `${c.name} (${c.scoreCount} lần)`).join('; ')}`
      : `Cấu trúc: ${book.components.map((c) => `${c.name} hệ số ${c.weight} (${c.scoreCount} lần)`).join('; ')}`,
  ]);
  sheet.getRow(2).font = { color: { argb: 'FF5F5E5A' } };
  sheet.getRow(3).font = { color: { argb: 'FF5F5E5A' } };
  for (const n of [1, 2, 3]) sheet.mergeCells(n, 1, n, lastCol);
  sheet.addRow([]);

  const header = sheet.addRow([
    'STT',
    'Mã học sinh',
    'Họ và tên',
    ...columns.map((c) => c.header),
    isComment(book) ? 'Kết quả học kỳ' : 'ĐTB học kỳ',
    'Ghi chú',
  ]);
  header.font = { bold: true };
  header.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  header.getCell(3).alignment = { vertical: 'middle', horizontal: 'left' };
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F1FA' } };
  });

  book.students.forEach((s, i) => {
    const byKey = new Map(s.scores.map((sc) => [`s_${sc.componentId}_${sc.attemptNo}`, cellValue(sc)]));
    const missingText = isComment(book) ? `Thiếu ${s.missing} lần đánh giá` : `Thiếu ${s.missing} điểm`;
    const note = s.status !== 'STUDYING' ? 'Đã rời lớp' : s.missing ? missingText : '';
    const row = sheet.addRow([
      i + 1,
      s.studentCode,
      s.fullName,
      ...columns.map((c) => byKey.get(c.key) ?? null),
      isComment(book) ? (RESULT_LONG[s.result] ?? null) : (s.average ?? null),
      note,
    ]);
    for (let col = 4; col <= 3 + columns.length + 1; col += 1) row.getCell(col).alignment = { horizontal: 'center' };
    row.getCell(3 + columns.length + 1).font = { bold: true };
    if (s.status !== 'STUDYING') row.font = { color: { argb: 'FF888780' } };
  });

  sheet.columns.forEach((col, idx) => {
    col.width = idx === 0 ? 6 : idx === 1 ? 14 : idx === 2 ? 28 : idx === lastCol - 1 ? 16 : 12;
  });
  sheet.views = [{ state: 'frozen', xSplit: 3, ySplit: 5 }];
  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  const filename = `so-diem-${slug(book.class.className)}-${slug(book.subject.subjectCode)}-hk${book.semester.semesterNo}-${now.stamp}.xlsx`;
  return { workbook, filename };
}

// Reads the uploaded file against the grade book as it is now. Returns one entry per data row.
// COMMENT book: the cells hold Đạt / Chưa đạt, compared with grades.result.
function analyse(rows, { components, enrollments, scores }) {
  const columns = scoreColumns(components);
  const comment = components[0]?.assessmentType === 'COMMENT';
  const studying = new Map(enrollments.filter((e) => e.status === 'STUDYING').map((e) => [e.studentCode.toUpperCase(), e]));
  const current = new Map(
    scores.map((s) => [
      `${s.enrollmentId}:${s.componentId}:${s.attemptNo}`,
      comment ? (s.result ?? null) : s.score === null || s.score === undefined ? null : Number(s.score),
    ]),
  );
  const seen = new Set();
  return rows.map(({ row, values }) => {
    const code = values.code.trim().toUpperCase();
    const enrollment = studying.get(code);
    const errors = [];
    const changes = [];
    if (!code) errors.push({ code: 'CODE_REQUIRED' });
    else if (!enrollment) errors.push({ code: 'CODE_UNKNOWN', value: values.code });
    else if (seen.has(code)) errors.push({ code: 'CODE_DUPLICATE', value: values.code });
    if (code) seen.add(code);
    for (const col of columns) {
      const text = values[col.key];
      const parsed = comment ? parseResult(text) : parseScore(text);
      const oldValue = enrollment ? (current.get(`${enrollment.enrollmentId}:${col.componentId}:${col.attemptNo}`) ?? null) : null;
      if (!parsed.ok) {
        // A score saved before the 1-decimal rule (e.g. 7.25) sent back unchanged is kept, not an error.
        if (!comment && oldValue !== null && Number(String(text).trim().replace(',', '.')) === oldValue) continue;
        errors.push({ code: comment ? 'RESULT_INVALID' : 'SCORE_INVALID', column: col.header, value: text });
        continue;
      }
      if (parsed.value === null || !enrollment) continue; // empty cell = keep
      if (oldValue !== parsed.value) {
        changes.push({
          column: col.header,
          old: oldValue,
          ...(comment ? { result: parsed.value } : { score: parsed.value }),
          enrollmentId: enrollment.enrollmentId,
          componentId: col.componentId,
          attemptNo: col.attemptNo,
        });
      }
    }
    return { row, studentCode: values.code, fullName: enrollment?.fullName ?? null, errors, changes };
  });
}

async function readUpload(file, components) {
  assertXlsx(file);
  const columns = { code: CODE_HEADER };
  for (const c of scoreColumns(components)) columns[c.key] = c.header;
  return readSheet(file.buffer, columns, { maxRows: MAX_ROWS });
}

const summary = (analysed) => ({
  rows: analysed.map(({ row, studentCode, fullName, errors, changes }) => ({
    row,
    studentCode,
    fullName,
    errors,
    // The cell of each change, so the grade entry screen can put the scores into the grid (unsaved) – UC-84.
    // COMMENT book: `result` (PASS / FAIL) instead of `score`; `old` is the old score or result.
    changes: changes.map(({ column, old, score, result, enrollmentId, componentId, attemptNo }) => ({
      column, old, score, result, enrollmentId, componentId, attemptNo,
    })),
  })),
  errorCount: analysed.filter((r) => r.errors.length).length,
  changeCount: analysed.reduce((n, r) => n + r.changes.length, 0),
});

// UC-84 step 2: preview – what would change, and the rows with errors. Nothing is saved.
export async function previewImport(params, file, user) {
  const book = await getBook(params, user);
  assertEditable(book);
  const rows = await readUpload(file, book.components);
  const scores = book.students.flatMap((s) => s.scores.map((sc) => ({ ...sc, enrollmentId: s.enrollmentId })));
  return summary(analyse(rows, { components: book.components, enrollments: book.students, scores }));
}

// UC-84 direct import (API only – the grade entry screen now puts the previewed scores into the grid and saves them
// with "Lưu điểm"). The file is read first (ExcelJS is async), then checked again against the grade book INSIDE the
// transaction (another save may have happened since the preview); any error = nothing is saved.
export async function importGrades(params, file, user) {
  const book = await getBook(params, user);
  assertEditable(book);
  const rows = await readUpload(file, book.components);
  const { changed } = await applyChanges(params, user, (ctx) => {
    const analysed = analyse(rows, ctx);
    const errorCount = analysed.filter((r) => r.errors.length).length;
    if (errorCount) {
      throw badRequest('MSG_IMPORT_HAS_ERRORS', 'Some rows have errors. Fix the file and try again.', { errorCount });
    }
    const changes = analysed.flatMap((r) => r.changes);
    if (!changes.length) throw badRequest('MSG_GRADES_NO_CHANGE', 'The file does not change any score.');
    return changes;
  });
  return { changed, book: await getBook(params, user) };
}
