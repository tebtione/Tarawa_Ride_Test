# Android Synthetic End-to-End Device Test Report

Test date range: 2026-12-25 to 2026-12-26

## Executive Result

**PARTIAL PASS.** The approved synthetic APK was installed as an in-place update on the approved device and the Kiribati/Betio synthetic ride completed end-to-end. The original app and its data were preserved. Utah County was selected and its local Provo destination/fare setup was verified, but its ride lifecycle was **NOT TESTED**. The physical top bar still overlaps Android status-bar icons, and the authorized 45-minute session limit was exceeded; testing was stopped and the synthetic app was force-stopped.

No source files were changed during this device-testing session. No live Firebase, database, real authentication, booking, payment, withdrawal, or credential operation occurred.

## Test Window

- Start (approved in-place install): `2026-12-25T23:57:51.759-07:00`
- Cleanup/stop: `2026-12-26T01:11:04.460-07:00`
- Elapsed: approximately **73 minutes 13 seconds**
- Authorized maximum: 45 minutes
- Limit result: **FAIL**. The session exceeded the authorized limit by approximately 28 minutes. Testing stopped when this was identified; no further device UI actions were taken after force-stop, only read-only verification and log/evidence preservation.

## Device and Isolation

- Device: `ZD222N3P6S`, Motorola Moto G Power 5G (2024), Android 15/API 35
- Device identity: PASS
- Pre-install and final checks: airplane mode `1`; Wi-Fi `0`; mobile data `0`; Bluetooth `0`; active default network `none`; no active network or VPN agents; no IPv4/IPv6 default route; tether upstream false/null; no ADB reverse or forward bridges
- Isolation monitoring: PASS at pre-install, after launch, before ride submissions/status changes, and during final cleanup; no isolation loss observed
- Current phone state: remains isolated
- Historical reports disagreed on mobile-data state; the live pre-install snapshot for this run reported mobile data `0`, and no validated route was present

## APK Verification and Update

- Approved APK: `android-offline/app/build/outputs/apk/debug/app-debug.apk`
- Installed APK SHA-256: `CB65F4339D63908913BEE4E4B3625073205F5E720CBA9D5E6FD205B39A2F4F83`
- Size: `18,900,194` bytes
- Package: `com.tarawaride.app.offline`
- Label/version: `Tarawa Ride Offline Test`, `1.0` / versionCode `1`
- Launcher: `com.tarawaride.app.offline.MainActivity`
- Minimum SDK `26`, target/compile SDK `37`; device API `35`: compatible
- Signature: Android Debug certificate, APK Signature Scheme v2; certificate SHA-256 `b45b835277fdecd1889065f6aafc6f9ca4354110bb1bb01d25362b5586e17d68`
- Update compatibility: PASS. Installed pre-update synthetic APK used the same signer certificate. `adb install -r` succeeded without uninstall or data clear; package first-install time and data directory remained unchanged.
- Installed post-update base APK was pulled to `protected-backups/2026-12-25-synthetic-workflow-prebuild/TarawaRide-synthetic-device-installed-approved.apk`; its SHA-256 and size exactly match the approved artifact.
- Capacitor config embedded in the APK uses the offline package ID and has no remote server URL. Cleartext traffic is disabled.

Original application preservation:

- `com.tarawaride.app` remains installed; no uninstall, update, force-stop, or data clear was performed on it.
- Local and post-update pulled original APK SHA-256 both remain `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- Original version, package data directory, first install time, and APK hash were unchanged.
- Both original and synthetic packages remain installed after cleanup.

## Safety Boundary

- Synthetic `authFetch` uses the local in-app simulator. Google/email/phone sign-in handlers remain fail-closed; no credentials were entered and no sign-in was initiated.
- No remote Capacitor server URL is embedded. The local simulator has no Firebase, database, payment-provider, fetch, WebSocket, or payout call path.
- Synthetic receipts report zero paid; all ride payments are simulated and all displayed driver earnings are non-payable. Payout requests are disabled/denied.
- Standard-production bundle separation was previously verified: synthetic identity, storage, payment, UI, and mode markers were absent from the standard bundle. The original package was not used to run the synthetic workflows.
- No real booking/payment, live database mutation, identity provisioning, or production privilege change occurred.

## Physical Test Results

### Startup, Navigation, Themes, Location

| Test | Result | Evidence/notes |
|---|---|---|
| Approved synthetic cold start | PASS | `LaunchState=COLD`, status `ok`, 946 ms; PID `30103` |
| Settled Home and synthetic banner | PASS | [02-home-settled.png](testing-evidence/2026-12-25-synthetic-end-to-end/02-home-settled.png) |
| Safe-area/top-bar/status-bar spacing | FAIL | Android status icons overlap the development banner at the very top; see [02-home-settled.png](testing-evidence/2026-12-25-synthetic-end-to-end/02-home-settled.png) |
| Text/control fit | FAIL | Pickup text and long vehicle names are clipped/ellipsized on the handset. No screen-width overflow measurement was available from the physical device. |
| Day/night controls | PASS | Visually distinct daytime/nighttime captures: [06-daytime-settled.png](testing-evidence/2026-12-25-synthetic-end-to-end/06-daytime-settled.png), [05-nighttime-settled.png](testing-evidence/2026-12-25-synthetic-end-to-end/05-nighttime-settled.png) |
| Theme persistence after restart | NOT TESTED | No restart was performed; session limit stopped further testing. |
| Home, Passenger, Driver mode navigation | PASS | Physically switched Passenger/Driver modes. |
| Activity navigation | PASS | Completed/cancelled passenger ride history inspected. |
| Account navigation | PASS | Synthetic profile and Betio preference observed; contact values were not recorded in report. |
| Driver Profile | NOT TESTED | Dashboard was inspected; profile editor was not opened during this session. |
| Passenger Settings | PASS | Betio and Utah County settings opened; synthetic-only GPS disclosure visible. |
| Android Back navigation | NOT TESTED | Back was used only to dismiss the soft keyboard; screen-stack behavior was not tested. |
| Background/foreground restoration | NOT TESTED | No background/resume cycle was performed. |
| Unexpected location prompt | PASS | No location prompt appeared on cold startup, settings, or GPS control use. |
| Actual device GPS calls | NOT TESTED / not invoked | No device GPS was requested. Synthetic positions were displayed and used. |
| Deterministic GPS | PASS | Betio passenger `1.3578, 172.9211`; driver `1.3593, 172.9226`; Utah passenger center `40.2969, -111.6946`. |

### Kiribati / Betio Ride

| Test | Result | Evidence/notes |
|---|---|---|
| Select Kiribati and Betio | PASS | Betio shown in passenger mode and settings; synthetic pickup uses Betio center. |
| Offline pickup/destination selection | PASS | Betio Port & Wharf selected from local gazetteer: [11-betio-destination-selected.png](testing-evidence/2026-12-25-synthetic-end-to-end/11-betio-destination-selected.png) |
| Economy/Comfort/XL tiers and fare | PASS | All three tiers displayed; XL selected at A$7.73. |
| First request matching | FAIL / cancelled safely | `OFF-00001` did not appear to the driver because the driver was initially in South Tarawa. It remained unpaid and was cancelled. This exposed expected service-area matching behavior, not a payment/dispatch mutation. |
| Betio driver online with synthetic GPS | PASS | Driver assigned Betio and went online at deterministic coordinates; screenshot [17-driver-betio-online.png](testing-evidence/2026-12-25-synthetic-end-to-end/17-driver-betio-online.png) |
| Matching request `OFF-00002` | PASS | Driver received the Betio XL request, shown 0.2 km away. |
| Driver acceptance / passenger assignment | PASS | Passenger saw Synthetic Test Driver assigned; [23-betio-ride-accepted.png](testing-evidence/2026-12-25-synthetic-end-to-end/23-betio-ride-accepted.png), [24-passenger-assigned-driver.png](testing-evidence/2026-12-25-synthetic-end-to-end/24-passenger-assigned-driver.png) |
| Driver arrival | PASS | Local route simulation reached the pickup and status advanced to ARRIVING; [25-driver-arriving.png](testing-evidence/2026-12-25-synthetic-end-to-end/25-driver-arriving.png) |
| Four-digit PIN requirement | PASS | Passenger PIN `4202` appeared; driver could not start before arrival. |
| Invalid PIN rejection | PASS | `0000` was rejected with “The synthetic pickup PIN does not match this ride.” Ride remained ARRIVING; [26-wrong-pin-response.png](testing-evidence/2026-12-25-synthetic-end-to-end/26-wrong-pin-response.png) |
| Correct PIN/start | PASS | `4202` accepted; status moved to IN PROGRESS; [27-betio-in-progress.png](testing-evidence/2026-12-25-synthetic-end-to-end/27-betio-in-progress.png) |
| Route completion | PASS | Deterministic route reported destination reached; trip completed. |
| Simulated payment | PASS | `SIMULATED · NOT PAID`, receipt `SIM-OFF-00002`; zero real money moved. |
| Non-payable earnings | PASS | Test-only earnings notice shown; wallet balance remained `$0.00`; payouts are disabled. |
| Passenger ride history | PASS | Activity showed `OFF-00002 Completed SIMULATED · NOT PAID` and `OFF-00001 Cancelled SIMULATED · NOT PAID`; [29-betio-activity-history.png](testing-evidence/2026-12-25-synthetic-end-to-end/29-betio-activity-history.png) |
| Driver ride history | INCONCLUSIVE | Completed Trips/week summary incremented, but a ride-code-specific driver history row was not observed in the visible dashboard. |

### Utah County Ride

| Test | Result | Evidence/notes |
|---|---|---|
| United States selection | PASS | Selected and saved in Passenger Settings. |
| Utah County selection | PASS | County appears in passenger market; [31-utah-county-selected.png](testing-evidence/2026-12-25-synthetic-end-to-end/31-utah-county-selected.png) |
| Synthetic US phone format | PASS | `+1` test format displayed; synthetic value only. |
| Provo destination search | PASS | Provo Utah Valley Hospital appeared from offline local suggestions; [32-utah-destination-selected.png](testing-evidence/2026-12-25-synthetic-end-to-end/32-utah-destination-selected.png) |
| Orem destination search | NOT TESTED | Session cap stopped testing before a separate Orem search. |
| USD fare estimate | PASS | Economy estimate `$7.64`; XL estimate `$13.12` shown before session stop. |
| Vehicle categories | PASS | Economy, Comfort, XL fixtures were visible; no Utah ride request was submitted. |
| Synthetic GPS inside county | PASS for setup only | Utah County center and fixed synthetic coordinate shown; no actual location permission used. |
| Utah driver online/offline behavior | NOT TESTED | Driver was not switched to Utah County. |
| Utah request through completion | NOT TESTED | No Utah ride request, acceptance, arrival, PIN, start, completion, payment, earnings, or history was exercised. Do not infer success from setup/fare checks. |

### Negative/Security Tests

| Test | Result | Evidence/notes |
|---|---|---|
| Invalid PIN | PASS | Physical rejection observed as above. |
| Invalid ride-state transitions | NOT TESTED on device | Source-level synthetic regression suite passed; no corresponding physical transition attempt. |
| Out-of-area driver coordinates | NOT TESTED on device | Regression suite rejected invalid coordinates; no physical out-of-area attempt. |
| Acceptance by unavailable driver | NOT TESTED | No acceptance action was attempted while driver was offline. Initial unmatched request was cancelled. |
| Duplicate ride completion | NOT TESTED | No second completion request was sent. |
| Unauthorized payment/withdrawal action | NOT TESTED as an action | UI showed simulated/no-payment copy and disabled payouts. No real payment or withdrawal path was invoked. |
| Live authentication | NOT TESTED / not initiated | No credentials were entered; no Google/Firebase sign-in was launched. |
| Production privilege isolation | PASS for artifact/package boundary | Original package hash remained identical; standard bundle separation was verified before this device session. No privilege-escalation attempt was made. |
| Firebase/database/real booking/payment | NOT TESTED / not performed | Prohibited operations were not initiated. |

## Sanitized Evidence

Evidence directory: `testing-evidence/2026-12-25-synthetic-end-to-end/`.

- Cold startup screenshot: [01-cold-start.png](testing-evidence/2026-12-25-synthetic-end-to-end/01-cold-start.png), SHA-256 `161BE2E7F3EE82865D32400CE7BE12A6653ACC04AB3EBD15D28BD9CA020BD097`.
- Settled Home/UI tree: [02-home-settled.png](testing-evidence/2026-12-25-synthetic-end-to-end/02-home-settled.png), SHA-256 `7E00C9C40A55812F63363EC2A6B3AD421C037B424DBDEFF57370F11C60E59ADC`; sanitized hierarchy `02-home-settled-ui-sanitized.xml`.
- Wrong PIN: [26-wrong-pin-response.png](testing-evidence/2026-12-25-synthetic-end-to-end/26-wrong-pin-response.png), SHA-256 `1DB26C3DC3EE08B9848CE784E020093708A0A119F016EC30B955F379526DD707`.
- In-progress ride: [27-betio-in-progress.png](testing-evidence/2026-12-25-synthetic-end-to-end/27-betio-in-progress.png), SHA-256 `68A9AEA26B1CCF1F252F62C03FE6371DDF0E9DC23772CB9F5179BF17FF10A0E3`.
- Driver completion: [28-betio-completed-driver.png](testing-evidence/2026-12-25-synthetic-end-to-end/28-betio-completed-driver.png), SHA-256 `414F5FDC4EC52ED3AEA43D8F3690DC298BD8DFDDC17C9E143375E5075668CCB6`.
- Activity history: [29-betio-activity-history.png](testing-evidence/2026-12-25-synthetic-end-to-end/29-betio-activity-history.png), SHA-256 `6FAD7AB15489FE1206DE2F68FA1F882C678F195A9F7CA704FECA2C9DFCC42160`.
- Utah destination setup: [32-utah-destination-selected.png](testing-evidence/2026-12-25-synthetic-end-to-end/32-utah-destination-selected.png), SHA-256 `D01137BDA9794169DBBC5C5F895E2899DC96481AC8C1E8A85A7235D4E6BD3BC8`.
- PID-filtered log: `logcat-synthetic-pid-sanitized.txt`, SHA-256 `A26108EA2CDE6EF3055BB3FC18E3BCEDA9188666CD6B82BEBAD8E560CFB87D54`. Logcat returned no retained lines for the app PID after capture, so crash/live-service log review is **INCONCLUSIVE**, not a clean log pass.
- Other capture files in the directory have SHA-256 values recorded in the workspace output; all screenshots are of synthetic UI/test values.

## Cleanup

- Only `com.tarawaride.app.offline` was force-stopped.
- Synthetic process absent after cleanup: PASS.
- Original process was not running and was not stopped or modified.
- Both packages remain installed; neither package was uninstalled and neither app’s data was cleared.
- Original APK local and pulled installed hashes still match `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- Approved synthetic APK remains installed and its pulled base APK matches `CB65F4339D63908913BEE4E4B3625073205F5E720CBA9D5E6FD205B39A2F4F83`.
- Airplane mode remains on; Wi-Fi/mobile/Bluetooth remain off; active default network is none; VPN/tethering upstream absent; ADB forward/reverse lists empty.
- Previous APKs and earlier rehearsal/testing evidence remain preserved.

## Defects and Next Actions

1. **High priority:** Correct native Android status-bar inset handling. Status icons overlap the development banner even though the browser safe-area layout passes.
2. **High priority:** Complete the Utah County end-to-end ride lifecycle, including Orem search, on a separate approved session; this report records only market/Provo-search/fare/category setup.
3. **High priority:** Respect the 45-minute session cap. This run exceeded it by about 28 minutes; no further device testing should occur without a new explicit owner authorization and a shorter staged test plan.
4. **Medium priority:** Improve handset layout for long pickup strings and vehicle names; observed clipping/ellipsis at the device's display width.
5. **Medium priority:** Verify Android Back, background/foreground, warm start, and theme persistence in an approved session.
6. **Medium priority:** Surface a ride-code-specific driver history record; the completed count/weekly total updated, but the ride-code row was not visible in the dashboard test.
7. **Low priority:** Retain the sanitized log capture result as inconclusive because the app PID had no retained log lines.

## Recommendations

- **Further offline development: GO**, limited to source/UI work and synthetic browser tests; fix the physical top-bar and clipping defects before another device run.
- **Isolated backend integration: NO-GO** until a separate backend target and owner approval are supplied.
- **Google Play internal testing: NO-GO** until physical layout defects are fixed, the Utah lifecycle and remaining device tests are completed, and release signing/store requirements are met.
- **Production release: NO-GO**. Live service authorization, release signing, and production readiness remain outstanding.

No further source changes or APK installation/launch are authorized by this report. A new explicit owner approval is required for another physical-device session.
