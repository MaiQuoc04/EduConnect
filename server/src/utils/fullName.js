// Full name of an account (29/11/2026), shared by UC-95 / UC-96 / UC-99 (FE-13), UC-09 (FE-02) and UC-106 (FE-14):
// letters of any language (Vietnamese accents, ethnic names such as "Ksor H'Bơr"), spaces and ' - . with at least
// 2 letters; no digits or other signs. Length (150, users.full_name) is checked by the caller.
const FULL_NAME_RE = /^(?=(?:.*\p{L}){2})[\p{L}\p{M} '’.-]+$/u;

const clean = (value) => String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');

// `current` = the name the account already has: sent back unchanged it is accepted even if it breaks the rule
// (older names with digits stay editable).
export function isValidFullName(name, current) {
  const value = clean(name);
  return FULL_NAME_RE.test(value) || (Boolean(current) && value === clean(current));
}
