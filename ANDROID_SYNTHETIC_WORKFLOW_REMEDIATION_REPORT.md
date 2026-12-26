# Android Synthetic Workflow Remediation Report

Date: 2026-12-25

## Executive Status

The offline-synthetic Android source now has a responsive safe-area header, deliberate location requests, deterministic local GPS, and a shared local passenger/driver ride workflow. Production and synthetic web bundles were built separately and checked for mode-specific markers. The final synthetic APK built and passed static package/signature verification.

The final APK was **not installed or launched**. Per the owner-approval gate, no device test of this APK was performed.

## Safety Boundary

- The synthetic build is enabled only by `.env.offline-synthetic`; the standard build contains no synthetic user ID, local workflow storage key, mock payment copy, synthetic driver-mode banner, or synthetic build flag.
- The offline build routes app API calls to a local synthetic handler. Authentication handlers remain fail-closed; no Firebase authentication or credential operation was run.
- No live Firebase operation, database access, real booking, payment, or payout occurred.
- The original `com.tarawaride.app` APK and its data were not modified. No APK was installed or launched during this remediation.

## Verified Corrections

- The development banner is in normal document flow instead of overlaying the app header.
- The header observes `safe-area-inset-top`; the offline Android activity uses system-window fitting rather than forced edge-to-edge layout.
- At 320px, 375px, and 1440px browser viewports, Home, Passenger, Driver, Driver Profile, Activity, Account, and Passenger Settings had no horizontal overflow. Activity tabs use compact mobile labels with their full accessible names retained.
- Daytime and nighttime controls both changed the page theme in browser checks.
- Passenger location no longer starts a `watchPosition` request on mount. GPS selection is explicit. Synthetic location is fixed to the selected city center for passengers and a fixed in-area offset for drivers.
- Developer GPS settings no longer request location on mount. In synthetic browser instrumentation, navigation and GPS controls produced zero `getCurrentPosition` and `watchPosition` calls. The original build retains actual device GPS through explicit user actions, including GPS controls and the driver's go-online action.
- The synthetic Android manifest resolves `com.tarawaride.app.offline.MainActivity`, matching the Java source and application ID.

## Implemented Synthetic Workflows

- Local Kiribati cities and Utah County test areas, category pricing, offline destination search, pickup/destination selection, route estimate, and profile market settings.
- Passenger profile updates, country-aware test phone formatting, category selection, fare estimation, request/cancel, active ride display, and persistent trip history.
- Driver profile/settings updates, deterministic position, service-area checks, online/offline control, request feed, acceptance/decline, arrival, PIN-gated trip start, route movement, completion, and history.
- Passenger and driver screens share one persisted local ride state. Invalid transitions, wrong PINs, unavailable requests, and out-of-area coordinates are rejected.
- Every synthetic ride has `paymentStatus=simulated`; receipts report zero paid. Simulated driver earnings do not increase a payable wallet balance, and payout requests are denied. The UI marks these as test-only/non-payable.
- A completed ride may add local test reward points. These have no cash or redemption-provider value.

## Validation Results

- Full regression suite: **161 passed, 5 skipped, 0 failed** (166 total).
- New focused synthetic workflow suite: **4 passed, 0 failed**.
- `npx tsc --noEmit`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm run build:offline-mobile`: passed.
- Production/synthetic bundle separation: passed. Synthetic identifiers, local storage key, payment text, driver-mode banner, and build flag are absent from standard output and present in synthetic output.
- Browser smoke: completed a Kiribati synthetic ride through request, driver online/accept, arrival, correct PIN, start, deterministic route movement, completion, and Activity history. Utah County selection, local destination search, fare estimate, phone formatting, profile display, driver availability, and geofence rejection were checked separately; a full Utah ride lifecycle was not run.
- Android Gradle `assembleDebug`: passed. APK metadata, launch component, and debug signature verified statically. Device installation and launch are intentionally unverified pending approval.
- Build output still warns that the main JavaScript chunk is above 500 kB. No code splitting change was made in this task.

## Dependency Review

`npm audit` reports **4 moderate, 0 high, 0 critical** findings. The affected path is the development-tooling chain `drizzle-kit@0.31.11` -> `@esbuild-kit/esm-loader@2.6.5` -> `@esbuild-kit/core-utils@3.3.2` -> `esbuild@0.18.20`. The esbuild advisory is GHSA-67mh-4wv8-2f99 (development-server cross-origin request/response exposure). The installed top-level `esbuild@0.28.2` used by Vite/tsx is outside that affected range. npm suggests `drizzle-kit@0.18.1`, a major downgrade; it was not applied because it risks breaking the database tooling. These are development dependencies, not a production server fix.

## Final APK

- Absolute path: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android-offline\app\build\outputs\apk\debug\app-debug.apk`
- Size: `18,900,194` bytes
- SHA-256: `CB65F4339D63908913BEE4E4B3625073205F5E720CBA9D5E6FD205B39A2F4F83`
- Application ID: `com.tarawaride.app.offline`
- Label: `Tarawa Ride Offline Test`
- Version: `1.0` (versionCode `1`)
- Launch component: `com.tarawaride.app.offline.MainActivity`
- Signature: Android Debug certificate, APK Signature Scheme v2. Certificate SHA-256: `b45b835277fdecd1889065f6aafc6f9ca4354110bb1bb01d25362b5586e17d68`.

## Preserved Artifacts

- Original APK remains at `android/app/build/outputs/apk/debug/app-debug.apk`; SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- The original, prior synthetic APK, corrected pre-GPS APK, and component-mismatch intermediate are preserved in `protected-backups/2026-12-25-synthetic-workflow-prebuild/` with verified hashes.
- The prior `tarawa-offline-final-launch.png` and earlier reports/evidence were preserved unchanged. That screenshot is the pre-correction baseline, not evidence of the current layout.

## Recommendations

**GO:** Continue source-level and browser-only synthetic testing. The final APK is ready for an owner-reviewed install/launch decision.

**NO-GO:** Do not install or launch the final APK until the owner explicitly approves that action. Do not enable live Firebase, database, booking, payment, or credential testing under this synthetic workflow.

**NO-GO:** Production release remains blocked pending release signing, live-service authorization/testing, and resolution or formal acceptance of the moderate development-toolchain advisories.
