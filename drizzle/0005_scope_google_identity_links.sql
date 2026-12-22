BEGIN;

LOCK TABLE google_identity_links, users IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM google_identity_links WHERE length(trim(firebase_project_id)) = 0 OR length(trim(firebase_uid)) = 0) THEN
    RAISE EXCEPTION 'Identity links contain blank project IDs or Firebase UIDs';
  END IF;
  IF EXISTS (SELECT 1 FROM google_identity_links AS links LEFT JOIN users ON users.uid = links.canonical_uid WHERE users.uid IS NULL) THEN
    RAISE EXCEPTION 'Identity links contain missing canonical users';
  END IF;
  IF EXISTS (SELECT 1 FROM google_identity_links GROUP BY firebase_project_id, canonical_uid HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Multiple identities map to the same canonical user in one project';
  END IF;
END $$;

ALTER TABLE google_identity_links
  DROP CONSTRAINT google_identity_links_pkey,
  ALTER COLUMN firebase_project_id DROP DEFAULT,
  ADD CONSTRAINT google_identity_links_pkey PRIMARY KEY (firebase_project_id, firebase_uid),
  ADD CONSTRAINT google_identity_links_project_canonical_key UNIQUE (firebase_project_id, canonical_uid),
  ADD CONSTRAINT google_identity_links_project_not_blank CHECK (length(trim(firebase_project_id)) > 0),
  ADD CONSTRAINT google_identity_links_uid_not_blank CHECK (length(trim(firebase_uid)) > 0),
  ADD CONSTRAINT google_identity_links_canonical_uid_users_uid_fk FOREIGN KEY (canonical_uid) REFERENCES users(uid) ON DELETE RESTRICT;

COMMIT;