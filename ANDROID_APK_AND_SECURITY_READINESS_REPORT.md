# Android APK and Security Readiness Report

Date: 2026-12-26

## Status

**Android APK: READY for physical-device installation and offline smoke testing.**

**Google Play internal distribution: CONDITIONAL NO-GO until signing, registration and Store listing preparation are completed.**

**iOS/TestFlight: NO-GO until macOS/Xcode and signing are available.**

**Live Firebase/payment/database operations: NO-GO.**

## Android Build Completion

Build result:

- Gradle: `BUILD SUCCESSFUL`
- Debug tasks: 65 actionable tasks
- JDK: Android Studio JBR
- Android SDK: `C:\Users\tebak\AppData\Local\Android\Sdk`
- SDK platform: `android-37.0`
- build-tools: `36.0.0`
- compile SDK: `37`
- target SDK: `37`
- minimum SDK: `26`
- Gradle 9.8.2
- Android Gradle Plugin: `9.4.1`

## APK Information

Exact path:

```text
C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android\app\build\outputs\apk\debug\app-debug.apk
```

- size: 17,649,584 bytes
- size: 16.835 MiB
- SHA-256: `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`
- package: `com.tarawaride.app`
- versionCode: `1`
- versionName: `1.0`
- launch activity: `com.tarawaride.app.MainActivity`
- label: `Tarawa Ride`
- debug APK: `application-debuggable=true`
- ZIP entries: 484
- DEX files: 7
- AndroidManifest present: yes

## APK Signature

- APK Signature Scheme v2: verified
- debug certificate signer: Android Debug
- certificate SHA-256: `B45B835277FDECD1889065F6AFC6F9CA4354110BB1BB01D25362B5586E17D68`
- key algorithm: RSA 2048-bit
- standard debug keystore: `C:\Users\tebak\.android\debug.keystore`
- JAR signature scheme v1: false, normal for this output

The APK is suitable for local/offline physical-device testing only. It is not a release-signed Play Store artifact.

## Manifest Permissions

- INTERNET
- ACCESS_NETWORK_STATE
- ACCESS_COARSE_LOCATION
- ACCESS_FINE_LOCATION
- CAMERA
- READ_MEDIA_IMAGES
- READ_EXTERNAL_STORAGE max SDK 32
- optional GPS feature
- optional camera feature
- cleartext traffic disabled

## Physical Device Installation

1. On the Android phone, enable developer options and USB debugging.
2. Connect the phone by USB and accept the RSA debugging prompt.
3. From Windows PowerShell:

```powershell
$adb = 'C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe'
& $adb devices
& $adb install -r 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android\app\build\outputs\apk\debug\app-debug.apk'
& $adb shell monkey -p com.tarawaride.app -c android.intent.category.LAUNCHER 1
```

4. Stop if `adb devices` shows unauthorized/offline or install reports a package/signature conflict.
5. If an older package exists, remove it only after confirming it is the `com.tarawaride.app` debug package:

```powershell
& $adb uninstall com.tarawaride.app
& $adb install 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android\app\build\outputs\apk\debug\app-debug.apk'
```

Do not uninstall unknown production packages. Do not install the APK on a carrier or user account profile containing real payment credentials unless explicitly approved.

## Offline Physical-Device Smoke Test

- app launch and splash screen
- login fallback and session behavior
- passenger city selection: South Tarawa, Betio, Bikenibeu/Bonriki
- Utah test-market selection if explicitly enabled
- map loads with and without Google Maps network access
- pickup/destination pin selection
- development location simulation availability
- ride request fields and validation
- simulated payment mode only
- no real Stripe or captured payment
- driver compliance/go-online denial behavior
- GPS location permission allow/deny
- active ride, cancellation and messaging UI
- offline warning and reconnect behavior
- app resume, rotation and privacy permission denial
- no live Firebase sign-in or live credential request

Backend connectivity for smoke testing:

- use only an approved local/rehearsal backend URL;
- require HTTPS in the native wrapper for production-style testing;
- set `CAPACITOR_SERVER_URL` only after a separately approved backend is available;
- do not use the old Firebase project or live payment keys.

## Dependency Security Results

Before remediation:

- 9 production vulnerabilities
- 5 high
- 4 moderate
- 0 critical

Safe completed remediation:

- Firebase upgraded to `13.5.1`
- firebase-admin upgraded to `14.7.0`
- websocket-driver upgraded to `0.8.3`
- resulting production audit: 4 moderate, 0 high, 0 critical

Remaining vulnerability chain:

- advisory: `GHSA-67mh-4wv8-2f99`
- package: esbuild <=0.24.2
- chain: drizzle-kit 0.19.0-beta through the @esbuild-kit legacy loader
- npm fix suggestion: downgrade/replace drizzle-kit 0.18.1
- issue: the suggested fix is a breaking major/toolchain change

No `npm audit fix --force` was executed.

Protected package backups:

```text
protected-backups\2026-12-26-dependency-review\package.json
protected-backups\2026-12-26-dependency-review\package-lock.json
```

Actual package hashes:

- package.json: `8E6CAE6D47E726B6703965B5CEA827E1E588A05FD2BE07C9E082B6540129378A`
- package-lock.json: `8A5DB56A1A76A1FA790D7F54B671F429E700E0E60DEB63D60616C6CDE55B789D`

Current versions:

- Firebase: `^13.5.1`
- firebase-admin: `^14.7.0`
- websocket-driver: `0.8.3`
- drizzle-kit: `^0.31.11`
- esbuild: direct/indirect `0.28.2`

## Dependency Reachability Review

- gRPC/Firebase/Firestore findings: removed after Firebase/Admin upgrades.
- Firestore is not directly imported in the reviewed application source; Firebase SDK compatibility is still maintained.
- websocket-driver is reachable through Firebase Realtime Database/faye dependencies and was patched to 0.8.3.
- esbuild 0.18.20 remains only in the legacy Drizzle/esbuild-kit toolchain; the direct application build uses esbuild 0.28.2.
- The remaining advisory is primarily a development-tool/server dev-chain risk unless the legacy loader is exposed as a dev server.

## Validation Results

- package.json/package-lock consistency: passed
- `npm ls --all` no invalid or unmet packages
- full suite: 154 passed, 5 skipped, 0 failed
- `npm run lint`: passed
- `npm run build`: passed
- Android Capacitor sync: passed
- Android clean build: passed
- APK ZIP/DEX structure: passed
- package identity: passed
- debug APK signature v2: passed
- synthetic evidence: preserved
- committed evidence count: unchanged

## Google Play Preparation

Required for internal testing:

- Google Play Console account
- app registration for `com.tarawaride.app`
- signed release upload key/keystore
- AAB generation via `bundleRelease`
- Play App Signing enrollment decision
- privacy policy URL
- Data Safety declarations
- location permission declarations and user-facing reasons
- camera/photo permission declarations
- account deletion support
- content rating and target audience declarations
- store listing assets and screenshots
- closed/internal tester list
- Firebase package signing SHA authorization only if separately approved

The existing debug APK is not suitable for Play Store upload.

## iOS Preparation

- iOS shell and manifest XML remain preserved.
- Windows OneDrive symlink creation remains unavailable.
- macOS/Xcode is required for iOS package sync/archive.
- Apple signing team, provisioning profile and TestFlight record remain required.
- Firebase URL schemes and Safari redirect behavior remain to be separately approved and tested.

## Remaining Blockers

- Android device smoke test.
- release signing key and Play upload key.
- Google Play app registration and Data Safety.
- macOS/iOS signing and TestFlight.
- remaining 4 moderate legacy Drizzle/esbuild findings.
- live Firebase credential isolation and browser auth.
- live revocation and identity migration.
- database rehearsal approval.
- real payment and Stripe production approval.

## GO/NO-GO

**APK creation: GO**

**Physical-device debug smoke test: CONDITIONAL GO**, subject to USB device authorization and an approved backend/simulation mode.

**Google Play internal testing: NO-GO** until signing and Play Console setup are complete.

**iOS/TestFlight: NO-GO** until macOS/Xcode and Apple signing are available.

**Firebase/live database/payment operations: NO-GO**.
