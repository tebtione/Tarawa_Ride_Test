# Utah County 30-Minute Synthetic Android Retest Final Report

## Executive Result

**Overall: INCONCLUSIVE. Next development phase: NO-GO for device-backed ride lifecycle claims.** Existing artifacts confirm the approved synthetic APK was pulled from the device, launched, and displayed a Utah County passenger fare-selection surface. They do not show a completed ride, watchdog deadline enforcement, cleanup, or final device/process state. This report was finalized from captured files and session output only; no additional device command or test was run.

All results use `PASS`, `FAIL`, `INCONCLUSIVE`, or `NOT TESTED`. `PASS` is limited to the evidence and time of the recorded capture.

## Test Results

| Check | Result | Evidence and limits |
|---|---|---|
| Authorized APK SHA-256 and size | PASS | Session manifest authorizes `18AF082F7C2284753E5F666CC4448B97002BAF33C1B8A8176CE6EF83D3FB65F2`, 19,748,918 bytes. The already-pulled [`installed-synthetic.apk`](testing-evidence/2026-12-26-utah-30-minute-retest/installed-synthetic.apk) was independently hashed locally and matches both exactly. This verifies the captured installed APK, not a new device read. |
| Launch target | PASS | Logcat records `com.tarawaride.app.offline/.MainActivity` launched. |
| Application PID `9208` | FAIL (PID attribution) | `9208` was reported by a failed PowerShell capture that attempted to assign the read-only `$PID` automatic variable; it is not supported as the app PID. Do not use it for app status or log filtering. |
| Actual app PID and final status | INCONCLUSIVE | Logcat records `Start proc 25310:com.tarawaride.app.offline` and later app-process activity at device time 09:20:38. This proves PID `25310` was active during captured logs; no end-of-window/current process snapshot exists. Final running/stopped status is unknown. |
| Watchdog PID `13096` startup | PASS | [`watchdog-ready.json`](testing-evidence/2026-12-26-utah-30-minute-retest/watchdog-ready.json) records readiness at 16:12:22.944Z. The session manifest gives the configured deadlines. |
| Watchdog PID `13096` final status | INCONCLUSIVE | Last persisted heartbeat is 16:21:52.547Z in [`watchdog-heartbeat.json`](testing-evidence/2026-12-26-utah-30-minute-retest/watchdog-heartbeat.json); an adjacent `.tmp` has the same heartbeat time. Neither establishes watchdog state at the 16:42:22.837Z hard deadline or now. |
| 25-minute action deadline enforcement | NOT TESTED | Configuration is 1,500 seconds, with action deadline 16:37:22.837Z. No captured deadline event, rejected post-deadline action, or watchdog shutdown record proves enforcement. |
| Five-minute cleanup reserve completion | NOT TESTED | The evidence has no cleanup result or completion timestamp. The last captured UI still shows the app open; completion inside the reserve is not established. |
| Only synthetic app force-stopped | NOT TESTED | No force-stop action/result or package-scoped cleanup log is captured. The last UI evidence shows the synthetic app open. Do not claim it was force-stopped. |
| Original app installed at captured launch | PASS (checkpoint only) | System log references `com.tarawaride.app` while launching the synthetic package. No final package-path snapshot is stored. |
| Original app untouched for entire run/final state | INCONCLUSIVE | The recorded install target was the synthetic package and no original-package mutation is evidenced, but no complete device-operation audit or final installed-package check is preserved. |
| Network isolation at captured final checkpoint | PASS (checkpoint only) | Captured command output reports airplane mode on, Wi-Fi/mobile data/Bluetooth off, no active default network, and zero ADB reverse/forward mappings. Screenshots show the airplane icon; logs show network-unreachable errors. This is a checkpoint, not continuous monitoring. |
| Live Firebase access or real payment | PASS (not exercised) | Session manifest says `liveFirebaseAuthorization: false`; the UI says no real money/payment/cash/payout. No successful network transaction or payment is evidenced. |
| Native status-bar/banner separation at initial viewport | PASS | [`launch-viewport.png`](testing-evidence/2026-12-26-utah-30-minute-retest/launch-viewport.png) shows status icons above the development banner, with the app header below it. |
| Native safe-area/inset value | INCONCLUSIVE | Visual separation is shown, but no captured inset measurement or native instrumentation value is available. |
| Scrolled sticky-header/search-field layout | FAIL | [`final-utah-viewport.png`](testing-evidence/2026-12-26-utah-30-minute-retest/final-utah-viewport.png) shows the sticky header crossing and obscuring the pickup/search field text. Retest/fix this scrolled-state overlap before claiming layout completion. |
| Synthetic GPS control | PASS | [`synthetic-gps-exact.png`](testing-evidence/2026-12-26-utah-30-minute-retest/synthetic-gps-exact.png) shows the simulated-GPS pickup message. This is a local synthetic control, not a real device location fix. |
| Android runtime location permission prompt/grant/denial | NOT TESTED | No OS permission dialog, permission result, or app-op result for this app is captured. The synthetic GPS control does not establish runtime permission behavior. |
| Passenger mode and Utah County selection | PASS | Screenshots/XML show Passenger mode and Utah County. |
| Destination selection | INCONCLUSIVE | Text was entered, but there is no captured selected suggestion or confirmed destination. The final image shows the input obscured by the sticky header. |
| Fare estimate display | PASS | Final screenshot shows synthetic vehicle tiers and an `$8.18` economy estimate. This is an estimate only. |
| Ride booking submission/confirmation | NOT TESTED | No booking action result or confirmed ride record is captured. |
| Driver mode/availability and driver acceptance | NOT TESTED | No driver-mode workflow or accepted request is captured. |
| Driver arrival | NOT TESTED | No arrival state/evidence is captured. |
| Ride commencement | NOT TESTED | No started/in-progress ride state is captured. |
| Ride completion | NOT TESTED | No completion state is captured. |
| Simulated payment result | NOT TESTED | The no-real-money disclaimer is visible; no payment simulation outcome is shown. |
| Ride history entry | NOT TESTED | No post-ride history entry is captured. |
| PIN/payment negative checks | NOT TESTED | No such check is evidenced in the captured UI or logs. |
| Crash signatures in captured logs | PASS (limited window) | No `FATAL EXCEPTION`, fatal signal, app-process death, or force-stop signature was found in the stored dumps. This is not a complete session log. |
| App-process log errors | INCONCLUSIVE | PID `25310` has two QT missing-file errors, two Capacitor errors for missing `public/cordova.js` and `public/cordova_plugins.js`, and a missing `libmagtsync.so` error. No captured fatal crash is associated with these lines; the functional impact of the missing files/libraries was not tested. |
| PID-aware sanitized log capture | FAIL | The evidence directory has broad, repeated `logcat-*.txt` dumps, not a PID-filtered sanitized file. The previously claimed `logcat-pid-9208-sanitized.txt` does not exist; the actual launch PID in logs is `25310`. |

## Lifecycle Summary

The verified passenger flow reached synthetic GPS pickup and a fare-selection surface. It did **not** establish a selected destination or booking. Driver acceptance, arrival, ride commencement, completion, simulated payment outcome, and ride history are all **NOT TESTED**. The `$8.18` figure is a displayed estimate, not a completed fare or charge.

## Captured Log Review

Stored logcat files are broad snapshots taken during launch and UI interaction, and are substantially duplicated. They are not a complete or sanitized per-PID capture. Filtering the stored text for PID `25310` found the five app-process error lines summarized above and no captured fatal exception or termination signature. Other system/service errors in the dumps cannot be attributed to the app without further filtering/context. Network requests in logs failed as unreachable while isolation was enabled.

## Evidence Index

Evidence directory: [`testing-evidence/2026-12-26-utah-30-minute-retest`](testing-evidence/2026-12-26-utah-30-minute-retest)

Screenshots:

- [`launch-viewport.png`](testing-evidence/2026-12-26-utah-30-minute-retest/launch-viewport.png)
- [`settled-viewport.png`](testing-evidence/2026-12-26-utah-30-minute-retest/settled-viewport.png)
- [`synthetic-gps.png`](testing-evidence/2026-12-26-utah-30-minute-retest/synthetic-gps.png)
- [`synthetic-gps-exact.png`](testing-evidence/2026-12-26-utah-30-minute-retest/synthetic-gps-exact.png)
- [`destination-search.png`](testing-evidence/2026-12-26-utah-30-minute-retest/destination-search.png)
- [`destination-search-ride.png`](testing-evidence/2026-12-26-utah-30-minute-retest/destination-search-ride.png)
- [`destination-search-corrected.png`](testing-evidence/2026-12-26-utah-30-minute-retest/destination-search-corrected.png)
- [`destination-search-final.png`](testing-evidence/2026-12-26-utah-30-minute-retest/destination-search-final.png)
- [`final-utah-viewport.png`](testing-evidence/2026-12-26-utah-30-minute-retest/final-utah-viewport.png)

Other primary artifacts:

- [`session-00d421f5f8d5fef8c85c50165d1b2dd9.json`](testing-evidence/2026-12-26-utah-30-minute-retest/session-00d421f5f8d5fef8c85c50165d1b2dd9.json)
- [`watchdog-ready.json`](testing-evidence/2026-12-26-utah-30-minute-retest/watchdog-ready.json)
- [`watchdog-heartbeat.json`](testing-evidence/2026-12-26-utah-30-minute-retest/watchdog-heartbeat.json)
- [`watchdog-heartbeat.json.13096.tmp`](testing-evidence/2026-12-26-utah-30-minute-retest/watchdog-heartbeat.json.13096.tmp)
- [`installed-synthetic.apk`](testing-evidence/2026-12-26-utah-30-minute-retest/installed-synthetic.apk)
- [`launch-window.xml`](testing-evidence/2026-12-26-utah-30-minute-retest/launch-window.xml)
- [`synthetic-gps-exact.xml`](testing-evidence/2026-12-26-utah-30-minute-retest/synthetic-gps-exact.xml)
- [`destination-search-final.xml`](testing-evidence/2026-12-26-utah-30-minute-retest/destination-search-final.xml)
- [`final-utah-window.xml`](testing-evidence/2026-12-26-utah-30-minute-retest/final-utah-window.xml)
- [`logcat-destination.txt`](testing-evidence/2026-12-26-utah-30-minute-retest/logcat-destination.txt)
- [`logcat-synthetic-gps.txt`](testing-evidence/2026-12-26-utah-30-minute-retest/logcat-synthetic-gps.txt)
- [`logcat-synthetic-gps-exact.txt`](testing-evidence/2026-12-26-utah-30-minute-retest/logcat-synthetic-gps-exact.txt)
- [`logcat-synthetic-utah.txt`](testing-evidence/2026-12-26-utah-30-minute-retest/logcat-synthetic-utah.txt)

## Remaining Blockers

- Correct app PID is `25310` in the captured launch log; `9208` is an invalid attribution. No final process status is available for either the app or watchdog.
- No evidence that the 25-minute action deadline fired or that the five-minute cleanup reserve completed.
- No evidence of a synthetic-only force-stop, cleanup completion, or final original-package audit.
- Sticky header obscures the input in the final scrolled screenshot.
- Destination selection and the full passenger/driver ride lifecycle were not completed or evidenced.
- Runtime location permission behavior and PID-aware sanitized logging remain unverified/defective.
- Captured app errors for missing Cordova assets and a vendor library need triage.

## Recommendation

**NO-GO** for advancing on the claim that the physical-device ride lifecycle and watchdog cleanup are validated. Existing evidence supports only APK identity, launch, isolated synthetic passenger UI, simulated-GPS control, and fare display. A separate, explicit authorization is required before any further device interaction to verify final process/watchdog status, deadline enforcement and cleanup, location permission behavior, the layout defect, and complete lifecycle. Do not infer or backfill those results from this report.
