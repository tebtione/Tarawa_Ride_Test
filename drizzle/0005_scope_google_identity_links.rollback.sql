BEGIN;

LOCK TABLE google_identity_links IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM google_identity_links GROUP BY firebase_uid HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Cannot restore UID-only primary key: Firebase UIDs collide across projects';
  END IF;
END $$;

ALTER TABLE google_identity_links
  DROP CONSTRAINT google_identity_links_canonical_uid_users_uid_fk,
  DROP CONSTRAINT google_identity_links_uid_not_blank,
  DROP CONSTRAINT google_identity_links_project_not_blank,
  DROP CONSTRAINT google_identity_links_project_canonical_key,
  DROP CONSTRAINT google_identity_links_pkey,
  ALTER COLUMN firebase_project_id SET DEFAULT '',
  ADD CONSTRAINT google_identity_links_pkey PRIMARY KEY (firebase_uid);

COMMIT;