# Evidence Cleanup Lock Isolation and Final Integrated Readiness Report

## Status

**NO-GO for a fresh complete synthetic integrated regression.** The evidence-cleanup lock collision was remediated and targeted, lock, and complete offline validation passed, but mandatory preflight found that the current existing APK is not the required historical artifact. The protected historical APK copy is preserved, and no APK was rebuilt or modified.

No fresh integrated runner was executed in this milestone. The previous integrated run remains the only run authorized for the evidence-cleanup stage and ended with 359/360 passes.

## Previous Integrated Evidence

- Previous report: `FINAL_QUALIFIED_SYNTHETIC_INTEGRATED_REGRESSION_REPORT.md`
- Previous report SHA-256: `C2F66AADE4D824A0F0FB72C3A05368D90627333DDD9348FA0CD02F1197628D6F`
- Previous integrated run ID: `fbc94cec-45df-4c2d-94e5-7d3bfabb406c`
- Total: 360; passed: 359; failed: 1; cancelled: 0; skipped: 0
- Test-process exit: 1
- Runner exit: 1
- PostgreSQL shutdown: 858 ms
- Cleanup: 2873 ms
- Port 5433: closed after cleanup
- Runner lock: absent after cleanup

## Exact Failed Test

- Test: `owned cleanup failure preserves evidence and permits only verified workspace removal`
- File: `tests/evidenceRetention.unit.test.mjs`
- Failure line: 184
- Lock-call line: 187
- Exact assertion or error: `EEXIST: file already exists, mkdir '<workspace>.tarawa-independent-synthetic\runner.lock'`
- Runner implementation stack: `scripts/run-isolated-regression.mjs:694`
- Parent hierarchy: top-level evidence test, no subtest parent
- Test number: 123 in the evidence-retention suite; suite counts were 10 passed and 1 failed

Retained structured evidence showed that the test started, the `acquireRunnerLock` call encountered an existing repository runner lock, and the suite then failed as `testCodeFailure`.

## Confirmed Collision Mechanism

The integrated runner acquired `.tarawa-independent-synthetic\runner.lock` and held it for the complete test process. The evidence-cleanup fixture resolved a project-scoped workspace and then derived `runner.lock` by replacing that workspace's run directory with its parent directory. It therefore attempted to acquire the same lock already owned by the integrated runner.

The defect is **incorrect test-fixture lock isolation**, not a genuine integrated runner-lock implementation defect. The runner and test command used serial execution, and inherited environment configuration was not needed to cause the collision.

## Remediation

The evidence-retention test now acquires a unique test-specific lock beneath a fresh OS-temporary fixture root:

- `evidenceRoot` is created with `fs.mkdtemp`.
- Test lock: `path.join(evidenceRoot, 'runner.lock')`.
- Test cleanup removes only the test-owned fixture and test lock.
- The repository-integrated runner lock remains untouched.
- A separate adjacent fixture defect was corrected so the test initializes the project synthetic parent only when absent and removes that parent only if it created it and it is empty.

The runner implementation, exclusive lock enforcement, ownership checks, cleanup allowlists, application business logic, and database/Firebase isolation were not weakened.

## Protected Source Evidence

| Artifact | Original SHA-256 | Updated SHA-256 |
|---|---|---|
| `tests/evidenceRetention.unit.test.mjs` original lock-isolation change | `B6528C6654D2FECB3BC3BDC6DB5CD3A4E135B485CB9640EB41ABD4AAD72F3753` | `35811E26B4739CAC8368971F8689F8D5CD2838112BEC9672735E7A1594FD5CAB` |
| `tests/evidenceRetention.unit.test.mjs` after adjacent fixture fix | `35811E26B4739CAC8368971F8689F8D5CD2838112BEC9672735E7A1594FD5CAB` | `7814DD379AD6C91736D73E3BE0C84B5421D695DD5E65AB6E7339EC01470B19` |

Protected backups:

- `protected-backups/2026-12-28-runner-lock-collision/tests_evidenceRetention.unit.test.mjs.before-remediation.bak` - SHA-256 `B6528C6654D2FECB3BC3BDC6DB5CD3A4E135B485CB9640EB41ABD4AAD72F3753`
- `protected-backups/2026-12-28-runner-lock-collision/tests_evidenceRetention.unit.test.mjs.before-parent-fix.bak` - SHA-256 `35811E26B4739CAC8368971F8689F8D5CD2838112BEC9672735E7A1594FD5CAB`

## Lock and Evidence Validation

- Exact evidence-retention suite in isolation: 11 passed, 0 failed, 0 skipped, exit 0.
- Exact evidence-retention suite with a synthetic real outer runner lock held: 11 passed, 0 failed, 0 skipped, exit 0; owner bytes remained unchanged until verified owner cleanup.
- Combined evidence and runner-safety suite: 51 passed, 0 failed, 0 skipped, exit 0.
- Windows runner-lock smoke: passed; exclusive acquisition, duplicate rejection, owner release, and reacquisition verified.
- Main repository runner lock was absent after cleanup.
- Test-owned lock resources were absent after cleanup.
- No unknown or unrelated lock was modified.

The failure-evidence and cancellation tests retained meaningful nonzero child outcomes and sanitized structured evidence.

## Complete Offline Regression

- Offline run ID: `4301c57c-2b84-4df2-90e9-635d810e2293`
- Total: 377
- Passed: 371
- Failed: 0
- Skipped: 6
- Todo: 0
- Duration: 114350.7235 ms
- Exit: 0

The six skips were explicitly represented in the offline structured evidence. No unexplained timeout or failure remained.

## TypeScript, Lint and Builds

- `npm run lint`: PASS, exit 0
- `npm run build`: PASS, exit 0; existing Vite chunk-size warning only
- `npm run build:offline-mobile`: PASS, exit 0; existing Vite chunk-size warning only
- Normal browser startup: PASS on `127.0.0.1:3000`, app title `Tarawa Ride — Ride-Hailing Platform`; temporary server stopped
- Browser startup on port 4173 was not used because the application server uses port 3000 with the standard dev command

## Mandatory Preflight Decisions

| Requirement | Decision | Evidence |
|---|---|---|
| Previously failed test passes in outer-lock context | GO | 11/11 pass; outer lock owner unchanged |
| Windows lock lifecycle | GO | duplicate rejection, release, reacquisition pass |
| Main runner exclusive lock protection | GO | combined runner-safety suite 51/51 |
| Genuine competing runner rejection | GO | duplicate lock test pass |
| Failure-evidence retention | GO | evidence suite pass |
| Complete offline regression | GO | 371 passed, 6 skipped, 0 failed |
| TypeScript/lint/build | GO | lint and both builds exit 0 |
| Ports 4173, 9222, 5433 closed | GO | no listeners found after cleanup |
| PostgreSQL original service preserved | GO | `postgresql-x64-19` remained Running |
| PostgreSQL 5433 isolated | GO | 5433 listener absent |
| Legacy markerless directory | GO | preserved legacy path remained present |
| Existing APK SHA-256 | NO-GO | required `F954...`; current output `C574...` |
| Updated APK preparation | NO-GO | no rebuild or replacement performed |
| Complete synthetic integrated regression | NO-GO | mandatory APK mismatch and no second integrated authorization granted |

## APK Preservation

- Required existing APK SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`
- Protected prior APK copy SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`
- Current `android-offline/app/build/outputs/apk/debug/app-debug.apk` SHA-256: `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`

No APK rebuild, install, launch, ADB command, or physical-device operation was performed. The mismatch is historical uncertainty and is a preflight stop condition.

## Cleanup and Isolation

- `.tarawa-independent-synthetic` absent after cleanup.
- Main synthetic runner lock absent.
- Test-owned lock resources absent.
- Normal and synthetic web servers were stopped.
- Ports 3000, 4173, 9222, and 5433 had no retained listener.
- Original PostgreSQL service `postgresql-x64-19` remained Running.
- Port 5433 listener absent; no synthetic cluster remained active under this milestone.
- Preserved legacy markerless directory at `C:\Users\tebak\AppData\Local\Temp\TarawaRideSynthetic-2aaad794-a2d8-4fc2-a357-e2b523600ced` remained present.
- No original `.env`, persistent environment setting, live Firebase credential, live account, financial operation, or original database operation was performed.

## GO/NO-GO Recommendations

| Area | Recommendation |
|---|---|
| 1. Evidence cleanup lock isolation | GO |
| 2. Main runner exclusive lock protection | GO |
| 3. Failure-evidence retention | GO |
| 4. Complete offline regression | GO |
| 5. Mandatory integrated preflight | NO-GO due APK mismatch |
| 6. Complete synthetic integrated regression | NO-GO; no run executed |
| 7. Isolated account deletion security | LIMITED GO: previous database evidence passed, final suite remains unexecuted post-remediation |
| 8. Provider recovery and concurrency reliability | LIMITED GO: historical evidence passed; complete post-remediation integrated suite not run |
| 9. Utah County synthetic ride functionality | LIMITED GO: offline/build coverage passed; final integrated suite not run |
| 10. Kiribati synthetic ride functionality | LIMITED GO: offline/build coverage passed; final integrated suite not run |
| 11. Readiness to prepare an updated synthetic Android APK | NO-GO pending explicit authorization and protected APK plan |
| 12. Controlled physical Android testing | NO-GO |
| 13. Live Firebase integration | NO-GO |
| 14. Live account deletion | NO-GO |
| 15. Google Play internal testing | NO-GO |
| 16. Apple App Store publication | NO-GO |

## Remaining Risks

- The current APK output differs from the historical required APK hash, even though the protected historical copy remains intact.
- A complete fresh integrated run was not executed after remediation, so the 359/360 historical baseline remains the latest integrated result.
- Browser startup qualified normal server startup and title rendering, but a complete browser lifecycle was not executed in this preflight.
- PostgreSQL initdb/schema timing and integrated shutdown timing remain unmeasured for a post-remediation integrated run.
- Live Firebase, live accounts, payments, device testing, publishing, and ADB remain outside scope.

## Final Acceptance

No complete synthetic integrated regression was run. The lock-remediation, targeted test, runner-safety, offline regression, lint, builds, browser startup, and cleanup validations that are permitted by the current preflight state are complete. A future integrated run is blocked until the APK preservation/mismatch issue is explicitly resolved by the owner and the resulting mandatory GO decision is established.
