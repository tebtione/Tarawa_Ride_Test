# Final Isolated Integrated Regression Readiness Report

Date: 2026-12-28

## Previous Milestone

- Previous report: `POSTGRESQL_STARTUP_AND_FINAL_REGRESSION_READINESS_REPORT.md`
- Previous report SHA-256: `565D286CE1EB43AB1178E12F20A31D175701A126BA784DD9FCFE3B2924A70921`

The previous report is preserved unchanged.

## Executive Status

- PostgreSQL startup reliability: **GO for controlled startup; NO-GO for integrated regression completion**
- Synthetic-role permission handling: **PARTIAL GO**; permission lookup removed, one database-backed rerun was not attempted
- Database isolation safety: **PARTIAL GO**
- Offline regression validation: **GO**
- Integrated regression validation: **NO-GO**
- Isolated account deletion security: **NO-GO**
- Live account deletion: **NO-GO**
- Controlled physical Android testing: **NO-GO**
- Live Firebase: **NO-GO**
- Google Play: **NO-GO**
- Apple App Store: **NO-GO**

## Authorization and Execution Count

One fresh integrated run was authorized and one was executed.

- Run ID: `9f557a62-4f06-4f21-8a15-52fb3ec460e2`
- No second or repeated integrated run was started after the failure.

## Synthetic-Role Permission Correction

The earlier integrated run identified this server error:

`permission denied to examine data_directory`

Affected SQL:

- `current_setting('data_directory')`
- Previously issued through synthetic identity/cluster verification

Root cause:

- The synthetic application role was incorrectly asked to inspect a server setting protected by PostgreSQL privileges.

Correction:

- Removed `current_setting('data_directory')` from synthetic-role SQL.
- Admin-role cluster identity remains separate and uses loopback, database, role, port and superuser identity.
- Run-owned postmaster PID and exact run data directory establish external cluster ownership.
- Synthetic application roles remain non-superuser.
- `tarawa_synthetic_operator` retains `CREATEDB` only for its isolated auth test database workflow.
- `tarawa_deletion_operator` remains login-only and database-specific.
- No `pg_read_all_settings`, server filesystem privilege or synthetic superuser grant was added.

Verified correction tests:

- Synthetic identity no longer contains `data_directory` SQL.
- Synthetic role definitions contain no `SUPERUSER`.
- Synthetic role definitions contain no `pg_read_all_settings` grant.
- 51/51 correction and startup/watchdog/isolation tests passed before the authorized run.

## Authorized Integrated Run

Verified startup sequence:

- New owner-marked temp cluster created.
- PostgreSQL listened exclusively on `127.0.0.1:5433`.
- `initdb.exe` exited 0.
- Independent postmaster/listener readiness passed.
- `pg_ctl.exe` exited 0.
- Cluster startup completed.
- Auth database stage started.

Concrete failure:

- Schema stage `tarawa_auth_synthetic_test-schema` exited 1.
- Preserved log: `'"npm.cmd"' is not recognized as an internal or external command`.
- Root cause: Windows `runNpmScript()` wrapped `npm.cmd` through `cmd.exe` using shell-quoted executable text.

The correction:

- `runNpmScript()` now spawns `npm.cmd` directly on Windows with argument-array boundaries.
- A source-level test verifies that the shell-quoted `npm.cmd` pattern is absent.
- The correction passed 36/36 mock, startup and isolation tests.

The run did not reach migrations or database-backed account-deletion tests.

## Preserved Integrated Evidence

- Schema log SHA-256: `DC1999345D849B1760822E723B346E0ACBA938E6B014AA9B065DB9B8F72F2080`
- PostgreSQL log SHA-256: `5BEE1169261E741D376506D7BA67EB5688F9E0A304237BFDE35FB51264A2F135`
- Log locations:
  - `protected-backups/2026-12-27-db-isolation-hardening/integrated-run-9f557a62-4f06-4f21-8a15-52fb3ec460e2-tarawa_auth_synthetic_test-schema.log`
  - `protected-backups/2026-12-27-db-isolation-hardening/integrated-run-9f557a62-4f06-4f21-8a15-52fb3ec460e2-postgres.log`

The PostgreSQL log confirms loopback startup and ready state, followed by fast shutdown.

## Integrated Results

- Cluster startup: passed.
- Auth database setup: failed before migration/test execution.
- Database-backed account deletion: not executed.
- Advisory leases: not executed.
- Cross-instance concurrency: not executed.
- Retry and interrupted recovery: not executed.
- Authentication/session revocation database tests: not executed.
- Migration/rollback database tests: not executed.
- Utah and Betio database-browser workflows: not executed in this run.

This report does not claim database-backed functionality beyond the startup evidence.

## Offline Regression Validation

- Complete offline suite: 278 tests, 272 passed, 0 failed, 6 skipped.
- Correction-specific suite: 51/51 passed before the run.
- Final npm/startup/isolation suite: 36/36 passed after the Windows invocation correction.
- Lint: passed.
- Production web build: passed.
- Offline-synthetic web build: passed.

The 6 remaining skipped tests are database-gated and require a successful integrated cluster and migration stage:

- 1 isolated project-scoped Firebase/authentication migration suite.
- 4 rehearsal database tests.
- 1 isolated PostgreSQL account-deletion saga suite.

## Cleanup Evidence

- Run temp directory removed.
- Runner lock removed.
- Port 5433 listener closed.
- Port 5432 remained listening and separate.
- Original PostgreSQL service was not stopped or modified.
- No synthetic temp directories remain.
- No runner lock remains.

## Security and APK Preservation

Preserved APK SHA-256:

- `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`

Security confirmations:

- Live account deletion gate remains `const liveDeletionEnabled: boolean = false`.
- No original database connection was attempted.
- No original database records were accessed or modified.
- No live Firebase operation occurred.
- No ADB operation occurred.
- No physical Android device operation occurred.
- No APK rebuild, replacement or installation occurred.

## Files Modified

- `scripts/run-isolated-regression.mjs`
- `tests/isolatedRunnerSafety.test.mjs`
- `tests/postgresStartupMock.test.mjs`
- `tests/androidSyntheticTestSafety.test.mjs`
- `scripts/postgres-startup-smoke.mjs`
- `package.json`

## Current Source Hashes

- Runner: `C05CFA9D9F382243D1B7F9CEF92071C960D1101973746F07FDACBE0C39CA0F29`
- Startup smoke: `5739B5EBAE2F8A644260FCF7B9C10472923FF99955D9F3F1C5F465ADE76A66F7`
- Runner safety tests: `4C669C3CAA5B8385B7A46683079F140A1E229C4D869A955D05F4B11689AED67F`
- PostgreSQL mock tests: `DC2B0556576C9543746A0C6F79BD90E1360404DDB40C52DD18904D30033FEDC1`
- Android watchdog tests: `1ECBE6E04C5AAC13A250B8D411CB769C3320A416807CEEBDFFB3FBF8AE657A52`
- Package manifest: `4704EA845FA69D227132C006996CB67DEC9322E266653536D7B1F09BAC1173B3`

## Remaining Risks and Blockers

- The authorized integrated run stopped at the schema subprocess before migrations or database tests.
- The direct Windows npm correction has mock validation but no successful database-backed rerun.
- Shutdown cleanup still showed a subprocess timeout in the failed run, although 5433 closed and temp resources were removed.
- Six database-gated tests remain unexecuted.
- Live Firebase and live account deletion remain unvalidated and blocked.
- Android device and publication readiness remain NO-GO.

## GO/NO-GO Matrix

| Area | Recommendation |
|---|---|
| PostgreSQL startup reliability | GO for startup smoke; NO-GO for full integrated completion |
| Synthetic-role permission handling | PARTIAL GO |
| Database isolation safety | PARTIAL GO |
| Offline regression validation | GO |
| Integrated regression validation | NO-GO |
| Isolated account deletion security | NO-GO |
| Live account deletion | NO-GO |
| Controlled physical Android testing | NO-GO |
| Live Firebase integration | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

No automatic repeated integrated run was performed after the authorized failure.
