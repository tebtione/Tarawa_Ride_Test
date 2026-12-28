# Offline Synthetic Cancellation Audit Diagnostics Readiness Report

**Date:** 2026-12-28  
**Scope:** Read-only inspection of persisted cancellation evidence, offline-synthetic diagnostic UI, focused offline validation, and one authorized offline asset-staging run.  
**Result:** **PASS for offline-synthetic diagnostic readiness. NO-GO for APK rebuild or physical-device verification under the current authorization.**

## 1. Executive summary

A read-only diagnostic now inspects the raw serialized synthetic browser state rather than relying on the normalized API response, which can discard malformed stored audit entries. The diagnostic reports persisted event counts and per-cancelled-ride verification, distinguishes missing, invalid, duplicate, and unavailable evidence, and exposes only validated synthetic identifiers, timestamps, status, and actor role. It never displays raw actor UIDs or arbitrary malformed values and performs no storage writes or network requests.

The UI is compiled into the offline-synthetic web build only. The production web bundle did not contain the diagnostic labels or reader symbol; the offline bundle contained the user-visible diagnostics. TypeScript validation, five focused diagnostic tests, 50 focused offline/staging regressions, production and offline web builds, and the single authorized staging run all passed.

No APK/AAB was rebuilt. No ADB command, physical-device or emulator action, integrated PostgreSQL rehearsal, database change, live-service operation, or financial operation occurred. The current offline APK still predates this diagnostic and therefore does not contain it.

## 2. Preflight and preserved state

- Workspace: `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`; branch: `main`.
- The workspace already contained 33 status entries before this work. The two edited existing files were already dirty; their pre-edit contents were captured in the protected backup below. Two new implementation/test files were added. Existing unrelated changes and milestone reports were not reverted or edited.
- The protected source backup and both manifests were rehashed and matched their recorded SHA-256 values before final validation:
  - Backup directory: `C:\Users\tebak\AppData\Local\TarawaRide\ProtectedBackups\2026-12-28\synthetic-cancellation-audit-diagnostic-51934e0b20dd463c9bf6dee30d8d3efb`
  - Pre-edit `offlineSyntheticApi.ts`: `AF12C7B6D356E802E3850EBA7781682ED3DCC70E106C3AF6320591D36913B22B`
  - Pre-edit `ActivityView.tsx`: `AB4294FE2A38BF5FDDA446E064B725F84A8F3015BA9862BE945A41215B25A322`
  - Backup manifest: `11BD691945456E6D8A00E95F9BC66D1E47FCA7EEE86CAB61955A12C5E7C341B4`
  - ACL manifest: `4CBBA45D69F02BB5CD1E9940CCA5DB19C8854E3A9D1F207A93C2EF9AD965AC53`
  - The backup root ACL grants SYSTEM, Administrators, and the current user; it has no Everyone ACE. Source backup files are read-only.
- A separate empty directory from an unsuccessful initial backup setup remains at `C:\Users\tebak\AppData\Local\TarawaRide\ProtectedBackups\2026-12-28\synthetic-cancellation-audit-diagnostic-06d92a783bde443c86c87bc171899b98`. It was verified to contain zero entries and has a restrictive ACL. Removal previously returned access denied; it was not altered. The complete protected backup above is intact.
- Existing staging backup was reverified before staging: 34/34 source and staged-asset entries matched its manifest; the manifest SHA-256 is `D517747B7AFF0229805DD67A6BD704C8390B248090379F3966881E8213BE4364`. Its 42 captured ACL entries matched the pre-staging workspace, and the protected backup root had no Everyone ACE.
- PostgreSQL service `postgresql-x64-19` remained `Running`, `Auto`, PID `3768`; port `5433` had no listener.
- Offline synthetic APK: 18,056,660 bytes, SHA-256 `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A` — unchanged.
- Production/reference APK: 17,652,592 bytes, SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56` — unchanged.
- Protected previous synthetic APK: 18,055,765 bytes, SHA-256 `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4` — unchanged.
- Firebase applet config, `.env`, offline Capacitor config, production Capacitor config, and the offline status-bar `MainActivity.java` matched their recorded fingerprints. In particular, the offline status-bar source at `android-offline/app/src/main/java/com/tarawaride/app/offline/MainActivity.java` matched `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE`.

## 3. Evidence gap and root cause

The existing Activity and synthetic API expose normalized cancellation events, including event identity and time. However, the API's state-loading normalization filters malformed event entries. An API-only diagnostic consequently cannot tell a genuinely empty event collection from malformed raw entries that were discarded while loading, nor can it establish that an event is present in persisted storage after reconstruction.

The new reader inspects the stored JSON directly under the existing offline-synthetic storage key. It checks the raw event collection against the cancelled ride and validates the expected synthetic ride/event identities, event type/status, timestamp agreement, and synthetic passenger actor. It retains actual array counts, reports duplicates instead of collapsing them, and fails closed for unreadable or malformed storage. No cancellation creation, persistence, duplicate-prevention, or business rules were changed.

## 4. Source changes and hashes

| File | Change | Pre-edit SHA-256 | Current SHA-256 |
|---|---|---|---|
| [`src/lib/offlineSyntheticApi.ts`](../src/lib/offlineSyntheticApi.ts) | Added typed evidence snapshot and raw-storage, read-only validator | `AF12C7B6D356E802E3850EBA7781682ED3DCC70E106C3AF6320591D36913B22B` | `9384611EC9C011F2F65D15789B2977A9E4A4D6DDB9620AB035276C1C44494FB4` |
| [`src/components/ActivityView.tsx`](../src/components/ActivityView.tsx) | Mounts the diagnostic only when `VITE_TARAWA_OFFLINE_SYNTHETIC === 'true'` | `AB4294FE2A38BF5FDDA446E064B725F84A8F3015BA9862BE945A41215B25A322` | `249D536E70554EEA5A1A670DB51F91808C0EFB302F2D653C5121F66C245C8B31` |
| [`src/components/OfflineCancellationAuditDiagnostics.tsx`](../src/components/OfflineCancellationAuditDiagnostics.tsx) | New collapsed, accessible read-only panel with explicit refresh | Not present | `3ACD6E9690CEB748D368B5C528BE33FD362CB3EAD19B29CC57A133E651B733DD` |
| [`tests/offlineCancellationAuditDiagnostics.test.mjs`](../tests/offlineCancellationAuditDiagnostics.test.mjs) | New focused persisted-evidence and redaction regressions | Not present | `EE5910A7F2A971BB18B5FDF3E67E3C4DFC68B25987FE59AB9196020CFFD8C829` |

The edited API and Activity files already contained earlier uncommitted work. The hashes in this table distinguish the backed-up pre-diagnostic versions from the current files; unrelated changes in those files were preserved.

The panel provides total persisted cancellation-event count, invalid and duplicate counts, cancelled ride count, each ride's cancellation timestamp, associated record counts, verification status, and validated event ID/type/status/time/actor role. It does not show actor UIDs, names, contact details, credentials, or raw malformed values. Its refresh calls only the local storage reader.

## 5. Focused validation

| Validation | Result |
|---|---|
| `node --import tsx --test tests/offlineCancellationAuditDiagnostics.test.mjs` | PASS, 5/5, exit 0 |
| Focused suite: diagnostic, cancellation workflow, offline Android isolation, synthetic presentation, Android layout, and staging regressions | PASS, 50/50, 0 skipped, exit 0 |
| `npm run lint` (`tsc --noEmit`) | PASS, exit 0 |
| `git diff --check` | PASS |
| `npm run build` | PASS, exit 0; production build completed |
| Production-bundle diagnostic exclusion | PASS; diagnostic title, button label, and reader identifier absent |
| `npm run build:offline-mobile` | PASS, exit 0; offline-synthetic web build completed |
| Offline-bundle diagnostic inclusion | PASS; panel title, refresh label, persisted-event label, and actor-role label present |
| Offline generated `dist/index.html` remote-font check | PASS; no Google Fonts link |
| Offline isolation and staging regression coverage | PASS; no new network/location permissions, local-only configuration, staging lock/ownership, rollback, cleanup, and failure cases passed |

Both Vite builds emitted the existing advisory that the minified JavaScript chunk exceeds 500 kB. It did not fail either build. The initial offline bundle check looked for the unminified TypeScript function name; the bundler minifies that symbol, so the final inclusion check used the user-visible UI strings instead.

## 6. Standard staging and lock cleanup

Exactly one standard staging command ran:

`node scripts/sync-offline-android-assets.mjs`

- Run ID: `94963ff3-ac17-472b-964e-5bea6dbe7f11`
- Result: PASS; 30 assets staged for `com.tarawaride.app.offline`.
- Independent complete path/size/SHA-256 manifest comparison: staged `public` tree matched the compiled offline `dist` tree, 30/30 files.
- Staged `capacitor.config.json` matched `android-offline/capacitor.config.json`, SHA-256 `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7`.
- Of 42 pre-stage ACL snapshots, 40 paths remained and matched exactly. The two removed paths were the former content-hashed JS/CSS filenames; the two new hashed bundle files matched the corresponding prior bundle ACLs.
- No staging lock, stage directory, rollback path, or staging process remained. Staging regression tests separately verified owner-only lock release and that mismatched/replaced locks are not removed.
- No test fixture temporary directories remained.

## 7. Protected resources and prohibited operations

Post-validation checks confirmed:

- All three APK hashes and sizes above remained unchanged; no APK/AAB build occurred.
- Firebase applet config SHA-256 remained `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0`; `.env` remained `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8`.
- Offline Capacitor config remained `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7`; production Capacitor config remained `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4`.
- Offline status-bar `MainActivity.java` remained at SHA-256 `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE`.
- PostgreSQL remained `Running`/`Auto`, PID `3768`; port `5433` remained closed.
- No non-shell integrated runner, rehearsal, or staging process remained; no staging locks or temporary fixtures remained.
- No ADB commands, physical-device or emulator operations, integrated rehearsal, database changes, live Firebase/GPS/maps/backend/payment operations, real account/ride/financial operations, or deployment occurred.

## 8. Readiness recommendations and limitations

| Action | Recommendation |
|---|---|
| Offline-synthetic diagnostic source and focused regression acceptance | **GO** |
| Production bundle separation | **GO** for the verified production web build; diagnostic UI markers were absent |
| Offline web assets and separate Android-offline asset staging | **GO**; the single authorized staging run matched the compiled offline bundle |
| APK rebuild | **NO-GO under current authorization**; the approved APK was deliberately preserved and not rebuilt |
| Physical-device audit-record verification | **NO-GO under current authorization**; requires separate APK-build and device-operation approval |
| Live/backend/integrated testing | **NO-GO / not performed** |

The installed/current APK has not been rebuilt with the new panel; therefore the implementation is ready for a separately authorized synthetic APK build and subsequent controlled audit-evidence session, but does not itself constitute device verification. The report's evidence is host-side and synthetic-storage test evidence only. A complete raw-storage audit on a physical Android WebView, device-side screenshots, and real-device persistence observation remain outstanding and must not be inferred from these tests.

