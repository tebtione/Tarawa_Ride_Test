# Runner Shutdown, Concurrency, and Test Evidence Readiness Report

## Baseline and Disposition

- Previous report: `THREE_INTEGRATED_FAILURES_ROOT_CAUSE_AND_REMEDIATION_REPORT.md`.
- Previous report SHA-256, verified unchanged: `BC19F2DD125CBF1DC1FBE1A7CE3C0047D73813BA7262864D8CDB19AEE2E20649`.
- Original complete integrated run: `1caf251a-0df4-42ce-9371-ee261fc92b95`, with 308 passes and 3 reported failures. The historical parent-test result was not retained and cannot be reconstructed.
- This milestone did **not** run the complete integrated suite, an isolated database diagnostic, or a post-remediation database validation. Targeted database test counts and runner exit code are therefore **not available**.
- The complete offline suite failed one mocked watchdog test. The failed session was not automatically repeated. Database validation was not started while that offline gate remained red.

## Shutdown Investigation

The previous post-remediation session `4b79caf1-38fc-480e-a3a2-2b759349ac62` completed its targeted test process with exit 0 and 12/12 passing. The runner then invoked `pg_ctl.exe` for fast shutdown with `-w`; its 30000 ms subprocess deadline expired, and the runner exited 1 with `pg_ctl.exe timed out after 30000 ms.` The stop-command PID and its parent relationship were not retained. The owned postmaster was PID 10640 and its checkpoint process PID 2644. PostgreSQL's log subsequently reported a clean shutdown after an 80.652-second checkpoint, including 76.596 seconds of sync. The preceding reproduction showed the same pattern with an 83.576-second checkpoint.

The directly supported cause of the runner failure is the supervisor's 30-second wait for `pg_ctl -w` while shutdown was still in progress. The reason for slow checkpoint synchronization is unconfirmed. The retained evidence does not establish an unclosed pool, checked-out client, open transaction, advisory lease, provider promise, worker, timer, HTTP server, IPC channel, or inherited output handle as the cause. It also does not establish whether the old test process exited before its output streams closed. No unrelated process was terminated.

## Changes

- The runner now sends a bounded `pg_ctl -W` fast-stop request and separately waits within the existing 120-second cleanup bound for the recorded postmaster PID to be absent, its PID file to disappear, and the isolated listener to close. Identity changes, malformed PID files, probe timeouts, and unverified shutdown remain failures; it does not force a successful exit or terminate an unverified PostgreSQL process.
- `runCommand` waits for output stream closure after process exit, bounds delayed closure, preserves nonzero exit information, and awaits sanitized output persistence. Lifecycle evidence distinguishes the test-process outcome, PostgreSQL shutdown, cleanup, and runner outcome. The misleading Android-build success message was corrected; the Android build remains skipped.
- A Node test reporter writes structured, run-identified events to a unique retained evidence directory outside the temporary cluster workspace. Events include parent/test IDs, nesting, file and line, outcomes, duration, skips, safe failure metadata, and summary counts. Numeric and boolean assertion values are retained; arbitrary error text and string assertion values are intentionally omitted to limit disclosure. Partial events were retained in an actual harmless timeout test. This mechanism has **not** yet been exercised in a database-backed runner session, and abrupt system failure can still leave incomplete evidence.
- The two-worker test now uses an IPC barrier: both workers become ready, the winner holds its mocked provider operation after claiming the job, and the other worker must report no claimable job before release. Assertions still require one completion and one mocked revoke/delete operation. A new database-backed stale-worker test checks that changed ownership prevents finalization. Neither new database scenario was run in this milestone.
- Pool teardown is registered before database setup, and child errors expose only allowlisted categories. Application concurrency, deletion, and advisory-lock code were not modified. The original worker failure remains unexplained; the deterministic protocol is not proof of its root cause or of exactly-once behavior for an unknown external provider outcome.

Hash-verified pre-edit backups are in `protected-backups/2026-12-27-db-isolation-hardening/` with suffixes `before-shutdown-evidence-stage.bak` and `before-barrier-stage.bak`. Existing development changes and readiness reports were preserved.

| File | Original SHA-256 | Updated SHA-256 |
| --- | --- | --- |
| `scripts/run-isolated-regression.mjs` | `67E02047A09074678533A9B137CDAAB8DED163C1B98113FFB4CB8A17262005BF` | `23A2A36797BFA5E9BA59556E7F2B4BEA74FCF0401096E28653E374ECA6328481` |
| `tests/isolatedRunnerSafety.test.mjs` | `DDDA0FB690663342EF08D1A2AA065AE7B56C6521969A1D9B4DA35DE5A18C7D5F` | `7C179D0F7B45857285A8B57E6E71D114D8F234465BCCF89FDAF9D84951891BC6` |
| `tests/accountDeletionDatabase.test.mjs` | `E773A2666E2EACDF93ACE2CADA4EC169AE0C4F15665D99818EAF9672632525CC` | `0650D59D223E034D3A0D3207E227F9D6D7ED1C2140FA3622ED953E30A880EEB5` |
| `tests/accountDeletionWorkerChild.mjs` | `F6DF01DABA2B1ACE325BC9530253A170FBAA27735BF1735AFA501EF4F62ADCC3` | `35E179FF191A87028C59E07367C16FEDB6EB9F8080D3B28D242548B542D9F697` |
| `scripts/synthetic-test-reporter.mjs` | New | `6628B8DD3EC4F976AC79AA13E56EB40345A11E45AD1A9F71F2201777E3CD1599` |
| `tests/accountDeletionWorkerBarrier.mjs` | New | `8F23C2C3BACBA39AE529999CE8EC54555397F37E5DDF54BD8725FDE3B35F5CFA` |

## Offline and Windows Results

- Complete offline run before the last focused test additions: **301 total, 294 passed, 1 failed, 6 skipped, 0 cancelled**, exit code 1. It was not repeated after later changes.
- Failure: `independent watchdog force-stops only the synthetic package at a short mocked deadline`, `tests/androidSyntheticTestSafety.test.mjs:152`; timed out after 120201.8638 ms while waiting at the expected `ACTION_DEADLINE_STOPPED` state check at line 192. The fixture removed its temporary state in teardown, so the cause and final mock state are unconfirmed. No ADB operation was executed.
- Final focused runner safety suite: **38 total, 38 passed, 0 failed, 0 skipped**. This included actual Windows child processes, verified termination after graceful release and intentional timeout, nonzero exit preservation, simulated retained-client handles, bounded stream closure, dual reporters, parent/child failure classification, partial timeout evidence, and a harmless IPC barrier. The pool/client case is a process-handle simulation, not a PostgreSQL pool integration test.
- Existing Windows subprocess smoke: passed with a clean final status; its intentional timeout case was correctly reported as a bounded failure.
- TypeScript/lint (`tsc --noEmit`): passed. Production web build and offline synthetic web build: passed, with large-chunk warnings. The marker `synthetic-offline-driver` was absent from production JavaScript and present in synthetic JavaScript; this is a limited separation check, not a security audit. Dedicated temporary build outputs were removed.

The six offline skips were the account-deletion database parent, isolated project-scoped authentication parent, and four rehearsal database tests: port restriction, new-passenger provisioning, existing-email provisioning, and transactional identity approval. They require their explicit isolated database modes and a fresh approved synthetic cluster; their skipped parents contain additional unexecuted subtests. The new stale-worker and real PostgreSQL shutdown changes remain untested against a live isolated cluster.

## Cleanup and Security

- No database-backed session was started in this milestone, so there is no new synthetic PostgreSQL shutdown or owned-cluster cleanup result. Final port 5433 listener count: 0. No independent run directory or runner lock remained.
- The original `postgresql-x64-19` service remained running with service PID 3924. No connection to port 5432 was intentionally attempted; no independent packet capture was collected.
- The legacy markerless directory remained present without the synthetic marker. No complete before/after content hash was collected, so unchanged contents are not independently proven.
- Existing APK SHA-256 remained `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`. No APK, Android build, ADB, or physical-device action occurred.
- The live deletion gate remains disabled in source and returns HTTP 503 after request validation. No live Firebase operation, real deletion, deployment, or publication occurred. No original `.env` file or persistent Windows environment variable was changed.

## Readiness

| Area | Recommendation |
| --- | --- |
| Runner shutdown reliability | NO-GO: implementation has only offline/process-level validation |
| Database resource teardown | NO-GO: no post-change PostgreSQL teardown run |
| Concurrent worker reliability | NO-GO: original failure unexplained; new barrier not database-validated |
| Test-result evidence completeness | NO-GO for integrated readiness: reporter tests pass, but database-run and crash completeness are unverified |
| Authentication middleware regression | NO-GO for this milestone: previous targeted pass only |
| Provider timeout and restart recovery | NO-GO: prior targeted pass does not resolve historical intermittent failure |
| Offline regression validation | NO-GO: one unexplained mocked watchdog timeout |
| Targeted database-backed validation | NO-GO: not run |
| Fresh complete integrated regression | NO-GO: resolve offline blocker and complete targeted validation first; explicit approval required |
| Isolated account deletion security | NO-GO |
| Live account deletion | NO-GO; HTTP 503 gate remains active |
| Controlled physical Android testing | NO-GO |
| Live Firebase integration | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

Remaining work requires explicit approval: investigate the offline watchdog timeout without assuming its cause, then validate the new runner, reporter, stale-worker, and concurrent-worker behavior in an authorized isolated database session. No automatic retry or complete integrated run was performed.
