# Offline Browser Integration Readiness Report

Date: 2026-12-27

## Executive Status

**Offline synthetic browser testing: GO for the verified local-only workflows below.** The Utah passenger/driver lifecycle, Kiribati/Betio regression, cancellation, currency history, and mobile browser layout were exercised with synthetic fixture identities. No backend, database, Firebase, payment provider, Android device, ADB, or APK was used.

**Account deletion: NO-GO.** The HTTP 503 is an intentional closed safety gate. Secure provider retry, a protected resolvable identity reference, durable idempotency, and atomic cross-instance fencing remain unimplemented. Removing the gate would expose unsafe legacy mutation code, so it remains closed.

**Native Android, Firebase integration, Google Play internal testing, and Apple App Store publication: NO-GO.** Browser results do not verify native status-bar rendering, live services, signing, or publication readiness.

## Initial And Final Project State

At task start, Git was clean on `main` tracking `origin/main`; no uncommitted source edits needed preservation. The latest Dec 27 milestone reports recorded the Utah UI country-label correction and a completed Utah/Kiribati browser lifecycle, while also retaining the account-deletion 503 blocker and marking native Android layout as unverified. The existing debug APK was 19,752,062 bytes with SHA-256 `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.

This task changed four source/test files to correct historical ride-currency display and add regression coverage. It did not modify the deletion handler, native Android sources, transport source, migrations, `dist`, or APK. The production and synthetic bundles were built in disposable temp directories; the temporary Vite config and output directories were removed. The task-owned Vite server was stopped.

The synthetic browser used a frontend-only Vite server bound to `127.0.0.1:5198`. The browser context allowed only same-origin local `GET`/`HEAD` requests, denied API and non-loopback HTTP requests, closed WebSocket attempts, and blocked service-worker registration before app load. No service-worker controller was present. A denied external font request did not leave the browser. Device geolocation instrumentation recorded zero calls.

## Root Causes

### Account Deletion HTTP 503

`server.ts` contains `const providerCleanupImplemented: boolean = false`. After `requireAuth`, the same-origin CSRF check for cookie sessions, and explicit `DELETE` confirmation, the route returns 503 before database or provider work. This is a deliberate fail-closed gate, not a transient service outage.

The legacy code behind the gate is not safe to enable: it creates a fingerprint-only outbox that cannot resolve a Firebase UID for retry, marks the job and outbox completed inside the database transaction before provider cleanup, catches provider failures, and deletes data requiring a retention review. The one-way UID fingerprint cannot support provider retries. Existing account-access and WebSocket checks consult shared job state and fail closed on lookup errors, but they are not atomic with concurrent protected operations and do not establish race-free cross-instance fencing.

### Historical Ride Currency

`ActivityView` formatted every historical fare using the passenger's currently selected country. `RideRecord` already stores its own `countryCode`, `currencyCode`, and `exchangeRate`. After switching from the US to Kiribati, a Utah `$9.80 USD` trip was incorrectly displayed as `A$15.09`.

The history row now uses `formatRideFare` in `src/lib/pricing.ts`, driven by the ride's stored currency and exchange rate. A regression test covers both USD and AUD after changing the current profile country.

### Browser Validation Cache

The first Vite run disabled file watching, leaving its transformed module cache stale after edits. Restarting the task-owned frontend on a fresh port served the current source; this was a validation-environment issue, not an application defect.

## Account Deletion Remediation Results

- Exact 503 cause identified: the hard-coded closed `providerCleanupImplemented` gate.
- The gate remains closed; no security check was bypassed.
- Authentication/authorization, CSRF, explicit confirmation, account access checks, session revocation checks, and fail-closed behavior were not weakened.
- Focused account-deletion and identity tests passed as part of the 31-test security/transport run; the route test confirms HTTP 503 before database/provider work and confirms no synthetic UID is echoed.
- No real Firebase user, original database, or user record was accessed or deleted.
- No isolated PostgreSQL deletion database or protected provider fixture was configured and independently verified in this run. Database-backed success/failure/interruption/concurrency tests were not run.
- Successful provider deletion, provider failure/retry, interrupted worker recovery, atomic duplicate request handling, worker lease races, protected retry-reference lifecycle, and completion only after verified provider cleanup remain **NOT IMPLEMENTED / NOT TESTED**.
- `0008` schema is unchanged. No migration was generated or applied.

**Deletion decision: NO-GO.** A safe implementation still needs an approved minimal resolvable identity reference and access/retention model, unique atomic job creation and worker claims, bounded idempotent provider retries, crash recovery, sanitized provider errors, and cross-instance session/REST/WebSocket fencing. The existing financial, ride, safety, and audit retention behavior also requires review. Until these are implemented and tested against isolated fixtures, the 503 must remain.

## Utah Synthetic Browser Lifecycle

The clean, service-worker-blocked browser origin completed this workflow using local synthetic passenger and driver fixtures:

| Check | Result |
| --- | --- |
| Synthetic passenger and driver identities | PASS; local fixture identities only, no live sign-in provider |
| United States / Utah County selection | PASS; browser showed United States, Utah County, USD |
| Passenger pickup and Provo destination | PASS; synthetic GPS pickup and Provo City Center destination |
| Driver country/profile and availability | PASS; United States / +1, synthetic location, offline to online |
| GPS and location validation | PASS for in-area synthetic coordinates; zero browser geolocation API calls |
| USD fare | PASS; `$9.80 USD`, 7.81 km |
| Development payment simulation | PASS; `SIMULATED · NOT PAID`, no provider or financial transaction |
| Request, acceptance, arrival, PIN, start, completion | PASS; ride `OFF-00001`, PIN-gated, completed in the synthetic UI |
| Driver after completion | PASS; returned offline with `$0.00 USD` payable balance |
| History after switching to Kiribati | PASS; the Utah trip remained `$9.80 USD`, not converted to AUD |

The full formal browser run did not exercise a Utah cancellation. Cancellation was exercised in the Kiribati workflow below. Invalid PIN rejection is covered by the offline synthetic workflow tests; an earlier exploratory browser run also observed the UI rejection.

## Kiribati Regression

The same isolated browser context switched to Kiribati and Betio, then verified:

- Passenger settings showed Kiribati, Betio, AUD, +686 phone formatting, and emergency number 192.
- Driver settings showed Kiribati/AUD, KI/+686, and Betio; the synthetic driver went online using the fixture GPS.
- A Betio synthetic pickup and Bairiki Civic Centre destination produced an A$13.94 fare (USD ledger equivalent `$9.05`, 7.19 km).
- Ride `OFF-00002` completed through acceptance, arrival, synthetic PIN, start, and completion. The simulated payment remained not paid; the driver returned offline and no payable balance was created.
- Ride `OFF-00003` was canceled before acceptance. The active ride cleared and history showed the canceled/not-paid record.
- Passenger and driver synthetic account names and Kiribati country/phone details were visible. No actual GPS prompt was made.

The history showed the Kiribati completed/canceled rides in AUD and retained the earlier Utah ride in USD.

## Mobile Interface Results

Browser viewport checks used 320, 360, 375, 390, 412, 768, and 1280 CSS pixels, 125% root text sizing, and a simulated 24px Android status inset:

| Issue | Browser result | Native Android result |
| --- | --- | --- |
| Development banner / top-bar overlap | PASS in simulated inset layout; banner bottom aligned with header top | NOT VERIFIED; browser cannot render Android status icons |
| Top-bar clipping | PASS; visible header controls fit at tested widths | NOT VERIFIED |
| Safe-area spacing | PASS; banner owned 24px top inset, header added no duplicate padding | NOT VERIFIED |
| Repeated location permission prompts | PASS in synthetic mode; zero geolocation API calls across navigation and GPS actions | NOT VERIFIED |
| Navigation and responsive layout | PASS; Home, Activity, Account, Passenger, and Driver interactions; no horizontal overflow | NOT VERIFIED |

No native status-bar icon overlap claim is made. The existing APK was not rebuilt or changed, so it does not contain any new web changes from this task.

## Offline ADB Transport Source Review

`STAGE_A_READ_ONLY_TRANSPORT.mjs` remained unchanged. No ADB command, server start/stop, device query, or device process was executed.

- **Server isolation/version race:** the live factory always throws that server isolation is unavailable before creating a live transport. There is no verified private server endpoint, ownership/version handshake, or race prevention implementation; the fail-closed gate prevents use.
- **Probe-owned client handles:** the module contains no child-process execution path. Its executor is injected only into fixture transports, so no owned ADB client handle exists to terminate or prove isolated.
- **Bounded output:** the 64 KiB check occurs after the executor returns materialized stdout/stderr. This rejects oversized results but is not bounded streaming; a future executor could buffer more than the cap before returning.
- **Five-second timeout:** requested command timeout is limited to 1–5000 ms and also bounded by the monotonic session deadline. `Promise.race` rejects on timeout, and the transport remains failed closed; the executor receives no abort signal, so an underlying async operation would not be guaranteed to stop.
- **Ambiguous state:** incomplete, malformed, contradictory, oversized, failed, or late fixture responses are rejected and close the transport. Mock tests cover this behavior.

Transport source SHA-256 is unchanged at `A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872`. These tests do not establish real ADB isolation or client ownership.

## Validation Totals

- Full offline regression suite: **241 total, 236 passed, 0 failed, 5 skipped**.
- Skips: one isolated Firebase/PostgreSQL authentication/migration case and four rehearsal database cases. Both integration flags were explicitly set to `0`; no DB connection was attempted.
- Focused account-deletion, identity, and mocked transport suites: **31 passed, 0 failed**.
- Focused synthetic workflow suite: **7 passed, 0 failed**, including the new cross-country historical fare test.
- TypeScript/lint (`npm run lint`, `tsc --noEmit`): **PASS**.
- Production web build: **PASS**, 1,744 modules transformed.
- Offline-synthetic web build: **PASS**, 1,744 modules transformed.
- Bundle separation: `synthetic-offline-driver` absent from production JavaScript and present in offline-synthetic JavaScript. This marker check is not a complete security audit.
- Both builds reported the existing JavaScript chunk-size warning (>500 kB).
- `git diff --check`: **PASS**; Git reported its existing LF/CRLF working-copy normalization warnings.
- Existing APK SHA-256 and size unchanged: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`, 19,752,062 bytes.

The browser lifecycle interactions are separate from the Node test-runner totals. No screenshot was saved in this run.

## Modified Files And SHA-256

| Modified file | Final SHA-256 | Protected baseline backup SHA-256 |
| --- | --- | --- |
| `src/App.tsx` | `DC690B7F102ED4EB11F5CF5226B3044F9E909EBA51AE216905EE455C2D2CC324` | `B1DCF58151663872F7C81457EEE0AA75B14D54854AB5C948AE457755D3B2415D` |
| `src/components/ActivityView.tsx` | `9D1E85CDE5F0D96B0EE80E0FA01B3358F51CCEB4B35401900C88C179F9BEC99B` | `1B4D2B8376B31AF91C6CDF0794E3387186F41AE1068D8A39ED4B88B378505315` |
| `src/lib/pricing.ts` | `4CCBAAB99FD9A4201C92783B6088BDA17413031394499CFB8104AF3E81978D98` | `D6FF08491F7F00498C52550903882C5BCF8AFE01AF9ABDE9F6F09E831279F10B` |
| `tests/offlineSyntheticWorkflow.test.mjs` | `CF11F06D3BCAF903EA591AA43A3D9B6D4BEDA4D87B07EDEF8BD829FA0A1A981E` | `0662F807D6FCBF1CCDA8BC7100F953F32549A86365511E316DFB27217B6963C5` |

Backups are under `protected-backups/2026-12-27-offline-browser-integration/`, read-only and hash verified. They inherit the existing ACL: Everyone is denied delete-subtree rights; the current user, SYSTEM, and Administrators have full control. Read-only/ACL protection is not immutable against the owner or administrators.

Unchanged safety artifacts:

- `server.ts`: `3CC6246C7CBCF4203574B8F8CC0F58FB36A6530935CEEE9AA10F876818C1654F`
- `STAGE_A_READ_ONLY_TRANSPORT.mjs`: `A3165C4873A34E0B490C1DA59A383EDC70D71EBB13A628E4E77F83CFC0ABC872`
- Existing APK: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`

## Remaining Blockers

1. Durable account deletion and retryable provider cleanup are unavailable; the 503 gate must stay closed.
2. No isolated synthetic PostgreSQL database or provider mock exercising real transaction/lease semantics was available, so database atomicity and permissions remain unverified.
3. Cross-instance account deletion fencing is not atomic with concurrent REST mutations or WebSocket delivery.
4. ADB server isolation, version-race prevention, probe-owned client cancellation, and truly bounded streaming are not implemented. Live transport remains unavailable.
5. Browser safe-area tests do not verify native Android status-bar icons, WebView insets, or native permissions.
6. Production chunk splitting remains an existing build warning; bundle marker separation is limited evidence only.

## Readiness Recommendations

| Area | Recommendation | Basis |
| --- | --- | --- |
| Offline synthetic browser testing | **GO** for the exact local-only browser harness and verified workflows | Fresh origin, strict loopback routing, service-worker registration blocked, synthetic-only state |
| Android device testing | **NO-GO** | No device authorization in this task; native layout/status icons remain unverified |
| Firebase integration | **NO-GO** | Deletion gate and protected retry/database access boundaries remain unresolved; no live access authorized |
| Google Play internal testing | **NO-GO** | Deletion security, native validation, APK/update/signing and release disclosures remain outstanding |
| Apple App Store publication | **NO-GO** | Deletion security, native validation, macOS/Xcode, signing and store/privacy review remain outstanding |

No device testing, live integration, deployment, APK replacement, or publication was performed. Await separate approval before advancing beyond offline browser work.