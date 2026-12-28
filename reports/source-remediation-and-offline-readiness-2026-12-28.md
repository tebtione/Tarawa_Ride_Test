# Source Remediation and Offline Readiness Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Recommendation:** **NO-GO for APK rebuilding or physical-device testing until the active ADB process is resolved and a new authorization is provided.** Source remediation and authorized web/offline validation completed.

## 1. Scope and reference evidence

This work addressed only the confirmed top-level navigation scroll defect and offline synthetic cancellation visibility/audit durability gaps. No production cancellation rules, production audit schema, native Android inset/status-bar code, payment behavior, or runner-lock safeguards were changed.

The four supplied reference report hashes and sidecars were verified during preflight:

| Reference | SHA-256 | Result |
|---|---|---|
| Full Integrated Rehearsal Verification and Readiness Report | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` | Match |
| Initial Controlled Physical Android Synthetic Testing and Readiness Report | `1388860BBCEE8115D4AEA3E0DD0BF2C69D88D95B4E9808564E02F7D5F3228813` | Match |
| Synthetic Android Defect Remediation and Offline APK Readiness Report | `978783306492D0D6A9DC9D96BFA2AF24CB049FD4133E6C01258881132FAEDB05` | Match |
| Latest Controlled Physical Android Synthetic Retest and Readiness Report | `DD8E2E9CBCC4F4CDB664ACD56E9CCE146611446F4AF0F9F04E3CB433105DEB24` | Match |

The latest retest report and the prior root-cause investigation report were independently rechecked against their sidecars at the end of validation:

- [Controlled physical Android synthetic retest](./controlled-physical-android-synthetic-retest-2026-12-28.md) — **Match**
- [Physical Android UI and cancellation investigation](./physical-android-ui-cancellation-root-cause-investigation-2026-12-28.md) — **Match**

Approved APK fingerprints remain unchanged:

| APK | Size | SHA-256 | Result |
|---|---:|---|---|
| Offline synthetic `app-debug.apk` | 18,055,765 bytes | `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4` | Match |
| Production/reference `app-debug.apk` | 17,652,592 bytes | `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56` | Match |

## 2. Preflight and protected backups

- The initial worktree was on `main` with no tracked source changes. Four existing untracked retest/investigation report files and sidecars were present and preserved.
- Capacity supported the authorized sequential Node/Vite checks: initial free space was approximately 1.88 GB RAM and 202.98 GB disk; final free space was approximately 2.23 GB RAM and 202.96 GB disk.
- Windows service `postgresql-x64-19` remained `Running`, `Automatic`, PID `3768`. Port `5433` had no listener before or after validation.
- No integrated rehearsal, PostgreSQL/database operation, or runner-lock acquisition occurred. Workspace and known temporary runner-lock paths were absent at final check.
- Read-only backups of every modified pre-existing source/test file were created before editing and verified by SHA-256. Backup files are marked read-only:
  [`cancellation-scroll-source-backup-2026-12-28`](../../../../.copilot/session-state/16049ca1-08f3-4fa1-83b1-676a7d92bb0f/files/cancellation-scroll-source-backup-2026-12-28)

## 3. Confirmed causes and remediation

### Navigation scroll retention

The application replaces top-level content in the same document while preserving the document's prior `scrollY`. Before this change, the main navigation and in-content Home/Activity callbacks changed React state without resetting that scroll position.

A shared [`navigateTopLevelMenu`](../src/lib/topLevelNavigation.ts) helper now scrolls the document to `(0, 0)` only when the selected top-level menu changes. Desktop/mobile tabs, account/deep-link routing, passenger-to-Activity navigation, and Activity-to-Home actions use the shared handler. Existing Home role and Activity subtab state behavior is preserved.

### Offline synthetic cancellation visibility and audit durability

The previous synthetic cancellation path replaced the ride status but created no cancellation timestamp/event. Its persistence helper swallowed write failures while still returning success, and the passenger's inline confirmation could remain outside the viewport.

The offline synthetic state now records one local `ride.cancelled` event per ride with a stable event ID, ride ID/code, cancelled status, synthetic actor, and occurrence time. The existing ride row receives `cancelledAt`; passenger Activity renders the cancellation time and its event identity for assistive technology. Driver workspace data carries the same cancellation record for assigned trips, and the existing active-trip selector excludes cancelled rides.

Cancellation success now requires a successful persistent-storage write. On a write error or memory-only fallback, the ride and event are rolled back and the API returns `503`; no success confirmation is shown. The passenger has stable polite-success and assertive-error live regions that scroll into view after the result. Existing allowed transitions (`requested`, `accepted`, `arriving`) and rejection after `in_progress` remain unchanged. Payment status, balances, and settlement behavior are unchanged.

The local-storage event is **synthetic test evidence only**; it is not an authoritative or tamper-resistant production audit trail. Pre-existing cancelled records without a stored cancellation time/event are not assigned fabricated historical values.

## 4. Changed-file hash ledger

Original hashes are from the verified pre-edit backups. The new navigation helper has no pre-edit file.

| File | Original SHA-256 | Updated SHA-256 |
|---|---|---|
| [`src/App.tsx`](../src/App.tsx) | `DC690B7F102ED4EB11F5CF5226B3044F9E909EBA51AE216905EE455C2D2CC324` | `90F397A79B46505070898AA79F41894AB168A16471B920395245BB0F60F36D0A` |
| [`src/lib/topLevelNavigation.ts`](../src/lib/topLevelNavigation.ts) | New file | `B458E14E7D8234D398559E27D77C5005A86BDCD792345646E0A416C88B5D1F33` |
| [`src/lib/offlineSyntheticApi.ts`](../src/lib/offlineSyntheticApi.ts) | `F05B29CA823080657EB082251CE5D11BE623497C3C910D8BB8E22CD41E800348` | `AF12C7B6D356E802E3850EBA7781682ED3DCC70E106C3AF6320591D36913B22B` |
| [`src/types/domain.ts`](../src/types/domain.ts) | `A5A6A1A486CCB3563966FD82C4BB7203B06AFC167E0C95334C403370ED566D1D` | `3DA6342368E9190C78908D9E232DA5C49421AD60CA640F8A3EB076F71CC95726` |
| [`src/components/PassengerView.tsx`](../src/components/PassengerView.tsx) | `90BD4CFAA226159C65FD071D1A8E51ADA2F9E1AEEC15B9C9E98DB6D4387BA4AF` | `C23A25312A6C5A487F3361A31A18DAAB7C237BE6E541C5B47131DDE342F244C0` |
| [`src/components/ActivityView.tsx`](../src/components/ActivityView.tsx) | `712FA4C047B08A47AAB2E22677B25059C78853C5B9481740EF0D56A2BF187576` | `AB4294FE2A38BF5FDDA446E064B725F84A8F3015BA9862BE945A41215B25A322` |
| [`tests/offlineSyntheticWorkflow.test.mjs`](../tests/offlineSyntheticWorkflow.test.mjs) | `A241AF71327F0C60A2943E25247F83DFF9F5B845DF51BFAC75405A6C186DFAC9` | `A6E45C6ADD8FFA79AE2023401B1D69B5D8C567166B9807AC60314F1B1717B0D5` |
| [`tests/androidSyntheticLayout.test.mjs`](../tests/androidSyntheticLayout.test.mjs) | `00C5374EFD36402678DD1090FFF32219854CB9E42C86DA2E829954DD23C126B0` | `9F83DE63D1A33EA42815951EB6EF2F02AC4CFC4999A4903CB5D0678639E96C34` |

## 5. Focused validation

| Validation | Result |
|---|---|
| Focused Node offline suite: navigation/layout, cancellation workflow, offline presentation, offline Android isolation | **26/26 passed**, exit code `0` |
| Post-staging layout and offline Android isolation checks | **11/11 passed**, exit code `0` |
| `npm run lint` / TypeScript | **Passed**, exit code `0` |
| `npm run build` production web build | **Passed**, exit code `0` |
| `npm run build:android-offline` offline web build and asset staging | **Passed**, exit code `0`; 30 assets staged for `com.tarawaride.app.offline` |
| `git diff --check` | **Passed**, exit code `0` |

The focused cancellation tests cover audit identity/status/timestamp, one history row, passenger/driver consistency, API reconstruction, duplicate cancellation rejection, unchanged simulated payment/balance state, write-failure rollback and retry recovery, memory-only fail-closed behavior, legacy v1 state compatibility, and rejection after trip start. The navigation tests exercise actual helper callback order and assert all app navigation routes use it. Existing route-heartbeat, active-trip filtering, timer cleanup, and offline permission/config isolation assertions also passed.

Both Vite builds emitted a non-blocking warning that the minified JavaScript chunk exceeds 500 kB (approximately 1.35 MB). Both builds completed successfully.

## 6. Protected-resource and scope verification

- The production/reference APK and approved offline APK hashes and sizes match the preflight values above. **No APK/AAB or Gradle build was run.**
- `capacitor.config.ts` SHA-256: `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C`
- Offline Capacitor config SHA-256: `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7`
- Offline `MainActivity.java` SHA-256: `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE`
- `.env` SHA-256: `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8`; `.env.example` SHA-256: `655EBD67428A4979D028C33AB6E6F4D6D6C1D91E5450ADFCC7F607B28EE3B487`. These files were not edited; `firebase.json` and `.firebaserc` are not present at the workspace root.
- No Firebase/live-service, payment, database, GPS, deployment, ADB command, physical-device, or emulator operation was performed by this task. No production database operation occurred.
- Native inset/status-bar files were not changed. Offline permission-isolation checks still pass.
- The production web build regenerated `dist`; the authorized offline web build staged 30 assets under `android-offline/app/src/main/assets/public`. These are expected build/staging outputs. No integration-run evidence directory or runner lock was created.

## 7. Limitations and next milestone

- The scroll behavior was validated through the shared helper and app-route regression guards, not through an actual browser viewport or WebView session.
- No APK rebuild, ADB command, physical-device test, emulator test, or full integrated rehearsal was performed.
- A host scan detected a running `adb.exe` after validation. This task did not start or invoke ADB; only host process metadata was observed, and no connected-device or ADB-server query was made. The process was left untouched. Its origin and connected-device state remain unknown; do not infer that no device is attached.
- Intermittent Android status-icon visibility remains unresolved and was intentionally not modified.

**Readiness decision: NO-GO for the next physical-device milestone at this time.** The source and offline web staging are ready for a separately authorized build/retest request, but the ADB process must first be resolved or independently confirmed benign through an authorized host/device preflight. Do not rebuild an APK, query devices, or test a device until separate approval is granted.
