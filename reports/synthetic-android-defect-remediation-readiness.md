# Synthetic Android Defect Remediation and Offline APK Readiness Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Recommendation:** **GO to request separate authorization for a controlled physical-device verification. NO-GO for production deployment.**

## 1. Scope and reference verification

This work was limited to the authorized offline source corrections, focused tests, web builds, and one synthetic APK build. No integrated PostgreSQL rehearsal, live Firebase or payment operation, ADB command, device/emulator operation, installation, application launch, source deployment, or APK publication occurred.

The reference reports and their checksum sidecars were verified during preflight against the supplied SHA-256 values:

| Reference | SHA-256 |
|---|---|
| Full Integrated Rehearsal Verification and Readiness Report | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` |
| Synthetic Android Build and Controlled Testing Readiness Report | `8DBE6CAF9A270F70114901706255F931EFF24A188B0C5648C2EFF13871E06401` |
| Controlled Physical Android Synthetic Testing and Readiness Report | `1388860BBCEE8115D4AEA3E0DD0BF2C69D88D95B4E9808564E02F7D5F3228813` |

The prior integrated rehearsal run `d4a1ee55-25fb-4f13-a4d1-e5d14cec3f19` was not repeated. The previous synthetic APK was `19,751,302` bytes with SHA-256 `28D01C01576A19BEA728F93B33350AEF94985953889FC160D249DF38B0F9E6FD`; a read-only protected copy is retained as described below.

## 2. Preflight and protected resources

- The worktree was clean at start; changes are limited to the source, offline configuration, and focused test files listed in this report.
- Android build prerequisites were present: Android Studio JDK `25.0.4.1`, Gradle `9.8.2`, Android platform API 37, and Android Build Tools `36.0.0`.
- Free disk space was approximately 203 GB. Free RAM was approximately 1.79 GB immediately before the single Gradle build; no competing Gradle/Java build process was active.
- Offline project `google-services.json` was absent. The offline source and staged Capacitor configs matched; the offline server URL and navigation allowlist were unset.
- PostgreSQL service `postgresql-x64-19` remained `Running`, `Automatic`, PID `3768`, both before and after the work. Port `5433` remained closed. No database was accessed or modified.
- SHA-256 fingerprints remained unchanged before/after: `.env` (`78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8`), `.env.example` (`655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487`), `firebase-applet-config.json` (`FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0`), and production `capacitor.config.ts` (`6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C`).
- Original source/config/test files and the prior APK were copied before editing to the protected backup directory below. All nine backup files were hash-verified and marked read-only.

**Protected backups:**  
`C:\Users\tebak\.copilot\session-state\16049ca1-08f3-4fa1-83b1-676a7d92bb0f\files\offline-synthetic-remediation-backup-2026-12-28`

## 3. Confirmed findings and corrections

### Android status-bar overlap

The offline activity used edge-to-edge layout and `StatusBar.overlaysWebView: true`. `MainActivity` converted system insets into CSS variables, which moved selected sticky/banner elements but did not inset the WebView's content viewport. Ordinary page content could therefore still render beneath system bars. This source-level cause is consistent with the previously captured sanitized device evidence; the correction has not been physically retested.

The offline activity now applies status/navigation/cutout insets as padding to the native content view, uses the adjusted viewport for the WebView, and forwards insets with the consumed edge area removed. Keyboard insets are not deliberately consumed. Offline StatusBar overlay is disabled. Production Capacitor and iOS configuration were not changed.

### Route-progress reversion

When the route simulation paused or reached its target, its state change restarted the synthetic location heartbeat. That heartbeat always wrote the fixed configured city seed, overwriting the progressed driver coordinates in both local state and the offline API. The heartbeat now uses the current synthetic coordinates while a trip is active, falling back to the configured seed only when there is no active trip or no current position. This preserves existing route movement and server persistence; it does not alter ride-status or payment rules.

### Synthetic payment receipt wording

The Activity receipt unconditionally said “Paid via” and “Total Charged” even when `paymentStatus` was `simulated`. The simulated receipt now displays a clear no-payment/no-wallet-credit notice and “Simulated via” / “Simulated Fare”; captured-payment wording remains unchanged.

### Cancellation policy

No cancellation implementation change was needed. Focused offline tests now verify cancellation is allowed before pickup (`requested`, `accepted`, and `arriving`) and is rejected after the trip enters `in_progress`; rejected cancellation leaves the trip in progress, simulated, and without driver balance credit.

## 4. Changed files and hashes

SHA-256 values are lowercase/uppercase-insensitive. “Original” values are from the verified protected copies. New files have no original hash.

| File | Original SHA-256 | Updated SHA-256 |
|---|---|---|
| `src/components/ActivityView.tsx` | `9D1E85CDE5F0D96B0EE80E0FA01B3358F51CCEB4B35401900C88C179F9BEC99B` | `712FA4C047B08A47AAB2E22677B25059C78853C5B9481740EF0D56A2BF187576` |
| `src/components/DriverView.tsx` | `613B0BC499CA5B01B94C6B4C58EE7A9EA5A259199A71546E47E88642E73391B5` | `3A180B6001E7C98285B626649434A217E5EE8468E79A0B6613DF6859D2840527` |
| `src/lib/syntheticLocationSimulation.ts` | New file | `2C77E9CF6D9726242ABF72ADDA67F3D4850C22AA9D6EBB1B3F48CC95C57B8878` |
| `android-offline/app/src/main/java/com/tarawaride/app/offline/MainActivity.java` | `951A2836B69D7CACB145D70D0BDD9FBE25E8CECFC224C3CA20031292D2526B0A` | `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE` |
| `android-offline/capacitor.config.json` | `C7A079BAD098BA4CED2FC6E65CE62CD70FBA78B56D0D3B9C62734A9EF364FF72` | `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7` |
| `android-offline/app/src/main/assets/capacitor.config.json` | `C7A079BAD098BA4CED2FC6E65CE62CD70FBA78B56D0D3B9C62734A9EF364FF72` | `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7` |
| `tests/androidSyntheticLayout.test.mjs` | `295744E47B3177EB531D3D11B60423D747526F0B9188D92636892B92EBED7860` | `00C5374EFD36402678DD1090FFF32219854CB9E42C86DA2E829954DD23C126B0` |
| `tests/offlineAndroidIsolation.test.mjs` | `988F372E91AB18763603B86754A68A9B78DA3A0D9D58390B9B845CA9291D8288` | `6FCB75CDE318918E884DC375E284A6FEF2751CBC2B861AD3B363F2C6DE6B7678` |
| `tests/offlineSyntheticWorkflow.test.mjs` | `CF11F06D3BCAF903EA591AA43A3D9B6D4BEDA4D87B07EDEF8BD829FA0A1A981E` | `A241AF71327F0C60A2943E25247F83DFF9F5B845DF51BFAC75405A6C186DFAC9` |
| `tests/offlineSyntheticPresentation.test.mjs` | New file | `0EC2347FE948BDDA407819F3BE4D45AC452C984EF6F6F63D0C67A664CDEB24A2` |

The complete source diff was reviewed and `git diff --check` passed.

## 5. Focused validation and build results

| Validation | Result | Exit |
|---|---:|---:|
| Focused Android layout, offline isolation/auth/profile, synthetic workflow/presentation/cancellation, and mocked Android-safety tests | 43 passed, 0 failed, 0 skipped | 0 |
| TypeScript (`npm run lint`) | Passed | 0 |
| Production web build (`npm run build`) | Passed; existing large-chunk advisory (>500 kB) | 0 |
| Offline web build and staging (`npm run build:android-offline`) | Passed; 30 local assets staged | 0 |
| One offline Gradle build (`gradlew --offline --no-daemon --max-workers=1 assembleDebug`) | `BUILD SUCCESSFUL`; 62 tasks, 6 executed and 56 up-to-date | 0 |
| APK metadata, effective permissions, signature, staged-asset, and isolation inspection | Passed | 0 |
| Independent APK SHA-256 calculation (PowerShell and Node crypto) | Identical values | 0 |

No full integrated PostgreSQL rehearsal or full 360-test integrated run was performed.

## 6. Corrected offline APK

- **Path:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android-offline\app\build\outputs\apk\debug\app-debug.apk`
- **Size:** `18,055,765` bytes
- **SHA-256:** `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`
- **Package / version:** `com.tarawaride.app.offline`, version code `1`, version name `1.0`
- **SDK:** min `26`, target/compile `37`
- **Signature:** verified with APK Signature Scheme v2; debug certificate SHA-256 `b45b835277fdecd1889065f6aafc6f9ca4354110bb1bb01d25362b5586e17d68`. No private signing material was read or exposed.
- **Effective permissions:** camera, image/media read permissions (legacy storage permission limited to API 32), and the generated non-exported dynamic-receiver permission. No Internet, network-state, coarse/fine location, or GPS permission was present.
- **Offline content:** packaged synthetic marker and local entry assets were present; all local HTML references resolved. The packaged config has the offline package identity, no remote server URL, and `overlaysWebView: false`. No remote Google font references, known Firebase config values, or credential-shaped strings were found in packaged web assets.
- **Previous APK:** the old APK remains unchanged in the protected backup, SHA-256 `28D01C01576A19BEA728F93B33350AEF94985953889FC160D249DF38B0F9E6FD`.

The new APK was not installed or launched and remains untested on a physical device or emulator.

## 7. Synthetic workflow readiness

- **Passenger synthetic flow:** country/city data, synthetic pickup and destination, fare calculation, ride request, and history were exercised by offline tests.
- **Driver synthetic flow:** availability, ride acceptance, arrival, pickup-PIN-gated start, completion, and driver history were exercised.
- **Cancellation:** all permitted pre-start cancellation points passed; cancellation during an in-progress trip failed closed without changing trip status or creating balance.
- **Payment:** simulated receipts remain non-payable; completed synthetic rides create no driver balance, and payout requests are rejected. No payment provider or real money was involved.
- **Location:** tests use controlled synthetic coordinates. The offline Android manifest has no location permission; no real GPS or live maps request occurred.
- **Not covered in this source/build-only phase:** post-fix physical layout, startup rendering, device-specific navigation/keyboard behavior, and observed on-device route persistence. No new device screenshots or logs were collected.

## 8. Post-validation safety and remaining limitations

- Protected `.env`, example env, Firebase configuration, and production Capacitor configuration fingerprints match their pre-build values.
- PostgreSQL service state/PID and closed port `5433` match preflight. No rehearsal runner or Gradle/Java build process remained after completion.
- No ADB/device/emulator action, app install/launch/force-stop, data clear, permission grant, live Firebase/database/GPS/payment request, deployment, or production APK replacement occurred.
- The source and APK evidence confirms the intended corrections, but only a separate authorized device test can establish that the status bar and route behavior are correct on target hardware.
- Gradle reported existing deprecated-feature notices and Vite reported the existing large-chunk advisory; neither prevented validation or APK creation.

**Next controlled-device checklist (requires separate authorization):** install only the verified offline package without replacing the original app; verify startup and safe-area spacing on Home/Activity/Account; pause/resume the synthetic route and confirm distance remains monotonic; inspect simulated receipt wording; test allowed cancellation stages and in-progress rejection; confirm no location permission prompt or live-service request; capture sanitized evidence; force-stop only the synthetic app and verify the original app/data remain unchanged.

## 9. Readiness decision

**GO to request separate authorization for one controlled physical-device verification of this corrected offline APK.** This is not authorization to install or launch it. **NO-GO for production use or deployment** because this remains a debug synthetic build and the UI/layout corrections have not been physically revalidated.
