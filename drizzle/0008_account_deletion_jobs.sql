CREATE TABLE IF NOT EXISTS "account_deletion_jobs" (
  "id" serial PRIMARY KEY,
  "canonical_uid" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "retention_reason" text NOT NULL DEFAULT 'ride_financial_safety_and_audit_retention',
  "requested_by_uid" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  "completed_at" timestamp,
  CONSTRAINT "account_deletion_status_check" CHECK ("status" IN ('pending','completed','failed','cancelled'))
);

CREATE TABLE IF NOT EXISTS "account_deletion_identity_outbox" (
  "id" serial PRIMARY KEY,
  "job_id" integer NOT NULL,
  "firebase_project_id" text NOT NULL,
  "firebase_uid_fingerprint" text NOT NULL,
  "action" text NOT NULL DEFAULT 'revoke',
  "status" text NOT NULL DEFAULT 'pending',
  "attempt_count" integer NOT NULL DEFAULT 0,
  "last_error" text NOT NULL DEFAULT '',
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "account_deletion_outbox_job_fk" FOREIGN KEY ("job_id") REFERENCES "account_deletion_jobs"("id") ON DELETE RESTRICT,
  CONSTRAINT "account_deletion_outbox_action_check" CHECK ("action" IN ('revoke','delete')),
  CONSTRAINT "account_deletion_outbox_status_check" CHECK ("status" IN ('pending','completed','failed','cancelled'))
);
