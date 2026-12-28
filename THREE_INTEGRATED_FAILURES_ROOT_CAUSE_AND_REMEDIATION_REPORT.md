# Three Integrated Failures: Root Cause and Remediation Report

## Baseline and Scope

- Previous report: `DATABASE_BACKED_INTEGRATED_SECURITY_VALIDATION_REPORT.md`
- Previous report SHA-256, verified unchanged: `A8B6F1C1B661E2EA6234D94220E993D08ED68CCABBC11D10FE84DF2EA196648F`
- Previous integrated run: `1caf251a-0df4-42ce-9371-ee261fc92b95`
- Original result: 311 reported tests, 308 passed, 3 failed, 0 skipped, 0 cancelled; integrated process exited 1.
- The original captured terminal tail retained only two individual failure details. It is not a complete record of every planned test or the entire test output.
- No complete integrated regression was run in this milestone. One targeted reproduction and one targeted post-remediation database session were run.

## Original Failures and Accounting

### 1. Authentication middleware fixture

- Name: `real auth middleware rejects a custom session after deletion is requested`.
- Original source location: `tests/accountDeletionDatabase.test.mjs:195`; original duration: 9954.7188 ms.
- Expected: the real authentication middleware loads against the approved deletion-test database, accepts a valid initial session, and rejects it after deletion is requested.
- Actual: import failed before those assertions with `Synthetic database isolation rejected configuration: DATABASE_URL differs from the approved isolated URL.`
- Captured stack: `failClosed` at `src/lib/databaseIsolation.ts:36`, `assertSyntheticDatabaseTarget` at `src/lib/databaseIsolation.ts:69`, then `src/db/index.ts:13`.
- Classification: confirmed test fixture environment contamination, not a bypass of the isolation check. The fixture switched `DATABASE_URL` to the deletion database but left `TARAWA_ISOLATED_DATABASE_URL` pointed at the authentication database. The validator correctly rejected the mismatch before the middleware assertions.
- The fixture is the third subtest of its parent; ownership/stale-auth and durable-idempotency tests precede it. Synthetic rows are reset after each subtest. Exact original database state and stack beyond the captured tail were not retained.
- Offline reproduction: mismatched URLs were rejected; a matching, allowlisted deletion URL passed validation without a database connection.
- Database reproduction: same error, 1361.8413 ms. Post-remediation targeted validation: passed, 7935.035 ms.
- Status: **confirmed resolved in targeted validation; awaiting integrated confirmation**.

### 2. Concurrent worker processes

- Name: `two separate worker processes claim one job and call only the mocked provider`.
- Original source location: `tests/accountDeletionDatabase.test.mjs:482`; original duration: 10824.1973 ms.
- Expected: both child processes return successfully, exactly one completes the durable job, and the mock records one revoke and one delete call.
- Actual: one child exited 1 and returned only `Synthetic account deletion child failed.` The parent raised `Synthetic deletion child exited with 1` from `runChild` at `tests/accountDeletionDatabase.test.mjs:35`. The later count and job-state assertions were not reached.
- Classification: **unconfirmed cause**. The child intentionally suppresses its underlying error. A concurrency issue, environment issue, mock issue, and state interaction remain possible; the retained evidence does not distinguish them. No shared cause with failure 1 is established.
- This is the last subtest, following the provider timeout/restart test. Per-subtest cleanup resets synthetic tables. The exact original worker, lease, database, and provider state was not retained. The whole target stage was bounded at 720000 ms; the worker helper has no separate child timeout.
- Database reproduction: passed in original subtest order, 1185.1583 ms. Post-remediation targeted validation: passed, 1363.4014 ms. These passes do not resolve or explain the original intermittent failure.
- Status: **not reproduced and unresolved**; no worker implementation or assertion was changed.

### 3. Reported third failure

- The original terminal tail reported three failures but named only the two subtests above. The original parent failure line and its duration were not retained, so an exact third test name, stack, expected/actual assertion, and independent root cause cannot be established from that output.
- Strongly supported interpretation, not a directly retained original result: the third count was the enclosing `isolated PostgreSQL deletion saga, recovery, and multi-process enforcement` test at `tests/accountDeletionDatabase.test.mjs:42`, which fails when its child tests fail. A local Node experiment with two failed subtests produced three failed results but listed only the two children in the failure details. This milestone's reproduction likewise reported one failed child plus one failed parent: 10 pass, 2 fail.
- The parent has no independent failed assertion established in the original evidence. Its actual original duration and exact error are unknown.
- Status: **parent interpretation unconfirmed from original log; no separate remediation claimed**. The parent passed in post-remediation targeted validation.

The earlier provider timeout/restart failure was reported separately in `ACCOUNT_DELETION_TIMEOUT_RECOVERY_AND_INTEGRATED_READINESS_REPORT.md`: expected two delete calls, observed one. It was not among the two named failures in the latest retained tail. Its inclusion as an additional independent original failure cannot be conclusively ruled out from the truncated original record, although Node's parent-count behavior explains the totals. Its root cause remains unconfirmed.

## Remediation and Coverage

- In `tests/accountDeletionDatabase.test.mjs`, the middleware fixture now saves, switches, and restores both `DATABASE_URL` and `TARAWA_ISOLATED_DATABASE_URL` together. The isolation validator, application deletion workflow, security checks, and existing assertions were not weakened or modified.
- `tests/databaseIsolationNegative.test.mjs` now verifies that an explicitly allowlisted synthetic deletion URL pair passes and a mismatched application URL is rejected.
- Protected hash-verified pre-edit backups are in `protected-backups/2026-12-27-db-isolation-hardening/` with suffix `before-url-pair-remediation.bak`.

| Modified file | Original SHA-256 | Updated SHA-256 |
| --- | --- | --- |
| `tests/accountDeletionDatabase.test.mjs` | `8DA3DB4D0DED145D2C4B524472943095003AB55620375259625F4BDA89930742` | `E773A2666E2EACDF93ACE2CADA4EC169AE0C4F15665D99818EAF9672632525CC` |
| `tests/databaseIsolationNegative.test.mjs` | `E0DC7519344A899E159CB3F4B7D9369B403A3D0DE83DCF53FBB7FCB1D6C48909` | `45E9C515FF8EF5D491AEB0757E7486C42A7BFCF61B927A6E3954FD3E4839FC69` |

No application implementation was changed during this milestone. The worker's previously observed failure was not remediated because its cause was not confirmed. The provider timeout/restart test and its assertions were not changed.

## Targeted Sessions

Both sessions used fresh run IDs, separate project-local owned workspaces, exclusive runner locks, loopback-only PostgreSQL on 5433, restricted synthetic roles, synthetic credentials, independent readiness checks, and existing watchdogs. They ran the account-deletion parent test and its subtests in original order, not the complete integrated suite.

| Session | Run ID | Test results | Overall runner result |
| --- | --- | --- | --- |
| Pre-remediation reproduction | `dc0bcca8-9346-49db-8eba-37fd79f90332` | 12 total: 10 passed, 2 failed, 0 skipped, 0 cancelled | Exit 1; test failure and shutdown timeout |
| Post-remediation validation | `4b79caf1-38fc-480e-a3a2-2b759349ac62` | 12 total: 12 passed, 0 failed, 0 skipped, 0 cancelled | Exit 1; shutdown timeout after successful tests and web builds |

The passing validation included the middleware scenario, concurrent request and worker processes, interrupted transaction rollback, permanent provider failure, rollback safeguard, and provider timeout/restart with retention assertions. It did not independently repeat each scenario in isolation or reproduce the original full-suite concurrency and load. Authentication and rehearsal database schemas were prepared, but their separate database-backed test files were not run in either targeted session.

Sanitized evidence is retained in:

- `protected-backups/2026-12-27-db-isolation-hardening/reproduction-dc0bcca8-sanitized.md` (SHA-256 `2018E666B737C8D69FCF4F185D954F12817F294A089E8D090FACA5EA8804B1B0`)
- `protected-backups/2026-12-27-db-isolation-hardening/validation-4b79caf1-sanitized.md` (SHA-256 `65BD2F872B197611DFEF4F269503B127A5E7F89FA8D92722DBF2CEEDE7E3FD19`)

The original complete-run output is retained only as a sanitized terminal transcript/tail in the session; its full test log and PostgreSQL log had already been removed by that run's cleanup. Neither original detailed database state nor a complete planned-versus-executed test inventory can be reconstructed from the retained tail.

## Runner Cleanup Blocker

Both targeted runs exceeded the runner's 30000 ms `pg_ctl-stop` timeout. The reproduction checkpoint reported 83.576 seconds total, including 81.834 seconds of sync; the validation checkpoint reported 80.652 seconds total, including 76.596 seconds of sync. Both PostgreSQL logs subsequently reported clean shutdown. The runner nevertheless exited 1 and left its run directory and lock for manual recovery. The root cause of slow sync is unconfirmed; increasing test timeouts would not establish correctness. The runner's hard-coded message that Android builds passed is incorrect: its explicit stage says the Android build was skipped, and none was invoked.

After saving evidence, each stopped run's manifest, marker, lock owner, recorded PIDs, missing `postmaster.pid`, and closed port were checked. Only the matching owned workspace and lock were removed. Final checks: 5433 listener count 0; independent workspaces 0; runner locks absent; no recorded run-owned process remained. Original PostgreSQL service `postgresql-x64-19` remained running with the same service PID 3924. The preserved legacy markerless directory remained present without the synthetic marker; no full before/after content hash was collected, so unchanged contents are not independently proven.

## Offline and Build Validation

- Complete offline suite: 290 total, 284 passed, 0 failed, 6 skipped, 0 cancelled.
- Focused account deletion, isolation, ownership, startup, and watchdog tests: 71 passed, 0 failed, 0 skipped.
- Windows subprocess smoke: passed, including expected bounded timeout behavior.
- TypeScript/lint (`tsc --noEmit`): passed.
- Production web build: passed. Offline-synthetic web build: passed. Both emitted a large-chunk warning.
- Bundle marker check: `synthetic-offline-driver` absent from production JavaScript and present in synthetic JavaScript. This is a limited marker check, not a complete security audit. Dedicated temporary build outputs were removed.
- The six offline skips were the account-deletion database parent, isolated project-scoped authentication parent, and four rehearsal database tests: port restriction, new-passenger provisioning, existing-email provisioning, and transactional identity approval. They require their explicit isolated database modes and a fresh approved synthetic cluster; the two skipped parents contain additional unexecuted subtests.

## Security Preservation

- Existing APK SHA-256 verified before and after: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`. No APK build, install, launch, or modification was performed.
- The live deletion gate in `server.ts` remains `false` and returns HTTP 503 after request validation; this is source verification, not a live-service test.
- No original database connection was intentionally attempted; no original database records, real accounts, or financial transactions were accessed or modified by the authorized workflows. No independent full network trace was collected to prove every process connection.
- No live Firebase operation, real deletion, ADB operation, physical-device operation, service deployment, or publication was performed. No original `.env` file or persistent Windows environment variable was changed.
- Temporary web outputs, reproduction and validation workspaces, and their locks were removed. Shared workspace infrastructure and the legacy directory were preserved.

## Recommendations

| Area | Recommendation |
| --- | --- |
| Targeted failure remediation | PARTIAL: URL fixture confirmed in targeted tests; original worker failure unresolved |
| Account deletion security | NO-GO for overall readiness; complete integration and worker root cause remain open |
| Provider timeout and restart recovery | NO-GO for complete confidence; targeted scenario passed but earlier intermittent assertion remains unexplained |
| Cross-instance concurrency | NO-GO for complete confidence; the worker failure was not reproduced or explained |
| Database isolation | LIMITED GO for tested synthetic target validation and ownership; full integrated coverage remains incomplete |
| Offline regression validation | GO for the stated offline scope; six database-dependent tests skipped |
| One fresh complete integrated run | NO-GO until the repeatable shutdown/cleanup timeout is addressed and unresolved worker risk is evaluated; explicit approval still required |
| Live account deletion | NO-GO; HTTP 503 gate remains active |
| Controlled physical Android device testing | NO-GO |
| Live Firebase integration | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

No further run, remediation, or deployment is authorized by this milestone without explicit approval.
