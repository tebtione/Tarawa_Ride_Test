# Android Status-Icon and Pickup-Field Visibility Root-Cause Investigation Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Result:** **PARTIAL.** Navigation and synthetic cancellation UI persistence are supported by the latest physical run. The retained screenshots do not substantiate the reported missing status icons. Horizontal pickup-value truncation is visible, but whether it prevents users from revealing the complete value was not tested. No source, test, build, ADB, or device operation was performed during this investigation.

## 1. Executive findings

1. The latest physical verification report labels four captures as having missing status icons. A read-only pixel comparison of all 14 retained PNGs contradicts those labels: the status-indicator regions in all captures are pixel-identical to the initial capture, in which the icons are visible. The sampled status-area background is uniformly `#303030`. Thus, icon absence is **not reproduced in the retained image evidence**; a transient event outside those captures cannot be ruled out.
2. There is no source-level code in the inspected app that hides the status bar or toggles its icon visibility. The offline Capacitor config requests a light status-bar style, dark background, and non-overlay WebView; `MainActivity` configures edge-to-edge insets but does not hide the bars. Theme switching changes the Web document only. The original observation therefore has no confirmed source root cause and does not justify speculative native changes.
3. The pickup value is visibly cut off at the right side of its single-line input in `02-home-settled.png` and `05-home-after-navigation.png`. The input shares a narrow flex row with a non-shrinking, no-wrap “Use Synthetic GPS” button. This is the best-supported layout contributor. The screenshots do not establish whether horizontal scrolling/caret movement reveals the rest of the value, nor record display font scaling or browser zoom; the usability impact is therefore only partially established.
4. The latest physical run successfully showed cancellation confirmation and the cancelled ride in Activity after force-stop/relaunch. That establishes UI-level ride persistence, not the physical device’s audit-event identity, exact event count, or event ledger contents after restart. The current offline API tests cover those audit semantics with deterministic test storage, but that is not direct device-storage evidence.
5. The previous UI/cancellation investigation predates the later remediation. Its then-current findings about missing cancellation audit fields and non-durable success responses must not be applied to the present source: the current implementation creates and persists a cancellation event, fails closed on write failure, and has regression coverage for identity, timestamp, duplicate rejection, and API reload.

## 2. Reference reports and preflight

All five supplied report digests and their checksum sidecars were rechecked. The full integrated report is present at the repository root and matches its supplied digest; this corrects the latest physical report’s older statement that the report was unavailable for a fresh local digest.

| Reference | SHA-256 | Sidecar |
|---|---|---|
| Full Integrated Rehearsal Verification and Readiness Report | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` | Match |
| Physical Android UI and Cancellation Audit Root-Cause Investigation | `3FE3C55C0FC406478A6654ACADA6D88EFD07044D576EE7B4240FA602391FDCF9` | Match |
| Navigation Scroll and Cancellation Audit Remediation Readiness | `0D6DBAFCA2DC1B0EBE07CB4FC31E63EE1AA07E87FEE079557B7720B37D8D7497` | Match |
| Protected APK Preservation and Corrected Synthetic Android Build Readiness | `BF204B0FDCC66300C93B8A2BE91CD11B89B8F0B4FFD4ED4E00387C0B5F99A087` | Match |
| Latest Controlled Physical Android Navigation and Cancellation Durability Verification | `32949BF870E422F8DE38757B55A713C7EFB24641FD2AE6E9F76AF2BD7F38E8FC` | Match |

Preflight results:

- Workspace is the repository above, branch `main`. The worktree already contains the prior authorized navigation/cancellation source changes and milestone reports. No source or test file was changed during this investigation; this report and its checksum sidecar are the only deliverables from this investigation.
- Approved synthetic `app-debug.apk`: 18,056,660 bytes; SHA-256 `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A`.
- Production/reference APK: 17,652,592 bytes; SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- Protected previous synthetic APK backup: 18,055,765 bytes; SHA-256 `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`; its checksum sidecar and backup manifest matched the earlier protected-backup ledger.
- Configuration fingerprints match the recorded preflight: `.env` `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8`; `.env.example` `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487`; `firebase-applet-config.json` `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0`; production `capacitor.config.ts` `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C`.
- Offline `MainActivity.java` and Capacitor config fingerprints remain `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE` and `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7`.
- PostgreSQL service `postgresql-x64-19` was recorded as `Running`, `Automatic`, PID `3768`; it was not modified. TCP port `5433` had no listener. Workspace and known temporary runner locks were absent; no integrated runner was identified in the preflight.
- No ADB command, physical-device or emulator action, test, build, database operation, live-service operation, or deployment occurred in this investigation.

## 3. Latest physical-session result matrix

Statuses below describe the latest controlled physical session only. In particular, results from earlier sessions are not used to mark driver or route-progress flows as passed here.

| Area | Status | Evidence and limits |
|---|---|---|
| Approved APK installation and package compatibility | **PASS** | One authorized update install returned `Success`, exit `0`; the installed synthetic package hash matched the approved APK. A separate signing-certificate fingerprint was not recorded. |
| Initial startup and relaunch | **PASS** | Both authorized launches returned `Status: ok`; the relaunch was cold after force-stop. |
| Navigation scroll reset | **PASS** | Home was scrolled, Activity opened at its heading/top, then Home returned to its booking controls at the top. Captures: `04-activity-after-navigation.png`, `05-home-after-navigation.png`. |
| Screen visibility and accessibility | **PARTIAL** | Navigation, cancellation message, and Activity row were visually present. Source and static regression assert polite live status and an assertive error region; a physical screen-reader/TalkBack audit was not recorded. |
| Cancellation confirmation | **PASS** | The app displayed “Ride OFF-00006 was cancelled and saved to synthetic Activity.” (`12-cancellation-result.png`). |
| Cancelled ride in Activity and simulated-payment wording | **PASS** | One `OFF-00006` row appeared as Cancelled and `SIMULATED · NOT PAID`; ride total moved from five to six (`13-activity-cancellation.png`). |
| Ride status persistence after process termination | **PASS** | After one data-preserving force-stop and cold relaunch, Activity again showed the cancelled ride and six-trip total (`15-activity-after-relaunch.png`). |
| Cancellation audit identity, timestamp, and duplicate prevention on device | **PARTIAL** | The UI displayed the row/time and persisted status, but did not expose a verifiable audit-event count or raw event record. Physical duplicate cancellation was not attempted. The deterministic offline regression covers the event ID, event type, actor, timestamp, duplicate `409`, and API reconstruction. |
| Audit-record count before/after restart | **NOT TESTED** | The visible five-to-six-to-six values are ride totals, not cancellation-event counts. No local-storage snapshot or raw API response was retained. |
| Status-bar icon visibility | **INCONCLUSIVE** | The report labels four captures as icon-absent, but raw pixel comparison finds the indicator regions identical to the known-visible initial screenshot. This does not rule out an event that was not captured. |
| Pickup-field value visibility | **FAIL — visual truncation observed** | The right end of the long value is not visible at rest in `02-home-settled.png` and `05-home-after-navigation.png`. Whether the user can reveal all characters by focusing/scrolling the input was not tested. |
| Offline map and destination confirmation | **PASS** | A destination was pinned and confirmed using the bundled offline map; no live map service was used. |
| Driver workflow and mode switching | **NOT TESTED** | No driver interaction was performed in this latest session. |
| Route-progress simulation | **NOT TESTED** | No driver acceptance, active route, pause/resume, or completion flow was performed in this latest session. |
| Final app shutdown and data preservation | **PASS** | The synthetic package was force-stopped, remained installed, and its data was not cleared. |
| Live backend, Firebase, GPS, maps, or payment | **NOT TESTED / OUT OF SCOPE** | No real account, live service, backend, or financial operation was used. |

## 4. Screenshot and diagnostic evidence

Retained evidence is outside the repository:

`C:\Users\tebak\.copilot\session-state\16049ca1-08f3-4fa1-83b1-676a7d92bb0f\files\controlled-physical-android-corrected-2026-12-28`

The retained screenshot set contains 14 PNGs: `01` through `10`, then `12` through `15`; the omitted images had been deleted in the prior authorized session because they contained sensitive synthetic fields. The five captures relevant to the visibility findings are:

| Capture | Recorded state | File timestamp (UTC) | Status-bar pixel result |
|---|---|---|---|
| `01-initial-launch.png` | Initial settled app reference | 2026-12-28 17:53:43Z | Visible baseline |
| `03-home-scrolled.png` | Home after long scroll; no lifecycle transition reported | 2026-12-28 17:54:17Z | Indicator regions exactly match baseline |
| `06-map-pin-target.png` | After selecting destination map-pin target in the same launch | 2026-12-28 17:55:17Z | Indicator regions exactly match baseline |
| `08-destination-confirmed.png` | After placing and confirming the destination pin in the same launch | 2026-12-28 17:55:46Z | Indicator regions exactly match baseline |
| `10-synthetic-requested.png` | After submitting a synthetic request in the same launch; not driver-accepted | 2026-12-28 17:56:11Z | Indicator regions exactly match baseline |

Pickup truncation is visible in `screenshots\02-home-settled.png` (2026-12-28 17:54:01Z) and `screenshots\05-home-after-navigation.png` (2026-12-28 17:55:03Z). Cancellation evidence is in `12-cancellation-result.png`, `13-activity-cancellation.png`, and `15-activity-after-relaunch.png`.

The saved `logs\` directory contains sanitized command/result summaries, not raw app logcat. The launch summary records a 110-line PID-filtered log result with zero fatal/JSON-error markers, but no per-screenshot status-bar visibility, appearance, theme, or lifecycle event timestamps. PNG timestamps can order the captures but cannot establish a native event at the moment an icon might have disappeared.

## 5. Status-icon investigation

### Direct image evidence

All 14 retained PNGs are 1080 x 2400. Using the initial screenshot as the baseline, a read-only comparison found:

- Pixels in the left indicator region `(x=150..249, y=25..99)` match the baseline exactly in every capture.
- Pixels in the right status-glyph region `(x=800..1079, y=0..116)` also match exactly in every capture.
- The sampled center of the top status area is `#303030` in every capture. The retained states show a consistent dark area and light status glyphs; it is not transparent or changing to a low-contrast color in the claimed failing captures.
- The clock area is the part that varies with time. The regions that contain the other status indicators do not change between the claimed failing and visible states.

The latest physical report labels `03`, `06`, `08`, and `10` as icon-absent, and labels `01`, `02`, `04`, `05`, `09`, `12`, `13`, and `15` as visible. That classification is contradicted by the retained PNG pixels. The evidence supports “not reproduced in retained screenshots,” not “the device never experienced an intermittent icon issue.”

### Source and history trace

- Offline [`MainActivity.java`](../android-offline/app/src/main/java/com/tarawaride/app/offline/MainActivity.java) (lines 12-36) calls `WindowCompat.setDecorFitsSystemWindows(..., false)`, applies system-bar/cutout insets as content padding, and returns inset-adjusted values. It contains no fullscreen, immersive, hide-bars, icon-appearance, or lifecycle visibility toggle.
- Offline [`capacitor.config.json`](../android-offline/capacitor.config.json) (lines 24-28) specifies `StatusBar.style = "LIGHT"`, `backgroundColor = "#451A03"`, and `overlaysWebView = false`. Production [`capacitor.config.ts`](../capacitor.config.ts) (lines 103-107) specifies a light style and `#1D3D84` background.
- A repository search found no runtime `StatusBar.hide`, `StatusBar.show`, style/background mutation, `WindowInsetsController.hide`, or fullscreen flag in the app/native source. The native activity's inspected source has only inset setup.
- [`ThemeContext.tsx`](../src/context/ThemeContext.tsx) (lines 22-48) toggles the HTML `dark` class, `documentElement.style.colorScheme`, and local preference; it does not call the native status-bar plugin. [`index.html`](../index.html) (lines 3, 26, 29) has viewport-fit, theme-color, and Apple-specific status-bar metadata, but the inspected app does not use these as runtime native bar commands.
- [`styles.xml`](../android-offline/app/src/main/res/values/styles.xml) (lines 5-18) and [`AndroidManifest.xml`](../android-offline/app/src/main/AndroidManifest.xml) (lines 9-17) select app/launch themes and declare `uiMode` among configuration changes; they do not declare a fullscreen flag or explicit light-status-icon toggle.
- History inspected read-only: `d22fec7` introduced native inset forwarding to CSS; `86790fc` replaced that path with native content padding and changed offline `overlaysWebView` from true to false. Neither change added a bar-hide operation. This supports that inset ownership and icon visibility are separate concerns.

### Finding

**No status-icon root cause is confirmed.** The previous image labels are not supported by the original retained image bytes. The dark sampled background and visible baseline glyphs are not evidence of low contrast in the claimed states. The difference between the configured status-bar background colors and the sampled `#303030` merits observation if a future native diagnostic is authorized, but it does not explain missing glyphs in these captures.

Possible transient Android/Capacitor lifecycle or system appearance behavior remains only a hypothesis. The current report does not include raw per-state logcat, `WindowInsetsController` visibility/appearance snapshots, or a synchronized screen recording. Do not edit the native activity, theme, or StatusBar configuration on this evidence.

## 6. Pickup-field investigation

### Observed behavior and source

In the two Home screenshots identified above, the pickup value is a single-line string whose trailing portion is outside the visible input viewport. No vertical cutoff is apparent: the field is 44 CSS pixels high (`h-11`) and text is vertically centered by normal input rendering. The observed issue is horizontal.

[`PassengerView.tsx`](../src/components/PassengerView.tsx) (lines 1965-1988) renders the pickup row as a `flex` row with a `flex-1` input and a sibling button whose classes include `whitespace-nowrap` and `shrink-0`. In offline mode, that button has the comparatively long “Use Synthetic GPS” label. The input is `w-full`, fixed-height, and single-line (`text-sm`); it has no explicit multiline/wrapping behavior. The destination row at lines 1992-2024 uses the same structure with its own non-shrinking map-pin button.

No input-specific clipping rule (`text-overflow`, fixed pixel width, or `overflow:hidden`) was found in the inspected app stylesheet. The source and screenshots therefore support a constrained available width plus normal single-line input viewport as the likely mechanism, not a confirmed vertical or WebView text-rendering defect. The screenshot does not record the focused caret position, whether horizontal input scrolling reveals the suffix, CSS viewport width, browser zoom, or Android font scale. Those unknowns prevent proving that the entire value is inaccessible rather than merely not simultaneously visible while unfocused.

This component is shared by production and the offline Android build. A responsive layout change here can affect production mobile/web as well as offline synthetic mobile. The longer offline action label makes the constrained pickup row most evident in the synthetic build; no global font-size change is justified.

### Smallest proposed correction

For narrow viewports only, place the pickup action below the input (or otherwise give the input the full row width) while preserving the existing side-by-side layout at wider breakpoints. Keep the 44 px control target and current readable font size. Verify that long values remain reachable by keyboard/touch and have a useful accessible name; do not apply global font scaling or truncate the underlying pickup value. The destination row should be checked for regression because it shares the same structure, but do not broaden the change unless a comparable defect is reproduced.

## 7. Cancellation reconciliation and audit boundary

The latest physical session establishes these user-visible facts: one requested synthetic ride was cancelled; the confirmation stated it was saved; Activity displayed one Cancelled row with `SIMULATED · NOT PAID`; after force-stop/relaunch, the row remained and the ride total remained six. The session did not inspect the local audit-event collection, attempt duplicate cancellation, compare event counts, or retain an API/storage dump.

The current source implements more than the older root-cause report described:

- [`offlineSyntheticApi.ts`](../src/lib/offlineSyntheticApi.ts) (lines 745-773) builds a stable `cancellation-${rideId}` event with `ride.cancelled`, ride identity, timestamp, and synthetic actor; it rejects a duplicate and rolls both ride and event state back if required persistent storage fails.
- The passenger rides response returns cancellation events with rides (lines 405-411). [`ActivityView.tsx`](../src/components/ActivityView.tsx) (lines 70-89 and 373-386) associates an event with its ride, displays event time when present, and includes the event ID in screen-reader-only text.
- [`offlineSyntheticWorkflow.test.mjs`](../tests/offlineSyntheticWorkflow.test.mjs) (lines 333-429) asserts event identity/type/status/time/actor, one ride and one event across passenger/driver histories, duplicate rejection, API reload, write-failure rollback/retry, and fail-closed memory fallback. The harness reconstructs the API over a deterministic `Map` storage implementation; it is not an Android WebView/localStorage capture.
- [`androidSyntheticLayout.test.mjs`](../tests/androidSyntheticLayout.test.mjs) (lines 91-107) checks the live-region and Activity time/event rendering contracts.

The 26/26 focused regression result is recorded in the verified remediation readiness report. It was not rerun here, as requested. The tests give strong code-level evidence for synthetic API durability, but they do not prove that the physical device's post-relaunch event collection had exactly one entry. The visible trip total is not an audit count.

## 8. Regression coverage and gaps

| Area | Existing coverage | Remaining gap |
|---|---|---|
| Native insets and status-bar configuration | Static layout assertions check inset plumbing and configured style/overlay values. | No runtime assertion or screenshot comparison of icon visibility/contrast across Android lifecycle, theme, dialog, navigation, or relaunch states. |
| Pickup input | Existing source checks cover other narrow synthetic controls; no visual input-value assertion was found. | No rendered narrow viewport test for long pickup strings, text scaling/zoom, caret reveal, or accessible input name. |
| Navigation scroll reset | Helper ordering and routing tests plus the latest physical scroll-to-Activity/Home observations. | Wider device/browser matrix is not represented by the single latest device run. |
| Cancellation visibility | Static live-region assertions and physical confirmation/Activity screenshots. | No physical screen-reader audit in the latest run. |
| Cancellation API/audit | Deterministic tests cover stable event identity/time, duplicate prevention, failure rollback, and reconstructed API state. | No direct device-local event count or raw event record before/after force-stop; test storage is not Android localStorage. |
| Driver and route progress | Existing earlier tests and reports may cover these flows. | Latest physical session did not retest driver, route progress, or active-trip cancellation; mark **NOT TESTED** for this session. |

## 9. Proposed remediation and validation plan

### A. Status bar: diagnostic-only next step

Do not implement a native correction yet. If a separate authorization is granted, collect synchronized raw screenshots plus read-only status-bar visibility and appearance values at initial launch, Home scroll, map pin, destination confirmation, request creation, Activity navigation, dark/light app theme, and relaunch. Record lifecycle timestamps and whether status-bar visibility, icon appearance, or window flags changed. First reproduce the actual missing-icon condition in raw evidence; only then propose the smallest native/config change. Preserve the existing inset owner and `overlaysWebView` setting unless evidence proves they are implicated.

### B. Pickup: narrowly scoped responsive UI change

After separate source-change authorization, make the pickup action/input responsive at narrow widths without changing the value, global font sizes, native status-bar code, scroll reset, cancellation behavior, or simulated-payment labels. Protect the pre-change component file and record its SHA-256 before editing. Add focused rendered coverage at narrow and wider widths with long values and keyboard/touch operation; assert no overlap, an accessible input name, and a way to inspect the full value. Include the destination row as a regression check only.

### C. Audit durability acceptance

Retain the existing API tests for exactly one event, stable identity, event/cancel timestamps, duplicate rejection, rollback on storage failure, and API reconstruction. For any future physical acceptance, use only a separately authorized synthetic diagnostic that can establish the exact event count and values after restart without inspecting production data. Do not infer this from ride-row totals.

### Physical acceptance criteria for a separately authorized future session

- Status glyphs are visible and legible in raw captures at every tested lifecycle/navigation/theme state, with the status bar itself visible and app content below safe insets.
- The full pickup value is inspectable at supported narrow widths and font settings; controls remain reachable and the input retains an accessible name.
- Navigation still returns to the top when changing menus.
- Synthetic cancellation still shows a visible live confirmation, preserves one cancelled ride row and the `SIMULATED · NOT PAID` label after restart, and retains exactly one event with the expected ID/time/actor.
- No driver/route behavior is claimed unless explicitly exercised; no real service or financial operation is used.

## 10. Recommendations

| Decision | Recommendation |
|---|---|
| Accept observed navigation scroll correction | **GO**, for the tested Home/Activity transitions only. |
| Accept cancellation visibility | **GO**, for the visible confirmation and Activity row observed. Physical screen-reader acceptance remains incomplete. |
| Accept synthetic cancellation ride persistence | **GO**, for UI-level cancelled-row persistence after one force-stop/relaunch. |
| Accept complete physical audit-record durability | **NO-GO** until event identity/count are established on the target synthetic storage after restart. Existing deterministic API regression is positive but is not physical ledger evidence. |
| Targeted status-bar remediation | **NO-GO** for source remediation; retained screenshots contradict the failure labels. **GO** to prepare a separately authorized diagnostic-only milestone. |
| Targeted pickup-field remediation | **GO** for a separately authorized narrow responsive-layout change; do not change fonts globally or alter native system-bar code. |
| Additional status-bar evidence collection | **GO** as a proposed diagnostic milestone; **not authorized/performed in this investigation**. Any physical/device capture requires separate authorization. |
| Future full integrated regression rehearsal | **NO-GO now**; no UI source change was made, and no new full rehearsal is authorized by this read-only investigation. |
| Future controlled backend/mobile integration | **NO-GO** pending separate authorization and completion of the UI/audit acceptance criteria. |

## 11. Protected-resource and scope verification

- No application or native Android source was changed. The only investigation deliverable is this report and its checksum sidecar.
- No tests, TypeScript checks, web/Gradle builds, or APK/AAB rebuilds were run.
- Both APK fingerprints and the protected previous APK backup match the preflight values above.
- Native status-bar implementation and offline Capacitor configuration fingerprints match the existing ledger.
- Firebase/configuration fingerprints match preflight; no credential values were viewed or changed.
- Original PostgreSQL service was not modified; port `5433` remained closed in preflight.
- No integrated rehearsal, ADB command, physical-device/emulator action, production database operation, live-service operation, financial transaction, or deployment occurred in this investigation.
- No runner lock or evidence directory was created by this investigation.

## 12. Limitations

- Raw app logcat and per-state native status-bar diagnostics were not retained, so screenshot metadata cannot explain a transient observation that may have occurred outside the captured pixels.
- Font scale, viewport CSS dimensions, browser zoom, and focused input caret/scroll state were not recorded for the pickup screenshots.
- The latest physical run verifies one ride row’s persistence, not the physical audit-event collection’s cardinality or exact contents.
- Driver and route-progress scenarios were not tested in the latest physical session.
- No source change, test, build, or physical follow-up was authorized or performed here.

**Overall readiness:** Navigation and UI-level synthetic cancellation persistence are accepted within the tested scope. The status-icon report remains **INCONCLUSIVE** and requires diagnostic evidence, not speculative code changes. The pickup field has a supported narrow-layout visibility issue and is a reasonable independent, narrowly scoped remediation candidate after separate source-change authorization. Complete device-level cancellation audit durability remains **NO-GO** pending direct synthetic event verification.
