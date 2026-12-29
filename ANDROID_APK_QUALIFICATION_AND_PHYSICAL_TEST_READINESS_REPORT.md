# Android APK Qualification and Physical Test Readiness Report

## Status

**APK static qualification: GO. Android rebuild: NO-GO. Physical-device execution: NO-GO pending separate approval.** C574 is the qualified offline synthetic APK and remains byte-identical to the native staged assets used for the latest source baseline. No rebuild is required for the current application source. C574 has not itself been installed or launched on a physical device, so it is not yet physically qualified.

## Integrated Baseline

- Integrated report: `APK_BASELINE_RECONCILIATION_AND_FINAL_INTEGRATED_VALIDATION_REPORT.md`
- Report SHA-256: `77B3E645DFE951CE47E897C85AFA63365DA530D4B51898B12947129F863DE03D`
- Integrated run ID: `cab52e55-f9c1-43ee-9d47-d8151514aee4`
- Tests: 400 passed, 0 failed, 0 skipped
- Test-process exit: 0
- Runner exit: 0
- PostgreSQL shutdown: 1791 ms
- Cleanup: 3045 ms
- Evidence cleanup test: passed
- All four schema preparation stages: passed
- Database-gated suites: passed
- Account-deletion provider timeout/restart and stale-worker evidence: passed
- Original PostgreSQL service: preserved
- Live account deletion: remains HTTP 503 gated

Evidence hashes:

- Lifecycle: `C62A7FAA594B6FB87515C5037FAD9E923D2ABC97A5045011E17A48545EB23F9E`
- Test evidence: `3C35ADCE38AEEF3846BFC4C61E5D7E944FE7F23594F5842E59346D8A173AB4C3`
- Process evidence: `018FF62731B3681BA65C4070141592C2907B8F958375533677764CB576DCF3AE`

No complete integrated rerun was performed for this read-only qualification.

## APK Artifacts

| Artifact | Path | Size | SHA-256 | Status |
|---|---|---:|---|---|
| Current synthetic APK | `android-offline/app/build/outputs/apk/debug/app-debug.apk` | 18,059,264 bytes | `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803` | Qualified, unchanged |
| Protected earlier APK | `protected-backups/2026-12-28-synthetic-android-remediation/previous-app-debug.apk` | 19,752,062 bytes as recorded | `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6` | Historical, unchanged |

C574 package metadata:

- Package: `com.tarawaride.app.offline`
- Application label: `Tarawa Ride Offline Test`
- Version name: `1.0`
- Version code: `1`
- Min SDK: 26
- Target/compile SDK: 37
- APK signature scheme v2: verified
- Signer certificate SHA-256: `B45B835277FDECD1889065F6AAFC6F9CA4354110BB1BB01D25362B5586E17D68`

C574 build provenance:

- Build project: `android-offline`
- Command: `gradlew.bat --offline --no-daemon --max-workers=1 assembleDebug`
- Start: 2026-12-28T21:01:48.9708962Z
- Finish: 2026-12-28T21:05:32.1356462Z
- Duration: 223.16 seconds
- Exit: 0
- Result: `BUILD SUCCESSFUL`

The build report is `reports/offline-synthetic-apk-build-and-readiness-2026-12-28.md`; its SHA-256 is `2AA816A3BBF002166B96C5B8D06754F2ABE8687D3E056649FEB192EF45B562E5`.

## Source-and-APK Comparison

The C574 build occurred after the approved offline asset staging and native remediation baseline. The post-build worktree comparison shows only `tests/evidenceRetention.unit.test.mjs` changed after C574: 7 added lines for test-fixture lock parent initialization and empty-directory cleanup. No Android-facing source, native manifest, MainActivity, Vite configuration, offline asset staging, shared frontend, authentication, or backend application file changed after C574.

Classifications:

- Android-facing frontend changes: none after C574
- Authentication changes: none after C574
- Native configuration changes: none after C574
- Backend-only changes: none affecting packaged APK contents
- Test infrastructure: evidence-retention fixture isolation changed after C574
- Runner/evidence: runner lock remediation is test infrastructure and not packaged
- Documentation/baseline metadata: reconciled after C574, not packaged

Therefore C574 represents the intended synthetic Android application baseline and does not require rebuilding for the latest integrated backend result.

## Packaged Asset Comparison

The C574 inner assets were compared directly with `android-offline/app/src/main/assets/public`.

| C574 entry | SHA-256 match |
|---|---|
| `assets/public/assets/index-jP5lRnVY.js` | `C687F045026DA8E539BB77E06F01663A34FC72AC656FA7681822CCCAE6D8D6` |
| `assets/public/assets/index-D0WOkUru.css` | `96B57BF76F04C4060E542C2D6B105049713AFD32EB79BD5196FACD33B171B1` |
| `assets/public/index.html` | `D75971D6B20A75ACE1CD223E67DE5E70F978E334599E440635BB9FDEA1EE37` |
| `assets/public/sw.js` | `47A092AB7DB59A47106F8B06ECD0F2B95AA5ECB7C764D73A10F6A8EF1F69DB` |
| `assets/public/manifest.webmanifest` | `072D679E6235E4A1B11CEEDBC92CF9171753665C88B7CBF6940A0FEF8DD4DB` |
| `assets/capacitor.config.json` | `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7` |

The native staged assets and C574 packaged bundle hashes match. This is stronger evidence than integrated tests alone for the Android web-surface baseline.

## Static Android Safety Qualification

Passed:

- APK SHA-256 and sidecar match.
- APK v2 signature and Android Debug certificate match the previous offline build family.
- Package and version metadata match the synthetic package.
- Application label identifies `Tarawa Ride Offline Test`.
- `usesCleartextTraffic=false`.
- Mixed/cleartext web configuration disabled.
- Offline package name prevents package confusion with the original production app.
- Manifest has camera and media permissions, plus app-scoped dynamic-receiver permission.
- Manifest has no Internet, network-state, coarse-location, fine-location or GPS permission.
- No live Google, Firebase, Firestore or Stripe domains were found in the restricted static domain scan.
- Offline Firebase config contains synthetic project ID `tarawa-ride-offline-synthetic` with blank API credentials/endpoints.
- Offline Firebase and Capacitor configuration contain no remote server URL.
- Native `MainActivity` applies edge-to-edge system-bar and display-cutout insets.
- C574 contains synthetic-only application assets and no live backend bundle configuration.
- Development payment and wallet surfaces are simulated-only in the offline staged source.

The static scan found framework/resource `http/https` tokens, but no prohibited live service domain or live provider endpoint.

## Previous Physical Android Evidence

The prior Moto G power 5G, Android 15/API 35 evidence is retained but is not evidence for C574 itself. The historical APK hashes used in those reports differ from C574.

Verified physical results on earlier approved offline builds:

- Stable startup and synthetic offline rendering.
- Passenger/driver mode navigation.
- Utah County and Betio/Kiribati synthetic selection and ride flows.
- Synthetic pickup and destination selection.
- Ride tier/fare estimation.
- Safety confirmation.
- Passenger request and driver acceptance.
- Synthetic approach, PIN gate, route pause/resume and ride completion.
- Synthetic GPS control with no real location permission prompt.
- Activity and Account navigation.
- Synthetic payment/no-wallet-credit behavior.
- No real ride, payment, Firebase, live account or financial transaction.
- One data-preserving update and no uninstall, data clear or original-package mutation in authorized sessions.

Remaining/unresolved device findings:

- Status-bar/system-icon visibility is inconsistent in map and post-completion states.
- Sticky-header content can be obscured after retained tab scroll position.
- Requested-state cancellation removed active search but lacked a visible terminal confirmation and auditable Activity-history record.
- Route-progress and live route consistency had partial or intermittent observations in earlier sessions.
- Synthetic receipt terminology was inconsistent in one earlier build.
- Country selector was not exposed in one retest; only city/market selection was available.
- Several older 30-minute evidence captures were incomplete and could not prove watchdog, final process, cancellation or ride completion state.
- Some historical reports used older APK hashes and cannot be treated as C574 runtime qualification.

No finding establishes a need to rebuild C574. Runtime UI findings require a separately authorized C574 physical test to be resolved.

## Consolidated Physical Android Test Plan

**Status: prepared only; execution requires separate explicit approval.**

### 1. Device preparation

- Authorize exactly one Moto G device only.
- Record device model, Android/API, ABI and availability without storing serial in shared evidence.
- Enable USB debugging only as an operator-side phone setting.
- Connect USB with operator confirmation.
- Enable Airplane mode; disable Wi-Fi, mobile data, Bluetooth and location/GPS.
- Verify the original and synthetic packages remain installed and data is not cleared.

### 2. Read-only preflight

- Read only `adb devices -l`, package state, package path and current package metadata.
- Hash C574 locally and require exact SHA-256 `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803` plus the 18,059,264-byte size before installation.
- Verify the Android Debug certificate against `B45B835277FDECD1889065F6AAFC6F9CA4354110BB1BB01D25362B5586E17D68`.
- Confirm no app process or pending package operation exists.
- Preserve existing synthetic app data and original app data.

### 3. Authorized installation

- If required, perform one data-preserving `adb install -r` update of C574.
- Prohibit uninstall, downgrade, data clearing or permission granting.
- Re-hash the installed APK and require an exact match.
- Stop on mismatch, signature mismatch or unexpected package replacement.

### 4. Launch limits

- Maximum two application launches.
- Maximum two force-stops.
- One cold launch and one restart only if cancellation persistence is tested.
- No broad logcat capture or global log clearing.
- PID-filtered, sanitized capture only.

### 5. Synthetic passenger and driver validation

- Confirm offline startup and synthetic/availability banners.
- Verify no authentication prompt or live-provider request.
- Validate passenger screen, Betio/Kiribati and Utah County selection where represented.
- Verify pickup text fitting, sticky header, status-bar visibility and safe-area separation at rest and while scrolled.
- Exercise one synthetic passenger request through safety confirmation, driver acceptance and route start.
- Exercise route pause/resume and verify remaining distance advances consistently.
- Complete the ride only as a fully synthetic local operation.
- Exercise one requested-state cancellation, recording visible confirmation and Activity state.
- If authorized, separately exercise accepted, arriving and in-progress cancellation states, stopping if policy is ambiguous.

### 6. Persistence and audit checks

- Record cancellation audit event ID, timestamp and count.
- Restart once if required and verify the event count does not duplicate.
- Verify passenger and driver activity state agree.
- Verify no second simulated deletion or financial effect is produced.
- Verify no stale or unauthorized worker commit is represented in UI evidence.

### 7. Payment and wallet safeguards

- Require explicit `SIMULATED - NOT PAID` and no-real-money wording.
- Do not enter a real card or payment method.
- Verify wallet balance remains unchanged and no payable balance is created.
- Verify optional tip stays zero unless explicitly part of the synthetic test.

### 8. Evidence

- Capture at most bounded, sanitized screenshots of startup, passenger, driver, pickup, route, cancellation and receipt states.
- Exclude serial, account, phone, email, PIN, credential and payment fields.
- Preserve C574 host and installed hashes.
- Preserve app PID-filtered sanitized logs and device radio/location state checkpoints.

### 9. Stop conditions

- Any live Firebase/Google/Stripe traffic.
- Any real account, payment or financial state.
- Any APK hash/signature mismatch.
- Any unexpected package, original-app mutation or data clear.
- Any credential, personal data or PIN appearing in evidence.
- Status-bar, scroll or route behavior unresolved as an application safety issue.
- Cancellation producing duplicate, missing or unauthorized durable state.
- Device or app becoming nonresponsive.

### 10. Cleanup

- Force-stop only the synthetic package, maximum twice.
- Leave the package and existing app data intact unless owner approves otherwise.
- Leave the original package intact.
- Restore radios/location only to the operator-approved starting state.
- Remove only temporary screenshots/logs created by the test after selecting sanitized evidence.
- Record installed and host C574 hashes before and after.

## Security Boundary Verification

Verified or unchanged:

- No ADB or device action was performed during this milestone.
- No emulator was started.
- No APK rebuild, replacement, installation or launch occurred.
- No APK permission or source file was modified.
- Original PostgreSQL service remained running and unchanged.
- No PostgreSQL initialization or isolated cluster was started.
- Ports 5433, 4173 and 9222 remained closed.
- Live Firebase, credentials, accounts, payments and account deletion remained untouched.
- Protected legacy markerless directory remained present.
- Both APK hashes remained unchanged.

## GO/NO-GO Recommendations

| Area | Recommendation |
|---|---|
| 1. Integrated synthetic regression | GO: 400/400 passed |
| 2. Current APK integrity | GO: C574 hash, size, sidecar and signature verified |
| 3. C574 compatibility with latest validated source baseline | GO: packaged assets match staged Android public assets; source/native state unchanged since build |
| 4. Android rebuild necessity | NO-GO to rebuild: no application/native source or asset change after C574 |
| 5. Static Android acceptance | GO |
| 6. Physical Android test readiness | GO to prepare and request separate approval; NO-GO to execute without approval |
| 7. Live Firebase integration | NO-GO |
| 8. Live account deletion | NO-GO |
| 9. Google Play internal testing | NO-GO |
| 10. Apple App Store publication | NO-GO |

## Remaining Risks and Blockers

- C574 has not been installed or launched on the Moto G physical device.
- Historical Moto G evidence used earlier APK hashes and therefore cannot qualify C574 runtime behavior.
- Status-bar icon visibility and scroll/header overlap remain unresolved until a C574 device retest.
- Requested and later-stage cancellation persistence requires physical verification.
- Route-progress stability and simulated receipt wording require direct C574 evidence.
- Physical testing remains separate explicit approval only.
