# Android Network Isolation Verification Report

Date: 2026-12-26

## Status

**Network isolation: GO for controlled offline testing.**

**Existing-process termination: NO-GO until owner authorization.**

**Controlled application launch: NO-GO until owner authorization.**

**Offline smoke testing: CONDITIONAL GO after isolation and process handling are approved.**

## ADB and Device

- ADB serial: `ZD222N3P6S`
- State: `device`
- Model: `moto g power 5G - 2024`
- Android: `15`
- API: `35`
- Owner package user: `User 0: Owner`

## Network Isolation

Read-only values observed:

- airplane mode: `1`
- Wi-Fi: `0`
- mobile data: `1`
- Bluetooth: `0`
- active default network: `none`
- no `MOBILE`, `WIFI`, VPN or Ethernet network agent was identified as active by the isolated connectivity snapshot
- no ADB reverse-forward entries were found
- no ADB forward entries were found
- hotspot/tether setting values returned no positive active result
- no external request was initiated during verification

Result: no available validated network path was confirmed at verification time. This is a snapshot, not a permanent guarantee. Continuous checks must precede launch and run during the smoke test.

## Existing Application Process

The earlier PID `14378` is no longer listed. The package remains:

- installed
- enabled
- not suspended
- not stopped
- not hidden
- not quarantined
- no package process is currently matched

PID 14378 can no longer be independently verified as the current process. No process was force-stopped during this verification.

## Historical Firebase/Backend Activity

Available evidence:

- package startup code can call `getRedirectResult`, `onAuthStateChanged`, `getIdToken`, `/api/me` and related catalog/available-driver endpoints;
- the package was previously running or present on the device before final isolation;
- no UID-specific network attribution matched `com.tarawaride.app` in the inspected netstats/battery snapshot;
- package-specific UID attribution could not conclusively recover prior Firebase/Auth, backend or analytics destinations;
- no external network request was initiated during this inspection.

Conclusion: historical Firebase or backend activity is **unconfirmed**. The absence of UID attribution is not proof that no activity occurred before isolation.

## APK Suitability

The installed APK is suitable for UI-only offline smoke testing if network isolation is maintained:

- exact verified hash: `7AF27F9DC500B1D7FB14C85120625CAD00FD7294D69043C1DABD426471E06FD56`
- package: `com.tarawaride.app`
- version: `1.0` / `1`
- debug signature verified
- no remote Capacitor `server.url`
- old public Firebase config remains embedded
- startup can attempt session restoration and backend refresh

A dedicated offline APK is required if the test must guarantee no Firebase or authentication behavior. The existing APK should not be modified or rebuilt for this test unless the dedicated build is separately approved.

## Safe Force-Stop Command

Do not execute until owner approval:

```powershell
$adb = 'C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe'
$serial = 'ZD222N3P6S'
& $adb -s $serial shell am force-stop com.tarawaride.app
```

This stops the process but does not clear app data.

## Launch Procedure

Do not execute until owner approval:

```powershell
$adb = 'C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe'
$serial = 'ZD222N3P6S'

& $adb -s $serial shell settings put global airplane_mode_on 1
& $adb -s $serial shell settings put global wifi_on 0
& $adb -s $serial shell settings put global mobile_data 0
& $adb -s $serial shell settings put global bluetooth_on 0
& $adb -s $serial shell monkey -p com.tarawaride.app -c android.intent.category.LAUNCHER 1
```

The settings commands are process-changing device configuration and are not approved here. Prefer owner-performed UI isolation if these commands are not separately authorized.

## Continuous Isolation Checks

During testing:

```powershell
& $adb -s $serial shell settings get global airplane_mode_on
& $adb -s $serial shell settings get global wifi_on
& $adb -s $serial shell settings get global mobile_data
& $adb -s $serial shell settings get global bluetooth_on
& $adb -s $serial shell dumpsys connectivity |
  Select-String 'Active default network|NetworkAgentInfo|Mobile|Wi-Fi|VPN|Ethernet'
& $adb -s $serial reverse --list
& $adb -s $serial forward --list
```

Stop the smoke test if any network transport becomes validated or an ADB forward/reverse appears unexpectedly.

## Sanitized Logcat

```powershell
$log = 'C:\Users\tebak\OneDrive\Desktop\tarawa-offline-smoke-logcat.txt'
& $adb -s $serial logcat -c
& $adb -s $serial logcat -v threadtime com.tarawaride.app:D AndroidRuntime:E *:S |
  ForEach-Object {
    $_ -replace '(?i)(idToken|accessToken|refreshToken|cookie|password|email|phone|cardNumber|payment)[^\s]*', '<REDACTED>'
  } | Tee-Object -FilePath $log
```

## Smoke Scope

Safe while isolated:

- launch/layout/crash UI;
- back/navigation behavior;
- pause/resume and rotation;
- permission prompts and denial recovery;
- passenger/driver UI surfaces;
- synthetic city and location UI;
- offline ride UI without dispatch;
- development simulation UI only if already enabled;
- no live credentials or real payments.

Requires an authorized backend:

- account/session provisioning;
- ride dispatch/matching;
- database-backed profiles/cities;
- WebSocket updates;
- live payment/refund;
- identity migration or account deletion.

## Cleanup

After testing:

```powershell
& $adb -s $serial shell am force-stop com.tarawaride.app
& $adb -s $serial reverse --remove-all
& $adb -s $serial forward --remove-all
& $adb -s $serial logcat -c
```

Do not uninstall or clear app data.

## GO/NO-GO

- network isolation: GO for UI-only offline preparation at read-only verification time;
- existing-process termination: NO-GO until explicit owner approval;
- controlled launch: NO-GO until process handling, network isolation and owner approval are established;
- offline smoke testing: CONDITIONAL GO only in an airplane-mode session with continuous isolation checks;
- live Firebase/database/payment: NO-GO.
