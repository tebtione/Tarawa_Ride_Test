# Physical Android UI and Cancellation Audit Root-Cause Investigation Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Scope:** Read-only source, history, reports, backup, host-fingerprint, screenshot, and sanitized-log investigation. No application source changes, build, ADB/device operation, emulator operation, integrated rehearsal, or live-service operation occurred.  
**Recommendation:** **GO to request narrowly scoped source-remediation authorization for navigation scroll restoration and cancellation visibility/audit durability. Do not change the native status-bar implementation until its intermittent icon behavior is reproduced and diagnosed under separate device authorization. NO-GO for another APK build or physical-device session under this investigation.**

## 1. Executive findings

1. **The main-tab scroll defect has a confirmed source-level cause.** Home, Activity, and Account replace content inside the same document. Their navigation handlers update React state without resetting the root document's scroll position. The header remains sticky, so the new screen can appear partway down the document, with its first content partly hidden behind the header. The latest sanitized Activity/Home captures show this behavior. The previous native-inset correction did not add main-tab scroll restoration; this defect is independent of the native inset calculation.
2. **The system-bar inset correction appears to have fixed content overlap in the states shown, but intermittent status-icon visibility remains unverified.** The previous device report described icons absent in map/pin and post-completion states. In the available sanitized captures, icons are visible in the map/pin and completed-trip captures, but absent in the receipt-modal and after-cancellation captures. Current source contains no explicit status-bar hide, fullscreen, or immersive-mode call. This evidence does not establish a source root cause or show that the inset correction caused the icon changes.
3. **The cancellation operation updates one ride record; it does not create an append-only cancellation event.** The offline API allows cancellation while requested, accepted, or arriving, updates the existing ride to `cancelled`, persists the ride collection, and returns it. The passenger history endpoint returns all passenger rides, and Activity renders the ride's current status. The API does not write `cancelledAt` or a separate audit event; Activity displays `createdAt` for every status. The latest device report's claim that no new Activity row appeared is not independently demonstrated by the retained sanitized captures, which have no Activity-after-cancellation image or API/storage trace.
4. **Cancellation confirmation can be obscured by the confirmed scroll defect.** The client sets `Ride request cancelled.` after a successful response, but the message is rendered inline in the booking content. The handler neither scrolls to it nor moves focus to it. When cancellation removes the active-trip panel while the root document retains its prior offset, the message need not be visible.
5. **Cancellation durability is not fail-closed on browser-storage write failure.** The offline API catches and ignores `storage.setItem` exceptions, then continues to return a success response. The actual device session did not capture a storage error, so this is a confirmed design weakness but not a proven cause of that run's missing history row.

The smallest proposed source scope is a centralized top-level navigation action that returns the document to the top, plus an accessible cancellation status and a persisted cancellation timestamp on the existing ride row. Cancellation rules, payment fields, driver earnings, production services, and native permissions must remain unchanged. The system-bar icon issue should remain a diagnostic item until it is reproducible with unredacted, sanitized evidence and system-bar visibility observations.

## 2. Reference verification and preflight

All four requested reference report hashes matched, and their sidecar contents matched the same expected hashes:

| Reference | SHA-256 | Verification |
|---|---|---|
| `FULL_INTEGRATED_REHEARSAL_VERIFICATION_AND_READINESS_REPORT.md` | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` | Match |
| `CONTROLLED_PHYSICAL_ANDROID_SYNTHETIC_TESTING_AND_READINESS_REPORT.md` | `1388860BBCEE8115D4AEA3E0DD0BF2C69D88D95B4E9808564E02F7D5F3228813` | Match |
| `reports/synthetic-android-defect-remediation-readiness.md` | `978783306492D0D6A9DC9D96BFA2AF24CB049FD4133E6C01258881132FAEDB05` | Match |
| `reports/controlled-physical-android-synthetic-retest-2026-12-28.md` | `DD8E2E9CBCC4F4CDB664ACD56E9CCE146611446F4AF0F9F04E3CB433105DEB24` | Match |

The latest physical-device report was read in full. Its listed sanitized screenshots and diagnostic files were inspected. The latest report's APK hash was independently checked against the host artifact:

- Offline synthetic APK: `android-offline\app\build\outputs\apk\debug\app-debug.apk`, 18,055,765 bytes, SHA-256 `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4` — **match**.
- Previous offline APK retained in `protected-backups\2026-12-28-synthetic-android-remediation\previous-app-debug.apk`, SHA-256 `28D01C01576A19BEA728F93B33350AEF94985953889FC160D249DF38B0F9E6FD` — **match**.
- Production/reference APK: `android\app\build\outputs\apk\debug\app-debug.apk`, 17,652,592 bytes, SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56` — **match** to the latest report's original-app baseline.

Host and protected-resource checks:

| Check | Result |
|---|---|
| Workspace / branch | Expected repository, `main` |
| Tracked source diff | None |
| Existing untracked files before this investigation | The latest physical-retest report and its checksum sidecar |
| PostgreSQL `postgresql-x64-19` | `Running`, `Automatic`, PID `3768`; consistent with the latest report |
| Port `5433` | No listener |
| Workspace `runner.lock` | Absent |
| `%TEMP%\TarawaRideRegression.lock` | Absent |
| Matching integrated/rehearsal process | None detected (the read-only inspector excluded itself) |
| `.env` fingerprint | `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8` — matches latest report |
| `.env.example` fingerprint | `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487` — matches latest report |
| `firebase-applet-config.json` fingerprint | `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0` — matches latest report |
| Production `capacitor.config.ts` fingerprint | `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C` — matches latest report |

The read-only protected source backup is available at:

`C:\Users\tebak\.copilot\session-state\16049ca1-08f3-4fa1-83b1-676a7d92bb0f\files\offline-synthetic-remediation-backup-2026-12-28`

Its files are marked read-only. The backup includes the prior `MainActivity.java`, offline Capacitor configs, `ActivityView.tsx`, `DriverView.tsx`, and the focused Android/offline tests. Verified original hashes include `MainActivity.java` `951A2836B69D7CACB145D70D0BDD9FBE25E8CECFC224C3CA20031292D2526B0A`, `ActivityView.tsx` `9D1E85CDE5F0D96B0EE80E0FA01B3358F51CCEB4B35401900C88C179F9BEC99B`, and `offlineSyntheticWorkflow.test.mjs` `CF11F06D3BCAF903EA591AA43A3D9B6D4BEDA4D87B07EDEF8BD829FA0A1A981E`. The backup does **not** contain the current `App.tsx`, `index.css`, or `offlineSyntheticApi.ts`; create fresh protected copies of any of those before a future authorized edit.

The device itself was **not** rechecked. No ADB command, physical-device operation, emulator operation, build, source edit, integrated rehearsal, live service, or financial action occurred in this investigation. Device status remains as reported in the latest retest; this report does not claim a new device verification.

## 3. Reconciled physical-device retest results

The integrated baseline remains the previously reported 360/360 pass. The previous focused offline Android regression is reported as 43/43 pass in the defect-remediation report; neither suite was rerun for this read-only investigation.

| Area | Initial physical test (Dec 25-26) | Latest physical retest (Dec 28) | Reconciled status |
|---|---|---|---|
| Startup and stability | Cold start passed; prior PID-filtered log review was inconclusive | One launch; responsive; no blank screen, fatal crash, JSON error, or unexpected auth request; sanitized PID log summary has 35 lines and zero fatal/JSON/location-prompt markers | **PASS** for observed startup; historical empty log capture remains **INCONCLUSIVE** |
| Status-bar overlap by app content | Development banner overlapped native status icons | Latest report says content did not overlap the status region; the `00` startup capture shows the inset banner below the status bar | Initial **FAIL**, latest observed content layout **PASS** |
| Native system-bar inset | Initial failure | Offline Activity now pads the native content view for system-bar/cutout insets; latest captures show content below the bar | **PASS** in captured states; not a full device-state or cutout matrix |
| Status-icon visibility | Initial overlap was reported | Icons visible in sanitized `00`, `16`, `39`, `42`, `43`, `44`, and `55`; no icons visible in `45-new-trip-receipt.png` and `58-home-after-cancellation.png` | **PARTIAL / INCONCLUSIVE**; latest report's broader “map/pin and post-completion” phrasing is not corroborated by the supplied map/pin (`16`) or completed (`43`) captures |
| Text/control fit | Pickup and long vehicle text clipped/ellipsized | Earlier correction added wrapping/narrow-width checks; latest retest did not record a repeat of that specific failure, but it did record content occlusion during scroll restoration | **PARTIAL**; label-fit retest not sufficiently documented |
| Scroll and content clipping | No retained-tab-scroll result recorded | Activity/Home content remained at an old document offset; top content is visibly clipped or starts partway beneath the sticky header in `39-activity-during-paused-trip.png`, `40-home-after-navigation.png`, and `44-completed-activity.png` | **FAIL** |
| Home, Activity, Account navigation | Passed | Passed; the latest report records all three tabs working | **PASS** for navigation, **FAIL** for content positioning after navigation |
| Passenger/driver mode navigation | Passenger and Driver mode switching passed in the initial session | Both modes opened in the latest session | **PASS** |
| Route progress and heartbeat | Initial Betio ride completed end-to-end | Progress decreased across observations; pause held at 0.20 km for at least 10 seconds; Activity navigation retained paused position; resume reached 0.00 km | **PASS** |
| Driver acceptance, approach, arrival, PIN gate | Initial synthetic ride accepted, approached, arrived, rejected an invalid PIN, and started with the correct synthetic PIN | Request appeared, was accepted, reached pickup, and passed the PIN gate | **PASS** for exercised synthetic path; test PIN omitted |
| Ride completion | Initial synthetic ride completed | Latest ride completed and appeared in Activity as Completed | **PASS** |
| Simulated receipt/payment wording | Initial receipt stated simulated/not paid; no real payment | Receipt stated no payment and no driver wallet credit; fare was simulated; tip remained zero | **PASS** |
| Payment-history consistency | Initial Activity showed completed and earlier cancelled synthetic rows as `SIMULATED · NOT PAID` | Latest Activity captures show simulated rows with `SIMULATED · NOT PAID`; no post-cancellation Activity screenshot was retained | **PARTIAL**; displayed existing rows are consistent, latest cancel row is unverified |
| Requested-state cancellation | Earlier request `OFF-00001` was canceled and appeared in the initial Activity history | Latest cancel control returned to booking and cleared the active search; report says there was no visible confirmation or new Activity entry | UI transition **PASS**; visible confirmation **FAIL/PARTIAL**; record persistence **INCONCLUSIVE** |
| Cancellation after acceptance/arrival/in-progress | No device cancellation at these stages | Not tested on device; previous source tests allow requested/accepted/arriving and reject in-progress | Device **NOT TESTED**; source transition tests **PASS** |
| App shutdown and cleanup | Only synthetic package force-stopped; original app/data preserved | Synthetic package force-stopped once, process exited, package left installed, no app data cleared | **PASS** as reported; not re-executed |
| Protected resources | Original app/package and offline isolation preserved | Original APK, offline APK, config fingerprints, PostgreSQL service, and closed port 5433 reported unchanged; current host hashes/status match | **PASS** for host artifacts checked here; device state not rechecked |

### Evidence inspected

The sanitized screenshot directory is:

`C:\Users\tebak\.copilot\session-state\16049ca1-08f3-4fa1-83b1-676a7d92bb0f\files\controlled-physical-android-retest-2026-12-28\sanitized-screenshots`

Key captures:

- `00-startup.png`: status icons and development banner are visibly separated.
- `16-destination-pin-map.png`: status icons are visible; no content overlaps the native status area.
- `39-activity-during-paused-trip.png` and `44-completed-activity.png`: Activity content begins partway through the page, consistent with retained root scroll.
- `40-home-after-navigation.png`: Home content is also not at its top after navigation.
- `43-trip-completed.png`: status icons are visible during the completed-trip state.
- `45-new-trip-receipt.png`: receipt content is readable and clearly simulated; status icons are absent from this capture.
- `55-cancellation-controls.png`: pending request and cancellation control are visible; status icons are visible.
- `58-home-after-cancellation.png`: returns to booking, but no cancellation confirmation is visible in the capture; status icons are absent.

Sanitized diagnostic files inspected:

- `...\logs\app-diagnostics-summary.txt`
- `...\logs\startup-diagnostics-sanitized.log`

The diagnostic summary reports no fatal or JSON errors and no location-permission request markers. The startup log contains nonfatal WebView/Cordova/Bluetooth warnings and a skipped-frame warning; none identifies status-bar visibility, cancellation persistence, or a cancellation audit event. There is no retained API response, local-storage snapshot, or Activity-after-cancellation screenshot. Those absences prevent a conclusive diagnosis of the particular missing Activity row.

## 4. UI visibility and native system-bar investigation

### Current implementation

- Offline `MainActivity` sets edge-to-edge mode, applies status/navigation/cutout insets as padding to `android.R.id.content`, and returns an inset-adjusted `WindowInsetsCompat` to descendants (`android-offline/app/src/main/java/com/tarawaride/app/offline/MainActivity.java`, lines 13-35).
- Offline Capacitor config sets `StatusBar.style` to `LIGHT`, a dark background, and `overlaysWebView: false` (`android-offline/capacitor.config.json`, lines 24-28; staged copy has the same config).
- CSS defines app-safe-area variables and scroll-padding (`src/index.css`, lines 11-21); `.safe-area-top` and `.safe-area-sticky` use those variables (lines 57-63).
- The development banner uses `.safe-area-top`; the sticky header uses `.safe-area-sticky` in the offline build (`src/App.tsx`, lines 811-812 and 1402-1405).
- The document viewport uses `viewport-fit=cover` (`index.html`, line 5). The mobile navigation is fixed at the bottom (`src/App.tsx`, lines 1173-1177).

### History comparison and conclusion

Commit `d22fec7` initially forwarded native top/bottom inset values into CSS and added focus/visual-viewport scrolling support. Commit `86790fc` replaced that injection with padding on the native content view, inset the values delivered to child views, and changed offline `overlaysWebView` from `true` to `false`. Neither change added or removed a call that hides the status bar. The current native file has no `FLAG_FULLSCREEN`, immersive-mode, or `WindowInsetsController.hide()` use; searches of current app/native sources found no explicit `StatusBar.hide()` or status-bar visibility toggle.

The initial physical overlap is consistent with the earlier split inset ownership. The latest captures show content below the status bar, so the revised native inset path appears effective for the overlap defect in the states captured. The missing icon glyphs are a different observation: the status-bar area remains present, but icons are absent only in two supplied sanitized captures. Neighboring and related state captures show them. The screenshots and sanitized logs cannot distinguish a transient Android/Capacitor system-bar state from a capture/sanitization artifact. **No source-level root cause for icon disappearance is confirmed; it is not justified to change `MainActivity`, CSS, or StatusBar style based on the present evidence.**

### Proposed follow-up

Do not modify the inset owner or icon style in the source-remediation patch. If separately authorized physical verification is later approved, capture the same states before/after opening and closing the receipt, after cancellation, and after Home/Activity navigation. Record sanitized screenshots plus read-only system-bar visibility/style observations. Acceptance requires status icons to remain visible and legible in every state, app content to remain below the bar/cutout, and the bottom navigation to remain reachable. No permission, connectivity, or system configuration changes should be involved.

## 5. Scrolling root cause

### Confirmed behavior and source cause

The top-level view is a normal document-flow page: the root is `min-h-screen flex flex-col`, `<main>` is `flex-1`, and the active menu's content is conditionally replaced inside that same `<main>` (`src/App.tsx`, lines 790-791, 975, and 991-1135). There is no root fixed-height/`overflow` scroll container that isolates each menu's scroll position. The page uses a sticky header and fixed bottom navigation.

`handleNavigateMenu` only calls `setActiveMenu` and resets Account's subview; it does not reset scroll (`src/App.tsx`, lines 745-749). The Passenger-to-Activity and Activity-to-Home callbacks also set menu state directly (`src/App.tsx`, lines 1093-1098 and 1131-1135). The only top-level `window.scrollTo(0, ...)` calls found are for opening/closing legal pages (lines 1313-1327). Thus the root document's `scrollY` survives main-menu changes. When the content is replaced, the sticky header remains pinned while the new content still begins at its original document coordinates; its top portion is outside the viewport and may appear cut off behind the header.

The `html` `scroll-padding-block-start` rule and `keepFocusedControlVisible` listener address anchor/focused-control visibility; they do not reset scroll when the active menu changes. The screenshot evidence matches the source mechanism. The native inset correction changes the viewport's safe bounds but does not change `handleNavigateMenu` or browser root scroll position. **The current root cause is CSS/document scrolling combined with navigation state changes, not a native WebView height or inset defect.** The defect is present in current source independently of the inset change; there is no before/after physical capture proving when it first appeared.

### Smallest proposed correction

Centralize all top-level menu changes through one navigation function. When the top-level menu actually changes, reset the root document to the top using non-smooth navigation; preserve the selected Home role and Activity subtab unless the existing behavior explicitly resets them. Route the mobile/desktop tabs and the in-content Activity/Home links through that same function. Do not globally disable browser scroll restoration or create nested scroll containers for this fix.

This correction should improve both ordinary web and offline Android navigation without changing the native inset policy. Verify at narrow and desktop widths, after scrolling deeply in Passenger, Driver, Activity, and Account. Each tab change must reveal its heading/top content below the sticky header, while the fixed bottom navigation remains accessible and content remains reachable at the bottom.

## 6. Cancellation audit investigation

### Existing behavior and rules

1. The passenger button is rendered only for `activeRide.status === 'requested'` (`src/components/PassengerView.tsx`, lines 1879-1886).
2. `handleCancelRide` posts to `/api/rides/{id}/cancel`. On success it clears `activeRide`, replaces the matching item in `myRides` with the returned ride, sets `Ride request cancelled.`, and refreshes rewards (`src/components/PassengerView.tsx`, lines 1122-1136).
3. The offline synthetic API is selected by `AuthContext.authFetch` in offline mode and uses one shared API instance backed by `window.localStorage` (`src/context/AuthContext.tsx`, lines 86-92 and 135-151; `src/lib/offlineSyntheticApi.ts`, lines 245-267).
4. `advanceSyntheticRide` permits `requested`, `accepted`, and `arriving` to transition to `cancelled`, and rejects cancellation from `in_progress` (`src/lib/offlineSyntheticApi.ts`, lines 105-129). The cancel endpoint checks the synthetic passenger owner, replaces the existing ride at its current array index, calls `persist()`, and returns the ride (`lines 708-714`).
5. `/api/passenger/rides` returns all rides for the synthetic passenger without filtering out cancelled rides (`src/lib/offlineSyntheticApi.ts`, lines 377-379). `ActivityView` reloads that endpoint on mount and renders each returned ride with its current status (`src/components/ActivityView.tsx`, lines 77-89 and 347-365). Therefore, when cancellation and persistence succeed, the intended history representation is one existing ride row whose status becomes Cancelled; the API does not add a second row.
6. Cancellation does not set `cancelledAt` or create a separate immutable lifecycle/audit record. The `RideRecord` type has `createdAt` and `completedAt`, but no cancellation timestamp (`src/types/domain.ts`, lines 138-166). Activity displays `createdAt` for all statuses (`src/components/ActivityView.tsx`, lines 363-370), so a cancelled row's displayed time is its request-creation time, not its cancellation time.
7. `persist()` catches and ignores storage write errors (`src/lib/offlineSyntheticApi.ts`, lines 263-268). The cancel handler still returns a success response after that call. A localStorage quota/security failure can therefore leave in-memory state marked cancelled while a later reload restores the prior state. No storage failure was observed or logged in the physical run, so this is a risk, not the proven cause of that run's missing row.
8. The passenger success message is rendered in the booking form as an inline alert (`src/components/PassengerView.tsx`, lines 2631-2641). Cancellation changes the panel from the active-request UI to booking but does not scroll to or focus that message. The root scroll is also not reset. This explains how the message may be present in React state yet not visible in the current viewport.
9. Driver workspace refreshes every 10 seconds while online or on an active trip and clears the interval on effect cleanup (`src/components/DriverView.tsx`, lines 431-448). Synthetic location/route timers also return cleanup functions (`lines 503-545 and 561-594`). The latest physical cancellation was at requested state, before driver acceptance; it did not exercise cleanup of an accepted/arriving driver trip. In offline mode, state is shared through the local API and the Driver view observes it on its next workspace load; no separate cancellation audit/event stream is generated.

### Finding classification

- **Missing ride row in the latest test:** reported, but not confirmed by retained evidence. There is no Activity-after-cancel screenshot, endpoint response, local-storage value, or state dump. If the request succeeded and storage worked, source code says the existing ride should remain in the passenger list with status `cancelled`.
- **Duplicate records:** no evidence; the cancel endpoint replaces the existing array entry instead of appending one.
- **Incorrect audit timestamp:** confirmed design gap; only `createdAt` exists and is displayed, with no `cancelledAt`.
- **Inconsistent status:** source transition tests and endpoint logic set `cancelled`; the latest physical record's status was not captured.
- **Misleading confirmation:** the string `Ride request cancelled.` is set after an HTTP-success response, but is not guaranteed to be in the viewport or read by assistive technology at the moment of state change. The device report's lack of visible confirmation is consistent with the scroll defect.
- **Persistence failure:** possible because storage exceptions are swallowed; not established for this test session.
- **Financial/payment effect:** the cancellation path does not change `paymentStatus`, driver balance, or payment receipt. Existing synthetic payment labels are `SIMULATED · NOT PAID`; no real payment was made.
- **Production audit requirements:** not represented by this browser-local synthetic API. A `localStorage` record or timestamp is test evidence only, not an authoritative production audit trail.

### Smallest proposed correction

For the offline synthetic workflow only, retain the single ride row, set a deterministic `cancelledAt` when the transition succeeds, and display cancellation status/time in Activity. Ensure cancellation success is not reported unless its local persistence succeeds; if the storage write fails, return a failure and leave the in-memory state consistent rather than presenting a durable success. Put the success confirmation in a stable, accessible live region that is visible after the active panel closes and is not dependent on the old scroll offset. Do not change which states may be cancelled, payment status, driver earnings, production APIs, or settlement rules.

This proposal is deliberately limited to the offline synthetic API/UI. It does not claim to satisfy production audit retention or tamper resistance.

## 7. Why the 43 focused tests did not detect the device findings

The prior 43/43 result is valid for its stated scope, but the relevant tests do not exercise the observed physical behaviors:

- `tests/androidSyntheticLayout.test.mjs` uses source/configuration regular expressions to assert inset plumbing, CSS declarations, and focus/visual-viewport handlers. It does not render a WebView, switch tabs at a nonzero `scrollY`, inspect Android system icon visibility, or validate screenshots.
- `tests/offlineSyntheticWorkflow.test.mjs` verifies cancellation transitions and rejection after `in_progress`, including simulated payment status. Its `createTestApi()` uses an in-memory `Map` storage implementation that always accepts writes. The cancellation cases assert the returned `cancelled` state, but do not reconstruct an API instance over the stored bytes, assert the passenger Activity row after cancellation, verify one row/no duplicate, or inject a failing storage write.
- `tests/offlineSyntheticPresentation.test.mjs` checks receipt wording and the synthetic route-heartbeat helper; it does not test tab scrolling, cancellation feedback placement, or Activity cancellation history.
- The production-like physical Android environment adds Android 15 edge-to-edge/system-bar behavior, WebView viewport/inset behavior, fixed navigation, and actual document scroll restoration. Static source assertions and an API handler with reliable test storage cannot reproduce those device conditions.

No assertions were removed or weakened. No tests were run during this investigation.

## 8. Proposed remediation and validation plan

| Priority / item | Proposed change (not implemented) | Focused regression acceptance | Physical-device acceptance |
|---|---|---|---|
| P1 - main-tab scroll | Centralize all Home/Activity/Account navigation and reset document scroll to top only when the top-level view changes | Browser/UI test: deeply scroll each view, navigate through mobile tabs, desktop tabs, Passenger-to-Activity, and Activity-to-Home; assert top heading is below the sticky header, expected role/subtab remains selected, and bottom content/nav remain reachable | After separate authorization, repeat on approved offline APK at supported narrow and default text size; no header/content occlusion after each navigation |
| P1 - cancellation durability and audit | Add `cancelledAt` to the same ride record, render status/time in Activity, and make the cancellation result contingent on a successful storage write | API tests with injected deterministic clock/storage: status and timestamp set once; one history row on repeated GET/reinitialized API; unchanged `paymentStatus` and driver balance; wrong-owner/invalid-state rejection; storage-write failure does not return success or leave success-shaped state | Approved synthetic requested-state cancellation shows a visible accessible confirmation and exactly one cancelled Activity row with a cancellation time after navigation and app reload; no real service or money |
| P1 - confirmation visibility | Move success text to a stable live region or focus/scroll it into view after the active panel closes; keep failure feedback distinct | Render/UI test asserts accessible status appears in viewport after the button action and that the message is not lost when the booking panel replaces the active-request panel | Sanitized capture after cancellation shows confirmation without extra scrolling; screen reader announcement if tested |
| P2 - status-icon inconsistency | No code change until reproduced; if reproducible, diagnose status-bar visibility/style lifecycle separately from content insets | Add no source-only test as a substitute for OS behavior; retain source-level assertion that production/offline configs remain separated | With separate authorization, icons remain visible/legible in startup, map/pin, route, completed, receipt, cancellation, and tab-navigation states; content remains below system bars/cutout |

### Recommended focused validation sequence after separate source authorization

1. Add the scroll/cancellation tests above without changing existing security or payment assertions.
2. Run `npm run lint`.
3. Run focused Node tests: `node --import tsx --test tests/androidSyntheticLayout.test.mjs tests/offlineSyntheticWorkflow.test.mjs tests/offlineSyntheticPresentation.test.mjs tests/offlineAndroidIsolation.test.mjs`.
4. Run a deterministic browser/UI viewport test for navigation scroll restoration and the cancellation live region; cover mobile and desktop breakpoints and a keyboard-resize case without relying on longer timeouts.
5. Review the complete source diff and confirm offline/production config separation, no new network/GPS permission, no payment or cancellation-rule change, and no new runner-lock behavior.
6. Only with separate build authorization, run the production and offline web builds and validate staged offline assets. Do not run a PostgreSQL rehearsal.
7. Only with separate physical-device authorization, test one approved synthetic APK and use the acceptance criteria above. No install or device action is authorized by this report.

Rollback should be limited to reverting the specific authorized source patch if the focused regressions fail. Preserve the existing protected backups and both APK baselines; do not overwrite or rebuild either APK as part of this investigation.

## 9. Remaining limitations and readiness decision

- The sanitized evidence does not establish why status-bar icons are missing in two captures; no unredacted/raw screenshot review or device query was performed.
- The actual cancellation response status, returned ride object, localStorage write outcome, and post-cancel Activity list are unavailable.
- Accepted/arriving cancellation and cancellation timer cleanup were not exercised on the device. Source tests cover transition rules, not physical synchronization.
- No APK rebuild, application source change, test execution, integrated rehearsal, ADB command, physical-device operation, emulator operation, live-service call, or financial action occurred during this investigation.
- The current device state was not rechecked; latest retest report evidence remains the device-state reference.

**GO to request narrowly scoped source-remediation authorization** for the confirmed main-tab scroll defect and the cancellation confirmation/audit durability gaps described above. Keep the requested/accepted/arriving versus in-progress cancellation policy and payment safeguards unchanged. Treat status-icon visibility as **INCONCLUSIVE** and do not alter native insets or status-bar style until a separately authorized diagnostic reproduces the condition. This is not authorization to modify source, build an APK, run an integrated rehearsal, or interact with a device.
