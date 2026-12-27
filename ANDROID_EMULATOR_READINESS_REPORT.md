# Android Emulator Readiness Report

## Executive Recommendation

**NO-GO for emulator preparation execution.** Android Studio and SDK tooling are present, but the host currently does not provide a verified hardware-accelerated emulator path:

- Windows 11 Home build 26100 is installed.
- The CPU reports 4 cores/4 logical processors and 8 GB RAM.
- CPU virtualization/SLAT flags report false.
- Windows Hypervisor Platform feature status could not be queried in this session because elevation is required.
- API 35 is not installed.
- Installed system images are API 34 and API 37; API 37 was identified for an existing AVD.
- The existing Medium Phone AVD is configured for API 37 with Google Play and 2 GB RAM; the Pixel 4 AVD is API 34 with Google APIs and 2 GB RAM.
- Java 25 is bundled with Android Studio, but AGP/Gradle compatibility should be confirmed through a future build.

This is not a launch, ADB, BIOS or feature-change authorization. Read-only preparation was approved only.

## 1. Latest Evidence Verification

The prior lifecycle report checksum is verified.

- Report: `UTAH_DRIVER_COUNTRY_AND_BROWSER_LIFECYCLE_REPORT.md`
- Expected SHA-256: `2DDD5E4ECDD85B5ECC82B9879B7A5DDDBE5D9DF6E0E3F34E5666D3F3EEA17DFF`
- Verified: MATCH

Existing APK verification:

- Filename: `app-debug.apk`
- Package: `com.tarawaride.app.offline`
- Size: 19,752,062 bytes
- Expected SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`
- Verified: MATCH
- No rebuild, install or launch occurred.

### Prior report coverage

- Exact lifecycle: passenger and driver selected US/Utah County, approved synthetic driver went online, passenger pinned pickup/destination and booked `OFF-00001`, arrival and PIN start were exercised, the ride completed, the receipt was simulated/not paid, both histories updated, and the driver returned offline.
- Browser UI evidence was explicitly separated from offline API behavior.
- Negative coverage in the report/API suite: invalid PIN; duplicate/repeated completion constraints; unapproved/compliance-incomplete driver eligibility; unauthorized and cross-country matching; out-of-area GPS; invalid ride transitions; declined/cancelled terminal states; and duplicate completion/payment invariants.
- Duplicate browser booking was not identified as browser-specific completed coverage.
- TypeScript: PASS.
- Lint equivalent: `npm run lint`/`tsc --noEmit`, PASS.
- Normal web build: PASS with 1,744 modules transformed; one existing large JavaScript chunk warning remained.
- Browser isolation: browser-level route/proxy/WebSocket/service-worker controls passed. This was explicitly not represented as OS-level isolation.
- Account-deletion blockers: durable retry, protected identity reference and atomic cross-instance enforcement remain unresolved. Existing safeguards and source hashes were not modified.
- Observer concurrency defect: unresolved unless separately corrected and validated.

### Five skipped tests

The latest 240-test discovery recorded 235 passed, 5 skipped, 0 failed.

Exact skipped tests:

1. `isolated project-scoped Firebase authentication and migrations` - skipped unless `RUN_ISOLATED_AUTH_TESTS=1`.
2. `rehearsal database is locked to port 5433` - rehearsal disabled.
3. `new passenger provisioning creates only passenger, link and audit in rehearsal` - rehearsal disabled.
4. `existing email provisioning returns no account and creates no mapping` - rehearsal disabled.
5. `identity approval is transactional and denies unauthorized passenger reviewers` - rehearsal disabled.

These skips preserve database/live-service exclusions and were not rerun.

## 2. Windows and Android Studio Readiness

### Windows host

- OS: Microsoft Windows 11 Home.
- Build: 26100.
- Architecture: 64-bit.
- Device: HP Z230 SFF Workstation.
- CPU: Intel Core i5-4590, 4 cores, 4 logical processors, 3.30 GHz.
- RAM: 8 GB.
- Free disk: 205 GB on C:; drive size 464.80 GB.

### CPU/hypervisor readiness

- VM monitor mode extensions: false.
- Second-level address translation: false.
- Hypervisor present: true.
- Windows feature queries for Hyper-V, Virtual Machine Platform, WSL and Hypervisor Platform were blocked by elevation requirements.
- Conclusion: Windows virtualization is not conclusively ready. CPU flags indicate an emulator acceleration risk, particularly in nested or low-SLAT environments.

### Android tooling

- Android Studio installed at `C:\Program Files\Android\Android Studio`.
- Android Studio build identifier observed: `AI-262.10968.63.2623.17128235`.
- Android SDK: `C:\Users\tebak\AppData\Local\Android\Sdk`.
- Emulator directory: present.
- Platform-tools directory and `adb.exe`: present, but not invoked.
- Build-tools: API 36.0.0.
- Platforms: API 37.0 is installed.
- System images: API 34 Google APIs and API 37.0 Google Play.
- API 35: NOT INSTALLED.
- Android SDK 35 availability: missing.

### Existing AVDs

- `Pixel_4`:
  - Target: API 34 Google APIs.
  - ABI: x86_64.
  - 2 GB RAM, 2 vCPUs.
  - 10 GB data partition.
  - GPS and camera emulation enabled.
- `Medium_Phone_API_37.0`:
  - Target: API 37.0 Google Play.
  - ABI: x86_64.
  - 2 GB RAM, 2 vCPUs.
  - 10 GB data partition.
  - Existing Play Store image.

Neither should be reused unchanged for dedicated synthetic testing: the existing Medium Phone has Google Play, and neither configuration is established as an isolated synthetic account/environment.

### Java and Gradle

- Android Studio's bundled Java is OpenJDK 25.0.4.1.
- Java is not on normal PATH outside Android Studio JBR.
- Android Gradle plugin: 9.4.1.
- Gradle wrapper: 9.8.2.
- Android project `compileSdk/targetSdk`: 37.
- `minSdk`: 26.
- Java/Gradle compatibility is plausible for the installed toolchain but should be confirmed by the operator's future approved build. It was not executed here.

## 3. Recommended Dedicated Emulator

Prefer a new dedicated synthetic AVD with:

- Name: `Tarawa_Synthetic_API35`.
- Device: Medium Phone or comparable lightweight profile.
- API level: API 35, Google APIs image, x86_64, no Google Play image.
- ABI: x86_64.
- CPU: 2 cores.
- RAM: 2 GB; do not allocate more than 3 GB on an 8 GB host.
- VM heap: 256 MB.
- Internal storage: 8-10 GB.
- SD card: optional and preferably omitted.
- Graphics: hardware acceleration only after Windows Hypervisor/BIOS confirmation; otherwise retain the AVD as not tested rather than changing host configuration here.
- Camera, sensors and GPS: enable only the synthetic GPS and minimal native features needed.
- Google account: none.
- Play Store: disabled or omitted.
- Network: begin with standard emulator network disabled? The emulator can block external HTTPS through a dedicated network policy, host firewall rules or app-only route controls. OS-level isolation must be established by the operator after approval and verified before ride testing.
- Synthetic application data only; do not restore a personal profile or APK state.

If API 35 cannot be installed, use API 34 Google APIs only as a fallback after confirming virtualization and isolation. Do not reuse the existing API 37 Google Play AVD.

## 4. Emulator Isolation and ADB Server Protection

Before execution, the separately authorized operator should establish:

1. Confirm virtualization and Windows feature state with elevated host tools.
2. Create a dedicated AVD and do not sign in with a Google account.
3. Use a snapshot with no application data and no browser/cache state.
4. Keep the emulator outside any personal, physical or production network profile.
5. Confirm synthetic mode/environment variables are bundled and no live server URL is selected.
6. Block external traffic at the app and emulator boundary where possible.
7. Verify no live Firebase, PostgreSQL or payment endpoints are reachable by the app.
8. Record the emulator serial/AVD name and use an explicit ADB server connection.

Existing ADB server protection should be established before any future ADB command:

- Enumerate the existing server and users only through standard Android Studio tools after approval.
- Do not connect to or terminate unrelated devices or servers.
- Do not use custom ADB transport code.
- Bind testing to the approved emulator serial only.
- Snapshot the ADB server process identity and active device list before installation.
- If an unrelated physical device or server is present, stop future testing until the operator resolves the device boundary.
- Verify the emulator has no contact with the existing physical Android phone.

## 5. Source Changes and Future APK Preparation

The existing APK's packaged web assets contain the old hardcoded `Kiribati (AUD)` text and do not contain the corrected dynamic US/KI display.

Post-APK source changes relevant to the emulator build:

- `src/components/DriverView.tsx`: dynamic country name/currency and dial code in desktop/mobile driver layouts.
- `src/components/AccountView.tsx`: dynamic country code/dial code in account preferences.
- `tests/offlineSyntheticWorkflow.test.mjs`: canonical country assertions and cross-country city rejection coverage.

The server, middleware and account-deletion source changes observed in the working copy are not part of the APK's offline web bundle unless explicitly included in a later server packaging flow. The existing account-deletion source was preserved and not modified during emulator preparation.

### Synthetic and production separation

- Offline synthetic build: `npm run build:android-offline`.
- That script runs `vite build --mode offline-synthetic` and `npx cap sync android`.
- Synthetic activation depends on `VITE_TARAWA_OFFLINE_SYNTHETIC === 'true'` and local fixture/catalog state.
- Production build scripts must not be used for emulator synthetic testing.
- `capacitor.config.ts` currently contains external allow-navigation entries and production-oriented app ID defaults. The future offline build must be reviewed before packaging to ensure it retains offline synthetic behavior and introduces no live server URL.
- `android-offline` has package `com.tarawaride.app.offline`; preserve this package for synthetic testing.

### Required future build steps, not executed now

1. Explicit operator authorization for APK rebuild.
2. Run `npm run lint` or `npx tsc --noEmit`.
3. Run focused country/offline synthetic tests.
4. Run `npm run build:android-offline`.
5. Verify the generated `dist` and Android assets contain synthetic mode and dynamic country text.
6. Verify no live Firebase/PostgreSQL/payment endpoint is selected by the future synthetic build.
7. Run `npx cap sync android` through the project script only.
8. Open or build the `android-offline` project through standard Gradle/Android Studio tooling.
9. Build a fresh debug APK for emulator use without overwriting or renaming the existing APK evidence until its hash is separately preserved.
10. Hash and fingerprint the future APK; it is separate from the existing preserved APK.

## 6. Proposed Emulator Test Plan

1. Create and start only the dedicated synthetic AVD after authorization.
2. Confirm synthetic package, synthetic banner and fixed synthetic fixture identities.
3. Verify status bar, sticky header, safe areas and orientation behavior.
4. Exercise keyboard opening/closing and narrow input layouts.
5. Confirm location permission UI is granted only in synthetic mode and GPS remains simulated.
6. Verify Utah and Kiribati country names, currencies, telephone prefixes, operating cities and switching behavior.
7. Verify approved synthetic passenger/driver availability and geofencing.
8. Run complete synthetic booking, assignment, arrival, PIN, start, completion, simulated payment, receipt and history lifecycle.
9. Test invalid PIN, duplicate booking/completion, unapproved/unauthorized acceptance, cross-country matching and invalid state transitions.
10. Test native Cordova, plugin and vendor-library startup errors.
11. Check accessibility names, focus, contrast and touch target behavior.
12. Exercise application stability, rotation and process/background transitions.
13. Capture sanitized screenshots, logcat/console evidence and hashes while excluding personal data.
14. Stop only the task-created emulator, close the AVD snapshot/session and preserve the existing APK hash.

Browser UI evidence will remain distinct from native UI and mocked/offline API behavior.

## 7. Required Future Operator Authorization

No emulator preparation work may proceed on this host until the operator explicitly authorizes each of the following phases:

- Emulator creation: Windows virtualization status and API 35/system image installation.
- APK rebuild: rebuilding or replacing the offline synthetic web assets.
- APK installation: selected emulator serial and isolated package identity.
- Emulator execution: startup, synthetic GPS, ride lifecycle and evidence collection.
- Any elevated Windows feature change or BIOS/UEFI setting change.
- Any dependency or SDK component installation.
- Any live service or database test; this is not authorized by this readiness task.

## 8. Outstanding Blockers

- Windows virtualization status/SLAT and elevated feature availability are not conclusively verified.
- API 35 system image is missing.
- Existing AVDs do not satisfy the dedicated synthetic/no-Google-Play configuration.
- Java 25/AGP 9.4.1/Gradle 9.8.2 compatibility has not been proven through an approved build.
- Emulator network isolation has not been established or verified.
- Existing ADB server and unrelated devices are unknown for future installation isolation.
- Account-deletion durable retry, protected identity reference and atomic cross-instance enforcement remain incomplete.
- Observer concurrency remains unresolved.
- Native APK behavior has not been tested.

## 9. Existing APK Preservation

- Existing APK remains present at `android-offline\app\build\outputs\apk\debug\app-debug.apk`.
- Size: 19,752,062 bytes.
- Package: `com.tarawaride.app.offline`.
- SHA-256: `F954D5FA978C2700A2DE569C4C235936B68306DF02A6631C1A42CD7A3FFBA3E6`.
- The existing APK was not rebuilt, overwritten, installed or launched.

## 10. Recommended Next Development Task

After separate operator approval, verify Windows virtualization and API 35 readiness, install no unnecessary SDK components beyond the approved API 35 Google APIs image, create `Tarawa_Synthetic_API35`, rebuild only from the offline-synthetic script, hash the new APK separately, and execute native synthetic testing only after emulator isolation is verified.
