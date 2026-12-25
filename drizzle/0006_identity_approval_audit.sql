BEGIN;

LOCK TABLE "users", "google_identity_links" IN ACCESS EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS "identity_approval_requests" (
  "id" serial PRIMARY KEY,
  "firebase_project_id" text NOT NULL,
  "firebase_uid" text NOT NULL,
  "canonical_uid" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "requested_by_uid" text NOT NULL,
  "reviewed_by_uid" text,
  "evidence_type" text NOT NULL,
  "evidence_fingerprint" text NOT NULL,
  "rejection_reason" text NOT NULL DEFAULT '',
  "created_at" timestamp DEFAULT now() NOT NULL,
  "reviewed_at" timestamp,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "identity_approval_project_uid_unique" UNIQUE ("firebase_project_id", "firebase_uid"),
  CONSTRAINT "identity_approval_status_check" CHECK ("status" IN ('pending','approved','rejected','revoked')),
  CONSTRAINT "identity_approval_project_not_blank" CHECK (length(trim("firebase_project_id")) > 0),
  CONSTRAINT "identity_approval_uid_not_blank" CHECK (length(trim("firebase_uid")) > 0),
  CONSTRAINT "identity_approval_canonical_uid_users_fk" FOREIGN KEY ("canonical_uid") REFERENCES "users"("uid") ON DELETE RESTRICT,
  CONSTRAINT "identity_approval_requester_users_fk" FOREIGN KEY ("requested_by_uid") REFERENCES "users"("uid") ON DELETE RESTRICT,
  CONSTRAINT "identity_approval_reviewer_users_fk" FOREIGN KEY ("reviewed_by_uid") REFERENCES "users"("uid") ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS "identity_approval_audit" (
  "id" serial PRIMARY KEY,
  "request_id" integer NOT NULL,
  "actor_uid" text NOT NULL,
  "action" text NOT NULL,
  "firebase_project_id" text NOT NULL,
  "firebase_uid_fingerprint" text NOT NULL,
  "canonical_uid" text NOT NULL,
  "details_fingerprint" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "identity_approval_audit_action_check" CHECK ("action" IN ('requested','approved','rejected','revoked')),
  CONSTRAINT "identity_approval_audit_request_fk" FOREIGN KEY ("request_id") REFERENCES "identity_approval_requests"("id") ON DELETE RESTRICT,
  CONSTRAINT "identity_approval_audit_actor_fk" FOREIGN KEY ("actor_uid") REFERENCES "users"("uid") ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS "auth_session_revocations" (
  "session_id" text PRIMARY KEY,
  "canonical_uid" text NOT NULL,
  "revoked_by_uid" text,
  "reason" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "auth_session_revocation_canonical_fk" FOREIGN KEY ("canonical_uid") REFERENCES "users"("uid") ON DELETE RESTRICT,
  CONSTRAINT "auth_session_revocation_revoker_fk" FOREIGN KEY ("revoked_by_uid") REFERENCES "users"("uid") ON DELETE RESTRICT
);

COMMIT;
