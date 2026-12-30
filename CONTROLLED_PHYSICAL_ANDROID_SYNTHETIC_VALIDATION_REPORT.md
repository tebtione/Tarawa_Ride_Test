# Controlled Physical Android Synthetic Validation Report

## Status

**PARTIAL PASS / STOPPED SAFELY.** C574 was verified, updated once as a data-preserving package update, launched twice, force-stopped twice, and left with preserved app/data state. Utah fare and synthetic safety UI rendered correctly, but no ride was confirmed and no cancellation/audit event was created. Kiribati/Betio selection did not expose an option on the second launch.

## References

- Previous qualification report: `ANDROID_APK_QUALIFICATION_AND_PHYSICAL_TEST_READINESS_REPORT.md`
- Previous qualification SHA-256: `8518D7BD3199CE80778E4CDDA7F2CB8231CF3BAB86F3D13BFBE7D6FD047980FD`
- Integrated report: `APK_BASELINE_RECONCILIATION_AND_FINAL_INTEGRATED_VALIDATION_REPORT.md`
- Integrated report SHA-256: `77B3E645DFE951CE47E897C85AFA63365DA530D4B51898B12947129F863DE03D`
- Integrated run: `cab52e55-f9c1-43ee-9d47-d8151514aee4`
- Integrated result: 400 passed, 0 failed, 0 skipped

## Approved APK and Device

- APK: `android-offline/app/build/outputs/apk/debug/app-debug.apk`
- C574 SHA-256: `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`
- C574 size: 18,059,264 bytes
- Package: `com.tarawaride.app.offline`
- Version: 1.0, version code 1
- Signer: Android Debug, certificate SHA-256 `B45B835277FDECD1889065F6AAFC6F9CA4354110BB1BB01D25362B5586E17D68`
- Device serial: `ZD222N3P6S`
- Model: moto g power 5G (2024)
- Android: 15
- API: 35
- Device state: authorized/device
- Battery: 77%, no charging status claim beyond the device snapshot
- Available storage: 51 GB

Exactly one authorized intended device was present.

## Host and APK Preflight

- Qualification and integrated report checksums matched.
- C574 signature verification passed using APK Signature Scheme v2.
- Static permissions passed: camera, media/read-external storage and app-scoped dynamic-receiver permission only.
- No Internet, network-state, GPS, coarse-location or fine-location permission was present.
- F954 protected APK remained unchanged: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.
- PostgreSQL `postgresql-x64-19` remained Running/Automatic.
- Port 5433 closed.
- Main runner lock absent.
- No conflicting device test process was started.

## Network Isolation

Verified read-only settings:

- Airplane mode: 1
- Wi-Fi: 0
- Mobile data: 0
- Bluetooth: 0
- USB reverse/forward routes: none remained
- No active ADB tether/forward route was reported.

The settings remained unchanged after launch, restart and cleanup.

## Installation

Before update:

- Synthetic installed APK: 18,056,660 bytes
- Synthetic installed SHA-256: `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A`
- First install time: 2025-12-25 22:20:07
- App was stopped and had no process

C574 and the installed APK used the same package, version, and Android Debug signer certificate.

One data-preserving update was performed:

- `adb install -r`
- Result: `Success`
- APK update count: 1
- Existing synthetic application data was not cleared or uninstalled
- Original package `com.tarawaride.app` remained installed and unchanged
- Post-update last update time: 2026-12-29 01:59:48
- Post-update installed size: 18,059,264 bytes
- Post-update installed SHA-256: `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`

## Application Operation Counts

- Launches: 2
- Force-stops: 2
- APK updates: 1
- APK rebuilds: 0
- Installs/uninstalls beyond the authorized update: 0
- App data clears: 0

## Startup and Stability

First launch:

- UTC: 2026-12-29T09:00:46.0287151Z
- Launch state: COLD
- Status: ok
- Total time: 1156 ms
- Wait time: 1163 ms
- Process PID: 1449
- No blank screen or fatal startup exception was observed.

Second launch:

- UTC: 2026-12-29T09:12:25.6615521Z
- Launch state: COLD
- Status: ok
- Total time: 859 ms
- Wait time: 862 ms
- Process PID: 3275

Startup showed:

- Development/synthetic banner.
- `Passenger` mode.
- Utah County market.
- USD currency.
- `0 drivers online` synthetic status.
- Offline vector map.
- Synthetic GPS control.
- Bottom Home/Activity/Account navigation.
- Status icons above the app header.
- No unexpected authentication or location-permission prompt.

No live Firebase, live account, live payment or real account deletion operation occurred.

## Utah County Synthetic Ride Results

PASS / observed:

- Synthetic passenger mode.
- Utah County region label.
- United States market label.
- USD fare display.
- `Utah County Synthetic GPS` control.
- Synthetic GPS pickup state.
- Route: 6.4 km / approximately 11 minutes.
- Economy fare: $7.60 base plus $0.58 fee, total $8.18.
- No-tip state.
- 192 reward points balance display.
- `Synthetic Test Payment - No Real Money` indication.
- No real payment method or financial ledger operation.
- Safety rule and adult confirmation UI rendered.

NOT COMPLETED / inconclusive:

- The adult checkbox could not be confirmed with the available coordinate taps and remained visually unchecked.
- No ride request was submitted.
- No passenger ride identifier was created.
- No driver acceptance, approach, arrival, route heartbeat or ride completion was verified.
- Route-progress continuity remains not physically established in this session.
- Driver online/offline behavior was not exercised.

The destination text became `SyProvonthetic GPS`/concatenated text after the synthetic text entry; this is a UI interaction observation and may indicate text insertion/field behavior, not a ride-state result.

## Cancellation and Durability

NOT TESTED:

- No controlled ride cancellation was performed because no ride reached a requested/active state.
- No cancellation confirmation was observed.
- No cancelled ride status was created.
- No cancellation event identifier, timestamp or count was captured.
- No before/after cancellation event comparison was possible.
- No duplicate cancellation event or wallet change was observed.
- No ride storage was modified by this session.

Cancellation audit-event durability remains UNVERIFIED.

## Kiribati and Responsive UI

NOT VERIFIED:

- The region selector did not expose a visible Kiribati/Betio option in the second launch.
- South Tarawa, Betio, KI designation, AUD currency and +686 phone labeling were not verified.
- Passenger/driver labels in Kiribati were not verified.
- Pickup layout and route display for Kiribati were not verified.

Observed:

- Utah sticky header and pickup controls remained visible at rest and after scrolling.
- Status icons were visible during startup and restart.
- Native safe-area and system-bar separation remained visually acceptable.
- The fare view fit within the viewport and the bottom navigation remained visible.
- Scroll behavior was not broadly stress-tested beyond the ride-fare and confirmation screens.

## Sanitized Evidence

Evidence directory:

`testing-evidence/controlled-physical-c574-2026-12-29`

Key evidence hashes:

- `01-startup.png`: `3FC8C1195E8720F298DEA26718DD5D6F6E4814CD8ECDE75E1368EA66820A4411`
- `01-startup.xml`: `EC7A63C8B8FC841CBABB890808FED340C5C9A0B586F3B5DF816E1B30D64A4221`
- `02-synthetic-gps.png`: `DCD94D73234A92CFCA57196B03FDA206433491269B0D3F6732CBD464DAA53C78`
- `07-fare-confirmation.png`: `9410FB9BD09403E91CBABFD97F633E764331E767C2E258455E4C527E8AD6309D`
- `08-request-controls.png`: `3A8E035B65B7600ED059217DBFFB901FE9905375D394AFB8FAD7B17DD3698AC2`
- `09-safety-confirmed.png`: `E5FA96444E2549944FC234780BC4E702999D1ED23ED51E8E78FEA497DC7AE2DF`
- `10-safety-confirmed-recheck.png`: `F867B31D678BDE244FD73C0B1A6A9C4621E24B09B903D071ED61711761887458`
- `12-restart.png`: `B7FFA63B7FBE7DBEF5C6A8AD35E13EF5E34CD3EA9EE733705E55346EB949A2C2`
- `13-region-selector.png`: `B9CB57E54DD7C2A6BD7FD1FFC77FFFF749472B627BAC2C5E96F1F3E2F6276F2A`

The evidence contains no serial number, account, credential, payment, or personal information.

## Final Cleanup

- First force-stop: UTC `2026-12-29T09:11:45.9744277Z`
- Second force-stop: UTC `2026-12-29T09:15:48.3842141Z`
- Synthetic PID absent after final force-stop.
- Synthetic package remains installed and stopped.
- Original package remains installed and not stopped.
- Synthetic app data was not cleared.
- C574 host APK unchanged.
- F954 protected APK unchanged.
- Original PostgreSQL service unchanged.
- Port 5433 closed.
- No ADB reverse or forward route remained.
- Airplane/Wi-Fi/mobile/Bluetooth settings remained isolated.
- No run-owned host test process or runner lock remained.

The operator should manually disconnect USB and disable USB debugging after evidence collection.

## Physical Requirement Results

| Requirement | Result |
|---|---|
| APK integrity | PASS |
| Offline Android startup | PASS |
| Physical stability | PASS for startup/restart; no ride-state crash |
| Passenger functionality | PARTIAL: destination/fare UI worked; ride request uncompleted |
| Driver functionality | NOT TESTED |
| Utah County lifecycle | INCONCLUSIVE: fare and pickup UI passed; no booking/completion |
| Kiribati regression | NOT REPRODUCED / selector not exposed |
| Ride cancellation | NOT TESTED |
| Cancellation audit durability | UNVERIFIED |
| UI/status-bar reliability | PASS at startup/restart; sticky-header/safety confirmation coordinate concerns remain |
| Simulated payment | PASS: no real money wording and no real payment entry |
| Further physical testing | NO-GO pending separate approval and UI/input method review |

## GO/NO-GO Recommendations

| Area | Recommendation |
|---|---|
| 1. APK integrity | GO |
| 2. Offline Android startup | GO |
| 3. Physical Android stability | LIMITED GO: startup/restart stable, ride lifecycle incomplete |
| 4. Passenger functionality | LIMITED GO |
| 5. Driver functionality | NO-GO: not exercised |
| 6. Utah County synthetic ride lifecycle | NO-GO: booking/completion unverified |
| 7. Kiribati synthetic ride functionality | NO-GO: not exposed/verified |
| 8. Ride cancellation persistence | NO-GO: no ride state |
| 9. Cancellation audit-event durability | NO-GO: unverified |
| 10. UI/status-bar reliability | LIMITED GO: status bar passed, sticky/safety interaction concerns remain |
| 11. Simulated payment safeguards | GO |
| 12. Further physical Android testing | NO-GO until separate approval |
| 13. Live Firebase integration | NO-GO |
| 14. Live account deletion | NO-GO |
| 15. Google Play internal testing | NO-GO |
| 16. Apple App Store publication | NO-GO |

## Remaining Blockers

- C574 ride request remained blocked by the safety checkbox interaction not reaching confirmed state under this coordinate-based session.
- No ride, cancellation or cancellation audit event was created.
- Driver, route progress, completion and wallet behavior were not verified physically.
- Kiribati selector did not expose options in C574 on this pass.
- The 400-test integrated suite is not a substitute for this missing physical ride lifecycle evidence.
- Further ADB or device interaction requires separate approval.
