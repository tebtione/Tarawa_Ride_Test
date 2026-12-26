# Android Physical Device Smoke Test Report

Date: 2026-12-26

## Status

**PARTIAL PASS.** The app launched, remained stable, and returned to foreground/background normally. Authentication-dependent features remain blocked by Firebase configuration. No live Firebase operation was authorized or successfully completed.

## Device and Package

- ADB serial: `ZD222N3P6S`
- model: `moto g power 5G - 2024`
- Android: `15`, API `35`
- package: `com.tarawaride.app`
- versionName: `1.0`
- versionCode: `1`
- min SDK: `26`
- target SDK: `37`
- APK SHA-256: `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`
- signature: Android Debug, APK Signature Scheme v2
- installed package hash: matched local APK

## Network and Isolation

Verified:

- airplane mode: `1`
- Wi-Fi: `0`
- mobile data: `0`
- Bluetooth: `0`
- active default network: `none`
- no ADB reverse-forward bridge
- no USB-tether or hotspot network path was established

## Launch Evidence

Cold launch:

- status: `ok`
- activity: `com.tarawaride.app/.MainActivity`
- launch state: `COLD`
- total time: `870 ms`
- wait time: `873 ms`
- app process: PID `24552`
- warm foreground return: `229 ms`

## Screenshot Evidence

| Evidence | Status | SHA-256 |
|---|---|---|
| Startup | PASS | `C218D7E787C0582919F235C4BA3D9FF0A69170F2928B8BCDB9914B6FF7BD3EE` |
| Nighttime control | FAIL / inconclusive theme change | `A820CA015AEAB504A4633471388F95635B70A09AD3429CB91C6FD74AF8194AB5` |
| Phone UI navigation | BLOCKED | `C9DAEF616FCED004333157A001FC94C06C63058465C5AEE6DF33AFFE82CAC808` |
| Email UI | FAIL / Firebase internal error | `24B963E0E1E5F987AD609BCA75E4C7E7EC4869CB6BD845527B66186505A2D2C6` |
| Foreground return | PASS | `CA6E061496053FC07718587AF245CB2046443B023AA93CB1429FD7DE819DAA96` |
| Foreground capture | PASS | `70E110562E3E7CC385C09AC570F2296F1C8D0F8D7C5D6C0A1B0F5C75A4C9` |
| UI XML | PASS / inventory only | `E1B9AA21A6B6F0D50D7A35801836DE2BECCBB067E8C81D7CA562A12F4A30A40F` |
| Sanitized logcat | INCONCLUSIVE / 0 bytes | `E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855` |

## UI Results

- application startup: PASS
- app name and branding: PASS
- responsive portrait layout: PASS
- daytime/nighttime segmented control: FAIL / no confirmed state change
- Gmail button: NOT TESTED
- phone-number UI: BLOCKED / no secure credential submission performed
- email UI: FAIL / displayed `Firebase: Error (auth/internal-error)`
- back navigation: PASS
- home/background behavior: PASS
- warm foreground return: PASS in 229 ms
- crash/ANR at startup: no observed crash

## Authentication

- Firebase email UI showed `Firebase: Error (auth/internal-error)`.
- Gmail was not tapped.
- No credentials were entered or submitted.
- No Firebase session was verified.
- `liveFirebaseAuthorization=false` remained enforced.

## Feature Matrix

| Feature | Result |
|---|---|
| startup/splash | PASS |
| mobile layout | PASS |
| theme control | FAIL/INCONCLUSIVE |
| Gmail sign-in | NOT TESTED |
| phone sign-in | BLOCKED |
| email sign-in | FAIL |
| account lookup | BLOCKED |
| passenger interface | BLOCKED without authentication/backend |
| driver interface | BLOCKED without authentication/backend |
| profile screen | NOT TESTED |
| location permissions | NOT TESTED |
| camera permissions | NOT TESTED |
| city selection | BLOCKED |
| ride simulation | BLOCKED without isolated backend |
| Android back behavior | PASS |
| background/foreground | PASS |

## Cleanup

- application force-stopped
- app process absent
- package remains installed
- app data was not cleared
- package stopped=true
- network remained isolated
- no ADB reverse or forward path remains
- synthetic evidence files are preserved on the desktop and should be copied into workspace if archival retention is required

## Remaining Blockers

- Firebase internal-auth error must be diagnosed and separately authorized before sign-in testing.
- Nighttime mode requires UI state verification and a fix if the control does not change theme.
- Phone/email authentication needs live or isolated backend/auth authorization.
- Passenger/driver/city/ride features require an authorized backend or dedicated offline build.
- Location/camera permissions remain untested.
- The 10-minute logcat file is 0 bytes, so crash-log absence is inconclusive, not a successful crash-log pass.

## GO/NO-GO

- further offline UI/layout testing: **GO**
- live authentication or Gmail testing: **NO-GO**
- passenger/driver live feature testing: **NO-GO**
- isolated backend testing: **GO only after separate backend approval**
- Google Play internal testing: **CONDITIONAL NO-GO** until auth, signing and release process are completed
- production release: **NO-GO**

## Offline Synthetic APK Retest

This retest used the separate `com.tarawaride.app.offline` package. The original `com.tarawaride.app` package remained installed and was not replaced or cleared.

- Build: `android-offline/app/build/outputs/apk/debug/app-debug.apk`
- App label: `Tarawa Ride Offline Test`
- APK size: `18,052,567` bytes
- APK SHA-256: `B3A0B30E47741D45AD99E785638D5F37BB419410693BC9D013B48FF21ECF9F27`
- Installed APK hash: matched the local build
- Signature: Android Debug, APK Signature Scheme v2
- Cold launch: PASS; resolved activity `com.tarawaride.app.offline/com.tarawaride.app.MainActivity`; process PID `16874`
- Startup catalog: PASS after seeding a local synthetic Kiribati/Tarawa catalog; the former `Unexpected token '<'` JSON parse error no longer occurs
- Home: PASS; South Tarawa selected, offline vector map selected, zero online drivers
- Activity and Account navigation: PASS; Activity showed zero trips and Account showed the synthetic test traveler
- Runtime logs: no catalog parse error, fatal exception, or startup crash observed
- Location permission: Android displayed a runtime prompt on Home entry and again after returning to Home; permission was denied. No real location was granted.
- Visual issue: the development-test banner, status indicators, and app header overlap at the top of the screen
- Screenshot evidence: [tarawa-offline-final-launch.png](tarawa-offline-final-launch.png) (SHA-256 `C3BF9E5196BE8C77DFC06BB090251DC9549AEAD50A2372A85A98DD8D42410EDC`)
- Cleanup: synthetic process force-stopped; package remains installed; airplane mode `1`, Wi-Fi `0`, mobile data `0`, active default network `none`, and no ADB reverse/forward bridges

This validates standalone offline startup and basic passenger navigation only. It does not validate ride booking, live backend behavior, authentication, payment, or location services.
