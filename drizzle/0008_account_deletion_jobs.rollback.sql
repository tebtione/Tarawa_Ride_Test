BEGIN;
LOCK TABLE "account_deletion_identity_outbox", "account_deletion_jobs" IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM account_deletion_identity_outbox WHERE status='pending')
    OR EXISTS (SELECT 1 FROM account_deletion_jobs WHERE status='pending')
  THEN
    RAISE EXCEPTION 'Refusing account deletion rollback: pending deletion work would be discarded';
  END IF;
END $$;
DROP TABLE "account_deletion_identity_outbox";
DROP TABLE "account_deletion_jobs";
COMMIT;
