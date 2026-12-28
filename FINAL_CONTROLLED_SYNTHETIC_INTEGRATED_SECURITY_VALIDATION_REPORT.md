# Final Controlled Synthetic Integrated Security Validation Report

## Current Milestone Verdict

**NO-GO: mandatory preflight stopped before PostgreSQL startup.** No fresh run identifier was allocated, no synthetic workspace or cluster was created, and no schema or integrated test stage executed. Test-process exit code, runner exit code, provider effects, and PostgreSQL shutdown timing are not applicable.

## Current Milestone Preflight

- Previous report: `NATIVE_CANCELLATION_REMEDIATION_AND_OFFLINE_PREFLIGHT_READINESS_REPORT.md`
- Previous report SHA-256: `76D092260C784CA4E70106C96FCF5F4659974ED96B05E791501D4F2DA6F0B4FC`, verified unchanged.
- Native cancellation: 349 ms; exit 1; no timeout; child `testAborted`, parent `subtestsFailed`.
- Evidence-retention suite: 11 passed, 0 failed.
- Firebase isolation suite: 7 passed, 0 failed.
- Focused offline suite: 97 passed, 0 failed.
- Complete offline regression: 328 passed, 6 skipped, 0 failed, 0 cancelled.
- TypeScript lint, production build, offline-synthetic build, and bundle separation passed in the previous milestone.
- Existing APK SHA-256 remains `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.

### Decisive Firebase Blocker

The current Admin provider is guarded: `src/lib/firebase-admin.ts` uses `createFirebaseAdminAuth` and `src/lib/firebaseAdminProvider.ts` rejects missing synthetic configuration and inherited live credential indicators before mock selection.

The separate browser module [src/lib/firebase.ts](src/lib/firebase.ts) still imports `firebase/app` and calls `initializeApp(firebaseConfig)` at module scope when no app exists. It has no synthetic/database/run-ID guard. [src/context/AuthContext.tsx](src/context/AuthContext.tsx) imports that module. The 7/7 Admin suite and worker-restart checks do not execute or guard this browser module, so complete synthetic live-SDK prevention is not established.

Historical 8/8 Firebase/profile text is not treated as equivalent to the current 7/7 inventory. Count reconciliation does not prove equivalent assertion coverage. The browser gap prevents a complete synthetic-integrated preflight.

### Failure Evidence

The complete offline evidence remains retained in `.tarawa-run-evidence/9fa811ff-eeca-4207-b965-b423c200f3e6`:

- `console.log`: 31733 bytes
- `lifecycle.jsonl`: 17470 bytes
- `process-output.jsonl`: 78895 bytes
- `tests.jsonl`: 184798 bytes

The evidence tail retained 328 passed, 6 skipped, 0 failed. The evidence-retention suite also passed 11/11, including cancellation, partial evidence, timeout, write failure, unexpected exit, parent/child relationships, and cleanup failure.

### Resource and Runtime Checks

Three bounded samples showed CPU 11.54%, 11.11%, and 7.95%; available RAM 2393, 2421, and 2427 MB; committed memory approximately 9.54, 9.51, and 9.50 GB; pages input 0, 29.15, and 0/sec; pages output 0/sec; and disk queue 0.

Port 5433: 0 listeners. Port 5432: original listener remained visible but was not contacted. The original `postgresql-x64-19` service remained running as PID 3924. No synthetic cluster, independent runner lock, `.tarawa-independent-synthetic` workspace, or synthetic PostgreSQL process was found.

The 120-second owned PostgreSQL shutdown verification remains configured in `scripts/run-isolated-regression.mjs`; it was not exercised.

### Relevant Source Hashes

- `tests/evidenceRetention.unit.test.mjs`: `B6528C6654D2FECB3BC3BDC6DB5CD3A4E135B485CB9640EB41ABD4AAD72F3753`
- `tests/firebaseSyntheticIsolation.unit.test.mjs`: `B17C3F6385071811D1CE78EB51EAC4408AF2AD8F8141E548BBD03E5C80B261D7`
- `scripts/run-isolated-regression.mjs`: `9688619D28E02F3A63CB4B16413F3C0F79F15D978231A8D094E79A8805571104`
- `scripts/synthetic-test-reporter.mjs`: `13E20FDBC42F69AE59CDF1D02EE424D9C44D25B6D73412B0EBFFFBE56485BCF9`
- `scripts/durable-test-output.mjs`: `107407B27EF68443443DBBB5C16F2C5C801F6CB47C82A6293F740409D441D4B0`
- `server.ts`: `5A40F62C4646418537F7B3EC78311514250227C64387A37B50CED53DB3EBF0BA`

## Superseded Historical Snapshot

The sections below describe an earlier preflight snapshot and its historical blockers. They are retained for provenance and must not be interpreted as evidence that no new source or isolation path exists in the current milestone.

## Prior Baseline

- Previous report: `FINAL_TARGETED_RELIABILITY_AND_INTEGRATED_EXECUTION_READINESS_REPORT.md`.
- Previous report SHA-256, verified unchanged: `FA0F21063B81BA42462132045179E17328772804373831148C2B77ECF7E1A63B`.
- Retained offline run `afd813ed-3aad-4bd3-9d04-56bd03a88665`: 315 reported, 309 passed, 0 failed, 6 skipped, 0 cancelled; test-process and offline-runner exit codes 0.
- Retained targeted run `d74a68a0-6a85-4d96-98eb-df2b1251afda`: 13 reported, 13 passed, 0 failed, 0 skipped; test-process and runner exit codes 0. Structured records include 12 child-pass records under the parent, two synthetic provider qualification records, and one pool-teardown record.
- In that prior targeted run, the combined synthetic scenario recorded two revoke calls, two delete calls, one modeled deletion effect, and a durable transition from `retry` to `completed`. These are historical mock results and do not establish real-provider effects.
- That prior run verified shutdown in 90094 ms, with 29906 ms conservative margin under the unchanged 120000 ms bound. Its actual internal PostgreSQL shutdown time was not independently retained.

## Mandatory Preflight Blockers

### Mock-only Firebase is not fail-closed

`scripts/run-isolated-regression.mjs` sets `TARAWA_TEST_USE_MOCK_FIREBASE=1`, but the reviewed source contains no consumer of that flag. `src/lib/firebase-admin.ts` initializes the real Firebase Admin SDK and returns its real authentication object. `src/middleware/auth.ts` can call `adminAuth.verifyIdToken` for non-custom tokens. The gated authentication test manually replaces that method before its relevant calls, but that local test substitution is not a runner-wide fail-closed guarantee.

An application-default credential file was found by **existence check only**; its contents were not read or displayed. The runner removes inherited credential environment variables, but the reviewed initialization does not itself block ambient application-default credential discovery or enforce network isolation. This does not prove that the current tests would contact Firebase; it means the required mock-only/no-live-service boundary could not be verified for the complete run. PostgreSQL was not started.

### Complete failure evidence is not guaranteed

The structured reporter preserves parent/child identifiers, statuses, durations, and safe error categories, but deliberately replaces error messages and string-valued expected/actual assertions with `<omitted>`. A synthetic, non-secret preflight probe confirmed that string assertion values are omitted. On a nonzero test exit, `runCommand` includes only the last 35 nonempty output lines in its error; the fuller sanitized `regression.log` is inside the disposable run workspace, which normal cleanup removes. Thus the current failure path cannot guarantee retention of every exact failed assertion and sanitized error required by this authorization. Prior structured numeric and hierarchy evidence remains valid; no historical missing data was reconstructed.

Addressing these issues requires separately authorized remediation or an independently verified execution/evidence design. No workaround was applied here.

## Other Preflight Checks

- Qualified hashes matched for `scripts/run-isolated-regression.mjs` (`D22E360DBDBF1BC070F07B6B7F5E016241DD255655A74F003D5BAD7360B3D02E`), `scripts/synthetic-test-reporter.mjs` (`53A5E10375851D7B350DD7CA10E645B70494FC2DD05F1A09BEA445F062FA4377`), `tests/accountDeletionDatabase.test.mjs` (`73EC065A23BD14068CAFF762860EF53523CF1103178B40754541D613A9DD3448`), `tests/accountDeletionWorkerChild.mjs` (`A5EA9B535F2A8F180E68EE98F1621FABDD61C7440D5488F4BF5CB9760C5095B6`), and `tests/isolatedRunnerSafety.test.mjs` (`74FE9160F81C3F974BD35D509DD3E366D2AF6BBBB00E9D1EAFFED57C5549C77B`).
- The sorted path-and-SHA-256 aggregate for 131 files under `src`, `tests`, `scripts`, and `drizzle` was `2C9F1370406717B6D2ADA82244EFF2DA6ED26079CCB8528604888B82ACEE0F39`. This records the current inventory; no prior aggregate was available for independent comparison.
- `src/lib/databaseIsolation.ts` retained its qualified hash `C483C2FC80876AEFCC9108489A76EDDA512D559D850E9133442C5901F4CA18D3`. Static inspection confirmed explicit synthetic mode, loopback and port checks, URL matching, role/database allowlists, and rejection of 5432 and original database names. No new database connection was made.
- The existing independent workspace and evidence directories resolved to their expected lexical paths. Their local inherited ACLs allowed the current owner, Administrators, and SYSTEM, with no additional allow entries; the relevant allow entries inherit to files and directories. No new run-specific directory existed to inspect directly. The OneDrive and Desktop ancestors carry Microsoft directory reparse tags; the workspace root itself did not. Their presence alone was not classified as a demonstrated compromise, but runtime child ACLs were not verified.
- No target-test override or PostgreSQL binary override was present. PostgreSQL 19 `initdb.exe`, `pg_ctl.exe`, and `psql.exe` were present. The configured full-suite profile uses `--test-concurrency=1`, a 720000 ms test-stage bound, a 2700000 ms overall watchdog, and a 120000 ms shutdown verification bound. None was changed.
- Port 5433 had no listener; no independent run directory or runner lock was present. The original `postgresql-x64-19` service remained running with service PID 3924. No prior run-owned Node or temporary PostgreSQL process was observed.
- The live account-deletion gate remained `false` in `server.ts`, returning HTTP 503 after request validation. This is source verification, not a live-service test.
- Read-only host snapshot: Intel Core i5-4590, four logical processors, 7.69 GiB usable physical RAM, 2.07 GiB free RAM, 10.3 GiB committed of a 13.04 GiB limit, and 203.28 GiB free system-drive space. Two bounded samples showed CPU 6.68%-7.65%, pages input 0-4.84/sec, pages output 0/sec, and disk queue 0-0.02. These samples do not predict later test-load pressure.

## Unexecuted Inventory

The full-suite invocation would select these 31 top-level test files under `tests`; none was executed in this milestone. The number of nested individual tests that would have executed is unknown, so no complete-run pass/fail/skip/cancellation count is asserted.

```text
accountDeletionAccess.unit.test.mjs
accountDeletionDatabase.test.mjs
accountDeletionRecoveryUnit.test.mjs
androidSyntheticLayout.test.mjs
androidSyntheticTestSafety.test.mjs
authentication.test.mjs
candidateRestrictedLookupOffline.unit.test.mjs
databaseIsolationNegative.test.mjs
driverAvailability.test.mjs
firebaseCredentialDelivery.unit.test.mjs
firebaseRevocationTiming.unit.test.mjs
firebaseTokenVerification.unit.test.mjs
identityWorkflow.unit.test.mjs
isolatedRunnerSafety.test.mjs
offlineAuthPolicy.test.mjs
offlineEvidenceCoordinator.unit.test.mjs
offlineExecutionProfile.test.mjs
offlineSyntheticWorkflow.test.mjs
ownerBootstrap.unit.test.mjs
ownerSideSupervisor.unit.test.mjs
postgresStartupMock.test.mjs
rehearsalAuthentication.test.mjs
restrictedEvidencePersistence.unit.test.mjs
restrictedFirebaseCredentialLauncher.unit.test.mjs
shortLivedCredential.unit.test.mjs
stageADeviceEvidence.test.mjs
stageAParsedIntegration.test.mjs
stageAReadOnlyTransport.test.mjs
stageAReconstructedVerifier.test.mjs
startupIsolation.unit.test.mjs
windowsRestrictedRehearsal.unit.test.mjs
```

The six previously offline-skipped database-gated entries were the account-deletion parent, isolated project-scoped authentication parent, rehearsal port restriction, new-passenger provisioning, existing-email provisioning, and transactional identity approval. None was executed in this milestone. The first had passed in the prior targeted run; the other five were not established by that targeted run. Their nested tests and all four schema stages remain unexecuted here.

Authentication, authorization, account deletion, provider recovery, concurrency, advisory leases, Utah County and Kiribati/Betio ride lifecycles, cancellation, payment simulation, and historical fare/currency assertions were not newly validated. Historical results cannot substitute for the requested complete run.

## Cleanup and Security

No synthetic PostgreSQL cluster, workspace, lock, or runner was created, so there was no new database teardown or shutdown to verify. Final read-only checks showed port 5433 closed, no independent run directory, no runner lock, and the original PostgreSQL service still running with PID 3924.

The preserved legacy markerless directory remained present without the synthetic marker. No full before/after content hash was collected, so unchanged contents are not independently proven. The existing APK SHA-256 remained `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.

No original database connection was intentionally attempted and no original records were intentionally accessed; no independent packet capture was collected. No live Firebase, real account deletion, real financial transaction, ADB, physical-device, APK modification, deployment, or publication operation occurred. No original `.env` file or persistent Windows configuration was changed.

## Current-Milestone Readiness

| Area | Recommendation |
| --- | --- |
| Mandatory integrated preflight | NO-GO |
| Complete synthetic integrated regression | NO-GO; not started |
| Authentication and authorization security | NO-GO for complete integrated acceptance |
| Isolated account deletion security | NO-GO for complete integrated acceptance |
| Provider recovery and idempotency | NO-GO for complete integrated acceptance |
| Concurrent worker reliability | NO-GO for complete integrated acceptance |
| Firebase mock isolation | NO-GO for complete synthetic browser/Admin isolation |
| Failure-evidence retention | GO for the tested scope |
| Database isolation | GO for static/offline scope; integrated execution not started |
| PostgreSQL shutdown reliability | NO-GO for complete integrated acceptance |
| Utah County synthetic ride functionality | NO-GO for complete integrated acceptance |
| Kiribati synthetic ride functionality | NO-GO for complete integrated acceptance |
| Prepare updated synthetic Android APK | NO-GO pending separately authorized acceptance |
| Controlled physical Android testing | NO-GO |
| Live Firebase integration | NO-GO |
| Live account deletion | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

No PostgreSQL startup, source remediation, integrated retry, Android action, live Firebase operation, or live account deletion occurred.

## Readiness

| Area | Recommendation |
| --- | --- |
| Complete synthetic integrated regression validation | NO-GO: mandatory preflight failed; run not started |
| Authentication and authorization security | NO-GO for complete integrated acceptance; mock-only enforcement unverified |
| Isolated account deletion security | NO-GO for complete integrated acceptance; not rerun here |
| Provider timeout and restart recovery | NO-GO for complete integrated acceptance; prior synthetic evidence only |
| Concurrent worker reliability | NO-GO for complete integrated acceptance; prior targeted evidence only |
| Database isolation | NO-GO for this complete-run acceptance; static safeguards reviewed but no new cluster identity proof |
| PostgreSQL shutdown reliability | NO-GO for this milestone; no new shutdown measurement |
| Watchdog reliability | NO-GO for complete-run acceptance; no new run and historical timeout remains unexplained |
| Utah County synthetic ride functionality | NO-GO for complete-run acceptance; not executed |
| Kiribati synthetic ride functionality | NO-GO for complete-run acceptance; not executed |
| Prepare next controlled Android testing milestone | NO-GO pending a separately authorized successful synthetic integrated validation |
| Controlled physical Android execution | NO-GO |
| Live Firebase integration | NO-GO |
| Live account deletion | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

## Fresh Run 4e4454b2-c0e9-455d-907f-7dce042ea753

- Run verdict: **FAILED BEFORE SCHEMA PREPARATION**.
- Preflight started 2026-12-28T07:00:34.251Z.
- Cluster startup began 2026-12-28T07:00:35.835Z.
- `initdb.exe` reached 120000 ms and was terminated by the existing subprocess deadline.
- `initdb.exe` exit was observed as timeout status and late completion was ignored.
- Cleanup started 2026-12-28T07:02:41.015Z and completed in 792 ms.
- Runner exit code: 1.
- Test-process exit code: not applicable; no test process started.
- Four schema stages: not executed.
- Complete integrated test inventory: not executed.
- Six database-gated tests: not executed.
- Provider call counts, revoke/delete calls, simulated effects, and durable state transitions: not applicable.
- PostgreSQL stop request: not applicable; no cluster became owned and ready.
- PostgreSQL shutdown verification: not applicable; the 120-second shutdown deadline was not reached.
- Browser qualification immediately before this run passed: complete document, 2 React children, synthetic banner, Passenger/Driver/South Tarawa text, 0 exceptions, and ready observation in 12610 ms.
- Browser external requests: only Google Fonts, blocked with `net::ERR_NAME_NOT_RESOLVED`.

Evidence:

- Lifecycle: `.tarawa-run-evidence/4e4454b2-c0e9-455d-907f-7dce042ea753/lifecycle.jsonl`
- Lifecycle SHA-256: `D85F2022BA84A60A4B6413ED9BD8DAFF8F9F2510733C23D7D5187F440E68EEBA`
- Browser JSON: `protected-backups/2026-12-28-final-browser-qualification/browser-evidence.json`, SHA-256 `08100E0F929AE40137BB815303EA4D4408E3534992F6B10D4033F2B5092ECAE0`
- Browser screenshot: `protected-backups/2026-12-28-final-browser-qualification/browser-ready.png`, SHA-256 `68A826E22D447D634C00DDE4CD5CBF7A045DC4FA0D3F5B87B5F02C6804CA8691`
- Browser fixture: `protected-backups/2026-12-28-final-browser-qualification/browser-final.mjs`, SHA-256 `CF01B779A8D4086C42A84876F6345B3EAB550454D9D21822DE326FBFD4074C7B`

Post-run cleanup:

- Port 5433: closed.
- Runner lock: absent.
- Run-owned workspace: absent.
- No run-owned `node`, `initdb`, `pg_ctl`, or `postgres` process remained beyond the original service snapshot.
- Original `postgresql-x64-19` service: running PID 3924.
- Legacy markerless directory: present and unmarked.
- Existing APK: unchanged SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.
- No live Firebase operation, original database connection, real account, payment, deletion, ADB, physical-device, APK, deployment, or publication operation occurred.

## Current Fresh-Run Readiness

| Area | Recommendation |
| --- | --- |
| Actual synthetic browser execution | GO |
| Mandatory integrated preflight | NO-GO for integrated success; browser/infrastructure passed, cluster initialization failed |
| Complete synthetic integrated regression | NO-GO; stopped at initdb and no retry authorized |
| Authentication and authorization security | NO-GO for complete integrated acceptance |
| Isolated account deletion security | NO-GO for complete integrated acceptance |
| Provider recovery and idempotency | NO-GO for complete integrated acceptance |
| Concurrent worker reliability | NO-GO for complete integrated acceptance |
| Firebase mock isolation | GO for tested browser/backend scope; live Firebase remains NO-GO |
| Failure-evidence retention | PARTIAL: lifecycle/cleanup evidence retained, no test evidence produced |
| Database isolation | NO-GO for complete cluster/startup acceptance |
| PostgreSQL shutdown reliability | NO-GO for a new measurement; no cluster shutdown occurred |
| Utah County synthetic ride functionality | NO-GO for complete integrated acceptance |
| Kiribati synthetic ride functionality | NO-GO for complete integrated acceptance |
| Prepare updated synthetic Android APK | NO-GO pending separate authorization |
| Controlled physical Android testing | NO-GO |
| Live Firebase integration | NO-GO |
| Live account deletion | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

No integrated retry or source remediation is authorized by this milestone. Further changes and any new execution require separate explicit approval.
