BEGIN;

LOCK TABLE "identity_approval_requests", "identity_approval_audit", "auth_session_revocations" IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM identity_approval_requests)
    OR EXISTS (SELECT 1 FROM identity_approval_audit)
    OR EXISTS (SELECT 1 FROM auth_session_revocations)
  THEN
    RAISE EXCEPTION 'Refusing identity approval rollback: audit or revocation records would be discarded';
  END IF;
END $$;

DROP TABLE "auth_session_revocations";
DROP TABLE "identity_approval_audit";
DROP TABLE "identity_approval_requests";

COMMIT;
