// Locking ONE role of an account that is both Teacher and Parent (FE-13 owner, 29/11/2026): e.g. a teacher stops
// teaching but stays a parent of the school. A locked role cannot be signed into, switched to or used; the other role
// works as before; nothing is deleted. user_roles.locked_at / locked_by: database/patch_v0.3_role_lock.sql.
import { pool } from '../config/db.js';

export const LOCKABLE_ROLES = ['TEACHER', 'PARENT'];

// SQL conditions on a user_roles row. Read through to_jsonb so that every query still runs on a database where the
// patch has not been run yet (no such column = nothing is locked); only locking itself needs the columns.
export const roleIsOpen = (alias) => `(to_jsonb(${alias}) ->> 'locked_at') IS NULL`;
export const roleIsLocked = (alias) => `(to_jsonb(${alias}) ->> 'locked_at') IS NOT NULL`;

// A token stays valid for hours, so requests acting as Teacher / Parent look the lock up again. The answer is kept for
// a few seconds to spare the small shared connection pool; locking and unlocking clear it.
const CACHE_MS = 10_000;
const cache = new Map(); // userId -> { at, roles }

export const forgetRoleLocks = (userId) => cache.delete(Number(userId));

async function lockedRolesOf(userId) {
  const hit = cache.get(Number(userId));
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.roles;
  const { rows } = await pool.query(
    `SELECT r.role_code FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
     WHERE ur.user_id = $1 AND ${roleIsLocked('ur')}`,
    [userId],
  );
  const roles = rows.map((r) => r.role_code);
  cache.set(Number(userId), { at: Date.now(), roles });
  return roles;
}

// Is the role the session is acting as locked now?
export async function isActiveRoleLocked({ userId, activeRole }) {
  if (!LOCKABLE_ROLES.includes(activeRole)) return false;
  return (await lockedRolesOf(userId)).includes(activeRole);
}
