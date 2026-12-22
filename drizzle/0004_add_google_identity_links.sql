CREATE TABLE IF NOT EXISTS "google_identity_links" (
  "firebase_uid" text PRIMARY KEY,
  "canonical_uid" text NOT NULL,
  "verified_email" text NOT NULL,
  "firebase_project_id" text NOT NULL DEFAULT '',
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
