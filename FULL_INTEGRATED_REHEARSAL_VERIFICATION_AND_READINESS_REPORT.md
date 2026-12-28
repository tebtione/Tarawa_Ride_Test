# Full Integrated Rehearsal Verification and Readiness Report

## Decision

**GO for requesting authorization for the next controlled synthetic testing milestone.** The single authorized integrated rehearsal passed, isolation and cleanup were verified, and protected fingerprints remained unchanged. This report does not authorize another integrated rehearsal, live Firebase activity, physical-device operations, APK rebuilding, or deployment.

## Reference Reports and Run Identity

All three reference reports were present and their file hashes matched the requested values and available checksum sidecars:

| Report | SHA-256 |
| --- | --- |
| `POSTGRESQL_INITDB_REMEDIATION_AND_INTEGRATED_READINESS_REPORT.md` | `905A98BEBE8978B5531D3306A662317E82F544CE4A599A831F21AE9A08E1D930` |
| `FINAL_QUALIFIED_SYNTHETIC_INTEGRATED_REGRESSION_REPORT.md` | `C2F66AADE4D824A0F0FB72C3A05368D90627333DDD9348FA0CD02F1197628D6F` |
| `RUNNER_LOCK_COLLISION_REMEDIATION_AND_READINESS_REPORT.md` | `A9CCF41F42DF6111E567C206DF349BF4B7698E6EEE6F6507DABBBF464FF28BCF` |

- Previous integrated run: `fbc94cec-45df-4c2d-94e5-7d3bfabb406c` (360 tests, 359 passed, 1 failed).
- Authorized run: `d4a1ee55-25fb-4f13-a4d1-e5d14cec3f19`.
- Invocation: `node scripts\run-isolated-regression.mjs`.
- Start: `2026-12-28T13:47:19.504Z`; runner completion: `2026-12-28T13:53:34.631Z`; elapsed approximately 375.1 seconds.
- Exactly one full integrated rehearsal was executed; no automatic retry or second rehearsal occurred.

## Preflight

- Workspace: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`; branch `main`.
- Before the rehearsal, the worktree contained only the already-authorized remediation test change, its report/checksum, and protected backup; no unrelated source changes were present.
- The protected backup `protected-backups/2026-12-28-runner-lock-collision/tests_evidenceRetention.unit.test.mjs.before-remediation.bak` was verified at SHA-256 `B6528C6654D2FECB3BC3BDC6DB5CD3A4E135B485CB9640EB41ABD4AAD72F3753`.
- The corrected test used `path.join(evidenceRoot, 'runner.lock')`; the main runner still used its repository-scoped `.tarawa-independent-synthetic\runner.lock`. Production runner lock code and security checks were unchanged.
- The runner's captured source baseline contained 138 files, including `tests/evidenceRetention.unit.test.mjs` at SHA-256 `35811E26B4739CAC8368971F8689F8D5CD2838112BEC9672735E7A1594FD5CAB` and unchanged `scripts/run-isolated-regression.mjs` at SHA-256 `9688619D28E02F3A63CB4B16413F3C0F79F15D978231A8D094E79A8805571104`.
- `TARAWA_TARGET_TEST_PATTERN` and `POSTGRES_BIN` overrides were unset; the runner selected full-suite mode and its approved PostgreSQL 19 default.
- Port 5433 had no listener. The repository-scoped runner lock, default OS-temp runner lock, and synthetic workspace entries were absent.
- Original service `postgresql-x64-19` was running as service PID 3768 with data directory `C:\Program Files\PostgreSQL\19\data`; port 5432 listeners belonged to PostgreSQL PID 4668. No rehearsal PostgreSQL process was active.
- No competing project test/build or Android emulator/device process was detected. Two Node processes belonged to the development assistant, not project tests or builds.
- Available RAM was approximately 2.5 GB; C: had approximately 203.5 GB free. CPU samples were 47% initially, then 26% and 5% over a short sample. No active development workload was identified.
- The referenced APK `android-offline\app\build\outputs\apk\debug\app-debug.apk` was SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.
- SHA-256 fingerprints were recorded for `.env`, `.env.example`, `.env.offline-synthetic`, and `firebase-applet-config.json`.

## Serial Preflight Validation

These validations completed sequentially before the integrated run:

- `node --check tests\evidenceRetention.unit.test.mjs` and `node --check scripts\run-isolated-regression.mjs`: passed, exit 0.
- `npm run lint` (`tsc --noEmit`): passed, exit 0.
- `node --import tsx --test --test-concurrency=1 tests\evidenceRetention.unit.test.mjs tests\isolatedRunnerSafety.test.mjs`: 51 passed, 0 failed, 0 skipped; exit 0.

No separate lint, compile, or regression workload ran concurrently with the integrated rehearsal.

## Integrated Execution

### PostgreSQL initialization and setup

- Isolated PostgreSQL initialized and ran only on approved rehearsal port 5433 with fresh run-owned workspace/data.
- `initdb.exe` exited 0. The runner's cluster-start stage began at `13:47:21.048Z`; initdb completion was observed at `13:47:50.718Z`, approximately 29.67 seconds later. The 120-second initialization limit therefore had approximately 90.33 seconds of margin. The runner does not retain a separate initdb-spawn timestamp, so this elapsed value is measured from the cluster-start marker and is approximate.
- `pg_ctl.exe` startup exited 0; the runner independently confirmed the owned PID file and listener. Cluster startup completed successfully.
- Schema/setup steps for all four isolated synthetic databases completed with exit 0.

### Full test suite

| Result | Count |
| --- | ---: |
| Total | 360 |
| Passed | 360 |
| Failed | 0 |
| Skipped | 0 |
| Cancelled | 0 |

The test inventory remained **360**, matching the previous run; there was no inventory-count difference to reconcile. The corrected test, `owned cleanup failure preserves evidence and permits only verified workspace removal`, passed in 293.9863 ms.

- Test process: exit 0; lifecycle elapsed 230,326 ms; Node summary duration 229,664.3806 ms.
- Test-process limit: 720,000 ms; approximately 489,674 ms remained.
- Structured run evidence contained zero top-level `test:fail` events and zero failed tests. No failure stack trace was produced.
- Passing fault-injection tests intentionally emitted child-process timeout, nonzero-exit, and cancellation diagnostics. Their enclosing tests passed; these were expected synthetic cases, not integrated-suite failures or runner timeouts.
- Runner overall limit: 2,700,000 ms; elapsed approximately 375,100 ms, leaving approximately 2,324,900 ms.

### Other runner stages

- Integrated TypeScript/lint stage: exit 0.
- Production web build: exit 0.
- Offline-synthetic web build: exit 0.
- Android build stage: intentionally skipped by the runner under the authorization restrictions. No APK was built.
- Test process exit: 0. Integrated runner exit: 0.
- No unexpected skip, failure, timeout, or resource-related performance issue was observed.

## Shutdown, Lock Release, and Cleanup

- Owned rehearsal postmaster PID: 7112.
- `pg_ctl -W stop` request: exit 0, 77 ms.
- PostgreSQL shutdown lifecycle: 3,311 ms, 27 verification probes. The PID file was missing, port 5433 was closed, and PID 7112 was gone at completion.
- Total cleanup: 4,645 ms; cleanup and runner lifecycle records both completed with exit 0.
- The runner's same invocation acquired the run-scoped lock and, after owned-resource cleanup succeeded, executed its existing lock-removal path. The lifecycle recorded cleanup completion and runner exit 0; post-run checks found the repository lock absent. The transient `owner.json` was removed with the lock and is not retained separately.
- Port 5433 had zero listeners after cleanup. The run workspace was absent. The default OS-temp lock and repository runner lock were absent. No test-owned temporary artifacts remained.
- PostgreSQL processes remaining after the run were all children of the pre-existing service PID 3768; rehearsal PID 7112 was absent. The original service remained `Running`, and its 5432 listener remained PID 4668.
- The run evidence directory was intentionally retained for audit.

## Protected Resource Integrity

Post-run hashes matched their preflight values:

| Resource | SHA-256 |
| --- | --- |
| Existing referenced APK `android-offline\app\build\outputs\apk\debug\app-debug.apk` | `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6` |
| `.env` | `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8` |
| `.env.example` | `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487` |
| `.env.offline-synthetic` | `24CD3A0C202DDB44AC07A62BDD273097155AB0B4B452F66E7E86B2517B6E5CE5` |
| `firebase-applet-config.json` | `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0` |

No connection to or modification of the original PostgreSQL service/database was made. No Firebase operation, credential change, physical Android device operation, APK rebuild/install, deployment, or publication occurred.

## Retained Evidence

Directory: `.tarawa-run-evidence/d4a1ee55-25fb-4f13-a4d1-e5d14cec3f19/`

| File | SHA-256 |
| --- | --- |
| `console.log` | `2050E264E43646BD891A869042B0F56790DA5F13F35EBC674DE0154F899F0316` |
| `lifecycle.jsonl` | `064B39B14039E6793FD8987CEBCF4E03B7FBA388405B034CF3960DFD5D991280` |
| `process-output.jsonl` | `11E42B1F185EBEB699CF31C4190D630E714653CED8FDB74AECAFDA556DA93ECC` |
| `tests.jsonl` | `C325E451DECD0C79F7BDE38E53B985873E59AEF14D08937C24B9C6669DAB6BB5` |

## Remaining Limitations and Recommendation

- The runner's audit stream does not retain an independent initdb-spawn timestamp; the initialization duration and margin above are approximate, calculated from the cluster-start marker to initdb completion.
- The separate runner-safety unit tests still use a shared OS-temp default lock path. It did not overlap the integrated runner's repository-scoped lock or affect this run; concurrent independent invocations of those unit tests could still contend.
- No post-run live-service, Firebase, physical-device, or APK testing was authorized or performed.

**Recommendation: GO to request authorization for the next controlled synthetic testing milestone.** A further integrated rehearsal requires separate authorization; no additional run was performed.
