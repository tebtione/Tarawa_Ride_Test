# Native Cancellation Remediation and Offline Preflight Readiness Report

## Decision

**LIMITED OFFLINE GO.** The cancellation fixture is remediated and the required offline qualification passed. Mandatory integrated preflight is **GO only as a read-only, offline preflight**, while one controlled synthetic integrated run and any live operation remain separately approved milestones.

## Baseline and Contract

Previous diagnostic report: `CANCELLATION_SUBPROCESS_ROOT_CAUSE_DIAGNOSTIC_REPORT.md`.
Previous diagnostic report SHA-256: `E7DEC793E1877AA51520141277898F6096B60D1347F6382A8B610E558943EEF9`.

The original fixture did not request cancellation. It registered a never-settling test and returned the five-second watchdog path. It is not evidence that Node.js could not process explicit cancellation. The fixture contract is **explicit test cancellation initiated by the test or enclosing test controller**, with retained failure evidence. It is not an automatic-runner or watchdog-cancellation contract.

Confirmed native mechanism: `AbortController` plus the native `node:test` `signal` option. On this installed Node.js `v26.15.0`, `TestContext.signal` is an `AbortSignal`. A readiness barrier is used before `AbortController.abort(...)`. The native result is `testAborted`; the enclosing parent correctly reports `subtestsFailed`.

## Remediation

Modified test: `tests/evidenceRetention.unit.test.mjs`.

The fixture now:

1. Creates an `AbortController` and passes `controller.signal` to the canceled child test.
2. Resolves a readiness promise only after the child callback starts.
3. Emits `MARK:cancellation-requested` immediately before `controller.abort(...)`.
4. Uses the child TestContext abort signal to emit `MARK:cancellation-acknowledged`.
5. Awaits the child test promise and retains its natural nonzero process outcome.
6. Asserts `testAborted` for the child and `subtestsFailed` for the enclosing parent.
7. Asserts complete journal evidence and `timedOut: false`.

No production cancellation behavior, assertion weakening, successful-exit forcing, deadline increase, security setting, or runner implementation was changed.

Original SHA-256 before cancellation diagnostics: `13DF4C073CBCDBF0A496048636CD17458F5A5F4ED8FF7AAD270E6F21158EA433`.

Pre-remediation backup: `protected-backups/2026-12-27-db-isolation-hardening/tests_evidenceRetention.unit.test.mjs.before-native-cancellation-remediation.bak`.
Pre-remediation backup SHA-256: `25C6269498C084DD9E0D14DAE5C56F8B305A95FD12C0C94DC429EE3E47E0B3ED`.

Updated fixture SHA-256: `B6528C6654D2FECB3BC3BDC6DB5CD3A4E135B485CB9640EB41ABD4AAD72F3753`.

The exact original diagnostic fixture remains preserved in the earlier backup and in the diagnostics report. The prior attempted fixture remains available in Git/history evidence and was not silently reverted.

## Targeted Cancellation Validation

Targeted run: `node --import tsx --test --test-name-pattern="canceled child result remains a failure" tests/evidenceRetention.unit.test.mjs`.

Observed once:

| Measurement | Result |
| --- | --- |
| Outer elapsed | 349 ms |
| Spawn | 70 ms |
| Exit | 306 ms |
| Close | 306 ms |
| Exit code | 1 |
| Signal | null |
| Timeout | false |
| Readiness/request marker | `MARK:cancellation-requested` |
| Acknowledgment marker | `MARK:cancellation-acknowledged` |
| Canceled child result | `testAborted` |
| Enclosing parent result | `subtestsFailed` |
| Journal complete | true |
| Journal process success | false |

The full evidence-retention suite ran once and passed 11/11 tests:

- 11 passed
- 0 failed
- 0 cancelled
- 0 skipped
- duration 12058.6948 ms

The canceled-child case in that suite observed 452 ms outer elapsed, exit at 382 ms, close at 382 ms, complete journal, `testAborted`, and `subtestsFailed`. Its deterministic request and acknowledgment markers were present.

## Evidence-Retention Coverage

The 11-test suite covers:

- successful execution and cleanup
- failed child and independent parent
- watchdog timeout and partial progress
- late stream output
- evidence creation failure
- unfinished journal
- unexpected nonzero exit
- journal write failure
- structured inventory validation
- canceled child and enclosing parent
- cleanup failure evidence preservation

The suite retained complete evidence for successful and failed executions, rejected incomplete evidence as unsuccessful, and verified cleanup-failure behavior. No incomplete journal was interpreted as success.

## Firebase Mock Isolation

Modified test: `tests/firebaseSyntheticIsolation.unit.test.mjs`.
Updated SHA-256: `B17C3F6385071811D1CE78EB51EAC4408AF2AD8F8141E548BBD03E5C80B261D7`.

| Requirement | Result |
| --- | --- |
| Explicit mock-provider selection | PASS |
| Missing or invalid mock configuration | PASS |
| Mock initialization failure | PASS |
| Accidental production-provider selection | PASS |
| Credential discovery/fallback rejection | PASS |
| Subprocess configuration loss | PASS |
| Module initialization order | PASS |
| Worker restart/retry behavior | PASS, 2 synthetic child restarts |
| Live Firebase SDK imports | PASS, blocked and counted |
| Outbound network operations | PASS, `fetch` guarded and no calls observed |
| Ordinary production delegation | PASS, unchanged production path |

Firebase synthetic isolation suite count:

- 7 passed
- 0 failed
- 0 cancelled
- 0 skipped
- duration 868.3176 ms

The actual module-init guard blocked `firebase-admin/app` and `firebase-admin/auth`, replaced `globalThis.fetch`, and observed zero live imports and zero network calls. Missing child configuration rejected the synthetic module. The worker case ran twice in separate child processes and observed no live imports or network calls.

## Focused Offline Acceptance

Authorized command: `npm run test:offline:serial -- --focused`.

Result:

- 97 passed
- 0 failed
- 0 cancelled
- 0 skipped
- duration 38794.9264 ms

This profile passed runner-lock, ownership, reparse-point, credential blanking, sanitized-output, PostgreSQL startup mock, watchdog, restricted-role, and offline database-isolation tests. Port 5433 remained closed and no PostgreSQL cluster was started.

## Complete Offline Regression

Authorized command: `npm run test:offline:serial`.

Result:

- 334 total
- 328 passed
- 0 failed
- 6 skipped
- 0 cancelled
- duration 106446.5621 ms

The six skips require excluded database-backed or explicit isolated modes. No database-backed test or live service scenario was executed.

Latest evidence directory: `.tarawa-run-evidence/9fa811ff-eeca-4207-b965-b423c200f3e6`.
Focused evidence directory: `.tarawa-run-evidence/0a5391a2-66bc-40e9-85ed-98d095ef4afc`.
The offline runner retained `console.log`, lifecycle JSONL, process output, and structured test evidence. These are existing workspace evidence artifacts and were not deleted.

## Build Validation

- TypeScript lint: PASS, `tsc --noEmit`, exit 0.
- Production web build: PASS, 1744 modules transformed, exit 0. Existing large-chunk warning remains.
- Offline-synthetic web build: PASS, 1744 modules transformed, exit 0.
- Production bundle synthetic-marker check: 0 files contained `synthetic-offline-driver`.
- Offline-synthetic bundle marker check: the synthetic marker was present in the offline bundle.
- Android build/APK rebuild/sync: not executed.

## Source and Runner Hashes

- `scripts/run-isolated-regression.mjs`: `9688619D28E02F3A63CB4B16413F3C0F79F15D978231A8D094E79A8805571104`
- `scripts/synthetic-test-reporter.mjs`: `13E20FDBC42F69AE59CDF1D02EE424D9C44D25B6D73412B0EBFFFBE56485BCF9`
- `scripts/durable-test-output.mjs`: `107407B27EF68443443DBBB5C16F2C5C801F6CB47C82A6293F740409D441D4B0`
- Existing APK: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`

## Final Read-Only Preflight

- Fail-closed Firebase mocking: PASS for the tested offline scope.
- Live-provider fallback prevention: PASS for the tested synthetic/module/subprocess scope.
- Failure-evidence retention: PASS in the focused suite.
- Cancellation lifecycle: PASS for explicit native `AbortController` cancellation.
- Evidence cleanup: PASS in the focused cleanup test.
- Parent-child test capture: PASS; child `testAborted` and parent `subtestsFailed` were recorded.
- Source baseline: the remediated fixture and Firebase test hashes are recorded; unrelated worktree state was preserved.
- Database isolation: PASS for offline tests and mock startup checks.
- Independent workspace ownership: PASS for the offline runner's focused ownership checks.
- Runner-lock safeguards: PASS in focused qualification.
- Watchdog configuration: PASS in focused mock/timeout checks.
- Existing 120-second PostgreSQL shutdown verification deadline: source remains unchanged and was not exercised because database testing is prohibited.
- Live account-deletion gate: source hard-codes `liveDeletionEnabled: false` and returns HTTP 503.
- Existing APK: unchanged hash verified.
- Port 5433: 0 listeners.
- Port 5432: original listener remains present, but no connection or service operation was performed.
- Original `postgresql-x64-19` service: remained running as PID 3924.
- Runner lock: absent.
- Legacy markerless directory: remained present and unmodified; no ownership marker was added.
- No live Firebase operation or credential acquisition occurred.
- No ADB, physical device, Android build, APK modification/install/launch, deployment, or publication occurred.
- No original `.env`, persistent Windows environment, virtual memory, security setting, or database record was modified.

## Remaining Risks and Blockers

The exact internal resource responsible for the abandoned original never-canceling fixture remains outside this milestone's observed evidence. The current fix establishes supported explicit cancellation, not a repair of an unknown watchdog resource. One more full database-backed integrated run remains prohibited until separately approved. No live provider or live account-deletion qualification is claimed.

## Readiness Recommendations

| Area | Recommendation |
| --- | --- |
| 1. Cancellation fixture correctness | GO for explicit native cancellation |
| 2. Windows subprocess reliability | GO for the stated 5-second synthetic and evidence scope |
| 3. Failure-evidence retention | GO for the focused suite |
| 4. Evidence cleanup | GO for the focused ownership and cleanup suite |
| 5. Fail-closed Firebase mocking | GO for offline qualification only |
| 6. Complete offline regression | GO |
| 7. Mandatory integrated preflight | GO for read-only preflight; no integrated execution |
| 8. One controlled synthetic integrated run | NO-GO pending separate approval |
| 9. Physical Android testing | NO-GO |
| 10. Live Firebase integration | NO-GO |
| 11. Live account deletion | NO-GO |
| 12. Google Play internal testing | NO-GO |
| 13. Apple App Store publication | NO-GO |

No further run, integrated database execution, live Firebase operation, Android action, account deletion, deployment, or publication is authorized by this milestone.
