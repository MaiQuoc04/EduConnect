import { roundScore } from '../grades/grades.calc.js';
import { allowedNumbers } from './payload.js';
import { SEMESTER_KEYS } from './prompts.js';

// AI-assisted comments – checks on every text the AI writes, before a teacher sees it (plan §3.5). The prompt asks
// for the same things; this is the safety net. Terms are matched as whole words WITH their accents: without accents
// "Ngữ văn" would read "ngu van" and "đột phá" "dot pha", both false alarms.

// Negative labels (request §II.4), comparisons with classmates (Circular 22, Article 4.4) and the internal band codes.
export const BANNED_TERMS = [
  'dốt', 'ngu', 'ngu dốt', 'lười', 'lười biếng', 'kém cỏi', 'học chán', 'yếu kém', 'chậm hiểu', 'cá biệt', 'học yếu',
  'học kém', 'vô dụng', 'bê bết', 'đứng đầu lớp', 'xếp hạng', 'thứ hạng', 'hạng nhất', 'hơn các bạn', 'kém hơn các bạn',
  'thua các bạn', 'excellent', 'very good', 'very_good', 'average', 'weak', 'poor',
];

export const LIMITS = { semesterWords: 130, semesterPart: 400, subjectWords: 70, subjectChars: 500 };

const words = (text) => text.trim().split(/\s+/).filter(Boolean).length;
// " Lười  biếng! " -> " lười biếng " (letters and digits only, single spaces, padded for whole-word search)
const plain = (text) => ` ${String(text).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, ' ').trim()} `;

function commonProblems(text, payload) {
  const problems = [];
  const flat = plain(text);
  for (const term of BANNED_TERMS) if (flat.includes(` ${term} `)) problems.push(`dùng cụm từ không phù hợp "${term}"`);
  if (/[!！]/.test(text)) problems.push('có dấu chấm than');
  if (/\p{Extended_Pictographic}/u.test(text)) problems.push('có emoji');
  // Every decimal / score quoted must be in the data; small whole numbers (counts of subjects, days) are allowed.
  const allowed = allowedNumbers(payload);
  for (const raw of text.match(/\d+(?:[.,]\d+)?/g) ?? []) {
    const n = Number(raw.replace(',', '.'));
    const smallCount = Number.isInteger(n) && !/[.,]/.test(raw) && n <= 12;
    if (!smallCount && !allowed.has(roundScore(n))) problems.push(`số ${raw} không có trong dữ liệu`);
  }
  return problems;
}

/** Problems of a semester comment { strengths, improvements, advice }; [] = fine. */
export function checkSemesterComment(content, payload) {
  if (!content || typeof content !== 'object') return ['không đúng định dạng JSON'];
  const problems = [];
  for (const key of SEMESTER_KEYS) {
    const value = content[key];
    if (typeof value !== 'string' || !value.trim()) problems.push(`thiếu phần "${key}"`);
    else if ([...value].length > LIMITS.semesterPart) problems.push(`phần "${key}" quá dài`);
  }
  if (problems.length) return problems;
  const text = SEMESTER_KEYS.map((k) => content[k]).join(' ');
  if (words(text) > LIMITS.semesterWords) problems.push('quá 120 từ');
  return [...problems, ...commonProblems(text, payload)];
}

/** Problems of a subject comment { comment }; [] = fine. */
export function checkSubjectComment(content, payload) {
  const text = content?.comment;
  if (typeof text !== 'string' || !text.trim()) return ['thiếu nội dung nhận xét'];
  const problems = [];
  if (words(text) > LIMITS.subjectWords || [...text].length > LIMITS.subjectChars) problems.push('quá 60 từ');
  return [...problems, ...commonProblems(text, payload)];
}

// Trimmed copy with only the expected keys (the AI may add others).
export function cleanSemester(content) {
  return Object.fromEntries(SEMESTER_KEYS.map((k) => [k, String(content[k] ?? '').trim()]));
}
