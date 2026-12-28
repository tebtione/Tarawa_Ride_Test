# Offline Asset Staging Remediation and Android Build Readiness Report

**Date:** 2026-12-28  
**Workspace:** `C:\Users\tebak\OneDrive\Desktop\Tarawa_Ride_Test`  
**Branch:** `main`  
**Result:** **ROOT CAUSE NOT ESTABLISHED; NO SOURCE REMEDIATION OR STANDARD RESTAGING PERFORMED.** The inherited deny ACL was a plausible explanation for the earlier `EPERM`, but it did not reproduce in isolated tests that matched the ACL, the complete Node replacement sequence, a filesystem watcher, or a Vite watcher. Because the historical staging source directory and its open-handle state no longer exist, changing the script now would be speculative. The existing verified assets remain untouched.

## 1. Reference reports and preflight

All five supplied report hashes and their available sidecars match.

| Reference | SHA-256 | Sidecar |
|---|---|---|
| Full Integrated Rehearsal Verification and Readiness | `A945E5EBCAC4A5B13BCAB0EF515CABE1E2E5ED2827ED414997B903A8FF107B60` | Match |
| Protected APK Preservation and Corrected Synthetic Android Build Readiness | `BF204B0FDCC66300C93B8A2BE91CD11B89B8F0B4FFD4ED4E00387C0B5F99A087` | Match |
| Controlled Physical Android Navigation and Cancellation Durability Verification | `32949BF870E422F8DE38757B55A713C7EFB24641FD2AE6E9F76AF2BD7F38E8FC` | Match |
| Android Status-Icon and Pickup-Field Visibility Root-Cause Investigation | `DEBBEDE7515ACC9BDB65D3CF621A7AAC1F3765873930AFCE9528BEEC966A6D30` | Match |
| Responsive Pickup-Field Remediation and Diagnostic Evidence Readiness | `8C6C80F8FBEE562E3786BDED9A96B20114F41CA9E6D5A64393DEF82FA2242D57` | Match |

Preflight findings:

- The repository is on `main` with the earlier navigation, cancellation, pickup, and report changes already present. No pre-existing changes were reverted.
- The latest readiness report was read in full. Its recorded pickup source and focused test hashes remain unchanged.
- Current offline APK: 18,056,660 bytes; SHA-256 `38282CABB8ADDAEDBDAF6C780D564237D76CDB7054963DAEDAAAF1D757FBB49A`.
- Production/reference APK: 17,652,592 bytes; SHA-256 `7AF27F9DC500B1D7FB14C85120625CD00FD7294D69043C1DABD426471E06FD56`.
- Protected previous synthetic APK backup: 18,055,765 bytes; SHA-256 `E857B77A5DE4716E3D7597817AFB95A3A933D91B853ECA3060E897FCE3FED2B4`; its sidecar matches.
- Offline `MainActivity.java`, offline and production Capacitor configs, `.env`, `.env.example`, and Firebase config retain their recorded fingerprints: `0A28CCD54E17878451C144C914C11E383A2E654D79880EA0E47A266B2194E6EE`, `C779D07905A62B04153EB0B0F64EFEC8A19B7D30E521C08751DE966C0CF375E7`, `6138DBF29A348F0EB6A5098C7EEBA2D6ADEFDC4C2A4E220B4C59B9637DF28D4C`, `78A3F1F3AF195F82D533367B865D2F0DB7A7B676442B4AC78AF7AA3AC4B84DE8`, `655EBD67428A4979D028C33AB6E6F2F02AC4CFC4999A4903CB5D0678639E96C34`, and `FC9C1D170DBB5DE600A62DAFA77BB7950D627952DF6A74DED7157BDE11C967A0`.
- PostgreSQL `postgresql-x64-19` remains Running/Auto, PID 3768; port 5433 has no listener. No integrated runner, known lock, or project Vite process was found.
- No APK build, ADB command, device/emulator operation, database access, integrated rehearsal, live service, or deployment occurred.

## 2. Original staging failure

The command recorded in the previous milestone was:

```text
npm run build:android-offline
  vite build --mode offline-synthetic
  node scripts/sync-offline-android-assets.mjs
```

The Vite offline-synthetic build completed. The staging script passed its local-config, entrypoint, and bundle-content checks, copied the config file, and reached the directory replacement at line 93 of [`sync-offline-android-assets.mjs`](../scripts/sync-offline-android-assets.mjs#L87). Node `v26.15.0` returned:

```text
EPERM: operation not permitted, rename
...assets\.offline-public-mBVPjT
-> ...assets\public
```

The prior milestone reported that `assets\public` was absent after the failed operation and then copied the build into that target. The current target is present and still has the same 30-file manifest as `dist`. This investigation did **not** run the failing replacement operation against the protected project asset directory again.

## 3. Filesystem and competing-process investigation

The staging script creates a temporary sibling directory with `mkdtemp`, copies `dist` into it, attempts to remove the destination, then renames the temporary directory to `public`. Its error cleanup removes the temporary directory. The script does not retain a failure trace identifying a Win32 error beyond Node’s `EPERM`.

Read-only inspection of the current path found:

- `assets`, `assets\public`, and `dist` are owned by `SALUT\tebak`, are ordinary directories, and are not reparse points. Their contents have no read-only attributes.
- These directories inherit the same ACL: `Everyone` is denied `DeleteSubdirectoriesAndFiles`; SYSTEM, Administrators, and the current user have FullControl. The same deny ACE is present on the project root and the relevant asset parent path. No ACL was changed.
- The current staged tree contains 30 files, no unexpected entries, no stale `.offline-public-*` directories, and no reparse points.
- The earlier error’s temporary directory no longer exists, so its historical handle state cannot be queried. At the time of the prior failure, the local Vite development server was running; it has since been stopped. No Vite listener on port 4173 or project Vite process exists now. No `OneDrive.exe` process was found in the current inventory; that does not establish its state at the earlier failure time.
- No competing integrated-runner process or known runner lock was found.

**Finding:** the inherited deny ACL is real, but its presence is not by itself a confirmed cause of this rename failure. The project-specific transient condition—such as an unobserved handle, filesystem filter, or other path-specific state—remains unproven.

## 4. Isolated synthetic reproduction

All fixtures were created under unique OS temporary directories, outside protected application assets and backup locations, and cleaned up afterward.

| Fixture | Result |
|---|---|
| Same inherited `Everyone — Deny DeleteSubdirectoriesAndFiles` ACE; direct same-parent directory rename | Rename succeeded. The fixture assertion expecting a denial exited nonzero because the hypothesis was disproved. |
| Same ACL; full `mkdtemp` → copy → remove absent destination → rename sequence | Succeeded for an absent destination and for an existing destination. No `EPERM` reproduced. |
| Same ACL; `fs.watch` watching the parent or source directory | Both renames succeeded. |
| Same ACL; Vite middleware-mode watcher on the synthetic tree | Rename succeeded. |
| Existing `tests/syncOfflineAndroidAssets.test.mjs` serial suite | 3/3 passed, 0 failed/skipped, exit 0, 249.6 ms. These tests use isolated temporary directories and do not reproduce the protected project path. |

These results rule out the tested ACL-only and basic watcher-only explanations, but do not identify the historical cause. The prior temporary source directory is gone, no process/file-handle snapshot was captured at failure time, and the project-directory operation cannot safely be repeated merely to reproduce the error.

## 5. Script and asset preservation

- The staging script remains unchanged: SHA-256 `FA11F65B5F66A09E0244DE71670FFEB0E0DF23ADD031F1DD0105B4F29F336E64`.
- [`syncOfflineAndroidAssets.test.mjs`](../tests/syncOfflineAndroidAssets.test.mjs) remains unchanged: SHA-256 `B13BB54F72CB4FDFD1BD964BA7B50F43812D0B7CE36D5E10FCD57210C4579381`. No new regression tests were added because no safe correction was established.
- No protected script backup was created because the script was not edited. No asset backup or replacement was performed; the current staged tree was kept in place and fully inventoried below.
- Existing protected APK backup and its checksum sidecar remain valid.
- No staging-script ACL change, ownership change, application source change, or manual recovery was performed during this investigation.

## 6. Current staged asset manifest

Every listed source file under `dist` matches the staged file under `android-offline\app\src\main\assets\public` by relative path, byte size, and SHA-256. There are 30 files on each side, zero missing files, zero unexpected files, and zero hash/size mismatches.

| Relative path | Bytes | SHA-256 |
|---|---:|---|
| `apple-touch-icon-120x120.png` | 9251 | `F4D2B4D4E7FEFE4AD8BAA28AD641F72ACDAAF03E8D4E6AB2A336BA5F4CD66B4A` |
| `apple-touch-icon.png` | 16769 | `03B90E4E1B0840E05684827D05810F2CA1158919A3AC4B1E3AC3FF0498CB99DB` |
| `assets\aistudio\Car_Ride_App_Icon_794b37ff.png` | 450925 | `794B37FF26353275BEF86D7F96E3DD8EE6E1E4D59952EA03706A34C5CB08F6C7` |
| `assets\aistudio\Meridian_Mobility_Car_Logo_c6bc72f8.webp` | 934788 | `C6BC72F82661098206712B4369D75F2BF70FA690F72AED53E3215E973DDDB4C5` |
| `assets\aistudio\S_Tarawa_Ride_820dc498.png` | 1099606 | `820DC498946850DE0A2451E5489868FDA6DAABDA46D765E1E76C902B39E9EA5D` |
| `assets\index-BL8dRcgo.js` | 1353167 | `59954BEC5901C13A4042BFC967128D20B91C8AEE17DBDBCA69481D976F5535DE` |
| `assets\index-Y0ChN-u-.css` | 105826 | `62DD8EDA7A38B3E1358A73A3A480571063D5C3C4DC209AD0FC09AE50F67886CE` |
| `assets\tarawa_island_beach_1796804987135-C1xZinqD.jpg` | 889638 | `B1625D2FCFB688E6C81718ECB4910AD6C3DC4DFB961CE1993C1275F2DB3EC44C` |
| `favicon-32x32.png` | 1663 | `174623BADEFAE69DD776E0FFA7B2480E0691A4536F57D3D5539B6453A8382844` |
| `favicon.ico` | 15086 | `F2678854A1D912C9E27EB1D9C9A0AE3D4DC0FA76C601409C05132EFBB93DA288` |
| `images\avatar_driver_pacific_1796076603685.jpg` | 626882 | `9006746265FE815918A782D288E78A25BF75366DB29F9B3D717857BE76914FCD` |
| `images\avatar_passenger_global_1796076605001.jpg` | 665679 | `5DEB1FF336E850965BEFC1BAB7B86AA30F2A7A28352ACAE4F444AA1A88221AEB` |
| `images\tarawa_island_beach_1796804987135.jpg` | 889638 | `B1625D2FCFB688E6C81718ECB4910AD6C3DC4DFB961CE1993C1275F2DB3EC44C` |
| `images\vehicle_comfort_1796076603320.jpg` | 566417 | `D4BA10F10D4868B716EA3BF6E412535C70D95C43E3533D1292BC1F4C44610FF0` |
| `images\vehicle_economy_1796076603179.jpg` | 545825 | `3CE0194A8D6254C1F8BCA5FAE7F533D65C4F7B74F786FBDADE73EA38821C5ED5` |
| `images\vehicle_moto_1796076604162.jpg` | 574366 | `C04A474F95F55A113A4D212563322C0EA37212174F827C4A4C5BEB4041C21A4D` |
| `images\vehicle_suv_1796076604216.jpg` | 574660 | `73F452A3ACB5F6F230AFA85191273DCB135439948AE4BCFEF7D2170848EC61A5` |
| `index.html` | 2060 | `F9A1342D629FB9BF0EB5B7E9B373ABA5B9DAFF399C2716F193E6BE00EE707C2E` |
| `manifest.webmanifest` | 746 | `072D679E6235E4A1B11CEEDBC92CF9171753665C88B7CBF6940A0FEF8DD4DB1F` |
| `pwa-192x192.png` | 20346 | `0D94C9246680CEADA6E0A48FDA2585BE5F92EC63C6665FA5668C9973FCE7A2AA` |
| `pwa-512x512.png` | 93662 | `826FC9FBD5BEBBC6C8925721E41AB0ABB1CC67D72EA5C6F820DF1ABFA868D7A0` |
| `pwa-maskable-512x512.png` | 70200 | `7EC3F844FA67BBF653134C0677A3F8945AD7CC1C12637848780442D92BD465F5` |
| `src\assets\images\avatar_driver_pacific_1796076603685.jpg` | 626882 | `9006746265FE815918A782D288E78A25BF75366DB29F9B3D717857BE76914FCD` |
| `src\assets\images\avatar_passenger_global_1796076605001.jpg` | 665679 | `5DEB1FF336E850965BEFC1BAB7B86AA30F2A7A28352ACAE4F444AA1A88221AEB` |
| `src\assets\images\tarawa_island_beach_1796804987135.jpg` | 889638 | `B1625D2FCFB688E6C81718ECB4910AD6C3DC4DFB961CE1993C1275F2DB3EC44C` |
| `src\assets\images\vehicle_comfort_1796076603320.jpg` | 566417 | `D4BA10F10D4868B716EA3BF6E412535C70D95C43E3533D1292BC1F4C44610FF0` |
| `src\assets\images\vehicle_economy_1796076603179.jpg` | 545825 | `3CE0194A8D6254C1F8BCA5FAE7F533D65C4F7B74F786FBDADE73EA38821C5ED5` |
| `src\assets\images\vehicle_moto_1796076604162.jpg` | 574366 | `C04A474F95F55A113A4D212563322C0EA37212174F827C4A4C5BEB4041C21A4D` |
| `src\assets\images\vehicle_suv_1796076604216.jpg` | 574660 | `73F452A3ACB5F6F230AFA85191273DCB135439948AE4BCFEF7D2170848EC61A5` |
| `sw.js` | 2109 | `47A092AB7DB59A47106F8B06ECD0F2B95AA5ECB7C764D73A10F6A8EF1F69DB6F` |

The manifest comparison was read-only. The target directory and source `dist` remain unchanged.

## 7. Cancellation audit diagnostic readiness

The existing offline synthetic interfaces expose useful event data to application code, but the prior physical run did not capture it:

- `GET /api/passenger/rides` returns `cancellationEvents` associated with the passenger’s rides.
- Cancellation uses a stable `cancellation-${rideId}` event ID and includes event type, ride ID/code, status, occurrence timestamp, and synthetic actor ID. A duplicate cancellation is rejected with HTTP 409.
- Activity displays the event timestamp when present and includes the event ID in screen-reader-only text. It does not display a visible event count or raw event record.
- Deterministic API tests observe the event array, identity, timestamp, count, duplicate rejection, and reconstructed state after reopening the test harness.
- No matching pre-restart/post-restart local storage snapshot or raw physical-device API response exists in the retained evidence. UI ride totals do not prove audit-event counts.

Therefore a separate, narrowly scoped synthetic-only diagnostic authorization is required to collect and compare the event identity/count before and after a physical process restart. No diagnostic instrumentation or device access was performed here.

## 8. Protected resources and limitations

- Responsive pickup source and prior application changes remain untouched.
- The staging script, existing staging tests, ACLs, current asset files, APKs, and protected backups remain unchanged.
- The original PostgreSQL service remains Running/Auto, PID 3768; port 5433 remains closed.
- No integrated rehearsal, ADB/device/emulator action, APK rebuild, database operation, live service, real financial operation, or deployment occurred.
- The exact cause of the earlier `EPERM` is unresolved. The inherited ACL and Vite watcher tested here do not reproduce it. The prior process/handle state and the lost temporary staging directory prevent reliable after-the-fact attribution.
- No standard staging execution was attempted against the protected project assets in this investigation.
- No new script or asset backup was created because neither was modified or replaced; the current asset tree was retained and its complete manifest is recorded above.

## 9. Recommendations

| Decision | Recommendation |
|---|---|
| Accept corrected standard staging workflow | **NO-GO.** No correction was made, and the historical `EPERM` cause remains unconfirmed. |
| Synthetic cancellation diagnostic authorization | **GO to request** if physical audit-event identity/count after restart remains an acceptance requirement. |
| Request authorization for one corrected offline APK build | **NO-GO now.** Standard staging is unresolved; no APK build was performed. |
| Future physical-device verification | **NO-GO now.** Requires a separately authorized diagnostic plan and a validated, newly built synthetic APK. |
| Full integrated regression rehearsal | **NO-GO.** Not authorized or performed. |
| Controlled backend/mobile integration | **NO-GO.** Not authorized or performed. |

To establish the staging failure safely, the next investigation needs a separately approved diagnostic capture that records the actual Windows error and process/file-handle state during a staging attempt on a disposable fixture with the same filesystem provider and watcher conditions. Do not retry against protected project assets merely to reproduce the failure. If the eventual correction requires changing ACLs, taking ownership, or redesigning the asset destination, obtain separate authorization first.
