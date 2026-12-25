# Firebase Authentication Migration Preparation

Status: not approved for deployment, database migration, or Firebase cutover.

## Current safeguards and limitations

- The active Firebase configuration remains on `phat-gamma-bg33w`. The new project is `tarawa-ride-web-test`.
- Google sign-in requires a verified Google token from the configured project and an explicitly approved `(firebase_project_id, firebase_uid)` mapping. Email is not proof of account ownership. The emulator is rejected.
- Firebase token verification now requests revocation and disabled-account checks and fails closed on verification errors. This requires Firebase user-lookup permission and network availability, which have not been verified for the active deployment. The old-project rejection test uses a synthetic token, not a genuine signed old-project token.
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

The existing opt-in database-backed tests create a synthetic database on the original PostgreSQL server using the configured primary credential. They do not meet the stronger rehearsal isolation requirement and must not be run until redesigned for a verified isolated target. The tests do not use restored backups.

## Native Windows investigation

- Windows 11 Home build 26100 runs PostgreSQL 19.0 from `C:\Program Files\PostgreSQL\19`; service `postgresql-x64-19` uses its `data` directory and listens on port 5432. Exclusive loopback binds on port 5433 succeeded for IPv4 and IPv6 during inspection; availability must be checked again immediately before setup.
- The installed binaries include `initdb`, `pg_ctl`, `pg_restore`, and `psql`. Approximately 210 GiB was free during inspection. A second instance can use the installed binaries, but has not been created or tested.
- Both archives in backup set `2026-12-22T08-01-16-680Z` matched their SHA-256 values, `pg_restore --list` succeeded, and a full decode to the null device succeeded without executing SQL. The manifests contain literal `\r\n` characters after their relative filenames; after removing those four characters for verification, each resolves to the intended archive. The manifests were not changed. The earlier backup set contains an empty archive and must not be used.
- The original server's readable host-authentication rules contained four SCRAM rules and no trust rule. This is not a complete authentication or effective-access audit. The active configuration, ADC file and original PostgreSQL data ACLs had no observed read-allow entry for the broad Everyone, Authenticated Users or Users groups; nested groups, inherited permissions, alternate credentials and effective access remain unverified.
- A separate port and database name are insufficient isolation. Use distinct non-administrator Windows accounts for the PostgreSQL service and rehearsal process, separate credentials and ACL-protected directories. The runner must be unable to read the application profile, `.env`, ADC, original database data or credential stores. Neither the runner nor service may inherit application or cloud credentials. Its code and environment must be separately staged and checked for external payment and network access.
- Windows Firewall rules based only on the shared `postgres.exe` executable could affect the original service and are not proof that localhost access is denied. Account-specific network enforcement and original-server authentication denial require independent verification. If those controls cannot be proven, use a free isolated VM with no host shares, no application credentials, and no network path to the host databases or external payment services.

## Proposed Windows setup commands

These commands are a proposal only. They require a separate approval, an elevated administrator, reviewed ACLs and local security policy, and a fresh port check. They create accounts and a service and must not be run until approved. Passwords are entered interactively and must not be supplied in command arguments. This sequence alone does not establish isolation or authorize a restore.

```powershell
$servicePassword = Read-Host 'New PostgreSQL service account password' -AsSecureString
New-LocalUser -Name 'TRPgSvc' -Password $servicePassword
$runnerPassword = Read-Host 'New rehearsal runner account password' -AsSecureString
New-LocalUser -Name 'TRRehearsal' -Password $runnerPassword

New-Item -ItemType Directory -Path 'C:\TarawaRehearsal', 'C:\TarawaRehearsal\pgdata', 'C:\TarawaRehearsal\work'
$serviceSid = (Get-LocalUser -Name 'TRPgSvc').SID.Value
$runnerSid = (Get-LocalUser -Name 'TRRehearsal').SID.Value
icacls 'C:\TarawaRehearsal' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)(F)' '*S-1-5-32-544:(OI)(CI)(F)' "*${serviceSid}:(RX)" "*${runnerSid}:(RX)"
icacls 'C:\TarawaRehearsal\pgdata' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)(F)' '*S-1-5-32-544:(OI)(CI)(F)' "*${serviceSid}:(OI)(CI)(F)"
icacls 'C:\TarawaRehearsal\work' /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)(F)' '*S-1-5-32-544:(OI)(CI)(F)' "*${runnerSid}:(OI)(CI)(M)"

runas.exe /profile /user:.\TRPgSvc '"C:\Program Files\PostgreSQL\19\bin\initdb.exe" -D "C:\TarawaRehearsal\pgdata" -U rehearsal_admin --auth-host=scram-sha-256 --auth-local=scram-sha-256 --pwprompt'
Add-Content -LiteralPath 'C:\TarawaRehearsal\pgdata\postgresql.conf' -Value "`nlisten_addresses = '127.0.0.1'`nport = 5433"
$serviceCredential = Get-Credential -UserName '.\TRPgSvc' -Message 'PostgreSQL service account'
$serviceCommand = '"C:\Program Files\PostgreSQL\19\bin\pg_ctl.exe" runservice -N "TarawaPgRehearsal" -D "C:\TarawaRehearsal\pgdata" -w'
New-Service -Name 'TarawaPgRehearsal' -BinaryPathName $serviceCommand -Credential $serviceCredential -StartupType Manual
```

Before starting the service, separately grant the service account only the required log-on-as-a-service right and verify effective ACLs, initialization success, authentication configuration, and port binding. After approval, start the new service with `Start-Service TarawaPgRehearsal`, connect interactively with `psql -X -W -h 127.0.0.1 -p 5433 -U rehearsal_admin -d postgres`, and execute the following only after verifying the server instance and port:

```sql
CREATE ROLE rehearsal_operator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
\password rehearsal_operator
CREATE DATABASE tarawa_rehearsal_primary OWNER rehearsal_operator;
CREATE DATABASE tarawa_rehearsal_development OWNER rehearsal_operator;
REVOKE ALL ON DATABASE postgres FROM PUBLIC;
REVOKE ALL ON DATABASE template1 FROM PUBLIC;
```

The operator must inspect all inherited role and database privileges. This sequence has not been rehearsed and must not be interpreted as a verified installation procedure.

### Required negative-access checks

Run checks as `TRRehearsal`, not as the administrator: attempt to open, but do not read or print, the active `.env`, ADC, credential stores and original data files; each must produce access denied. Verify that staged code has no access to the active profile and that its environment contains no live database, Firebase or payment credentials. Confirm the original server is reachable for the test, then attempt read-only `SELECT 1` connections to both existing databases using the original configured role and any applicable default or integrated-authentication role, with password prompts disabled; each must fail for authentication or authorization, not merely because the server is down. Do not display credentials or query results. Check that the runner cannot impersonate the original Windows account or obtain its credentials. Repeat after any permission or configuration change. Also verify that neither the runner nor database service can initiate payment or other external network traffic. Do not restore or migrate if any check is inconclusive.

## Identity and deletion design blockers

- Identity approval needs verified fresh Firebase proof for the proposed project/UID and either recent existing-account proof or a separately authenticated administrator's documented independent review. Privileged users must never approve their own mapping. Preserve canonical UIDs; serialize approvals and registration by identity and normalized email; write approval, rejection and revocation audit events in the same transaction. No proof should be accepted from email alone. The approval service, persistent audit schema, operator review process and transactional tests are not implemented.
- Owner bootstrap must be an offline, separately approved, dual-control procedure with independently verified owner identity, fresh Firebase proof and a durable audit record. It must not be a public endpoint or grant roles from email. The exact operators and evidence requirements remain to be approved.
- New Google registration must atomically recheck identity and normalized-email conflicts, create only a passenger with a new canonical UID, insert the link and audit event, and return a recovery/approval response for any existing account. All competing identifier writers must participate in the same locking and uniqueness strategy. This is not implemented.
- Deletion needs a durable canonical-account tombstone, server-side custom-session invalidation, immediate cross-instance WebSocket disconnection or reauthorization, and an outbox with per-project Firebase revocation/deletion status and retries. Access must stop before external cleanup; lack of old-project access leaves a visible pending task, not a false success. Retain or anonymize rides, financial, safety and audit records under an approved retention policy. The existing deletion endpoint does not satisfy this design and is not ready for linked accounts.
- REST verifies Firebase tokens per request; WebSocket identities and roles are currently cached after identification. Custom signed sessions last up to seven days and have no per-user revocation version. The Firebase revocation change does not fix those separate lifecycle limitations.

## Native rehearsal restoration result

- The `postgresql-x64-19` service remained running on 5432. A separate process at 127.0.0.1:5433 used `C:\TarawaRehearsal\pgdata`. The original PostgreSQL data directory and service configuration were not modified.
- The restricted `TRRehearsal` account could not read `.env`, ADC, the original data directory or either existing database credential; negative-access checks passed for the original primary database and development database. Both rehearsal databases were accessible only by the separate rehearsal operator on port 5433.
- `tarawa_ride_rehearsal_test` and `tarawa_ride_utah_rehearsal_test` were created only on the rehearsal instance and restored with `pg_restore --exit-on-error --no-owner`. Both restoration exit codes were 0 and both restore stderr logs were empty.
- Source and copied custom-format archive SHA-256 values matched their latest manifests. Full archive decode was previously completed; source checksums were confirmed again.
- Restored primary record counts: users 5, drivers 4, driver documents 21, rides 0, passenger documents 0, reward transactions 4, promo campaigns 2, vehicle categories 4, cities 3, countries 1, and credential rows 0. Restored Utah record counts: users 6, drivers 4, driver documents 21, rides 1, passenger documents 0, reward transactions 5, promo campaigns 2, vehicle categories 4, cities 7, countries 2, safety incidents 1, and credential rows 0.
- Aggregate canonical UID fingerprints were generated with no personal fields: primary users SHA 3e76b9e805a942bcd7a9ffa145affbbd, primary/Utah drivers SHA ad8b116efd9c6d383011fe856329ec73, primary/Utah driver documents SHA c30847a62c645a08846134fe8d70b101, primary reward SHA f1ff3c88b12adf7338b530eb9f4ece07, Utah users SHA 13bb9121f40125cd126c1e90737137cb, and Utah reward SHA 268d5e21b18c106bf7f9dcf56dde3421.
- Utah ride relationship SHA bbc4353f165e6e5721910f2a8051f2c1 was recorded for the restored Utah database. Empty passenger-document and ride relationship groups produced the standard empty SHA d41d8cd98f00b204e9800998ecf8427e where applicable.
- Both restored backups do not contain `google_identity_links`; identity-link migration cannot be tested against them until an approved pre-migration or migration fixture is determined. No forward migration or rollback migration was executed.
- No active database records, canonical UIDs, `.env`, Firebase configuration, payment settings, AUTH_SESSION_SECRET, Firebase users or original PostgreSQL configuration were changed.
- Remaining blockers are the missing restored `google_identity_links` fixture, genuine old-project signed token verification, account-approval persistence, owner bootstrap implementation, coordinated account deletion, and separately approved forward/rollback migration rehearsal.

## Isolated 0004/0005 migration verification result

- The restored-schema discrepancy was not assumed to imply migration history. Both restored archives lacked `google_identity_links`, while the active databases had previously been reported to contain the table. The restored backups were therefore handled as a pre-0004 state and migration 0004 was applied to both rehearsal databases.
- Pre-migration recovery dumps were created as custom-format files in `C:\TarawaRehearsal\recovery` for both rehearsal databases. Target identity was verified as port 5433 and the exact database name before every migration command.
- Migration 0004 created `google_identity_links` with the legacy UID primary key in both databases. Migration 0005 then replaced it with composite primary key `(firebase_project_id, firebase_uid)`, added one-canonical-user-per-project uniqueness, nonblank checks and a restrictive canonical-user foreign key. The resulting schema has 11 constraints in each database.
- Baseline and post-migration fingerprints for users, drivers, driver documents, rides and reward transactions were identical. The primary and Utah canonical UID fingerprints remained unchanged. Both databases remained on port 5433.
- Synthetic cross-project identity mappings using the same Firebase UID in two projects succeeded, proving the composite key prevents cross-project UID collisions. Invalid canonical UID mappings were rejected by the foreign key. Duplicate canonical mappings in one project were rejected. Unsafe 0005 rollback with a cross-project UID collision exited 3 and emitted the expected refusal in both databases. Cleanup, valid 0005 rollback and 0005 reapply all exited 0.
- Disposable copies `tarawa_ride_rehearsal_0004_copy` and `tarawa_ride_utah_rehearsal_0004_copy` were restored from pre-migration dumps, received migration 0004, had `google_identity_links`, accepted 0004 rollback, returned to `ABSENT`, and were dropped. No disposable copy remained.
- Final rehearsal state is 0005-applied in both databases: `google_identity_links` exists with composite project/UID primary key and zero synthetic mappings. No 0005 rollback is left pending; no 0004 rollback remains applied to the final databases.
- TypeScript passed. The database-free regression suite passed 40 tests with 1 database-backed suite skipped. The earlier database-backed suite was not run against the original server. Four mock-only Firebase verification tests remain available and passed in the earlier run.
- Utah testing authorization was not changed and remains canonical UID-based. No explicit database allowlist environment value was modified in rehearsal.
- No forward or rollback migration touched port 5432 or either active database. No active `.env`, Firebase configuration, canonical UID, payment setting, AUTH_SESSION_SECRET or Firebase user was changed.

## Authentication workflow implementation result

- A project-scoped, audited identity approval workflow was implemented as source code and rehearsal schema. It requires verified Google proof, project/issuer/audience/provider validation, verified email presence, canonical UID existence and owner/admin authorization. It does not infer ownership from email matching or display name.
- The 0006 migration added `identity_approval_requests`, `identity_approval_audit`, and `auth_session_revocations` to both rehearsal databases. The 0007 migration added `users.session_version`. Pre-migration recovery dumps were created for both rehearsal databases.
- Privileged approval policy prevents self-approval and rejects passenger-role approval for identity mappings. Owner bootstrap remains an offline/independently reviewed procedure and is not a public endpoint. Verified email alone does not promote owner or administrator roles.
- New Google passenger provisioning is transactional and creates passenger-role canonical users only. It rejects existing normalized-email matches and existing project/UID mappings. It creates the project-scoped identity link and audit request together. Synthetic rehearsal tests passed.
- Custom sessions now carry a session ID and canonical security version and reject missing versions, mismatched versions and revocation-table entries. Firebase verification requests revoked/disabled checks and fails closed on verification errors. REST and WebSocket verification call the same token verification path; WebSocket identities are revalidated when identify is invoked.
- Coordinated deletion planning identifies accessible and inaccessible Firebase projects. Account deletion fails closed when approval/audit history exists, rather than deleting a canonical account or audit trail while leaving linked identities uncertain. Actual cross-project Firebase deletion and a retention-safe administrator deletion job remain unimplemented because old-project access and live Firebase credentials are unavailable.
- API routes were added for guarded Google passenger provisioning, identity-mapping requests and owner/admin identity-mapping approval. These routes are source implementation only and are not active application changes.
- Rehearsal database tests pass 4/4: port/database lock, synthetic passenger provisioning, existing-email recovery response and transactional approval policy. All synthetic link, request, audit and generated Google-canonical user rows were cleaned. Final primary rehearsal state: 5 users, UID fingerprint `3e76b9e805a942bcd7a9ffa145affbbd`, zero synthetic links, zero synthetic requests and zero synthetic audit rows.
- Full suite result: 49 passed, 1 skipped, 0 failed. The skipped suite is the original database-backed migration suite that was not intentionally rerouted to the rehearsal instance. TypeScript passed and the Vite build passed. The build emitted only a bundle-size warning.
- Genuine signed old-project token verification remains unverified. Live Firebase revoked/disabled account behavior, old-project deletion access, live migration to 5432, and active cutover remain blockers requiring separate approval and authorized live/test identities.
- No active database or Firebase configuration was modified. No live Firebase user was created or deleted, no active payment setting changed, and no application server was started.

## Final Firebase pre-cutover verification

- The Firebase client and Admin code resolve to `FIREBASE_PROJECT_ID` when set and otherwise to `firebase-applet-config.json`. The public config and active environment remain on `phat-gamma-bg33w`; the new project was not switched.
- Read-only Firebase Admin `listUsers(1)` passed for `tarawa-ride-web-test` and `phat-gamma-bg33w`. This proves credential compatibility and read access, not live revoked-token, deleted-user or old-project deletion behavior.
- Firebase token verification checks configured project, audience, issuer, Google provider, verified email and UID, and requests revocation/disabled-user checks. Locally RSA-signed wrong-project, expired and wrong-issuer fixtures fail closed. A genuine signed old-project token was not obtained or tested.
- Commit c75de62 did not contain `.env`; `firebase-applet-config.json` was present and is public Firebase configuration. No private-key or service-account-key pattern was found. The repository secret scan identified placeholder database credentials and mock Stripe test strings only. Live deployment status cannot be inferred locally.
- No `.github` deployment configuration was found. Origin `https://github.com/tebtione/Tarawa_Ride_Test.git` remote main matches c75de62. Actual hosted deployment status remains unverified.
- Migration 0006/0007/0008 was forward-tested in rehearsal. 0006 and 0007 unsafe rollbacks refused synthetic revocation/revocation-history data and valid rollbacks/reapplication passed on an administrator-owned disposable port 5433 copy. 0008 unsafe rollback refused a pending deletion job and valid rollback/reapplication passed.
- The previously skipped original database-backed migration suite created synthetic databases on the original server and is unsafe to rerun. It was replaced by port-locked rehearsal tests, migration 0004/0005/0006/0007/0008 isolation tests and mock-only security tests.
- Account deletion now blocks approval-history accounts and cross-project identities, bumps canonical session versions, removes only the verified current Firebase UID after revoke/delete, deletes canonical identity mappings transactionally and writes a completed deletion job/outbox. Old-project deletion remains a pending external operation and must not be reported as completed.
- REST and WebSocket verification reject expired, wrong-project, wrong-issuer, unverified-email and emulator tokens; custom sessions require session ID and matching canonical security version and consult the revocation table. WebSocket identify re-verifies on every identify event but does not continuously revalidate a previously authenticated socket on every message.
- The final primary rehearsal state is 5 users, UID SHA 3e76b9e805a942bcd7a9ffa145affbbd, zero synthetic identity links, approval requests, audit records, deletion jobs or synthetic users. Final listener separation remains port 5432 original and port 5433 rehearsal.
- Final tests: TypeScript passed; Vite build passed; 50 tests passed, 1 original-server database-backed migration suite skipped, 0 failed. The build had only a bundle-size warning.

## Exact proposed cutover procedure

1. Approve a maintenance window and a separate owner/bootstrap operator. Preserve the owner’s existing canonical UID and existing role; do not derive promotion from email.
2. Take fresh backup dumps and SHA-256 manifests of `tarawa_ride_test` and `tarawa_ride_development_test`, plus a configuration backup of public config and server settings. Do not copy active secrets into source control.
3. Before any active migration, read `current_database()`, `inet_server_port()`, migration/schema markers and `google_identity_links` state. Abort if port is not 5432 only as a script guard, or if schema history or database names differ unexpectedly.
4. Apply migrations 0004/0005/0006/0007/0008 only after explicit live database approval. For 0004, precondition: active schema either missing or matching the reviewed legacy table. Apply 0005 only after 0004 and only after canonical-link/precondition checks pass.
5. Preserve canonical UIDs and verify counts/fingerprints against the documented baseline. Do not alter existing data or promote roles during migration.
6. Change only server-side Firebase project selection to `tarawa-ride-web-test` in the deployment secret mechanism, leaving `DATABASE_URL`, `DEVELOPMENT_TEST_DATABASE_URL`, `AUTH_SESSION_SECRET`, Stripe settings and canonical allowlists unchanged.
7. Change public Firebase client configuration in a separately reviewed deployment, with the same project ID, auth domain and app ID. Deploy only after server configuration and migration checks pass.
8. Perform one owner identity approval using independent out-of-band evidence, a fresh verified new-project Google token and the canonical owner UID. No owner promotion may occur from email alone.
9. Run one synthetic or approved test account integration for passenger login, mapping, REST, WebSocket identify, profile and Utah allowlist behavior. Do not use real payment or Firebase deletion operations.
10. Go live only if target database names, migration state, canonical fingerprints, owner approval, session revocation, test login and configuration checks all pass.

## Exact proposed recovery procedure

1. Stop accepting new authentication writes and preserve fresh database/configuration backups and migration timestamps.
2. If public or server Firebase configuration changed, restore the prior server secret and public config together. Do not change `AUTH_SESSION_SECRET` or database connection strings.
3. Roll back the active schema only if migration order, live data and no-new-audit conditions are verified. 0008 and 0006 refuse rollback with pending jobs or audit/revocation data. 0007 refuses active revocation or changed session versions. 0005 refuses cross-project UID collisions. 0004 rollback is destructive and must be treated as table-data-dependent, not a default rollback.
4. If new mappings or audit records exist, export an approved review artifact and block 0006/0007/0008 rollback until owner approval. Never silently discard mappings or audit records.
5. Restore a fresh database backup only if rollback guards are insufficient or live data integrity is compromised. Preserve canonical UIDs and compare fingerprints before returning traffic.
6. Restore old Firebase configuration before reopening existing sessions. Revoke only newly cutover sessions through approved session revocation, not by changing `AUTH_SESSION_SECRET` as a routine recovery step.

## Final go/no-go recommendation

**NO-GO for active migration or Firebase cutover.** Source, rehearsal and read-only Firebase checks are improved, but cutover requires: a genuine authorized old/new signed-token integration test, an approved owner bootstrap with independent evidence, live permission verification for revoke/delete on both projects, and an actual active-schema snapshot and migration-history decision. The old project is readable, but no live deletion or mutation permission is considered verified.