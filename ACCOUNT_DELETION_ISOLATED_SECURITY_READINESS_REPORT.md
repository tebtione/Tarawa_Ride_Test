# Account Deletion Isolated Security Readiness Report

Date: 2026-12-27

## Executive Decision

- **Offline account-deletion implementation: CONDITIONAL GO** for continued local/offline development. A durable PostgreSQL saga, fail-closed access checks, idempotency, retries, leases, retention safeguards, and mocked provider tests are implemented. The production route still returns HTTP 503 before any saga/database/provider call.
- **Isolated database-backed account deletion: GO for the tested synthetic workflow only.** The dedicated temporary PostgreSQL cluster, non-superuser test roles, migrations, child-process concurrency, and mocked provider recovery tests passed. This does not certify production database privileges or deployment behavior.
- **Live account deletion: NO-GO.** The route gate is explicitly false. Encryption-key custody, provider deployment credentials, permanent-failure recovery operations, retention policy review, and production authorization are not established.
- **Physical Android testing: NO-GO.** Not performed or authorized in this task.
- **Live Firebase integration: NO-GO.** No live Firebase operation occurred; only injected mocks were used.
- **Google Play internal testing: NO-GO.**
- **Apple App Store publication: NO-GO.**

No ADB, physical device, APK operation, deployment, publication, live Firebase, real payment, or existing application database operation was performed.

## Project State

The starting tree included uncommitted work from the previous milestone: historical ride-currency correction, related country/fare test, the prior browser readiness report, and its protected backups. These were preserved; no Git reset or overwrite was used. All new changes are scoped to the account-deletion saga and isolated test setup, plus the previously in-progress fare fix.

At the end, `main` remains uncommitted with the same prior work plus the implementation/report files listed below. `git diff --check` passes; Git emits its normal LF/CRLF normalization warnings.

The last standalone offline-only test run passed **237, skipped 6, failed 0**. The six skips were the five database-gated tests from the prior report plus the newly opt-in deletion DB suite. When enabled against explicitly configured synthetic DBs, the auth/rehearsal/deletion suites passed **29/29**. A later complete serial aggregate attempt passed earlier at **264/264** before the final approval/cross-project guard was added. The next aggregate rerun lost its temp-cluster environment variables: strict URL checks refused the deletion/rehearsal tests, and the auth test attempted a fallback to the repository `.env` URL at `localhost:5432/tarawa_ride_test`; PostgreSQL refused the SCRAM handshake before any SQL was run. That rerun is **not counted as a pass**. The isolated database suites were rerun separately after the final guard changes and passed 29/29.

The final repeated UI browser navigation did not complete: the integrated browser tool hung on `127.0.0.1:5198` despite the frontend returning HTTP 200 on loopback. The attempt was aborted, the frontend stopped, and no UI actions ran in that attempt. The prior `OFFLINE_BROWSER_INTEGRATION_READINESS_REPORT.md` remains the latest completed Utah/Betio UI lifecycle evidence; current non-UI regressions and responsive/safe-area tests pass.

## HTTP 503 Root Cause And Gate

The 503 was caused by the hard-coded `liveDeletionEnabled: boolean = false` in the authenticated `DELETE /api/me` route. It remains before the workflow call, so even fully valid requests receive 503 before acquiring a deletion lock or mutating any database/provider state. The route retains authentication, same-origin CSRF for cookie sessions, and explicit `DELETE` confirmation.

The legacy destructive implementation was removed rather than left behind a boolean that could accidentally be flipped. The new saga is not active on the live route. There is no claim of atomicity spanning PostgreSQL and Firebase: PostgreSQL commits a recoverable state transition; Firebase side effects are at-least-once, mocked, and retried idempotently.

## Isolation Evidence

The existing PostgreSQL 19 service on port 5432 was identified read-only and never queried. It remained running on wildcard addresses and was left untouched. The previously mentioned port 5433 was initially unused.

For authorized synthetic tests, a new PostgreSQL 19 cluster was initialized under a random temp directory, with SCRAM authentication, `listen_addresses=127.0.0.1`, and a sole `127.0.0.1:5433` listener. A server identity query matched the process data directory. Three databases were created only in this cluster: `tarawa_ride_test`, `tarawa_ride_rehearsal_test`, and `tarawa_account_deletion_synthetic_test`.

The deletion-test role was non-superuser, had no `CREATEDB`, and was denied access to the cluster's `postgres` database. Separate synthetic auth/rehearsal credentials were used for those test databases. The rehearsal database contained exactly two synthetic accounts, both `example.test`; the deletion DB began empty. Test reset helpers refuse to truncate rows whose identities do not match synthetic markers.

The final task-owned cluster, generated credentials, and temp files were stopped/removed after testing. Port 5433 is clear. The existing 5432 PostgreSQL service remains unchanged.

## Implementation

The durable workflow is in [src/lib/accountDeletionWorkflow.ts](src/lib/accountDeletionWorkflow.ts), with lock coordination in [src/lib/accountDeletionLock.ts](src/lib/accountDeletionLock.ts).

- Enforces requester/canonical-user equality, signed-session issue time or Firebase `auth_time` within five minutes, a valid idempotency key, and provider UID ownership against a single Firebase project mapping.
- Rejects active rides, unsettled payout/driver balances, identity approval request history, identity approval audit history, ambiguous or cross-project identity links, mismatched provider identity, and linked provider identities without Google reauthentication.
- Creates request/job, outbox work, account `deletion_pending`, session-version increment, session revocation, and sanitized event atomically in PostgreSQL.
- Uses a unique request UUID, HMAC idempotency digest, UID fingerprint, row locks, unique active-job indexes, and PostgreSQL session advisory locks. Authenticated REST requests and WebSocket sends hold shared leases; deletion requests acquire the exclusive lease. Leases are held across the protected operation/send, not only a process-local check.
- Stores the Firebase UID only as AES-256-GCM ciphertext with per-record IV/tag, using HKDF-derived keys. Encryption key input must be exactly 32 bytes in base64; there is no insecure fallback.
- Worker claims use `FOR UPDATE SKIP LOCKED`, expiring leases, heartbeat renewal, persisted attempts, exponential bounded backoff, and restart recovery. Provider calls have a 15-second timeout. Missing provider user is treated idempotently; permanent errors become failed jobs while retaining encrypted recovery reference and denial state.
- After confirmed provider deletion, local finalization atomically anonymizes/tombstones account references, downgrades role to passenger, increments session version, removes login credentials/payment references/documents/provider link, clears encrypted provider identity, and completes the job. Ride/payment/financial/payout/safety/reward/message records are retained and anonymized where applicable. Approval history is not deleted; accounts with such history are refused for separate review.
- The migration is [drizzle/0009_durable_account_deletion.sql](drizzle/0009_durable_account_deletion.sql); rollback is [drizzle/0009_durable_account_deletion.rollback.sql](drizzle/0009_durable_account_deletion.rollback.sql). Rollback explicitly refuses if any deletion job exists.
- The authenticated deletion route in [server.ts](server.ts) remains hard-gated with `liveDeletionEnabled = false`; it does not invoke the workflow.

## Database, Migration, And Rollback Results

- New temp PostgreSQL cluster and all schemas were created only on the loopback temp instance.
- Existing `0008` and new `0009` migrations were applied in the isolated DBs.
- `0009` was applied twice in test DBs to check idempotent `IF NOT EXISTS`/constraint paths.
- Rollback succeeded on a separate empty synthetic database and restored the expected `0008` deletion table while removing `0009` columns/event table.
- Rollback against a pending request raised the designed refusal and preserved the request and migration columns.
- No original schema or database was read or changed. No migration was applied to port 5432.

## Concurrency, Recovery, And Mocked Provider Results

Dedicated suite: **11 passed, 0 failed** on isolated PostgreSQL. The broader enabled auth, rehearsal, and deletion suites passed **29/29** after the last cross-project/approval-history checks.

Verified cases include:

1. Authenticated ownership and recent-auth checks; mismatched owner and stale auth rejected.
2. Missing database connection fails before any mutation.
3. Repeated idempotency key returns the same request; multiple distinct child request processes racing for one account produce one active job.
4. Active rides, unresolved payouts/balances, approval history, and cross-project/ambiguous identity are refused without creating jobs.
5. Request transaction interruption rolls back request, account lock state, and event.
6. Real middleware rejects the old signed session after deletion becomes pending and after tombstoning.
7. In-flight authenticated mutation holds a shared lease; deletion waits until response completion before acquiring the exclusive lease.
8. Two separate Node worker processes contend for the same DB job; only one claims it and invokes the mocked provider operations once each.
9. A never-resolving mocked Firebase deletion times out, persists a retry, and a fresh worker process recovers and completes using idempotent mock operations.
10. Permanent mocked provider permission failure leaves the account deletion-pending, stores only an allowlisted error code, retains encrypted provider recovery material, and does not finalize local deletion.
11. Financial ledger, paid payout, safety incident, reward, ride message, and completed ride records survive finalization with account references anonymized; audit events survive.
12. Production/synthetic app test marker and access/session checks remain enforced.

Cross-instance evidence consists of separate Node request/worker processes connected to the isolated synthetic PostgreSQL cluster. It validates DB coordination in this implementation, not deployment-level pool sizing, database network policy, or provider semantics.

## Five Previously Skipped Tests

| Test | File | Original reason | Result |
| --- | --- | --- | --- |
| `isolated project-scoped Firebase authentication and migrations` | [tests/authentication.test.mjs](tests/authentication.test.mjs) | Opt-in DB and database-creation privileges; originally also contained one unmocked Firebase verification call | **PASS**, isolated `tarawa_ride_test`; Firebase verification changed to a strict mock; migration fixtures updated for session version and deletion schema |
| `rehearsal database is locked to port 5433` | [tests/rehearsalAuthentication.test.mjs](tests/rehearsalAuthentication.test.mjs) | Opt-in and hard-coded rehearsal password file | **PASS**, now requires explicit URL to exact synthetic DB/role/loopback endpoint |
| `new passenger provisioning creates only passenger, link and audit in rehearsal` | [tests/rehearsalAuthentication.test.mjs](tests/rehearsalAuthentication.test.mjs) | Same | **PASS**, synthetic identity only |
| `existing email provisioning returns no account and creates no mapping` | [tests/rehearsalAuthentication.test.mjs](tests/rehearsalAuthentication.test.mjs) | Same | **PASS**, synthetic account fixtures only |
| `identity approval is transactional and denies unauthorized passenger reviewers` | [tests/rehearsalAuthentication.test.mjs](tests/rehearsalAuthentication.test.mjs) | Same | **PASS**, synthetic owner/passenger fixtures only |

The new deletion DB suite is also opt-in and ran **11/11**. The final offline-only full suite had **6 skips** (the five above plus that opt-in suite); it did not attempt any database connection.

## Application Regression And Final Validation

- Offline-only full suite: **237 passed, 0 failed, 6 skipped**. DB-related skips were explicitly disabled and `DATABASE_URL` blanked; no fallback connection was allowed in that run.
- Isolated database-specific suites after the latest retention/cross-project changes: **29 passed, 0 failed**.
- Last full aggregate run with all isolated DB gates enabled passed **264/264**, before the last approval-history test was added. A subsequent full aggregate attempt failed to configure the temp paths because PowerShell variables were not present in that terminal context; strict DB URL guards refused deletion/rehearsal tests, while the auth test attempted the `.env` host at localhost:5432 and received `ECONNREFUSED` before SQL execution. This was not counted as a pass. No data or schema was changed in that attempt.
- `npm run lint` / TypeScript: **PASS**; VS Code diagnostics show no errors in the touched TypeScript files.
- Production web build: **PASS**, 1,744 modules transformed.
- Offline-synthetic web build: **PASS**, 1,744 modules transformed.
- Bundle separation: `synthetic-offline-driver` absent from production JavaScript and present in synthetic JavaScript.
- Existing >500 kB bundle-size warning persists.
- Historical Utah County/Provo and Kiribati/Betio browser lifecycle results from the completed prior report remain the latest verified browser UI evidence. A fresh UI smoke was attempted but browser navigation hung despite local HTTP 200; it was aborted and is **INCONCLUSIVE**, not counted as a pass.
- Android APK remains 19,752,062 bytes with SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.

## Files And Hashes

Hashes are SHA-256. Existing files have pre-edit values from the protected backup tree.

| Existing file | Original SHA-256 | Final SHA-256 |
| --- | --- | --- |
| [server.ts](server.ts) | `3CC6246C7CBCF4203574B8F8CC0F58FB36A6530935CEEE9AA10F876818C1654F` | `B6B5761F3BA434B5932B20CBE066D8C114886708CDA8939EF0BFD89D7CCFE452` |
| [src/db/index.ts](src/db/index.ts) | `51608C46BD9E7E3FB4B74EA9F5CA000C28B54D9884D7C34886A6DC49CB9F7CEF` | `E2EC6DB3514022BC94409816101638110AA1DD54A0B0ACA2909151E60A437F75` |
| [src/db/schema.ts](src/db/schema.ts) | `93B14A3492F7076155AB182928500DDF7B8EBF1BD2B9BCA97882B9925759235F` | `153FA7A7E8BF659A8860240D7FE3D9EA44A37575A30D26DB092E73B9C05DDCF2` |
| [src/middleware/auth.ts](src/middleware/auth.ts) | `DDAA13A79B635BDC6AAA2CCCF36F43D79E65EC1BDA83C27FA02ADA421760F103` | `9D1E2582FA7FC78EA65E603261D275D14B7C5CAF95BCF7A62857F56076F4B728` |
| [src/lib/accountDeletionAccess.ts](src/lib/accountDeletionAccess.ts) | `C1185BC9FC6A475ED808E1AF816A164E2536E7001DAA68D4E6C54D593BD96C34` | `6C711292F13110EFF0B67F06FDB98B990B0CC54FB1606838878E21D15604FA15` |
| [tests/authentication.test.mjs](tests/authentication.test.mjs) | `69B3F6D7689670AF0CDD42AEDE69A77550A53BA383E7090FA9D67B30073C174B` | `DCA5764EC9A8C7429518062F03B1DC4FC54D6A4F02E32AC442E0FDCB2D966250` |
| [tests/rehearsalAuthentication.test.mjs](tests/rehearsalAuthentication.test.mjs) | `1A0FC1D69BDB8740195FF63AD907EB1DB055E2D9DA650499C8ED6F43F0D2D8C6` | `0DA1835BF4CF27B13305AC4D8A43E814E6B3809DA44F064C86D132CD2CB1348A` |
| [tests/accountDeletionAccess.unit.test.mjs](tests/accountDeletionAccess.unit.test.mjs) | `C53C64B3C07401B02F064A75CBEFB811FB95DEBDD4A199225CD94D86DC308F46` | `759D97889BA70DEE717FEB7C042AAC6A50696B5F0733768E4BD531017B1BCAE3` |
| [src/App.tsx](src/App.tsx) | `B1DCF58151663872F7C81457EEE0AA75B14D54854AB5C948AE457755D3B2415D` | `DC690B7F102ED4EB11F5CF5226B3044F9E909EBA51AE216905EE455C2D2CC324` |
| [src/components/ActivityView.tsx](src/components/ActivityView.tsx) | `1B4D2B8376B31AF91C6CDF0794E3387186F41AE1068D8A39ED4B88B378505315` | `9D1E85CDE5F0D96B0EE80E0FA01B3358F51CCEB4B35401900C88C179F9BEC99B` |
| [src/lib/pricing.ts](src/lib/pricing.ts) | `D6FF08491F7F00498C52550903882C5BCF8AFE01AF9ABDE9F6F09E831279F10B` | `4CCBAAB99FD9A4201C92783B6088BDA17413031394499CFB8104AF3E81978D98` |
| [tests/offlineSyntheticWorkflow.test.mjs](tests/offlineSyntheticWorkflow.test.mjs) | `0662F807D6FCBF1CCDA8BC7100F953F32549A86365511E316DFB27217B6963C5` | `CF11F06D3BCAF903EA591AA43A3D9B6D4BEDA4D87B07EDEF8BD829FA0A1A981E` |

| New file | SHA-256 |
| --- | --- |
| [src/lib/accountDeletionWorkflow.ts](src/lib/accountDeletionWorkflow.ts) | `C8F9192D81D9C06B2257ADAD1B6AAB3FF707AE785609495E8780C7D412D02BFA` |
| [src/lib/accountDeletionLock.ts](src/lib/accountDeletionLock.ts) | `F7EF70F63F7FB55F9E517392972BE5685C3D95909AB174BC090ED95B27A56FEC` |
| [drizzle/0009_durable_account_deletion.sql](drizzle/0009_durable_account_deletion.sql) | `D092EF63DA90BD473A85E1B4F44478B033CE018167E16A108CF26BA6062CB32F` |
| [drizzle/0009_durable_account_deletion.rollback.sql](drizzle/0009_durable_account_deletion.rollback.sql) | `C784916125E1FB9DD1A38E642792849F39EAB8E1952276E87B2D43FB9DEBABA5` |
| [tests/accountDeletionDatabase.test.mjs](tests/accountDeletionDatabase.test.mjs) | `8DA3DB4D0DED145D2C4B524472943095003AB55620375259625F4BDA89930742` |
| [tests/accountDeletionWorkerChild.mjs](tests/accountDeletionWorkerChild.mjs) | `F6DF01DABA2B1ACE325BC9530253A170FBAA27735BF1735AFA501EF4F62ADCC3` |

Pre-edit backups are read-only under `protected-backups/2026-12-27-account-deletion-isolated/` and `protected-backups/2026-12-27-offline-browser-integration/`; their hashes matched the source baselines. The ACL denies Everyone delete-subtree rights but allows the current owner, SYSTEM, and Administrators full control; it is not immutable against those principals.

## Remaining Risks And Blockers

1. **Live route remains unavailable by design.** The route’s `liveDeletionEnabled` constant is false; no account deletion request can proceed through the deployed endpoint.
2. **Encryption-key custody is not established.** Tests used an ephemeral 32-byte key. A durable key provider, rotation/versioning, access policy, backup/recovery, and separation from DB credentials are required before any deployed worker can decrypt retry references.
3. **No production worker scheduler is wired.** The saga worker function is directly testable and restart-safe, but periodic production execution, operational monitoring, alerting, dead-letter requeue approval, and runbook/recovery authorization are not implemented.
4. **Permanent provider errors remain failed and locked.** Recovery requires a reviewed operator workflow; there is no admin endpoint to override or requeue them.
5. **Provider/DB atomicity is not possible.** The provider workflow is at-least-once. A timed-out call may still complete after timeout; retries therefore depend on Firebase revoke/delete idempotency and safe `user-not-found` handling. Tests use mocks only.
6. **Retention is not legal approval.** The synthetic implementation preserves ride, financial, payout, safety, reward, and message records with pseudonymous references. Legal retention period, incident text minimization, payout retention, and deletion/export obligations need formal review.
7. **Cluster RBAC evidence is local-test-only.** Operators were scoped and non-superuser in a disposable cluster, but production roles, network policy, and schema privileges were not audited.
8. **Fresh browser smoke is inconclusive.** The prior Utah/Betio workflow report remains the last successful UI evidence; current browser-tool navigation hung after local HTTP success. No new browser UI success is claimed.
9. **Existing full-run harness error is documented.** One aggregate rerun lost variables and attempted the `.env` host at port 5432, where PostgreSQL refused the handshake before SQL. No data was read or modified. Final reporting therefore separates the safe offline-only suite from the final 29/29 DB-specific suite rather than claiming a single aggregate pass.

## Readiness Recommendations

| Area | Recommendation | Basis |
| --- | --- | --- |
| Offline account deletion implementation | **GO** for continued local development; **NO-GO** to enable the route | Saga and safety tests pass, but live route is deliberately closed |
| Isolated database-backed account deletion | **GO** for this exact synthetic test environment and covered cases | Fresh temp cluster, loopback-only, separate role/DBs, migrations, 29 DB-specific tests pass |
| Live account deletion | **NO-GO** | Encryption-key custody, worker operations, retention review, production RBAC/provider authorization unresolved |
| Physical Android device testing | **NO-GO** | Not authorized or performed; existing APK remains untouched |
| Live Firebase integration | **NO-GO** | Mock-only provider tests; no live Firebase authorization |
| Google Play internal testing | **NO-GO** | Live deletion unavailable, native/device verification and release readiness unresolved |
| Apple App Store publication | **NO-GO** | Same blockers plus native signing/platform review unresolved |

No deployment, live integration, APK rebuild/replacement, device testing, or publication was performed. Wait for explicit approval before advancing.