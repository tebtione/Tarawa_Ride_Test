# Android UI-Dump Evidence Security Remediation Report

## Executive Summary

**Evidence security acceptance: NO-GO. Requesting renewed physical testing authorization: NO-GO.** The unsafe supervisor UI-dump action is disabled, and an in-memory structural sanitizer has passed synthetic fixture tests. No safe, usable Android UI-dump collection and protected atomic publication mechanism has been validated. Screenshot and diagnostic-log privacy guarantees also remain insufficiently established.

This was a local-only remediation. There were **zero physical Android device commands**, app launches, force-stops, installations, updates, uninstalls, data clears or APK builds. No live Firebase, production database, real GPS or payments were used. Physical behavior and lifecycle acceptance were not tested.

## Reference Integrity

- Stopped physical validation report matched SHA-256 `AECD1BA3D28E2103B1F73E7E15E5952FB7DE2C23E707CE3088F8C3A74AE57FD4`.
- USB visibility readiness report matched SHA-256 `029C7B6E8FE014349839C1D424B990E090952D796A14035A9562665A9050ABE2`.
- The supplied 360 passed, 0 failed, 0 skipped integrated database rehearsal baseline was not rerun or independently verified. The offline result below is a different test run.

## Root Cause And Evidence Lifecycle

In `ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs`, the former `AndroidSyntheticTestSupervisor.runDeviceAction('dumpUi')` path asked `uiautomator` to write raw UI XML to `/sdcard/tarawa-ui-<sessionId>.xml`. This was a real device-side file, not an in-memory stream. The path did not remove that file on success, error, timeout, interruption or supervisor termination. No claim is made about whether any historical device file still exists; no device inspection or deletion was authorized.

Next, `adb pull` wrote raw XML directly to the chosen host destination. Its stdout was treated as if it were the XML, although the pull operation writes the file itself and its stdout is command output. The subsequent attempt to create sanitized output with exclusive `wx` mode could fail because the pull had already created the destination. Permission failures, partial transfers, interruption, timeouts, process termination and publication failure could therefore leave device-side or host-side raw evidence. The old sanitizer used regular-expression replacement of only `text` and `content-desc`; it did not provide structured parsing or a field allowlist.

The generic ADB invocation has a 30-second timeout, retains command output in memory and can include redacted stderr or exception details in supervisor event records. Pattern-based redaction is not a general guarantee that arbitrary sensitive strings are absent. A terminated process or deletion of a file would not prove prior data was never persisted.

Related paths were inspected: `captureScreenshot` writes raw screenshot bytes to an exclusive-create host file without content sanitization; filename containment and exclusive creation do not establish that the image contains no sensitive information or that publication is atomic. The log capture holds unfiltered recent lines in memory and persists selected lines after pattern-based redaction; unknown identifiers and sensitive values may evade those patterns. These paths were not exercised on a device and are not certified by this report.

## Remediation And Guarantees

- `runDeviceAction('dumpUi')` now rejects with a fixed message before watchdog checks, isolation checks, transport calls, device-side file creation or host-side publication. It cannot create an evidence file through that action, including under concurrent calls. Existing watchdog and cleanup implementation was not modified.
- The unsafe regex UI sanitizer was replaced by a bounded, structured, in-memory XML parser using the already-installed `@xmldom/xmldom` package, now explicitly declared in the dependency manifests. It accepts a `hierarchy` root and `node` descendants, rejects unexpected elements and namespaces, rejects document types/entities, limits input to 1 MiB, depth to 64 and elements to 10,000, and emits only allowlisted boolean UI-state attributes. It does not emit text, content descriptions, names, account identifiers, resource identifiers, coordinates, phone numbers, emails, tokens or payment details from input attributes or text nodes. Parser errors are replaced with a fixed message.
- Sanitization is a local function only; it is **not wired to a physical capture or publication path**. It does not establish a safe Android transport, unique capture identifier, protected temporary storage, NTFS publication ACL, or protected atomic publication. No such output is currently published by the disabled action.
- The implementation does not claim secure deletion, absence of operating-system paging or prior disk persistence, comprehensive privacy of screenshots/logs, or safety of other capture paths.
- No ACLs were changed. Original copies were placed under `protected-backups/2026-12-29-ui-evidence-security/`; their SHA-256 values were checked against the originals. The backup directory inherited the existing `Everyone` deny `DeleteSubdirectoriesAndFiles` rule and owner/system/administrator allow rules. This is not a complete effective-access audit.

## Source Integrity

| File | Original SHA-256 | Updated SHA-256 |
|---|---|---|
| `ANDROID_SYNTHETIC_TEST_SUPERVISOR.mjs` | `536994D2DB61630625D90B176CF642033D519D8207FFCCA1441A84ED5AAE3675` | `02D0247B51E4FEF217A293B7006B56FBF4658EF06586D07ED9F7FE4288AC45BD` |
| `tests/androidSyntheticTestSafety.test.mjs` | `C8BFD3CEB662D93A0167D951670DA724DB8175B80E519F2192E50779ADE3E0D7` | `C8E6790BECB643D7762138F5A884DBF11B78DAF9442E4C200E1B57D2B22C7DED` |
| `package.json` | `ABA36D73A5B2454A95262172F9CBCF2D30896700CC1EEE43C52099D7500E82E9` | `229D049A777232AA18148018D6FEA93CFEB9A63C8D1FE425E29E603FF827498E` |
| `package-lock.json` | `8A5DB56A1A76A1FA790D7F54B671F429E700E0E60DEB63D60616C6CDE55B789D` | `819E7A82AFEDB2B57D38C4A09326DDEF0A5D205C82B5AE8C2F5C46594404EE3F` |

The changes are to a host-side supervisor, its tests and dependency declarations; no Android application source or packaged assets were changed. This host-side mitigation does not itself require an APK rebuild. The dependency declaration can affect future dependency resolution, and a future device-side capture implementation could require a separately authorized rebuild and install.

## Offline Verification

| Check | Result |
|---|---|
| New focused synthetic evidence-security tests | 4 passed, 0 failed, 0 skipped. |
| Full supervisor/watchdog safety test file | 23 passed, 0 failed, 0 skipped; watchdog process and cleanup operations used mock fixtures, not a physical device. |
| Existing serial offline synthetic regression | 381 tests: 375 passed, 0 failed, 6 skipped, 0 cancelled. Run ID `13758e94-6b15-42fb-bf2c-9dea207f8293`; structured evidence is under `.tarawa-run-evidence/13758e94-6b15-42fb-bf2c-9dea207f8293/`. |
| TypeScript | `npm run lint` (`tsc --noEmit`) passed. |
| Script syntax | `node --check` passed for the modified supervisor and test file. |
| Parser dependency | Offline `npm ls @xmldom/xmldom --all` resolved installed version 0.9.12. |

Fixture coverage includes valid XML; malformed, truncated, oversized and over-deep XML; sensitive and encoded attribute values; nested nodes; unexpected attributes/elements; entity declarations; fixed sanitizer errors; stdout/stderr leakage checks; concurrent denied capture; and preservation of an existing synthetic evidence file. The disabled action never invokes the mock transport or touches its output paths. Existing mocked watchdog tests cover stale heartbeat, deadline, unexpected watchdog termination and cleanup failure.

Actual UI-capture ADB failure, timeout, interruption, process termination, permission/disk-write failure, temporary-file cleanup failure and protected publication failure handling remain **NOT TESTED**: the action is disabled before any such operation exists. The denial tests do not demonstrate that a future enabled implementation handles those failures safely. The six offline skips were database/Firebase-dependent tests, not passes.

## Static APK Inspection

Local Android SDK build-tools 36.0.0 `aapt dump permissions` and `aapt dump badging` inspected the existing packaged manifest without installing, launching or rebuilding the APK.

- Package `com.tarawaride.app.offline`, versionName `1.0`, versionCode `1`, minSdk 26, targetSdk 37.
- Declared permissions: `android.permission.CAMERA`, `android.permission.READ_MEDIA_IMAGES`, `android.permission.READ_EXTERNAL_STORAGE` with maxSdkVersion 32, and `com.tarawaride.app.offline.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`.
- No network, Wi-Fi state, Bluetooth or location permissions were listed. This matches the prior offline synthetic permission requirement; camera/media permissions remain present as listed and are not newly introduced by this host-only change.
- `android-offline/app/build/outputs/apk/debug/app-debug.apk` remains 18,059,264 bytes with SHA-256 `C5748C8CAD1AAC875355BC1B3310742FC1E664E9B2B59A388426BA9FA0219803`.

## Remaining Blockers And Recommendations

1. **NO-GO for evidence security acceptance:** capture is intentionally disabled, protected atomic publication with verified NTFS access controls is absent, and screenshot/log privacy controls have not been proven sufficient.
2. **NO-GO for requesting renewed physical testing authorization:** first establish an approved evidence strategy and independently verify the required controls. No future physical testing is authorized by this report.
3. A possible future design is a purpose-built, bounded device-side collector that emits only allowlisted structural data over a verified memory-only transport, without creating raw device or host files, followed by unique-ID publication through a protected, atomically committed host file. This is a proposal, not a demonstrated property of Android's existing `uiautomator` command. It would require separate authorization, implementation, mock failure testing, ACL verification and later device validation. Screenshots and logs need their own privacy review.