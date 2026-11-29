// Full name and occupation checks of the profile forms (UC-09 Update Student, UC-106 Update Parent; 29/11/2026,
// business-rules §3). The server decides; these are the same rules so the form says why before saving.
//
// FULL_NAME_RE is character for character the one of server/src/utils/fullName.js, OCCUPATION_RE the one of
// server/src/utils/occupation.js: change them together.
const FULL_NAME_RE = /^(?=(?:.*\p{L}){2})[\p{L}\p{M} '’.-]+$/u;
const OCCUPATION_RE = /^(?=(?:.*\p{L}){2})[\p{L}\p{M} ,.-]+$/u;
const FULL_NAME_CHARS = /^[\p{L}\p{M}\p{N} '’.-]*$/u; // allowed signs + digits: what is left over is a wrong sign
const OCCUPATION_CHARS = /^[\p{L}\p{M}\p{N} ,.-]*$/u;

export const MAX_FULL_NAME_LENGTH = 150; // users.full_name VARCHAR(150)
export const MAX_OCCUPATION_LENGTH = 100; // parents.occupation VARCHAR(100)

// Same normalisation as the server: NFC, trimmed, runs of spaces collapsed.
export const cleanText = (value) => String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
const length = (value) => [...value].length; // characters as PostgreSQL counts them (code points)

// Why a non-empty value breaks a rule: DIGIT, CHARS (another sign) or LETTERS (fewer than 2 letters).
function ruleReason(value, rule, chars) {
  if (rule.test(value)) return null;
  if (/\p{N}/u.test(value)) return 'DIGIT';
  if (!chars.test(value)) return 'CHARS';
  return 'LETTERS';
}

// -> { value, reason }: value = the cleaned name; reason = null (valid), REQUIRED, TOO_LONG, DIGIT, CHARS, LETTERS,
// or LEGACY = the account's current name, unchanged, that breaks the rule (accepted by the server, only a warning).
export function checkFullName(input, current) {
  const value = cleanText(input);
  if (!value) return { value, reason: 'REQUIRED' };
  if (length(value) > MAX_FULL_NAME_LENGTH) return { value, reason: 'TOO_LONG' };
  const reason = ruleReason(value, FULL_NAME_RE, FULL_NAME_CHARS);
  if (reason && current && value === cleanText(current)) return { value, reason: 'LEGACY' };
  return { value, reason };
}

// -> { value, reason }: value = the cleaned occupation or null (empty = cleared, always valid); reason as above
// without REQUIRED.
export function checkOccupation(input, current) {
  const value = cleanText(input);
  if (!value) return { value: null, reason: null };
  if (length(value) > MAX_OCCUPATION_LENGTH) return { value, reason: 'TOO_LONG' };
  const reason = ruleReason(value, OCCUPATION_RE, OCCUPATION_CHARS);
  if (reason && current && value === cleanText(current)) return { value, reason: 'LEGACY' };
  return { value, reason };
}

const REQUIRED = 'Trường này là bắt buộc.'; // MSG02

const FULL_NAME_TEXTS = {
  REQUIRED,
  TOO_LONG: `Họ và tên tối đa ${MAX_FULL_NAME_LENGTH} ký tự.`,
  DIGIT: 'Họ và tên không được chứa chữ số.',
  CHARS: "Họ và tên chỉ gồm chữ cái, dấu cách và các dấu ' . -",
  LETTERS: 'Họ và tên cần ít nhất 2 chữ cái.',
};
const OCCUPATION_TEXTS = {
  TOO_LONG: `Nghề nghiệp không được vượt quá ${MAX_OCCUPATION_LENGTH} ký tự.`,
  DIGIT: 'Nghề nghiệp không được chứa chữ số.',
  CHARS: 'Nghề nghiệp chỉ gồm chữ cái, dấu cách và các dấu , . -',
  LETTERS: 'Nghề nghiệp cần ít nhất 2 chữ cái.',
};
const LEGACY_TEXTS = {
  fullName: 'Họ và tên hiện tại có ký tự không hợp lệ. Nên sửa lại cho đúng.',
  occupation: 'Nghề nghiệp hiện tại có ký tự không hợp lệ. Nên sửa lại cho đúng.',
};

// The error under the field (null when valid or LEGACY) and the warning (LEGACY only).
export const fullNameError = (reason) => (reason && reason !== 'LEGACY' ? FULL_NAME_TEXTS[reason] : null);
export const occupationError = (reason) => (reason && reason !== 'LEGACY' ? OCCUPATION_TEXTS[reason] : null);
export const legacyWarning = (field, reason) => (reason === 'LEGACY' ? LEGACY_TEXTS[field] : null);
