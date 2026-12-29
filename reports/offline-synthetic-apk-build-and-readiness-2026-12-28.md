# Offline Synthetic APK Build and Readiness Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`

## 1. Outcome and scope

The single authorized offline Android debug build completed successfully. Static artifact verification passed. No source edits, tests, APK installation, ADB commands, physical-device or emulator operations, integrated PostgreSQL rehearsal, database access, live-service operation, or deployment occurred.

The build command was run once from `android-offline`:

```text
.\gradlew.bat --offline --no-daemon --max-workers=1 assembleDebug
```

| Build record | Result |
|---|---|
| Started (UTC) | 2026-12-28T21:01:48.9708962+00:00 |
| Finished (UTC) | 2026-12-28T21:05:32.1356462+00:00 |
| Duration | 223.16 seconds |
| Exit code | 0 |
| Gradle result | `BUILD SUCCESSFUL in 3m 42s` |
| Relevant tasks | `:app:packageDebug` and `:app:assembleDebug` succeeded |
| Retries | None |
| Tests | Not run |

No `clean`, Capacitor sync, install, connected-device, emulator, or test task was invoked. The Android Studio JBR was selected through process-local `JAVA_HOME`/`PATH`; no persistent host configuration was changed.

## 2. Reference report verification

The supplied reference digests were checked during preflight against available reports and checksum sidecars. The prior readiness report records the full integrated-rehearsal report copy as unavailable for a fresh local digest comparison at that time; its supplied digest remains recorded from the earlier verification history.

| Reference | Supplied SHA-256 |
|---|---|
| Full Integrated Rehearsal Verification and Readiness | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` |
| Physical Android UI and Cancellation Audit Root-Cause Investigation | `3FE3C55C0FC406478A6654ACADA6D88EFD07044D576EE7B4240FA602391FDCF9` |
| Navigation Scroll and Cancellation Audit Remediation Readiness | `0D6DBAFCA2DC1B0EBE07CB4FC31E63EE1AA07E87FEE079557B7720B37D8D7497` |
| ADB Host-State Investigation and Synthetic APK Build Readiness | `59F1447C89A447719D76BF98DCC218D017AB8F7F1384F8EE315032D46C863578` |
| Latest Controlled Physical Android Synthetic Retest | `DD8E2E9CBCC4F4CDB664ACD56E9CCE146611446F4AF0F9F04E3CB433105DEB24` |
| Synthetic Android Defect Remediation and Offline APK Readiness | `978783306492D0D6A9DC9D96BFA2AF24CB049FD4133E6C01258881132FAEDB05` |

## 3. Pre-build gate and protected APK backup

The final pre-build gate was **GO**:

- Worktree was clean on `main`.
- The existing offline APK was still exactly 18,056,660 bytes with SHA-256 `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A`.
- The production/reference APK was 17,652,592 bytes with SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- PostgreSQL service `postgresql-x64-19` was Running/Automatic, PID 3768. Port 5433 had no listener.
- No workspace `runner.lock`, conflicting project/build process, or integrated runner was found.
- The existing offline synthetic APK signer and package identity had been verified in preflight.

The exact pre-build APK and its existing output sidecar were copied to:

`C:\Users\tebak\AppData\Local\TarawaRide\ProtectedBackups\2026-12-28\synthetic-apk-preservation-38282CABB8ADDAED-c0ba7e13302b49629c724299e7b0d580`

The backup APK is 18,056,660 bytes and matches the original hash `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A` in both PowerShell and Node crypto. The manifest SHA-256 is `CF84FE529D024FB7A25FF6FA4DAAA3A5FE491368DADC02EA72A7E5574EB85CF8`; its checksum sidecar was verified. The preserved pre-build checksum sidecar also matches the original APK.

**ACL note:** the backup directory has a protected DACL with three explicit Allow entries: SYSTEM and local Administrators have Full Control; the current user has ReadAndExecute. The APK has its own protected three-entry DACL; the current user has Read only. The four metadata files inherit the same three allowed entries from the protected directory. No Everyone ACE or current-user write-capable file permission was found.

The backup command attempted to set the Windows ReadOnly attribute after restricting the file DACL. That attribute change was denied as expected for a read-only user. No ACL was loosened, no backup retry was made, and no subsequent backup writes occurred. The ReadOnly attribute is absent on the five backup files; protection is provided by the verified directory/file DACLs, not by that attribute. The saved APK and manifest were independently hash-verified before proceeding.

## 4. Built APK and static verification

| Property | Result |
|---|---|
| Path | `android-offline\app\build\outputs\apk\debug\app-debug.apk` |
| Package | `com.tarawaride.app.offline` |
| Version / code | `1.0` / `1` |
| Size | 18,059,264 bytes |
| SHA-256 | `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803` |
| Signing | `apksigner verify` passed |
| Signer certificate SHA-256 | `B45B835277FDECD1889065F6AAFC6F9CA4354110BB1BB01D25362B5586E17D68` |
| Output checksum sidecar | `android-offline\app\build\outputs\apk\debug\app-debug.apk.sha256`; matches APK |
| Independent digest | PowerShell and Node crypto matched |

Static inspection results:

- `aapt` confirmed the expected package and version.
- All 30 packaged `assets/public` files matched the staged source files byte-for-byte by SHA-256. Both packaged Capacitor configuration files matched their staged copies.
- Required offline cancellation-diagnostics, pickup-label, and `SIMULATED · NOT PAID` markers were present.
- The effective permission set includes camera and media permissions, plus the app-scoped non-exported dynamic-receiver permission. It contains no Internet, network-state, location, or GPS permission.
- Offline `google-services.json` was absent from the APK. The scanned APK text contained no remote Google font endpoints, Firebase endpoint patterns, Google API-key pattern, or PEM private-key header.
- No runtime behavior, application update compatibility, or device rendering was tested by these static checks.

The output APK is 2,604 bytes larger than the preserved pre-build APK. Its signature, package/version identity, required assets, permission restrictions, and targeted content scans passed; the size difference alone does not establish a behavioral change.

## 5. Protected-resource and post-build checks

- The production/reference APK remains 17,652,592 bytes with SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- The original offline APK remains preserved in the protected backup described above.
- Source/configuration fingerprints still match the prior approved readiness ledger:
  - Offline `MainActivity.java`: `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE`
  - Offline `capacitor.config.json`: `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7`
  - Production `capacitor.config.ts`: `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C`
  - `.env`: `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8`
  - `.env.example`: `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487`
  - `firebase-applet-config.json`: `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0`
- Before creating this report, Git status was clean after the build and APK sidecar update; no application source change occurred. This report and its checksum sidecar are the expected report artifacts.
- PostgreSQL remains Running/Automatic, PID 3768; port 5433 remains closed. No database was accessed or changed.
- No project runner/build process or workspace runner lock remained.
- No ADB command, device query, physical-device or emulator operation, integrated rehearsal, live-service operation, or deployment occurred. Physical-device connection state remains unknown.

## 6. Readiness recommendation and limitations

| Action | Recommendation |
|---|---|
| Static acceptance of this offline synthetic APK | **GO** |
| APK installation or physical-device testing | **NO-GO** without separate authorization |
| Integrated PostgreSQL rehearsal | **NO-GO** without separate authorization |
| Production or store release readiness | **NO-GO**; no runtime/device or release validation was performed |

The artifact is ready for a separately authorized next step only. This report does not authorize installation, ADB use, device access, an integrated rehearsal, production operations, or deployment.
