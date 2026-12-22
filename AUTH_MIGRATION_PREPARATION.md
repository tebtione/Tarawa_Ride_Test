# Firebase Authentication Migration Preparation

Status: not approved for deployment, database migration, or Firebase cutover.

## Current safeguards and limitations

- The active Firebase configuration remains on `phat-gamma-bg33w`. The new project is `tarawa-ride-web-test`.
- Google sign-in requires a verified Google token from the configured project and an explicitly approved `(firebase_project_id, firebase_uid)` mapping. Email is not proof of account ownership. The emulator is rejected.
- Firebase token verification does not currently request revocation or disabled-account checks. The old-project rejection test uses a synthetic token, not a genuine signed old-project token; verify that scenario with authorized test identities before cutover.
- Both existing databases had zero mappings when inspected. Deploying this code now would therefore block all Google sign-ins. Google account creation and a secure mapping approval workflow are not implemented.
- Email and phone registration use transaction-scoped advisory locks and atomic user/credential inserts. Profile phone updates use the same phone lock. Other paths that write email or phone identifiers must also be assessed before claiming database-wide uniqueness.
- Administrator access and privileged role changes use the canonical database role, not the token email.
- Account deletion is not ready for linked accounts. The restrictive foreign key prevents deletion of a linked canonical user; the current Firebase deletion logic uses the canonical UID in the active project and cannot handle multiple project identities. A coordinated, auditable multi-project deletion and retry process is required before cutover.
- Existing server-signed sessions are independent of Firebase project selection and can remain valid until expiry. Do not change the session secret as part of this preparation.

## Proposed migration

`drizzle/0005_scope_google_identity_links.sql` checks for blank identifiers, orphan links, and more than one identity per canonical user in a project. It replaces the UID-only primary key with `(firebase_project_id, firebase_uid)`, enforces one link per canonical user per project, adds nonblank checks and a restrictive foreign key, and removes the blank project default. It takes exclusive locks on the link and user tables. It does not update or delete any user or link rows.

The one-identity-per-canonical-user-per-project policy must be approved before migration. It allows a canonical user to have identities in different projects. Any conflicting existing data must be investigated and resolved through an explicitly approved process, never by guessing from email.

`drizzle/0005_scope_google_identity_links.rollback.sql` preserves rows and restores the original key and default only if no Firebase UID occurs in multiple projects. It deliberately fails if rollback would lose the ability to represent a collision. Restore compatible application code and project configuration as part of a separately approved rollback; do not silently delete mappings. The older `0004_add_google_identity_links.rollback.sql` drops the table and must not be used to roll back 0005.

## Backup-restored rehearsal plan

1. Obtain explicit authorization for the rehearsal, backups, isolated environment, and handling of any personal data. Verify backup integrity and record recovery points independently for each database.
2. Provision separate PostgreSQL instances or databases with uniquely named test targets and separate credentials. Deny network and credential access to the existing databases from the rehearsal application. Never reuse live connection settings or enable real payments.
3. Restore each backup into its own isolated target. Verify target identity and read-only baseline counts, canonical UID sets, roles, profile and financial record counts, existing identity constraints, and link counts. Record only aggregate or protected audit output.
4. On each restored target, run the 0005 forward migration only after checking its preconditions. Confirm canonical UID sets and all unrelated records remain unchanged, and test both same-UID/different-project identities and approved cross-project mappings.
5. Test authorized and unauthorized linking, ambiguous email, owner/admin/driver access, concurrent registrations and approvals, Utah permissions by canonical UID, account deletion, and failure recovery. Use test Firebase identities and isolated payment settings.
6. Rehearse 0005 rollback first with colliding project UIDs, where it must refuse, then with a collision-free fixture, where it must preserve all remaining links and user data. Compare the restored schema and protected baselines. Do not remove real mappings merely to force rollback.
7. Document results, lock duration, provisioning and deletion procedures, monitoring, recovery steps, and any unresolved issues. Obtain separate approval before touching either existing database or switching Firebase configuration.

The current automated tests use a newly created and removed synthetic database, not restored backups. They require a PostgreSQL role permitted to create databases. To opt in in PowerShell, set `RUN_ISOLATED_AUTH_TESTS` to `1` for the test process and run `npm test`; otherwise the database-backed suite is skipped. The test refuses to create its temporary database unless its configured primary connection identifies `tarawa_ride_test`.