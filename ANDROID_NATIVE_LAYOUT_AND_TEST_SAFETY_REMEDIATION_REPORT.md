# Android Native Layout and Test Safety Remediation Report

Date: 2026-12-26

## Executive Status

**Source remediation: substantially complete.**

The native Android and WebView inset ownership was corrected, clipped vehicle/title text was made wrap-safe, an independent monotonic test watchdog was implemented, and sanitized PID-aware logging was rebuilt with INCONCLUSIVE handling.

**Native Android layout status remains NOT VERIFIED as fixed.** Browser verification is not physical Android verification. The corrected build was not installed or launched on device.

The approved Kiribati/Betio synthetic ride OFF-00002 remains preserved and previously passed end-to-end. The original app APK and data were not modified. No physical-device interaction was performed during this remediation.

## Preserved Evidence

- Physical end-to-end report: `ANDROID_SYNTHETIC_END_TO_END_DEVICE_TEST_REPORT.md`
- Completed Kiribati/Betio ride evidence: `testing-evidence/2026-12-25-synthetic-end-to-end/`
- Completed ride: OFF-00002, ARRIVING -> IN PROGRESS -> COMPLETED
- Previous wrong PIN, passenger assignment, route, completion and history evidence remain preserved
- Original APK SHA-256: `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`
- Previously installed approved synthetic APK SHA-256: `CB65F4339D63908913BEE4E4B3625073205F5E720CBA9D5E6FD205B39A2F4F83`
- Previous synthetic APK remains backed up under `protected-backups/2026-12-25-synthetic-workflow-prebuild/`

## Phase A: Native Layout Root Cause

### Physical symptom

The 2026-12-26 physical screenshot showed Android status icons visually overlapping the development banner at the top edge. On-device evidence also showed clipped/ellipsized route and category text.

### Controlling root cause

- Capacitor 9/AndroidX uses a BridgeActivity/WebView layout under Android 15 edge-to-edge behavior.
- The synthetic Activity previously called `WindowCompat.setDecorFitsSystemWindows(getWindow(), false)` but did not apply the status/display-cutout inset to the WebView CSS.
- The WebView used `viewport-fit=cover`, so CSS could render beneath status-bar/cutout areas.
- The development banner was outside the single safe-area owner, while the sticky header later applied a separate `safe-area-sticky`/`safe-area-top` offset.
- The prior CSS split inset behavior could leave no native inset in WebView and let status-bar symbols overlap app content.

### Corrected implementation

- Native `MainActivity` uses `WindowCompat.setDecorFitsSystemWindows(getWindow(), false)` explicitly.
- Native code adds `ViewCompat.setOnApplyWindowInsetsListener` to the content view.
- The listener reads `statusBars()` plus `displayCutout()` and injects `--android-status-inset-top` into the WebView.
- Injection waits for `document.documentElement` and `#root`, preventing an early blank-document callback race.
- CSS combines native and browser safe-area values using `max(env(safe-area-inset-top), var(--android-status-inset-top))`.
- The synthetic development banner owns the top inset and padding.
- The sticky header only offsets from the inset; it no longer also receives an inset padding value.
- Synthetic StatusBar plugin settings use a dark brown/amber background and `overlaysWebView=true`, keeping it visually distinct and consistent with the banner.

### Clipped text correction

- Synthetic pickup text was shortened to `South Tarawa/Betio/Utah County Synthetic GPS` instead of embedding full coordinate strings.
- Vehicle title text now wraps instead of forcing `truncate`.
- Fare, seat, plate, and commission details use wrapping/min-width rules.
- Ultra-narrow header width hides only the redundant visible wordmark while retaining `aria-label="Tarawa Ride home"`.
- The GPS button padding is reduced at narrow widths without reducing touch height.

### Verification status

Browser-only verification passed at 320, 360, 375, 390, 412, 768 and 1280px at normal text size, with no horizontal overflow. The same widths passed at 125% text after the 768px sign-out name breakpoint was corrected. A 320px, 125% text, simulated 24px safe-area scenario passed: banner bottom equaled header top and header padding-top remained zero. A GPS name/height check returned "Use Synthetic GPS" and 44px touch height. Instrumented reload/Home/Activity navigation made zero geolocation calls.

Browser verification does **not** prove native Android is fixed. Native layout remains:

- Browser: PASS
- Native Android: NOT VERIFIED / separate authorization required

## Phase B: Deadline and Watchdog

### Deadline-specific previous failure

The previous test procedure checked elapsed time procedurally from Copilot and had no independent process that could stop device work after a deadline. Copilot/session interruption, long UI dumps and operator handoffs allowed wall-clock time to exceed the authorized 45-minute interval.

### Implemented mechanism

- Added `ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs`.
- Uses `process.hrtime.bigint()` monotonic timestamps.
- A 25-minute action deadline and five-minute cleanup reserve produce a 30-minute default session.
- Starts the deadline before install/launch actions.
- Starts an independent detached Node watchdog process.
- The watchdog writes atomic heartbeat, ready and state JSON records.
- Caller actions are checked against the monotonic action/hard deadlines and heartbeat health before ADB execution.
- Once expired or after watchdog failure, new UI/tap/install/launch actions are blocked.
- Only synthetic force-stop, cleanup verification and isolation verification remain allowed.
- Original package force-stop, uninstall and app-data clear are explicitly rejected.
- The approved Android serial is pinned to `ZD222N3P6S`.
- The approved APK hash/size are pinned for install actions.
- `liveFirebaseAuthorization=false` is required for each supervisor session.
- State records include start/deadline/actual-stop UTC and monotonic timestamps, timeout reason and cleanup result.

### Deadline test results

Nine focused safety tests passed:

- Active actions allowed before deadline; active actions rejected at expiry
- Cleanup-only expired-session actions
- Synthetic-only force-stop and original-package protection
- Watchdog heartbeat failure/staleness
- Monotonic future/old heartbeat rejection
- Independent mocked child watchdog timeout
- PID-change and PID-filtered redaction
- Empty logs classified INCONCLUSIVE
- Production supervisor rejects unapproved devices and mock-runner mode

The independent mocked watchdog was verified as a child process and stops no real package in fixture mode.

## Phase C: Logging

### Deadline-specific previous failure

The prior logger began PID filtering after launch and was not able to add the app PID safely in time. PID-filtered logcat could therefore remain empty even if AndroidRuntime/app lines existed in an initial startup window.

### Corrected mechanism

- Capture starts before launch in a future device session.
- `logcat -v threadtime` is started as a child process and allowed to report spawn success/failure.
- The logger queries `pidof com.tarawaride.app.offline` every 500 ms.
- It retains a bounded ring of recent unfiltered lines, then applies the known-PID set.
- Newly discovered PIDs are reconciled against the buffered startup lines.
- Duplicate PID/source records are removed.
- Email, phone-number, token, cookie, password, authorization, card/payment patterns are redacted.
- AndroidRuntime, FATAL EXCEPTION and application crash lines remain eligible.
- If logcat fails to spawn or yields no synthetic-PID lines, status is explicitly INCONCLUSIVE rather than PASS.
- Unrelated device PIDs are excluded.

### Logging validation

The fixture suite passed PID-change, token/email/phone redaction and empty-log INCONCLUSIVE checks.
No physical logcat was cleared or read during this remediation. The previous empty capture remains INCONCLUSIVE.

## Phase D: Focused Utah Retest Plan

A proposed 30-minute plan was written to `UTAH_COUNTY_30_MINUTE_DEVICE_RETEST_PLAN.md`.

- Interactive session: 25 minutes
- Automatic cleanup reserve: 5 minutes
- Native status/top-bar verification
- Theme switching and no location prompts
- United States / Utah County selection
- Provo and Orem destination search
- USD fare and all three vehicle categories
- Driver online/offline availability in Utah County
- Passenger request and matching
- Acceptance, arrival, wrong/correct PIN, start, route and completion
- Simulated payment, non-payable earnings and histories
- No repeat of the completed Kiribati workflow
- Independent watchdog force-stop at timeout

## Phase E: Validation

### Regression results

- Full suite: 175 passed, 5 skipped, 0 failed
- Layout fixture tests: 2 passed
- Safety/deadline/logging tests: 12 passed
- `npx tsc --noEmit`: passed
- `npm run lint`: passed
- Android native Java compile: passed
- Standard web build: passed
- Offline-synthetic web build: passed
- Browser viewport checks: passed at 320, 360, 375, 390, 412, 768 and 1280px at normal text and 125% text; 320px/125% text also passed with a 24px simulated safe area; geolocation calls remained zero
- Native physical Android layout: NOT VERIFIED

### Five skipped tests and reason

1. `isolated project-scoped Firebase authentication and migrations` - live Firebase migration environment is not authorized.
2. `rehearsal database is locked to port 5433` - live/rehearsal database is not authorized.
3. `new passenger provisioning creates only passenger, link and audit in rehearsal` - rehearsal database/service unavailable or explicitly not authorized.
4. `existing email provisioning returns no account and creates no mapping` - rehearsal database/identity environment unavailable or not authorized.
5. `identity approval is transactional and denies unauthorized passenger reviewers` - transactional rehearsal environment is not authorized.

No skip is a substitute for a live operation; these remain intentionally fail-closed.

### Production/synthetic bundle separation

- The standard bundle was built separately and scanned with synthetic markers absent.
- The synthetic bundle was built separately and contains synthetic-only identity/API/banner markers.
- No synthetic-only state or payment marker was found in the standard bundle.

### Dependency audit

- 4 moderate, 0 high, 0 critical
- Remaining chain: legacy `@esbuild-kit/core-utils`, `@esbuild-kit/esm-loader`, Drizzle Kit/esbuild <=0.24.2
- Recommended npm fix is a breaking Drizzle downgrade to `0.18.1`
- No unsafe forced dependency downgrade was applied
- Direct/esbuild current build is at `0.28.2`; the remaining advisory is primarily development-toolchain reachability

## Updated Synthetic APK

- Absolute path: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test\android-offline\app\build\outputs\apk\debug\app-debug.apk`
- Size: `19,748,918` bytes
- SHA-256: `18AF082F7C2284753E5F666CC4448B97002BAF33C1B8A8176CE6EF83D3FB65F2`
- Package: `com.tarawaride.app.offline`
- App label: `Tarawa Ride Offline Test`
- Version: `1.0`, versionCode `1`
- Minimum/target/compile SDK: `26 / 37 / 37`
- Launch activity: `com.tarawaride.app.offline.MainActivity`
- Signature: Android Debug, APK Signature Scheme v2
- Signer SHA-256: `b45b835277fdecd1889065f6aafc6f9ca4354110bb1bb01d25362b5586e17d68`

Preserved backup: `protected-backups/2026-12-26-native-layout-test-safety/TarawaRide-offline-layout-safety-final.apk`, SHA-256 matching the final APK

### Installed APK boundary

- No updated APK was installed
- No updated APK was launched
- The currently installed synthetic and original packages were not modified by this remediation
- The existing device report and evidence remain the only physical evidence

## Remaining Blockers

- Native Android layout remains unverified on the physical Moto G Power 5G
- 320/375/1440 and large-text browser checks do not replace Android status-bar/cutout verification
- The 45-minute prior session was exceeded; no new physical-device session is authorized by this report
- Utah County full ride lifecycle remains not tested
- Empty previous logcat capture remains inconclusive
- Theme persistence after restart, Android Back, warm startup and background/foreground remain untested
- The four moderate advisories remain

## GO/NO-GO

- Further source-level offline development: **GO**
- Browser-only narrow/large-font/theme layout validation: **GO**
- Updated synthetic APK physical install/launch: **NO-GO** until separate owner approval
- Utah County physical 30-minute retest: **NO-GO** until separate owner approval and watchdog evidence
- Isolated backend integration: **NO-GO** pending approved backend target
- Google Play internal testing: **NO-GO** pending native layout verification, release signing and store setup
- Production release: **NO-GO**

No source changes or APK installation/launch are authorized by this report. The completed Kiribati evidence remains preserved.

