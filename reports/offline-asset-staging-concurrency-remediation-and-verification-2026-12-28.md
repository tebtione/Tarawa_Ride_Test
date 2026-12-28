# Offline Asset Staging Concurrency Remediation and Verification Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Result:** **PASS.** Destination-scoped staging locks and rollback-safe replacement were implemented and focused-tested. Two sequential standard asset-staging runs completed; both produced the same 30-file tree as `dist`, preserved all checked ACLs, and left no staging artifacts. No APK was built.

## 1. Scope and authorization boundary

Work was limited to the authorized offline asset-staging concurrency remediation, protected backups, focused offline regression tests, synthetic ACL validation, and two conditional standard asset-staging runs. No Vite build, APK/AAB build, ADB command, physical-device/emulator operation, integrated PostgreSQL rehearsal, database change, live-service operation, or deployment occurred.

## 2. Preflight and reference verification

- The branch is `main`. The worktree was already dirty from earlier UI, navigation, cancellation, test, and report milestones. Those changes were preserved. This remediation changed only `scripts/sync-offline-android-assets.mjs`, added `scripts/offlineAssetStagingLock.mjs`, and extended `tests/syncOfflineAndroidAssets.test.mjs`.
- The prior **Offline Asset Staging EPERM Investigation and Readiness Report** has SHA-256 `EC277F77A89BC2AB34C5B189FC4AA4000E1CDFF8310E4DF517F8316D1FE6DC39`; its sidecar records the same digest.
- The prior **Offline Asset Staging Remediation and Android Build Readiness Report** has SHA-256 `AFCD418878B53327AB3E537792C7F41A2E29FE90556177607A7159C00D404E42`; its sidecar records the same digest.
- The protected source/asset backup is at `C:\Users\tebak\AppData\Local\TarawaRide\ProtectedBackups\2026-12-28\offline-asset-staging-concurrency-297e2b7d05454729b03f55705ef534a0`.
- The backup SHA-256 manifest is `D517747B7AFF0229805DD67A6BD704C8390B248090379F3966881E8213BE4364`; the ACL manifest is `991F244E982D9F321944088E5D67E2C8CF0CA1C341DE902B3326D80CFC09FED1`. Both matched their recorded hashes. The backup contains two original source files and 32 staged-asset files; their hashes and byte counts match the manifest. The backup root has no `Everyone` ACE.
- The 42 paths in the protected ACL manifest matched their captured SDDL before staging and again after each standard run.
- Before staging, `dist` and `android-offline\app\src\main\assets\public` each contained 30 files and matched by relative path, byte count, and SHA-256.
- PostgreSQL service `postgresql-x64-19` was Running/Auto with PID 3768. Port 5433 had no TCP connections. No staging or integrated-runner process or staging lock/artifact was present.
- Current offline APK: 18,056,660 bytes, SHA-256 `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A`. Production/reference APK: 17,652,592 bytes, SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- Initial protected fingerprints: `firebase-applet-config.json` `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0`; `.env` `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8`; offline `capacitor.config.json` `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7`; offline `MainActivity.java` `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE`.
- Offline `google-services.json` was absent.

## 3. Failure mechanism and root-cause limits

The pre-remediation staging function did not serialize callers targeting the same asset or config destination. Earlier bounded synthetic experiments reproduced `EPERM` when concurrent staging sequences contended for one destination. The historical project failure also reported `EPERM` at the final staging rename.

This confirms a credible and reproducible failure mechanism: overlapping staging attempts can race while replacing a shared destination. The historical run's precise caller schedule was not retained, so the exact historical trigger remains unproven. The inherited deny-delete ACL was not changed; ACL-only synthetic replacement experiments had not established it as the cause.

The pre-remediation remove-then-rename sequence also had an interruption gap in which the old destination could be absent. The remediation addresses the reproduced shared-destination race and preserves prior outputs through a verified rollback path.

## 4. Source remediation

### Destination lock helper

[`offlineAssetStagingLock.mjs`](../scripts/offlineAssetStagingLock.mjs) adds destination-derived lock paths and atomic lock-directory creation. Asset and config locks are acquired in deterministic order to avoid lock-order deadlocks. Each lock records a unique run/token and process/host metadata; ownership verification also checks lock-directory and owner-file identity. Existing, stale, malformed, replaced, or otherwise ambiguous locks fail closed and are never automatically reclaimed. Release removes only verified owner metadata and the now-empty lock directory; it does not recursively delete uncertain lock state.

### Staging transaction

[`sync-offline-android-assets.mjs`](../scripts/sync-offline-android-assets.mjs) now:

- Holds both destination locks through copy, validation, commit, rollback/cleanup, and lock release.
- Uses unique per-run asset and config staging paths.
- Rejects unsafe local asset references, remote/absolute references, traversal, symlinks, junctions, and unsupported filesystem entries.
- Compares source, staged, and final file manifests by relative path, size, and SHA-256; it rechecks the source after copying.
- Keeps existing assets/config in run-specific rollback paths until the replacement is verified, and verifies rollback content before restoring or removing it.
- Verifies lock ownership before mutations and cleans only exact run-owned temporary paths.
- Does not retry failed renames, reclaim stale locks, weaken ACLs, or delete an ambiguous lock.

### Regression coverage

[`syncOfflineAndroidAssets.test.mjs`](../tests/syncOfflineAndroidAssets.test.mjs) now covers same-destination contention, independent destinations, atomic lock acquisition, ownership mismatch and lock-directory replacement, stale/interrupted/ambiguous locks, copy/rename/cleanup failures, rollback behavior, manifest mismatches, missing assets, reparse paths, traversal/encoded traversal, UNC and alternate-stream-style paths, config integrity, and repeated staging.

## 5. Protected source hashes and backups

| File | Original SHA-256 | Current SHA-256 | Backup |
|---|---|---|---|
| `scripts/sync-offline-android-assets.mjs` | `FA11F65B5F66A09E0244DE71670FFEB0E0DF23ADD031F1DD0105B4F29F336E64` | `7E98E92F22CF223A81B90613BA4A1D08326AB3F1A8FFDBC274D034B13D210192` | Protected pre-change copy verified |
| `tests/syncOfflineAndroidAssets.test.mjs` | `B13BB54F72CB4FDFD1BD964BA7B50F43812D0B7CE36D5E10FCD57210C4579381` | `06BF067138D349C0E5649152464B917BB419B6397199AE51CDF319E8C6889EFC` | Protected pre-change copy verified |
| `scripts/offlineAssetStagingLock.mjs` | New file | `469284A6F08B150634C1F45F6DE86B92D9047024CF7A9CF45034DD4176170E2F` | No prior file existed |

The backup also contains the pre-staging assets and ACL manifest. No unrelated application source files were edited by this remediation.

## 6. Focused validation

| Validation | Result |
|---|---|
| `node --check` for lock helper, staging script, and staging test | PASS, exit 0 |
| `node --test tests/syncOfflineAndroidAssets.test.mjs tests/offlineAndroidIsolation.test.mjs` | PASS, 23/23, 0 skipped, exit 0 |
| Serial offline suite (`androidSyntheticLayout`, `offlineSyntheticWorkflow`, `offlineSyntheticPresentation`, `offlineAndroidIsolation`, `offlineAuthPolicy`) | PASS, 30/30, 0 skipped, exit 0 |
| `npm run lint` (`tsc --noEmit`) | PASS, exit 0 |
| Scoped `git diff --check` | PASS |
| Full staging function against a disposable fixture with synthetic inherited deny-delete ACL | PASS, 30 assets and config staged, inherited deny retained, no lock/temp artifacts, fixture removed |

One initial expanded test iteration failed because its alternate-stream-style fixture name did not satisfy the existing JavaScript-entrypoint precondition, so the unsafe path branch was not reached. The fixture was corrected to put the colon in a directory segment; the final focused suite passed without weakening implementation checks.

## 7. Standard staging runs

No build command ran. Each standard run executed only `node scripts/sync-offline-android-assets.mjs` using the already-existing `dist`.

| Run | Run ID | Result |
|---|---|---|
| First standard staging run | `c361e250-af32-45e7-9393-aa6a1ecf9e7c` | PASS; 30 assets staged |
| Second sequential standard staging run | `6e5bbf3c-85fd-44d7-9b37-53014a63fe4e` | PASS; 30 assets staged |

After each run, the complete `public` tree matched `dist` by path, size, and SHA-256; the staged config hash matched its offline source; all 42 ACL snapshots were unchanged; and no stage directory, rollback path, or lock remained. The final tree still contains 30 matching files.

## 8. Post-validation protected-resource checks

- Both APK hashes and sizes match their pre-staging values. Neither APK was rebuilt, copied, installed, or otherwise modified.
- `firebase-applet-config.json`, `.env`, offline Capacitor config, and offline `MainActivity.java` match their pre-staging fingerprints. Offline Google Services JSON remains absent.
- PostgreSQL remains Running/Auto at PID 3768; port 5433 remains closed.
- No staging or integrated-runner process, lock, or staging temporary artifact remains.
- No ADB command, device/emulator operation, integrated rehearsal, database operation, live-service/financial operation, or deployment occurred.
- Existing unrelated worktree changes remain present and were not reverted.

## 9. Remaining limitations and recommendations

- The reproduced same-destination contention mechanism is addressed and standard staging now passes twice. The exact schedule behind the earlier project failure remains historically inconclusive.
- Crashed or malformed lock state intentionally blocks future staging until an operator verifies process state and recovers it. The code does not perform automatic stale-lock cleanup.
- **GO:** the corrected standard offline asset-staging workflow is ready for use under the tested workspace and ACL state.
- **GO to request separate authorization:** one offline synthetic APK build may be considered using the now-verified staged assets. This report does not authorize or perform that build.
- **NO-GO:** APK rebuilding, physical-device/ADB testing, and another integrated rehearsal remain outside this authorization.
