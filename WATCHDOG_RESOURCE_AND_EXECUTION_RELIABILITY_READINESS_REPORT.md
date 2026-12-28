# Watchdog Resource and Execution Reliability Readiness Report

## Baseline and Outcome

- Previous report: `RUNNER_SHUTDOWN_CONCURRENCY_AND_TEST_EVIDENCE_READINESS_REPORT.md`.
- Previous report SHA-256, verified unchanged: `9A168095D1530E8E1BAE99AB24EC36D758E34FD47942DC5496598C8E03965976`.
- One complete serial offline validation passed: 308 reported tests, 302 passed, 0 failed, 6 skipped, 0 cancelled; test-process and offline-runner exit codes 0.
- One targeted isolated database validation failed: 13 reported tests, 11 passed, 2 failed, 0 skipped, 0 cancelled; test-process and runner exit codes 1. The two failures were one leaf assertion and its enclosing parent, not two independent leaf failures.
- The targeted test stage did not time out. PostgreSQL eventually shut down cleanly, but independent shutdown verification exceeded its 120000 ms bound and automatic cleanup failed. Ownership-verified manual cleanup subsequently succeeded.
- No complete database-backed integrated regression was run and no failed or timed-out session was automatically repeated.

## Original Watchdog Failure

The previous full offline run failed `independent watchdog force-stops only the synthetic package at a short mocked deadline` at `tests/androidSyntheticTestSafety.test.mjs:152` in that revision. It ran for 120201.8638 ms and reported `Timed out waiting for watchdog state.` The fixture's mock action deadline was 15 seconds; it waited up to 120000 ms for state `ACTION_DEADLINE_STOPPED`.

Expected: the mock watchdog reports verified synthetic-only cleanup after its action deadline, then finishes cleanly. Actual: readiness and initial `RUNNING` state were observed, but the expected action-deadline state was not observed before the test wait expired. The failure occurred during the state-transition wait, before all test assertions completed; it was not a demonstrated output-stream or teardown timeout. The subprocess was spawned by the test and used `stdio: 'ignore'`, so its output, error stream, exact PID, exit status, and final state were not retained. The test removed the fixture directory during teardown. The preceding test in the same file exercised process identity; later tests continued, including the supervisor-finish and cleanup-retry fixtures. The original complete run used the default Node test-file concurrency; its exact simultaneous worker count and resource readings were not retained.

The cause remains unconfirmed. A watchdog defect, fixture interaction, process failure, deadline/state race, disk or resource contention, and other causes cannot be distinguished from the retained evidence. There is no basis to attribute the failure specifically to insufficient RAM or to claim the original defect is resolved.

## Investigation and Remediation

- The exact failed test was run once in isolation and passed in 15861.553 ms, with 1 passed and 0 failed. A single pass does not resolve the historical failure.
- The fixture helper now reports sanitized terminal state and child exit information promptly instead of waiting blindly for the full state deadline. New tests cover an exited child, terminal failure state, and an actual Windows subprocess exit code.
- A separate fixture teardown race was corrected: the owned mock watchdog is now awaited with a bounded termination check before its directory is removed, and the success path asserts child exit code 0. This race was established from the old teardown code, but it is not shown to be the cause of the earlier state-wait failure. Production watchdog logic and security deadlines were not changed.
- Added opt-in `npm run test:offline:serial`, which uses one test file at a time, forces all three database-backed test selectors off, removes inherited credential/database settings from its child environment, and retains structured test and lifecycle evidence. It does not change application concurrency or disable within-test concurrent workers. The profile is a precaution for a four-logical-processor, 7.69 GiB host, not evidence that parallelism caused the historical failure. The default `npm test` behavior is unchanged.
- Focused serial validation passed 89/89, including mock watchdog, isolation, ownership, subprocess, reporter, and security checks. The complete serial offline run also passed. The focused run's separate resource sampler did not observe Node processes, so those samples cannot be correlated to that test run.

## Windows Resources

Read-only baseline: Windows 11 Home; Intel Core i5-4590; 4 cores and 4 logical processors; Node v26.15.0 reports 4 available processors. Usable physical RAM was 7.69 GiB, with 2.17 GiB free at the baseline snapshot. Commit was 9.98 GiB of a 12.95 GiB limit. The existing pagefile had 5385 MiB allocated, 809 MiB current use, and 1043 MiB peak use. The system drive had 200.72 GiB free. No Windows, pagefile, BIOS, antivirus, or service configuration was changed.

During the isolated watchdog reproduction, available memory ranged from 1758 to 2115 MiB, total CPU from 7.39% to 20.19%, and paging was intermittent. The sampling arrangement did not reliably capture Node process metrics during that reproduction.

During the complete serial offline run, 18 bounded samples showed available memory 2700-2983 MiB, commit 8.71-8.94 GiB, total CPU 9.2%-48%, maximum pages input 950.1/sec, pages output 0/sec, and maximum disk queue 3.50. Three or four Node processes were observed despite one test file at a time, because the runner and tests spawn child processes. Node-specific CPU and working-set columns were truncated in that output and are not claimed for this run.

During the early portion of targeted database validation, 55 samples showed available memory 2403-2864 MiB, maximum commit 9.22 GiB, pages input 570.2/sec, pages output 0/sec, disk queue 13.73, total CPU 82.8%, up to four Node processes, aggregate Node CPU 95%, and aggregate Node private working set 119.1 MiB. The sampler itself adds overhead and does not cover every phase. These observations show variable I/O and CPU activity, not a proven causal link to the historical watchdog failure or the database assertion.

## Files and Evidence

Existing changes were preserved. Hash-verified pre-edit backups of the watchdog test and package configuration are in `protected-backups/2026-12-27-db-isolation-hardening/` with suffixes `before-watchdog-diagnostics-stage.bak` and `before-resource-profile-stage.bak`.

| File | Original SHA-256 | Updated SHA-256 |
| --- | --- | --- |
| `tests/androidSyntheticTestSafety.test.mjs` | `D066FDC06ED0BD1A0CFBDD08523A12BEBC1C0892FBB87E44CDAE897A8B530786` | `C8BFD3CEB662D93A0167D951670DA724DB8175B80E519F2192E50779ADE3E0D7` |
| `package.json` | `506E6FDBAB5BDAC74B7807EE6463E23980276A98A72CA0C17043E8EF38D98E05` | `8F40F9ABC88095CA2AF1EB23DC3C0850BAC0C2E9C11F97151BE6B98151B7C36E` |
| `scripts/run-offline-regression.mjs` | New | `939B2BECF3E02A8C20D56348CEB3E64CC05010C53222C2F627D245A52297C276` |
| `tests/offlineExecutionProfile.test.mjs` | New | `CD8DB5B86A4C90CA9C690623EE3DBF9DBFAAAEED0ACF9D745BB06D9594DD1596` |

Structured focused evidence is under `.tarawa-run-evidence/73319a79-5594-4ce1-8497-eb2aa26a4d73/`; complete offline evidence is under `.tarawa-run-evidence/2fd677cd-f0dd-48f3-8ed9-5f01d022b3fe/`; targeted database test and lifecycle evidence is under `.tarawa-run-evidence/a0a4f83e-6132-418f-b26f-4acdab63eab7/`. Sanitized targeted assertion and shutdown evidence is retained in `protected-backups/2026-12-27-db-isolation-hardening/targeted-a0a4f83e-sanitized.md`, SHA-256 `88EA3217A68284FC85EB6C820C1A8DC11810E542BBD5D65A56389EBEC48AABB7`.

## Validation Results

The complete offline serial run `2fd677cd-f0dd-48f3-8ed9-5f01d022b3fe` lasted 99922.9459 ms. Its watchdog test passed in 15436.6892 ms; the test process and offline runner both exited 0. Structured records include parent/child IDs, outcomes, and six skipped database-dependent cases: the deletion parent, isolated authentication parent, rehearsal port restriction, new-passenger provisioning, existing-email provisioning, and transactional identity approval. Those cases require an explicitly configured isolated synthetic database; skipped parent tests contain additional unexecuted subtests.

TypeScript/lint passed. Production web and offline synthetic web builds passed, with large-chunk warnings. The marker `synthetic-offline-driver` was absent from production JavaScript and present in synthetic JavaScript; this limited marker check is not a complete security audit. Temporary web outputs were removed. No Android build ran.

The targeted database run `a0a4f83e-6132-418f-b26f-4acdab63eab7` used a fresh run-owned workspace, lock, synthetic cluster, dedicated credentials, restricted roles, and loopback port 5433. It ran only the account-deletion parent and related subtests. The real authentication middleware test, stale-worker ownership test, and synchronized two-worker test passed. The earlier unexplained concurrent-worker failure is not established as resolved by this pass.

The failed leaf was `mocked provider timeout retries after restart and preserves audit/financial records` at `tests/accountDeletionDatabase.test.mjs:388`; at line 451, expected mock delete count 2 and revoke count 2, actual delete count 1 and revoke count 2. Its enclosing parent failed with `subtestsFailed`. Test-process exit was 1 after 45601.7184 ms; runner exit was 1. The root cause of this repeated provider-call mismatch remains unconfirmed. No application concurrency implementation or assertion was changed, and no retry was run.

The stop request exited 0, but the runner could not verify shutdown within 120000 ms. PostgreSQL logged a fast-shutdown checkpoint lasting 121.523 seconds, including 119.625 seconds of sync, then reported `database system is shut down`. The cause of slow sync is unconfirmed. Direct proof that every client and pool closed was not retained; successful test-process termination alone does not establish that property.

## Cleanup and Security

After saving sanitized evidence, the targeted run's manifest, marker, lock owner, recorded runner/postmaster/checkpoint PIDs, absent PID file, and closed isolated port were verified. Only that run-owned workspace and lock were removed. Final checks: 5433 listener count 0; independent workspaces 0; runner locks absent; no recorded run-owned process remained. Shared runner infrastructure was preserved.

The original `postgresql-x64-19` service remained running with service PID 3924. No connection to port 5432 was intentionally attempted and no original records were intentionally accessed; no independent packet capture was collected. The legacy markerless directory remained present without the synthetic marker, but a full before/after content hash was not collected. The existing APK SHA-256 remained `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.

No live Firebase operation, real deletion, ADB operation, physical-device operation, APK modification, deployment, or publication occurred. The live account-deletion gate remains disabled in source and returns HTTP 503 after request validation. No original `.env` file or persistent Windows environment or configuration was changed.

## Readiness

| Area | Recommendation |
| --- | --- |
| Watchdog reliability | NO-GO for historical resolution; isolated and serial runs passed, original cause unknown |
| Windows subprocess reliability | LIMITED GO for tested harmless subprocess and exit cases |
| Resource-aware test execution | LIMITED GO for explicit serial offline profile; no claim that contention caused the original failure |
| Complete offline regression | GO for tested offline scope; six database-dependent skips |
| Concurrent worker reliability | NO-GO for historical resolution; deterministic targeted scenario passed but original failure remains unexplained |
| Database connection teardown | NO-GO; explicit per-client and pool closure not independently evidenced |
| PostgreSQL shutdown reliability | NO-GO; clean shutdown occurred only after the verification deadline |
| Targeted database-backed validation | NO-GO; one leaf assertion and its parent failed, runner exit 1 |
| Fresh complete integrated regression | NO-GO until the provider-call mismatch and bounded shutdown failure are addressed; explicit approval required |
| Isolated account deletion security | NO-GO |
| Live account deletion | NO-GO; HTTP 503 gate remains active |
| Controlled physical Android device testing | NO-GO |
| Live Firebase integration | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

No further remediation or execution was performed after the targeted database failure. Further investigation or another database session requires explicit approval.
