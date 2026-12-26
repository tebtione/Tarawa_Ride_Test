# Physical Android Device Testing Readiness Report

Date: 2026-12-26

## Status

**GO for offline physical-device installation and smoke testing of the existing debug APK.**

**NO-GO for live Firebase, live backend, live payment or database operations.**

The package is already installed on the authorized test device and exactly matches the newly built APK hash.

## Verified APK

- absolute path: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android\app\build\outputs\apk\debug\app-debug.apk`
- size: 17,652,592 bytes
- SHA-256: `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`
- package: `com.tarawaride.app`
- versionName: `1.0`
- versionCode: `1`
- minimum SDK: `26`
- target/compile SDK: `37`
- launch activity: `com.tarawaride.app/.MainActivity`
- APK Signature Scheme v2: verified
- signer: Android Debug
- signer SHA-256: `B45B835277FDECD1889065F6AFC6F9CA4354110BB1BB01D25362B5586E17D68`

## Device Verification

Verified authorized device:

- serial: `ZD222N3P6S`
- model: `moto g power 5G - 2024`
- Android release: `15`
- API level: `35`
- package state: already installed
- installed versionName: `1.0`
- installed versionCode: `1`
- installed and built APK SHA-256: identical
- installed signer: same Android Debug certificate
- launch activity resolution: passed

No installation or app launch was performed during this verification.

## Startup Safety

The generated APK serves local bundled web assets and does not contain a remote Capacitor server URL. It still embeds public Firebase configuration for `phat-gamma-bg33w`.

Startup safety findings:

- Firebase Auth initializes from public configuration.
- The app does not automatically execute Google sign-in during startup.
- `getRedirectResult`, auth-state subscription and session refresh run as authentication/session behavior, not as live credential acquisition by the APK installer.
- Backend API calls use relative `/api/...` URLs and require a matching backend origin for functional testing.
- Real Firebase sign-in, live database operations and real payment operations remain prohibited unless separately authorized.

## Installation Procedure

Use only after the user approves offline physical-device testing.

```powershell
$adb = 'C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe'
$serial = 'ZD222N3P6S'
$apk = 'C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android\app\build\outputs\apk\debug\app-debug.apk'

& $adb devices -l
& $adb -s $serial get-state
& $adb -s $serial install -r $apk
& $adb -s $serial shell monkey -p com.tarawaride.app -c android.intent.category.LAUNCHER 1
```

Stop conditions:

- no authorized device;
- device state not `device`;
- `INSTALL_FAILED_UPDATE_INCOMPATIBLE` or signer mismatch;
- unexpected package replacement prompt;
- live login/payment/backend traffic appears unexpectedly.

Do not uninstall if the package signer or installed source is uncertain. For a compatible same-debug-signature replacement, use:

```powershell
& $adb -s $serial install -r $apk
```

Do not use `-d` or `--user 0` unless separately approved.

## Offline Smoke-Test Checklist

- app icon and launch activity
- splash/startup layout
- portrait and landscape layout
- passenger city selection
- South Tarawa and Betio selection
- Utah test-market UI only if development gates are enabled
- pickup/destination map pin selection
- map fallback behavior without network
- destination confirmation
- phone validation
- minor/adult-accompaniment checkbox
- simulated payment visibility
- no real Stripe or captured payment
- driver profile screen
- location permission allow/deny
- driver go-online denial outside active area
- 90-second location freshness UI
- active ride/cancellation UI
- WebView resize and soft keyboard behavior
- app pause/resume and rotation
- offline/reconnect warning
- no unexpected Firebase popup or redirect
- no live database mutation

## Logcat Collection

Start redacted log capture only during an approved smoke test:

```powershell
$adb = 'C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe'
$serial = 'ZD222N3P6S'
$log = 'C:\Users\tebak\OneDrive\Desktop\tarawa-device-logcat.txt'

& $adb -s $serial logcat -c
& $adb -s $serial shell am force-stop com.tarawaride.app
& $adb -s $serial shell monkey -p com.tarawaride.app -c android.intent.category.LAUNCHER 1

Start-Process -NoNewWindow -FilePath $adb -ArgumentList @(
  '-s',$serial,'logcat','-v','threadtime','com.tarawaride.app:D','AndroidRuntime:E','*:S'
) -RedirectStandardOutput $log
```

Sensitive filtering/redaction checklist:

- do not copy Firebase ID tokens;
- do not copy session cookies;
- do not copy phone numbers/email addresses;
- do not copy payment identifiers or card data;
- do not copy database credentials;
- stop logging immediately if an unexpected live service is contacted.

A safer filtered capture command:

```powershell
& $adb -s $serial logcat -d -v threadtime com.tarawaride.app:D AndroidRuntime:E *:S |
  ForEach-Object {
    $_ -replace '(?i)(idToken|token|cookie|password|card|phone|email)=[^\s]+','${1}=<REDACTED>'
  }
```

## Backend Connectivity

Do not use live Firebase or a production database for this test.

Approved offline-safe approaches:

- local web bundle UI testing without backend operations;
- an explicitly separate local/rehearsal backend over localhost or LAN;
- simulated payment ledger only;
- development GPS simulation only;
- no `CAPACITOR_SERVER_URL` pointing to production unless explicitly approved.

The native manifest allows HTTPS navigation and rejects cleartext traffic. An authorized local HTTP backend would require a separately approved Android cleartext exception or HTTPS local tooling.

## Remaining Drizzle/esbuild Finding

The remaining audit finding is:

- esbuild <=0.24.2
- advisory: GHSA-67mh-4wv8-2f99
- chain: legacy @esbuild-kit loader used by Drizzle toolchain
- severity: moderate
- runtime exposure: primarily development tooling, not normal application runtime
- forced fix suggests a breaking Drizzle downgrade to 0.18.1

No forced fix should be applied until Drizzle 0.31 migration compatibility is approved and retested.

## Target SDK and Google Play

Target SDK 37 is complete in the manifest and build configuration. Google Play submission still requires:

- signed release AAB
- upload key/keystore
- Play App Signing decision
- Play Console app record
- Data Safety declarations
- location permission explanation
- account deletion support
- content rating
- privacy policy
- internal testing track and tester list
- Firebase SHA/key registration only if separately approved

## Firebase and Revocation Authorization

No live Firebase operation is authorized. Remaining separate approvals:

- dedicated rehearsal service account;
- narrow impersonation/lookup/update IAM scope;
- in-memory short-lived credential delivery;
- protected credential isolation test;
- OAuth authorized origins;
- disposable Google test identity;
- conclusive 60-second token revocation test;
- separate disable/delete scope;
- production project cutover and owner mapping authorization.

## GO/NO-GO

**APK installation: GO** for the authorized Moto G debug phone and offline smoke testing.

**Live app backend: NO-GO** until a separate backend target is approved.

**Firebase/browser auth: NO-GO**.

**Real payment/database/identity operations: NO-GO**.

**Google Play release: NO-GO** until signing, store setup and Play policy declarations are completed.
