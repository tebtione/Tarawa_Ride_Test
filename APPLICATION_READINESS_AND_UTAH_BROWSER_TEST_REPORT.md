# Application Readiness And Utah Browser Test Report

## Decision

**NO-GO.** Account deletion is temporarily disabled, not fixed end to end. The requested durable provider retry, protected identity reference, and pending-account access controls are not implemented or validated. Because a security-critical deletion workflow remains unresolved, the requested Utah browser phase was not started. No screenshots were captured in this task.

## Account-Deletion Root Cause

In `server.ts`, the existing authenticated `DELETE /api/me` handler creates a pending job and fingerprint-only outbox rows, deletes local identity links and user data, and marks the job and outbox completed inside the database transaction before Firebase cleanup. Firebase revocation/deletion occurs afterward only for a Google-authenticated request; its errors are caught and the handler can still return `{ ok: true, deleted: true }`. A UID fingerprint cannot be used to address a later Firebase retry. The old mutation block also deletes payout, safety, and reward records despite a stated financial/safety/audit retention requirement; a reviewed retention design is needed before enabling it.

## Implemented Safeguard

- The route retains `requireAuth`, its existing CSRF check, and explicit `DELETE` confirmation. Immediately afterward, an unconditional closed safety gate returns HTTP **503** before the existing database/provider mutation block. No route mutation or deletion is initiated while the gate is closed.
- The unsafe historical implementation remains in source behind that closed gate for reference. It must not be re-enabled by changing the constant until the full workflow and security review are complete. Account deletion is unavailable for all accounts while this safeguard is deployed.
- No schema or migration was changed or applied. No new raw Firebase UID, credential, token, or personal-information store was added. Existing identity-link access controls and retention properties were not independently verified. Existing pending jobs, if any, were not inspected and their access restrictions were not changed.
- The focused tests include an isolated execution of the actual TypeScript route handler with fake request/response objects and no database or provider globals. It returns 503 and does not echo the fixture UID. A source-order regression verifies that the closed gate precedes the premature completion code. The tests do not exercise real `requireAuth`, a real transaction, or provider cleanup.

## Secure Retry: Not Implemented

The requested successful deletion, provider-failure handling, retries, duplicate/interrupted processing, secure reference lifecycle, and pending/deleted-account access restrictions remain **NOT TESTED / NOT IMPLEMENTED**. The repository currently has neither an integrated retry worker with an atomic claim nor a usable outbox identity reference. Its authenticated WebSocket clients cache identity, so cross-instance pending-account invalidation needs a fail-closed design before work can be enabled.

A future design must keep a minimal, access-restricted, resolvable identity reference only as long as needed for verified provider cleanup, never log it, and remove or securely retire it after completion under an approved retention policy. The existing identity link might be a starting point, but its shared database-role access and retention are not proven adequate. A one-way fingerprint alone cannot service a retry. The design also needs durable idempotency/leases, provider-error sanitization, cross-project and privileged-role guards, session and WebSocket invalidation across instances, and preservation or approved anonymization of financial, ride, safety and audit data. No provider mock is a substitute for proving the eventual database and deployment access boundaries.

## Modified Files And Backups

| Absolute path | SHA-256 |
| --- | --- |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\server.ts` | `C376730C49398540E58DB612D1703EABA7B03ED6B042BC2ED26CFFC07E6696C4` |
| `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\tests\identityWorkflow.unit.test.mjs` | `897E99453B725D24704093B5DE4516D8A631D7F070BFD9CDFD9E1A0915889FFB` |

Before edits, the source files and neighboring schema/auth/registration files were copied to `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\protected-backups\2026-12-27-account-deletion`; each hash matched its source and backup files were marked read-only. TypeScript backup copies were renamed with `.ts.bak` suffixes after the compiler initially picked up `.ts` copies; hashes remained unchanged. The directory ACL lists `SALUT\tebak`, SYSTEM, and Administrators. No migration file was prepared or applied.

Original SHA-256 values for the modified files were `1EE71C839E076674A99E36637AB998514C16866C67274DF5AC02FA97ACC24CE1` for `server.ts` and `DA45FBF99C441A38DE815871578234F2804F4945E4FAF85B5808B6AB8FDD5877` for `tests\identityWorkflow.unit.test.mjs`.

## Account-Deletion Tests

Focused identity suite: **7 passed, 0 failed**. The new ordering regression initially failed on the original code and passed after the gate was added. The sandboxed handler test verifies the closed 503 path. The following requested end-to-end cases remain untested because no retry workflow exists: successful deletion, temporary/permanent provider failures and retry, duplicate requests, interruption, missing/invalid protected reference, cross-project execution, pending-account access and provider-log leakage. These are blockers, not passes.

## Utah Browser Lifecycle

All steps below are **NOT RUN** because Phase 1 remains security-critical and incomplete. Existing prior synthetic API tests are not substituted for browser evidence.

| Step | Requested browser check | Result |
| ---: | --- | --- |
| 1 | Select United States and Utah County | NOT RUN |
| 2 | Select pickup and destination | NOT RUN |
| 3 | Synthetic GPS and geofence | NOT RUN |
| 4 | Fare estimate | NOT RUN |
| 5 | Vehicle category | NOT RUN |
| 6 | Confirm ride request | NOT RUN |
| 7 | Driver goes online | NOT RUN |
| 8 | Driver receives and accepts | NOT RUN |
| 9 | Passenger sees driver assignment | NOT RUN |
| 10 | Driver confirms arrival | NOT RUN |
| 11 | PIN generated and validated | NOT RUN |
| 12 | Start with correct PIN | NOT RUN |
| 13 | Complete ride | NOT RUN |
| 14 | Simulated payment | NOT RUN |
| 15 | Simulated receipt and zero paid | NOT RUN |
| 16 | Passenger and driver history | NOT RUN |
| 17 | Driver availability after completion | NOT RUN |
| 18 | Duplicate booking, invalid PIN, and invalid transitions | NOT RUN |

Mobile/desktop browser layout, sticky headers, GPS controls, keyboard focus, readable labels, status transitions, and payment warnings were not rechecked. No new screenshots or screenshot hashes exist. No native Android behavior was tested.

## Other Validation

- Focused Kiribati synthetic checks: **4 passed, 0 failed**, covering passenger/driver matching, Kiribati simulation locations, polygon geofences, and a synthetic passenger/driver lifecycle. These are API/unit checks, not browser UI evidence.
- Applicable serial offline regression run: **227 reported, 221 passed, 1 failed, 5 skipped**; five additional safety exclusions were filtered out. The failure was the previously intermittent `observer independently rejects a process owned by the wrong account`; the run filtered out the detailed assertion message. That case subsequently passed in isolation, but its root cause remains unconfirmed and the full-run failure is not erased.
- The five skipped cases require database-backed authentication or rehearsal fixtures; both enabling environment flags were set to `0`. The five retained safety exclusions are the four watchdog-child cases and the synthetic pipe-job harness. No unsafe test was run to increase the count.
- `npm run lint` passed (`tsc --noEmit`), and VS Code diagnostics reported no errors in the modified files. `git diff --check` reported no whitespace error, with a Git LF/CRLF warning for `server.ts`.
- Production and offline-synthetic Vite web builds passed in disposable output directories using a copied Vite config and assets; temporary output was removed. The `synthetic-offline-driver` marker was absent from the production JavaScript and present in the synthetic JavaScript. This is a one-marker separation check, not a complete security audit. Both builds reported the existing >500 kB chunk warning.
- No browser, Android emulator, ADB command, physical device, Firebase, PostgreSQL, or payment endpoint was used. No database or Git destructive operation was performed.

## Cordova And Vendor Findings

No new browser or native log evidence was collected. The prior Utah device report recorded missing `public/cordova.js`, `public/cordova_plugins.js`, and `libmagtsync.so` messages, with functional impact inconclusive. Those historical observations are not current-build or browser findings.

## APK Preservation And Publication

The existing APK remains `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android-offline\app\build\outputs\apk\debug\app-debug.apk`, size `19,752,062` bytes, SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`. The package `com.tarawaride.app.offline` was established by earlier local inspection and is bound to the unchanged hash. It was not rebuilt, installed, or launched. A future Android build is required to incorporate later frontend/native changes; the present change is server-side and still requires deployment before it affects a running backend.

Google Play internal testing remains **NO-GO** for a release-readiness claim while deletion is unavailable, the browser/native workflows are unverified, live-service isolation is unresolved, and a release-signed AAB and store disclosures are not prepared. iOS/TestFlight remains **NO-GO** pending the same application work plus macOS/Xcode, Apple signing, and privacy review.

## Exact Next Development Task

Design and implement the durable deletion transaction and restricted identity reference, including atomic duplicate handling and worker leases, fake-provider success/failure/idempotency tests, and fail-closed pending-account checks for REST and cross-instance WebSocket delivery. Specify and review financial/safety/audit retention and database-role/key boundaries; prepare any migration against isolated fixtures only. Keep the 503 gate closed until those tests and boundaries are independently reviewed. Only then proceed to the Utah browser lifecycle and capture sanitized screenshots.

This report's SHA-256 is supplied in the external `APPLICATION_READINESS_AND_UTAH_BROWSER_TEST_REPORT.sha256.txt` file after creation.