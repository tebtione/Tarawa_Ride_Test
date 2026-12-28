# Browser Firebase Isolation Remediation and Preflight Report

## Verdict

**CONDITIONAL OFFLINE GO / INTEGRATED NO-GO.**

The browser Firebase initialization gap was remediated in source and passed 10/10 browser/backend isolation tests. The complete offline and build validation passed. A controlled synthetic integrated database-backed run was **not started** because actual browser startup verification remains unavailable: Playwright was not preinstalled and the CLI requested package installation, while no system browser executable or reusable browser cache was found. Loopback HTTP startup passed, but it is not an actual browser render/network-isolation qualification.

## Baseline

Previous mandatory preflight report: `FINAL_CONTROLLED_SYNTHETIC_INTEGRATED_SECURITY_VALIDATION_REPORT.md`
Previous report SHA-256: `A3F8ACA46F50C7B4E9F5F7B683BD8B1AD6029AED624E6B7E534B1BFBC8C831E8`

The previous report's checksum matched. It identified `src/lib/firebase.ts` as the decisive browser-side blocker. No PostgreSQL cluster or integrated run was started in this milestone.

## Remediation

Modified files:

- `src/lib/firebase.ts`
- `src/lib/browserFirebaseProvider.ts` (new)
- `tests/firebaseSyntheticIsolation.unit.test.mjs`

Protected backups:

- `protected-backups/2026-12-27-db-isolation-hardening/src_lib_firebase.ts.before-browser-isolation.bak`
- `protected-backups/2026-12-27-db-isolation-hardening/src_context_AuthContext.tsx.before-browser-isolation.bak`
- `protected-backups/2026-12-27-db-isolation-hardening/tests_firebaseSyntheticIsolation.unit.test.mjs.before-browser-isolation.bak`

Original/updated backup hashes:

- Original browser module: `32768E2FD24C3653D131FFBDEB4223051B1E8CE97B6DF7EE0E8F0B2EB9E7AFB4`
- Updated browser module: `2CC81E4DEB305B9DDBDD7CF8A1D6C984A144B9AA421DEA7B5FDCB86BD5B4BDA9`
- Updated browser provider: `2E7AB5268ECA44DFA65512E37834FD53942E656C8CAC7FF4AF34C4DF6CC699CD`
- Updated Firebase isolation test: `83355FE8253D0D8043BDE10FE813262F1B0A829FF69DC0C8B3F5049C96BD4AFC`

### Browser provider behavior

- Production mode retains Firebase browser initialization with the existing project configuration.
- Offline-synthetic mode requires `VITE_TARAWA_OFFLINE_SYNTHETIC=true` and selects an explicit synthetic mock provider.
- Synthetic mode exports a non-live auth object with `currentUser: null` and a mock Google-provider object that rejects live sign-in configuration.
- Missing browser environment configuration throws before SDK initialization.
- Test mode without explicit synthetic mode throws.
- Mock selection conflicting with production mode throws.
- Synthetic project selection is restricted to `tarawa-ride-web-test`.
- Production initialization retains `initializeApp`, `initializeAuth`, resilience fallback, popup/redirect resolver, and persistence configuration.

## Firebase Initialization-Path Inventory

| Path | Synthetic behavior | Production behavior |
| --- | --- | --- |
| `src/lib/firebase.ts` | Inert mock auth/provider; no app/Auth initialization calls | Existing project initialization and resilient Auth initialization |
| `src/lib/firebase-admin.ts` | Existing provider rejects live fallback and creates mock | Dynamic live Admin SDK path remains production-only |
| `src/context/AuthContext.tsx` | Offline API branch prevents live auth/effect calls | Existing popup, redirect, session, and custom-auth behavior retained |
| `firebase/app` browser import | No app acquisition call in synthetic branch | `getApps/getApp/initializeApp` retained |
| `firebase/auth` browser import | No Auth or Google service acquisition call in synthetic branch | `initializeAuth/getAuth/GoogleAuthProvider` retained |
| Account deletion provider | Existing mock workflow/HTTP 503 boundaries remain | Live deletion gate remains disabled |
| Workers/retries | Mock isolation suite includes two synthetic worker restarts | No live provider fallback in synthetic mode |

## Isolation Test Coverage

Firebase isolation suite:

- 10 passed
- 0 failed
- 0 cancelled
- 0 skipped
- duration 2642.7339 ms

Coverage includes:

1. Synthetic immutable mock provider.
2. Missing, invalid, and inherited synthetic Firebase configuration.
3. Mock initialization failure without live fallback.
4. Subprocess missing mock configuration.
5. Actual synthetic module initialization and live SDK import guards.
6. Browser missing/conflicting provider configuration.
7. Inert synthetic browser auth and Google-provider misuse rejection.
8. Unconfigured browser module import fail-close.
9. Worker restart/retry isolation.
10. Ordinary production provider delegation.

The prior 7/7 suite did not cover the browser module. The new 10/10 inventory covers that gap at the provider/module level, but the suite count alone is not used as proof of browser network isolation.

## Synthetic Browser Startup

- Playwright was not preinstalled.
- `npx playwright --version` requested installation of `playwright@1.66.1`; no package was silently added.
- No system `msedge`, `chrome`, or `chromium` executable was found.
- No reusable Playwright browser cache was found.
- Vite synthetic mode started successfully on `127.0.0.1:4173`.
- The loopback response returned HTTP 200 and contained `<div id="root"></div>`.
- The server was stopped and port 4173 was closed.
- This HTTP check is not equivalent to an actual browser render, JavaScript execution trace, Firebase app/Auth instance trace, or outbound network trace.

## Focused Offline Validation

Combined focused suite:

- 95 passed
- 0 failed
- 0 cancelled
- 0 skipped
- duration 21214.9337 ms

It covered browser and backend Firebase isolation, evidence retention, cancellation, account-deletion guards, offline authentication, synthetic ride lifecycle, runner locks, ownership, watchdog, PostgreSQL startup mocks, and subprocess safety.

## Complete Offline Regression

Run ID: `1abaefe6-b32b-4731-a3c3-e87ecd5cbe62`

- 337 total
- 331 passed
- 6 skipped
- 0 failed
- 0 cancelled
- duration 115472.2798 ms

Retained evidence:

- `console.log`: SHA-256 `F816B4C22904E397FB72182E0E3DC9AD48A0F18D0871DB667C58CF84F770BB21`
- `lifecycle.jsonl`: SHA-256 `61F71CB84B1426260CAC3E14C49312910CADFD7A088EFC0CFDE7AD95493832DD`
- `process-output.jsonl`: SHA-256 `6E7E92AE040BA871A7C6183FB6F4CE77ED8E7CF71C88C6D3C4AB6BC8B4CF4963`
- `tests.jsonl`: SHA-256 `D30AC831048F608DCDCD7FCD4881D231F8A8397B334671D9CB2D41F25D5038E4`

## Build and Bundle Validation

- `npm run lint`: passed.
- Production build: passed, 1745 modules transformed.
- Offline-synthetic build: passed, 1745 modules transformed.
- Production bundle synthetic-marker check: 0 files.
- Offline-synthetic bundle synthetic-marker check: 1 file.
- Existing large-chunk warning remains.
- No top-level-await warning remains in the remediated browser module.

## Final Mandatory Preflight

| Requirement | Decision |
| --- | --- |
| Latest report checksum | PASS |
| Browser Firebase unguarded app initialization | REMEDIATED; module-level guard present |
| Backend Firebase isolation | PASS in offline tests |
| Browser provider isolation | PASS at provider/module level |
| Actual browser startup/network trace | NO-GO; Playwright/browser unavailable |
| Failure evidence | PASS |
| Cancellation lifecycle | PASS |
| Database isolation static checks | PASS |
| 5433 availability | PASS; listener absent |
| Runner lock | PASS; absent |
| Original PostgreSQL service | PASS; running PID 3924, untouched |
| PostgreSQL cluster cleanup | PASS; no synthetic cluster created |
| Legacy markerless directory | PASS; present and unmarked |
| Live account-deletion gate | PASS; source remains HTTP 503 |
| Existing APK | PASS; unchanged SHA-256 |
| Mandatory integrated preflight | NO-GO; actual browser prerequisite missing |

Port 4173: closed after the loopback startup check.
Port 5433: closed; no listener.
No synthetic cluster, workspace, or runner lock was created.
No PostgreSQL or database operation occurred.

## Integrated Execution Decision

No fresh run identifier was allocated and no integrated database-backed suite was executed.

The mandatory preflight is NO-GO for integrated execution until actual offline browser startup with external network denial and Firebase initialization tracing is available and passes.

## Readiness Recommendations

| Area | Recommendation |
| --- | --- |
| Browser Firebase isolation | CONDITIONAL GO; provider guard implemented, actual browser trace pending |
| Backend Firebase isolation | GO for offline scope |
| Complete offline regression | GO |
| Failure evidence | GO |
| Cancellation | GO |
| Database isolation | GO for static/offline scope |
| Complete synthetic integrated regression | NO-GO pending browser preflight and separate approval |
| PostgreSQL shutdown reliability | NO-GO for a new integrated measurement |
| Physical Android testing | NO-GO |
| Live Firebase integration | NO-GO |
| Live account deletion | NO-GO |
| Google Play internal testing | NO-GO |
| Apple App Store publication | NO-GO |

No source remediation is currently required for the identified browser guard. A subsequent milestone may add an approved browser toolchain and rerun the isolated browser startup test before PostgreSQL is considered.
