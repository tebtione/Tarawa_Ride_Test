# Database-Backed Integrated Security Validation Report

Date: 2026-12-28

## Result

- Run ID: `1caf251a-0df4-42ce-9371-ee261fc92b95`
- Outcome: FAILED in the database-backed integrated test stage
- Integrated tests: 311 total, 308 passed, 3 failed, 0 skipped
- Integrated stage exit code: 1
- Cleanup completed successfully after the test failure
- No source remediation or rerun was performed

## Startup and Schema Verification

The run passed:

- Independent project-local workspace acquisition
- `initdb.exe` initialization with exit code 0
- Independent loopback PostgreSQL readiness on `127.0.0.1:5433`
- `pg_ctl.exe` startup and readiness verification
- `tarawa_auth_synthetic_test` schema setup
- `tarawa_ride_rehearsal_test` schema setup
- `tarawa_account_deletion_synthetic_test` schema setup
- `tarawa_deletion_rollback_test` schema setup

The run did not connect to port 5432 or the original database name.

## Integrated Test Failures

Two failures were individually identified in the terminal output:

1. `real auth middleware rejects a custom session after deletion is requested`
	- Source: `tests/accountDeletionDatabase.test.mjs:195`
	- Duration: 9954.7188 ms
	- Error: `Synthetic database isolation rejected configuration: DATABASE_URL differs from the approved isolated URL.`
	- Failure occurred while importing `src/middleware/auth.ts` after the test changed `DATABASE_URL`.

2. `two separate worker processes claim one job and call only the mocked provider`
	- Source: `tests/accountDeletionDatabase.test.mjs:482`
	- Duration: 10824.1973 ms
	- Error: `Synthetic deletion child exited with 1: Synthetic account deletion child failed.`
	- Failure occurred in the two-child account-deletion worker test.

The Node test summary reported 3 failures, but the captured terminal output named only these two test failures. No third test name or assertion was emitted in the captured failure block. It is therefore reported as an unnamed third failure rather than inferred or assigned.

## Isolation and Cleanup Verification

Verified after exit:

- PostgreSQL listener count on 5433: 0
- Project-local independent workspaces: 0
- Independent runner lock: absent
- Temporary legacy runner locks: 0
- PostgreSQL port 5432 was not modified or used
- Legacy markerless directory remains present
- No synthetic marker was created in the legacy directory
- No live Firebase, ADB, physical-device, or account-deletion operation occurred

## Security and App State

- Live account deletion remains disabled behind HTTP 503
- Live Firebase activation remains disallowed
- No real account data was accessed or modified
- No APK modification occurred
- No Google Play or Apple App Store action occurred

## GO/NO-GO

- Independent database isolation: GO for startup, schema setup, and cleanup
- Synthetic PostgreSQL startup: GO
- Authentication/schema setup: GO
- Database-backed integrated suite: NO-GO
- Synthetic account-deletion workflow: NO-GO until the three-failure set is explained and corrected
- Live account deletion: NO-GO
- Live Firebase: NO-GO
- Android or physical-device testing: NO-GO
- Google Play: NO-GO
- Apple App Store: NO-GO

## Disposition

This run conclusively ended in failure. Per the authorized stop condition, no remediation and no rerun was performed. The next action requires explicit approval for a narrowly scoped failure investigation and a later new run ID.
