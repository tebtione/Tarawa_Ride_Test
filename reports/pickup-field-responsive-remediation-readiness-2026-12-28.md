# Pickup-Field Responsive Remediation and Readiness Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Overall result:** **SOURCE FIX VALIDATED; ANDROID BUILD/DEVICE ACCEPTANCE NOT READY.** The pickup field now receives the full row on narrow layouts, has a localized accessible name, and passed focused offline browser, regression, TypeScript, and production-web checks. The offline web assets are staged and hash-matched, but the normal staging command failed at a protected-directory rename. No APK was rebuilt and no physical-device operation occurred.

## 1. Scope and preflight

This work continued the authorized pickup-field layout remediation. The worktree was already dirty from earlier authorized navigation, cancellation, and reporting milestones. Only `PassengerView.tsx` and `androidSyntheticLayout.test.mjs` were edited for this milestone; existing changes in other files and untracked reports were left intact.

| Item | Result |
|---|---|
| Workspace / branch | Expected repository; `main` |
| Source backups | Created before editing under `C:\Users\tebak\AppData\Local\TarawaRide\ProtectedBackups\2026-12-28\pickup-field-layout-source-backup-2026-12-28` |
| Original `PassengerView.tsx` | 174,204 bytes; SHA-256 `C23A25312A6C5A487F3361A31A18DAAB7C237BE6E541C5B47131DDE342F244C0` |
| Updated `PassengerView.tsx` | 174,341 bytes; SHA-256 `D17096C7625080FEAF0CCC41C0D270A76A8B199C77BD3A529805359A302CEE8F` |
| Original layout test | 5,853 bytes; SHA-256 `9F83DE63D1A33EA42815951EB6EF2F02AC4CFC4999A4903CB5D0678639E96C34` |
| Updated layout test | 7,309 bytes; SHA-256 `A05B4AD39870F4FFB99A3D12DB295077F7ECFE7B3EEF74BD30BC81C51BF0EB01` |
| Backup integrity | Both protected copies match their recorded original hashes; files are read-only. Backup ACL grants the current user read/execute only, with SYSTEM and Administrators full control. Manifest SHA-256: `CA9A4216A8E7FB1EEB88C8A184C08B3A0B14592B25DDB2A8EC0337F2E573840A`. |

The original hashes describe the protected pre-edit state for this milestone, not pristine Git `HEAD`; they already include prior authorized cancellation and navigation work.

## 2. Root cause and source correction

The physical screenshots `02-home-settled.png` and `05-home-after-navigation.png` show horizontal truncation of the pickup value, not vertical clipping. The input shared a single flex row with a fixed, non-shrinking, no-wrap “Use Synthetic GPS” button. In the local browser reproduction at 320 CSS pixels, this left the input only 78 pixels wide. The button consumed space even though the pickup value itself had not been truncated in application state.

In [`PassengerView.tsx`](../src/components/PassengerView.tsx#L1967):

- The pickup row stacks the input and action below the `xl` breakpoint and returns to a row at `xl`.
- The input wrapper can shrink safely and uses the available row width at `xl`.
- The GPS action fills the narrow row, then returns to its natural width at `xl`.
- The input now has the localized pickup placeholder as its accessible name. The existing value, editing/focus handlers, synthetic GPS handler, and destination field were preserved.

In [`androidSyntheticLayout.test.mjs`](../tests/androidSyntheticLayout.test.mjs#L62), a focused regression guard checks the responsive classes, accessible name, value binding/edit handler, offline GPS label, and unchanged destination markup. Its destination-section boundary uses a stable source comment rather than an arbitrary character count.

No global font or input-height change, native Android/status-bar change, cancellation change, or navigation-scroll change was made.

## 3. Browser validation

The local Vite page used the offline synthetic passenger and simulated-location configuration. No physical device, emulator, hardware GPS, backend, Firebase, live map, or payment flow was exercised. The temporary server at `127.0.0.1:4173` was stopped after testing; no listener or project Vite process remained.

Results:

- The responsive layout was checked at 13 widths: 320, 360, 375, 390, 412, 639, 640, 768, 1024, 1152, 1279, 1280, and 1440 pixels. Two long synthetic values across those widths passed 26 layout checks.
- A second set checked three selected/long pickup strings at 8 widths (320, 360, 390, 412, 640, 1024, 1280, and 1440): 24/24 preserved the full value and either displayed it at rest or allowed keyboard caret scrolling to the suffix.
- The affected “Utah County Synthetic GPS” value fits at rest even at 320 pixels. “South Tarawa Synthetic GPS” at 320 pixels and the longer “Bikenibeu / Bonriki Synthetic Community Hall Pickup” at narrow widths remain intact and can be inspected with input scrolling.
- Input width increased from 78 to 231 pixels at 320; it measured 271 at 360, 301 at 390, 323 at 412, 344 at 1024, 451 at 1279, 290 at 1280, and 356 at 1440. The horizontal arrangement returns at 1280 pixels.
- No pickup/destination overlap or page-width overflow was observed at normal root font sizing. Keyboard navigation reached the GPS action. Activating it set the synthetic pickup to “South Tarawa Synthetic GPS” and displayed the simulated-location notice.
- At 125% root font sizing, mobile checks at 320 and 412 pixels passed. At 1024 pixels, the existing global header text caused document overflow to 1047 pixels; the pickup controls did not overlap. This is recorded as an existing out-of-scope responsive limitation, not attributed to this fix.

These are browser layout results, not physical Android/WebView acceptance. The prior investigation found the status-icon report inconclusive: retained screenshots did not substantiate icon absence. This change does not address or alter that finding.

## 4. Focused checks and builds

| Check | Result |
|---|---|
| `node --check tests/androidSyntheticLayout.test.mjs` | PASS, exit 0 |
| `npm run lint` (`tsc --noEmit`) | PASS, exit 0 |
| Focused serial offline suites: `androidSyntheticLayout`, `offlineSyntheticWorkflow`, `offlineSyntheticPresentation`, `offlineAndroidIsolation`, `offlineAuthPolicy` | PASS, 30/30, exit 0 |
| `git diff --check` | PASS |
| `npm run build` | PASS, exit 0. Vite reported the existing large-chunk warning (main JS bundle about 1.35 MB, above 500 kB); no code-splitting change was made. |
| `npm run build:android-offline` | Vite offline-synthetic compilation and asset validation passed, but the command exited 1 when its staging script tried to rename the temporary directory to `assets\public` (`EPERM`, `sync-offline-android-assets.mjs:93`). |
| Offline staging output | The `public` target was verified absent after the failed automated attempt. Without changing the inherited ACL, the completed `dist` tree was copied into that new target. All 30 staged files match `dist` by relative path and SHA-256. Offline HTML/CSS contain local entrypoints and no remote font or Firebase endpoint references. |

The first focused test run was 29/30 because the new test sliced the unchanged destination JSX at an arbitrary 1,800-character boundary, before its “Pin on Map” text. The test selector was corrected to end at the destination-status comment; the complete rerun passed 30/30. No behavior test was skipped or weakened.

The staging failure is a real repeatability limitation: the assets directory has an inherited `Everyone — Deny DeleteSubdirectoriesAndFiles` ACE. That protection was not modified. The ACE is consistent with the rename `EPERM`; its precise Windows access-check cause was not further investigated. The verified direct copy makes the current assets available, but does not make the normal automated staging command repeatable. Resolve this through a separately approved staging/ACL decision before relying on another standard staging run.

## 5. Verified prior UI and audit status

This milestone did not repeat physical testing. The latest authorized physical report remains the source of the following scoped statuses:

| Behavior | Status |
|---|---|
| Home/Activity navigation returning to the top | PASS for the observed transitions |
| Visible cancellation confirmation and Activity row | PASS |
| Cancelled ride remaining visible after force-stop/relaunch | PASS for UI-level ride persistence |
| Exact physical cancellation-event identity/count after restart | NOT TESTED; ride totals are not audit-event counts |
| Status-bar icon absence | INCONCLUSIVE; retained pixel evidence contradicted the “missing” labels |
| Driver and route-progress workflows in that latest session | NOT TESTED |

The offline workflow regression suite covers deterministic cancellation event identity, duplicate rejection, reload, and fail-closed persistence behavior. It does not substitute for direct physical-device event-ledger evidence.

## 6. Protected-resource and scope verification

| Resource | Final observation |
|---|---|
| Current synthetic APK | 18,056,660 bytes; SHA-256 `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A`, unchanged |
| Production/reference APK | 17,652,592 bytes; SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`, unchanged |
| Protected previous synthetic APK | 18,055,765 bytes; SHA-256 `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`; its read-only sidecar matches |
| Offline `MainActivity.java` | SHA-256 `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE`, unchanged |
| Offline Capacitor config and staged config copy | SHA-256 `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7`, unchanged/matching |
| Production Capacitor config | SHA-256 `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C`, unchanged |
| `.env`, `.env.example`, Firebase applet config | SHA-256s `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8`, `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487`, and `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0`; unchanged |
| PostgreSQL / port 5433 | `postgresql-x64-19` remains Running/Auto, PID 3768; no listener on 5433 |
| Temporary staging/server state | No `.offline-public-*` staging directories; port 4173 has no listener |
| Prohibited operations | No APK/AAB build, ADB command, device/emulator operation, database access, integrated rehearsal, live service, real GPS/payment, or deployment occurred |

## 7. Recommendations and remaining limits

- **Pickup source correction and focused offline regression:** **GO** within the tested browser scope.
- **Repeatable standard offline asset staging:** **NO-GO** until the inherited delete-deny/staging incompatibility is resolved or an approved repeatable staging method is defined. The current 30-file output is complete and hash-matched.
- **Request authorization for one synthetic APK build:** **NO-GO under the current automated staging path.** A separate request may proceed after the staging limitation is reviewed; no APK build was performed here.
- **Physical Android acceptance of the pickup correction:** **NOT YET ACCEPTED.** It requires a separately authorized corrected APK build and controlled device retest. Browser measurements do not establish physical WebView/font-scale behavior.
- **Status-bar source remediation:** **NO-GO.** Keep it diagnostic-only until the missing-icon condition is reproduced in trustworthy synchronized evidence.
- **Complete physical cancellation audit durability:** **NO-GO** pending direct synthetic event identity/count verification after restart.
- **Full integrated rehearsal or production/backend/mobile integration:** **NO-GO**; neither was authorized or performed.

The main remaining technical limitation is the staging ACL conflict. The 125%-font 1024-pixel global-header overflow and unverified physical status-bar/audit behavior also remain open, outside this pickup layout correction.
