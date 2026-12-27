BEGIN;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "account_status" text NOT NULL DEFAULT 'active';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_account_status_check'
  ) THEN
    ALTER TABLE "users" ADD CONSTRAINT "users_account_status_check"
      CHECK ("account_status" IN ('active', 'deletion_pending', 'deleted'));
  END IF;
END $$;

ALTER TABLE "account_deletion_jobs"
  ADD COLUMN IF NOT EXISTS "request_id" uuid,
  ADD COLUMN IF NOT EXISTS "canonical_uid_fingerprint" text,
  ADD COLUMN IF NOT EXISTS "idempotency_key_hash" text,
  ADD COLUMN IF NOT EXISTS "provider_project_id" text,
  ADD COLUMN IF NOT EXISTS "provider_uid_ciphertext" text,
  ADD COLUMN IF NOT EXISTS "provider_uid_iv" text,
  ADD COLUMN IF NOT EXISTS "provider_uid_tag" text,
  ADD COLUMN IF NOT EXISTS "provider_deleted_at" timestamp,
  ADD COLUMN IF NOT EXISTS "attempt_count" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "next_attempt_at" timestamp NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS "lease_owner" text,
  ADD COLUMN IF NOT EXISTS "lease_expires_at" timestamp,
  ADD COLUMN IF NOT EXISTS "last_error_code" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "anonymized_uid" text;

UPDATE "account_deletion_jobs"
SET "request_id" = gen_random_uuid()
WHERE "request_id" IS NULL;

ALTER TABLE "account_deletion_jobs"
  ALTER COLUMN "request_id" SET DEFAULT gen_random_uuid(),
  ALTER COLUMN "request_id" SET NOT NULL,
  ALTER COLUMN "canonical_uid" DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS "account_deletion_status_check",
  ADD CONSTRAINT "account_deletion_status_check"
    CHECK ("status" IN ('pending', 'processing', 'retry', 'provider_deleted', 'completed', 'failed', 'cancelled'));

CREATE UNIQUE INDEX IF NOT EXISTS "account_deletion_request_id_unique"
  ON "account_deletion_jobs" ("request_id");
CREATE UNIQUE INDEX IF NOT EXISTS "account_deletion_idempotency_unique"
  ON "account_deletion_jobs" ("canonical_uid_fingerprint", "idempotency_key_hash")
  WHERE "canonical_uid_fingerprint" IS NOT NULL AND "idempotency_key_hash" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "account_deletion_active_account_unique"
  ON "account_deletion_jobs" ("canonical_uid_fingerprint")
  WHERE "canonical_uid_fingerprint" IS NOT NULL AND "status" IN ('pending', 'processing', 'retry', 'provider_deleted');
CREATE UNIQUE INDEX IF NOT EXISTS "account_deletion_active_legacy_uid_unique"
  ON "account_deletion_jobs" ("canonical_uid")
  WHERE "canonical_uid" IS NOT NULL AND "status" IN ('pending', 'processing', 'retry', 'provider_deleted');

ALTER TABLE "account_deletion_identity_outbox"
  ADD COLUMN IF NOT EXISTS "next_attempt_at" timestamp NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS "lease_owner" text,
  ADD COLUMN IF NOT EXISTS "lease_expires_at" timestamp,
  ADD COLUMN IF NOT EXISTS "completed_at" timestamp,
  DROP CONSTRAINT IF EXISTS "account_deletion_outbox_status_check",
  ADD CONSTRAINT "account_deletion_outbox_status_check"
    CHECK ("status" IN ('pending', 'processing', 'retry', 'completed', 'failed', 'cancelled'));

CREATE TABLE IF NOT EXISTS "account_deletion_events" (
  "id" serial PRIMARY KEY,
  "job_id" integer NOT NULL REFERENCES "account_deletion_jobs"("id") ON DELETE RESTRICT,
  "event_type" text NOT NULL,
  "error_code" text NOT NULL DEFAULT '',
  "attempt_count" integer NOT NULL DEFAULT 0,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "account_deletion_events_job_created_idx"
  ON "account_deletion_events" ("job_id", "created_at");

COMMIT;