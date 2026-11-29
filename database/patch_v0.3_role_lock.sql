-- FE-13 (Linh, 29/11/2026): lock one role of an account that is both Teacher and Parent.
-- Both columns are nullable: existing rows and code that does not know them are not affected.
-- Run once on a database created from the schema file before 29/11/2026 (a new database already has the columns).
-- NOT YET RUN on the shared database: needs the team lead's approval.

BEGIN;

ALTER TABLE user_roles
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ NULL,   -- NULL = the role can be used
  ADD COLUMN IF NOT EXISTS locked_by BIGINT NULL REFERENCES users(user_id);

COMMIT;
