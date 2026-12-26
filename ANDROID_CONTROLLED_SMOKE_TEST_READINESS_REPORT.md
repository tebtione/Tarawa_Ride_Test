# Android Controlled Smoke Test Readiness Report

Date: 2026-12-26

## Status

**NO-GO for application launch and smoke testing.**

The installed package matches the approved APK, but the current phone has validated cellular internet active and the app process was already present. Launching now could initiate Firebase/session or backend requests. No app launch, reinstall, uninstall or data clear was performed during preparation.

## Device And Package

- ADB serial: `ZD222N3P6S`
- Model: `moto g power 5G - 2024`
- Android: `15`, API `35`
- Package: `com.tarawaride.app`
- Version: `1.0`
- Version code: `1`
- Min SDK: `26`
- Target SDK: `37`
- APK signing: Android Debug, APK Signature Scheme v2
- Installed first/last update: `2026-12-25 20:28:07`
- Package state: installed, enabled, not hidden, not suspended, not quarantined
- Package process: PID `14378` observed

The process was observed without an application launch command from this preparation. Its prior start source is unknown and is not being attributed to owner approval.

## APK Verification

- local/installed APK size: `17,652,592` bytes
- local/installed SHA-256: `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`
- local and installed APK: exact hash match
- launch activity: `com.tarawaride.app/.MainActivity`
- signer: Android Debug
- signer SHA-256: `B45B835277FDECD1889065F6AFC6F9CA4354110BB1BB01D25362B5586E17D68`

Temporary pulled APK copies were removed.

## Network Safety

Read-only device checks found:

- Wi-Fi setting: `0` (off)
- mobile data setting: `1` (on)
- active default transport: cellular
- network state: validated, not suspended
- mobile network interface: active
- no active app launch was initiated

The phone is therefore not network-isolated. A launch can reach external services.

A future isolated test must use:

- no active Wi-Fi;
- no active mobile data;
- no active VPN;
- no Bluetooth-tethered or USB-tethered internet path;
- airplane mode enabled where permitted;
- explicit reconnect only if an authorized local backend is the intended target.

Do not change these settings until owner approval is given.

## Startup Safety Assessment

The APK initializes Firebase public configuration and performs startup/session checks:

- calls `getRedirectResult(auth)`;
- subscribes to `onAuthStateChanged(auth, ...)`;
- calls `getIdToken()` if Firebase restores a user;
- calls `refreshProfile()`;
- may call `/api/me` and related public/catalog/available-driver endpoints;
- registers a service worker when supported;
- requests location only from user action or an already-active location flow;
- does not start live payment operations without a booking/payment action.

The bundled public Firebase project is `phat-gamma-bg33w`. This does not authorize the target Firebase project or any live operation.

Launching in the current network state is unsafe for an offline-only test because Firebase/session or backend traffic can occur automatically.

## Application State

- package installed: true
- package stopped: false
- package hidden: false
- package suspended: false
- package quarantined: false
- clear-text traffic disabled in native config
- existing app data was not cleared
- existing app package was not reinstalled
- no live credentials or browser auth were initiated

## Supported Smoke Tests

After isolated network is established and launch is approved:

- app startup and splash behavior
- startup crash detection
- portrait/landscape layout
- Android back button
- app pause/resume
- process/death recovery
- login screen layout only
- passenger city selection
- synthetic Kiribati and Utah County locations
- pickup/destination UI
- location permission allow/deny
- camera permission allow/deny
- offline ride UI
- development simulation UI
- driver profile and synthetic online/offline UI
- chat/rate/cancel UI using synthetic records
- redacted logcat capture

## Backend-Dependent Features

The following require an authorized backend:

- account/session provisioning
- live ride dispatch
- live driver matching
- database-backed city/profile state
- live WebSocket updates
- real or test Stripe operations
- account deletion/migration
- live Firebase authentication

## Stop Conditions

Stop immediately if:

- cellular, Wi-Fi or VPN becomes active during offline test mode;
- Firebase Auth, Google sign-in or redirect activity starts unexpectedly;
- `/api/...` traffic reaches a production host;
- Stripe or payment UI is activated;
- database-backed live mutation occurs;
- a credential/token/email/phone/payment identifier appears in logcat;
- the app crashes before network isolation is verified;
- a package update or signature mismatch appears;
- existing app data appears modified without explicit approval.

## Redacted Logcat Command

Use only after separate launch approval:

```powershell
$adb = 'C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe'
$serial = 'ZD222N3P6S'
$log = 'C:\Users\tebak\OneDrive\Desktop\tarawa-offline-smoke-logcat.txt'

& $adb -s $serial logcat -c
& $adb -s $serial shell am force-stop com.tarawaride.app
& $adb -s $serial logcat -v threadtime com.tarawaride.app:D AndroidRuntime:E *:S |
  ForEach-Object {
    $_ -replace '(?i)(idToken|accessToken|refreshToken|cookie|password|email|phone|cardNumber|payment)[^\s]*', '<REDACTED>'
  } | Tee-Object -FilePath $log
```

Do not launch before network isolation is independently verified.

## Owner Authorization Required

The owner must separately approve:

1. complete network isolation;
2. whether to force-stop the already-running app process;
3. application launch;
4. test duration;
5. permission prompts allowed;
6. synthetic city/payment features;
7. logcat collection;
8. whether an offline-only APK variant is needed.

## GO/NO-GO

**GO:** read-only package inspection, network state review, UI/checklist preparation and evidence preservation.

**NO-GO:** application launch now.

A launch can become GO only after mobile data/Wi-Fi/VPN are isolated, the app process state is explicitly handled, and the owner approves the exact smoke-test scope.
