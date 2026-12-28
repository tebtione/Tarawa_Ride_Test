# Final Targeted Reliability and Integrated Execution Readiness Report

## Decision

**GO to request approval for one controlled, fresh, synthetic complete integrated regression run.** This is a decision about executing that isolated test, not a claim that integrated validation has passed or that live account deletion is ready. The run must retain the existing 120-second shutdown deadline, database isolation and ownership checks, mock-only provider configuration, structured evidence, and stop-on-failure behavior. Recheck resource availability and have ownership-verified cleanup available before starting. Explicit user approval is still required; no complete integrated database-backed run was executed in this milestone.

The prior shutdown overrun, provider call-count mismatch, concurrent-worker failure, and watchdog timeout remain historically unexplained. They are bounded risks for a controlled synthetic test, not permission to enable live operations. The latest qualification passed, but one pass does not prove permanent reliability or real-provider semantics.

## Baseline and Historical Evidence

- Previous report: `PROVIDER_IDEMPOTENCY_AND_POSTGRESQL_SHUTDOWN_READINESS_REPORT.md`.
- Previous report SHA-256, verified unchanged: `6FA3A220AA4A803011B6EB3DF696CBF5504CB7DCEB0D53E44578523E9B5B42C4`.
- Earlier provider test: expected two delete and two revoke calls, observed one delete and two revoke calls. Its enclosing parent accounted for the other reported failure. The first timed-out operation was not recorded, so the exact historical cause remains unknown.
- The old fixture placed database I/O inside a 50 ms mock-provider timeout. That confirmed timing dependency was removed previously without changing the two-call assertion. It is a plausible, not proven, explanation for the historical mismatch.
- The original concurrent-worker failure and mock watchdog `ACTION_DEADLINE_STOPPED` timeout also lack enough retained detail to establish their causes. No common cause with the provider mismatch is confirmed.
- Earlier owned PostgreSQL shutdown exceeded 120 seconds; the immediately preceding successful qualification verified shutdown in 107.149 seconds, leaving 12.851 seconds of conservative margin. Slow sync was observed in the earlier PostgreSQL log, but its underlying cause is unknown.

## Combined Provider and Durable-State Evidence

The new qualification models an idempotent synthetic provider in the same PostgreSQL-backed lost-acknowledgment scenario. The first mock delete records one simulated effect and withholds acknowledgment; the restarted mock records another delete call and returns `auth/user-not-found` because the synthetic effect already exists. The test retains the original two-delete/two-revoke assertion and separately asserts one modeled effect. The provider-side marker is synthetic test data, not evidence of real Firebase behavior.

| Recorded phase | Revoke calls | Delete calls | Simulated effects | Simulated provider | Durable job | Job lease | Provider result persisted | Session revoked |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| After first timeout | 1 | 1 | 1 | Deleted | `retry`, attempt 1 | No owner | No | Yes |
| After restart | 2 | 2 | 1 | Deleted | `completed` | No owner | Yes, inferred from the asserted provider-deleted event and successful finalization | Yes |

The same scenario asserted retained ride, ledger, payout, safety, reward, and message records, identity-link removal, and denied account access. Its structured `synthetic:qualification` events were retained. This models idempotent provider behavior; it does not establish a general exactly-once guarantee, cancel a timed-out real provider request, or prove that a real provider implements the modeled semantics.

Other focused offline real-workflow mock scenarios passed for failure before effect, acknowledged success, lost acknowledgment, an unknown timeout, restart after durable provider deletion, a competing lease, and stale-worker rejection. These use an in-memory database harness: they do not capture every requested revoke count, provider state, or PostgreSQL advisory-lock state for every scenario, and they do not establish real transaction or provider behavior. The targeted PostgreSQL suite separately passed authentication middleware, idempotent request, concurrent worker, stale-worker, rollback, session-revocation, and retention assertions. Direct per-scenario PostgreSQL advisory-lock inspection was not recorded.

## Qualification and Shutdown Timing

Qualification run `d74a68a0-6a85-4d96-98eb-df2b1251afda` used a fresh run-owned workspace, exclusive lock, restricted synthetic roles, explicit synthetic environment, and loopback port 5433. It executed only the account-deletion parent and directly related subtests. Results: **13 total, 13 passed, 0 failed, 0 skipped, 0 cancelled**; test-process exit 0; runner exit 0. The structured records identify the parent and child outcomes separately.

| Stage or observation | UTC or monotonic measurement | Evidence and limitation |
| --- | --- | --- |
| Test process | 04:37:29.011 to 04:38:10.120 UTC; 41109 ms monotonic | Exit 0 after output streams closed. Node reported 40074.3827 ms; assertion completion versus process termination was not separately timed. |
| Main synthetic pool | Less than 1 ms reported monotonic | Before `pool.end()`: 2 total, 2 idle, 0 waiting. After: 0 total, 0 idle, 0 waiting. Individual client release times were not measured. |
| Worker processes | Completed before test-process exit | Worker pool teardown assertions and process exit checks passed; separate cancellation, pool, and IPC durations were not recorded. |
| Advisory leases | Not separately timed | Existing tests exercised coordination and stale-worker checks; a direct `pg_locks` snapshot and release timestamp were not retained. |
| Post-test lint and web builds | Approximately 66.493 seconds by UTC timestamps | These completed between test-process exit and cleanup start; they are not PostgreSQL shutdown time. |
| Stop request | 04:39:16.618 to 04:39:16.694 UTC; 76 ms monotonic | `pg_ctl -D <owned-directory> -m fast -W stop` exited 0 after output closure. |
| Shutdown verification | 04:39:16.617 to 04:40:46.712 UTC; 90094 ms monotonic | 808 probes; PID file absent at 90093 ms, listener closed and process absent observed at 90094 ms. These are first observations, not exact internal shutdown timestamps. |
| Final cleanup | 93421 ms monotonic from 04:39:16.613 UTC | Includes shutdown verification; approximately 3327 ms remained outside the recorded shutdown interval. Workspace and lock removal completed. |

The unchanged shutdown verification deadline was 120000 ms. Using the full recorded shutdown interval gives a conservative margin of **29906 ms**. PostgreSQL's internal checkpoint/termination timestamp was not retained because the successful run removed its temporary log; polling and OS scheduling can delay detection, so actual internal shutdown duration cannot be separated from verification delay. No deadline was increased, no unrelated process was terminated, and no confirmed shutdown implementation defect was identified in this milestone.

Structured qualification evidence is retained under `.tarawa-run-evidence/d74a68a0-6a85-4d96-98eb-df2b1251afda/`. The prior report and its referenced historical evidence remain unchanged.

## Offline, Build, and Resource Results

- Focused serial offline run `cfc1311b-a690-488c-a50c-5c973af734b8`: **96 passed, 0 failed, 0 skipped**, test-process and runner exit codes 0.
- Complete serial offline run `afd813ed-3aad-4bd3-9d04-56bd03a88665`: **315 total, 309 passed, 0 failed, 6 skipped**, duration 103551.3571 ms; test-process and runner exit codes 0. Structured evidence is retained under its `.tarawa-run-evidence/` run directory.
- Skips: the account-deletion database parent, isolated project-scoped authentication parent, rehearsal port restriction, new-passenger provisioning, existing-email provisioning, and transactional identity approval. They require explicit isolated synthetic database configuration; skipped parents contain additional unexecuted subtests. The targeted qualification exercised the deletion parent, but not the separate authentication or rehearsal database suites.
- TypeScript/lint, harmless Windows subprocess smoke, production web build, and offline synthetic web build passed. Both builds emitted large-chunk warnings. The marker `synthetic-offline-driver` was absent from production JavaScript and present in synthetic JavaScript; this limited marker check is not a full security audit. Temporary web outputs were removed. No Android build ran.
- Baseline: Intel Core i5-4590, four logical processors, 7.69 GiB usable physical RAM, 2.37 GiB free RAM, 9.78 GiB committed of a 13.04 GiB limit, 203.32 GiB free system-drive space, and existing pagefile usage 768 MiB of 5473 MiB allocated.
- During qualification, 75 bounded samples showed available RAM 701-2795 MiB, maximum commit 13.53 GiB, maximum total CPU 98.3%, pages input 8619.3/sec, pages output 1274.0/sec, and disk queue 21.52. Up to four Node processes were observed, with aggregate Node CPU 203% and private working set 246.8 MiB. The PostgreSQL process sample included the original service as well as the synthetic cluster, so its aggregate maxima are not attributable solely to the test. Sampling adds overhead; these observations show transient resource pressure but do not establish the cause of earlier failures or shutdown variability.

## Changed Files

No production deletion implementation was changed. Hash-verified pre-edit backups are in `protected-backups/2026-12-27-db-isolation-hardening/` with suffix `before-final-qualification.bak`.

| File | Original SHA-256 | Updated SHA-256 |
| --- | --- | --- |
| `tests/accountDeletionDatabase.test.mjs` | `63E3F2566EF9BB4FA8B3A0A19FB70469504677E287C98A776266695172B3CFFD` | `73EC065A23BD14068CAFF762860EF53523CF1103178B40754541D613A9DD3448` |
| `tests/accountDeletionWorkerChild.mjs` | `35E179FF191A87028C59E07367C16FEDB6EB9F8080D3B28D242548B542D9F697` | `A5EA9B535F2A8F180E68EE98F1621FABDD61C7440D5488F4BF5CB9760C5095B6` |
| `tests/isolatedRunnerSafety.test.mjs` | `7C179D0F7B45857285A8B57E6E71D114D8F234465BCCF89FDAF9D84951891BC6` | `74FE9160F81C3F974BD35D509DD3E366D2AF6BBBB00E9D1EAFFED57C5549C77B` |
| `scripts/run-isolated-regression.mjs` | `23A2A36797BFA5E9BA59556E7F2B4BEA74FCF0401096E28653E374ECA6328481` | `D22E360DBDBF1BC070F07B6B7F5E016241DD255655A74F003D5BAD7360B3D02E` |
| `scripts/synthetic-test-reporter.mjs` | `6628B8DD3EC4F976AC79AA13E56EB40345A11E45AD1A9F71F2201777E3CD1599` | `53A5E10375851D7B350DD7CA10E645B70494FC2DD05F1A09BEA445F062FA4377` |

## Cleanup and Security

The targeted run completed automatic ownership-verified cleanup. Final checks: 5433 listener count 0; independent workspaces 0; runner locks absent; no recorded run-owned process remained. The original `postgresql-x64-19` service remained running with service PID 3924. No connection to port 5432 was intentionally attempted; no independent packet capture was collected.

The legacy markerless directory remained present without the synthetic marker; no full before/after content hash was collected. The existing APK SHA-256 remained `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`. No APK, Android build, ADB, physical-device, live Firebase, real account deletion, deployment, or publication operation occurred. No original `.env` file or persistent Windows configuration was changed. Live account deletion remains disabled in source and returns HTTP 503 after request validation.

## Readiness

| Area | Recommendation |
| --- | --- |
| Provider deletion idempotency | NO-GO for real-provider exactly-once claims; one effect was simulated |
| Provider timeout recovery | LIMITED GO for tested synthetic scenarios; historical mismatch cause remains unknown |
| Worker restart recovery | LIMITED GO for tested synthetic scenarios |
| Concurrent worker reliability | LIMITED GO for the controlled synthetic test; historical failure remains unexplained |
| Database connection teardown | LIMITED GO for the instrumented test pool and worker assertions; individual release timings remain unmeasured |
| PostgreSQL shutdown reliability | LIMITED GO for this qualification; prior overrun and variable I/O remain risks |
| Watchdog reliability | LIMITED GO for current offline checks; historical timeout remains unexplained |
| Offline regression validation | GO for recorded offline scope; six database-dependent skips |
| Targeted database reliability qualification | GO for the recorded 13/13 synthetic test and runner exit 0 |
| One fresh complete integrated regression | GO to request explicit approval for one controlled synthetic run, subject to resource preflight and ownership-verified cleanup readiness |
| Isolated account deletion security | NO-GO for complete readiness until the integrated suite passes |
| Live account deletion | NO-GO; HTTP 503 gate remains active |
| Controlled physical Android device testing | NO-GO |
| Live Firebase integration | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

No further run or deployment is authorized without explicit approval.
