# APK Baseline Reconciliation and Final Integrated Validation Report

## Status

**GO for APK baseline integrity and complete synthetic integrated regression.** One fresh controlled integrated run completed successfully. No more integrated retries were performed.

## Previous Milestone

- Previous report: `EVIDENCE_CLEANUP_LOCK_ISOLATION_AND_FINAL_INTEGRATED_READINESS_REPORT.md`
- Previous report SHA-256: `B1893E7D818A2F7EB2839ADA0F6908CC7D6EFCFEF9D5FC4B832DC22895BBA09A`

## APK Provenance

Two distinct authorized artifacts are now reconciled:

| Artifact | Path | Size | SHA-256 | Status |
|---|---|---:|---|---|
| Earlier synthetic APK | `protected-backups/2026-12-28-synthetic-android-remediation/previous-app-debug.apk` | 19,752,062 bytes as previously recorded | `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6` | Protected historical artifact |
| Authorized newer synthetic APK | `android-offline/app/build/outputs/apk/debug/app-debug.apk` | 18,059,264 bytes | `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803` | Authorized current synthetic build |

The earlier F954 size recorded in historical reports was 19,752,062 bytes. The protected F954 copy is SHA-256 verified.

The C574 build report is `reports/offline-synthetic-apk-build-and-readiness-2026-12-28.md`. Its SHA-256 is `2AA816A3BBF002166B96C5B8D06754F2ABE8687D3E056649FEB192EF45B562E5`, and the matching sidecar is present and exact.

The build record establishes:

- Project: `android-offline`
- Command: `gradlew.bat --offline --no-daemon --max-workers=1 assembleDebug`
- Started: 2026-12-28 21:01:48.9708962 UTC
- Finished: 2026-12-28 21:05:32.1356462 UTC
- Duration: 223.16 seconds
- Exit: 0
- Result: `BUILD SUCCESSFUL`
- Package: `com.tarawaride.app.offline`
- Version/name: `1.0` / `1`
- Min SDK: 26
- Target/compile SDK: 37
- APK signature: v2 verified
- Signer certificate SHA-256: `B45B835277FDECD1889065F6AAFC6F9CA4354110BB1BB01D25362B5586E17D68`

Read-only `aapt` inspection confirmed the offline package identity and version. `apksigner` verified the C574 APK with one Android Debug RSA signer.

## Mismatch Classification

The mismatch is an **historical baseline transition**, not evidence of an unauthorized replacement.

C574 was built once through an explicitly authorized offline Gradle build, preserved with a matching checksum sidecar, statically verified, and documented with exit 0 and exact package/version metadata. F954 is an earlier synthetic artifact retained as a protected historical copy and appears in earlier reports and in `STAGE_A_RECONSTRUCTED_VERIFIER.mjs` as the Stage-A reconstructed verifier pin.

No active rollback requirement or executable runner baseline requiring F954 was found outside that historical Stage-A verifier context. No source, executable baseline, `.env`, permission, or APK file was changed during reconciliation.

## Protected Backup and ACL Evidence

The earlier F954 artifact remains protected under `protected-backups/2026-12-28-synthetic-android-remediation/previous-app-debug.apk` and its hash is unchanged.

The current C574 output retains its matching `.sha256` sidecar. The workspace current output and protected F954 copy both remain normal repository owner ACLs; no APK permission or backup permission was modified.

No C574 protected backup metadata was created or changed, and no hash was silently added to an allowlist.

## Focused Baseline Validation

Focused Android/APK enforcement tests: 32 passed, 0 failed, 0 skipped, exit 0.

Verified behavior included:

- Offline package and synthetic isolation.
- Absence of live network/location permissions.
- APK/package parser mismatch rejection.
- Missing, malformed or incorrect installed-APK evidence rejection.
- Unauthorized transport rejection.
- Historical evidence distinction from present cleanup evidence.
- Synthetic report persistence and checksum integrity.

Unexpected hashes remain rejected by mismatch assertions. No ignore-hash or global baseline-bypass option was introduced.

## APK and Baseline GO/NO-GO

- Authorized newer C574 provenance: GO
- Historical F954 preservation: GO
- Current C574 byte integrity: GO
- Protected backup integrity: GO
- Android package identity and signature: GO
- APK baseline enforcement without hash weakening: GO

## Integrated Run

- Fresh integrated run ID: `cab52e55-f9c1-43ee-9d47-d8151514aee4`
- Start: 2026-12-29T07:28:48.788Z
- Test start: 2026-12-29T07:29:56.809Z
- Test completion: 2026-12-29T07:33:43.514Z
- Test elapsed: 226706 ms
- Test inventory: 400 tests
- Passed: 400
- Failed: 0
- Cancelled: 0
- Skipped: 0
- Todo: 0
- Test duration: 225597.7882 ms
- Test-process exit: 0
- Runner exit: 0

## Schema and Database Preparation

All four schema stages passed:

- `tarawa_auth_synthetic_test`: exit 0
- `tarawa_ride_rehearsal_test`: exit 0
- `tarawa_account_deletion_synthetic_test`: exit 0
- `tarawa_deletion_rollback_test`: exit 0

PostgreSQL initialization completed successfully within the 120-second deadline. Startup verified independently through `postmaster.pid` and the loopback listener.

## Database-Gated and Security Results

All previously database-gated suites were enabled and passed. The account-deletion database suite passed 13 subtests plus its parent suite. Its synthetic provider qualification recorded:

- After timeout: one revoke call, one delete call, one simulated effect, status `retry`, no active lease, session revoked.
- After restart: two revoke calls, two delete calls, one simulated effect, status `completed`, durable provider result present, session revoked, retention verified.
- Pool teardown: before `2/2/0`, after `0/0/0`.

Stale-worker rejection, concurrent worker leases, account guards, durable transitions, retention, auth/session revocation, provider recovery and idempotency passed as part of the 400-test inventory.

## Evidence Cleanup and Lock Isolation

The previously failed test passed in the integrated outer-lock context:

- `owned cleanup failure preserves evidence and permits only verified workspace removal`
- Result: passed, 338.1289 ms
- Evidence-retention suite: 11/11
- Combined lock/evidence suite: 51/51
- Main runner lock remained protected by exclusive acquisition.
- Test-owned lock resources used independent fixture ownership and cleanup.

## Build and Offline Validation

- Complete offline regression baseline: 371 passed, 6 skipped, 0 failed, exit 0
- Focused Android/APK validation: 32 passed, 0 failed, exit 0
- TypeScript/lint: passed, exit 0
- Production web build: passed, exit 0
- Offline web build: passed, exit 0
- Android build: explicitly skipped by authorization
- Production and synthetic bundle separation remained distinct

## Timing and Cleanup

- initdb: approximately 31.5 seconds, exit 0
- Test execution: 226706 ms
- PostgreSQL stop request: 161 ms
- PostgreSQL shutdown: 1791 ms
- Cleanup: 3045 ms
- Postmaster PID: 11988
- Shutdown observations: PID file missing, listener closed, process gone
- Port 5433: closed after cleanup
- Ports 4173 and 9222: closed
- Runner lock: absent
- Independent synthetic workspace: absent
- Run-owned evidence: retained under `.tarawa-run-evidence/cab52e55-f9c1-43ee-9d47-d8151514aee4`
- PostgreSQL cluster: removed with verified cleanup

## Retained Evidence Hashes

- `lifecycle.jsonl`: `C62A7FAA594B6FB87515C5037FAD9E923D2ABC97A5045011E17A48545EB23F9E`
- `tests.jsonl`: `3C35ADCE38AEEF3846BFC4C61E5D7E944FE7F23594F5842E59346D8A173AB4C3`
- `process-output.jsonl`: `018FF62731B3681BA65C4070141592C2907B8F958375533677764CB576DCF3AE`

## Preservation and Security

- Original PostgreSQL service `postgresql-x64-19`: remained Running/Automatic
- No original PostgreSQL database or port 5432 endpoint was used
- Preserved legacy markerless directory remained present
- Current C574 APK unchanged
- Protected F954 APK unchanged
- No APK permissions changed
- No APK rebuild, restore, replacement, installation or launch occurred
- No ADB, physical-device, live Firebase, live account deletion, financial transaction, deployment or publication occurred
- Live account deletion remained disabled behind HTTP 503 protection

## Mandatory Preflight Decisions

| Requirement | Decision |
|---|---|
| Reconciled APK baseline | GO |
| Earlier APK preserved | GO |
| Current APK preserved | GO |
| Evidence cleanup 11/11 | GO |
| Combined lock/evidence 51/51 | GO |
| Offline regression | GO |
| TypeScript/lint/build | GO |
| Main runner exclusive lock | GO |
| Competing runner rejection | GO |
| Browser/backend Firebase isolation | GO |
| Failure evidence | GO |
| Cancellation/watchdog | GO |
| Database isolation | GO |
| Independent ownership and cleanup | GO |
| Port 5433 availability and closure | GO |
| Original PostgreSQL service preservation | GO |
| Legacy directory preservation | GO |
| Live account deletion 503 protection | GO |
| Complete synthetic integrated regression | GO |

## GO/NO-GO Recommendations

| Area | Recommendation |
|---|---|
| APK baseline integrity | GO |
| Complete integrated regression | GO and completed: 400/400 |
| Isolated account deletion security | GO |
| Physical Android testing | NO-GO without separate approval |
| Live Firebase integration | NO-GO |
| Live account deletion | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

## Remaining Risks

- C574 static/durable build validation is complete, but runtime physical-device behavior remains unverified.
- F954 remains a historical/Stage-A baseline, while C574 is the newly proven offline synthetic build.
- No Android build or physical-device operation occurred under this milestone.
