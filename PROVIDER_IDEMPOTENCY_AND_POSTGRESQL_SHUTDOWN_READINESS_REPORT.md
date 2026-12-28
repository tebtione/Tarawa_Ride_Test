# Provider Idempotency and PostgreSQL Shutdown Readiness Report

## Baseline and Outcome

- Previous report: `WATCHDOG_RESOURCE_AND_EXECUTION_RELIABILITY_READINESS_REPORT.md`.
- Previous report SHA-256, verified unchanged: `990C4E2493FC9B11B2B2C4FD15DF65ACB22CDA0991377EA528F7E9923D044AAE`.
- No complete integrated database-backed regression was run. One isolated diagnostic and one post-remediation targeted validation were run; neither was retried.
- Complete serial offline run: **314 total, 308 passed, 0 failed, 6 skipped**, test-process and offline-runner exit codes 0. This run preceded the final database-fixture-only change; that database parent was skipped offline. A focused offline module/recovery check after the fixture change passed 12 tests, with the database parent skipped.
- Targeted diagnostic `67ef684c-a303-4b5f-bf41-5473e8054330`: **13 passed, 0 failed, 0 skipped**, test-process and runner exit codes 0.
- Post-remediation targeted validation `54d79e83-1f61-49dd-9c30-8ef1a3de5dec`: **13 passed, 0 failed, 0 skipped**, test-process and runner exit codes 0. Parent and child results were retained separately.

## Prior Provider Assertion

The earlier run `a0a4f83e-6132-418f-b26f-4acdab63eab7` failed `mocked provider timeout retries after restart and preserves audit/financial records` at `tests/accountDeletionDatabase.test.mjs:388`; its assertion at the then-current line 451 expected two mock delete calls and two revoke calls, but observed one delete and two revoke calls. Its enclosing parent was the second reported failure. The first attempt returned `retry`; the restarted worker returned `completed` before the count assertion. The exact first provider operation that timed out and whether the first mock delete had been invoked or recorded were not retained. The mock counted calls, not independently modeled external deletion effects.

Two calls were expected because the test intended the first mocked delete to be invoked and hang without acknowledgment, followed by a restarted worker invoking delete again. The same 50 ms provider timeout also applies to the preceding revoke operation, whose old mock awaited a database insert. A revoke timeout before delete is therefore a demonstrated possible explanation for the observed one-delete/two-revoke counts. A slow delete-side insert could also affect when its call was recorded. The retained historical evidence does not establish which path occurred. One call is not, by itself, proof of either correct idempotency or a missing retry; the historical root cause remains unconfirmed.

## Recovery Contract and Evidence

| Scenario | Expected security behavior and verification |
| --- | --- |
| Failure before deletion effect | Keep deletion pending and retry a transient failure; an offline real-workflow mock test observed zero effects before retry and one after a successful retry. |
| Deletion acknowledged | Persist provider-deleted state before finalization; an offline mock test observed one call, one simulated effect, completion, and no subsequent claim. |
| Effect succeeds, acknowledgment lost | Treat the result as unknown and retry; an offline mock provider modeled two calls but one effect, returning `auth/user-not-found` on the second call. This depends on the modeled provider semantics and is not proof of exactly-once behavior for a real provider. |
| Timeout with unknown outcome | Preserve retry/pending denial until a provider result can be treated as successful; the real-workflow mock test observed no durable provider-deleted timestamp after timeout. Timed-out promises are not canceled by `Promise.race`. |
| Restart before result persistence | A retry or expired processing lease may be claimed again; a competing live lease is not eligible. The database test exercised restart after a timed-out mock. |
| Restart after result persistence | Finalization may proceed without another provider call; an offline real-workflow mock test observed zero provider calls for an already `provider_deleted` job. |
| Competing worker | Atomic `FOR UPDATE SKIP LOCKED` claiming and owner checks limit state advancement. The synchronized two-process targeted test passed; this does not prove every cross-instance race or resolve the historical worker failure. |
| Stale worker | A worker that loses ownership must not persist provider-deleted state or finalize. Offline mock takeover and the targeted database stale-worker test passed. An external operation already dispatched cannot be undone by this ownership check. |

Successful completion requires an acknowledged successful provider operation or a provider `auth/user-not-found` result, a durable provider-deleted record, and successful owned finalization. The workflow does not provide a general provider-side exactly-once guarantee or a general reconciliation query. Retention and session-revocation assertions remain in the database test; the live account-deletion gate remains disabled.

## Changes and Test Evidence

The first-attempt mock revoke and delete operations no longer perform database I/O inside the 50 ms timeout window. The fixture records invocation synchronously, asserts the first revoke and delete phases were reached, and writes their mock call records after the timeout result. The original assertion requiring two delete and two revoke calls remains unchanged. No production provider behavior, security deadline, deletion implementation, or concurrency logic was modified. This removes a confirmed fixture timing dependency but does not prove it caused the historical failure.

Expanded offline tests exercise the real workflow against a synthetic in-memory database for revoke timeout, failure before effect, acknowledged success, lost acknowledgment, lease takeover, and restart after durable provider deletion. The mock provider explicitly separates call count from simulated effect count. These are mock-based tests, not evidence of real provider behavior or real PostgreSQL transaction semantics.

| File | Original SHA-256 | Updated SHA-256 |
| --- | --- | --- |
| `tests/accountDeletionDatabase.test.mjs` | `0650D59D223E034D3A0D3207E227F9D6D7ED1C2140FA3622ED953E30A880EEB5` | `63E3F2566EF9BB4FA8B3A0A19FB70469504677E287C98A776266695172B3CFFD` |
| `tests/accountDeletionRecoveryUnit.test.mjs` | `8EBBA1C732440B204B0F0FE9340B08CB9748C8624FBAF1B1B5EF2B821CE9E26F` | `E9390088B22AC6E7EC1D68EB65F76DE31ECFDD4863B76C5E2EE3B3B71C1FBAF4` |

Hash-verified pre-edit backups are in `protected-backups/2026-12-27-db-isolation-hardening/` with suffixes `before-provider-phase-stage.bak` and `before-provider-contract-stage.bak`. Existing development changes and prior reports were preserved.

In the post-remediation targeted test, the unchanged assertions established **two mocked delete calls and two mocked revoke calls**. The first delete mock deliberately returned an unresolved promise; it did not independently model a provider-side deletion effect, so its external-effect count is **unknown/not modeled**. In the separate offline lost-acknowledgment simulation, the result was **two mock delete calls and one simulated deletion effect**. No live provider deletion was invoked.

## PostgreSQL Shutdown

The earlier failure requested `pg_ctl.exe -D <owned-directory> -m fast -W stop` at 2026-12-28 03:39:15.494 UTC for owned postmaster PID 12328. The stop request exited 0, but the runner could not verify termination and listener closure within 120000 ms. PostgreSQL reported a shutdown checkpoint lasting 121.523 seconds, including 119.625 seconds of sync, and reported shutdown at 03:41:20.047 UTC, approximately 124.553 seconds after the request. The test process had exited 1 before shutdown. Exact pool/client, transaction, lease, worker, and output-handle states were not retained. The log supports slow checkpoint sync as the immediate observed delay; its underlying cause is unconfirmed, and eventual shutdown did not satisfy the deadline.

No deadline adjustment or production shutdown change was made. In the diagnostic, independent shutdown verification completed in approximately 75.855 seconds; in post-remediation validation it completed in approximately 107.149 seconds from the lifecycle start record. Both were inside the unchanged 120-second bound; both stop requests, cleanup stages, and runners exited 0. The sample is too small to establish reliable shutdown under variable I/O. Actual per-client release and pool shutdown were not independently instrumented, although the targeted test process exited and the owned postmaster and listener were subsequently verified absent.

## Validation and Resources

- Focused serial offline validation: **95 passed, 0 failed, 0 skipped**, exit 0. Real-workflow provider mock tests: **8 passed**, including simulated retry, effect, and lease scenarios.
- Complete serial offline validation `9ca5092f-2105-489f-aea8-88cb5fa6521d`: **308 passed, 0 failed, 6 skipped**, duration 75367.6185 ms; test-process and runner exit codes 0. The six skipped cases are the account-deletion database parent, isolated authentication parent, rehearsal port restriction, new-passenger provisioning, existing-email provisioning, and transactional identity approval. They require explicitly configured isolated synthetic databases; skipped parents contain additional unexecuted subtests.
- TypeScript/lint passed. Production web and offline synthetic web builds passed, with large-chunk warnings. The marker `synthetic-offline-driver` was absent from production JavaScript and present in synthetic JavaScript; this limited marker check is not a full security audit. Temporary web outputs were removed. No Android build ran.
- The targeted validation's authentication middleware, provider timeout/restart, stale-worker, and synchronized two-worker subtests passed. The test process exited 0 after 33485.9432 ms; its parent also passed. Structured results and lifecycle records are retained under `.tarawa-run-evidence/54d79e83-1f61-49dd-9c30-8ef1a3de5dec/`; diagnostic records are under `.tarawa-run-evidence/67ef684c-a303-4b5f-bf41-5473e8054330/`. Full offline evidence is under `.tarawa-run-evidence/9ca5092f-2105-489f-aea8-88cb5fa6521d/`.
- The previously timed-out mock watchdog passed in the focused and complete serial offline runs. Its historical timeout cause remains unknown.
- Read-only baseline: Intel Core i5-4590, four logical processors, 1.51 GiB free physical RAM, 9.79 GiB committed of 12.95 GiB limit, 203.69 GiB free system-drive space, and existing pagefile usage 664 MiB of 5385 MiB allocated.
- During focused checks, 12 samples showed available RAM 1570-1817 MiB, maximum commit 10.1 GiB, maximum total CPU 55.1%, pages input 5275.3/sec, pages output 751.2/sec, disk queue 1.29, up to four Node processes, aggregate Node CPU 51%, and aggregate Node private working set 84.4 MiB. During post-remediation database startup, 20 samples showed available RAM 2225-2529 MiB, maximum commit 10.18 GiB, total CPU 73.8%, pages input 253.6/sec, pages output 524.2/sec, disk queue 12.36, up to three Node processes, aggregate Node CPU 72%, and aggregate Node private working set 88.9 MiB. Samples do not cover every phase and do not prove causation.

## Cleanup and Security

Both synthetic database runs completed ownership-verified automatic cleanup. Final checks: 5433 listener count 0; independent workspaces 0; runner locks absent; no recorded run-owned process remained. The original `postgresql-x64-19` service remained running with service PID 3924. No connection to port 5432 was intentionally attempted; no independent packet capture was collected.

The preserved legacy markerless directory remained present without the synthetic marker; no full before/after content hash was collected. The existing APK SHA-256 remained `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`. No APK, Android build, ADB, physical-device, live Firebase, real account deletion, deployment, or publication operation occurred. No original `.env` file or persistent Windows configuration was changed. The live account-deletion gate remains disabled in source and returns HTTP 503 after request validation.

## Readiness

| Area | Recommendation |
| --- | --- |
| Provider deletion idempotency | NO-GO for real-provider exactly-once claims; modeled effects and provider semantics remain assumptions |
| Provider timeout recovery | LIMITED GO for tested mock and targeted synthetic scenarios; historical mismatch cause remains unconfirmed |
| Worker restart recovery | LIMITED GO for tested synthetic scenarios; full integrated confirmation pending |
| Concurrent worker reliability | NO-GO for historical resolution; targeted synchronized test passed but original failure remains unexplained |
| Database connection teardown | NO-GO for independently verified client/pool closure; process and cluster terminated successfully |
| PostgreSQL shutdown reliability | NO-GO for sustained reliability; two current passes do not resolve the prior deadline overrun |
| Watchdog reliability | NO-GO for historical resolution; prior timeout cause remains unknown |
| Offline regression validation | LIMITED GO for the recorded pre-final-fixture offline run; six database-dependent skips |
| Targeted database-backed validation | LIMITED GO for the recorded 13/13 synthetic test and runner exit 0 |
| Fresh complete integrated regression | NO-GO pending explicit approval and resolution of remaining historical and shutdown risks |
| Isolated account deletion security | NO-GO for complete readiness |
| Live account deletion | NO-GO; HTTP 503 gate remains active |
| Controlled physical Android device testing | NO-GO |
| Live Firebase integration | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

No further run or deployment is authorized without explicit approval.
