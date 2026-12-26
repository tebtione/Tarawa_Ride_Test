# Tarawa Ride Offline Remediation Final Report

Date: 2026-12-26

## Executive Summary

Offline remediation is complete. **GO** for continued offline-synthetic development and review. **NO-GO** for production release based on this test session, and **NO-GO** for physical-device recovery/retest until separate, explicit authorization is granted.

The requested baseline report hash was verified before work:

`UTAH_COUNTY_30_MINUTE_DEVICE_RETEST_FINAL_REPORT.md` SHA-256: `9E87B3CEB8F6DE56646E2724F1CCB4C8C43BEF1C1562BD4ED12B316A16399475`

No ADB command was executed during this continuation. The Android device was not contacted; no APK was installed, launched, uninstalled, or force-stopped; no historical PID was acted upon; no database, Firebase, or payment service was accessed. The local frontend preview used for browser checks was stopped.

## Phase 1: Watchdog and Cleanup Investigation

### Existing evidence and root cause

The original run manifest records start `2026-12-26T16:12:22.837Z`, action deadline `16:37:22.837Z`, and hard deadline `16:42:22.837Z`. Its last UI/XML/log captures are between `16:20:47Z` and `16:21:34Z`, before either deadline. The last committed heartbeat is `16:21:52.258Z`; the leftover `watchdog-heartbeat.json.13096.tmp` contains a later heartbeat at `16:21:52.547Z`. There is no original `watchdog-state.json`, stop request, finish record, cleanup record, or final process snapshot.

The historical implementation wrote no initial RUNNING state and only wrote state at deadline/cleanup transitions. It detached the watchdog with stderr discarded, and watchdog exceptions only reached `console.error`; they did not create durable failure evidence. The supervisor's `finish()` path was not invoked in the captured run (there is no stop-request artifact). Consequently, the saved evidence ended about 15 minutes before the action deadline. The final heartbeat staging file indicates an interrupted atomic heartbeat write or rename; the available evidence cannot distinguish watchdog termination from a file-write/rename failure, and it cannot establish the final status of either historical process. No claim is made that PID 13096 still exists or belongs to the old watchdog.

### Confirmed PID attribution defect

The earlier PowerShell capture assigned to `$pid`, which is a read-only automatic variable. The write failed and the subsequent output reused PowerShell's own PID value `9208`. Captured `ActivityManager` logs identify the synthetic package process as PID `25310` at launch. No action targeted PID 9208. Neither number is treated as a current process identity.

### Remediation

`ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs` now:

- Uses per-run ready, heartbeat, state, event, supervisor, process-identity, log, finish, and stop-request artifact paths.
- Writes initial RUNNING state before the READY marker; heartbeat/state records include run ID, verified device serial/model/build fingerprint, package ID, supervisor/watchdog/app process identities, monotonic deadlines, cleanup status/attempts, and UTC/monotonic timestamps.
- Verifies device serial/model/build using bounded read-only identity probes before a future session can start. Mismatch or incomplete identity fails closed.
- Binds watchdog health to the spawned child handle, PID, run ID, per-instance token, and fresh monotonic heartbeat; a reused historical PID alone is insufficient.
- Records each synthetic-only force-stop attempt and then verifies package absence with `pidof com.tarawaride.app.offline`. It never force-stops the original package, uninstalls, or clears app data.
- Persists watchdog exceptions and supervisor action/finish outcomes. A verified cleanup may be PASS; cleanup failure by the hard deadline is FAIL; missing, mismatched, stale, or incomplete evidence is INCONCLUSIVE. Missing proof cannot become PASS.
- Keeps read-only PID checks available through the cleanup reserve, while ordinary actions remain deadline-gated.

No production session was started to exercise the new ADB identity probe or process cleanup. Those behaviors are validated with mocked child processes/runners only.

## Phase 2: Sticky Header and Scrolling

### Root cause

Android `WindowInsetsCompat` reports physical display pixels, but the old `MainActivity` injected that integer directly as a CSS pixel value. At device density greater than 1, the sticky `top` offset was inflated; when the page scrolled, the header could sit over booking inputs. The original screenshot also showed the issue in a scrolled state, while initial status-bar/banner separation was already successful.

### Remediation

- Convert Android top and bottom inset pixels to CSS pixels using display density.
- Preserve the development banner's top safe-area ownership and keep the sticky header offset-only.
- Expose top and bottom safe-area CSS variables, combining native values with browser `env()` values.
- Set document scroll padding below the safe area/sticky header and above the bottom safe area.
- On focus and visual-viewport resize, scroll a focused control into the visible region when it is covered by the header or keyboard.
- Retain existing labels and 44px passenger search / synthetic GPS controls.

### Browser verification

Using the frontend-only Vite server with `offline-synthetic` mode, tested widths `320`, `360`, `375`, `390`, `412`, `768`, and `1280` at 100% and 125% root text size. All 14 width/scale combinations had no horizontal overflow. Simulated top/bottom insets of 24px/16px resolved in CSS. After focusing the destination input and reducing the viewport height to 420px to simulate a keyboard, the input remained fully visible below the sticky header and within the viewport. This verifies browser layout behavior, not physical native insets; a separately authorized device retest remains necessary.

## Phase 3: PID-Aware Logging and Captured Errors

- Process identity is now bound to the exact synthetic package and a per-run process instance generation. `pidof` snapshots and `ActivityManager` start/death events cover launch, disappearance, restart, and PID reuse. An ActivityManager start for an unrelated package immediately invalidates that numeric PID.
- Sanitized records carry run/device/package/process identity and monotonic deadlines. Unrelated package logs are not serialized. Empty capture is explicitly INCONCLUSIVE. Redaction covers emails, phone-like values, bearer/API credentials, password/token fields, and card numbers. No typed input or command arguments are written to supervisor action events.
- Existing captured launch logs identify app PID `25310`; they are broad repeated dumps, not a complete PID-filtered log. No fatal exception, fatal signal, app-process death, or force-stop signature was found in that limited capture.
- Five nonfatal lines attributed to PID 25310 remain for triage: two QT missing-file notices, two Capacitor messages that `public/cordova.js` and `public/cordova_plugins.js` are missing and Cordova plugins will not work, and one missing `libmagtsync.so` library message. The available captures do not establish functional impact or a crash. No files/libraries were fabricated to silence them.

## Phase 4: Synthetic Utah Ride Workflow

`tests/offlineSyntheticWorkflow.test.mjs` now covers Utah County end to end using the offline synthetic API and in-memory storage: select United States/Utah County; use deterministic synthetic passenger GPS; choose the catalogued Provo City Center destination; estimate fare through the canonical pricing function; confirm a requested ride; set the Utah synthetic driver online; accept; mark arrival; reject a skipped/incorrect PIN in existing lifecycle coverage and commence with the correct PIN; complete; verify passenger and driver histories; verify simulated payment reports zero paid; and check commission/driver earnings/company totals against the canonical fare calculation. It also asserts no payable driver balance and that payout is rejected.

Workflow coverage is **PASS** in mock tests. This does not claim a physical app UI booking was submitted in the previous retest. Synthetic-only UI/payment/location behavior remains compile-time gated by `VITE_TARAWA_OFFLINE_SYNTHETIC`; the production bundle was checked for absence of the development banner, synthetic payment notice, driver notice, synthetic storage key, and synthetic-GPS notice.

## Modified Files

- `ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs`
- `android-offline/app/src/main/java/com/tarawaride/app/offline/MainActivity.java`
- `src/App.tsx`
- `src/index.css`
- `tests/androidSyntheticLayout.test.mjs`
- `tests/androidSyntheticTestSafety.test.mjs`
- `tests/offlineSyntheticWorkflow.test.mjs`
- `TARAWA_RIDE_OFFLINE_REMEDIATION_FINAL_REPORT.md` (this report)
- `UTAH_DEVICE_STATE_RECOVERY_AUTHORIZATION_PROPOSAL.md` (separate proposal)

The worktree already contained prior reports, protected backups, and captured retest evidence. Those were preserved.

## Validation

- Full suite: **181 passed, 5 skipped, 0 failed**.
- Focused watchdog/PID/redaction suite: **16 passed, 0 failed**.
- One earlier full-suite execution had a transient failure in the mocked `supervisor.finish()` test (`WATCHDOG_FAILED`). The isolated test, subsequent full-suite run, and three additional focused suite runs all passed. No production/device action was involved; the original transient remains noted rather than represented as a device result.
- Focused native layout suite: **3 passed, 0 failed**.
- Focused synthetic workflow suite: **5 passed, 0 failed**.
- TypeScript/lint: `npm run lint` passed (`tsc --noEmit`).
- Production web build: `npm run build` passed.
- Offline-synthetic web build: `npm run build:offline-mobile` passed.
- Offline-synthetic Capacitor sync: `npm run build:android-offline` passed.
- Android Gradle: `android-offline/gradlew.bat assembleDebug` passed. Gradle reported deprecations that may be incompatible with Gradle 10; the web bundler also emitted its existing >500KB chunk warning.

### Skipped tests

- One isolated Firebase authentication/migration test requires `RUN_ISOLATED_AUTH_TESTS=1`; it creates and migrates a separate PostgreSQL database. It was not enabled because this task prohibited database/Firebase access.
- Four rehearsal authentication/identity tests require `RUN_REHEARSAL_AUTH_TESTS=1`, a credential file under `C:\TarawaRehearsal`, and the isolated rehearsal database on port 5433. They were not enabled because this task prohibited database access. Their transactions/provisioning are therefore not revalidated here.

## APK Metadata

- Path: `android-offline/app/build/outputs/apk/debug/app-debug.apk`
- Package: `com.tarawaride.app.offline`
- Launcher: `com.tarawaride.app.offline.MainActivity`
- Size: `19,752,062` bytes
- SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`
- Signature: verified APK Signature Scheme v2; one Android Debug signer
- Signer certificate SHA-256: `b45b835277fdecd1889065f6aafc6f9ca4354110bb1bb01d25362b5586e17d68`

This APK is a local build artifact only; it was not installed or launched.

## Verified and Unverified

**Verified:** expected previous report hash; saved-evidence chronology and missing original cleanup artifacts; old PID-variable error and captured app PID; new mocked watchdog evidence/classification behavior; mocked Utah ride lifecycle and ledger invariants; browser widths/scales/insets/focus; production/synthetic marker separation; lint/build/Gradle success; local APK identity, size, signature, and hash.

**Unverified:** final state of the historical watchdog and Android processes; whether the historical device later force-stopped the synthetic app; whether the original app remained installed and untouched at the end of that run; physical native inset behavior after the density fix; Android location permission dialog/grant/deny behavior; physical passenger/driver lifecycle; physical runtime performance of the missing Cordova/vendor libraries; any real-world network behavior.

## Remaining Blockers and Recommendation

Proceed with offline-synthetic development and review (**GO**). Do not claim the historical physical retest or cleanup passed. Do not release the debug synthetic APK to production (**NO-GO**). Do not interact with the Android device or reuse the expired test window (**NO-GO** until a separate authorization is approved).

Before any new device session: obtain the authorization described in [UTAH_DEVICE_STATE_RECOVERY_AUTHORIZATION_PROPOSAL.md](UTAH_DEVICE_STATE_RECOVERY_AUTHORIZATION_PROPOSAL.md), fix/review the scrolled native input overlap against the actual device after the inset conversion, and retain the Cordova/vendor log messages for triage rather than masking them.
