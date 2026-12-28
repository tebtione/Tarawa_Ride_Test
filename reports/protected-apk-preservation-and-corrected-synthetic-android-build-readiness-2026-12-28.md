# Protected APK Preservation and Corrected Synthetic Android Build Readiness Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Scope:** Exact preservation of the approved offline synthetic APK, one offline `assembleDebug` build, and static APK integrity/isolation inspection. No application source edit, APK installation or launch, ADB command, emulator/device operation, integrated rehearsal, database change, live-service call, or deployment occurred.

## 1. Executive outcome

The exact previously approved synthetic APK was copied to a unique protected directory under local `%LOCALAPPDATA%`, outside OneDrive and Gradle output/cleanup paths. The original and copy match at 18,055,765 bytes and SHA-256 `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`. PowerShell and Node crypto independently verified the copy. Its directory and files have protected, explicit ACLs; the current user has read-only access, while SYSTEM and local Administrators have full control.

After the backup passed its integrity and ACL checks, the formal pre-build gate was **GO**. Exactly one offline Gradle build succeeded. The new APK retains the synthetic package/version and signing certificate, contains the complete validated staged asset tree, and passes the static permission and isolation checks below.

**Recommendation:** **GO to request separate, narrowly scoped physical-device verification authorization.** This report does not authorize installation or launch. The intermittent status-icon visibility finding remains unresolved; this build has not been tested on a device.

## 2. Reference reports and checksum verification

| Report | Supplied SHA-256 | Result |
|---|---|---|
| Full Integrated Rehearsal Verification and Readiness Report | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` | Original report and sidecar were not present in the current repository `reports` directory, so no fresh digest comparison was possible. The digest is recorded as previously verified in the prior investigation record. |
| Physical Android UI and Cancellation Audit Root-Cause Investigation | `3FE3C55C0FC406478A6654ACADA6D88EFD07044D576EE7B4240FA602391FDCF9` | Report and sidecar matched. |
| Navigation Scroll and Cancellation Audit Remediation Readiness | `0D6DBAFCA2DC1B0EBE07CB4FC31E63EE1AA07E87FEE079557B7720B37D8D7497` | Report and sidecar matched. |
| ADB Host-State Investigation and Synthetic APK Build Readiness | `59F1447C89A447719D76BF98DCC218D017AB8F7F1384F8EE315032D46C863578` | Report and sidecar matched. |
| Latest Controlled Physical Android Synthetic Retest | `DD8E2E9CBCC4F4CDB664ACD56E9CCE146611446F4AF0F9F04E3CB433105DEB24` | Report and sidecar matched. |
| Synthetic Android Defect Remediation and Offline APK Readiness | `978783306492D0D6A9DC9D96BFA2AF24CB049FD4133E6C01258881132FAEDB05` | Report and sidecar matched. |

PowerShell verified each available report digest against its supplied value and sidecar. The missing integrated-rehearsal report remains a documentation limitation; it did not alter the independently verified APK, source, asset, or host-state gates.

## 3. Mandatory preflight

- **Workspace / branch:** expected repository, `main`.
- **Pre-existing worktree state:** the previously authorized remediation changes remain in `src/App.tsx`, `src/components/ActivityView.tsx`, `src/components/PassengerView.tsx`, `src/lib/offlineSyntheticApi.ts`, `src/types/domain.ts`, `tests/androidSyntheticLayout.test.mjs`, `tests/offlineSyntheticWorkflow.test.mjs`, and new `src/lib/topLevelNavigation.ts`. Earlier reports were also untracked. No application-source files were changed by this build task.
- **Validated source hashes:** all eight changed source/test files above matched the updated SHA-256 ledger in the remediation readiness report.
- **Current synthetic APK before build:** `android-offline\app\build\outputs\apk\debug\app-debug.apk`, 18,055,765 bytes, SHA-256 `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`. Static manifest identity was `com.tarawaride.app.offline`, version `1.0`, version code `1`.
- **Production/reference APK:** `android\app\build\outputs\apk\debug\app-debug.apk`, 17,652,592 bytes, SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- **Native/configuration fingerprints:** offline `MainActivity.java` `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE`; offline Capacitor config `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7`; production Capacitor config `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C`; `.env` `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8`; `.env.example` `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487`; Firebase applet config `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0`.
- **PostgreSQL / port:** service `postgresql-x64-19` remained `Running`, `Automatic`, PID `3768`; port `5433` had no listener.
- **Runner/build/lock state:** no active project runner or build process and no project, isolated-runner, or temporary regression lock was found.
- **ADB:** one Google-signed SDK 37.0.3 background server remained present at PID `10448`, using the standard `fork-server server` command and loopback listener. It was not invoked or stopped. Device connection state remains unknown.
- **Resources:** immediately before the build gate, free RAM was 2.11 GB and free C: disk was 202.94 GB. No conflicting build was active.
- **Build prerequisites:** Android Studio JDK `25.0.4.1`, Gradle `9.8.2` wrapper distribution, Android Gradle Plugin `9.4.1`, Android API 37, Build Tools `36.0.0`, `apksigner`, and `apkanalyzer` were available locally. Java was not on the initial PowerShell PATH; the existing Android Studio JDK was used via process-local `JAVA_HOME` and PATH only. No persistent host environment or security configuration was changed.
- **Offline task inspection:** offline Gradle files contain no custom ADB, emulator, install, connected-device-test, or `Exec` hook. The selected `assembleDebug` task is host-side packaging, not installation. Gradle ran with `--offline`.

The previously recorded 26/26 focused regression, 11/11 post-staging checks, TypeScript validation, production web build, and offline asset staging results were reviewed rather than unnecessarily rerun. The staged `dist` and Android public asset trees each contained 30 files and matched by relative path and SHA-256 before building.

## 4. Protected preservation of the previous APK

**Backup directory:**  
`C:\Users\tebak\AppData\Local\TarawaRide\ProtectedBackups\2026-12-28\synthetic-apk-preservation-E857B77A-103128-ea0ca92b74b942e68e2e1bf32fffabd2`

| Item | Location / result |
|---|---|
| Preserved APK | `...\synthetic-apk-preservation-E857B77A-103128-ea0ca92b74b942e68e2e1bf32fffabd2\app-debug.apk` |
| APK size / SHA-256 | 18,055,765 bytes / `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4` |
| Hash verification | PowerShell and Node crypto matched the original expected hash and size. |
| APK checksum sidecar | `...\app-debug.apk.sha256`; contents match the APK hash and filename. |
| Backup manifest | `...\backup-manifest.json`; records source and backup paths, package/version, size, hash, and access policy. Manifest SHA-256: `D2AD36E9199F4233590A593208DAFAD8BD04E8CDEACF4A77EC3544F1C321B608`. |
| Storage isolation | Under `%LOCALAPPDATA%`; outside OneDrive, repository, and Gradle build outputs. |
| Access control | Inheritance disabled on the backup directory and each file. Current user has directory Read/Execute and file Read only; SYSTEM and local Administrators have Full Control. Each DACL has exactly these three explicit allow entries; no inherited ACEs. |
| File attributes | APK, sidecar, and manifest are marked read-only in addition to the restrictive ACL. |
| Post-build integrity | Original backup still matches its expected size/hash, sidecar, and manifest. |

The ACL was checked with `icacls` and `Get-Acl`, including rights, inheritance, and ACE identities. An initial strict verifier incorrectly parsed the `FileSystemRights` enum and stopped; read-only inspection confirmed the intended ACL, and a corrected exact-rights verifier passed for the directory and all three files. The backup ACL protects against ordinary accidental modification/deletion and Gradle cleanup; no unrelated filesystem permissions were changed.

## 5. Validated source and staged asset gate

All source and test fingerprints matched the previously validated remediation ledger. The changes present in that baseline include:

- Shared top-level navigation scroll reset in `src/lib/topLevelNavigation.ts` and its app call sites.
- Offline cancellation visibility feedback and a persisted synthetic `ride.cancelled` audit event with stable event identity and timestamp.
- Fail-closed cancellation persistence, duplicate cancellation prevention, and unchanged allowed cancellation stages.
- Existing simulated payment wording and route-progress behavior, without changes to financial or production-backend rules.

The latest recorded regression results remain **26/26 focused tests passed**, **11/11 post-staging checks passed**, TypeScript validation passed, production web build passed, and offline asset staging passed. This task did not modify those sources or rerun those tests.

The offline staged assets still exactly matched `dist` (30/30 files). The native Android status-bar and inset implementation remained unchanged at the verified `MainActivity.java` hash above. The offline source and merged debug manifest had no Internet, network-state, coarse/fine location, or GPS permissions. Offline Google Services JSON remained absent; staged assets had no remote Google font references.

## 6. Formal build decision and exact build record

**Pre-build decision: GO.** The previous APK was independently preserved and protected; its hash, size, manifest, and ACL passed. The production APK, offline package/configuration, source hashes, staged assets, permissions, local dependencies, host resources, and runner/lock checks all passed. No safety guard was bypassed.

- **Project:** `android-offline`
- **Command:** `.\gradlew.bat --offline --no-daemon --max-workers=1 assembleDebug`
- **Task:** `assembleDebug` (including `:app:assembleDebug`); no install or connected-device task was invoked.
- **Start:** `2026-12-28T10:33:28.6985924-07:00`
- **Completion:** `2026-12-28T10:35:15.7338720-07:00`
- **Duration:** 107.035 seconds
- **Exit code:** `0`
- **Outcome:** `BUILD SUCCESSFUL`; 62 actionable tasks, 3 executed, 59 up-to-date.
- **Warnings:** Gradle reported deprecated features that will be incompatible with Gradle 10. The build still succeeded. Gradle also generated its standard `android-offline\build\reports\problems\problems-report.html`.

No retry, source edit, dependency upgrade, ADB operation, device operation, or live-service access occurred.

## 7. New synthetic APK metadata and integrity

| Field | Result |
|---|---|
| APK | `android-offline\app\build\outputs\apk\debug\app-debug.apk` |
| Size | `18,056,660` bytes |
| SHA-256 | `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A` |
| Independent digest | PowerShell and Node crypto produced the same hash and size. |
| Checksum sidecar | `android-offline\app\build\outputs\apk\debug\app-debug.apk.sha256`; PowerShell and Node verification passed. |
| Package | `com.tarawaride.app.offline` |
| Version | `1.0`, version code `1` |
| Signing | `apksigner verify` passed. New APK signer certificate SHA-256 `b45b835277fdecd1889065f6aafc6f9ca4354110bb1bb01d25362b5586e17d68` matches the previous synthetic APK. |

### Static package and isolation inspection

- All **30/30** APK `assets/public` entries matched their staged source files by relative path and SHA-256. No staged public file was missing or altered in the APK.
- The packaged `assets/capacitor.config.json` matched the offline source asset.
- The packaged bundle contains the synthetic cancellation audit markers (`ride.cancelled`, `cancelledAt`) and simulated-payment/no-payment wording. The bundled public assets are byte-identical to the validated staged tree containing the navigation and cancellation corrections.
- The final effective permission set exactly matches the previous synthetic APK: camera, read-media images, legacy read-external-storage capped at API 32, and the app-scoped non-exported dynamic-receiver permission. No Internet, network-state, location, or GPS permission was present; no unexpected permission was added.
- Across 483 APK archive entries, static scans found zero known Firebase configuration value matches, zero remote-font URL matches, and zero matches for the scanned Google API key, AWS key, Stripe key, GitHub token, or private-key-header patterns. The scan did not print or expose any credential values.
- APK checksum sidecar, package/version metadata, signing, permissions, asset hashes, and static isolation checks passed.
- Offline `MainActivity.java`, Capacitor configs, `.env`, `.env.example`, Firebase configuration, production APK, and the protected previous APK retained their expected hashes after the build.

No installation or application launch was performed.

## 8. Post-build host and protected-resource verification

- PostgreSQL remains `Running`, `Automatic`, PID `3768`; port `5433` remains closed. No database was accessed.
- No integrated rehearsal ran; no project or temporary runner lock remains.
- No Gradle/build or runner process remained after completion.
- The original synthetic APK remains intact in its protected backup; the production/reference APK hash remains `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- Source fingerprints and the native Android status-bar/inset implementation remain unchanged.
- Firebase/configuration fingerprints remain unchanged.
- The single previously observed ADB server remains running and untouched. No ADB executable or command was invoked; no device query occurred. Physical-device connection state remains unknown.
- No emulator, install, launch, force-stop, uninstall, data-clear, live-service, payment, financial, deployment, or app-store operation occurred.
- The expected Gradle problems report and requested APK checksum sidecar are build outputs. No additional temporary evidence directory or lock was created.

## 9. Remaining defects and proposed physical-device verification

The new APK has only static host-side validation. The intermittent Android status-icon absence remains unresolved, and the physical behavior of navigation scrolling, cancellation presentation, and audit persistence has not been revalidated on a device.

**Proposed checklist, only after separate authorization:**

1. Perform a fresh, authorized device preflight; identify the single target and confirm isolation without touching the original production app or unrelated packages.
2. Verify the APK checksum and synthetic package identity before any authorized installation. Install/launch only `com.tarawaride.app.offline`.
3. Check Home, Activity, and Account top-level navigation after scrolling, including content visibility at the top and bottom and return-to-top behavior.
4. Exercise synthetic cancellation only at the existing allowed stages; confirm in-progress cancellation remains rejected, the audit event is created once with the expected status/time/identity, and passenger/driver history remains consistent after navigation/remount and authorized restart.
5. Confirm simulated-payment wording and route-progress behavior, with no real payment, location permission, live map, Firebase, or backend operation.
6. Capture sanitized evidence for status-bar visibility across startup, navigation, map/pin, receipt/modal, cancellation, and completion states. Record the intermittent icon finding as unresolved unless repeatable evidence establishes the cause and outcome.
7. After any separately authorized session, stop only the synthetic app if required and verify the original app/database/configuration remain unchanged.

**Recommendation:** **GO to request separate, narrowly scoped physical-device verification authorization for this corrected offline synthetic APK.** This is not authorization to install or launch. Keep the status-icon issue open until reliable physical-device evidence resolves it.
