# Synthetic Android Build and Controlled Testing Readiness Report

Date: 2026-12-28

## Result

**GO to request separate authorization for a controlled physical-device test of the offline synthetic APK.** This is not authorization to install or launch it. No device, emulator, ADB, live Firebase, production database, real account, ride, payment, or deployment action occurred.

The APK is a local, debug-signed test artifact—not a production release.

## 1. Reference and preflight verification

Both supplied reference reports and their checksum sidecars matched:

| Report | Verified SHA-256 |
|---|---|
| [Runner lock remediation](./RUNNER_LOCK_COLLISION_REMEDIATION_AND_READINESS_REPORT.md) | `A9CCF41F42DF6111E567C206DF349BF4B7698E6EEE6F6507DABBBF464FF28BCF` |
| [Integrated rehearsal](./FULL_INTEGRATED_REHEARSAL_VERIFICATION_AND_READINESS_REPORT.md) | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` |

The verified integrated run remained `d4a1ee55-25fb-4f13-a4d1-e5d14cec3f19` (360 passed, 0 failed, 0 skipped); no additional integrated rehearsal was run.

- Workspace: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`; branch `main`.
- Pre-existing runner-remediation changes, reports, and run evidence were preserved.
- Port 5433 had no listener; no runner lock or project-specific build/test/device process remained before or after APK assembly.
- Original PostgreSQL service `postgresql-x64-19` remained `Running`, PID 3768. No database was accessed or changed.
- Pre-build resources: 2.65 GB available RAM, 203.21 GB free on C:, CPU load 42%; no competing project workload was identified.
- Toolchain: Android Studio JBR Java 25, Gradle wrapper 9.8.2, Capacitor 9.2.1, Android build-tools 36.0.0. The APK reports compile/target SDK 37 and min SDK 26.
- Previous APK fingerprints were recorded and protected before building: production/reference APK `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`; prior offline APK `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.

## 2. UI and location investigation

### Android top-bar overlap

The prior native-layout investigation identified a density mismatch: Android insets are physical pixels, while the WebView safe-area CSS variables are CSS pixels. The current offline `MainActivity` converts insets by display density; the web UI applies the shared top inset to the synthetic banner and sticky header and adds scroll padding for focused controls. The focused layout tests passed. No source correction to this already-remediated layout was needed in this task.

The confirmed packaging defect below meant that the offline Gradle project could contain old web assets, so its prior APK did not reliably reflect the current safe-area CSS. Physical inset behavior remains unverified.

### Repeated location prompts

Current Passenger, Driver, profile, and developer-settings paths select synthetic coordinates before device geolocation in offline mode. The driver location effect uses synthetic coordinates instead of starting `watchPosition`; device-GPS controls are hidden or guarded in synthetic mode. Focused source-contract tests passed.

The previous `build:android-offline` script ran `npx cap sync android`, which targets the production `android` project—not the separate `android-offline` Gradle project. The offline project’s existing entrypoint referenced an older hashed JS/CSS set than the current Vite output and contained 39 old public files. This stale-assets mismatch is a confirmed packaging defect and a probable contributor to historical UI/location behavior; it does not, by itself, prove the exact physical prompt trigger.

For defense in depth, the offline APK now has no Internet, network-state, coarse-location, or fine-location permission and no GPS hardware feature declaration. It therefore cannot make network requests or request Android location permission. Production permission paths were not changed. The historical device behavior still requires a separately approved physical test to confirm.

## 3. Changes and protected backups

- Corrected `build:android-offline` to build offline-synthetic Vite assets and stage them into `android-offline`, rather than syncing production Android.
- Added a fail-closed asset staging script. It verifies the synthetic marker, local entrypoint assets, offline package identity, no remote server/navigation configuration, and absence of live Firebase/Maps/server values; it replaces stale assets exactly.
- Added a tracked offline-only Capacitor config and a synthetic Firebase config alias. The offline config has no remote server URL or navigation allowlist; the real Firebase config remains unchanged.
- Added a mode-only Vite transformation to omit Google Fonts links from offline HTML and to force the Maps key empty. Production mode retains its original font links/configuration.
- Added a specific `.gitignore` exception for `.env.offline-synthetic`; the file contains only synthetic flags and blank live-service overrides. Other `.env` files remain ignored.
- Removed network and location permissions only from the offline Android manifest. Existing camera/media permissions remain.
- Added focused offline isolation, location-guard, asset-sync, remote-link, and credential-leak regression tests.

Protected originals and the prior offline APK are under [protected-backups/2026-12-28-synthetic-android-remediation](./protected-backups/2026-12-28-synthetic-android-remediation). This includes original modified files, the previous APK, the prior offline public asset tree, and `backup-sha256.txt` (SHA-256 `DBA18C2BFB9D349F441DA25C62666CC4AF71A8DE54EEAAC2211D18AC65FD0EEF`). The prior APK copy remains `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.

### Source SHA-256

| File | Original | Updated |
|---|---|---|
| `.gitignore` | `DB691F14FCF678985362A42C6AEDB581E42CD6BB99962CE1B44AEA460FB2A4DF` | `729B4D465276AF34D41037060242FF0BAAFFD1C70D8E0E90066BDAB195500194` |
| `package.json` | `8F40F9ABC88095CA2AF1EB23DC3C0850BAC0C2E9C11F97151BE6B98151B7C36E` | `ABA36D73A5B2454A95262172F9CBCF2D30896700CC1EEE43C52099D7500E82E9` |
| `.env.offline-synthetic` | `24CD3A0C202DDB44AC07A62BDD273097155AB0B4B452F66E7E86B2517B6E5CE5` | `3D8CD00E5CE6A31ED0EABB9D3120F395EE3D7CA7AE7D886523F4574A4ACE05C1` |
| `android-offline/app/src/main/AndroidManifest.xml` | `5766D824862ED878FD574103AB41F5AB582FE61763395A42610367A54C86DE4E` | `5135BE23FC3059FEEF087750360D1BB36C2640D6FBD32570F2AD306A216909AD` |
| `vite.config.ts` | `A98B8635FF6A2CE0EFC8C3A4B7AA2139852266B7DB98D798141F74B7E874423D` | `D0E7EAF991F513ED67BE8FF0233C35335773950F5B19F49634EAD29670B4734F` |
| `android-offline/capacitor.config.json` | New | `C7A079BAD098BA4CED2FC6E65CE62CD70FBA78B56D0D3B9C62734A9EF364FF72` |
| `firebase-applet-config.offline-synthetic.json` | New | `6D4A1566A56FEC8E4179B76575CDE4DFAC6FE8BA5C03EC0234DE249494D83CD4` |
| `scripts/sync-offline-android-assets.mjs` | New | `FA11F65B5F66A09E0244DE71670FFEB0E0DF23ADD031F1DD0105B4F29F336E64` |
| `tests/offlineAndroidIsolation.test.mjs` | New | `988F372E91AB18763603B86754A68A9B78DA3A0D9D58390B9B845CA9291D8288` |
| `tests/syncOfflineAndroidAssets.test.mjs` | New | `B13BB54F72CB4FDFD1BD964BA7B50F43812D0B7CE36D5E10FCD57210C4579381` |

The previous generated `android-offline/app/src/main/assets/capacitor.config.json` was backed up before being replaced by the offline-only config; its original hash is in the backup manifest. Root `.env`, `.env.example`, `firebase-applet-config.json`, and production `capacitor.config.ts` remained unchanged:

| Protected file | SHA-256 |
|---|---|
| `.env` | `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8` |
| `.env.example` | `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487` |
| `firebase-applet-config.json` | `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0` |
| `capacitor.config.ts` | `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C` |

## 4. Focused validation

All commands were run serially; no PostgreSQL integrated suite was run.

| Validation | Result |
|---|---|
| Offline isolation, asset staging, layout, and synthetic workflow suites | 18/18 passed; exit 0 |
| Offline auth policy and execution-profile suites | 5/5 passed; exit 0 |
| Combined focused total | 23 passed, 0 failed, 0 skipped |
| TypeScript (`npm run lint`) | Passed; exit 0 |
| JavaScript syntax checks | Passed; exit 0 |
| Production web build (`npm run build`) | Passed; exit 0; production font links preserved |
| Offline web build and staging (`npm run build:android-offline`) | Passed; exit 0; 30 assets staged |
| Android Gradle (`gradlew --offline --no-daemon assembleDebug`) | Passed; exit 0; one APK assembly, 213.6 seconds |

The offline workflow tests cover deterministic synthetic GPS, country/city and pickup/destination data, passenger/driver ride request and lifecycle transitions, cancellation/completion, profile/history behavior, simulated payment with zero paid, and rejected payout. These are local synthetic API/test-double results, not full physical UI execution.

During pre-APK validation, the staging guard first rejected remote Google Fonts links; an offline-only Vite transform removed those links without changing production output. A subsequent build check exposed live Firebase config values in the offline bundle; an offline-only alias now substitutes the synthetic config. One intermediate Windows alias form failed before Android assembly and was corrected. The final offline build/staging and all subsequent checks passed. No second Android assembly was attempted.

Existing warnings: Vite reports a 1.35 MB JavaScript chunk above its 500 KB advisory threshold; Gradle reports deprecated features that may be incompatible with Gradle 10. Neither prevented the verified build.

## 5. APK result and static inspection

- Path: `android-offline/app/build/outputs/apk/debug/app-debug.apk`
- Package: `com.tarawaride.app.offline`
- App label: `Tarawa Ride Offline Test`
- Version: `1.0`, version code `1`; min SDK 26, target SDK 37
- Size: `19,751,302` bytes
- SHA-256: `28D01C01576A19BEA728F93B33350AEF94985953889FC160D249DF38B0F9E6FD`
- Signature: verified APK Signature Scheme v2; one Android Debug signer; signer certificate SHA-256 `b45b835277fdecd1889065f6aafc6f9ca4354110bb1bb01d25362b5586e17d68`
- Hash independently matched using PowerShell `Get-FileHash` and Node crypto.
- All 30 packaged public assets matched the staged files byte-for-byte. The packaged Capacitor config uses the offline package identity, has no remote server URL or navigation allowlist, and the HTML has no remote references.
- Static APK scan found no values from the live Firebase config in APK text assets. Effective permissions contain camera/media access only (plus the Capacitor dynamic-receiver permission); Internet, network-state, and GPS permissions are absent.
- The production/reference APK remains unchanged at SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`. The previous offline APK was preserved in the protected backup before the new Gradle output was written.

The APK was not installed, launched, or deployed. No emulator was created or launched.

## 6. Post-build safety and protected resources

- Port 5433 remained closed; no integrated runner or runner lock remained.
- PostgreSQL service identity/status remained `postgresql-x64-19`, Running, PID 3768.
- `.env`, `.env.example`, the live Firebase config, and production Capacitor config hashes matched their pre-build fingerprints.
- The old offline APK backup hash matched its recorded value; the production/reference APK hash was unchanged.
- No live Firebase request, real account/auth operation, real ride/payment, production DB modification, physical-device operation, ADB command, emulator operation, or deployment occurred.
- Asset staging temporary directories were absent after build.

## 7. Remaining limitations

- Physical status-bar/cutout/keyboard behavior and the historical location-prompt sequence cannot be verified without a separately authorized device test.
- No location permission is present in the offline APK, so synthetic workflows must use synthetic coordinates; actual location grant/deny/unavailable behavior remains a production-only path and was not exercised.
- Camera/media permissions remain in the offline manifest for existing profile/media capabilities; do not grant them during a future test unless the separately approved workflow requires them.
- UI navigation was not executed end-to-end on a physical device. Synthetic API/workflow tests passed, but they do not prove every screen interaction or native WebView rendering.
- The artifact is debug-signed/debuggable and is not suitable for store publication or production deployment.

## 8. Proposed physical-device checklist (requires separate authorization)

1. Approve a specific synthetic-only device and testing window; do not use production accounts or real passenger/driver data.
2. Verify the APK SHA-256 and package identity before any authorized installation.
3. Keep the test offline; verify no network access and no Firebase/API traffic.
4. On Home entry, return navigation, and driver/passenger switching, confirm no location permission prompt appears and synthetic GPS remains deterministic.
5. Check banner/header placement with status bars, display cutouts, rotation, scrolling, focused inputs, and keyboard visibility.
6. Exercise country/city and pickup/destination selection; request, accept, cancel, progress, and complete synthetic rides.
7. Verify account/activity/history screens, offline/unavailable-service messaging, simulated payment totals remain zero, and payout remains unavailable.
8. Capture sanitized screenshots/logs without personal location or account data; stop if unexpected network, permission, or real-service behavior appears.
9. Perform no device cleanup, uninstall, or data clearing unless separately authorized.

## Recommendation

**GO to request separate authorization for the physical-device synthetic test described above. NO-GO for installation, launch, production use, or release until that separate authorization and testing are completed.**
