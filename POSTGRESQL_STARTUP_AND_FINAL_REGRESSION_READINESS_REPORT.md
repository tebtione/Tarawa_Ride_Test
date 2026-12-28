# PostgreSQL Startup and Final Regression Readiness Report

Date: 2026-12-27

## Previous Milestone

- Previous report: `DATABASE_ISOLATION_AND_INTEGRATED_SECURITY_READINESS_REPORT.md`
- Previous report SHA-256: `D9FACD62630279BC56BAC3EA8A6B4D5EA48C8B621BF2A492EDD1E480797D0ED7`

The previous report is preserved unchanged.

## Executive Status

- PostgreSQL startup reliability: **PARTIAL GO**. Independent readiness and `pg_ctl` exit 0 were demonstrated by one successful startup smoke.
- Database isolation safety: **GO for local fail-closed controls**; database-backed integrated execution remains incomplete.
- Offline regression validation: **GO**.
- Integrated regression validation: **NO-GO** after a fresh run stopped at the synthetic auth database identity check.
- Isolated account deletion: **NO-GO**; database-backed suite was not reached.
- Live account deletion: **NO-GO**; HTTP 503 gate remains enabled.
- Physical Android device testing: **NO-GO**.
- Live Firebase integration: **NO-GO**.
- Google Play internal testing: **NO-GO**.
- Apple App Store publication: **NO-GO**.

## Offline Regression Failure Investigation

The original failure was:

- Test: `independent watchdog force-stops only the synthetic package at a short mocked deadline`
- File: `tests/androidSyntheticTestSafety.test.mjs`
- Original line: 152
- Expected: the watchdog state remains `RUNNING` long enough for the initial state, heartbeat and instance-ID assertions.
- Actual under combined suite load: the 1-second session deadline expired before the initial state assertion was observed.

Root cause:

- The test fixture used a 1-second monotonic session while the watchdog subprocess and state-file startup occurred under the larger suite load.
- The implementation is load-sensitive only in the fixture deadline setup: it was not an application watchdog defect or ADB defect.
- The test did not fail when run alone or as the complete watchdog file.

Correction:

- The named test now uses a 5-second synthetic session deadline.
- It remains a short mocked deadline and does not invoke ADB or live services.

Verification:

- Named test alone: passed.
- Complete watchdog file: 16/16 passed.
- Combined startup/watchdog/isolation suite: 50/50 passed.
- Complete offline suite: 277 tests, 271 passed, 0 failed, 6 skipped.

## PostgreSQL Startup Timeout Investigation

### Confirmed behavior

- PostgreSQL executable: PostgreSQL 19.0 `pg_ctl.exe` and `postgres.exe`.
- A fresh cluster started on `127.0.0.1:5433` and PostgreSQL logged that it was ready.
- The original timeout occurred while waiting for `pg_ctl.exe -w` process/close completion even though the server was listening and ready.
- The startup log proved that the server process started and became ready independently of `pg_ctl` close timing.
- Windows output handles made process close an unreliable sole completion signal.

### Remediation

- Added independent postmaster PID and loopback listener readiness detection.
- Startup now observes `postmaster.pid`, listener connectivity and process readiness separately from `pg_ctl` exit/close.
- `pg_ctl` receives `-w -t 15` and is not terminated after independent readiness succeeds.
- Process completion is handled on `exit` or `close`, preventing inherited output handles from blocking timeout/exit classification.
- Startup, readiness and subprocess deadlines remain bounded.

The original indefinite wait's exact cause remains unconfirmed. The later integrated run reproduced a second distinct cause: a synthetic role queried a setting it did not have permission to read.

## Startup Smoke Test

A successful single startup smoke used run ID `de586e38-f704-4946-bc8b-6d55c1df7d6b`.

Verified:

- Fresh owner-marked temporary cluster.
- Loopback-only listener on `127.0.0.1:5433`.
- Independent readiness was reached in under 1 second.
- `pg_ctl.exe` exited 0.
- Postmaster identity PID was confirmed.
- Minimal synthetic identity query confirmed database `postgres`, username `tarawa_synthetic_admin`, loopback address and superuser status.
- Data directory matched the run-owned temp cluster.
- Fast shutdown completed.
- Port 5433 closed.
- Temporary synthetic directory and runner lock were removed.

Preserved startup log:

- `protected-backups/2026-12-27-db-isolation-hardening/postgres-startup-smoke-de586e38-f704-4946-bc8b-6d55c1df7d6b.log`

## Fresh Integrated Regression Attempt

Run ID: `66a2d287-4900-46a2-a713-1b8e1de4d245`

Verified sequence:

- Unique runner lock and temp cluster created.
- `initdb.exe` completed exit 0.
- PostgreSQL 19.0 listened on `127.0.0.1:5433`.
- Independent readiness passed.
- `pg_ctl.exe` exited 0.
- Cluster startup completed.
- Runner entered `database-tarawa_auth_synthetic_test` setup.
- Synthetic auth role query attempted `current_setting('data_directory')` and PostgreSQL returned `permission denied to examine data_directory`.
- The runner entered cleanup.
- A 5433 shutdown subprocess timeout occurred while the server was being stopped.
- The run exited 1.

Preserved integrated PostgreSQL log:

- `protected-backups/2026-12-27-db-isolation-hardening/integrated-run-66a2d287-4900-46a2-a713-1b8e1de4d245-postgres.log`
- Log SHA-256: `094C9FF3D98EEBA4DF5E31295BF3FAD7EDAC11D53CDD16236517273228F2E284`

Final cleanup:

- Port 5433 listener: closed.
- Run temp directory: removed.
- Runner lock: removed.
- Original 5432 listener remained active and separate.

## Confirmed Integrated Failure and Correction

Confirmed root cause:

- Non-superuser synthetic auth/deletion roles must not query `current_setting('data_directory')`.
- The corrected runner no longer includes that setting in synthetic-role identity verification.
- Directory ownership is established by the run-owned postmaster PID, run directory, listener and admin superuser setup instead.

Subprocess shutdown correction:

- Runner subprocess handling now resolves on `exit` or `close` and rejects late completion after timeout.
- The cleanup block may still need a successful end-to-end rerun to prove Windows shutdown handling after the auth fix.

No automatic integrated rerun was started after this failed attempt, as required.

## Mocked Startup and Failure Tests

Startup/mocked suite plus isolation/runner suites: 50/50 passed.

Covered:

- Successful startup recognition.
- Startup failure.
- Startup timeout.
- Delayed pg_ctl completion.
- Inherited output handles.
- Incorrect executable.
- Invalid temp permissions.
- Occupied port.
- Unexpected ownership.
- Interrupted startup.
- Watchdog timeout.
- Safe partial-startup cleanup.
- Original endpoint rejection.
- Missing/conflicting environment variables.
- Sanitized diagnostics.
- PostgreSQL query/lock and subprocess deadlines.
- Duplicate runner prevention.

## Offline Validation

Complete offline suite: 277 tests, 271 passed, 0 failed, 6 skipped.

Six database-gated skips remain:

- 1 isolated project-scoped Firebase authentication/migration suite.
- 4 rehearsal database tests.
- 1 isolated PostgreSQL account-deletion saga suite.

These require a successful fresh integrated cluster run and separate authorization for database-backed execution.

## TypeScript, Lint and Builds

- TypeScript lint: passed.
- Production web build: passed.
- Offline-synthetic web build: passed.
- No Android build was run.
- Existing APK was not modified.

## Security and Isolation Evidence

Verified:

- Original PostgreSQL remains running on 5432.
- 5433 listeners are closed.
- No synthetic temp directories or runner locks remain.
- No original database query or real account query was attempted.
- No live Firebase operation occurred.
- No ADB or physical-device operation occurred.
- Live account deletion remains disabled behind HTTP 503 protection.
- Existing APK SHA-256 remains `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.

## Files Modified

- `scripts/run-isolated-regression.mjs`
- `scripts/postgres-startup-smoke.mjs`
- `tests/isolatedRunnerSafety.test.mjs`
- `tests/postgresStartupMock.test.mjs`
- `tests/androidSyntheticTestSafety.test.mjs`
- `package.json`

## Final SHA-256 Hashes

- Runner: `86098C05FE65001B482ED1AAFD80FC1EF7821C68F0C51DB3B70ACE16A4A97431`
- Startup smoke: `DBA9F2A61DBB6F252374AF5F61DDF0861BF1761921467019DAA189EB82E36418`
- Runner safety tests: `FBBFA813364E0882543D55156E466EAEF306622BFCDD9171622E24867873B91C`
- PostgreSQL startup mock tests: `264D210332BA64E36080E274ECCE117B649CAED38B951C497D31564563AC9EBF`
- Android watchdog tests: `F3630FF64F2CAC7E9C2465F7920CF1244D8551A4B9E7DB375173634C59E3F4D4`
- Package manifest: `4704EA845FA69D227132C006996CB67DEC9322E266653536D7B1F09BAC1173B3`
- Existing APK: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`

## GO/NO-GO Matrix

| Area | Recommendation |
|---|---|
| PostgreSQL startup reliability | GO for controlled smoke; NO-GO for end-to-end integrated validation |
| Database isolation safety | PARTIAL GO; fail-closed controls pass, integrated suite incomplete |
| Offline regression validation | GO |
| Integrated regression validation | NO-GO; fresh attempt stopped at auth identity verification |
| Isolated account deletion security | NO-GO |
| Live account deletion | NO-GO |
| Physical Android device testing | NO-GO |
| Live Firebase integration | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

## Remaining Blocker

A separate fresh integrated run is required to validate the auth identity fix and continue through migrations and database-backed account deletion. No automatic rerun was performed after the failed attempt.
