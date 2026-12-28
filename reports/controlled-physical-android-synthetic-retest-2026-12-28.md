# Controlled Physical Android Synthetic Retest and Readiness Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Recommendation:** **NO-GO for another controlled physical-device test milestone until the UI and cancellation findings below are reviewed.**  
**Scope:** One authorized offline synthetic physical-device session. No source changes, rebuild, integrated rehearsal, live service use, deployment, or second app launch.

## 1. Executive summary

The approved offline APK was verified, installed once as an update, and launched once on the single authorized physical device. Synthetic passenger and driver flows were exercised, including a completed ride and a separate requested-state cancellation attempt. No real account, payment, ride, GPS request, Firebase operation, production database operation, or unrelated app interaction occurred.

The synthetic app remained stable and was force-stopped at the end while left installed. The installed offline APK hash and original Tarawa Ride APK hash still match their approved baselines. PostgreSQL remained running with its original service configuration; port `5433` remained closed. Protected Firebase/configuration fingerprints were unchanged.

The principal unresolved findings are intermittent loss of Android status-bar icons in several app states, scroll content appearing beneath the sticky app header when a prior scroll position is retained across navigation, and lack of an auditable completion record for the requested-state cancellation attempt. The app exposes only city selection; a country selector was not present.

## 2. Reference verification

The following reference reports and checksum sidecars were verified during preflight against the supplied SHA-256 values before device interaction:

| Reference report | SHA-256 |
|---|---|
| Full Integrated Rehearsal Verification and Readiness Report | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` |
| Synthetic Android Build and Controlled Testing Readiness Report | `8DBE6CAF9A270F70114901706255F931EFF24A188B0C5648C2EFF13871E06401` |
| Controlled Physical Android Synthetic Testing and Readiness Report | `1388860BBCEE8115D4AEA3E0DD0BF2C69D88D95B4E9808564E02F7D5F3228813` |
| Synthetic Android Defect Remediation and Offline APK Readiness Report | `978783306492D0D6A9DC9D96BFA2AF24CB049FD4133E6C01258881132FAEDB05` |

The integrated rehearsal run `d4a1ee55-25fb-4f13-a4d1-e5d14cec3f19` was not repeated. No new integrated-run ID was created.

## 3. Host and device preflight

### Host

- Workspace and repository were `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`, branch `main`.
- The source worktree was clean before testing; no source files were edited and no build was run.
- ADB 37.0.3 was available.
- The approved APK at `android-offline\app\build\outputs\apk\debug\app-debug.apk` was `18,055,765` bytes with SHA-256 `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`.
- The preserved prior offline APK remained associated with SHA-256 `28D01C01576A19BEA728F93B33350AEF94985953889FC160D249DF38B0F9E6FD`.
- No build, source remediation, integrated test run, or deployment occurred in this session.

### Device and isolation

- Exactly one authorized USB-connected physical device was connected; no serial number is included in this report.
- Device: Motorola moto g power 5G (2024), Android 15/API 35, ARM64/ARMv7 ABIs, approximately 52 GB free storage.
- The operator confirmed hotspot and USB tethering were off. ADB did not expose a usable tethering status field.
- After the operator manually disabled Location/GPS, read-only checks showed Airplane mode `1`, Wi-Fi `0`, mobile data `0`, Bluetooth `0`, and location mode `0`. These values were rechecked after testing and remained unchanged.
- The approved offline manifest had no Internet, network-state, coarse/fine location, or GPS permission. No real GPS, live maps, Firebase, or other network request was made.
- No emulator was created or launched.

### Protected host resources

| Resource | Post-test result |
|---|---|
| PostgreSQL service `postgresql-x64-19` | Still `Running`, `Automatic`, PID `3768` |
| Port `5433` | No listening socket |
| `.env` fingerprint | Match: `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8` |
| `.env.example` fingerprint | Match: `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487` |
| `firebase-applet-config.json` fingerprint | Match: `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0` |
| Production `capacitor.config.ts` fingerprint | Match: `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C` |

## 4. Installation, launch, and cleanup

- One `adb -d install -r` update of `com.tarawaride.app.offline` was performed. It returned `Success` with exit code `0`; no downgrade flag, automatic permission grant, uninstall, or data-clear command was used.
- Installed package remained version `1.0`, version code `1`. Its installed APK SHA-256 matched the approved APK: `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`.
- The package signing certificate matched the prior offline install (`b45b835277fdecd1889065f6aafc6f9ca4354110bb1bb01d25362b5586e17d68`). No private signing material was read.
- Original package `com.tarawaride.app` remained installed and its APK hash matched the preflight baseline: `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- One application launch occurred. `am start -W` returned `Status: ok` (cold launch, approximately 0.85 seconds). No relaunch or additional installation attempt occurred.
- The app remained responsive throughout the flows and was force-stopped once at cleanup with exit code `0`. It was left installed. No app data was cleared.
- The first post-stop PowerShell check hit a null-string `.Trim()` parsing error after `pidof` returned no PID; this was a host-side verification-script issue, not an ADB/device failure. A separate read-only check confirmed the synthetic process had exited, both installed APK hashes still matched, and device isolation was unchanged.
- The synthetic app's local history retained one newly completed synthetic ride. The separate pending cancellation returned to the booking UI but did not add a visible Activity-history entry.

## 5. UI and permission findings

### Status bar, header, and navigation

- On the initial Home screen and the top-of-page Home, Activity, and Account views, the status area remained above the app header. App content did not render over the Android status icons in those views, and bottom navigation remained accessible.
- **Unresolved UI concern:** status-bar icons were absent in several screenshots taken during map/pin and post-completion states, even though the status-bar-height region remained above the app header. No app text was observed under hidden status icons, but the inconsistent system-icon visibility needs investigation.
- **Scroll/layout concern:** switching tabs while retaining a prior scroll offset could leave the first content line partially obscured beneath the sticky app header. Scrolling to the top restored the expected spacing. This was distinct from the native status-bar inset and was not source-remediated in this testing-only session.
- Activity and Account navigation worked. Payment Wallet stated secure card payments were unavailable and no secure card method was available. Account safety text described the data as synthetic and no live service; emergency controls were not activated.

### Location behavior

- Startup and tab navigation produced no real-location permission prompt.
- The “Use Synthetic GPS” control displayed a synthetic-location notice; the APK had no location permission and the device remained in Airplane mode with Location disabled.
- No repeated permission prompt was observed. No location setting was changed through ADB.

### Country and city selection

- The city selector exposed Provo, Orem, Utah County, and Salt Lake City. Provo and Utah County were selected successfully using the offline UI.
- The interface displayed “United States” but did not expose a country-selection control. **Country selection: NOT IMPLEMENTED in the observed UI.**

## 6. Synthetic passenger and driver results

| Workflow | Status | Observed result |
|---|---|---|
| Home screen and passenger/driver mode navigation | PASS | Both modes opened in the same running app. |
| Activity and Account navigation | PASS | Both tabs opened; sticky-header scroll concern is recorded above. |
| Synthetic pickup | PASS | Utah County Synthetic GPS was used; no real GPS permission or request occurred. |
| Synthetic city selection | PASS | Provo and Utah County selections were reflected in the UI. |
| Country selection | NOT IMPLEMENTED | No country-selection control was exposed; only United States was shown. |
| Offline map destination pin | PASS | A pinned synthetic drop-off coordinate was confirmed on the bundled offline vector map. No nearby-place suggestion was selected. |
| Ride tier and fare estimate | PASS | Synthetic Economy fare and route estimate were shown before request. |
| Driver online/offline | PASS | Synthetic driver was switched online; after completion, the driver UI showed Offline and no pending requests. Earnings remained non-payable. |
| Request visibility and driver acceptance | PASS | The synthetic request appeared in the driver request list and was accepted once. |
| Driver approach and arrival | PASS | Simulated distance to pickup decreased to `0.00 km`; “Mark Arrived at Pickup” advanced the flow to the PIN gate. |
| Pickup PIN gate | PASS | Empty PIN left verification unavailable. After entering the synthetic PIN and dismissing the keyboard, verification started the ride. The PIN is deliberately omitted from this report and shared evidence. |
| Active route heartbeat | PASS | Remaining distance decreased across observations; the route reached the pinned drop-off coordinate. |
| Pause and navigation persistence | PASS | Pausing held the displayed `0.20 km` remaining distance and coordinates for at least 10 seconds. Navigating to Activity and back retained the paused position; resuming advanced to `0.00 km`. |
| Ride completion | PASS | The active synthetic ride completed and appeared in Activity as Completed. |
| Requested-state cancellation | FAIL — partial | “Cancel Ride Request” returned the UI to booking and removed the active search view. No explicit success confirmation or new canceled Activity record appeared; therefore durable cancellation/audit behavior was not verified. |
| Cancellation after acceptance/arrival/in-progress | NOT TESTED | No cancellation attempt was made in these states. The driver active-trip controls observed did not expose a cancel action; passenger-side availability after acceptance was not verified. |
| Synthetic payment/receipt | PASS | Receipt explicitly said no payment was made and no driver wallet credit was created; fare was labeled simulated. No card or payment method was entered, and the optional tip remained zero. |
| Real payment, live maps, Firebase, accounts, or services | NOT TESTED / PROHIBITED | No live service or real transaction was attempted. |

The completed synthetic receipt displayed `Simulated via Synthetic Test Payment`, `Simulated Fare`, and a clear no-payment/no-wallet-credit notice. It also displayed synthetic rewards points. The UI’s reward points are test data and do not represent real money or a real wallet balance. Optional tip controls were visible but were not exercised.

## 7. Stability and diagnostics

- No blank screen, unexpected authentication request, fatal crash, or JSON parsing error was observed.
- A PID-filtered app-log snapshot contained 35 lines: 0 fatal/AndroidRuntime events, 0 JSON parsing errors, and 0 location-permission request markers.
- Non-fatal startup diagnostics included missing optional Cordova asset files, WebView/vendor warnings, missing Bluetooth permission warnings, and one skipped-frame notice. These did not prevent the app from starting or completing the synthetic ride.
- Sanitized evidence:
  - `logs\startup-diagnostics-sanitized.log`
  - `logs\app-diagnostics-summary.txt`

## 8. Evidence locations

Sanitized screenshot evidence is stored outside the repository at:

```text
C:\Users\tebak\.copilot\session-state\16049ca1-08f3-4fa1-83b1-676a7d92bb0f\files\controlled-physical-android-retest-2026-12-28\sanitized-screenshots
```

Representative captures include `00-startup.png`, `06-home-top.png`, `13-city-options.png`, `24-driver-request-card.png`, `27-driver-approach.png`, `37-route-paused.png`, `39-activity-during-paused-trip.png`, `42-destination-reached.png`, `45-new-trip-receipt.png`, `55-cancellation-controls.png`, `58-home-after-cancellation.png`, and `60-account-wallet-safety.png`. Captures showing account contact fields or the transient test PIN were excluded from the sanitized subset.

## 9. Post-test protected-resource verification

- Installed offline APK hash: **match** to approved `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`.
- Original Tarawa Ride APK hash: **match** to `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- Offline app process: **exited** after the authorized force-stop; package remains installed.
- Original app: unchanged; no uninstall, replacement, launch, or data clear.
- Device radios/location: unchanged and still isolated.
- PostgreSQL service: unchanged; port `5433` remained closed.
- `.env`, `.env.example`, Firebase configuration, and production Capacitor fingerprints: unchanged.
- No integrated runner or rehearsal was started; no production database, live Firebase, real GPS, payment provider, emulator, or unrelated application was used.
- Source files and the host APK were not modified. The installed offline package received only the one approved update, and the synthetic app data contains the test state described above. No ADB setting, permission, or unrelated package was changed; the operator had manually disabled Location/GPS before testing, and it remained off.

## 10. Findings and prioritized recommendations

1. **Resolve status-bar visibility inconsistency.** Reproduce the missing system icons in map/pin and post-completion states; verify window/system-bar visibility and contrast without weakening the native inset correction.
2. **Prevent sticky-header content occlusion on tab restoration.** Ensure retained scroll offsets cannot leave a heading or first line hidden under the fixed header.
3. **Make cancellation terminal state observable.** The requested cancellation removed the active search but produced no visible confirmation or history record. Verify whether this is intended; if so, expose an auditable canceled state. Separately validate policy at accepted, arriving, and in-progress stages under approved synthetic-only conditions.
4. **Clarify country support.** The observed selector was city-only; confirm whether country selection is intentionally unsupported or requires a separate feature.
5. **Review non-fatal startup warnings.** Confirm the absent optional Cordova assets and Bluetooth warnings are expected for the offline build; investigate the skipped-frame notice if it recurs.

## 11. Readiness decision

**NO-GO for another controlled physical-device testing milestone until the UI visibility/scroll findings and requested-cancellation audit behavior are reviewed.** The synthetic passenger/driver route, PIN gate, route pause/resume, completion, offline isolation, and simulated receipt behaved as intended. However, the intermittent status-bar icon loss and unverified cancellation lifecycle prevent an unqualified readiness recommendation.

This report does not authorize another installation, launch, source change, APK build, emulator session, live-service action, or additional device interaction. Stop here and await review and separate authorization.
