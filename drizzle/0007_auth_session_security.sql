BEGIN;

LOCK TABLE "users", "auth_session_revocations" IN ACCESS EXCLUSIVE MODE;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "session_version" integer NOT NULL DEFAULT 1;

COMMIT;
