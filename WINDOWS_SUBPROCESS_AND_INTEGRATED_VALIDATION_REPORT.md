# Windows Subprocess and Integrated Validation Report

Date: 2026-12-28

## Previous Milestone

- Previous report: `FINAL_ISOLATED_INTEGRATED_REGRESSION_READINESS_REPORT.md`
- Previous report SHA-256: `1F0C1CBAFFEE63F1E6E8C94BC3D2CE1E18B951AE9D7CDBE988538CFC95D611CB`

The previous report is preserved unchanged.

## Executive Status

- Windows subprocess reliability: GO for Node/npm-cli/local-script invocation and timeout handling.
- PostgreSQL startup reliability: GO in smoke and integrated startup stages.
- Authentication schema setup: GO in isolated schema smoke; not completed in the single authorized integrated rerun.
- Database isolation safety: PARTIAL GO.
- Offline regression validation: GO, 273 passed, 0 failed, 6 skipped.
- Integrated regression validation: NO-GO after a synthetic fallback configuration rejection.
- Isolated account deletion: NO-GO.
- Live account deletion: NO-GO.
- Physical Android: NO-GO.
- Live Firebase: NO-GO.
- Google Play: NO-GO.
- Apple App Store: NO-GO.

## Confirmed Windows Subprocess Failure

The original authentication schema failure was:

```text
'"npm.cmd"' is not recognized as an internal or external command
```

The runner constructed a Windows command line around `npm.cmd` with shell quoting. The failure was therefore an executable invocation defect, not a database startup or authentication schema defect.

Correction:

- On Windows, invoke the verified Node executable directly.
- Invoke the installed npm CLI at `node_modules/npm/bin/npm-cli.js`.
- Pass npm arguments as an array without shell quoting.
- Preserve working directory and synthetic environment.
- Use the same `runCommand()` implementation for npm, Node, initdb, pg_ctl and application scripts.

## Actual Windows Subprocess Smoke

A real Windows smoke run passed for:

- Node executable invocation.
- npm CLI version invocation.
- A harmless local synthetic script.
- Arguments containing spaces.
- A working directory containing spaces.
- Synthetic environment propagation.
- Exit-code capture.
- stdout/stderr capture.
- Timeout and SIGTERM handling.

The smoke created a uniquely named temp workspace and removed it. It did not run npm install, npx, network operations, database migrations or application startup.

## Offline and Mock Validation

- Combined mock/safety suite: 36/36 passed.
- Negative database isolation tests: passed.
- Watchdog test file: 16/16 passed.
- Complete offline suite: 279 tests, 273 passed, 0 failed, 6 skipped.
- TypeScript lint: passed.
- Production web build: passed.
- Offline-synthetic web build: passed.

The 6 skipped tests remain database-gated:

- 1 isolated project-scoped Firebase/authentication migration suite.
- 4 rehearsal database tests.
- 1 isolated PostgreSQL account-deletion saga suite.

## Authentication Schema Smoke

A separate auth schema smoke passed:

- Run ID: `4ba1c904-3f49-4ce7-a81f-d707450e66c3`
- PostgreSQL 5433 loopback startup and readiness passed.
- Synthetic restricted app role was non-superuser.
- npm-cli.js executed `db:push` successfully.
- `public.users` and `public.user_credentials` were verified.
- 5433 closed and run temp resources were removed.

## Integrated Run Result

One authorized integrated run was executed:

- Run ID: `2aaad794-a2d8-4fc2-a357-e2b523600ced`
- `initdb.exe` and PostgreSQL startup passed.
- Independent readiness passed.
- Cluster startup and synthetic role/database setup passed.
- Authentication schema child process started.
- Drizzle rejected `DEVELOPMENT_TEST_DATABASE_URL` because it was still present in isolated synthetic child environment state.

Exact schema log error:

```text
Synthetic database isolation rejected configuration:
DEVELOPMENT_TEST_DATABASE_URL must be empty in isolated test mode.
```

Root-cause correction:

- Synthetic child environments now explicitly set `DEVELOPMENT_TEST_DATABASE_URL`, `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER` and `SQL_ADMIN_PASSWORD` to empty values.
- Both child-environment builders use the same explicit blanking behavior.
- A source-level test verifies the forbidden fallback keys are blanked and synthetic roles receive no superuser or `pg_read_all_settings` privilege.

No automatic integrated rerun occurred after this failure.

## Cleanup State

- 5433 listener: closed.
- 5432 original PostgreSQL: still running and untouched.
- No active run-owned postmaster or 5433 listener was found.
- One markerless temporary directory remains:
  `C:\Users\tebak\AppData\Local\Temp\TarawaRideSynthetic-2aaad794-a2d8-4fc2-a357-e2b523600ced`
- Its ownership marker is missing and no postmaster PID file or 5433 listener remains.
- It was not removed because ownership could no longer be proved unambiguously.
- Runner lock directory: none.

This is a cleanup NO-GO for complete resource ownership verification.

## Security and APK Preservation

- Existing APK SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`
- Live account deletion remains disabled behind HTTP 503.
- No original database connection or query was attempted.
- No original database data was accessed or modified.
- No live Firebase operation occurred.
- No ADB or physical-device operation occurred.
- No APK modification occurred.

## Files Modified

- `scripts/run-isolated-regression.mjs`
- `scripts/windows-subprocess-smoke.mjs`
- `scripts/auth-schema-smoke.mjs`
- `tests/isolatedRunnerSafety.test.mjs`
- `tests/postgresStartupMock.test.mjs`
- `tests/androidSyntheticTestSafety.test.mjs`
- `package.json`

## Source Hashes

- Runner: `66CDF075B23A16451A51FCDAFEC965FEFD629D36B976D25E3B940DC0D91E95D4`
- Windows subprocess smoke: `910D5686ABB337731D898F81C792D8D509F5E1772E6E5C8AEE659817FFF0AED1`
- Auth schema smoke: `97B8AEB3901BA486F7B768F6E7228C43C7FD907E9AF97C12AA0CDF089B53FECD`
- Runner safety tests: `ADCE3E31C3303BF2B1D2FD5AE56EEE5E0A7DBC2048E0362B6FA0A4C92D65D65D`
- PostgreSQL startup tests: `14C42864D16A6AA4473C13FAE7F40BF1C353642DC900E5032616E00A3D330FFB`
- Package manifest: `506E6FDBAB5BDAC74B7807EE6463E23980276A98A72CA0C17043E8EF38D98E05`

## GO/NO-GO Matrix

| Area | Recommendation |
|---|---|
| Windows subprocess reliability | GO |
| PostgreSQL startup reliability | GO |
| Authentication schema setup | GO in isolated smoke; no integrated completion |
| Database isolation safety | PARTIAL GO |
| Offline regression validation | GO |
| Integrated regression validation | NO-GO |
| Isolated account deletion security | NO-GO |
| Live account deletion | NO-GO |
| Controlled physical Android testing | NO-GO |
| Live Firebase integration | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

## Remaining Blockers

- One markerless temp directory remains and cannot be safely removed without fresh ownership evidence.
- The integrated run stopped at inherited synthetic environment configuration.
- Explicit fallback blanking is corrected, but another integrated run has not been authorized or executed.
- Database-backed account deletion and all six database-gated tests remain unexecuted.
