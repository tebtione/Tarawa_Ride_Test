BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "account_deletion_jobs") THEN
    RAISE EXCEPTION 'Refusing rollback while deletion request/audit records exist';
  END IF;
END $$;

DROP TABLE IF EXISTS "account_deletion_events";
DROP INDEX IF EXISTS "account_deletion_events_job_created_idx";
DROP INDEX IF EXISTS "account_deletion_request_id_unique";
DROP INDEX IF EXISTS "account_deletion_idempotency_unique";
DROP INDEX IF EXISTS "account_deletion_active_account_unique";
DROP INDEX IF EXISTS "account_deletion_active_legacy_uid_unique";

ALTER TABLE "account_deletion_identity_outbox"
  DROP CONSTRAINT IF EXISTS "account_deletion_outbox_status_check",
  ADD CONSTRAINT "account_deletion_outbox_status_check"
    CHECK ("status" IN ('pending', 'completed', 'failed', 'cancelled')),
  DROP COLUMN IF EXISTS "next_attempt_at",
  DROP COLUMN IF EXISTS "lease_owner",
  DROP COLUMN IF EXISTS "lease_expires_at",
  DROP COLUMN IF EXISTS "completed_at";

ALTER TABLE "account_deletion_jobs"
  DROP CONSTRAINT IF EXISTS "account_deletion_status_check",
  ADD CONSTRAINT "account_deletion_status_check"
    CHECK ("status" IN ('pending', 'completed', 'failed', 'cancelled')),
  ALTER COLUMN "canonical_uid" SET NOT NULL,
  DROP COLUMN IF EXISTS "request_id",
  DROP COLUMN IF EXISTS "canonical_uid_fingerprint",
  DROP COLUMN IF EXISTS "idempotency_key_hash",
  DROP COLUMN IF EXISTS "provider_project_id",
  DROP COLUMN IF EXISTS "provider_uid_ciphertext",
  DROP COLUMN IF EXISTS "provider_uid_iv",
  DROP COLUMN IF EXISTS "provider_uid_tag",
  DROP COLUMN IF EXISTS "provider_deleted_at",
  DROP COLUMN IF EXISTS "attempt_count",
  DROP COLUMN IF EXISTS "next_attempt_at",
  DROP COLUMN IF EXISTS "lease_owner",
  DROP COLUMN IF EXISTS "lease_expires_at",
  DROP COLUMN IF EXISTS "last_error_code",
  DROP COLUMN IF EXISTS "anonymized_uid";

ALTER TABLE "users"
  DROP CONSTRAINT IF EXISTS "users_account_status_check",
  DROP COLUMN IF EXISTS "account_status";

COMMIT;