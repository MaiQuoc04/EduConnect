// Occupation of a parent (29/11/2026, business-rules §3), UC-106 (FE-14). Optional: empty / null clears it (checked by
// the caller, as the length: 100, parents.occupation). When given: letters of any language (Vietnamese accents), spaces
// and , . - with at least 2 letters; no digits or other signs ("Giáo viên, kế toán", "Kỹ sư cơ-điện").
// Same shape as utils/fullName.js. Also meant for UC-108 (FE-01) and the account import / UC-99 (FE-13), which do not
// use it yet.
import { badRequest } from './AppError.js';

const OCCUPATION_RE = /^(?=(?:.*\p{L}){2})[\p{L}\p{M} ,.-]+$/u;

const clean = (value) => String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');

// `current` = the occupation the parent already has: sent back unchanged it is accepted even if it breaks the rule
// (older values with digits stay editable).
export function isValidOccupation(occupation, current) {
  const value = clean(occupation);
  return OCCUPATION_RE.test(value) || (Boolean(current) && value === clean(current));
}

// For UC-106: refuses a changed occupation that breaks the rule. `client` is the transaction of the update;
// `occupation` undefined = not being changed, null = cleared (always allowed).
export async function assertOccupation(client, parentId, occupation) {
  if (occupation === undefined || occupation === null || isValidOccupation(occupation)) return;
  const { rows } = await client.query('SELECT occupation FROM parents WHERE parent_id = $1', [parentId]);
  if (isValidOccupation(occupation, rows[0]?.occupation)) return;
  throw badRequest('MSG_INVALID_PARAM', 'Invalid value for "occupation".', { field: 'occupation' });
}
