# Cancellation Subprocess Root-Cause Diagnostic Report

## Decision and Scope

**NO-GO for cancellation-evidence qualification.** The original fixture registers a never-settling test and does not request cancellation. In this environment that exact fixture remained alive until its 5000 ms supervisor deadline, without producing a structured cancellation result. A separately requested native abort produced a nonzero canceled-test result promptly, including through the existing supervisor, reporter, and durable output collector.

This establishes the first observed divergence and a concrete fixture-design defect; it does **not** establish the exact active resource or internal Node control flow responsible for the original hang. The later attempted parent/child fixture also timed out in the prior milestone, and its precise failure mechanism remains unconfirmed. No application, test, runner, security, or timeout setting was changed in this diagnostic milestone.

Previous report: `CANCELLATION_LIFECYCLE_AND_FINAL_OFFLINE_PREFLIGHT_READINESS_REPORT.md`, SHA-256 `225E4433D00F00F91D4DEE0EF5F8EE64D05AB51EF0F049276874C8E347346592`. Run ID: `4b0dfeec-59bf-48a6-ab7f-fa9f8cf96859`.

## Original Failure

The original evaluation passed `require('node:test').test('canceled child',()=>new Promise(()=>{}))` to Node with `-e`, the existing custom reporter, and a 5000 ms `runCommand` deadline. No abort or parent cancellation was requested by that program. The test expected exit code 1, a structured `cancelledByParent` result, and unsuccessful retained evidence.

The prior targeted reproduction used parent PID 4352 and child PID 4620: spawn at 74 ms; exit and close at about 5096 ms after the supervisor requested `SIGTERM`; exit code null; no structured records; incomplete journal. The subsequent attempted parent/child fixture used parent PID 12400 and child PID 3020: spawn at 64 ms; exit and close at about 5090 ms after the timeout request; exit code null; no structured records; incomplete journal. Its targeted test also failed. Empty reporter output cannot establish that no internal test-runner progress occurred, since output can be buffered.

`runCommand` starts its deadline shortly after spawning the child, so startup and execution consume the same budget. At expiry it records timeout, requests `child.kill('SIGTERM')`, observes exit, and waits for close and stream drainage. On Windows, the observed signal and process termination do not prove execution of a JavaScript signal handler or graceful shutdown.

## Single-Execution Diagnostic Matrix

Each case below ran once, offline, using independently owned fixtures. Durations are measured by their outer diagnostic supervisor and include startup. The harness finishing successfully does not make the timed-out case G successful.

| Case | Child PID | Elapsed | Result |
| --- | ---: | ---: | --- |
| A: ordinary Node | 9500 | 288 ms | Exit 0; streams closed. |
| B: ordinary `node:test` | 12972 | 450 ms | Exit 0; streams closed. |
| C: explicitly pre-aborted native test | 4572 | 272 ms | Exit 1, no timeout; TAP reported `testAborted`, `AbortError`, one cancellation. |
| D: controlled unresolved promise and interval | 9540 | 198 ms | Exit 0 after interval cleanup, despite unresolved promise. |
| E1: existing supervisor and passing test | 9952 | 321 ms | Exit 0, no timeout; nested child PID 12628. |
| E2: existing supervisor and native cancellation | 6424 | 358 ms | Exit 1, no timeout; native cancellation retained; nested child PID 7056. |
| F: custom reporter and native cancellation | 12048 | 238 ms | Exit 1, no timeout; `test:fail` with `testAborted`, plan, and summary with one cancellation. |
| G: exact original `-e` fixture and custom reporter | 11576 | 5056 ms | Timed out; no output markers or reporter records; exit code null, observed signal `SIGTERM`. |
| F2: existing supervisor, reporter, and durable collector | 12992 | 732 ms | Exit 1, no timeout; nested child PID 11712; reporter captured `testAborted` and one cancellation; journal finished with output complete and `processSucceeded: false`. |

For G, spawn was observed at 45 ms, the supervisor requested termination at 5047 ms, streams closed at 5050 ms, and exit and close were observed at 5056 ms. These observations do not prove that the timeout was caused by slow stream drainage. F2 is a distinct collector-combination case, not a repetition of G.

Case D observed `PipeWrap` after creating the unresolved promise and additionally `Timeout` while an interval was referenced. An explicit abort handler cleared that interval; only `PipeWrap` remained and the process exited with its promise still unresolved. This distinguishes a bare pending promise from a referenced timer in that controlled fixture; it does not identify G's active resources.

## Interpretation and Limits

The installed Node internals distinguish `cancelledByParent` from `testAborted`. The inspected test-runner harness also contains a `beforeExit`/exit path that can keep the process alive with a long-lived interval while awaiting pending subtests before `root.postRun`. That is a plausible explanation for the original implicit `node -e` test-runner hang, but G did not provide an active-resource snapshot or internal progress marker, so this path was not directly demonstrated there.

The observed native pre-abort produces **`testAborted`**, not `cancelledByParent`. Its success as a diagnostic must not be used to claim that the existing assertion's distinct parent-cancellation contract is satisfied. The reporter and journal completed in F2 for that native abort, which rules out an unavoidable failure of their combination for this particular fixture, not every possible cancellation mode.

No evidence here establishes PostgreSQL, Firebase, OneDrive, slow I/O, or the earlier Android watchdog incident as the cause. The earlier PostgreSQL shutdown variability and watchdog failure have no demonstrated shared root cause with this case. The prior runner risk remains unresolved: a cleanup-start evidence write can fail before `cleanupOwnedRun` is entered.

Baseline: Node `v26.15.0`, npm `11.21.3`, Windows 11 build `10.0.26100`, four logical processors, about 2.42 GiB free RAM and 8.66/13.04 GiB commit used. Six available system samples showed 2474-2671 MiB available RAM, peak 8.78 GiB commit, zero pages input/output per second, maximum disk queue 0.74, and maximum CPU 25.3%. The Node process sampler captured zero samples; these readings cannot establish or exclude contention during G.

## Evidence and Ownership

The original append-only diagnostic evidence is retained at `protected-backups/2026-12-27-db-isolation-hardening/cancellation-diagnostic-4b0dfeec-59bf-48a6-ab7f-fa9f8cf96859.jsonl`, SHA-256 `42834ACFFF80539E411AF9271057E478AC75A92B61CFB1F5C528519E7EE6395D`. It contains file URLs with the local user-home path.

A structured sanitized copy is retained at `protected-backups/2026-12-27-db-isolation-hardening/cancellation-diagnostic-4b0dfeec-59bf-48a6-ab7f-fa9f8cf96859-sanitized.jsonl`, SHA-256 `05E5A5BF5500E95AA4BEDCD54BA8B04002A94142C6A792160214140EF08446AB`. It parses as 20 JSONL records, including nine case results. Checks found no known user-home path variants or selected credential-like strings; this is not a comprehensive secret scan. No credentials were used by the fixtures.

The diagnostic workspace was removed only after checking its exact path, ownership marker, ordinary-directory status, expected file inventory, retained original evidence hash, and absence of recorded direct and nested process IDs. The shared `.tarawa-diagnostics` parent was preserved. No unrelated process was terminated.

## Proposal Only: Separate Approval Required

1. Decide whether the contract in `tests/evidenceRetention.unit.test.mjs` is specifically `cancelledByParent` or is intended to include explicit abort. These are different Node outcomes; changing the assertion to accept `testAborted` requires an explicit contract decision, not a silent substitution.
2. Replace or reconsider only the current previously attempted fixture around the canceled-child test with a bounded, documented native lifecycle that actually exercises the selected cancellation mechanism. Retain the nonzero process outcome, failed structured summary, durable-output completeness checks, fail-closed evidence verification, existing timeout, and all security boundaries. First demonstrate the chosen mechanism independently before integrating it.
3. With separate authorization, run the narrowly targeted canceled-test check once, inspect child exit/close, structured failure type, and journal completion, then run appropriate existing offline evidence tests only after the focused check passes. Do not start a database or access live services for this validation.
4. Preserve owned evidence and verify any temporary child and workspace ownership before cleanup. Address the independent cleanup-start evidence-write risk separately; do not infer that F2 resolves it.
5. Rollback, if approved and necessary, should restore the pre-change fixture from the hash-verified backup only after comparing against the current untracked file and preserving any subsequent user edits. The backup is `protected-backups/2026-12-27-db-isolation-hardening/tests_evidenceRetention.unit.test.mjs.before-cancellation-diagnostics.bak`, SHA-256 `13DF4C073CBCDBF0A496048636CD17458F5A5F4ED8FF7AAD270E6F21158EA433`. No rollback was performed.

The prior attempted change remains in the worktree and still fails. Its current SHA-256 is `25C6269498C084DD9E0D14DAE5C56F8B305A95FD12C0C94DC429EE3E47E0B3ED`. The untracked file's empty Git diff is not evidence that it is unchanged from the backup.

## Final Safety Checks

- Existing runner, reporter, and output collector hashes matched their diagnostic baselines: `9688619D28E02F3A63CB4B16413F3C0F79F15D978231A8D094E79A8805571104`, `13E20FDBC42F69AE59CDF1D02EE424D9C44D25B6D73412B0EBFFFBE56485BCF9`, and `107407B27EF68443443DBBB5C16F2C5C801F6CB47C82A6293F740409D441D4B0`, respectively.
- The original `postgresql-x64-19` service remained running as PID 3924. Port 5433 had no listener; the independent runner lock was absent. These were local inspection checks, not database connections.
- The historical markerless temporary directory remains present without its synthetic marker. It was not intentionally modified; no full content hash was collected.
- Existing APK SHA-256 remained `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.
- No PostgreSQL startup, stop, restart, or connection; live Firebase initialization, credentials, or network call; real account or deletion operation; Android/ADB/device/build operation; `.env` edit; or persistent Windows/security configuration change was intentionally performed. No independent packet capture was collected.
- No complete focused suite, offline regression, build, integrated preflight, or live test was run. Existing readiness remains NO-GO pending separately approved remediation and validation.
