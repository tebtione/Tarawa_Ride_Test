# Database Isolation and Integrated Security Readiness Report

Date: 2026-12-27

## Executive Status

- Database isolation configuration and negative rejection tests: **PARTIAL GO**
- Integrated database regression: **NO-GO** because the fresh isolated run timed out during `pg_ctl` startup
- Isolated account deletion: **NO-GO / NOT COMPLETED** at database-backed execution level
- Live account deletion: **NO-GO**; HTTP 503 gate remains enabled
- Firebase live integration: **NO-GO**
- Android device testing: **NO-GO**
- Google Play internal testing: **NO-GO**
- Apple App Store publication: **NO-GO**
- Production web build: **GO**
- Offline-synthetic web build: **GO**
- Existing APK: **UNCHANGED**; SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`

## Original Suspected Stall

The original isolated runner ran under PID 12700 and PostgreSQL ran under PID 11108. Its run directory was `C:\Users\tebak\AppData\Local\Temp\TarawaRideSynthetic-880aba77-c5a1-4c0d-8800-f33e67e8f97c` with matching ownership marker `880aba77-c5a1-4c0d-8800-f33e67e8f97c`. The postmaster listened only on `127.0.0.1:5433`.

The runner was interrupted through its supported SIGINT mechanism. Its npm/cmd/Node chain exited, but the postmaster remained active. Exact-data-directory `pg_ctl -m fast -w -t 30 stop` stopped it successfully. The run directory was removed only after marker verification.

The original exact execution stage and root cause remain unconfirmed. Source inspection identified missing overall enforcement and missing effective query deadlines, but no evidence proves those omissions caused the original stall. PostgreSQL readiness completed normally and the original PostgreSQL log contained no startup or connection error.

## Controlled Recovery and Remediation

### Preflight

- The original runner, postmaster, parent chain and run marker were verified before recovery.
- The run directory was not a junction or reparse point.
- 5432 was owned by the separate original PostgreSQL service PID 4848 and remained running.
- No original database query or live Firebase operation occurred.

### Recovery

- The runner received SIGINT/Ctrl+C.
- Runner PID 12700 and parents 7920/2952 exited.
- The run-owned postmaster PID 11108 remained active and was then stopped by exact data-directory `pg_ctl`.
- 5433 closed, and the marker-matching temp directory was removed.
- 5432 remained listening and running.

### Timeout and Progress Remediation

The runner now has:

- Overall watchdog: 45 minutes
- Database readiness: 15 seconds
- PostgreSQL connection: 3 seconds
- Setup query: 30 seconds
- Migration query: 120 seconds
- Lock acquisition: 10 seconds
- Cluster initialization: 120 seconds
- PostgreSQL startup: 30 seconds
- Default subprocess: 300 seconds
- Integrated tests: 720 seconds
- PostgreSQL shutdown: 30 seconds
- Filesystem cleanup: 120 seconds
- Heartbeats: 30 seconds

PostgreSQL clients use connection and query deadlines. Setup SQL applies server-side `statement_timeout` and `lock_timeout`. Subprocess timeout handling rejects late completion and prevents timed-out operations from advancing. The runner has stage, timestamp, run ID, timeout, exit-code and heartbeat reporting. A run-level lock prevents duplicate runner starts.

A cleanup defect found during the fresh run was fixed: cluster ownership is established before `pg_ctl` startup, and cleanup now checks for `postmaster.pid` before issuing shutdown.

## Fresh Isolated Run

A new run ID `b23079fe-b586-45dd-977a-c33826b815e2` was started exactly once.

Verified sequence:

- Run lock and run directory were created.
- Loopback-only 5433 listener was used.
- `initdb.exe` completed with exit code 0.
- PostgreSQL 19.0 started and listened on `127.0.0.1:5433`.
- PostgreSQL became ready and its log recorded normal startup.
- `pg_ctl.exe` exceeded the 30-second startup timeout.
- The timeout handler terminated the run-owned subprocess and rejected late completion.
- The run exited unsuccessfully with exit code 1.
- The postmaster was stopped with exact-data-directory `pg_ctl -m fast -w -t 30`.
- 5433 is closed and both the run temp directory and runner lock are removed.
- 5432 remains running and unchanged.

This run did not reach database role creation, migrations, account-deletion database tests or integrated test execution.

## Failure and Recovery Tests

The mock-only isolation and runner safety suite passed 19/19.

Covered categories include unresolved promises, PostgreSQL query and lock deadlines, database connection timeout, subprocess timeout, overall watchdog limit, interruption, failed cleanup, missing environment variables, conflicting dotenv, original endpoint rejection, incorrect ownership, stale/reused PID lock behavior, duplicate prevention, successful cleanup and sanitized reporting.

Negative database-isolation tests passed 3/3 independently.

## Regression Results

### Offline suite

- 262 tests
- 255 passed
- 1 failed
- 6 skipped
- 0 cancelled

The one failure was:

- `independent watchdog force-stops only the synthetic package at a short mocked deadline`
- It timed out waiting for watchdog state in `tests/androidSyntheticTestSafety.test.mjs:152`

This is not evidence of a live Android, ADB or device operation. It remains a test stability/blocker.

### Six previously database-gated skips

The offline run retained six database-gated skips:

- One isolated project-scoped Firebase authentication and migration suite
- Four rehearsal database tests
- One isolated PostgreSQL account-deletion saga suite

All remain unverified at database-backed execution level because the fresh run timed out before database setup completed.

### Utah and Betio

Utah synthetic unit and configuration tests passed in the offline suite. Betio synthetic ride lifecycle unit tests passed. Repeated browser automation was not completed in the fresh run.

### TypeScript and web builds

- `npm run lint`: passed
- Production `npm run build`: passed
- Offline-synthetic `npm run build:offline-mobile`: passed

## Database and Security Boundaries

Verified:

- Original PostgreSQL service remained running on 5432.
- No original database connection or query was attempted.
- No original database names were used by synthetic execution.
- No real user records were accessed or modified.
- No live Firebase operation occurred.
- No ADB command ran.
- No physical Android device operation occurred.
- Existing APK was not modified.
- Live account deletion HTTP gate remains `const liveDeletionEnabled: boolean = false`.
- 5433 is closed and no synthetic temp cluster remains.
- One confirmed run and one old run temp directory were removed with marker verification.

## Files Modified

- `scripts/run-isolated-regression.mjs`
- `tests/isolatedRunnerSafety.test.mjs`
- `package.json` gained `test:isolated-db`
- `protected-backups/2026-12-27-db-isolation-hardening/suspected-stall-diagnostic.md`
- `protected-backups/2026-12-27-db-isolation-hardening/suspicious-run-postgres.log`
- `protected-backups/2026-12-27-db-isolation-hardening/fresh-run-pg_ctl-timeout-postgres.log`

Before/after runner SHA-256:

- Pre-remediation runner: `2C68BC35E2DB3402E9F7B10EA30F4C3D38748AD67BAADE172BA46681CB8E6093`
- Post-remediation runner: `BFA10207B744A20E9503444A04E4F76C7023A6C6B6CAD6CE83EDD8051DFE76CB`

The post-remediation runner hash is not equivalent to the backup set if the file changes after report creation.

## APK Preservation

Existing APK SHA-256 remains:

`F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`

## Remaining Risks

- The fresh isolated cluster did not complete startup within the 30-second pg_ctl deadline, so database-backed account deletion and concurrency tests remain unexecuted.
- The original stall is not conclusively diagnosed.
- The Android synthetic watchdog test has one timeout failure.
- Browser-level Utah and Betio automation was not repeated after the final remediation.
- Live Firebase and live account deletion remain untested and intentionally blocked.
- The cleanup defect was corrected, but a successful fresh cluster run is still required to prove end-to-end cleanup after role, migration and test stages.

## GO/NO-GO Matrix

| Area | Recommendation |
|---|---|
| Database isolation | NO-GO for end-to-end readiness; fail-closed static/negative controls pass |
| Integrated regression testing | NO-GO; fresh run timed out before database setup |
| Isolated account deletion | NO-GO; database-backed suite not completed |
| Live account deletion | NO-GO; live gate remains enabled |
| Android device testing | NO-GO |
| Firebase integration | NO-GO for live integration |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |
| Production web build | GO |
| Offline-synthetic web build | GO |

## Final Cleanup

- Port 5433: no listener
- Port 5432: original PostgreSQL remains running
- Synthetic temp directories: none
- Runner lock directory: none
- Fresh-run postmaster: stopped
- Original-run postmaster: stopped
- Existing APK: unchanged
