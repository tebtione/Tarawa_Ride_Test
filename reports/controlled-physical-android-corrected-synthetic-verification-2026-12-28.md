# Controlled Physical Android Corrected Synthetic Verification Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Result:** **PARTIAL — cancellation persistence and navigation scroll reset passed; intermittent status-bar icon loss remains reproduced.**  
**Scope:** One authorized data-preserving update install, one initial launch, one force-stop/relaunch for cancellation persistence, and one final force-stop of `com.tarawaride.app.offline`. No source modification, rebuild, emulator, live service, production database, payment, or deployment operation occurred.

## 1. Executive summary

- The approved corrected synthetic APK was updated once with `adb -d install -r`; installation returned `Success`, exit code `0`, duration `2.496` seconds.
- The installed package hash matches the approved APK: `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A`. Package version remains `1.0` / version code `1`.
- The app launched twice total: the authorized initial cold launch returned `Status: ok` in `929` ms; after one data-preserving force-stop, the sole authorized relaunch returned `Status: ok`. No third launch occurred.
- A long Home scroll followed by Activity navigation returned Activity to its top content. After a later synthetic requested-state cancellation, the app displayed a saved-to-Activity confirmation. The new cancelled row remained visible after force-stop and relaunch.
- The new Activity record was marked `Cancelled` and `SIMULATED · NOT PAID`; the displayed total remained six trips after relaunch. No driver accepted the request and no payment was attempted.
- **Intermittent Android status-bar icon loss remains reproducible.** Several captured states show an empty dark status-bar region while other states show the icons. App content remained below the status-bar region in the captures; no source-level cause was investigated or changed in this physical-test phase.
- The synthetic app was force-stopped at final cleanup and remains installed. Its data was not cleared. Overall Android UI readiness remains **NO-GO** until status-bar icon visibility is resolved and the remaining clipped pickup-field text is assessed.

## 2. Reference and preflight evidence

The pre-install gate recorded that available reference reports and checksum sidecars matched their recorded hashes. The supplied full integrated rehearsal report was not available locally for a fresh digest in this milestone; its supplied hash remains recorded in earlier reports.

| Reference | SHA-256 |
|---|---|
| Full Integrated Rehearsal Verification and Readiness Report | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` |
| Latest Controlled Physical Android Synthetic Retest | `DD8E2E9CBCC4F4CDB664ACD56E9CCE146611446F4AF0F9F04E3CB433105DEB24` |
| Physical Android UI and Cancellation Audit Root-Cause Investigation | `3FE3C55C0FC406478A6654ACADA6D88EFD07044D576EE7B4240FA602391FDCF9` |
| Navigation Scroll and Cancellation Audit Remediation Readiness | `0D6DBAFCA2DC1B0EBE07CB4FC31E63EE1AA07E87FEE079557B7720B37D8D7497` |
| Protected APK Preservation and Corrected Synthetic Build Readiness | `BF204B0FDCC66300C93B8A2BE91CD11B89B8F0B4FFD4ED4E00387C0B5F99A087` |

Pre-install facts recorded before device interaction:

- The operator confirmed this was the authorized USB-connected physical device and confirmed Airplane mode on, Wi-Fi/mobile data/Bluetooth/location off, hotspot off, USB tethering off, and wireless debugging off.
- Read-only device inventory identified one Motorola moto g power 5G (2024), Android 15/API 35, with sufficient free storage. The serial is intentionally omitted.
- The previously installed synthetic package was not running. The original package `com.tarawaride.app` remained installed with hash `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- The corrected APK matched the authorized local build before installation. The pre-existing protected prior APK backup had already been verified in the preceding build-readiness milestone.
- No ADB device serial, test PIN, account contact field, or credential is included in this report.

## 3. Controlled install and launch ledger

| Action | Result |
|---|---|
| `adb -d install -r <approved app-debug.apk>` | `Success`, exit `0`, `2.496` seconds |
| Initial `am start -W` | `Status: ok`, cold launch, `929` ms |
| Persistence force-stop | Exit `0`; process absent; package remained installed |
| Single persistence relaunch | `Status: ok`; process running |
| Final synthetic-only force-stop | Exit `0`; process absent; package remained installed |
| Data clear, uninstall, permission grant, downgrade, or extra install | None |

The install used `-r` to preserve app data. No automatic permission-grant option was used. The ADB host server was left running and unchanged.

## 4. Scenario result matrix

| Scenario | Status | Result and limits |
|---|---|---|
| Corrected APK identity and package version | **PASS** | Installed base APK SHA-256 matches `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A`; version `1.0`, code `1`. |
| Startup and stability | **PASS** | Both permitted launches returned `Status: ok`; app remained responsive. PID-filtered logcat returned 110 lines with zero `FATAL EXCEPTION`/`AndroidRuntime` markers and zero JSON-error markers. |
| Native status-bar inset/content overlap | **PASS in captured states** | App content remained below the native status-bar region; no app text was observed over the status icons. This is not a full cutout/device matrix. |
| Status-bar icon visibility | **FAIL — intermittent** | Icons were absent in retained captures `03-home-scrolled.png`, `06-map-pin-target.png`, `08-destination-confirmed.png`, and `10-synthetic-requested.png`; icons were visible in `01`, `02`, `04`, `05`, `09`, `12`, `13`, and `15`. No source-level cause was established. |
| Home content visibility | **PARTIAL** | The long pickup-source value is visibly clipped at the right edge of its input in Home captures `02-home-settled.png` and `05-home-after-navigation.png`. No source change was authorized. |
| Home to Activity after scrolling | **PASS** | Scrolled Home deeply, selected Activity, and observed the Activity heading, summary, and top of the list at the top of the page (`04-activity-after-navigation.png`). |
| Account navigation | **PASS, visual observation** | Account tab opened at its initial profile content. Its screenshot was deleted because it displayed synthetic contact fields; no account fields were edited. |
| Activity to Home navigation | **PASS** | Home heading and booking controls returned at the top (`05-home-after-navigation.png`). |
| Passenger/driver mode switching | **NOT RETESTED** | No driver-mode interaction in this corrected-APK session. The prior physical retest reported the synthetic mode navigation passing. |
| Offline map and destination confirmation | **PASS** | One destination pin was placed and confirmed on the bundled offline vector map; no live map or external service was used. |
| Synthetic requested-state ride creation | **PASS** | One synthetic request was created with zero drivers online. It was not accepted by a driver. |
| Requested-state cancellation confirmation | **PASS** | One cancellation produced the message “Ride OFF-00006 was cancelled and saved to synthetic Activity.” |
| Cancellation Activity record and payment label | **PASS** | Activity showed one new `OFF-00006` row as `Cancelled` and `SIMULATED · NOT PAID`; total trips increased from five to six; rewards remained at 192 points. |
| Cancellation persistence after restart | **PASS** | After one force-stop and one relaunch, Activity again showed the same cancelled row and six-trip total (`15-activity-after-relaunch.png`). No app data was cleared. |
| Cancellation event internals / duplicate behavior | **PARTIAL** | Physical UI confirms a single row and persisted cancelled status/time. Event ID uniqueness and write-failure behavior were not directly inspectable through the UI; the prior focused offline regression is reported as 26/26 passing, including event identity, timestamp, duplicate rejection, and fail-closed persistence. |
| Accepted/arriving/in-progress cancellation policy | **NOT TESTED** | Only requested-state cancellation was exercised. Existing cancellation rules were not changed. |
| Receipt completion, driver route progress, pause/resume, and ride completion | **NOT RETESTED** | No driver acceptance or active ride was created in this session. Earlier physical evidence reported those synthetic flows passing; current-session route-progress behavior remains unverified. |
| Real payment, live maps, Firebase, GPS, accounts, or services | **NOT TESTED / PROHIBITED** | No live service or financial operation was attempted. The visible fare and history were synthetic. |
| Final app cleanup | **PASS** | Final force-stop affected only `com.tarawaride.app.offline`; process exited, package remains installed, data remains intact. |

## 5. Evidence locations

Retained sanitized evidence is outside the repository:

`C:\Users\tebak\.copilot\session-state\16049ca1-08f3-4fa1-83b1-676a7d92bb0f\files\controlled-physical-android-corrected-2026-12-28`

Screenshots retained:

- `screenshots\01-initial-launch.png`
- `screenshots\02-home-settled.png`
- `screenshots\03-home-scrolled.png`
- `screenshots\04-activity-after-navigation.png`
- `screenshots\05-home-after-navigation.png`
- `screenshots\06-map-pin-target.png`
- `screenshots\07-destination-pin-placed.png`
- `screenshots\08-destination-confirmed.png`
- `screenshots\09-booking-confirmation.png`
- `screenshots\10-synthetic-requested.png`
- `screenshots\12-cancellation-result.png`
- `screenshots\13-activity-cancellation.png`
- `screenshots\14-persistence-relaunch-home.png`
- `screenshots\15-activity-after-relaunch.png`

The transient request-control image containing the synthetic verification PIN and the Account image containing contact fields were deleted rather than retained. Sanitized command/result summaries are under `logs\`; raw app log lines were not saved.

## 6. Protected-resource integrity

### APKs and source

| Resource | SHA-256 | Result |
|---|---|---|
| Corrected offline APK, host build output | `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A` | Matches approved build |
| Installed synthetic package APK after test | `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A` | Match |
| Original installed production/reference package | `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56` | Unchanged |
| Production/reference APK on host | `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56` | Unchanged |
| Offline `MainActivity.java` | `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE` | Unchanged |
| Offline Capacitor config | `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7` | Unchanged |

No source or test files were modified during this physical-test milestone. Hashes of the remediated source/test files match the preceding readiness ledger. The worktree was already dirty from the previously authorized remediation and its reports; those existing changes were preserved. No APK/AAB or Gradle build was run during this milestone.

### Host services and configuration

| Check | Post-test result |
|---|---|
| PostgreSQL `postgresql-x64-19` | `Running`, `Auto`, PID `3768`, process present; unchanged |
| TCP port `5433` | Zero listening sockets |
| Workspace `runner.lock` | Absent |
| `%TEMP%\TarawaRideRegression.lock` | Absent |
| `.env` SHA-256 | `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8` |
| `.env.example` SHA-256 | `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487` |
| `firebase-applet-config.json` SHA-256 | `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0` |
| Production `capacitor.config.ts` SHA-256 | `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C` |
| ADB server | Existing host PID `10448` remained present; not stopped |

### Device isolation and prohibited operations

Post-test read-only settings remained: Airplane mode `1`, Wi-Fi `0`, mobile data `0`, Bluetooth `0`, and location mode `0`. Hotspot and USB tethering were operator-confirmed off before testing; no device settings were changed. No emulator, settings panel, live service, financial operation, production database, deployment, or app-data-clear operation occurred.

## 7. Limitations and readiness decision

- Status-bar icon visibility is still inconsistent and was observed absent in several states. Native inset padding appears effective in the captured states, but this test does not identify why Android system icons disappear intermittently.
- The pickup-source field displays a long value clipped at its right edge. The correction was not investigated or changed under this test authorization.
- Driver acceptance, active route heartbeat/pause, ride completion, and cancellation outside the requested state were not repeated.
- The earlier full integrated regression (360/360) and focused offline regression (26/26) were not rerun during this device-only milestone. Their results remain as recorded in prior reports.
- No source change, APK rebuild, second integrated rehearsal, physical-device session beyond the authorized actions, or production operation is authorized by this report.

**Recommendation:** **NO-GO for declaring Android UI readiness or requesting another device milestone as routine follow-up.** The navigation scroll reset and local synthetic cancellation persistence passed on device, but intermittent status-bar icon loss remains reproduced and pickup text clipping remains visible. Any additional physical-device investigation requires separate authorization. The current authorized app activity is complete; the synthetic package remains installed with its data preserved and its process stopped.
