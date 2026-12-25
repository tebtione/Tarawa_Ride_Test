BEGIN;

LOCK TABLE "users", "auth_session_revocations" IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM auth_session_revocations)
    OR EXISTS (SELECT 1 FROM users WHERE session_version IS DISTINCT FROM 1)
  THEN
    RAISE EXCEPTION 'Refusing session security rollback: active revocations or session versions would be discarded';
  END IF;
END $$;

ALTER TABLE "users" DROP COLUMN "session_version";

COMMIT;
