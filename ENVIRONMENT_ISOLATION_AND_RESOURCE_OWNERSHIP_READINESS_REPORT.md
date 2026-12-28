# Environment Isolation and Resource Ownership Readiness Report

Date: 2026-12-28

## Previous Milestone

- Previous report: `WINDOWS_SUBPROCESS_AND_INTEGRATED_VALIDATION_REPORT.md`
- Previous report SHA-256: `2B1C989F94C17AEA60CBC3756048B6885F0C09A04AFAE6957FD9F75D4B6770DF`

The previous report is preserved unchanged.

## Executive Status

- Environment isolation safety: GO for subprocess construction and variable blanking.
- Temporary resource ownership: NO-GO for the one remaining markerless directory.
- Cleanup completeness: NO-GO; one directory remains preserved pending conclusive ownership evidence.
- Offline regression validation: GO.
- Integrated regression validation: NO-GO; ownership ambiguity is a hard stop.
- Isolated account deletion: NO-GO.
- Live account deletion: NO-GO.
- Physical Android: NO-GO.
- Live Firebase: NO-GO.
- Google Play: NO-GO.
- Apple App Store: NO-GO.

## Inherited Environment Investigation

Database-related variable presence was checked only for names and scopes. No values or credentials were printed.

- `DATABASE_URL`: absent from Process, User and Machine scopes.
- `DEVELOPMENT_TEST_DATABASE_URL`: absent from Process, User and Machine scopes.
- `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`: absent from all scopes.
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`: absent from all scopes.
- `TARAWA_DATABASE_MODE`, `TARAWA_DATABASE_RUN_ID`: absent from persistent scopes.

The remaining source origin is `.env`, not persistent Windows or VS Code configuration. The repository `.env` contains primary and development database variables, while Windows process/user/machine scopes contained no database variables. PowerShell profiles and VS Code launch settings showed no matching database variable declarations.

The prior integrated failure was caused by dotenv-loaded `DEVELOPMENT_TEST_DATABASE_URL` entering the Drizzle child environment. This value was present in the process through `.env` loading, not in the persistent Windows environment.

## Environment Isolation Remediation

Synthetic child environments now explicitly blank:

- `DATABASE_URL`
- `TARAWA_ISOLATED_DATABASE_URL`
- `DEVELOPMENT_TEST_DATABASE_URL`
- `SQL_HOST`
- `SQL_PORT`
- `SQL_USER`
- `SQL_PASSWORD`
- `SQL_DB_NAME`
- `SQL_ADMIN_USER`
- `SQL_ADMIN_PASSWORD`

Approved synthetic URLs are restored only after isolation validation. Child environments retain only allowlisted Windows runtime variables plus explicit synthetic markers.

The centralized validator rejects:

- Missing synthetic mode.
- Invalid run ID.
- Non-loopback host.
- Port 5432.
- Reserved or original database names.
- Database URL mismatch.
- Disallowed database or role pair.
- Missing cluster run directory identity.
- Any nonempty forbidden cloud/database fallback key.

## Windows Subprocess Environment Verification

Actual Windows smoke testing verified:

- Node executable invocation.
- npm CLI invocation.
- Local synthetic script invocation.
- Arguments containing spaces.
- Working directories containing spaces.
- Synthetic environment propagation.
- stdout/stderr capture.
- Exit-code capture.
- Timeout behavior.

No network operation, database migration or application startup occurred during the subprocess smoke.

## Markerless Directory Investigation

Remaining canonical path:

`C:\Users\tebak\AppData\Local\Temp\TarawaRideSynthetic-2aaad794-a2d8-4fc2-a357-e2b523600ced`

Verified findings:

- Creation time: 2026-12-28 00:19:25 UTC.
- No reparse point.
- Owner/user ACL is restricted to system, administrators and the current user context.
- No active process references the directory.
- No `postmaster.pid` exists.
- No 5433 listener exists.
- `.tarawa-synthetic-run` is missing.
- `ownership.json` is missing.
- A directory and PostgreSQL log remain, indicating interrupted or partial cleanup.

The directory name and timestamp correlate with the prior run ID, but name and location alone are insufficient to prove exclusive ownership. No independent complete ownership record exists, and no retrospective marker was created.

Result: cleanup was not performed and the directory remains preserved.

## Ownership Protocol Remediation

The runner now creates an ownership manifest before cluster resources:

- Schema: `tarawa-synthetic-resource-v1`
- Run identifier.
- Canonical root path.
- Creation UTC timestamp.
- Matching `.tarawa-synthetic-run` marker.

Cleanup now verifies:

- Canonical temp parent.
- Expected run-directory basename.
- Normal directory type.
- Matching manifest and marker.
- Matching run ID and canonical root.
- Exact data-directory path before cluster shutdown.

Missing manifest, marker, mismatched marker or reparse-point ambiguity rejects cleanup.

## Safety Test Results

Focused environment/ownership suite: 41/41 passed.

Added verification covers:

- Missing ownership marker.
- Mismatched ownership marker.
- Manifest and marker recovery.
- Reparse/ambiguity rejection.
- Explicit inherited database fallback blanking.
- Windows npm invocation.
- Synthetic role least privilege.

## Offline Regression Results

Complete offline suite: 284 tests, 278 passed, 0 failed, 6 skipped.

Six database-gated skips remain:

- 1 isolated project-scoped Firebase/authentication migration suite.
- 4 rehearsal database tests.
- 1 isolated PostgreSQL account-deletion saga suite.

## Build and Lint Results

- TypeScript lint: passed.
- Production web build: passed.
- Offline-synthetic web build: passed.
- Android build: not run.

## Integrated Execution Decision

No integrated rerun was started.

The hard stop remains in effect because:

- The markerless directory is unresolved.
- Ownership cannot be conclusively established.
- Cleanup completeness is not verified.
- The authorization requires existing temp ownership and cleanup to pass before integrated execution.

## Security and APK Preservation

- Existing APK SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`
- Live account deletion remains disabled behind HTTP 503.
- Original PostgreSQL remains running on 5432 and was not stopped or modified.
- No original database connection was attempted.
- No original database records were accessed or modified.
- No live Firebase operation occurred.
- No ADB or physical Android operation occurred.
- No APK modification occurred.

## Files Modified

- `scripts/run-isolated-regression.mjs`
- `tests/isolatedRunnerSafety.test.mjs`
- `tests/postgresStartupMock.test.mjs`

## Final Source Hashes

- Runner: `D8273F682FEFD0BF6CF2CF06D71A2A7E2D3D69BD3BFDFCF40146342E765DA723`
- Windows subprocess smoke: `910D5686ABB337731D898F81C792D8D509F5E1772E6E5C8AEE659817FFF0AED1`
- Auth schema smoke: `97B8AEB3901BA486F7B768F6E7228C43C7FD907E9AF97C12AA0CDF089B53FECD`
- Runner safety tests: `CD8DBB0E37BDC4CB050E6AEE73876DF59154F97B48CD0B3677B90F9A077BAF2C`
- PostgreSQL startup tests: `14C42864D16A6AA4473C13FAE7F40BF1C353642DC900E5032616E00A3D330FFB`
- Package manifest: `506E6FDBAB5BDAC74B7807EE6463E23980276A98A72CA0C17043E8EF38D98E05`

## GO/NO-GO Matrix

| Area | Recommendation |
|---|---|
| Environment isolation safety | GO |
| Temporary resource ownership | NO-GO while markerless directory remains unresolved |
| Cleanup completeness | NO-GO |
| Offline regression validation | GO |
| Integrated regression validation | NO-GO |
| Isolated account deletion security | NO-GO |
| Live account deletion | NO-GO |
| Physical Android testing | NO-GO |
| Live Firebase integration | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

## Remaining Blockers

- Markerless synthetic temp directory remains preserved because ownership cannot be conclusively established.
- Integrated database-backed account deletion remains unexecuted.
- Live Firebase and live account deletion remain intentionally blocked.
