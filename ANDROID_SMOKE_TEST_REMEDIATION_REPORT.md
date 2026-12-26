# Android Smoke-Test Remediation Report

Date: 2026-12-26

## Status

**Offline remediation GO.**

Theme, offline auth navigation and separate synthetic build support were implemented and validated. No live Firebase, credential, database or payment operation was executed.

## Root Causes

### Theme

- The theme context persisted only `light`/`dark` values.
- It did not initialize from `prefers-color-scheme` or expose a `data-theme` attribute.
- It did not listen for Android/system theme changes without an explicit saved choice.

### Authentication

- Phone, email and account lookup submissions did not guard against `navigator.onLine === false` before calling backend/Firebase endpoints.
- Startup could call redirect-result/auth-state restoration even though the offline build had no authorized Firebase session.
- Synthetic mode needed an explicit fail-closed auth provider so UI shell testing could not trigger live handlers.

## Corrections

### Theme

- Added system-theme fallback.
- Added `html.dataset.theme`.
- Added persistence after explicit choices.
- Added Android/system media-query change handling.
- Preserved existing dark CSS and Tailwind selector behavior.

### Authentication

- Added shared offline auth policy helpers.
- Added offline guards to phone, email and account lookup submissions.
- Added synthetic AuthProvider state and synthetic passenger/driver profiles.
- Added synthetic authFetch returning HTTP 503 without network calls.
- Added synthetic Google/email/phone/register/delete handlers that fail closed.

### Synthetic Build

- Added `.env.offline-synthetic`.
- Added `build:offline-mobile` and `build:android-offline` package scripts.
- Added `CAPACITOR_APP_ID` and `CAPACITOR_APP_NAME` overrides.
- Added separate `android-offline` native project.
- Synthetic package ID: `com.tarawaride.app.offline`
- Synthetic app name: `Tarawa Ride Offline Test`
- Added visible `DEVELOPMENT TEST — NO REAL TRANSACTIONS` UI label.

## Modified Files

- `src/context/ThemeContext.tsx`
- `src/components/LoginGate.tsx`
- `src/lib/offlineAuthPolicy.ts`
- `src/context/AuthContext.tsx`
- `src/App.tsx`
- `capacitor.config.ts`
- `package.json`
- `.env.offline-synthetic`
- `android-offline/app/build.gradle`
- `android-offline/app/src/main/res/values/strings.xml`
- `tests/offlineAuthPolicy.test.mjs`
- `tests/windowsRestrictedRehearsal.unit.test.mjs`

## Validation

- Pure theme/auth tests: 3 passed.
- Relevant rehearsal/theme suite: 19 or 33 passed depending on scope, with no failures.
- Full suite: 157 passed, 5 skipped, 0 failed.
- `npm run lint`: passed.
- `npm run build`: passed.
- Offline-synthetic Vite build: passed.
- Original Android clean debug APK build: passed.
- Offline Android clean debug APK build: passed.

## APK Information

Original package:

- SHA-256: `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`
- package: `com.tarawaride.app`
- version: `1.0`, versionCode `1`

Offline synthetic package:

- SHA-256: `80C0BB7144BA41FEEB04DF5E087998E7AD0D62970FF2232EC9B182A4DF1BDC15`
- package: `com.tarawaride.app.offline`
- version: `1.0`, versionCode `1`
- app label: `Tarawa Ride Offline Test`
- signature: Android Debug, APK Signature Scheme v2

Do not install the synthetic package until the owner approves a separate offline smoke session.

## Remaining Dependency Vulnerabilities

- 4 moderate vulnerabilities remain.
- Remaining chain: legacy Drizzle/esbuild kit/esbuild 0.18.20.
- Direct project Drizzle is 0.31.11, but the legacy loader dependency chain remains.
- No forced downgrade or audit fix was applied.
- Existing app functionality passed after the safe dependency upgrades already applied.

## Synthetic Safeguards

- no live Firebase auth handler;
- no live email/phone registration or lookup;
- no live account deletion;
- no backend `fetch` from authFetch;
- synthetic passenger/driver profiles only;
- no real payment provider;
- no production database;
- banner identifies the app as development test/no real transactions.

## Outstanding Blockers

- real phone/email authentication backend authorization;
- live Google/Firebase configuration;
- passenger/driver backend data;
- payment provider approval;
- location/backend integration approval;
- Play/iOS signing and distribution;
- remaining Drizzle/esbuild chain migration.

## Next Testing Instructions

1. Do not install or launch the synthetic APK on existing app data.
2. Use a separate Android test profile or emulator.
3. Verify the synthetic package ID and banner.
4. Test theme persistence and Android system theme changes.
5. Test navigation and back behavior.
6. Test synthetic passenger/driver UI surfaces.
7. Test location/camera permission prompts.
8. Confirm no network request or Firebase call occurs.
9. Force-stop the synthetic app and preserve logs/screenshot evidence.

## GO/NO-GO

**GO:** theme/offline-auth source fixes, offline synthetic build and offline UI testing.

**NO-GO:** live authentication, database/ride/payment operations, production package installation and Play/iOS distribution.
