# Android USB Device Visibility Readiness Report

## Decision

**GO to request separate authorization** for physical Android ride lifecycle testing, subject to the preconditions below. This is not authorization to launch the application or conduct a test. No ride lifecycle testing was performed in this diagnostic session.

The required airplane mode, Wi-Fi, mobile data, Bluetooth and USB tethering checks support the prior retest plan's isolation preconditions at the time of inspection. Android also reported that Wi-Fi scanning is always available, despite Wi-Fi being disabled. This session did not establish complete radio silence. If the future test requires scanning itself to be disabled, that requirement remains unresolved and testing is **NO-GO** until separately addressed and verified.

## Verified Findings

| Check | Result |
|---|---|
| ADB executable | `C:\Users\tebak\AppData\Local\Android\Sdk\platform-tools\adb.exe` exists and ran using its absolute path. |
| ADB version | Android Debug Bridge 1.0.41; platform-tools 37.0.3-16887417. |
| Device enumeration | `adb devices -l` listed serial `ZD222N3P6S` in `device` state, transport ID 1. |
| Device identity | Serial property `ZD222N3P6S`; manufacturer `motorola`; model `moto g power 5G - 2024`. |
| Android | Android 15, API 35. |
| Airplane mode | Global `airplane_mode_on=1`. |
| Wi-Fi | Global `wifi_on=0`; Wi-Fi service reported `Wifi is disabled`. |
| Mobile data | Global `mobile_data=0`; telephony reported voice and data registration `POWER_OFF` and data connection state 0 for one subscription. |
| Bluetooth | Global `bluetooth_on=0`; Bluetooth manager reported `enabled: false`, `state: OFF`. |
| USB tethering | Current USB functions were `mtp,adb`, with no RNDIS or NCM function; recent tethering USB events also reported `rndis:false ncm:false`. |
| Default network | Android connectivity reported `Active default network: none`. |
| ADB reverse | `adb reverse --list` returned no mappings for the device. |
| Offline package | `com.tarawaride.app.offline` is installed for user 0; versionName `1.0`, versionCode `1`, minSdk 26, targetSdk 37. |
| Installed APK checksum | The installed `base.apk` SHA-256 was `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`, matching the approved host APK. |
| Application process | `ps -A` showed no process named `com.tarawaride.app.offline` or package-named subprocess. Package metadata also reported `stopped=true`. |
| Device capacity | Battery 91% and USB powered; `df -h /data` reported 51G available. |
| Host APK | `android-offline/app/build/outputs/apk/debug/app-debug.apk` is 18,059,264 bytes; SHA-256 `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`. Both match the approved values. |
| Previous stopped report | `OPERATOR_ASSISTED_PHYSICAL_ANDROID_RIDE_LIFECYCLE_VALIDATION_REPORT.md` SHA-256 `E69D08D497A11FDD8BF0751C9D54D8F164557030A5FFD834708E2847DCE4B346`, matching the supplied checksum. |

These observations are point-in-time results. The previous report documented a stopped preflight because no device was then visible; it did not demonstrate a device defect.

## Failed Findings

None observed among the checks above. No expected-device, authorization or specified radio-isolation stop condition was encountered.

## Inconclusive Findings

- The Wi-Fi service reported `Wifi scanning is always available`. Wi-Fi client operation was disabled, but this observation does not establish that background scanning or every radio transmission is disabled.
- No default network and no ADB reverse mappings support the isolation assessment, but do not prove the absence of every possible network path or guarantee future isolation.
- The process check covers the package name and package-named subprocesses visible to `ps -A`; it does not prove that no unrelated or differently named process exists.

## Unverified Findings And Remaining Preconditions

- Physical ride request, driver acceptance, route progression, cancellation, restart persistence, UI behavior and Kiribati-related flows remain untested in this session. Earlier stopped-test findings remain unchanged.
- Reconfirm device identity, authorization, installed APK integrity, isolation and any required scanning policy immediately before any separately authorized test. Maintain airplane mode and disabled Wi-Fi, mobile data, Bluetooth and USB tethering. Do not change settings under this authorization.
- A separate explicit authorization and an approved synthetic-only test procedure are required before application launch or ride lifecycle interaction. Preserve existing application data and use no real GPS, payment processing, credentials or live Firebase operations.
- If a future procedure requires stronger isolation than the verified checks, including disabled Wi-Fi scanning, it must be established and verified under separate authorization before testing.

## Scope And Preservation

This session used read-only host and device diagnostics. It did not install, update, uninstall, launch, force-stop or clear the application; reboot the device; change network or device settings; change permanent Windows environment settings; modify source code; build an APK; run a ride lifecycle; use real GPS or payments; or perform live Firebase operations. Existing application data and evidence were preserved. The sole intended workspace additions are this report and its SHA-256 checksum file.