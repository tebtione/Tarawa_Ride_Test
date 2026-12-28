# Final Qualified Synthetic Integrated Regression Report

## Verdict

**NO-GO for complete integrated acceptance.** One fresh integrated run was executed as authorized. It initialized PostgreSQL and ran the complete test inventory, but finished with 359 passed and 1 failed assertion. The runner and test process both exited 1. No second run was executed.

## Integrated Run

- Run ID: `fbc94cec-45df-4c2d-94e5-7d3bfabb406c`
- Runner start: 2026-12-28T07:16:24.129Z
- Test process start: 2026-12-28T07:19:00.288Z
- Test process elapsed: 396803 ms
- Test process exit: 1
- Runner exit: 1
- Test totals: 360 total, 359 passed, 1 failed, 0 cancelled, 0 skipped
- PostgreSQL stop request: exit 0, elapsed 105 ms
- PostgreSQL shutdown: 858 ms
- Cleanup: 2873 ms
- PostgreSQL PID: 13372
- Shutdown observations: PID file missing, listener closed, process gone
- 5433: closed after cleanup
- Runner lock: absent after cleanup
- Independent workspace: absent after cleanup

## Initialization and Schema

The run reached test execution, confirming that initdb, PostgreSQL startup, database setup, and at least the four schema stages were not blocked by initdb timeout. Exact separate initdb and schema durations were not independently retained in lifecycle evidence, so they are not asserted here.

The earlier independent initdb qualification remains valid: 49387.3674 ms, exit 0, 70612.6326 ms deadline margin.

## Database-Gated and Security Results

The isolated PostgreSQL account-deletion saga passed 11 subtests and the parent saga passed. Provider qualification recorded:

- After timeout: 1 revoke, 1 delete, 1 simulated effect, job `retry`, lease not owned, session revoked.
- After restart: 2 revoke, 2 delete, 1 simulated effect, job `completed`, lease not owned, persisted provider result, session revoked, retention verified.

Pool teardown recorded before `total=2, idle=2, waiting=0` and after `total=0, idle=0, waiting=0`, elapsed 0 ms.

The single integrated failure was:

- Test: `owned cleanup failure preserves evidence and permits only verified workspace removal`
- File: `tests/evidenceRetention.unit.test.mjs`
- Failure: `EEXIST` because the test attempted to create the already-held main runner lock at `.tarawa-independent-synthetic/runner.lock`
- The failure is a test-runner lock collision, not a database assertion, provider failure, or shutdown failure.

## Exact Structured Test Evidence

The suite reported 360 tests in the final structured summary:

- 359 passed
- 1 failed
- 0 cancelled
- 0 skipped
- 0 todo
- Duration 393070.1764 ms

There was no `test:summary` for a skipped database-gated suite. The structured output retained separate passing summaries and one test failure.

## Evidence Files

Run evidence directory: `.tarawa-run-evidence/fbc94cec-45df-4c2d-94e5-7d3bfabb406c`

SHA-256:

- `console.log`: `8DE2F5CB046052381E4D45D3C9B817590268DFE733AA6BE6BBE583C879C0B4CD`
- `lifecycle.jsonl`: `CF8A88C15585B4F2D2277772DE8302315566659B1AC672ABF80713D07B3B272D`
- `process-output.jsonl`: `3EECD202B8BE8FC1273379932C67741D3A2FB841B576D12FF9DE802FC4FD51F0`
- `tests.jsonl`: `7543C268D2D6C72BCFF48E3F2EBEFDEC0434B5EE0103CA02D817CF51DECF824E`

## Cleanup and Security

- PostgreSQL 5433 listener: closed
- Original PostgreSQL 5432 listener: original service only
- Original `postgresql-x64-19`: running PID 3924
- Runner lock: absent
- Independent synthetic workspace: absent
- No run-owned initdb, pg_ctl, postgres, or Node process remained
- Legacy markerless directory: present and unmarked
- Existing APK SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`

No original database connection, live Firebase operation, credential acquisition, real account, payment, deletion, ADB, physical-device, APK modification, deployment, or publication occurred.

## Readiness Recommendations

| Area | Recommendation |
| --- | --- |
| 1. PostgreSQL initialization reliability | GO for the run's successful startup; historical initdb timeout remains separated |
| 2. Windows subprocess reliability | LIMITED GO: initdb/startup/shutdown worked, one runner-lock test collision remains |
| 3. Complete synthetic integrated regression | NO-GO: 359 passed, 1 failed |
| 4. Isolated account deletion security | LIMITED GO: account-deletion saga passed, complete suite not green |
| 5. Provider recovery and concurrency reliability | LIMITED GO: provider and stale-worker evidence passed; suite remained red |
| 6. Utah County synthetic ride functionality | LIMITED GO: suite executed, but overall suite was red |
| 7. Kiribati synthetic ride functionality | LIMITED GO: suite executed, but overall suite was red |
| 8. Updated Android APK preparation | NO-GO pending suite green and separate approval |
| 9. Controlled physical Android testing | NO-GO |
| 10. Live Firebase integration | NO-GO |
| 11. Live account deletion | NO-GO |
| 12. Google Play internal testing | NO-GO |
| 13. Apple App Store publication | NO-GO |

No second run or source remediation was performed under this authorization.
