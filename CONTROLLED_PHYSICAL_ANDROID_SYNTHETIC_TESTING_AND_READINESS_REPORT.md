# Controlled Physical Android Synthetic Testing and Readiness Report

Date: 2026-12-28

## Result

**NO-GO for release, production use, or additional physical-device testing until the UI findings below are addressed and separately authorized.** The one authorized offline synthetic session completed, and the approved synthetic APK remains installed. This report does not authorize another device session, source changes, deployment, or live-service use.

## 1. Reference and host preflight

| Artifact | Verified SHA-256 | Sidecar |
|---|---|---|
| [Full Integrated Rehearsal Verification and Readiness Report](./FULL_INTEGRATED_REHEARSAL_VERIFICATION_AND_READINESS_REPORT.md) | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` | Matched |
| [Synthetic Android Build and Controlled Testing Readiness Report](./SYNTHETIC_ANDROID_BUILD_AND_CONTROLLED_TESTING_READINESS_REPORT.md) | `8DBE6CAF9A270F70114901706255F931EFF24A188B0C5648C2EFF13871E06401` | Matched |
| Approved `app-debug.apk` | `28D01C01576A19BEA728F93B33350AEF94985953889FC160D249DF38B0F9E6FD` | Size `19,751,302` bytes |

Both reports matched their supplied hashes and checksum sidecars. The approved APK hash and size also matched before and after the device session.

Approved APK path: `android-offline/app/build/outputs/apk/debug/app-debug.apk`.

- Workspace: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`; branch `main`.
- The worktree already contained uncommitted changes and prior milestone reports, backups, run evidence, and offline Android files. These were preserved. No source or test files were changed during this device-testing session.
- ADB: `1.0.41`, version `37.0.3-16887417`.
- Exactly one authorized physical device was connected; its identifier is intentionally omitted. Android 15/API 35 and `arm64-v8a` were compatible with the package (min SDK 26, target SDK 37). The preflight storage probe reported approximately 50.8 GB available.
- PostgreSQL service `postgresql-x64-19` remained `Running`, PID `3768`; port `5433` had no listener. No project integrated runner, build runner, or evidence lock remained. No integrated rehearsal was run.

## 2. Device installation and integrity

- The offline package `com.tarawaride.app.offline`, version `1.0` / version code `1`, was installed with the authorized data-preserving `adb install -r` update; exit code `0`.
- The package identity and signer were compatible with the existing offline installation. Its original first-install time remained present after the update. No uninstall, downgrade, data clear, or permission grant was performed.
- The approved signer certificate SHA-256 was `b45b835277fdecd1889065f6aafc6f9ca4354110bb1bb01d25362b5586e17d68`.
- The app was launched once and remained responsive throughout the session. After testing, only `com.tarawaride.app.offline` was force-stopped; the force-stop succeeded and its process was absent afterward. The package remained installed.
- A read-only post-test APK pull and SHA-256 check matched the approved APK exactly. The original `com.tarawaride.app` remained installed and its base APK SHA-256 remained `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- No rebuild, second installation attempt, emulator operation, or unrelated package operation occurred.

## 3. Isolation, startup, and layout

The approved APK's effective manifest was inspected with `aapt`. It contains camera/media and the Capacitor dynamic-receiver permission, but **no Internet, network-state, coarse-location, or fine-location permission**. No live Firebase, production API, GPS, or payment-provider operation occurred. The app displayed its development-only synthetic banner and synthetic GPS status; no real authentication was requested.

Startup was stable, with no blank screen, crash, freeze, or unexpected permission prompt. Bounded warning-level logs were collected for only the synthetic app process; three `WindowOnBackDispatcher` warnings were present and no fatal exception/crash entry was found. No global logs were cleared.

**FAIL - status-bar overlap on scroll.** The initial layout looked acceptable, but status-bar icons visibly overlaid scrolled page content. Evidence is in `08-comfort-tier-and-test-payment.png`. Home, Activity, and Account navigation worked. This is an observed physical-device UI defect, not merely an unverified source concern.

## 4. Synthetic workflow results

| Workflow/check | Result | Observation |
|---|---|---|
| Passenger Home, Activity, and Account navigation | PASS | Screens opened and navigation remained responsive. |
| Synthetic country/city selection | PASS | Betio/Kiribati was used for the ride; the prior United States/Utah County selection was restored afterward through the offline test double. |
| Synthetic pickup/destination selection | PASS | Local destination results and a synthetic pickup were used. |
| Ride tier and fare estimate | PASS | Comfort tier and a synthetic fare were displayed; no payment method was entered. |
| Passenger safety confirmation | PASS | Booking was blocked until the required confirmation was selected. |
| Synthetic request and driver availability | PASS | One local request appeared in Driver Mode and was accepted. |
| Pickup verification | PASS | An incorrect entry was rejected without advancing the ride; the synthetic verification step then started the ride. The code itself is not recorded here. |
| Ride lifecycle | PASS | The ride advanced through pickup/start and completed through the synthetic completion control; the driver was offline afterward. |
| Route-progress simulation | PARTIAL | The displayed remaining distance briefly decreased, then returned to its prior value during an 8-second observation. The UI did not demonstrate stable continuous progress, although the ride could still be completed locally. |
| Cancellation | NOT TESTED | No additional ride was created solely to test cancellation. A pre-existing cancelled history item is not treated as this session's test. |
| Synthetic GPS and permission prompts | PASS | Synthetic coordinates were shown; startup/navigation caused no Android location prompt. Settings stated that device permission was not requested. |
| Offline rendering and service isolation | PASS | The synthetic workflow rendered locally; static permission inspection found no network or GPS permission. Live service behavior was not exercised. |
| Payment isolation | PASS | The booking UI stated “Synthetic Test Payment - No Real Money”; no real payment method, provider, cash collection, payout, or financial transaction was used. |
| Payment receipt wording | **FAIL - inconsistent** | Activity history labeled the ride “SIMULATED - NOT PAID,” while the receipt modal said “Paid via Synthetic Test Payment” and “Total Charged.” This was a local synthetic receipt only, but the wording is contradictory and could mislead users. |

## 5. Evidence

Sanitized evidence is preserved at:

`C:\Users\tebak\.copilot\session-state\16049ca1-08f3-4fa1-83b1-676a7d92bb0f\files\controlled-physical-android-2026-12-28`

The folder contains screenshots `01`-`09` from the passenger and navigation flow, `10-app-warnings-sanitized.txt`, `11-activity-simulated-not-paid.png`, `12-receipt-synthetic-payment-wording.png`, and `13-original-synthetic-market-restored.png`. No device serial or pickup verification code is included. Screenshots show synthetic-only test data.

## 6. Cleanup and protected-resource verification

- The synthetic app process exited after force-stop; the approved package was left installed. No app data was cleared.
- The pre-test synthetic market was restored to United States / Utah County. The driver was offline after trip completion.
- The installed synthetic APK hash and original production-app base APK hash matched their approved/pre-test values.
- `.env`, `.env.example`, `firebase-applet-config.json`, and production `capacitor.config.ts` SHA-256 fingerprints matched the prior readiness report.
- PostgreSQL remained `Running` under the same service PID; port `5433` remained closed. No runner/rehearsal process or lock remained.
- No live Firebase operation, production database operation, real GPS request, real ride, real payment, device setting change, permission grant, deployment, or app-store submission occurred.
- Twenty-four specifically named temporary screenshots, warning-log capture, and pulled APK copies were removed after preserving the selected evidence. No broad cleanup was performed.

## 7. Findings and recommendation

1. **High priority:** remediate and retest the Android status-bar/safe-area overlap while scrolling and with focused inputs/keyboard visible.
2. **High priority:** make activity and receipt payment labels consistent and explicit that the synthetic transaction was not paid and no real money moved.
3. **Medium priority:** investigate why simulated route progress reverted during observation; verify lifecycle transitions and completion behavior.
4. **Medium priority:** test cancellation in a separately authorized synthetic session, without reusing or modifying production data.

**Recommendation: NO-GO for release or production use.** A follow-up source remediation and focused offline regression/physical UI retest may be proposed for separate authorization. This session is complete; no further installation, launch, source remediation, rebuilding, live testing, or deployment was performed.
